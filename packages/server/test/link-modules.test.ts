import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { linkModules } from '../src/build.js';

let dir: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'link-modules-'));
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('dependencies of the build copy', () => {
  it('follows the worktree when the agent installs its own', async () => {
    const shared = path.join(dir, 'base', 'node_modules');
    const worktree = path.join(dir, 'agent');
    const stage = path.join(dir, 'stage');
    await fs.mkdir(shared, { recursive: true });
    await fs.mkdir(worktree);
    await fs.mkdir(stage);
    await fs.symlink(shared, path.join(worktree, 'node_modules'), 'junction');

    await linkModules(worktree, stage);
    expect(await fs.realpath(path.join(stage, 'node_modules'))).toBe(await fs.realpath(shared));

    // `npm install` in the worktree: the junction becomes a folder with jsdom in it.
    await fs.unlink(path.join(worktree, 'node_modules'));
    await fs.mkdir(path.join(worktree, 'node_modules', 'jsdom'), { recursive: true });
    await linkModules(worktree, stage);
    expect(await fs.realpath(path.join(stage, 'node_modules'))).toBe(
      await fs.realpath(path.join(worktree, 'node_modules')),
    );
    await expect(fs.stat(path.join(stage, 'node_modules', 'jsdom'))).resolves.toBeTruthy();
  });

  it("never touches a folder of the copy's own", async () => {
    const worktree = path.join(dir, 'agent');
    const stage = path.join(dir, 'stage');
    await fs.mkdir(path.join(worktree, 'node_modules'), { recursive: true });
    await fs.mkdir(path.join(stage, 'node_modules', 'own'), { recursive: true });
    await linkModules(worktree, stage);
    await expect(fs.stat(path.join(stage, 'node_modules', 'own'))).resolves.toBeTruthy();
  });
});
