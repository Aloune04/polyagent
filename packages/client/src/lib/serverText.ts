import { translator } from '@multi-ide/shared';
import { language } from './i18n';

/**
 * What the server says, in the language of this device (ADR-0086). The server speaks French to
 * every page and every agent; the page translates at its door, as the texts come in: two devices
 * may each have their language. `src/i18n/en-serveur/*.ts` gives the English one, « {1} »
 * standing for the first value in the text.
 */
const files = import.meta.glob<{ default: Record<string, string> }>('../i18n/en-serveur/*.ts', {
  eager: true,
});

const english: Record<string, string> = Object.assign(
  {},
  ...Object.values(files).map((file) => file.default),
);
const toEnglish = translator(english);

/** A text of the server, in the language of this device. */
export const serverText = (french: string): string =>
  language === 'fr' ? french : toEnglish(french);

/** The fields that hold a text for the person. Names, contents and identifiers are never touched. */
const FIELDS = new Set(
  (
    'error message warning reason raison held startError label note description detail ' +
    'login source autonomyStopped conflict asked output doing'
  ).split(' '),
);
/** The name of a role or of a team is translated; the name of an agent or of a file is not. */
const NAMED = new Set(['role', 'roles', 'teams', 'project', 'projects', 'tools', 'shells']);

/** An answer read aloud: whole when it is known, else sentence by sentence (« Dina : prêt. »). */
function sentences(text: string, translate: (text: string) => string): string {
  const whole = translate(text);
  if (whole !== text) return whole;
  return text
    .split(/(\.\s+|\.$|\s:\s|,\s)/)
    .map((part, i) => (i % 2 ? part.replace(' :', ':') : translate(part)))
    .join('');
}

/** Translates the texts for the person in what the server sends, in place. */
export function localize<T>(data: T, translate = serverText, parent = ''): T {
  if (!data || typeof data !== 'object') return data;
  if (Array.isArray(data)) {
    data.forEach((item, i) => {
      if (typeof item === 'string') {
        if (parent === 'errors') data[i] = translate(item);
      } else localize(item, translate, parent);
    });
    return data;
  }
  const record = data as Record<string, unknown>;
  for (const [key, value] of Object.entries(record)) {
    if (typeof value === 'string') {
      if (key === 'reply') {
        record[key] = sentences(value, translate);
        continue;
      }
      if (
        FIELDS.has(key) ||
        (parent === 'autonomyLog' && /^(question|answer)$/.test(key)) ||
        (key === 'name' && NAMED.has(parent))
      )
        record[key] = translate(value);
    } else localize(value, translate, key);
  }
  return data;
}

/** The same, for a page in French: nothing to do. */
export const incoming = <T>(data: T): T => (language === 'fr' ? data : localize(data));
