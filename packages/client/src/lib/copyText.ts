/** A line of the terminal under a selection. */
export interface CopiedLine {
  /** The whole line, without the blanks at its end. */
  full: string;
  /** What is selected of it. */
  text: string;
  /** The terminal itself continued the line above on this one. */
  wrapped: boolean;
}

/** Columns an AI may leave empty on the right of its text. */
const MARGIN = 4;
/** The start of a line of its own: list, prompt, comment, message of the AI. */
const OWN_LINE = /^(?:[-*•●○❯›>$#⎿]|\d+[.)])\s/;
/** Tables and frames keep their shape. */
const DRAWN = /[\u2500-\u259f]/;

const indentOf = (line: string) => line.length - line.trimStart().length;

/**
 * How a line continues the one above, cut by the AI to fit its window: with a space between two
 * words, with nothing inside a word too long for a line, or not at all.
 */
function joint(above: string, line: string, cols: number): ' ' | '' | undefined {
  const next = line.trimStart();
  if (!above.trim() || !next || above.endsWith('\\')) return undefined;
  if (OWN_LINE.test(next) || DRAWN.test(above) || DRAWN.test(line)) return undefined;
  const word = next.split(/\s/, 1)[0];
  // The next word had room above: the line was ended on purpose.
  if (above.length + 1 + word.length <= cols - MARGIN) return undefined;
  const last = above.trimStart().split(/\s/).at(-1) ?? '';
  const room = cols - indentOf(line) - MARGIN;
  return above.length >= cols - MARGIN && last.length + word.length > room ? '' : ' ';
}

/**
 * The text to copy (ADR-0098): the lines an AI cut to fit its window are put back together, so
 * that a command is pasted whole, and the margin on the left goes away.
 */
export function copiedText(lines: CopiedLine[], cols: number, ai: boolean): string {
  const filled = lines.filter((l) => l.full.trim());
  const margin = ai ? Math.min(...filled.map((l) => indentOf(l.full))) : 0;
  let text = '';
  lines.forEach((line, i) => {
    const part = line.text.trimEnd();
    if (i > 0) {
      const link = line.wrapped ? '' : ai ? joint(lines[i - 1].full, line.full, cols) : undefined;
      if (link !== undefined) {
        // A line continued by the terminal keeps the blanks at the end of the one above.
        if (line.wrapped) text += lines[i - 1].text.slice(lines[i - 1].text.trimEnd().length);
        text += link + (line.wrapped ? part : part.trimStart());
        return;
      }
      text += '\n';
    }
    text += part.slice(Math.min(margin, indentOf(part)));
  });
  return text;
}

/** Puts a text on the clipboard; false when the browser refuses. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No clipboard outside https and localhost (a phone on the Wi-Fi): the older way.
  }
  const before = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.append(field);
  field.select();
  const done = document.execCommand('copy');
  field.remove();
  if (before instanceof HTMLElement) before.focus();
  return done;
}
