/** A choice marked in a menu: « ❯ 1. Yes » (Claude Code), « › 2. Allow » (Codex). */
const NUMBERED = /^\s*[❯›]\s*\d+[.)]\s/;
/** A menu whose choices have no number (« trust this folder? »): its help, under them. */
const HELP = /\b(?:enter to (?:confirm|select|continue)|esc to (?:cancel|exit|go back))\b/i;
/** A yes or no asked on the last line: « (o/n) », « [y/N] ». */
const YES_NO = /[[(](?:y\/n|yes\/no|o\/n|oui\/non)[\])]\s*[:?]?\s*$/i;
/** Frames around a menu. */
const FRAME = /[│┃╭╮╰╯─━┌┐└┘╌]/g;

/**
 * What the screen of an AI waits for: `choice` for a menu or a yes/no, where Enter would take the
 * marked answer; `line` when its own input line shows; undefined when nothing tells. The last
 * marker counts: above it, « ❯ 1. … » is a message sent earlier.
 */
export function choiceOnScreen(screen: string[]): 'choice' | 'line' | undefined {
  const lines = screen.map((l) => l.replace(FRAME, ' ').trimEnd()).filter(Boolean);
  const marked = lines.reduce((last, l, i) => (/^\s*[❯›](?:\s|$)/.test(l) ? i : last), -1);
  if (marked < 0) return YES_NO.test(lines.at(-1) ?? '') ? 'choice' : undefined;
  if (NUMBERED.test(lines[marked])) return 'choice';
  return lines.slice(marked + 1).some((l) => HELP.test(l)) ? 'choice' : 'line';
}
