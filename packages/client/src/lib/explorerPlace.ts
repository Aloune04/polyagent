import { useState } from 'react';

/**
 * Where the Fichiers panel sits (ADR-0047): docked on one side, the terminals moved aside as
 * Windows does with Win + arrow, or on the whole page. `fenetre` is the panel alone in a window
 * of its own, opened from the panel, which the person then places with Win + arrow.
 */
export type ExplorerSide = 'gauche' | 'droite' | 'plein';
export type ExplorerPlace = ExplorerSide | 'fenetre';

const SIDE_KEY = 'polyagent.fichiers.place';
const WIDTH_KEY = 'polyagent.fichiers.largeur';
export const MIN_WIDTH = 300;

/** The width kept within the window: at least `MIN_WIDTH`, and room left for the terminals. */
export function clampWidth(width: number, windowWidth = window.innerWidth): number {
  return Math.round(Math.max(MIN_WIDTH, Math.min(width, windowWidth - 200)));
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private window: kept for this page only.
  }
}

/** The side and width of the panel, kept on this device. */
export function useExplorerPlace() {
  const [side, setSideState] = useState<ExplorerSide>(() => {
    const saved = read(SIDE_KEY);
    return saved === 'gauche' || saved === 'plein' ? saved : 'droite';
  });
  const [width, setWidthState] = useState(() => {
    const saved = Number(read(WIDTH_KEY));
    return clampWidth(saved > 0 ? saved : window.innerWidth / 2);
  });
  return {
    side,
    width,
    setSide: (next: ExplorerSide) => {
      setSideState(next);
      write(SIDE_KEY, next);
    },
    /** `keep` false while dragging: written once, when the drag ends. */
    setWidth: (next: number, keep = true) => {
      const clamped = clampWidth(next);
      setWidthState(clamped);
      if (keep) write(WIDTH_KEY, String(clamped));
    },
  };
}

/** The address of a window showing only the panel, on this file. */
export function explorerWindowUrl(file?: string, agent?: string): string {
  const params = new URLSearchParams({ fenetre: 'fichiers' });
  if (file) params.set('fichier', file);
  if (agent) params.set('agent', agent);
  return `/?${params.toString()}`;
}

/** The file asked by the address of a panel window, if this page is one. */
export function explorerWindowRequest(): { file?: string; agent?: string } | undefined {
  const params = new URLSearchParams(window.location.search);
  if (params.get('fenetre') !== 'fichiers') return undefined;
  return { file: params.get('fichier') ?? undefined, agent: params.get('agent') ?? undefined };
}
