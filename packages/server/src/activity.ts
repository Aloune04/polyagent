import type { ActivityState } from '@multi-ide/shared';

/** Output kept from the current burst, enough to hold a question and the menu under it. */
const BURST_LIMIT = 6_000;
/** Part of the burst where a question is looked for: the end, where the AI stopped. */
const TAIL = 900;
/** Lines a wrapped message of Claude Code is followed up through, from the line of its question. */
const PARAGRAPH_LINES = 40;
/** Longest question kept; a longer one keeps its end, where the question is, after « … ». */
export const QUESTION_LIMIT = 1000;
/** Longest description of a permission menu (the tool and its command or file). */
const DETAILS_LIMIT = 600;
/** Longest last message shown for an AI that stopped. */
const MESSAGE_LIMIT = 400;

/** Escape sequences (colors, cursor moves, titles) and control characters. */
export const ANSI =
  // eslint-disable-next-line no-control-regex
  /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-_]|[\x00-\x08\x0b-\x1f\x7f]/g;

/**
 * The choice that accepts Claude Code's first question in a new folder. What is trusted changes with
 * its versions (« this folder », then « this repository »): only the start is looked for. Missed, a
 * line typed with Enter would pick « No, exit ».
 */
const TRUST_CHOICE = /\byes, i trust\b/i;
/** What Claude Code prints when it leaves on « No, exit »: the menu above it is over. */
const TRUST_REFUSED = /didn['’]t start because this folder isn['’]t trusted/i;

/** Whether the output ends on Claude Code gone because its folder was not trusted. */
export function trustRefused(output: string): boolean {
  const text = screenText(output);
  const refused = text.search(
    new RegExp(`${TRUST_REFUSED.source}(?![\\s\\S]*${TRUST_REFUSED.source})`, 'i'),
  );
  return refused >= 0 && !TRUST_CHOICE.test(text.slice(refused));
}

/**
 * Lines that show the AI is waiting for an answer or a permission: yes/no prompts, permission
 * menus (Claude Code, Codex…) and plain questions, in English and French.
 */
const QUESTIONS = [
  /\[(?:y\/n|o\/n)\]|\((?:y\/n|yes\/no|o\/n|oui\/non)\)/i,
  // A numbered permission menu: Claude Code's « 1. Yes », Codex's « › 1. Allow ».
  /^\s*(?:❯|›|>)?\s*1[.)]\s*(?:yes|oui|allow)\b/im,
  /\b(?:do you want|would you like|shall i|should i|can i|may i)\b[^?\n]*\?/i,
  /\b(?:allow|approve|permit|confirm)\b[^?\n]*\?/i,
  /\b(?:voulez-vous|veux-tu|souhaitez-vous|dois-je|puis-je|autoriser|confirmer)\b[^?\n]*\?/i,
  /\b(?:ok to proceed|proceed|continue|continuer)\s*\?/i,
  /\b(?:press enter to continue|appuyez sur entrée)\b/i,
  // Claude Code's first question in a new folder: its two choices have no number.
  TRUST_CHOICE,
];

/** Terminal output as plain text: escape sequences and control characters removed. */
export function plainText(output: string): string {
  return output.replace(/\r\n?/g, '\n').replace(ANSI, '');
}

/**
 * Terminal output as the lines a person sees, near enough: Claude Code redraws its screen by
 * moving the cursor, not by new lines. A move to another line becomes a new line and a move
 * along the line a space, so a redrawn spinner or status bar no longer sticks to the text.
 */
function screenText(output: string): string {
  return plainText(
    output
      // eslint-disable-next-line no-control-regex
      .replace(/\x1b\[[0-9;]*[ABEFHfd]/g, '\n')
      // eslint-disable-next-line no-control-regex
      .replace(/\x1b\[[0-9;]*[CG]/g, ' '),
  );
}

/** What the terminal UI leaves before the text on a line: spinner, timer, token counter. */
const CHROME_PREFIX = /^.*(?:esc to interrupt|shift\+tab to cycle|\btokens?\))/i;
/** Lines of the terminal UI itself: status bar, modes, spinner alone. */
const CHROME =
  /esc to interrupt|shift\+tab|auto mode on|manual mode on|accept edits on|bypass permissions on|plan mode on|^[\s✢✳✶✻✽✺*·…⏵↓↑]+$/i;
/** Spinner and status glyphs left inside a line by a redraw. */
const GLYPHS = /[✢✳✶✻✽✺⏵]/g;

/** The output's lines without the terminal UI, for reading what the AI wrote. */
function writtenLines(output: string): string {
  return screenText(output)
    .replace(FRAME, ' ')
    .split('\n')
    .map((l) => l.replace(CHROME_PREFIX, '').replace(GLYPHS, ' '))
    .filter((l) => !CHROME.test(l))
    .join('\n');
}

/**
 * The message of Claude Code a question line closes, from its bullet (« ● ») down: Claude Code
 * wraps a long message on several lines. Without a bullet just above, the line alone.
 */
function paragraph(above: string[], line: string): string {
  const parts = [line];
  for (let i = above.length - 1; i >= 0 && parts.length < PARAGRAPH_LINES; i--) {
    if (!above[i].trim()) break;
    parts.unshift(above[i]);
    if (/^\s*[●⏺]/.test(above[i])) return parts.join(' ');
  }
  return line;
}

/**
 * A question reduced to its letters and digits: the same question redrawn with other spaces or
 * leftovers of the screen is not a new one.
 */
export function questionKey(question = ''): string {
  return question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * Whether a question read in a terminal is only a line typed into it (a message to the agent
 * that ends on « (o/n) »), shown back by the AI: its start is found in one of these lines.
 */
export function echoesTyped(question = '', typed: readonly string[]): boolean {
  const start = questionKey(question).slice(0, 30);
  return start.length >= 12 && typed.some((line) => questionKey(line).includes(start));
}

/** The question the output ends on, if it ends on one. */
export function waitingQuestion(output: string): string | undefined {
  return waitingPrompt(output)?.question;
}

/** Box drawing of a terminal UI (Claude Code may frame its menus). */
const FRAME = /[│┃╭╮╰╯─━┌┐└┘╌]/g;

export interface WaitingPrompt {
  question: string;
  menu: boolean;
  details?: string;
  options?: string[];
  /** A menu without numbers: the choice marked « ❯ », from 0. */
  cursor?: number;
}

/** A choice of a menu without numbers: « ❯ No, exit » (marked) or «   Yes, I trust… ». */
const UNNUMBERED_CHOICE = /^\s*(❯|›)?\s*([A-Za-zÀ-ÿ].*)$/;
/** A choice that says yes or no, marked or not. */
const YES_NO_CHOICE = /^\s*(?:❯|›)?\s*(?:yes|no)\b/i;
/** « Enter to confirm · Esc to cancel » under a menu. */
const MENU_HELP = /\benter to (?:confirm|select)\b|\besc to (?:cancel|exit|go back)\b/i;

/**
 * Claude Code's question in a new folder: its choices have no number and the one marked first
 * is « No, exit ». Read as a menu, with its choices in screen order and the marked one.
 */
function unnumberedMenu(
  screen: string,
): { question: string; options: string[]; cursor: number } | undefined {
  const lines = screen.split('\n');
  let at = lines.length - 1;
  while (at >= 0 && !TRUST_CHOICE.test(lines[at])) at--;
  if (at < 0) return undefined;
  // The block of choices around the line. Above, only « Yes… » and « No… »: drawn with cursor
  // moves, the text of the question follows without a blank line and is not a choice.
  let first = at;
  while (first > 0 && YES_NO_CHOICE.test(lines[first - 1])) first--;
  let last = at;
  while (last < lines.length - 1 && lines[last + 1].trim()) last++;
  const options: string[] = [];
  let cursor = -1;
  for (const line of lines.slice(first, last + 1)) {
    // The help under the choices, drawn without a blank line by some versions: not a choice.
    if (MENU_HELP.test(line)) continue;
    const match = line.match(UNNUMBERED_CHOICE);
    if (!match) continue;
    if (match[1]) cursor = options.length;
    options.push(match[2].replace(/\s+/g, ' ').trim());
  }
  if (cursor < 0 || options.length < 2) return undefined;
  // Its question spans several lines cut anywhere: said once, plainly.
  const question = 'Claude Code demande s’il peut faire confiance à ce dossier';
  return { question, options, cursor };
}

/**
 * The question the output ends on, and whether it is a numbered menu to answer by number. For
 * a menu, also what it is about (the lines above the question) and its choices.
 */
export function waitingPrompt(output: string): WaitingPrompt | undefined {
  // Claude Code may draw its menus in a frame: « │ ❯ 1. Yes │ » reads as « ❯ 1. Yes ».
  // The question is looked for at the end, but its message is read whole from the full screen.
  if (trustRefused(output)) return undefined;
  const screen = writtenLines(output);
  const tail = screen.slice(-TAIL);
  const skipped = screen.length - tail.length;
  for (const pattern of QUESTIONS) {
    const match = tail.match(pattern);
    if (!match) continue;
    // Report the paragraph holding the question, or the line above a numbered menu.
    const start = screen.lastIndexOf('\n', skipped + (match.index ?? 0)) + 1;
    const lines = screen.slice(start).split('\n');
    const menu = /^\s*(?:❯|›|>)?\s*1[.)]/.test(lines[0]);
    const above = screen.slice(0, start).replace(/\n$/, '').split('\n');
    const line = menu ? [...above].reverse().find((l) => l.trim()) : paragraph(above, lines[0]);
    const text = (line ?? match[0])
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[●⏺]\s*/, '');
    // A long paragraph keeps its end, where the question is.
    const question =
      (text.length > QUESTION_LIMIT ? `…${text.slice(1 - QUESTION_LIMIT)}` : text) || match[0];
    if (!menu) {
      const choices = unnumberedMenu(screen);
      if (choices) return { ...choices, menu: true };
      return { question, menu };
    }
    const clean = (l: string) => l.replace(/\s+/g, ' ').trim();
    const options = lines
      // Codex may redraw two choices on one line: « 2. Allow…   3. Always allow… ».
      .flatMap((l) => l.split(/\s{2,}(?=\d[.)]\s)/))
      .map((l) => l.match(/^\s*(?:❯|›|>)?\s*\d[.)]\s*(.+)$/)?.[1])
      .filter((o): o is string => Boolean(o))
      // Codex writes what a choice does after it, in a column: the choice alone.
      .map((o) => o.split(/\s{2,}/)[0])
      .map(clean)
      .slice(0, 9);
    // Up to four lines above the question: the tool and its command or file.
    const shown = above.map(clean).filter(Boolean);
    const at = shown.lastIndexOf(clean(line ?? ''));
    const all = (at >= 0 ? shown.slice(Math.max(0, at - 4), at) : []).join(' · ');
    const details = all.length > DETAILS_LIMIT ? `${all.slice(0, DETAILS_LIMIT - 1)}…` : all;
    return { question, menu, options, details: details || undefined };
  }
  return undefined;
}

/** A line of Claude Code's own (« ● Texte » or « ⏺ Texte »). */
const BULLET = /^\s*[●⏺]\s+(.*)$/;
/** A tool Claude Code calls (« ● Bash(git status) », « ● polyagent - agents (MCP)(…) »). */
const TOOL = /^[\w.:-]+\(|\(MCP\)/;

/**
 * The last message the AI wrote in this output: Claude Code's last paragraph that is not a
 * tool call, on one line. Undefined for an AI that does not mark its messages.
 */
export function lastMessage(output: string): string | undefined {
  const lines = plainText(output).replace(FRAME, ' ').split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const text = lines[i].match(BULLET)?.[1]?.trim();
    if (!text || TOOL.test(text)) continue;
    const parts = [text];
    for (const next of lines.slice(i + 1)) {
      const line = next.trim();
      if (!line || BULLET.test(next) || /^[>❯⎿]/.test(line)) break;
      parts.push(line);
    }
    const message = parts.join(' ').replace(/\s+/g, ' ');
    return message.length > MESSAGE_LIMIT ? `${message.slice(0, MESSAGE_LIMIT - 1)}…` : message;
  }
  return undefined;
}

export interface ActivityOptions {
  /** Silence after which the AI is considered stopped (waiting or idle). */
  quietMs?: number;
}

/**
 * Follows what the program in a terminal is doing from its output: working while it writes,
 * then, once it stays quiet, waiting when it ended on a question, idle otherwise.
 */
/** A hook of Claude Code, as it posts it (ADR-0048): only the fields read here. */
export interface HookInput {
  hook_event_name?: string;
  /** Why a session starts (`SessionStart`): startup, resume, clear, compact, fork. */
  source?: string;
  error?: string;
  error_details?: string;
  window?: 'five_hour' | 'seven_day';
  used_percentage?: number;
  resets_at?: number;
  notification_type?: string;
  message?: string;
  last_assistant_message?: string;
  tool_name?: string;
  tool_input?: unknown;
}

/** The hooks Polyagent declares to Claude Code, which all post to the same address. */
export const HOOK_EVENTS = [
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'Notification',
  'Stop',
  'StopFailure',
] as const;

/** Notifications of Claude Code that mean it waits for the person. */
const WAITING_NOTIFICATIONS = new Set([
  'permission_prompt',
  'elicitation_dialog',
  'elicitation_url_dialog',
]);

/**
 * With hooks, a silent terminal is not a sign of rest: Claude Code redraws its spinner while it
 * works. Only this long a silence without a hook (an answer stopped with Esc) goes back to
 * reading the terminal.
 */
const HOOK_SILENCE_MS = 60_000;

/** The `SessionStart` that leave the AI at rest, ready for a message. */
const SESSION_STARTS = new Set(['startup', 'resume', 'clear']);

/** After `Stop`, the end of the answer may still be on its way to the terminal. */
const STOP_SETTLE_MS = 300;

export class ActivityWatcher {
  state: ActivityState;
  private burst = '';
  /** The last message the AI wrote, kept across the bursts that hold none (typed text…). */
  private last?: string;
  private timer?: NodeJS.Timeout;
  private readonly quietMs: number;
  /** The AI sent a hook: its hooks say when it works, waits or stops, the terminal only what. */
  private hooked = false;
  /** While waiting after a hook: the terminal showed a known question or menu. */
  private seenPrompt = false;
  /** The menu last read in the terminal, until the AI is seen past it. */
  private menu?: ActivityState;
  private menuAnswered = false;
  /** Claude Code left because its folder was not trusted. */
  private refused = false;
  /**
   * Its session just started or was cleared (`SessionStart`, ADR-0091) and no turn began yet: it is
   * at rest whatever it draws (an animated welcome screen never goes quiet), but may still ask.
   */
  private fresh = false;
  /** A message reached this AI since it started (hook `UserPromptSubmit`). */
  private promptedSinceStart = false;

  constructor(
    private readonly onChange: (state: ActivityState) => void,
    options: ActivityOptions = {},
  ) {
    this.quietMs = options.quietMs ?? 1500;
    this.state = { state: 'idle', since: Date.now() };
  }

  /**
   * A message reached the AI since it started: what it prints now answers it. Before, a resumed
   * conversation is only shown again (a usage limit in it is an old one).
   */
  get prompted(): boolean {
    return this.promptedSinceStart;
  }

  /**
   * The menu that may still be on screen. Output alone does not prove it was answered: the menu
   * is drawn again when the terminal changes size, and the state says « working » meanwhile. A
   * line typed then picks the choice marked, « No, exit » on the trust question.
   */
  get pendingMenu(): ActivityState | undefined {
    return this.menu;
  }

  /** The menu, when it still waits for its answer. */
  get openMenu(): ActivityState | undefined {
    return this.menuAnswered ? undefined : this.menu;
  }

  /**
   * Its answer was typed: nothing else goes in until the AI is seen past the menu, read from
   * what comes next only (the old menu, still in the burst, would look open).
   */
  answered(): void {
    this.menuAnswered = true;
    this.burst = '';
    if (this.fresh) this.readFreshSoon();
  }

  get trustRefused(): boolean {
    return this.refused;
  }

  /** Whether the state comes from the AI's hooks rather than from its terminal. */
  get fromHooks(): boolean {
    return this.hooked;
  }

  /**
   * A new terminal, a new AI (a wake after a sleep): it sends no hook before its first message,
   * so its state is read from its terminal again until it does. Without this, an AI woken on
   * its conversation stayed « idle » since before its sleep: never seen ready, put back to sleep.
   */
  restart(): void {
    this.hooked = false;
    this.fresh = false;
    this.seenPrompt = false;
    this.promptedSinceStart = false;
    this.menu = undefined;
    this.refused = false;
    this.burst = '';
    clearTimeout(this.timer);
  }

  /** A hook of Claude Code (ADR-0048). */
  hook(input: HookInput): void {
    // Codex tells only the end of its turns (`notify`, ADR-0068): the terminal still says when it
    // works, this says at once that it stopped, with its last message.
    if (input.hook_event_name === 'TurnEnd') {
      this.last = oneLine(input.last_assistant_message?.split(/\n\s*\n/).pop()) || this.last;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.settle(), STOP_SETTLE_MS);
      return;
    }
    if (input.hook_event_name === 'SessionStart') {
      // A compaction happens in the middle of a turn: nothing starts.
      if (!SESSION_STARTS.has(input.source ?? '')) return;
      this.hooked = true;
      this.fresh = true;
      this.seenPrompt = false;
      // What was on screen before is over: the trust question, the cleared conversation.
      this.burst = '';
      // Its input box is drawn just after.
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.timer = undefined;
        this.settle();
      }, this.quietMs);
      return;
    }
    this.hooked = true;
    this.fresh = false;
    clearTimeout(this.timer);
    switch (input.hook_event_name) {
      case 'UserPromptSubmit':
        // A new message: what the terminal showed before is answered.
        this.promptedSinceStart = true;
        this.burst = '';
        this.working();
        return;
      case 'PreToolUse':
      case 'PostToolUse':
        this.working();
        return;
      case 'Notification': {
        if (!WAITING_NOTIFICATIONS.has(input.notification_type ?? '')) {
          if (this.state.state === 'working') this.waitForHook();
          return;
        }
        // The hook says it waits; the terminal says for what, when it shows a known form.
        const prompt = waitingPrompt(this.burst);
        this.seenPrompt = Boolean(prompt);
        this.set({
          state: 'waiting',
          since: Date.now(),
          ...(prompt ?? { question: oneLine(input.message) || 'Attend une réponse' }),
        });
        this.timer = setTimeout(() => this.readWait(), this.quietMs);
        return;
      }
      case 'StopFailure':
        // A failed turn has no Stop. Later terminal redraws must not restart its silence timer.
        this.last = oneLine(input.last_assistant_message) || this.last;
        this.set({ state: 'idle', since: Date.now(), last: this.last });
        return;
      case 'Stop':
        // The end of its turn: idle, or waiting when it ends on a question.
        this.last = oneLine(input.last_assistant_message?.split(/\n\s*\n/).pop()) || this.last;
        this.timer = setTimeout(() => this.settle(), STOP_SETTLE_MS);
        return;
      default:
        if (this.state.state === 'working') this.waitForHook();
    }
  }

  feed(data: string): void {
    if (this.hooked) {
      this.burst = (this.burst + data).slice(-BURST_LIMIT);
      if (this.fresh) return this.readFreshSoon();
      clearTimeout(this.timer);
      if (this.state.state === 'waiting') {
        this.timer = setTimeout(() => this.readWait(), this.quietMs);
      } else if (this.state.state === 'working') {
        this.waitForHook();
      }
      return;
    }
    // Nothing shown (a title or cursor sequence only): not activity. Codex waiting on a menu
    // blinks its title (« [ ! ] Action Required ») every half second: counted, it never went
    // quiet, stayed « working », and its menu never went up to its chef.
    if (!plainText(data).trim()) {
      if (this.state.state === 'working') this.burst = (this.burst + data).slice(-BURST_LIMIT);
      return;
    }
    // A new burst starts: an earlier question that was answered is no longer relevant.
    if (this.state.state !== 'working') {
      this.burst = '';
      this.set({ state: 'working', since: Date.now() });
    }
    this.burst = (this.burst + data).slice(-BURST_LIMIT);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.settle(), this.quietMs);
  }

  stop(): void {
    clearTimeout(this.timer);
  }

  private settle(): void {
    this.last = lastMessage(this.burst) ?? this.last;
    const prompt = waitingPrompt(this.burst);
    // Kept while the shell writes its prompt after it; a new question means a new start.
    this.refused = !prompt && (this.refused || trustRefused(this.burst));
    this.set(
      prompt
        ? { state: 'waiting', since: Date.now(), ...prompt }
        : { state: 'idle', since: Date.now(), last: this.last },
    );
  }

  /** Reads a fresh session's screen now and then: its animation may never leave it quiet. */
  private readFreshSoon(): void {
    this.timer ??= setTimeout(() => {
      this.timer = undefined;
      // An open menu stays until it is answered, even once the animation pushed it out.
      if (this.openMenu) return;
      const asks = Boolean(waitingPrompt(this.burst));
      if (asks !== (this.state.state === 'waiting')) this.settle();
    }, this.quietMs);
  }

  private working(): void {
    this.seenPrompt = false;
    this.menu = undefined;
    this.refused = false;
    if (this.state.state !== 'working') this.set({ state: 'working', since: Date.now() });
    this.waitForHook();
  }

  private waitForHook(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.settle(), HOOK_SILENCE_MS);
  }

  /**
   * Waiting after a hook, the terminal is read again once quiet: the menu may be drawn after the
   * notification. A known menu that is gone was answered: the AI works again. A form the
   * terminal never recognised stays waiting until the next hook.
   */
  private readWait(): void {
    const prompt = waitingPrompt(this.burst);
    if (prompt) {
      this.seenPrompt = true;
      const now = this.state;
      if (now.question !== prompt.question || now.details !== prompt.details) {
        this.set({ state: 'waiting', since: now.since, ...prompt });
      }
    } else if (this.seenPrompt) {
      this.working();
    }
  }

  private set(state: ActivityState): void {
    this.state = state;
    if (state.state !== 'working') {
      this.menu = state.state === 'waiting' && state.menu ? state : undefined;
      this.menuAnswered = false;
    }
    this.onChange({ ...state });
  }
}

/** A text on one line, at most `MESSAGE_LIMIT` long, keeping its end. */
function oneLine(text: string | undefined): string {
  const line = (text ?? '').replace(/\s+/g, ' ').trim();
  return line.length > MESSAGE_LIMIT ? `…${line.slice(-MESSAGE_LIMIT)}` : line;
}
