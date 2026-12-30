import { Fragment, type ReactNode } from 'react';

/**
 * The language of the interface (ADR-0084). The French text stays in the code and is its own key;
 * `src/i18n/en/*.ts` gives the English one. Chosen per device, read once when the page loads.
 */
export type Language = 'fr' | 'en';

export const LANGUAGES: { id: Language; label: string }[] = [
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'English' },
];

const STORAGE_KEY = 'polyagent:langue';

function readLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'fr' || saved === 'en') return saved;
  } catch {
    // Storage unavailable: the browser's language.
  }
  return navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export const language: Language = readLanguage();

/** For dates and numbers: `toLocaleString(locale)`. */
export const locale = language === 'fr' ? 'fr-FR' : 'en-GB';

/** Keeps the choice and shows the page again in that language. */
export function setLanguage(choice: Language): void {
  try {
    localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    return;
  }
  if (choice !== language) location.reload();
}

const files = import.meta.glob<{ default: Record<string, string> }>('../i18n/en/*.ts', {
  eager: true,
});
const english: Record<string, string> = Object.assign(
  {},
  ...Object.values(files).map((file) => file.default),
);

const text = (french: string) => (language === 'fr' ? french : (english[french] ?? french));

/** A text of the interface: `t('{n} agents au travail', { n })`. */
export function t(french: string, values: Record<string, string | number> = {}): string {
  return text(french).replace(/\{(\w+)\}/g, (hole, name: string) =>
    name in values ? String(values[name]) : hole,
  );
}

/** The same with elements in it: `rich('Lancez {cmd}.', { cmd: <code>pnpm dev</code> })`. */
export function rich(french: string, values: Record<string, ReactNode>): ReactNode {
  return text(french)
    .split(/(\{\w+\})/)
    .map((part, i) => {
      const name = /^\{(\w+)\}$/.exec(part)?.[1];
      return <Fragment key={i}>{name && name in values ? values[name] : part}</Fragment>;
    });
}
