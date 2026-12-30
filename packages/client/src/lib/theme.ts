import { useEffect, useState } from 'react';
import type { ITheme } from '@xterm/xterm';
import { t } from './i18n';

/** The themes of Polyagent (ADR-0054): CSS variables only, no third-party code. */
export const THEMES = [
  { id: 'systeme', label: t('Système') },
  { id: 'sombre', label: t('Sombre') },
  { id: 'clair', label: t('Clair') },
  { id: 'colore', label: t('Coloré') },
  { id: 'contraste', label: t('Contraste élevé') },
] as const;

export type ThemeChoice = (typeof THEMES)[number]['id'];
export type Theme = Exclude<ThemeChoice, 'systeme'>;

const STORAGE_KEY = 'polyagent:theme';
const EVENT = 'polyagent:theme';
const light = () => window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;

export function readThemeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (THEMES.some((t) => t.id === saved)) return saved as ThemeChoice;
  } catch {
    // Storage unavailable: the default.
  }
  return 'sombre';
}

/** The theme shown for a choice: « Système » follows the device, light or dark. */
export function effectiveTheme(choice: ThemeChoice = readThemeChoice()): Theme {
  return choice === 'systeme' ? (light() ? 'clair' : 'sombre') : choice;
}

/** Puts the theme on the page; the default (sombre) has no attribute. */
export function applyTheme(choice: ThemeChoice = readThemeChoice()): void {
  const theme = effectiveTheme(choice);
  if (theme === 'sombre') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  window.dispatchEvent(new Event(EVENT));
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // Kept for this page only.
  }
  applyTheme(choice);
}

/** Applies the saved theme now, and again when the device switches light or dark. */
export function startThemes(): void {
  applyTheme();
  window
    .matchMedia?.('(prefers-color-scheme: light)')
    .addEventListener?.('change', () => readThemeChoice() === 'systeme' && applyTheme());
}

/** The theme shown, following its changes. */
export function useTheme(): Theme {
  const [theme, setTheme] = useState<Theme>(() => effectiveTheme());
  useEffect(() => {
    const update = () => setTheme(effectiveTheme());
    window.addEventListener(EVENT, update);
    return () => window.removeEventListener(EVENT, update);
  }, []);
  return theme;
}

/** The terminal's colors: ANSI colors readable on the theme's background. */
export function terminalTheme(theme: Theme): ITheme {
  if (theme === 'clair') {
    return {
      background: '#ffffff',
      foreground: '#1c2128',
      cursor: '#1c2128',
      selectionBackground: '#b6cff7',
      black: '#24292f',
      red: '#cf222e',
      green: '#116329',
      yellow: '#7d4e00',
      blue: '#0550ae',
      magenta: '#8250df',
      cyan: '#1b7c83',
      white: '#6e7781',
      brightBlack: '#57606a',
      brightRed: '#a40e26',
      brightGreen: '#1a7f37',
      brightYellow: '#633c01',
      brightBlue: '#218bff',
      brightMagenta: '#a475f9',
      brightCyan: '#3192aa',
      brightWhite: '#8c959f',
    };
  }
  if (theme === 'contraste') {
    return { background: '#000000', foreground: '#ffffff', cursor: '#ffffff' };
  }
  if (theme === 'colore') {
    return {
      background: '#ffffff',
      foreground: '#241b38',
      cursor: '#c2338a',
      selectionBackground: '#fde3f2',
      black: '#241b38',
      red: '#d42e4f',
      green: '#0f7a52',
      yellow: '#94580a',
      blue: '#1a6fc0',
      magenta: '#c2338a',
      cyan: '#0f7f99',
      white: '#6e6385',
      brightBlack: '#5a4f70',
      brightRed: '#b0203d',
      brightGreen: '#138a5e',
      brightYellow: '#7a4700',
      brightBlue: '#2f86d6',
      brightMagenta: '#7240d6',
      brightCyan: '#1593b0',
      brightWhite: '#8c82a3',
    };
  }
  return { background: '#0f1117' };
}

/** Monaco's own theme for the Polyagent theme. */
export function editorTheme(theme: Theme): string {
  return theme === 'clair' || theme === 'colore'
    ? 'vs'
    : theme === 'contraste'
      ? 'hc-black'
      : 'vs-dark';
}
