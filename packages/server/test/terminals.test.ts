import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createRequire } from 'node:module';
import { WebSocket } from 'ws';
import type { ServerMessage, TerminalInfo } from '@multi-ide/shared';
import { createApp, type App } from '../src/app.js';
import type { ShellsResponse } from '@multi-ide/shared';
import {
  detectShells,
  sharedChildCounter,
  skipConsoleList,
  TerminalLimitError,
  TerminalManager,
  UnknownShellError,
  withLocalBin,
} from '../src/terminals.js';

const SHELL = 'bash';

function waitForOutput(
  manager: TerminalManager,
  id: string,
  needle: string,
  timeoutMs = 5000,
): Promise<string> {
  return new Promise((resolve, reject) => {
    let buffer = '';
    const timer = setTimeout(() => {
      detach?.();
      reject(new Error(`Timeout waiting for "${needle}". Got: ${buffer}`));
    }, timeoutMs);
    const detach = manager.attach(
      id,
      (data) => {
        buffer += data;
        if (buffer.includes(needle)) {
          clearTimeout(timer);
          detach?.();
          resolve(buffer);
        }
      },
      () => {},
    );
  });
}

async function until(check: () => boolean | Promise<boolean>, timeout = 5000) {
  const end = Date.now() + timeout;
  while (!(await check())) {
    if (Date.now() > end) throw new Error('Délai dépassé');
    await new Promise((r) => setTimeout(r, 50));
  }
}

describe('TerminalManager', () => {
  let manager: TerminalManager;
  afterEach(() => manager?.killAll());

  it('runs a command in a real pty', async () => {
    manager = new TerminalManager({ shell: SHELL });
    const { id } = manager.create();
    const output = waitForOutput(manager, id, 'hello-pty0');
    // Arithmetic expansion so the needle only appears in output, not in the echoed command.
    manager.write(id, 'echo hello-pty$((1-1))\r');
    expect(await output).toContain('hello-pty');
  });

  it('adds and removes variables given by the server, whatever their case', async () => {
    const before = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = 'cle-du-pc';
    try {
      manager = new TerminalManager({ shell: SHELL });
      const { id } = manager.create({}, { POLY_FOURNISSEUR: 'deepseek', anthropic_api_key: null });
      const output = waitForOutput(manager, id, 'f=deepseek k=aucune 7');
      manager.write(id, 'echo "f=$POLY_FOURNISSEUR k=${ANTHROPIC_API_KEY:-aucune} $((3+4))"\r');
      expect(await output).toContain('f=deepseek k=aucune 7');
    } finally {
      if (before === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = before;
    }
  });

  it('tells when the person is typing, not when the page answers the program', () => {
    manager = new TerminalManager({ shell: SHELL });
    const { id } = manager.create();
    // Cursor position and focus, sent by the page's terminal on its own.
    manager.input(id, '\x1b[12;1R');
    manager.input(id, '\x1b[I');
    expect(manager.typing(id)).toBe(false);
    manager.input(id, 'ls');
    expect(manager.typing(id)).toBe(true);
    manager.input(id, '\x1b[200~collé\x1b[201~');
    expect(manager.typing(id)).toBe(true);
  });

  it('takes a line erased as nobody typing any more', () => {
    vi.useFakeTimers();
    try {
      manager = new TerminalManager({ shell: SHELL });
      const { id } = manager.create();
      const typed = (...keys: string[]) => {
        for (const key of keys) manager.input(id, key);
        vi.advanceTimersByTime(4000);
        return manager.typing(id);
      };
      expect(typed('/', 'l')).toBe(true);
      expect(typed('\x7f')).toBe(true);
      expect(typed('\x7f')).toBe(false);
      expect(typed('é', '\x15')).toBe(false);
      // Completed or pasted: how much is left after an erased key is not known.
      expect(typed('/', '\t', '\x7f', '\x7f')).toBe(true);
      expect(typed('\x03')).toBe(false);
      expect(typed('\x1b[200~collé\x1b[201~', '\x7f')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps a line started and not sent as typing for five minutes', () => {
    vi.useFakeTimers();
    try {
      manager = new TerminalManager({ shell: SHELL });
      const { id } = manager.create();
      manager.input(id, 'texte@');
      vi.advanceTimersByTime(120_000);
      expect(manager.typing(id)).toBe(true);
      vi.advanceTimersByTime(190_000);
      expect(manager.typing(id)).toBe(false);
      manager.input(id, 'ls');
      manager.input(id, '\r');
      vi.advanceTimersByTime(4000);
      expect(manager.typing(id)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps three terminals independent', async () => {
    manager = new TerminalManager({ shell: SHELL });
    const ids = [manager.create(), manager.create(), manager.create()].map((t) => t.id);
    expect(new Set(ids).size).toBe(3);

    manager.write(ids[1], 'export MARK=only-in-two\r');
    for (const [i, id] of ids.entries()) {
      const done = waitForOutput(manager, id, `END${i}`);
      manager.write(id, `echo "[$MARK]"; echo END$((${i}))\r`);
      const out = await done;
      if (i === 1) expect(out).toContain('[only-in-two]');
      else expect(out).toContain('[]');
    }
  });

  it('enforces the active terminal limit', () => {
    manager = new TerminalManager({ shell: SHELL, maxTerminals: 2 });
    manager.create();
    manager.create();
    expect(() => manager.create()).toThrow(TerminalLimitError);
  });

  it('kills and forgets a terminal', () => {
    manager = new TerminalManager({ shell: SHELL });
    const { id } = manager.create();
    expect(manager.kill(id)).toBe(true);
    expect(manager.get(id)).toBeUndefined();
    expect(manager.list()).toHaveLength(0);
  });

  it('waits for the prompt before a command is typed in', async () => {
    manager = new TerminalManager({ shell: SHELL });
    const { id } = manager.create();
    const started = Date.now();
    await manager.whenReady(id, 5000);
    expect(Date.now() - started).toBeLessThan(5000);
    const out = waitForOutput(manager, id, 'ready0');
    manager.write(id, 'echo ready$((1-1))\r');
    await out;
  });

  it('stops waiting for a prompt that never comes', async () => {
    manager = new TerminalManager({ shell: SHELL });
    const { id } = manager.create();
    await manager.whenReady(id);
    const echoed = waitForOutput(manager, id, 'cat');
    manager.write(id, 'cat\r');
    await echoed;
    const started = Date.now();
    await manager.whenReady(id, 600);
    expect(Date.now() - started).toBeGreaterThanOrEqual(500);
  });

  it('waits until the programs of a closed terminal are gone', async () => {
    manager = new TerminalManager({ shell: SHELL });
    const { id, pid } = manager.create();
    const ready = waitForOutput(manager, id, 'ready0');
    manager.write(id, 'echo ready$((1-1)); sleep 300\r');
    await ready;
    await manager.stop(id);
    expect(manager.get(id)).toBeUndefined();
    expect(() => process.kill(pid, 0)).toThrow();
  });

  it('tells a program in the foreground from a bare shell', async () => {
    manager = new TerminalManager({ shell: SHELL });
    const { id } = manager.create();
    const ready = waitForOutput(manager, id, 'ready0');
    manager.write(id, 'echo ready$((1-1))\r');
    await ready;
    expect(await manager.isBusy(id)).toBe(false);
    manager.write(id, 'cat\r');
    await until(() => manager.isBusy(id));
    manager.write(id, '\x03');
    await until(async () => !(await manager.isBusy(id)));
  });

  it('counts the processes the shell started where the pty cannot name them (Windows)', async () => {
    let children: number | Error = 0;
    const asked: number[] = [];
    manager = new TerminalManager({
      shell: SHELL,
      countChildren: async (pid) => {
        asked.push(pid);
        if (children instanceof Error) throw children;
        return children;
      },
    });
    const { id, pid } = manager.create();
    expect(await manager.isBusy(id)).toBe(false);
    expect(await manager.atShell(id)).toBe(true);
    children = 1;
    expect(await manager.isBusy(id)).toBe(true);
    expect(await manager.atShell(id)).toBe(false);
    // When the check fails, nothing is typed into the terminal.
    children = new Error('powershell introuvable');
    expect(await manager.isBusy(id)).toBe(false);
    // Nor is the program said to have stopped (ADR-0087).
    expect(await manager.atShell(id)).toBe(false);
    expect(asked).toEqual(Array(6).fill(pid));
  });
});

describe('choice of shell', () => {
  let manager: TerminalManager;
  afterEach(() => manager?.killAll());

  it('runs the shell chosen for a terminal, with its settings', async () => {
    manager = new TerminalManager({
      shell: SHELL,
      shells: [
        { id: 'bash', label: 'bash', file: 'bash' },
        { id: 'sh', label: 'sh', file: 'sh', env: { MARK: 'choisi' } },
      ],
    });
    expect(manager.listShells()).toEqual({
      shells: [
        { id: 'bash', label: 'bash' },
        { id: 'sh', label: 'sh' },
      ],
      default: 'bash',
    });
    const { id } = manager.create({ shell: 'sh' });
    const out = waitForOutput(manager, id, 'sh-choisi-0');
    manager.write(id, 'echo "$0-$MARK-$((1-1))"\r');
    await out;
    // The bare chosen shell is not taken for a program running in it.
    expect(await manager.isBusy(id)).toBe(false);
    expect(() => manager.create({ shell: 'fish' })).toThrow(UnknownShellError);
  });

  it('offers PowerShell, Git Bash and the command prompt on Windows', () => {
    const files = new Set(['C:\\Program Files\\Git\\usr\\bin\\bash.exe']);
    const shells = detectShells('win32', { ProgramFiles: 'C:\\Program Files' }, (f) =>
      files.has(f),
    );
    expect(shells.map((s) => s.id)).toEqual(['powershell', 'gitbash', 'cmd']);
    expect(shells[1]).toMatchObject({
      label: 'Git Bash',
      // The shell itself, not Git's bin\bash.exe launcher.
      file: 'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
      args: ['--login', '-i'],
      env: { MSYSTEM: 'MINGW64', CHERE_INVOKING: '1' },
    });
  });

  it('finds Git Bash from the PATH, and leaves it out without Git', () => {
    const elsewhere = 'D:\\Outils\\Git\\usr\\bin\\bash.exe';
    const env = { ProgramFiles: 'C:\\Program Files', Path: 'C:\\Windows;D:\\Outils\\Git\\cmd' };
    expect(detectShells('win32', env, (f) => f === elsewhere)[1]?.file).toBe(elsewhere);
    expect(detectShells('win32', env, () => false).map((s) => s.label)).toEqual([
      'PowerShell',
      'Invite de commandes',
    ]);
  });

  it('lists the usual shells elsewhere', () => {
    const shells = detectShells('linux', {}, (f) => ['/bin/bash', '/usr/bin/zsh'].includes(f));
    expect(shells).toEqual([
      { id: 'bash', label: 'bash', file: '/bin/bash' },
      { id: 'zsh', label: 'zsh', file: '/usr/bin/zsh' },
    ]);
  });
});

describe('HTTP + WebSocket API', () => {
  let app: App;
  let base: string;

  afterEach(async () => {
    await app?.close();
  });

  async function start() {
    app = createApp({ terminals: new TerminalManager({ shell: SHELL }) });
    await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve));
    const { port } = app.server.address() as AddressInfo;
    base = `127.0.0.1:${port}`;
  }

  it('serves the built page in compiled mode, and index.html for its other addresses', async () => {
    const base = await fs.mkdtemp(path.join(os.tmpdir(), 'page-'));
    const dir = path.join(base, 'dist');
    await fs.mkdir(path.join(dir, 'assets'), { recursive: true });
    await fs.writeFile(path.join(base, 'secret.txt'), 'secret');
    await fs.writeFile(path.join(dir, 'index.html'), '<div id="root"></div>');
    await fs.writeFile(path.join(dir, 'assets', 'index-abc123.js'), 'console.log(1)');
    app = createApp({ terminals: new TerminalManager({ shell: SHELL }), clientDir: dir });
    await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve));
    const { port } = app.server.address() as AddressInfo;
    const get = (route: string) => fetch(`http://127.0.0.1:${port}${route}`);

    const home = await get('/');
    expect(await home.text()).toBe('<div id="root"></div>');
    expect(home.headers.get('cache-control')).toBe('no-store');
    const script = await get('/assets/index-abc123.js');
    expect(script.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(script.headers.get('cache-control')).toContain('immutable');
    expect(await (await get('/projets/demo')).text()).toBe('<div id="root"></div>');
    expect((await get('/assets/absent.js')).status).toBe(404);
    // A file next to the page folder stays out of reach, even with an encoded '../'.
    expect((await get('/..%2Fsecret.txt')).status).toBe(404);
    expect((await get('/assets/..%2F..%2Fsecret.txt')).status).toBe(404);
    expect(await (await get('/api/health')).json()).toEqual({ ok: true });
    expect(await (await get('/api/environnement')).json()).toEqual({ environnement: 'local' });
    expect((await get('/api/absent')).status).toBe(404);
    await fs.rm(base, { recursive: true, force: true });
  });

  it('creates, lists and deletes terminals over REST', async () => {
    await start();
    const created = (await (
      await fetch(`http://${base}/api/terminals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cols: 100, rows: 30 }),
      })
    ).json()) as TerminalInfo;
    expect(created.cols).toBe(100);

    const list = (await (await fetch(`http://${base}/api/terminals`)).json()) as TerminalInfo[];
    expect(list.map((t) => t.id)).toEqual([created.id]);

    const del = await fetch(`http://${base}/api/terminals/${created.id}`, { method: 'DELETE' });
    expect(del.status).toBe(200);
    const again = await fetch(`http://${base}/api/terminals/${created.id}`, { method: 'DELETE' });
    expect(again.status).toBe(404);
  });

  it('lists the shells and refuses an unknown one', async () => {
    await start();
    const shells = (await (await fetch(`http://${base}/api/shells`)).json()) as ShellsResponse;
    expect(shells.shells.map((s) => s.id)).toContain('bash');
    expect(shells.default).toBe('bash');
    const res = await fetch(`http://${base}/api/terminals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shell: 'inconnu' }),
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/Terminal inconnu/);
  });

  it('streams pty output and accepts input over WebSocket', async () => {
    await start();
    const { id } = app.terminals.create();
    const ws = new WebSocket(`ws://${base}/ws/terminals/${id}`);
    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });

    const received = new Promise<string>((resolve, reject) => {
      let buffer = '';
      const timer = setTimeout(() => reject(new Error(buffer)), 5000);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as ServerMessage;
        if (msg.type === 'output') buffer += msg.data;
        if (buffer.includes('from-ws-42')) {
          clearTimeout(timer);
          resolve(buffer);
        }
      });
    });
    ws.send(JSON.stringify({ type: 'input', data: 'echo from-ws-$((40+2))\r' }));
    expect(await received).toContain('from-ws-42');

    ws.send(JSON.stringify({ type: 'resize', cols: 120, rows: 40 }));
    await new Promise((r) => setTimeout(r, 100));
    expect(app.terminals.get(id)).toMatchObject({ cols: 120, rows: 40 });
    ws.close();
  });

  it('shows a page what the terminal looks like now, whatever sizes it has had (ADR-0082)', async () => {
    await start();
    const { id } = app.terminals.create({ cols: 90, rows: 20 });
    let raw = '';
    app.terminals.attach(
      id,
      (data) => (raw += data),
      () => {},
    );
    await app.terminals.whenReady(id);
    app.terminals.write(id, 'for i in $(seq 1 30); do echo ligne-$i-fin; done\r');
    await vi.waitFor(() => expect(raw).toContain('ligne-30-fin'), 5000);
    for (const cols of [160, 90, 200]) {
      app.terminals.resize(id, cols, 30);
      await new Promise((r) => setTimeout(r, 200));
    }
    const ws = new WebSocket(`ws://${base}/ws/terminals/${id}`);
    const first = await new Promise<ServerMessage>((resolve, reject) => {
      ws.once('message', (raw) => resolve(JSON.parse(raw.toString()) as ServerMessage));
      ws.once('error', reject);
    });
    ws.close();
    if (first.type !== 'state') throw new Error(`état attendu : ${first.type}`);
    expect(first).toMatchObject({ cols: 200, rows: 30, reflow: process.platform !== 'win32' });
    const seen = Array.from(
      { length: 30 },
      (_, i) => first.data.split(`ligne-${i + 1}-fin`).length - 1,
    );
    // Windows' console sometimes loses the line at the top of its screen, never repeats one.
    expect(Math.max(...seen)).toBe(1);
    const lost = seen.filter((n) => n === 0).length;
    expect(lost).toBeLessThanOrEqual(process.platform === 'win32' ? 2 : 0);
  });

  it('rejects WebSocket connections for unknown terminals', async () => {
    await start();
    const ws = new WebSocket(`ws://${base}/ws/terminals/nope`);
    const error = await new Promise<Error>((resolve) => ws.once('error', resolve));
    expect(error.message).toContain('404');
  });
});

describe('withLocalBin', () => {
  it('adds ~/.local/bin at the end of the PATH when it exists (Windows: key Path)', () => {
    const vars: Record<string, string> = { Path: 'C:\\Windows;C:\\nodejs' };
    withLocalBin(vars, 'C:\\Users\\a', () => true, true);
    expect(vars).toEqual({ Path: 'C:\\Windows;C:\\nodejs;C:\\Users\\a\\.local\\bin' });
  });

  it('changes nothing when the folder is already there, whatever its case', () => {
    const vars: Record<string, string> = { Path: 'C:\\USERS\\A\\.local\\bin\\;C:\\Windows' };
    withLocalBin(vars, 'C:\\Users\\a', () => true, true);
    expect(vars.Path).toBe('C:\\USERS\\A\\.local\\bin\\;C:\\Windows');
  });

  it('changes nothing when the folder does not exist', () => {
    const vars: Record<string, string> = { PATH: '/usr/bin' };
    withLocalBin(vars, '/home/a', () => false, false);
    expect(vars.PATH).toBe('/usr/bin');
  });

  it('adds it on Linux too', () => {
    const vars: Record<string, string> = { PATH: '/usr/bin' };
    withLocalBin(vars, '/home/a', () => true, false);
    expect(vars.PATH).toBe('/usr/bin:/home/a/.local/bin');
  });
});

describe('skipConsoleList (Windows)', () => {
  it('stops node-pty from listing the console of a shell already ended', async () => {
    let listed = false;
    const agent = {
      _getConsoleProcessList: () => {
        listed = true;
        return Promise.resolve([1234]);
      },
    };
    const proc = { _agent: agent } as unknown as Parameters<typeof skipConsoleList>[0];
    skipConsoleList(proc);
    expect(await agent._getConsoleProcessList()).toEqual([]);
    expect(listed).toBe(false);
    // Unix ptys have no agent: nothing to do.
    expect(() => skipConsoleList({} as Parameters<typeof skipConsoleList>[0])).not.toThrow();
  });

  it('matches the installed node-pty (fails if an upgrade renames what it replaces)', async () => {
    const lib = path.dirname(createRequire(import.meta.url).resolve('node-pty'));
    const terminal = await fs.readFile(path.join(lib, 'windowsTerminal.js'), 'utf8');
    const agent = await fs.readFile(path.join(lib, 'windowsPtyAgent.js'), 'utf8');
    expect(terminal).toContain('this._agent = new');
    expect(agent).toContain('this._getConsoleProcessList()');
  });
});

describe('sharedChildCounter (Windows)', () => {
  it('reads one process list for every question asked meanwhile, then again once it is old', async () => {
    let reads = 0;
    let table: Array<[number, number]> = [
      [10, 1],
      [11, 10],
      [12, 10],
      [20, 1],
    ];
    const count = sharedChildCounter(async () => {
      reads += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return table;
    }, 50);
    expect(await Promise.all([count(10), count(20), count(10), count(99)])).toEqual([2, 0, 2, 0]);
    expect(reads).toBe(1);
    expect(await count(11)).toBe(0);
    expect(reads).toBe(1);
    table = [[21, 20]];
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(await count(20)).toBe(1);
    expect(reads).toBe(2);
  });

  it('reads again after a failed list', async () => {
    let fail = true;
    const count = sharedChildCounter(async () => {
      if (fail) throw new Error('powershell introuvable');
      return [[2, 1]];
    });
    await expect(count(1)).rejects.toThrow();
    fail = false;
    expect(await count(1)).toBe(1);
  });
});
