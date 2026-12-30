// Wake word « Dis Polyagent », for listening without touching anything (like « Dis Siri »).

/**
 * Lowercase, without accents or punctuation, one character for each character of the text so
 * that a match points at the same place in the original.
 */
function normalize(text: string): string {
  return text
    .split('')
    .map((c) => {
      const base = c.normalize('NFD').charAt(0).toLowerCase();
      return /[a-z0-9']/.test(base) ? base : ' ';
    })
    .join('');
}

/**
 * « Polyagent » as French speech recognition writes it: « Polyagent », « poly agent »,
 * « Polly agent », « Pauli agent », « poli agents »…, optionally after « dis », « ok » or « hey ».
 */
const WAKE = /\b(?:(?:dis|say|ok|okay|hey|he|eh)\s+)?(?:pol+[iy]e?|paul+[iy]?e?)\s*a?gen[td]s?\b/;

/**
 * The command said after the wake word: `undefined` when the text has no wake word, `''` when
 * the wake word ends the text (the command comes in the next sentence).
 */
export function afterWakeWord(text: string): string | undefined {
  const plain = normalize(text);
  const match = WAKE.exec(plain);
  if (!match) return undefined;
  return text
    .slice(match.index + match[0].length)
    .replace(/^[\s,.:;!?…-]+/, '')
    .trim();
}
