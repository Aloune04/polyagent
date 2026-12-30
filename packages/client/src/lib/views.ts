import { useCallback, useEffect, useState } from 'react';
import type { ProjectPlan } from '@multi-ide/shared';

const STORAGE_KEY = 'multi-ide:views';

/**
 * What the schema area shows: the whole project, the plan's steps, the agile board (ADR-0050),
 * or one agent's files.
 */
export type SchemaKind = 'project' | 'plan' | 'board' | 'metier' | 'agent';

/** How big the schema or the preview is: a small square, beside the terminals, or the page. */
export type AreaSize = 'mini' | 'normal' | 'full';

const SIZES: AreaSize[] = ['mini', 'normal', 'full'];

export interface Views {
  schema: boolean;
  preview: boolean;
  kind: SchemaKind;
  schemaSize: AreaSize;
  previewSize: AreaSize;
  /** The last plan shown on its own (its `validatedAt`), so a new one is shown once. */
  planSeen?: number;
}

const DEFAULT: Views = {
  schema: true,
  preview: true,
  kind: 'agent',
  schemaSize: 'normal',
  previewSize: 'normal',
};

const size = (value: unknown): AreaSize =>
  SIZES.includes(value as AreaSize) ? (value as AreaSize) : 'normal';

function read(): Views {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Views>;
    return {
      schema: saved.schema ?? DEFAULT.schema,
      preview: saved.preview ?? DEFAULT.preview,
      kind: ['project', 'plan', 'board', 'metier', 'agent'].includes(saved.kind ?? '')
        ? saved.kind!
        : DEFAULT.kind,
      schemaSize: size(saved.schemaSize),
      previewSize: size(saved.previewSize),
      planSeen: typeof saved.planSeen === 'number' ? saved.planSeen : undefined,
    };
  } catch {
    return DEFAULT;
  }
}

/**
 * Schema and preview shown or hidden, their size and the kind of schema, remembered in this
 * browser. Only one of them takes the whole page at a time. A newly validated plan shows the
 * schema on its plan view, once.
 */
export function useViews(plan: ProjectPlan | undefined) {
  const [views, setViews] = useState<Views>(read);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(views));
    } catch {
      // storage unavailable: the choice just won't persist
    }
  }, [views]);

  const validatedAt = plan?.validatedAt;
  if (validatedAt !== undefined && validatedAt !== views.planSeen) {
    setViews((v) => ({
      ...v,
      schema: true,
      schemaSize: v.schema ? v.schemaSize : 'normal',
      kind: 'plan',
      planSeen: validatedAt,
    }));
  }

  const update = useCallback(
    (patch: Partial<Views>) =>
      setViews((v) => {
        const next = { ...v, ...patch };
        // The page holds one of them: the other goes back beside the terminals.
        if (patch.schemaSize === 'full' && next.previewSize === 'full') next.previewSize = 'normal';
        if (patch.previewSize === 'full' && next.schemaSize === 'full') next.schemaSize = 'normal';
        return next;
      }),
    [],
  );
  return { views, update };
}
