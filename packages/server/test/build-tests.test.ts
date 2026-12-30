import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BuildRunner,
  Slots,
  extractErrors,
  extractTestErrors,
  stripAnsi,
  testsTimedOut,
} from '../src/build.js';

const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));
const FAKE_TESTS = fileURLToPath(new URL('./fixtures-tests.mjs', import.meta.url));

let root: string;
let runner: BuildRunner | undefined;

async function project(app: string, scripts?: Record<string, string>) {
  const cwd = path.join(root, 'app');
  await fs.mkdir(path.join(cwd, 'src'), { recursive: true });
  await fs.writeFile(path.join(cwd, 'src/App.tsx'), app);
  await fs.writeFile(path.join(cwd, 'package.json'), JSON.stringify({ name: 'p', scripts }));
  return cwd;
}

function runnerFor(cwd: string, tests?: { cmd: string; args: string[] } | null) {
  runner = new BuildRunner({
    cwd,
    outRoot: path.join(root, 'out'),
    command: { cmd: process.execPath, args: [FAKE_BUILD] },
    tests,
    watch: false,
  });
  return runner;
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-'));
});

afterEach(async () => {
  await runner?.stop();
  runner = undefined;
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('tests run after a successful build', () => {
  it('reports red tests without failing the build, then green ones', async () => {
    const cwd = await project('TESTROUGE\n');
    const state = await runnerFor(cwd, { cmd: process.execPath, args: [FAKE_TESTS] }).build();
    expect(state.status).toBe('success');
    expect(state.tests).toMatchObject({ status: 'failed' });
    expect(state.tests?.errors.join('\n')).toContain('AssertionError');
    // The preview is the one of this build, whatever the tests say.
    await fs.access(path.join(root, 'out', 'last-good', 'index.html'));

    await fs.writeFile(path.join(cwd, 'src/App.tsx'), 'export const ok = 1;\n');
    const fixed = await runner!.build();
    expect(fixed.status).toBe('success');
    expect(fixed.tests).toMatchObject({ status: 'passed', errors: [] });
  });

  it('does not run tests when the build fails', async () => {
    const cwd = await project('ERREUR TESTROUGE\n');
    const state = await runnerFor(cwd, { cmd: process.execPath, args: [FAKE_TESTS] }).build();
    expect(state.status).toBe('failed');
    expect(state.tests).toBeUndefined();
  });

  it('runs npm test only when the project has a test script', async () => {
    // The default command is `npm test`: with no script there is nothing to run.
    const none = await project('export const ok = 1;\n', { build: 'x' });
    expect((await runnerFor(none).build()).tests).toBeUndefined();
    // npm's own placeholder is not a test.
    await fs.writeFile(
      path.join(none, 'package.json'),
      JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }),
    );
    expect((await runner!.build()).tests).toBeUndefined();
  });

  it('never runs tests when turned off', async () => {
    const cwd = await project('TESTROUGE\n');
    const state = await runnerFor(cwd, null).build();
    expect(state.status).toBe('success');
    expect(state.tests).toBeUndefined();
  });
});

describe('terminal colors in errors', () => {
  const red = '\x1b[96msrc/App.tsx\x1b[0m:\x1b[93m1\x1b[0m - \x1b[91merror\x1b[0m TS2307: nope';

  it('are removed from the errors of a build and of tests', () => {
    expect(extractErrors(red)).toEqual(['src/App.tsx:1 - error TS2307: nope']);
    expect(extractTestErrors(`\x1b[31m FAIL \x1b[39m a.test.ts\n${red}`)).toEqual([
      'FAIL  a.test.ts',
      'src/App.tsx:1 - error TS2307: nope',
    ]);
    expect(stripAnsi('a\x1b]0;titre\x07b\x1b[2Jc')).toBe('abc');
  });
});

describe('extractTestErrors', () => {
  it('keeps the lines that tell what failed, or the end of the output', () => {
    expect(
      extractTestErrors('ok 1\n FAIL  a.test.ts > x\nAssertionError: expected 1 to be 2\n'),
    ).toEqual(['FAIL  a.test.ts > x', 'AssertionError: expected 1 to be 2']);
    expect(extractTestErrors('a\nb\n')).toEqual(['a', 'b']);
    expect(extractTestErrors('')).toEqual(['Les tests ont échoué sans message.']);
  });

  it('never sends a passed test as a failure, whatever its name', () => {
    const passed = [
      ' ✓ src/Pieces.test.tsx > efface l’erreur après un dépôt réussi 12ms',
      ' √ src/api.test.ts > rejects an expected error',
      'PASS src/a.test.ts',
      'tests/test_x.py::test_error_path PASSED',
    ].join('\n');
    // Nothing failed: the end of the output, as for any run without a failure line.
    expect(extractTestErrors(`${passed}\nfin`)).toEqual([
      ...passed.split('\n').map((l) => l.trim()),
      'fin',
    ]);
    expect(extractTestErrors(`${passed}\n FAIL  b.test.ts > x`)).toEqual(['FAIL  b.test.ts > x']);
  });

  it('says that tests stopped for taking too long found no failure', () => {
    expect(testsTimedOut(300_000)).toMatch(
      /^Tests arrêtés au bout de 5 min \(délai dépassé\), aucun échec lu/,
    );
    expect(testsTimedOut(90_000)).toContain('1,5 min');
  });
});

describe('Slots', () => {
  it('runs at most `max` tasks at once, the others in order', async () => {
    const slots = new Slots(2);
    let running = 0;
    let most = 0;
    const order: number[] = [];
    const task = (n: number) => async () => {
      running++;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      running--;
      order.push(n);
      return n;
    };
    const results = await Promise.all([1, 2, 3, 4, 5].map((n) => slots.run(task(n))));
    expect(results).toEqual([1, 2, 3, 4, 5]);
    expect(most).toBe(2);
    expect(order.slice(2)).toEqual([3, 4, 5]);
  });

  it('frees the slot when a task fails', async () => {
    const slots = new Slots(1);
    await expect(slots.run(() => Promise.reject(new Error('rouge')))).rejects.toThrow('rouge');
    await expect(slots.run(async () => 'vert')).resolves.toBe('vert');
  });
});
