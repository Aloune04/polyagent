import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { simpleGit } from 'simple-git';
import { untrackedInTheWay, WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const IDENTITY = ['-c', 'user.name=t', '-c', 'user.email=t@localhost'];

let root: string;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'merge-untracked-'));
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

/** A project, and an agent branch that commits these files. */
async function branchWith(files: Record<string, string>) {
  const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
  await workspace.prepare();
  const wt = await workspace.createWorktree('a');
  for (const [file, content] of Object.entries(files)) {
    await fs.writeFile(path.join(wt.path, file), content);
  }
  const git = simpleGit(wt.path);
  await git.raw(['add', ...Object.keys(files)]);
  await git.raw([...IDENTITY, 'commit', '-m', 'ajout']);
  return { workspace, wt };
}

describe('merge into the base branch with untracked files in the way', () => {
  it('reads the files git names', () => {
    const err = new Error(
      'error: The following untracked working tree files would be overwritten by merge:\n' +
        '\tpackage-lock.json\n\tsrc/a.ts\nPlease move or remove them before you merge.\nAborting',
    );
    expect(untrackedInTheWay(err)).toEqual(['package-lock.json', 'src/a.ts']);
    expect(untrackedInTheWay(new Error('fatal: Not possible to fast-forward'))).toEqual([]);
  });

  it('puts a lockfile aside, keeps a copy, and merges', async () => {
    const { workspace, wt } = await branchWith({ 'package-lock.json': '{"v":2}\n' });
    await fs.writeFile(path.join(workspace.projectPath, 'package-lock.json'), '{"v":1}\n');
    expect(await workspace.fastForwardBase(wt.branch)).toEqual(['package-lock.json']);
    expect(await fs.readFile(path.join(workspace.projectPath, 'package-lock.json'), 'utf8')).toBe(
      '{"v":2}\n',
    );
    const aside = await fs.readdir(path.join(workspace.statePath, 'mis-de-cote'));
    expect(aside).toHaveLength(1);
  });

  it("never puts aside a file of the person's that differs", async () => {
    const { workspace, wt } = await branchWith({ 'notes.txt': 'de l’agent\n' });
    await fs.writeFile(path.join(workspace.projectPath, 'notes.txt'), 'de la personne\n');
    await expect(workspace.fastForwardBase(wt.branch)).rejects.toThrow(/n’a pas pu avancer/);
    expect(await fs.readFile(path.join(workspace.projectPath, 'notes.txt'), 'utf8')).toBe(
      'de la personne\n',
    );
  });
});
