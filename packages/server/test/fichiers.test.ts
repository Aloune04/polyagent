import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  cleanPath,
  MAX_FILE_BYTES,
  nameRank,
  readExplorerFile,
  searchContent,
  searchNames,
  tree,
  visible,
  writeExplorerFile,
  type ExplorerSource,
} from '../src/fichiers.js';

let root: string;
let repo: string;
let worktree: string;
let outside: string;
let base: ExplorerSource;
let agent: ExplorerSource;

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd });

async function write(dir: string, file: string, content: string | Buffer) {
  await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
  await fs.writeFile(path.join(dir, file), content);
}

/** Whether this system lets a test make a symbolic link (Windows needs a right for it). */
async function link(target: string, at: string): Promise<boolean> {
  try {
    await fs.symlink(target, at);
    return true;
  } catch {
    return false;
  }
}

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'fichiers-'));
  repo = path.join(root, 'project');
  worktree = path.join(root, 'agent');
  outside = path.join(root, 'outside.txt');
  await fs.writeFile(outside, 'hors du dépôt');
  await fs.mkdir(repo);
  git(repo, 'init', '-q', '-b', 'main');
  await write(repo, 'README.md', '# Projet\nVoir [ADR](docs/adr/0001.md)\n');
  await write(repo, 'docs/adr/0001.md', '# 0001. Une décision\n');
  await write(repo, 'backend/src/main/java/Commande.java', 'class Commande { int total; }\n');
  await write(repo, 'web/src/App.tsx', 'export const App = () => null;\n');
  await write(repo, '.gitignore', 'dist/\nnode_modules/\n');
  await write(repo, '.env', 'API_KEY=secret\n');
  await write(repo, 'config/credentials.json', '{}');
  await write(repo, 'image.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 1]));
  await write(repo, 'gros.txt', 'a'.repeat(MAX_FILE_BYTES + 1));
  git(repo, 'add', '-A', '-f');
  git(repo, 'commit', '-q', '-m', 'base');
  await write(repo, 'dist/bundle.js', 'ignoré');
  git(repo, 'worktree', 'add', '-q', '-b', 'agent/alice', worktree);
  await write(worktree, 'web/src/App.tsx', 'export const App = () => "changé";\n');
  await write(worktree, 'web/src/Nouveau.tsx', 'export const Nouveau = 1;\n');
  await write(worktree, 'dist/bundle.js', 'ignoré');
  await write(worktree, 'node_modules/x/index.js', 'module');
  base = { kind: 'base', repo, ref: 'main' };
  agent = {
    kind: 'agent',
    agent: 'alice',
    folder: worktree,
    changed: ['web/src/App.tsx', 'web/src/Nouveau.tsx'],
  };
});

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('what the explorer hides (ADR-0047)', () => {
  it('hides .git, node_modules and the files of secrets', () => {
    expect(visible('docs/adr/0001.md')).toBe(true);
    expect(visible('.git/config')).toBe(false);
    expect(visible('web/node_modules/x/index.js')).toBe(false);
    for (const secret of ['.env', 'web/.env.local', '.npmrc', 'id_rsa', 'cert.pem', 'a.key']) {
      expect(visible(secret)).toBe(false);
    }
    expect(visible('config/credentials.json')).toBe(false);
  });

  it('refuses a path that leaves the repository', () => {
    for (const bad of ['../outside.txt', 'docs/../../outside.txt', '/etc/passwd', 'C:/x']) {
      expect(() => cleanPath(bad)).toThrow('Chemin refusé');
    }
    expect(cleanPath('docs\\adr/./0001.md')).toBe('docs/adr/0001.md');
    expect(cleanPath('')).toBe('');
  });
});

describe('tree', () => {
  // `config` holds only a secret: not listed.
  it('lists the root of the base branch, folders first, without hidden files', async () => {
    const root = await tree(base, '');
    expect(root.entries.map((e) => e.name)).toEqual([
      'backend',
      'docs',
      'web',
      '.gitignore',
      'gros.txt',
      'image.png',
      'README.md',
    ]);
    expect(root.entries.find((e) => e.name === 'README.md')).toMatchObject({
      kind: 'fichier',
      path: 'README.md',
    });
  });

  it('loads one folder at a time', async () => {
    const docs = await tree(base, 'docs/adr');
    expect(docs).toEqual({
      dir: 'docs/adr',
      entries: [{ name: '0001.md', path: 'docs/adr/0001.md', kind: 'fichier', size: 22 }],
    });
    // A folder that holds only secrets is empty, so not found.
    await expect(tree(base, 'config')).rejects.toThrow('Dossier introuvable');
    await expect(tree(base, 'absent')).rejects.toThrow('Dossier introuvable');
  });

  it("shows the agent's new and changed files, marked, and not the ignored ones", async () => {
    const top = await tree(agent, '');
    expect(top.agent).toBe('alice');
    expect(top.entries.map((e) => e.name)).not.toContain('dist');
    expect(top.entries.map((e) => e.name)).not.toContain('node_modules');
    expect(top.entries.find((e) => e.name === 'web')).toMatchObject({ changed: true });
    expect(top.entries.find((e) => e.name === 'docs')?.changed).toBeUndefined();
    const src = await tree(agent, 'web/src');
    expect(src.entries.map((e) => [e.name, e.changed])).toEqual([
      ['App.tsx', true],
      ['Nouveau.tsx', true],
    ]);
  });
});

describe('reading a file', () => {
  it('reads the base branch from its commit, read only', async () => {
    const file = await readExplorerFile(base, 'backend/src/main/java/Commande.java');
    expect(file).toEqual({
      path: 'backend/src/main/java/Commande.java',
      size: 30,
      content: 'class Commande { int total; }\n',
      readOnly: true,
      changed: false,
    });
  });

  it("reads the agent's worktree, with its changes", async () => {
    const file = await readExplorerFile(agent, 'web/src/App.tsx');
    expect(file).toMatchObject({
      content: 'export const App = () => "changé";\n',
      readOnly: false,
    });
    expect(file.changed).toBe(true);
  });

  it('gives only the size of a binary or too big file', async () => {
    expect(await readExplorerFile(base, 'image.png')).toMatchObject({ binary: true, size: 8 });
    const big = await readExplorerFile(base, 'gros.txt');
    expect(big).toMatchObject({ tooBig: true, size: MAX_FILE_BYTES + 1 });
    expect(big.content).toBeUndefined();
  });

  it('never serves a secret, an ignored file or a path out of the repository', async () => {
    for (const source of [base, agent]) {
      await expect(readExplorerFile(source, '.env')).rejects.toThrow('Fichier introuvable');
      await expect(readExplorerFile(source, 'config/credentials.json')).rejects.toThrow();
      await expect(readExplorerFile(source, '../outside.txt')).rejects.toThrow('Chemin refusé');
    }
    await expect(readExplorerFile(agent, 'dist/bundle.js')).rejects.toThrow('Fichier introuvable');
    await expect(readExplorerFile(agent, 'node_modules/x/index.js')).rejects.toThrow();
  });

  it('refuses a symbolic link that leads out of the worktree', async () => {
    if (!(await link(outside, path.join(worktree, 'lien.txt')))) return;
    await link(root, path.join(worktree, 'lien-dossier'));
    await expect(readExplorerFile(agent, 'lien.txt')).rejects.toThrow('Fichier introuvable');
    await expect(readExplorerFile(agent, 'lien-dossier/outside.txt')).rejects.toThrow();
    const top = await tree(agent, '');
    expect(top.entries.map((e) => e.name)).not.toContain('lien.txt');
    await fs.rm(path.join(worktree, 'lien.txt'));
    await fs.rm(path.join(worktree, 'lien-dossier'));
  });
});
describe('saving from the explorer', () => {
  it("writes an agent's file, never the base branch, a secret or a new file", async () => {
    const saved = await writeExplorerFile(agent, 'docs/adr/0001.md', '# 0001. Changée\n');
    expect(saved).toMatchObject({ content: '# 0001. Changée\n', readOnly: false });
    expect(await fs.readFile(path.join(worktree, 'docs/adr/0001.md'), 'utf8')).toBe(
      '# 0001. Changée\n',
    );
    await expect(writeExplorerFile(base, 'README.md', 'x')).rejects.toThrow('lecture seule');
    await expect(writeExplorerFile(agent, '.env', 'x')).rejects.toThrow('Fichier introuvable');
    await expect(writeExplorerFile(agent, 'nouveau.md', 'x')).rejects.toThrow('introuvable');
    await expect(writeExplorerFile(agent, 'image.png', 'x')).rejects.toThrow('non modifiable');
    await expect(writeExplorerFile(agent, '../outside.txt', 'x')).rejects.toThrow('refusé');
    expect(await fs.readFile(outside, 'utf8')).toBe('hors du dépôt');
  });
});

describe('search', () => {
  it('ranks names as Ctrl+P does', () => {
    expect(nameRank('backend/src/main/java/Commande.java', 'comm')).toBe(0);
    expect(nameRank('backend/src/main/java/Commande.java', 'mande')).toBe(1);
    expect(nameRank('backend/src/main/java/Commande.java', 'java/com')).toBe(2);
    expect(nameRank('backend/src/main/java/Commande.java', 'bcmd')).toBe(3);
    expect(nameRank('README.md', 'xyz')).toBeUndefined();
    expect(nameRank('README.md', '  ')).toBeUndefined();
  });

  it('finds files by name, best first, without the hidden ones', async () => {
    const found = await searchNames(base, 'adr');
    expect(found.hits[0]).toEqual({ path: 'docs/adr/0001.md' });
    expect((await searchNames(base, '.env')).hits).toEqual([]);
    expect((await searchNames(agent, 'nouveau')).hits).toEqual([{ path: 'web/src/Nouveau.tsx' }]);
  });

  it('finds lines in the content with git grep, case aside', async () => {
    expect(await searchContent(base, 'commande {')).toEqual({
      hits: [
        {
          path: 'backend/src/main/java/Commande.java',
          line: 1,
          text: 'class Commande { int total; }',
        },
      ],
      truncated: false,
    });
    // Never in a secret, nor in an ignored file; new files of the agent are searched.
    expect((await searchContent(base, 'API_KEY')).hits).toEqual([]);
    expect((await searchContent(agent, 'ignoré')).hits).toEqual([]);
    expect((await searchContent(agent, 'Nouveau =')).hits).toEqual([
      { path: 'web/src/Nouveau.tsx', line: 1, text: 'export const Nouveau = 1;' },
    ]);
    expect(await searchContent(base, 'introuvable-nulle-part')).toEqual({
      hits: [],
      truncated: false,
    });
  });
});
