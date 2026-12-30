import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { simpleGit } from 'simple-git';
import { Orchestrator } from '../src/agents.js';
import { History } from '../src/history.js';
import { TerminalManager } from '../src/terminals.js';
import { WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));

let root: string;
let terminals: TerminalManager;
let orchestrator: Orchestrator;
let workspace: WorkspaceManager;

async function start(replayKeep?: number) {
  terminals = new TerminalManager({ shell: 'bash' });
  workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
  orchestrator = new Orchestrator(workspace, terminals, {
    buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
    watch: false,
    replayKeep,
  });
  await orchestrator.init();
}

async function stop() {
  await orchestrator?.close();
  terminals?.killAll();
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-'));
});

afterEach(async () => {
  await stop();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('history and replay (phase 7)', () => {
  it('records each build with its sources, and the commits', async () => {
    await start();
    const a = await orchestrator.create({ name: 'Alice' });
    const app = path.join(a.worktreePath, 'src/App.tsx');
    const original = await fs.readFile(app, 'utf8');

    await fs.writeFile(app, `${original}\n// ERREUR\n`);
    await orchestrator.rebuild(a.id);
    await fs.writeFile(app, original.replace('Projet de démo', 'Titre par Alice'));
    await orchestrator.rebuild(a.id);
    await orchestrator.commit(a.id, 'Titre');

    const { frames } = orchestrator.history(a.id);
    expect(frames.map((f) => [f.kind, f.status])).toEqual([
      ['build', 'success'],
      ['build', 'failed'],
      ['build', 'success'],
      ['commit', 'success'],
    ]);
    expect(frames[1]).toMatchObject({ files: ['src/App.tsx'], previewFrame: 0 });
    expect(frames[2].previewFrame).toBe(2);
    expect(frames[3]).toMatchObject({ files: [], previewFrame: 2, label: 'Commit' });
    expect(orchestrator.get(a.id)?.historyLength).toBe(4);

    // Each step keeps its exact sources and, for successful builds, its output.
    expect((await orchestrator.historyFile(a.id, 0, 'src/App.tsx')).content).toBe(original);
    expect((await orchestrator.historyFile(a.id, 1, 'src/App.tsx')).content).toContain('ERREUR');
    const failed = await orchestrator.historyGraph(a.id, 1);
    expect(failed.nodes.find((n) => n.id === 'src/App.tsx')).toMatchObject({
      status: 'error',
      changed: true,
    });
    const fixed = await orchestrator.historyGraph(a.id, 2);
    expect(fixed.nodes.find((n) => n.id === 'src/App.tsx')?.status).toBe('done');
    expect(orchestrator.replayDir(a.id, 1)).toBeUndefined();
    const out = await fs.readFile(
      path.join(orchestrator.replayDir(a.id, 2)!, 'index.html'),
      'utf8',
    );
    expect(out).toContain('Titre par Alice');

    // History commits live on a private ref and never touch the agent branch.
    const branchLog = await simpleGit(a.worktreePath).raw(['log', '--oneline', a.branch]);
    expect(branchLog.trim().split('\n')).toHaveLength(2);
  });

  it('survives a restart and is deleted with the agent', async () => {
    await start();
    const a = await orchestrator.create({ name: 'Alice' });
    await orchestrator.rebuild(a.id);
    await stop();

    await start();
    expect(orchestrator.history(a.id).frames.length).toBeGreaterThanOrEqual(2);
    await orchestrator.remove(a.id);
    const refs = await simpleGit(workspace.projectPath).raw(['for-each-ref', 'refs/multi-ide']);
    expect(refs.trim()).toBe('');
  });

  it('compares steps with the base by content, not by file mode', async () => {
    // A repository where a script is executable; the steps snapshot copied (plain) files.
    const repo = path.join(root, 'repo');
    const sources = path.join(root, 'sources');
    await fs.mkdir(repo, { recursive: true });
    await fs.mkdir(sources, { recursive: true });
    const git = simpleGit(repo);
    await git.init();
    await git.addConfig('user.name', 't');
    await git.addConfig('user.email', 't@t');
    await fs.writeFile(path.join(repo, 'run.sh'), 'echo hi\n');
    await fs.writeFile(path.join(repo, 'App.tsx'), 'un\n');
    await git.add('.');
    await git.raw(['update-index', '--chmod=+x', 'run.sh']);
    await git.commit('base');
    expect(await git.raw(['ls-tree', 'HEAD', 'run.sh'])).toMatch(/^100755 /);

    await fs.writeFile(path.join(sources, 'run.sh'), 'echo hi\n');
    await fs.writeFile(path.join(sources, 'App.tsx'), 'un\n');
    await fs.chmod(path.join(sources, 'run.sh'), 0o644);
    const history = new History({
      gitDir: path.join(repo, '.git'),
      dir: path.join(root, 'history'),
      ref: 'refs/multi-ide/history/test',
      initialTree: async () => (await git.raw(['rev-parse', 'HEAD^{tree}'])).trim(),
    });
    await history.record({ kind: 'build', label: 'Build', status: 'success', sources });
    expect(await history.changedFrom(0, 'HEAD')).toEqual([]);

    // A real change, an added file and a deleted file still show.
    await fs.writeFile(path.join(sources, 'App.tsx'), 'deux\n');
    await fs.writeFile(path.join(sources, 'new.ts'), 'x\n');
    await fs.rm(path.join(sources, 'run.sh'));
    await history.record({ kind: 'build', label: 'Build', status: 'success', sources });
    expect(await history.changedFrom(1, 'HEAD')).toEqual(['App.tsx', 'new.ts', 'run.sh']);
  });

  it('keeps only the last successful build outputs', async () => {
    await start(2);
    const a = await orchestrator.create({ name: 'Alice' });
    const app = path.join(a.worktreePath, 'src/App.tsx');
    const original = await fs.readFile(app, 'utf8');
    for (const title of ['Un', 'Deux', 'Trois']) {
      await fs.writeFile(app, original.replace('Projet de démo', title));
      await orchestrator.rebuild(a.id);
    }
    const builds = orchestrator
      .history(a.id)
      .frames.filter((f) => f.previewFrame === f.index)
      .map((f) => f.index);
    expect(builds.length).toBeGreaterThanOrEqual(3);
    const kept = await Promise.all(
      builds.map((i) =>
        fs.access(orchestrator.replayDir(a.id, i)!).then(
          () => true,
          () => false,
        ),
      ),
    );
    expect(kept.filter(Boolean)).toHaveLength(2);
    expect(kept.slice(-2)).toEqual([true, true]);
    // The sources of a step without its output are still there.
    expect((await orchestrator.historyFile(a.id, builds[0], 'src/App.tsx')).content).toBeDefined();
  });
});
