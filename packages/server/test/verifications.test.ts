import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  checkVerification,
  matchesFiles,
  proposeVerifications,
  readVerifications,
  saveVerifications,
  verificationsFile,
} from '../src/verifications.js';

let dir: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-verif-'));
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('declared checks (ADR-0042)', () => {
  it('accepts a command without a shell, and refuses what could run something else', () => {
    expect(
      checkVerification({ name: 'Tests Java', folder: 'backend', command: 'mvn -B test' }),
    ).toEqual({
      id: 'tests-java',
      name: 'Tests Java',
      folder: 'backend',
      command: ['mvn', '-B', 'test'],
      timeoutSec: 600,
      files: 'backend/**',
      weight: 'legere',
    });
    for (const command of ['npm test && rm -rf /', 'mvn test | tee x', 'echo $HOME', 'a;b']) {
      expect(() => checkVerification({ name: 'X', command })).toThrow('shell');
    }
    expect(() => checkVerification({ name: 'X', command: 'mvn', folder: '../ailleurs' })).toThrow(
      'dossier',
    );
    expect(() => checkVerification({ name: 'X', command: 'mvn', folder: 'C:/autre' })).toThrow(
      'dossier',
    );
    expect(() => checkVerification({ name: 'X', command: 'mvn', files: '../**' })).toThrow('motif');
    expect(() => checkVerification({ name: 'X', command: 'mvn', timeoutSec: 1 })).toThrow('durée');
    expect(() => checkVerification({ name: '', command: 'mvn' })).toThrow('nom');
  });

  it('keeps the list in the state folder, never two with the same name', async () => {
    await expect(
      saveVerifications(dir, [
        { name: 'Tests', command: 'npm test' },
        { name: 'tests', command: 'npm run test' },
      ]),
    ).rejects.toThrow('Deux vérifications');
    await saveVerifications(dir, [
      { name: 'Tests', command: 'npm test', weight: 'lourde', timeoutSec: 120 },
    ]);
    expect(await readVerifications(dir)).toMatchObject([
      { id: 'tests', command: ['npm', 'test'], weight: 'lourde', timeoutSec: 120 },
    ]);
    await fs.writeFile(verificationsFile(dir), 'pas du json');
    expect(await readVerifications(dir)).toEqual([]);
  });

  it('proposes checks from what the project holds', async () => {
    await fs.writeFile(path.join(dir, 'pnpm-lock.yaml'), '');
    await fs.writeFile(
      path.join(dir, 'package.json'),
      JSON.stringify({ scripts: { test: 'vitest', lint: 'eslint .', build: 'vite build' } }),
    );
    await fs.mkdir(path.join(dir, 'backend'));
    await fs.writeFile(path.join(dir, 'backend', 'pom.xml'), '<project/>');
    await fs.mkdir(path.join(dir, 'node_modules', 'x'), { recursive: true });
    await fs.writeFile(path.join(dir, 'node_modules', 'x', 'pom.xml'), '<project/>');
    const proposed = await proposeVerifications(dir);
    expect(proposed.map((v) => [v.name, v.folder, v.command.join(' '), v.files])).toEqual([
      ['Lint', '.', 'pnpm lint', '**'],
      ['Tests', '.', 'pnpm test', '**'],
      ['Tests Java (backend)', 'backend', 'mvn -B test', 'backend/**'],
    ]);
  });
});

describe('files a check concerns (ADR-0042)', () => {
  it('matches `**` across folders and `*` within a name', () => {
    expect(matchesFiles('backend/**', 'backend/src/main/App.java')).toBe(true);
    expect(matchesFiles('backend/**', 'frontend/src/App.tsx')).toBe(false);
    expect(matchesFiles('**', 'pom.xml')).toBe(true);
    expect(matchesFiles('src/*.ts', 'src/a.ts')).toBe(true);
    expect(matchesFiles('src/*.ts', 'src/deep/a.ts')).toBe(false);
    expect(matchesFiles('**/*.java', 'Main.java')).toBe(true);
    expect(matchesFiles('**/*.java', 'a/b/Main.java')).toBe(true);
    expect(matchesFiles('backend/**', 'backendx/a')).toBe(false);
  });

  it('refuses what cmd.exe would read under Windows', () => {
    expect(() => checkVerification({ name: 'X', command: 'mvn %PATH%' })).toThrow(/n'est pas/);
    expect(() => checkVerification({ name: 'X', command: 'mvn a^b' })).toThrow(/n'est pas/);
  });
});
