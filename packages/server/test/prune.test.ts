import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import { isInside, WorkspaceManager } from '../src/workspace.js';

let tmp: string;
let repo: string;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-prune-'));
  repo = path.join(tmp, 'depot');
  await fs.mkdir(repo);
  const git = simpleGit(repo);
  await git.init(['-b', 'main']);
  await git.addConfig('user.name', 'Alex');
  await git.addConfig('user.email', 'alex@example.com');
  await fs.writeFile(path.join(repo, 'README.md'), '# Dépôt\n');
  await git.add('.');
  await git.commit('Premier commit');
});

afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

const open = async () => {
  const workspace = new WorkspaceManager({
    root: path.join(tmp, 'ide'),
    template: tmp,
    project: repo,
    install: false,
  });
  await workspace.prepare();
  return workspace;
};

const worktrees = async () =>
  (await simpleGit(repo).raw(['worktree', 'list', '--porcelain']))
    .split('\n')
    .filter((l) => l.startsWith('branch '))
    .map((l) => l.slice('branch refs/heads/'.length))
    .sort();

describe('forgetting the worktrees whose folder is gone', () => {
  it('forgets only its own, never those of another Polyagent on the same repository', async () => {
    const workspace = await open();
    const gone = await workspace.createWorktree('partie');
    await workspace.createWorktree('reste');
    // Another Polyagent (in Docker, on another disk) has its worktree elsewhere, out of sight.
    const other = path.join(tmp, 'autre-ide', 'agents', 'voisin');
    await simpleGit(repo).raw(['worktree', 'add', '-b', 'agent/voisin', other, 'main']);
    await fs.rm(other, { recursive: true, force: true });
    await fs.rm(gone.path, { recursive: true, force: true });

    await open();
    expect(await worktrees()).toEqual(['agent/reste', 'agent/voisin', 'main']);
  });

  it('lists only its own agent worktrees', async () => {
    const workspace = await open();
    await workspace.createWorktree('reste');
    const other = path.join(tmp, 'autre-ide', 'agents', 'voisin');
    await simpleGit(repo).raw(['worktree', 'add', '-b', 'agent/voisin', other, 'main']);

    expect((await workspace.listWorktrees()).map((w) => w.slug)).toEqual(['reste']);
  });

  it('tells a path under a folder from one beside it', () => {
    const agents = path.join(tmp, 'ide', 'agents');
    expect(isInside(path.join(agents, 'alice'), agents)).toBe(true);
    expect(isInside(agents, agents)).toBe(false);
    expect(isInside(path.join(tmp, 'ide', 'agents-bis', 'alice'), agents)).toBe(false);
    expect(isInside(path.join(tmp, 'autre'), agents)).toBe(false);
  });
});
