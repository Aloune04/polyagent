import { describe, expect, it } from 'vitest';
import {
  AI_STARTUP_MS,
  commandsStarted,
  elapsedMs,
  machineProcesses,
  sharedProcessList,
  type ProcessRow,
} from '../src/processes.js';

const SHELL = 100;
const AI = 200;
const T0 = 1_000_000;

function row(pid: number, parent: number, name: string, startedAt: number): ProcessRow {
  return { pid, parent, name, startedAt };
}

/** A shell running an AI started at T0, with its MCP server there from the start. */
function tree(...more: ProcessRow[]): ProcessRow[] {
  return [
    row(SHELL, 1, 'bash', T0 - 5000),
    row(AI, SHELL, 'claude.exe', T0),
    row(210, AI, 'node.exe', T0 + 2000),
    ...more,
  ];
}

describe('commandsStarted (ADR-0041)', () => {
  it('finds no command in an AI that only has its own servers', () => {
    expect(commandsStarted(tree(), SHELL, T0 + 30_000)).toEqual([]);
  });

  it('finds the command started after the first line typed to the AI', () => {
    const tests = row(300, AI, 'bash.exe', T0 + 60_000);
    const found = commandsStarted(
      tree(tests, row(301, 300, 'java', T0 + 61_000)),
      SHELL,
      T0 + 30_000,
    );
    // The command, once: what it starts in turn is the same command.
    expect(found).toEqual([tests]);
  });

  it('does not take what a server of the AI starts later for a command (a browser)', () => {
    const browser = row(211, 210, 'chrome.exe', T0 + 600_000);
    expect(commandsStarted(tree(browser), SHELL, T0 + 30_000, 'claude')).toEqual([]);
    // Nor with a second server next to it, when the AI's program is not known by name.
    const second = row(212, AI, 'uv.exe', T0 + 3000);
    expect(commandsStarted(tree(browser, second), SHELL, T0 + 30_000)).toEqual([]);
  });

  it('finds the AI by its name under its launchers, whatever runs next to it', () => {
    const rows = [
      row(SHELL, 1, 'powershell.exe', T0 - 5000),
      row(150, SHELL, 'cmd.exe', T0),
      row(AI, 150, 'Claude.exe', T0 + 500),
      row(210, AI, 'cmd.exe', T0 + 2000),
      row(211, 210, 'node.exe', T0 + 2500),
      row(212, 211, 'chrome.exe', T0 + 400_000),
      row(300, AI, 'bash.exe', T0 + 90_000),
    ];
    expect(commandsStarted(rows, SHELL, T0 + 30_000, 'claude').map((r) => r.pid)).toEqual([300]);
  });

  it('ignores the processes that only carry a console', () => {
    const consoleHost = row(302, AI, 'conhost.exe', T0 + 60_000);
    expect(commandsStarted(tree(consoleHost), SHELL, T0 + 30_000)).toEqual([]);
  });

  it('looks through a launcher between the shell and the AI', () => {
    const rows = [
      row(SHELL, 1, 'powershell.exe', T0 - 5000),
      row(150, SHELL, 'cmd.exe', T0),
      row(AI, 150, 'node.exe', T0 + 500),
      row(300, AI, 'bash.exe', T0 + 90_000),
    ];
    expect(commandsStarted(rows, SHELL, T0 + 30_000).map((r) => r.pid)).toEqual([300]);
  });

  it('without a line typed, takes the first moments of the AI as its start', () => {
    const early = row(220, AI, 'node.exe', T0 + AI_STARTUP_MS - 1);
    const later = row(300, AI, 'bash.exe', T0 + AI_STARTUP_MS + 1);
    expect(commandsStarted(tree(early, later), SHELL)).toEqual([later]);
  });

  it('finds nothing under a shell that runs no program, nor in the other terminals', () => {
    const other = [
      row(900, 1, 'bash', T0),
      row(901, 900, 'claude', T0),
      row(902, 901, 'mvn', T0 + 99_000),
    ];
    expect(commandsStarted([row(SHELL, 1, 'bash', T0), ...other], SHELL, T0)).toEqual([]);
  });

  it('survives a list where a process is its own ancestor', () => {
    const rows = [row(SHELL, AI, 'bash', T0), row(AI, SHELL, 'claude', T0)];
    expect(commandsStarted(rows, SHELL, T0 + 1)).toEqual([]);
  });
});

describe('elapsedMs', () => {
  it('reads the elapsed time printed by ps', () => {
    expect(elapsedMs('00:07')).toBe(7000);
    expect(elapsedMs('12:05')).toBe(725_000);
    expect(elapsedMs('01:02:03')).toBe(3_723_000);
    expect(elapsedMs('2-01:00:00')).toBe(176_400_000);
    expect(elapsedMs('hier')).toBeUndefined();
  });
});

describe('sharedProcessList', () => {
  it('reads one list for callers asking together, and again once it is old', async () => {
    let reads = 0;
    const list = sharedProcessList(async () => {
      reads += 1;
      return [row(reads, 0, 'x', 0)];
    }, 20);
    const [a, b] = await Promise.all([list(), list()]);
    expect(reads).toBe(1);
    expect(a).toBe(b);
    await new Promise((r) => setTimeout(r, 40));
    expect((await list())[0].pid).toBe(2);
  });
});

describe('machineProcesses', () => {
  it('lists this very process, with its parent and a start in the past', async () => {
    const rows = await machineProcesses();
    const me = rows.find((r) => r.pid === process.pid);
    expect(me).toBeDefined();
    expect(me!.parent).toBe(process.ppid);
    expect(me!.name).toMatch(/node/i);
    expect(me!.startedAt).toBeGreaterThan(0);
    expect(me!.startedAt).toBeLessThanOrEqual(Date.now() + 1000);
  }, 20_000);
});
