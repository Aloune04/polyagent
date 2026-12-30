import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { simpleGit, type SimpleGit } from 'simple-git';
import type { ProjectScore, TimeTask } from '@multi-ide/shared';
// The page has no test runner of its own: this file of it uses neither the page nor the sound.
import { arrange, barSeconds, VOICES } from '../../client/src/lib/replay.js';
import { Orchestrator } from '../src/agents.js';
import { History } from '../src/history.js';
import { agentVoice, keepVoice, projectScore, spread, type Voice } from '../src/partition.js';
import { detectShells, TerminalManager } from '../src/terminals.js';
import { WorkspaceManager } from '../src/workspace.js';

let tmp: string;
let project: string;
let git: SimpleGit;
let gitDir: string;
let statePath: string;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'partition-'));
  project = path.join(tmp, 'projet');
  statePath = path.join(tmp, 'state');
  gitDir = path.join(project, '.git');
  await fs.mkdir(project);
  await fs.mkdir(statePath);
  git = simpleGit(project);
  await git.init(['-b', 'main']);
  await git.addConfig('user.name', 'Alex');
  await git.addConfig('user.email', 'alex@example.com');
  await git.addConfig('core.autocrlf', 'false');
});

afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

/** Writes files and commits them, at a given minute of a past day. */
async function commit(files: Record<string, string>, message: string, minute: number) {
  for (const [file, content] of Object.entries(files)) {
    await fs.writeFile(path.join(project, file), content);
  }
  await git.add('.');
  dated(minute, 'commit', '-q', '-m', message);
}
const T0 = Date.UTC(2026, 10, 1, 9);
/** simple-git refuses the whole environment: these commands carry their date in it. */
function dated(minute: number, ...args: string[]): void {
  const date = new Date(T0 + minute * 60_000).toISOString();
  const env = { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
  execFileSync('git', args, { cwd: project, env });
}

const score = (agents: Voice[] = [], tasks: TimeTask[] = []) =>
  projectScore({ gitDir, base: 'main', statePath, agents, tasks, inApp: (files) => files });
const heard = (s: ProjectScore) =>
  s.steps.map((step) => [s.players[step.who].name, step.lines, step.green]);

describe('the score of a project (ADR-0088)', () => {
  it('plays the commits of a finished project, each by the agent that brought it', async () => {
    await commit({ 'a.ts': 'const debut = 1;\n' }, 'Premier commit', 0);
    await git.checkoutLocalBranch('agent/bob');
    await commit({ 'b.ts': 'export const bob = 2;\n' }, 'Bob', 1);
    await git.checkout('main');
    await commit({ 'c.ts': 'const alex = 3;\n' }, 'Alex', 2);
    dated(3, 'merge', '-q', '--no-ff', '-m', "Merge branch 'agent/bob'", 'agent/bob');
    await commit({ 'd.ts': 'const carla = 4;\n' }, 'Fusionné sans commit de fusion', 10);
    const task = { agentId: 'carla', name: 'Carla', merged: true };
    const s = await score(
      [],
      [{ ...task, start: T0 + 9 * 60_000, end: T0 + 11 * 60_000 } as TimeTask],
    );
    expect(heard(s)).toEqual([
      ['Alex', [], undefined],
      ['bob', ['export const bob = 2;'], undefined],
      ['Alex', ['const alex = 3;'], undefined],
      ['Carla', ['const carla = 4;'], undefined],
    ]);
  });

  it('never gives the lines of a file that may hold secrets', async () => {
    await commit({ 'a.ts': 'const a = 1;\n' }, 'Premier commit', 0);
    await commit(
      {
        '.env': 'CLE=motdepasse\n',
        'clé secret.txt': 'motdepasse\n',
        'package-lock.json': '{ "motdepasse": 1 }\n',
        'z.ts': `const z = 1;\n${'x'.repeat(500)}\nconst y = 2;\nconst w = 3;\n`,
      },
      'Fichiers',
      1,
    );
    const s = await score();
    expect(JSON.stringify(s)).not.toContain('motdepasse');
    expect(s.steps[1].lines).toEqual(['const z = 1;', 'x'.repeat(120), 'const y = 2;']);
  });

  it('keeps what a closed agent played, and does not play its commits twice', async () => {
    await commit({ 'a.ts': 'const a = 1;\n' }, 'Premier commit', 0);
    const history = new History({
      gitDir,
      dir: path.join(tmp, 'etapes'),
      ref: 'refs/multi-ide/history/alice',
      initialTree: async () => (await git.revparse(['HEAD^{tree}'])).trim(),
    });
    const sources = path.join(tmp, 'sources');
    await fs.mkdir(sources);
    const build = async (code: string, status: 'success' | 'failed') => {
      await fs.writeFile(path.join(sources, 'a.ts'), code);
      await history.record({ kind: 'build', label: '', status, sources });
    };
    await build('const a = 1;\n', 'success');
    await build('const a = 1;\nconst alice = ;\n', 'failed');
    await build('const a = 1;\nconst alice = 2;\n', 'success');
    await history.record({ kind: 'commit', label: 'Alice', status: 'success' });
    await fs.writeFile(path.join(project, 'a.ts'), 'const a = 1;\nconst alice = 2;\n');
    await git.add('.');
    await git.commit('Alice');

    const alice = agentVoice(
      { id: 'alice', name: 'Alice', role: { name: 'Développeuse' } },
      history,
    );
    const expected = [
      ['Alex', [], undefined],
      ['Alice', ['const alice = ;'], false],
      ['Alice', ['const alice = 2;'], true],
    ];
    expect(heard(await score([alice]))).toEqual(expected);

    expect(alice.steps[0].lines).toEqual([]); // left as given
    await keepVoice(statePath, gitDir, alice);
    await history.remove();
    await git.raw(['gc', '--prune=now', '--quiet']);
    const closed = await score();
    expect(heard(closed)).toEqual(expected);
    expect(closed.players[1]).toEqual({ name: 'Alice', role: 'Développeuse' });
  });

  it('stays within bounds, with everyone heard', async () => {
    const steps = (n: number, from: number) =>
      Array.from({ length: n }, (_, i) => ({ at: from + i, green: true, lines: ['x = 1'] }));
    const voice = (id: string, n: number, from: number): Voice => ({
      id,
      name: id,
      start: from,
      files: [],
      steps: steps(n, from),
    });
    await commit({ 'a.ts': 'const a = 1;\n' }, 'Premier commit', 0);
    const s = await score([voice('a', 5000, T0 + 1e6), voice('b', 1, T0 + 2e6)]);
    expect(s.steps).toHaveLength(180);
    expect(s.players.map((p) => p.name).sort()).toEqual(['Alex', 'a', 'b']);
    expect(spread([1, 2, 3, 4, 5], 3)).toEqual([1, 3, 5]);
  });

  it('gives an empty score to a project without history', async () => {
    expect(await score()).toEqual({ players: [], steps: [] });
  });

  it('keeps the music of an agent once it is deleted', async () => {
    const shell =
      process.platform === 'win32' ? detectShells().find((s) => s.id === 'gitbash')?.file : 'bash';
    const terminals = new TerminalManager({ shell });
    const workspace = new WorkspaceManager({
      root: path.join(tmp, 'espace'),
      template: fileURLToPath(new URL('../../../templates/demo-app', import.meta.url)),
      install: false,
    });
    const orchestrator = new Orchestrator(workspace, terminals, {
      buildCommand: {
        cmd: process.execPath,
        args: [fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url))],
      },
      watch: false,
    });
    try {
      await orchestrator.init();
      const alice = await orchestrator.create({ name: 'Alice' });
      await fs.appendFile(path.join(alice.worktreePath, 'src/App.tsx'), '\nconst alice = 1;\n');
      await orchestrator.rebuild(alice.id);
      const before = await orchestrator.score();
      expect(heard(before)).toContainEqual(['Alice', ['const alice = 1;'], true]);
      await orchestrator.remove(alice.id);
      expect(await orchestrator.score()).toEqual(before);
    } finally {
      await orchestrator.close();
      terminals.killAll();
    }
  }, 30_000);
});

describe('the score set in time (ADR-0088)', () => {
  const make = (steps: number, players: number): ProjectScore => ({
    players: Array.from({ length: players }, (_, i) => ({ name: `agent ${i}` })),
    steps: Array.from({ length: steps }, (_, i) => ({
      at: i * 3_600_000,
      who: i % players,
      lines: [`ligne ${i}`],
      green: i % 10 !== 0,
    })),
  });

  it.each([
    [1, 1],
    [40, 3],
    [180, 1],
    [180, 9],
  ])('lasts one to three minutes: %i steps, %i agents', (steps, players) => {
    const s = make(steps, players);
    const bars = arrange(s);
    const seconds = bars.length * barSeconds(players);
    expect(seconds).toBeGreaterThanOrEqual(60);
    expect(seconds).toBeLessThanOrEqual(180);
    // In order, never silent, three instruments at most, each once a bar.
    expect(bars.map((b) => b.at)).toEqual(bars.map((b) => b.at).sort((a, b) => a - b));
    for (const { parts } of bars) {
      expect(parts.length).toBeGreaterThan(0);
      expect(parts.length).toBeLessThanOrEqual(VOICES);
      expect(new Set(parts.map((p) => p.who)).size).toBe(parts.length);
    }
    expect(new Set(bars.flatMap((b) => b.parts.map((p) => p.who))).size).toBe(players);
    expect(bars.at(-1)!.at).toBe(s.steps.at(-1)!.at);
    // The first build is red; green ones do not ring at every bar.
    expect(bars[0].green).toBe(false);
    expect(bars.filter((b) => b.green).length).toBeLessThan(bars.length / 2);
  });

  it('plays the name of who added no line, and nothing without history', () => {
    const step = { at: 1, who: 0, lines: [] };
    const bars = arrange({ players: [{ name: 'Alex' }], steps: [step] });
    expect(bars[0].parts).toEqual([{ who: 0, line: 'Alex', fresh: true }]);
    expect(bars[1].parts[0].fresh).toBe(false);
    expect(arrange({ players: [], steps: [] })).toEqual([]);
  });
});
