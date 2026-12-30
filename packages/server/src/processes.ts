import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/** One process of the machine: who started it, what it is, and when it started. */
export interface ProcessRow {
  pid: number;
  parent: number;
  /** Program name, without its folder (`bash.exe`, `java`). */
  name: string;
  /** When it started, in milliseconds since the epoch. */
  startedAt: number;
}

/**
 * Processes that only carry a console: they come and go with the others and are never a
 * command the AI started.
 */
const IGNORED = new Set(['conhost.exe', 'openconsole.exe']);

/**
 * An AI with no line typed yet (its task came with its command): what it starts in its first
 * moments is its own (MCP servers), what it starts later is a command of its work.
 */
export const AI_STARTUP_MS = 20_000;

/**
 * The commands the AI of a terminal started for its work and that still run (ADR-0041).
 *
 * The terminal's shell runs the AI, sometimes through a launcher (`cmd`, `node`). The AI starts
 * two kinds of processes itself: its own servers (MCP), there from its start and for as long as
 * it lives, and the commands of its work (a build, tests). Nothing in a process says which it is,
 * except when it started: a process the AI started before the first line typed to it is its own.
 * What a server starts later (a browser, when the AI uses it) is not a command either: only what
 * the AI starts itself counts.
 *
 * `firstLineAt` is when Polyagent first typed a line to this AI; without it, the AI's first
 * `AI_STARTUP_MS` stand for it. `program` is the AI's program (`claude`), to find it under its
 * launchers; without a process of that name, the AI is the end of the chain of single programs
 * under the shell.
 */
export function commandsStarted(
  rows: ProcessRow[],
  shellPid: number,
  firstLineAt?: number,
  program?: string,
): ProcessRow[] {
  const children = new Map<number, ProcessRow[]>();
  for (const row of rows) {
    if (IGNORED.has(row.name.toLowerCase()) || row.pid === row.parent) continue;
    children.set(row.parent, [...(children.get(row.parent) ?? []), row]);
  }
  const wanted = program?.toLowerCase();
  const named = (row: ProcessRow) => row.name.toLowerCase().replace(/\.exe$/, '') === wanted;
  const commands: ProcessRow[] = [];
  // The programs the shell runs: the AI or its launcher (one, usually).
  for (const top of children.get(shellPid) ?? []) {
    const own = firstLineAt ?? top.startedAt + AI_STARTUP_MS;
    const seen = new Set<number>([shellPid, top.pid]);
    let ai = top;
    // Down the launchers, each with a single program there from the start, to the AI.
    while (!(wanted && named(ai))) {
      const below = (children.get(ai.pid) ?? []).filter((child) => !seen.has(child.pid));
      const next = wanted
        ? below.find((child) => child.startedAt <= own && named(child))
        : undefined;
      const only = below.length === 1 && below[0].startedAt <= own ? below[0] : undefined;
      const step = next ?? only;
      if (!step) break;
      seen.add(step.pid);
      ai = step;
    }
    commands.push(
      ...(children.get(ai.pid) ?? []).filter(
        (child) => !seen.has(child.pid) && child.startedAt > own,
      ),
    );
  }
  return commands;
}

/** Every process of the machine, from PowerShell: `<pid> <parent> <start ms> <name>` lines. */
async function windowsRows(): Promise<ProcessRow[]> {
  const { stdout } = await execFileAsync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate,Name | ' +
        'ForEach-Object { $t = if ($_.CreationDate) ' +
        '{ ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() } else { 0 }; ' +
        "[string]$_.ProcessId + ' ' + $_.ParentProcessId + ' ' + $t + ' ' + $_.Name }",
    ],
    { timeout: 10_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
  );
  return stdout.split(/\r?\n/).flatMap((line) => {
    const match = /^(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/.exec(line.trim());
    if (!match) return [];
    return [
      {
        pid: Number(match[1]),
        parent: Number(match[2]),
        startedAt: Number(match[3]),
        name: match[4].trim(),
      },
    ];
  });
}

/** `[[dd-]hh:]mm:ss`, the elapsed time `ps` prints, in milliseconds. */
export function elapsedMs(text: string): number | undefined {
  const match = /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec(text.trim());
  if (!match) return undefined;
  const [days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  return (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;
}

/** Every process of the machine, from `ps` (Linux, macOS). */
async function unixRows(): Promise<ProcessRow[]> {
  const { stdout } = await execFileAsync('ps', ['-eo', 'pid=,ppid=,etime=,comm='], {
    timeout: 10_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  const now = Date.now();
  return stdout.split('\n').flatMap((line) => {
    const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+)$/.exec(line);
    if (!match) return [];
    const elapsed = elapsedMs(match[3]);
    if (elapsed === undefined) return [];
    const name = match[4].trim().split('/').pop() ?? '';
    return [{ pid: Number(match[1]), parent: Number(match[2]), startedAt: now - elapsed, name }];
  });
}

/**
 * One list of every process, shared by all terminals: callers wait for a list being read, and a
 * list read serves for `maxAgeMs` (under Windows, a list costs a PowerShell start).
 */
export function sharedProcessList(
  list: () => Promise<ProcessRow[]>,
  maxAgeMs = 5000,
): () => Promise<ProcessRow[]> {
  let pending: Promise<ProcessRow[]> | undefined;
  let rows: ProcessRow[] | undefined;
  let readAt = 0;
  return async () => {
    if (!rows || Date.now() - readAt > maxAgeMs) {
      pending ??= list().finally(() => {
        pending = undefined;
      });
      const read = pending;
      rows = await read;
      readAt = Date.now();
    }
    return rows;
  };
}

/** Every process of this machine, read at most once every few seconds. */
export const machineProcesses = sharedProcessList(
  process.platform === 'win32' ? windowsRows : unixRows,
);
