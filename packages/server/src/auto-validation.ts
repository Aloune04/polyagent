/**
 * What the auto mode may allow without the person (ADR-0038): only a command that reads the
 * project or checks it, and nothing that writes, deletes, sends or installs. The list is short on
 * purpose and every command is read word by word: a command with a shell character (to chain,
 * redirect or expand), a path leaving the agent's folder, or a file that holds secrets is never
 * allowed. What is not here goes to the person, as without the auto mode.
 */

const WORD = /^[A-Za-z0-9_.:/=@,+~-]+$/;
const FLAG = /^--?[A-Za-z][A-Za-z0-9-]*(=[A-Za-z0-9_.:/,+-]+)?$/;
/** Flags that make a reading command write a file or run another program. */
const DANGEROUS_FLAG =
  /output|ext-diff|textconv|exec|upload-pack|receive-pack|pager|editor|open-files/i;
/** Files that hold secrets: not even read. */
export const SECRET_PATH =
  /(^|\/)(\.env|\.npmrc|\.netrc|\.git-credentials|id_(rsa|ed25519|ecdsa|dsa))|secret|credential|token|password|\.pem$|\.key$|\.pfx$|\.p12$/i;
/** Scripts of the project that check it without changing it. */
const CHECK_SCRIPTS = new Set(['test', 'lint', 'typecheck', 'build', 'format:check']);

/** A path inside the agent's folder, not a secret. */
function safePath(word: string): boolean {
  return (
    WORD.test(word) &&
    !word.startsWith('/') &&
    !word.startsWith('~') &&
    !word.split('/').includes('..') &&
    !SECRET_PATH.test(word)
  );
}

function safeFlag(word: string): boolean {
  return FLAG.test(word) && !DANGEROUS_FLAG.test(word);
}

/** Arguments that are flags or paths only. */
function flagsAndPaths(words: string[]): boolean {
  return words.every((w) => (w.startsWith('-') ? safeFlag(w) : safePath(w)));
}

/** Whether this command (one line, words split by single spaces) is one the auto mode allows. */
export function isSafeCommand(command: string): boolean {
  const line = String(command ?? '');
  // One plain line: no shell character, no tab, no double space (words are read as split).
  if (!line || line !== line.trim() || /[^\x20-\x7E]/.test(line) || /\s\s/.test(line)) return false;
  if (/[;&|<>$`(){}\\*?!#"'\n\t]/.test(line)) return false;
  const [program, ...args] = line.split(' ');

  switch (program) {
    case 'pwd':
      return args.length === 0;
    case 'ls':
    case 'cat':
    case 'head':
    case 'tail':
    case 'wc':
      // Numbers are the value of a flag (« head -n 20 »).
      return flagsAndPaths(args.filter((a) => !/^\d+$/.test(a)));
    case 'git': {
      const [sub, ...rest] = args;
      if (['status', 'diff', 'log', 'show', 'ls-files', 'rev-parse'].includes(sub)) {
        return flagsAndPaths(rest);
      }
      // Listing the branches, never creating or deleting one.
      if (sub === 'branch')
        return rest.every((w) => ['--list', '-a', '-r', '-v', '-vv'].includes(w));
      if (sub === 'remote') return rest.length === 1 && rest[0] === '-v';
      return false;
    }
    case 'pnpm':
    case 'npm': {
      const script = args[0] === 'run' ? args.slice(1) : args;
      return script.length === 1 && CHECK_SCRIPTS.has(script[0]);
    }
    case 'npx': {
      const joined = args.join(' ');
      return ['tsc --noEmit', 'vitest run', 'eslint .', 'prettier --check .'].includes(joined);
    }
    default:
      return false;
  }
}

/**
 * The command of a permission menu that the auto mode may answer « yes, this once » to, or
 * nothing. `declared` are the commands of the project's light checks (ADR-0042), words joined
 * by single spaces. \`details\` is what Claude Code shows above the menu, lines joined by « · »:
 * « Bash command · <command> », then maybe the description the AI gave the command. A menu about
 * anything else than a Bash command (a file to edit, a web page…) is never answered.
 */
export function safeCommandOf(
  details: string | undefined,
  declared: readonly string[] = [],
): string | undefined {
  const lines = String(details ?? '')
    .split(' · ')
    .map((p) => p.trim());
  // What comes before the title is the message of the AI or the frame of the menu.
  const at = lines.indexOf('Bash command');
  const parts = at < 0 ? [] : lines.slice(at);
  if (parts.length < 2 || parts.length > 3) return undefined;
  const command = parts[1];
  // A light check the person declared (ADR-0042), word for word, is allowed as well.
  if (!isSafeCommand(command) && !declared.includes(command)) return undefined;
  if (parts.length === 3) {
    // A second line is the description of the command… or a second command hidden under it.
    // It must read as a sentence, without a shell character or a command word.
    const description = parts[2];
    const looksLikeCommand =
      !description.includes(' ') ||
      !/^[A-ZÀ-ÝÉ]/.test(description) ||
      /^(git|npm|pnpm|npx|node|rm|cd|cp|mv|curl|wget|sudo|sh|bash|python|docker|ssh|scp|chmod|chown|kill|\.\/|\/)/i.test(
        description,
      ) ||
      /[;&|<>$`(){}\\*"'~=]/.test(description) ||
      /\b(push|delete|remove|force|drop|reset|clean|rm)\b|supprim|effac|[ée]cras/i.test(
        description,
      );
    if (looksLikeCommand) return undefined;
  }
  return command;
}
