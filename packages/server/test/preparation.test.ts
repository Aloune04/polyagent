import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  proposeSetup,
  readPreparation,
  runScript,
  savePreparation,
  scriptShell,
} from '../src/preparation.js';

let tmp: string;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-preparation-'));
});

afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

describe('preparation of a worktree (ADR-0049)', () => {
  it('keeps the scripts in the state folder, an empty one removed', async () => {
    expect(await readPreparation(tmp)).toEqual({});
    await savePreparation(tmp, { setup: 'cp a b\r\n', cleanup: '  ' });
    expect(await readPreparation(tmp)).toEqual({ setup: 'cp a b\n' });
    await expect(savePreparation(tmp, { setup: 42 })).rejects.toThrow('Script invalide');
    await expect(savePreparation(tmp, { setup: 'x'.repeat(20_001) })).rejects.toThrow();
  });

  it('runs a script in the worktree with what it knows of the agent, and reports a failure', async () => {
    const ok = await runScript('echo "$POLYAGENT_AGENT" > agent.txt && echo fait', {
      cwd: tmp,
      env: { POLYAGENT_AGENT: 'dev-back' },
    });
    expect(ok).toEqual({ ok: true, output: 'fait' });
    expect((await fs.readFile(path.join(tmp, 'agent.txt'), 'utf8')).trim()).toBe('dev-back');

    const failed = await runScript('echo "il manque .env" >&2; exit 3', { cwd: tmp, env: {} });
    expect(failed).toEqual({ ok: false, output: 'il manque .env' });

    const slow = await runScript('sleep 5', { cwd: tmp, env: {}, timeoutMs: 200 });
    expect(slow.ok).toBe(false);
    expect(slow.output).toMatch(/Arrêté/);
  });

  it('runs scripts with sh, Git Bash under Windows, PowerShell without it', () => {
    expect(scriptShell('linux').file).toBe('sh');
    expect(scriptShell('win32', 'C:/Git/usr/bin/bash.exe').file).toBe('C:/Git/usr/bin/bash.exe');
    expect(scriptShell('win32', null).file).toBe('powershell.exe');
  });

  it('proposes to copy the .env files git ignores, and the Maven dependencies', async () => {
    expect(await proposeSetup(tmp)).toBe('');
    execFileSync('git', ['init', '-q'], { cwd: tmp });
    await fs.writeFile(path.join(tmp, '.gitignore'), '.env\n.env.local\n');
    await fs.writeFile(path.join(tmp, '.env'), 'CLE=1\n');
    await fs.writeFile(path.join(tmp, '.env.local'), 'CLE=2\n');
    await fs.writeFile(path.join(tmp, '.env.example'), 'CLE=\n');
    await fs.writeFile(path.join(tmp, 'pom.xml'), '<project/>\n');
    expect(await proposeSetup(tmp)).toBe(
      [
        'cp "$POLYAGENT_BASE/.env" ".env"',
        'cp "$POLYAGENT_BASE/.env.local" ".env.local"',
        'mvn -B -q dependency:go-offline',
      ].join('\n'),
    );
  });
});
