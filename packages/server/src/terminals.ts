import { EventEmitter } from 'node:events';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import * as pty from 'node-pty';
import serialize from '@xterm/addon-serialize';
import headless from '@xterm/headless';
import type {
  CreateTerminalRequest,
  ShellInfo,
  ShellsResponse,
  TerminalInfo,
} from '@multi-ide/shared';
import { ANSI } from './activity.js';
import { commandsStarted, machineProcesses, type ProcessRow } from './processes.js';
import type { AgentShell } from './agent-shell.js';

/** Max bytes of output kept per terminal so a reconnecting client can replay history. */
const SCROLLBACK_LIMIT = 100_000;
/** Lines kept above the screen for a page that connects: as many as the page keeps. */
const MIRROR_LINES = 1000;

/**
 * Windows' console (ConPTY) lays its lines out again itself on a resize: a terminal that does it
 * too loses or mixes lines. A build number below 21376 tells xterm.js to leave them alone.
 */
const REFLOW = process.platform !== 'win32';
const WINDOWS_PTY = { backend: 'conpty', buildNumber: 19000 } as const;

/**
 * The mirror as the serializer must read it. After a narrower size, xterm.js keeps the cells beyond
 * the new width, and old « this line continues » marks: written out, they would push every line that
 * follows out of its place (ADR-0095). The history above the screen is left as it is.
 */
function onScreenOnly(term: headless.Terminal): headless.Terminal {
  const buffer = (source: headless.IBuffer): headless.IBuffer =>
    masked(source, {
      getLine: (y: number) => {
        const line = source.getLine(y);
        if (!line || y < source.baseY || (REFLOW && source.type === 'normal')) return line;
        return masked(line, { length: Math.min(line.length, term.cols), isWrapped: false });
      },
    });
  return masked(term, {
    buffer: {
      get active() {
        return buffer(term.buffer.active);
      },
      get normal() {
        return buffer(term.buffer.normal);
      },
      get alternate() {
        return buffer(term.buffer.alternate);
      },
    },
  });
}

/** The same object, with some of its members replaced. */
function masked<T extends object>(target: T, members: object): T {
  return new Proxy(target, {
    get: (_, key) => {
      if (key in members) return Reflect.get(members, key) as unknown;
      const value = Reflect.get(target, key, target) as unknown;
      return typeof value === 'function' ? (value.bind(target) as unknown) : value;
    },
  });
}

/** The mouse formats a program can ask for: SGR (1006), and SGR in pixels (1016). */
const MOUSE_FORMATS = [1006, 1016];

interface MouseFormat {
  asked?: number;
}

/**
 * Follows the mouse format the program asks for. A page that connects without it writes the wheel
 * in the old format, which is lost on the way: the conversation of an AI on the whole screen could
 * no longer be scrolled after a reload.
 */
function followMouse(term: headless.Terminal): MouseFormat {
  const format: MouseFormat = {};
  const follow = (final: 'h' | 'l') =>
    term.parser.registerCsiHandler({ prefix: '?', final }, (params) => {
      for (const mode of MOUSE_FORMATS) {
        if (params.includes(mode)) format.asked = final === 'h' ? mode : undefined;
      }
      // xterm.js applies it too.
      return false;
    });
  follow('h');
  follow('l');
  return format;
}

/** What a terminal shows, for a page that connects. */
export interface TerminalState {
  cols: number;
  rows: number;
  reflow: boolean;
  data: string;
}

export interface TerminalManagerOptions {
  maxTerminals?: number;
  /** Program run when no shell is chosen. */
  shell?: string;
  /** Shells offered in the UI; detected on the machine by default. */
  shells?: ShellChoice[];
  defaultCwd?: string;
  /**
   * Counts the processes a shell has started. Used on Windows, where node-pty cannot name the
   * foreground process; defaults to a PowerShell query there.
   */
  countChildren?: (pid: number) => Promise<number>;
  /** Every process of the machine, to find the commands an AI started (ADR-0041). */
  listProcesses?: () => Promise<ProcessRow[]>;
  /** Harmless ssh-add and a start-up file for the terminals of agents (ADR-0067). */
  agentShell?: AgentShell;
}

interface Terminal {
  info: TerminalInfo;
  pty: pty.IPty;
  /** Program the pty runs, to tell it apart from the commands typed into it. */
  shell: string;
  scrollback: string;
  /** The same output drawn as the page draws it, resized with the pty (ADR-0082). */
  mirror: headless.Terminal;
  drawing: serialize.SerializeAddon;
  /** How the program wants the mouse written: the serializer forgets it. */
  mouse: MouseFormat;
  /** When the pty last wrote something. */
  lastOutputAt: number;
  /** When the person last typed in it (from the page), and whether that line is still open. */
  lastInputAt?: number;
  lineOpen?: boolean;
  /** Characters of that line, near enough: erased one by one, nobody is typing any more. */
  lineLength?: number;
  events: EventEmitter;
}

/** End of a shell prompt: `PS D:\projet> `, `D:\projet>`, `user@pc:~$ `, `bash-5.2# `. */
const PROMPT = /[>$#%❯]\s*$/;

export class TerminalLimitError extends Error {}
export class UnknownShellError extends Error {}

/** A shell offered for terminals, with how to start it. */
export interface ShellChoice extends ShellInfo {
  file: string;
  args?: string[];
  env?: Record<string, string>;
}

export function defaultShell(): string {
  if (process.platform === 'win32') return 'powershell.exe';
  return process.env.SHELL || 'bash';
}

const programName = (p: string) =>
  path.win32
    .basename(p)
    .replace(/\.exe$/i, '')
    .replace(/^-/, '')
    .toLowerCase();

/**
 * Shells installed on the machine. Windows: PowerShell, Git Bash (when Git for Windows is
 * installed) and the command prompt; elsewhere: bash, zsh, fish and sh when present.
 */
export function detectShells(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  exists: (file: string) => boolean = existsSync,
): ShellChoice[] {
  if (platform !== 'win32') {
    const dirs = ['/bin', '/usr/bin', '/usr/local/bin', '/opt/homebrew/bin'];
    const shells: ShellChoice[] = [];
    for (const name of ['bash', 'zsh', 'fish', 'sh']) {
      const file = dirs.map((d) => `${d}/${name}`).find(exists);
      if (file) shells.push({ id: name, label: name, file });
    }
    return shells;
  }
  const shells: ShellChoice[] = [{ id: 'powershell', label: 'PowerShell', file: 'powershell.exe' }];
  const bash = gitBash(env, exists);
  if (bash) {
    shells.push({
      id: 'gitbash',
      label: 'Git Bash',
      // The shell itself rather than Git's bin\bash.exe launcher, so that the commands typed
      // into it are its own child processes (busy detection).
      file: bash,
      args: ['--login', '-i'],
      // MINGW64 like Git Bash; CHERE_INVOKING keeps the agent's folder instead of going home.
      env: { MSYSTEM: 'MINGW64', CHERE_INVOKING: '1' },
    });
  }
  shells.push({ id: 'cmd', label: 'Invite de commandes', file: 'cmd.exe' });
  return shells;
}

/** bash.exe of Git for Windows on this computer, when installed. */
export function gitBashPath(): string | undefined {
  return process.platform === 'win32' ? gitBash(process.env, existsSync) : undefined;
}

/**
 * Adds ~/.local/bin to the PATH of a terminal when it exists and is missing: the native installer
 * of Claude Code puts claude there without always adding it to the PATH of Windows, and an agent
 * would then stay on an empty terminal ("claude" not recognized).
 */
export function withLocalBin(
  vars: Record<string, string | null | undefined>,
  home: string = os.homedir(),
  exists: (dir: string) => boolean = existsSync,
  win: boolean = process.platform === 'win32',
): void {
  const p = win ? path.win32 : path.posix;
  const dir = p.join(home, '.local', 'bin');
  if (!exists(dir)) return;
  // Windows names it Path, not PATH: keep the name the environment already uses.
  const key = Object.keys(vars).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  const current = vars[key] ?? '';
  const norm = (d: string) =>
    win ? d.replace(/[\\/]+$/, '').toLowerCase() : d.replace(/\/+$/, '');
  const dirs = current.split(p.delimiter).filter(Boolean);
  if (dirs.some((d) => norm(d) === norm(dir))) return;
  vars[key] = [...dirs, dir].join(p.delimiter);
}

/** bash.exe of Git for Windows: usual install folders, then the folder of git on the PATH. */
function gitBash(env: NodeJS.ProcessEnv, exists: (file: string) => boolean): string | undefined {
  const roots = [env.ProgramFiles, env.ProgramW6432, env['ProgramFiles(x86)']]
    .filter((dir): dir is string => Boolean(dir))
    .map((dir) => path.win32.join(dir, 'Git'));
  if (env.LOCALAPPDATA) roots.push(path.win32.join(env.LOCALAPPDATA, 'Programs', 'Git'));
  for (const dir of (env.Path ?? env.PATH ?? '').split(';')) {
    const match = dir.match(/^(.*[\\/]Git)[\\/](cmd|bin|mingw64[\\/]bin)[\\/]?$/i);
    if (match) roots.push(match[1]);
  }
  return roots.map((root) => path.win32.join(root, 'usr', 'bin', 'bash.exe')).find(exists);
}

const execFileAsync = promisify(execFile);

/** Ends a Windows process and every process it started (`taskkill /T`). */
async function killTree(pid: number): Promise<void> {
  await execFileAsync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }).catch(
    () => {},
  );
}

/**
 * Under Windows, node-pty's `kill()` starts a helper Node process that attaches to the shell's
 * console to list the programs in it, then kills them 5 s later at the latest. Here the shell is
 * already gone (`killTree`), so the helper crashes with "AttachConsole failed" and prints its stack
 * trace in the server log, and node-pty then kills the dead shell's number, which Windows may have
 * given to another program in the meantime. `killTree` already ended those programs: skip the list.
 */
export function skipConsoleList(proc: pty.IPty): void {
  const agent = (proc as unknown as { _agent?: { _getConsoleProcessList?: unknown } })._agent;
  if (agent && typeof agent._getConsoleProcessList === 'function') {
    agent._getConsoleProcessList = () => Promise.resolve([]);
  }
}

/**
 * Counts the processes each shell started from one list of every process (number and parent),
 * shared by all terminals: while a list is being read, every caller waits for it, and once read it
 * serves for `maxAgeMs`. Under Windows a list costs a PowerShell start and a WMI query (about a
 * second); reading one per question, four times a second per agent being relaunched, saturated
 * the machine when `pnpm demarrer` relaunched every agent at once.
 */
export function sharedChildCounter(
  list: () => Promise<Array<[pid: number, parent: number]>>,
  maxAgeMs = 2000,
): (pid: number) => Promise<number> {
  let pending: Promise<Array<[number, number]>> | undefined;
  let rows: Array<[number, number]> | undefined;
  let readAt = 0;
  return async (pid) => {
    if (!rows || Date.now() - readAt > maxAgeMs) {
      pending ??= list().finally(() => {
        pending = undefined;
      });
      const read = pending;
      rows = await read;
      readAt = Date.now();
    }
    return rows.filter(([, parent]) => parent === pid).length;
  };
}

/** Every process of the machine with its parent, as `<pid> <parent>` lines from PowerShell. */
async function windowsProcesses(): Promise<Array<[number, number]>> {
  const { stdout } = await execFileAsync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId | ' +
        "ForEach-Object { [string]$_.ProcessId + ' ' + $_.ParentProcessId }",
    ],
    { timeout: 10_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
  );
  const rows = stdout
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/).map(Number))
    .filter((pair): pair is [number, number] => pair.length === 2 && pair.every(Number.isFinite));
  // This server runs, so an empty list was not read: it must not pass for « nothing runs ».
  if (rows.length === 0) throw new Error('liste des programmes illisible');
  return rows;
}

/** Number of processes whose parent is `pid`: commands started from that shell. */
const windowsChildCount = sharedChildCounter(windowsProcesses);

/**
 * Length of the line being typed after these keys. A completion or a paste adds text that is not
 * counted here: from then on the line is only over once sent or cleared, never guessed erased.
 */
function lineLength(before: number, data: string): number {
  if (data.startsWith('\x1b[200~')) return Infinity;
  let length = before;
  for (const key of data) {
    // Enter sends it, Ctrl+C and Ctrl+U clear it.
    if (key === '\r' || key === '\n' || key === '\x03' || key === '\x15') length = 0;
    else if (key === '\x7f' || key === '\b') length = Math.max(0, length - 1);
    else if (key === '\t') length = Infinity;
    else if (key >= ' ') length++;
  }
  return length;
}

/** Owns one real pty per terminal and fans its output out to listeners. */
export class TerminalManager {
  private readonly terminals = new Map<string, Terminal>();
  private maxTerminals: number;
  private readonly shell: string;
  private readonly shells: ShellChoice[];
  private readonly defaultCwd: string;
  private readonly agentShell?: AgentShell;
  private readonly countChildren?: (pid: number) => Promise<number>;
  private readonly listProcesses: () => Promise<ProcessRow[]>;
  private counter = 0;
  /** Told when a place may have freed up under the limit (ADR-0031). */
  private readonly freedListeners = new Set<() => void>();

  constructor(options: TerminalManagerOptions = {}) {
    this.maxTerminals = options.maxTerminals ?? 8;
    this.shell = options.shell ?? defaultShell();
    this.shells = options.shells ?? detectShells();
    this.defaultCwd = options.defaultCwd ?? os.homedir();
    this.agentShell = options.agentShell;
    this.countChildren =
      options.countChildren ?? (process.platform === 'win32' ? windowsChildCount : undefined);
    this.listProcesses = options.listProcesses ?? machineProcesses;
  }

  /** Terminals running now (agents included) and the most allowed at once. */
  limit(): { active: number; max: number } {
    const active = [...this.terminals.values()].filter((t) => !t.info.exited).length;
    return { active, max: this.maxTerminals };
  }

  /** Changes the limit while the server runs; the terminals already open stay. */
  setMaxTerminals(max: number): void {
    const raised = max > this.maxTerminals;
    this.maxTerminals = max;
    if (raised) this.freed();
  }

  /** Calls `listener` each time a terminal ends or the limit goes up. Returns its removal. */
  onFreed(listener: () => void): () => void {
    this.freedListeners.add(listener);
    return () => this.freedListeners.delete(listener);
  }

  private freed(): void {
    // After the caller is done with the terminal it ended.
    setImmediate(() => {
      for (const listener of this.freedListeners) listener();
    });
  }

  /** Shells the UI can offer, and the one used when none is chosen. */
  listShells(): ShellsResponse {
    const fallback = this.shells.find((s) => programName(s.file) === programName(this.shell));
    return {
      shells: this.shells.map(({ id, label }) => ({ id, label })),
      default: fallback?.id ?? this.shells[0]?.id ?? '',
    };
  }

  hasShell(id: string | undefined): boolean {
    return this.shells.some((s) => s.id === id);
  }

  /**
   * Opens a terminal. `env` adds variables to its shell (`null` removes one): only the server
   * gives them, for an agent served by another provider (ADR-0036), never the page. `agent`: the
   * terminal of an agent, which never waits for an SSH passphrase (ADR-0067).
   */
  create(
    request: CreateTerminalRequest = {},
    env: Record<string, string | null> = {},
    options: { agent?: boolean } = {},
  ): TerminalInfo {
    if (this.limit().active >= this.maxTerminals) {
      throw new TerminalLimitError(
        `Limite de ${this.maxTerminals} terminaux actifs atteinte (tous les onglets ensemble) : relevez-la dans Réglages > Projet`,
      );
    }
    const choice = request.shell ? this.shells.find((s) => s.id === request.shell) : undefined;
    if (request.shell && !choice) {
      throw new UnknownShellError(`Terminal inconnu sur cette machine : ${request.shell}`);
    }
    const shell = choice?.file ?? this.shell;

    const cols = clamp(request.cols ?? 80, 10, 500);
    const rows = clamp(request.rows ?? 24, 5, 200);
    const vars: Record<string, string | null | undefined> = {
      LANG: 'C.UTF-8',
      ...process.env,
      ...choice?.env,
      ...env,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
    };
    // Names are case-insensitive on Windows: a removed variable goes whatever its case.
    const removed = new Set(
      Object.entries(env)
        .filter(([, value]) => value === null)
        .map(([name]) => name.toUpperCase()),
    );
    for (const [name, value] of Object.entries(vars)) {
      if (value === null || value === undefined || removed.has(name.toUpperCase())) {
        delete vars[name];
      }
    }
    withLocalBin(vars);
    let args = choice?.args ?? [];
    if (options.agent && this.agentShell) {
      const key = Object.keys(vars).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
      vars[key] = [this.agentShell.stubs, vars[key]].filter(Boolean).join(path.delimiter);
      // The `bash` the page names for an agent is not the person's SHELL: either way it must
      // not read a ~/.bashrc that asks for a passphrase.
      if (this.agentShell.rcfile && programName(shell) === 'bash' && !choice?.args) {
        args = ['--rcfile', this.agentShell.rcfile, '-i'];
      }
    }
    const mirror = new headless.Terminal({
      cols,
      rows,
      scrollback: MIRROR_LINES,
      allowProposedApi: true,
      ...(REFLOW ? {} : { windowsPty: WINDOWS_PTY }),
    });
    const mouse = followMouse(mirror);
    const drawing = new serialize.SerializeAddon();
    // Typed for the terminal of a page, made to work with this one too.
    drawing.activate(onScreenOnly(mirror) as unknown as Parameters<typeof drawing.activate>[0]);
    const proc = pty.spawn(shell, args, {
      name: 'xterm-256color',
      cols,
      rows,
      cwd: request.cwd ?? this.defaultCwd,
      env: vars as Record<string, string>,
    });

    this.counter += 1;
    const id = randomUUID();
    const terminal: Terminal = {
      info: {
        id,
        title: request.title ?? `Terminal ${this.counter}`,
        pid: proc.pid,
        cols,
        rows,
        createdAt: Date.now(),
        exited: false,
      },
      pty: proc,
      shell,
      scrollback: '',
      mirror,
      drawing,
      mouse,
      lastOutputAt: Date.now(),
      events: new EventEmitter(),
    };

    proc.onData((data) => {
      terminal.scrollback = (terminal.scrollback + data).slice(-SCROLLBACK_LIMIT);
      mirror.write(data);
      terminal.lastOutputAt = Date.now();
      terminal.events.emit('data', data);
    });
    proc.onExit(({ exitCode }) => {
      terminal.info.exited = true;
      terminal.info.exitCode = exitCode;
      terminal.events.emit('exit', exitCode);
      this.freed();
    });

    this.terminals.set(id, terminal);
    return { ...terminal.info };
  }

  list(): TerminalInfo[] {
    return [...this.terminals.values()].map((t) => ({ ...t.info }));
  }

  get(id: string): TerminalInfo | undefined {
    const terminal = this.terminals.get(id);
    return terminal ? { ...terminal.info } : undefined;
  }

  /**
   * Resolves once the shell shows its prompt and stays quiet, so that a command typed in is not
   * lost: PowerShell drops what is typed while it is still loading. False after `timeoutMs`.
   */
  async whenReady(id: string, timeoutMs = 15_000): Promise<boolean> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      if (this.atPrompt(id)) return true;
      const terminal = this.terminals.get(id);
      if (!terminal || terminal.info.exited || Date.now() > end) return false;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  /**
   * Whether a terminal shows a shell prompt and has stayed quiet for a moment. With `since`, a
   * prompt written after that time only: the shell is back after a command typed then.
   */
  atPrompt(id: string, since = 0): boolean {
    const terminal = this.terminals.get(id);
    if (!terminal || terminal.info.exited || terminal.lastOutputAt <= since) return false;
    const quiet = Date.now() - terminal.lastOutputAt >= 300;
    return quiet && PROMPT.test(terminal.scrollback.slice(-500).replace(ANSI, '').trimEnd());
  }

  /** Keys typed by the person in the page: kept apart so that Polyagent does not cut in. */
  input(id: string, data: string): void {
    const terminal = this.terminals.get(id);
    if (!terminal || terminal.info.exited) return;
    // The page's terminal also answers the program on its own (cursor position, focus,
    // colors): escape sequences, which are not the person typing. A paste is.
    if (!data.startsWith('\x1b') || data.startsWith('\x1b[200~')) {
      terminal.lastInputAt = Date.now();
      terminal.lineLength = lineLength(terminal.lineLength ?? 0, data);
      terminal.lineOpen = terminal.lineLength > 0;
    }
    terminal.pty.write(data);
  }

  /**
   * Whether the person is typing in a terminal: a key in the last seconds, or a line started
   * and not sent for less than five minutes (they may stop to look something up). A line typed
   * by Polyagent then would mix with it.
   */
  typing(id: string): boolean {
    const at = this.terminals.get(id)?.lastInputAt;
    if (!at) return false;
    const since = Date.now() - at;
    return since < 3000 || (Boolean(this.terminals.get(id)?.lineOpen) && since < 300_000);
  }

  write(id: string, data: string): void {
    const terminal = this.terminals.get(id);
    if (terminal && !terminal.info.exited) terminal.pty.write(data);
  }

  /**
   * True when a program other than the shell runs in the foreground (an agent CLI), so text
   * typed into the terminal goes to that program rather than being run as a command. When in
   * doubt, false.
   */
  async isBusy(id: string): Promise<boolean> {
    return (await this.foreground(id)) === true;
  }

  /**
   * True only when it is sure that no program runs in this terminal any more: back at the shell, or
   * the shell itself ended. Unlike `!isBusy`, a list of processes that cannot be read is no proof.
   */
  async atShell(id: string): Promise<boolean> {
    return this.terminals.get(id)?.info.exited || (await this.foreground(id)) === false;
  }

  /** Whether a program other than the shell runs in the foreground; undefined when in doubt. */
  private async foreground(id: string): Promise<boolean | undefined> {
    const terminal = this.terminals.get(id);
    if (!terminal || terminal.info.exited) return undefined;
    // On Windows, node-pty's `process` is a fixed name: look for programs the shell started.
    if (this.countChildren) {
      try {
        return (await this.countChildren(terminal.pty.pid)) > 0;
      } catch {
        return undefined;
      }
    }
    let current: string;
    try {
      current = terminal.pty.process;
    } catch {
      return undefined;
    }
    return current ? programName(current) !== programName(terminal.shell) : undefined;
  }

  /**
   * The commands the AI of a terminal started for its work and that still run (ADR-0041), by
   * program name. `firstLineAt` is when a line was first typed to that AI, `program` the AI's
   * program (`claude`). Empty when in doubt (terminal gone, processes unreadable).
   */
  async commands(id: string, firstLineAt?: number, program?: string): Promise<string[]> {
    const terminal = this.terminals.get(id);
    if (!terminal || terminal.info.exited) return [];
    try {
      const rows = await this.listProcesses();
      return commandsStarted(rows, terminal.pty.pid, firstLineAt, program).map((row) => row.name);
    } catch {
      return [];
    }
  }

  resize(id: string, cols: number, rows: number): void {
    const terminal = this.terminals.get(id);
    if (!terminal || terminal.info.exited) return;
    const size = { cols: clamp(cols, 10, 500), rows: clamp(rows, 5, 200) };
    // Same size: the program would redraw everything for nothing.
    if (size.cols === terminal.info.cols && size.rows === terminal.info.rows) return;
    Object.assign(terminal.info, size);
    terminal.pty.resize(size.cols, size.rows);
    // After the output already received, drawn for the size before.
    terminal.mirror.write('', () => terminal.mirror.resize(size.cols, size.rows));
    terminal.events.emit('size', size);
  }

  /**
   * Shows a terminal to a page: first what it looks like now, then its output. Played again, the
   * raw output would mix what was drawn for every size the terminal has had (ADR-0082). `onSize`:
   * another page may have changed the size, and the program draws for that one (ADR-0095).
   */
  view(
    id: string,
    onState: (state: TerminalState) => void,
    onData: (data: string) => void,
    onExit: (code: number) => void,
    onSize: (size: { cols: number; rows: number }) => void = () => {},
  ): (() => void) | undefined {
    const terminal = this.terminals.get(id);
    if (!terminal) return undefined;
    // What comes while the mirror finishes drawing what is before it, in order.
    let waiting: (() => void)[] | undefined = [];
    let exitCode: number | undefined;
    let closed = false;
    const inTurn = (tell: () => void) => (waiting ? void waiting.push(tell) : tell());
    const data = (text: string) => inTurn(() => onData(text));
    const size = (next: { cols: number; rows: number }) => inTurn(() => onSize(next));
    const exit = (code: number) => (waiting ? void (exitCode = code) : onExit(code));
    terminal.events.on('data', data);
    terminal.events.on('size', size);
    terminal.events.on('exit', exit);
    if (terminal.info.exited) exitCode = terminal.info.exitCode ?? 0;
    terminal.mirror.write('', () => {
      if (closed) return;
      const { cols, rows } = terminal.mirror;
      const { asked } = terminal.mouse;
      const data = terminal.drawing.serialize() + (asked ? `\x1b[?${asked}h` : '');
      onState({ cols, rows, reflow: REFLOW, data });
      const late = waiting ?? [];
      waiting = undefined;
      late.forEach((tell) => tell());
      if (exitCode !== undefined) onExit(exitCode);
    });
    return () => {
      closed = true;
      terminal.events.off('data', data);
      terminal.events.off('size', size);
      terminal.events.off('exit', exit);
    };
  }

  /**
   * Subscribes to a terminal's output. The current scrollback is delivered first so the
   * client sees the history. Returns an unsubscribe function, or undefined if unknown.
   */
  attach(
    id: string,
    onData: (data: string) => void,
    onExit: (code: number) => void,
  ): (() => void) | undefined {
    const terminal = this.terminals.get(id);
    if (!terminal) return undefined;
    if (terminal.scrollback) onData(terminal.scrollback);
    if (terminal.info.exited) {
      onExit(terminal.info.exitCode ?? 0);
      return () => {};
    }
    terminal.events.on('data', onData);
    terminal.events.on('exit', onExit);
    return () => {
      terminal.events.off('data', onData);
      terminal.events.off('exit', onExit);
    };
  }

  kill(id: string): boolean {
    return this.end(id) !== undefined;
  }

  /**
   * Closes a terminal and waits until the programs started in it are gone (5 s at most), so
   * that their folder can be removed: Windows refuses to remove a folder a program still uses.
   */
  async stop(id: string): Promise<void> {
    await this.end(id);
  }

  private end(id: string): Promise<void> | undefined {
    const terminal = this.terminals.get(id);
    if (!terminal) return undefined;
    let gone = Promise.resolve();
    if (!terminal.info.exited) {
      const proc = terminal.pty;
      const exited = new Promise<void>((resolve) => proc.onExit(() => resolve()));
      const killPty = () => {
        try {
          if (process.platform === 'win32') skipConsoleList(proc);
          proc.kill();
        } catch {
          // already gone
        }
      };
      // Under Windows, closing the shell leaves the programs it started running (Claude Code,
      // its MCP servers…): end the whole tree first.
      const killed =
        process.platform === 'win32' ? killTree(proc.pid).then(killPty) : (killPty(), undefined);
      gone = Promise.race([
        Promise.all([killed, exited]).then(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 5000).unref()),
      ]);
      // Tell attached clients now: the pty's own exit event fires after listeners are removed.
      terminal.info.exited = true;
      terminal.events.emit('exit', terminal.info.exitCode ?? 0);
    }
    terminal.events.removeAllListeners();
    this.terminals.delete(id);
    this.freed();
    return gone;
  }

  killAll(): void {
    for (const id of [...this.terminals.keys()]) this.kill(id);
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.floor(value)));
}
