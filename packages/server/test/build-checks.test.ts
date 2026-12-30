import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Verification } from '@multi-ide/shared';
import { BuildRunner } from '../src/build.js';

const FAKE_CHECK = fileURLToPath(new URL('./fixtures-check.mjs', import.meta.url));

let root: string;
let worktree: string;
let runner: BuildRunner | undefined;

function check(over: Partial<Verification> = {}): Verification {
  return {
    id: 'tests-backend',
    name: 'Tests backend',
    folder: '.',
    command: [process.execPath, FAKE_CHECK],
    timeoutSec: 60,
    files: 'backend/**',
    weight: 'legere',
    ...over,
  };
}

function runnerWith(list: Verification[]) {
  runner = new BuildRunner({
    cwd: worktree,
    outRoot: path.join(root, 'out'),
    command: null,
    watch: false,
    checks: { root: worktree, list: async () => list, queue: (task) => task() },
  });
  return runner;
}

async function write(text: string) {
  await fs.mkdir(path.join(worktree, 'backend'), { recursive: true });
  await fs.writeFile(path.join(worktree, 'backend/check.txt'), text);
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-checks-'));
  worktree = path.join(root, 'wt');
  await fs.mkdir(worktree, { recursive: true });
});

afterEach(async () => {
  await runner?.stop();
  runner = undefined;
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('declared checks run after a change (ADR-0042)', () => {
  it('runs a light check on a frozen copy when its files change, red then green', async () => {
    const build = runnerWith([check()]);
    await build.start();
    const states: string[] = [];
    build.on('state', (s) => states.push(s.checks?.[0]?.status ?? '-'));

    await write('ROUGE');
    await build.check(['backend/check.txt']);
    const red = build.state.checks?.[0];
    expect(red).toMatchObject({ id: 'tests-backend', status: 'failed', run: 1 });
    expect(red?.errors.join('\n')).toContain('CalculTest.addition');
    // The badge said « en cours » before the result.
    expect(states.slice(0, 2)).toEqual(['running', 'failed']);
    // Run on a copy, never in the worktree the agent keeps writing.
    expect(red?.output).toContain(path.join('out', 'checks', 'tests-backend'));

    await write('ok');
    await build.check(['backend/check.txt']);
    expect(build.state.checks?.[0]).toMatchObject({ status: 'passed', run: 2, errors: [] });
  });

  it('leaves alone the checks whose files did not change, and the heavy ones', async () => {
    const build = runnerWith([
      check(),
      check({ id: 'integration', name: 'Intégration', weight: 'lourde' }),
    ]);
    await build.start();
    await build.check(['frontend/src/App.tsx']);
    expect(build.state.checks).toBeUndefined();

    await write('ok');
    await build.check(['backend/check.txt']);
    expect(build.state.checks?.map((c) => c.id)).toEqual(['tests-backend']);
  });

  it('stops a check at its longest time and counts it red', async () => {
    const build = runnerWith([check({ timeoutSec: 0.3 })]);
    await build.start();
    await write('LENT');
    await build.check(['backend/check.txt']);
    expect(build.state.checks?.[0]?.status).toBe('failed');
    expect(build.state.checks?.[0]?.errors[0]).toBe('Durée maximale dépassée (0.3 s)');
  });

  it('drops the badge of a check no longer declared', async () => {
    const list = [check()];
    const build = runnerWith(list);
    await build.start();
    await write('ok');
    await build.check(['backend/check.txt']);
    expect(build.state.checks).toHaveLength(1);
    list.length = 0;
    await build.check(['backend/check.txt']);
    expect(build.state.checks).toBeUndefined();
  });
});
