import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ModelCatalogResponse, ModelChoice, ModelSource } from '@multi-ide/shared';
import { api } from '../lib/api';
import { t } from '../lib/i18n';

/**
 * The models each AI offers on this computer, read once by the server (`/api/modeles`) and shared
 * by every list of the page: no screen has model names written in it.
 */
let catalog: ModelCatalogResponse | undefined;
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();

function publish(next: ModelCatalogResponse) {
  catalog = next;
  for (const listener of listeners) listener();
}

function load() {
  loading ??= api.models().then(publish, () => {
    loading = undefined;
  });
}

/** Asks every AI its models again (Réglages > IA, « Actualiser »). */
export async function refreshModels(): Promise<ModelCatalogResponse> {
  const next = await api.refreshModels();
  publish(next);
  return next;
}

export function useModels(): ModelCatalogResponse | undefined {
  const value = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => catalog,
  );
  useEffect(load, []);
  return value;
}

/** The models an AI command takes in `--model`. */
export function sourcesOf(ai: string): ModelSource[] {
  if (ai === 'claude') return ['claude'];
  if (ai === 'codex' || ai === 'opencode' || ai === 'ollama') return [ai];
  // Gemini, Aider, another command: their models are not read, « Autre… » takes any name.
  return [];
}

/** Models listed under their heading, in the order the server gave them. */
export function groupModels(models: ModelChoice[]): [string, ModelChoice[]][] {
  const groups = new Map<string, ModelChoice[]>();
  for (const m of models) groups.set(m.group, [...(groups.get(m.group) ?? []), m]);
  return [...groups];
}

const OTHER = '__autre__';

/**
 * A model chosen in a list, grouped by AI and provider, with « Autre… » to type a name the AI
 * does not announce yet (a model just out).
 */
export function ModelSelect({
  value,
  onChange,
  sources,
  empty = t('Celui de l’IA par défaut'),
  testId,
}: {
  value: string;
  onChange: (value: string) => void;
  /** The AIs whose models fit; all when absent. */
  sources?: ModelSource[];
  /** The first line, for « no model »; none: a model must be chosen. */
  empty?: string | null;
  testId?: string;
}) {
  const models = useModels()?.models.filter((m) => !sources || sources.includes(m.source)) ?? [];
  const known = models.some((m) => m.value === value);
  const [typing, setTyping] = useState(false);
  const free = typing || (value !== '' && !known);
  return (
    <span className="model-select">
      <select
        // Its own name: without it, the label would take the text of every option.
        aria-label={t('Modèle')}
        data-testid={testId}
        value={free ? OTHER : value}
        onChange={(e) => {
          if (e.target.value === OTHER) {
            setTyping(true);
            return;
          }
          setTyping(false);
          onChange(e.target.value);
        }}
      >
        {empty !== null && <option value="">{empty}</option>}
        {empty === null && value === '' && !free && (
          <option value="">{t('Choisir un modèle…')}</option>
        )}
        {groupModels(models).map(([group, list]) => (
          <optgroup key={group} label={group}>
            {list.map((m) => (
              <option key={`${m.source}:${m.value}`} value={m.value}>
                {m.label}
              </option>
            ))}
          </optgroup>
        ))}
        <option value={OTHER}>{t('Autre…')}</option>
      </select>
      {free && (
        <input
          aria-label={t('Nom exact')}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t('nom exact du modèle')}
          autoCapitalize="off"
          spellCheck={false}
          autoFocus={typing}
        />
      )}
    </span>
  );
}
