import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import chokidar, { type FSWatcher } from 'chokidar';
import type { BuildState, CheckState, TestsState, Verification } from '@multi-ide/shared';
import { syncTree } from './sync.js';
import { matchesFiles } from './verifications.js';

const OUTPUT_LIMIT = 8_000;
/**
 * Tests that run longer are stopped and count as red, with a message that says so
 * (`POLYAGENT_TESTS_DELAI_MS`, 5 minutes by default).
 */
const TESTS_TIMEOUT_MS = Number(process.env.POLYAGENT_TESTS_DELAI_MS) || 300_000;
/** Placeholder held in `child` while the sources are being staged. */
const PENDING = { kill: () => true } as unknown as ChildProcess;
const IGNORED = /(^|[\\/])(node_modules|\.git|dist)([\\/]|$)/;
/** Never a reason to run a check: dependencies and build output (Maven, Gradle) of the worktree. */
const CHECK_IGNORED = /(^|[\\/])(node_modules|\.git|dist|target|build|\.gradle)([\\/]|$)/;

/**
 * At most `max` tasks at once; the others wait their turn, in order. A freed slot goes
 * straight to the first one waiting.
 */
export class Slots {
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(readonly max: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.running < this.max) this.running++;
    else await new Promise<void>((resolve) => this.waiting.push(resolve));
    try {
      return await task();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.running--;
    }
  }
}

/**
 * Test runs at once, for all the agents and projects of this server: each Vitest or Jest run
 * starts a worker per processor, and a dozen agents testing together froze the computer.
 * `POLYAGENT_TESTS_PARALLELES` changes the number (2 by default).
 */
const testSlots = new Slots(Math.max(1, Number(process.env.POLYAGENT_TESTS_PARALLELES) || 2));

/** The declared checks, run after a change to their files (ADR-0042). */
export interface ChecksOptions {
  /** The worktree root: check folders and file patterns are relative to it. */
  root: string;
  /** The checks declared now (read at each run: the person may change them). */
  list: () => Promise<Verification[]>;
  /** Runs one check at a time for the whole project. */
  queue: <T>(task: () => Promise<T>) => Promise<T>;
}

export interface BuildCommand {
  cmd: string;
  args: string[];
}

export interface BuildRunnerOptions {
  /** Folder watched and built (the agent worktree). */
  cwd: string;
  /** Where builds are written; the last successful one is kept in `<outRoot>/last-good`. */
  outRoot: string;
  /** `null` when the project has nothing to build: every build succeeds at once. */
  command?: BuildCommand | null;
  /**
   * Run after a successful build, in the same folder. By default `npm test`, only when the
   * project has a `test` script; `null` never runs tests. A red test does not fail the build.
   */
  tests?: BuildCommand | null;
  debounceMs?: number;
  watch?: boolean;
  /**
   * Called after a successful build with the folder holding its exact sources, before the
   * next build may overwrite it (used to update the live preview).
   */
  onSuccess?: (sourcesDir: string) => Promise<void>;
  /**
   * Called after every build with its final state, the folder holding its exact sources and,
   * on success, its output; awaited before the next build may overwrite them.
   */
  onFinished?: (state: BuildState, sourcesDir: string, outputDir?: string) => Promise<void>;
  /** The project's light checks (ADR-0042); none when unset. */
  checks?: ChecksOptions;
}

export const DEFAULT_BUILD: BuildCommand = { cmd: 'npm', args: ['run', 'build', '--silent'] };

/** Tests of a project that has a `test` script, run after each successful build. */
export const DEFAULT_TESTS: BuildCommand = { cmd: 'npm', args: ['test', '--silent'] };

/**
 * Rebuilds a worktree after each burst of file changes. Each build runs on a copy of the
 * sources taken when it starts (`<outRoot>/stage`), so its result always matches one
 * consistent set of files even if the agent keeps writing. A failed build never touches
 * `last-good`, so the preview always shows the last version that compiled.
 */
export class BuildRunner extends EventEmitter {
  readonly lastGoodDir: string;
  /** Sources of the build in progress or of the last finished one. */
  readonly stageDir: string;
  private readonly options: Required<
    Omit<BuildRunnerOptions, 'onSuccess' | 'onFinished' | 'command' | 'tests' | 'checks'>
  > &
    Pick<BuildRunnerOptions, 'onSuccess' | 'onFinished' | 'checks'> & {
      command: BuildCommand | null;
      tests: BuildCommand | null;
    };
  private watcher?: FSWatcher;
  private timer?: NodeJS.Timeout;
  private child?: ChildProcess;
  private rerun = false;
  private stopped = false;
  /** Copy of the sources and build in progress, awaited by `stop`. */
  private running?: Promise<unknown>;
  private checksWatcher?: FSWatcher;
  private checksTimer?: NodeJS.Timeout;
  /** Files changed (relative to the worktree root) since the checks last looked. */
  private readonly changed = new Set<string>();
  /** The checks being run, awaited by `stop`; another round follows when files changed meanwhile. */
  private checking?: Promise<void>;
  private recheck = false;
  private checkChild?: ChildProcess;
  state: BuildState;

  constructor(options: BuildRunnerOptions) {
    super();
    this.state = { status: 'idle', run: 0, errors: [], output: '', stale: false };
    if (options.command === null) this.state.skipped = true;
    this.options = {
      cwd: options.cwd,
      outRoot: options.outRoot,
      command: options.command === null ? null : (options.command ?? DEFAULT_BUILD),
      tests: options.tests === null ? null : (options.tests ?? DEFAULT_TESTS),
      debounceMs: options.debounceMs ?? 600,
      watch: options.watch ?? true,
      onSuccess: options.onSuccess,
      onFinished: options.onFinished,
      checks: options.checks,
    };
    this.lastGoodDir = path.join(options.outRoot, 'last-good');
    this.stageDir = path.join(options.outRoot, 'stage');
  }

  async start(): Promise<void> {
    await fs.mkdir(this.options.outRoot, { recursive: true });
    try {
      const stat = await fs.stat(this.lastGoodDir);
      this.state.lastGoodAt = stat.mtimeMs;
    } catch {
      // no successful build yet
    }
    if (this.options.watch) {
      this.watcher = chokidar.watch(this.options.cwd, {
        ignored: (p) => IGNORED.test(path.relative(this.options.cwd, p)),
        ignoreInitial: true,
      });
      this.watcher.on('all', () => this.schedule());
      const { checks } = this.options;
      if (checks) {
        this.checksWatcher = chokidar.watch(checks.root, {
          ignored: (p) => CHECK_IGNORED.test(path.relative(checks.root, p)),
          ignoreInitial: true,
        });
        this.checksWatcher.on('all', (_event, file) => {
          this.changed.add(path.relative(checks.root, file).split(path.sep).join('/'));
          clearTimeout(this.checksTimer);
          this.checksTimer = setTimeout(() => void this.check(), this.options.debounceMs);
        });
      }
    }
  }

  /**
   * Runs the light checks concerned by the files changed since the last look (plus the given
   * `files`, relative to the worktree root), one after the other. A round asked while one runs
   * follows it.
   */
  async check(files: string[] = []): Promise<void> {
    for (const file of files) this.changed.add(file);
    if (this.checking) {
      this.recheck = true;
      return this.checking;
    }
    this.checking = this.checkRound().finally(() => {
      this.checking = undefined;
    });
    await this.checking;
    if (this.recheck && !this.stopped) {
      this.recheck = false;
      await this.check();
    }
  }

  private async checkRound(): Promise<void> {
    const { checks } = this.options;
    if (!checks || this.stopped) return;
    const files = [...this.changed];
    this.changed.clear();
    const declared = await checks.list().catch(() => [] as Verification[]);
    // Nothing declared and no badge to drop: the agent's state does not move.
    if (declared.length === 0 && !this.state.checks) return;
    const due = declared.filter(
      (v) => v.weight === 'legere' && files.some((f) => matchesFiles(v.files, f)),
    );
    // A check no longer declared loses its badge; the due ones show « en cours » at once.
    const before = new Map((this.state.checks ?? []).map((c) => [c.id, c]));
    const next = declared.flatMap((v): CheckState[] => {
      const last = before.get(v.id);
      if (!due.includes(v)) return last ? [last] : [];
      return [
        {
          errors: [],
          output: '',
          run: 0,
          ...last,
          id: v.id,
          name: v.name,
          status: 'running',
        },
      ];
    });
    // No check due and the same badges: nothing to show.
    if (due.length > 0 || next.length !== before.size) this.setChecks(next);
    for (const v of due) {
      if (this.stopped) return;
      const result = await checks.queue(() => this.runCheck(v, checks.root));
      if (this.stopped) return;
      this.setChecks(
        (this.state.checks ?? []).map((c) =>
          c.id === v.id ? { ...result, run: c.run + 1, finishedAt: Date.now() } : c,
        ),
      );
    }
  }

  private setChecks(checks: CheckState[]): void {
    this.state = { ...this.state, checks: checks.length > 0 ? checks : undefined };
    this.emitState();
  }

  /** One check on a frozen copy of its folder, without a shell, stopped at its longest time. */
  private async runCheck(
    v: Verification,
    root: string,
  ): Promise<Omit<CheckState, 'run' | 'finishedAt'>> {
    const dir = path.join(this.options.outRoot, 'checks', v.id);
    const source = path.join(root, v.folder);
    let timedOut = false;
    let timer: NodeJS.Timeout | undefined;
    try {
      await syncTree(source, dir);
      await linkModules(source, dir);
      const [cmd, ...args] = v.command;
      const running = this.spawnIn(dir, { cmd, args }, {}, (child) => {
        this.checkChild = child;
      });
      timer = setTimeout(() => {
        timedOut = true;
        this.checkChild?.kill();
      }, v.timeoutSec * 1000);
      const { code, output } = await running;
      const passed = code === 0 && !timedOut;
      return {
        id: v.id,
        name: v.name,
        status: passed ? 'passed' : 'failed',
        errors: passed
          ? []
          : [
              ...(timedOut ? [`Durée maximale dépassée (${v.timeoutSec} s)`] : []),
              ...extractTestErrors(output),
            ],
        output: output.slice(-OUTPUT_LIMIT),
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { id: v.id, name: v.name, status: 'failed', errors: [message], output: message };
    } finally {
      clearTimeout(timer);
      this.checkChild = undefined;
    }
  }

  /** Requests a build after the debounce delay; bursts of changes collapse into one build. */
  schedule(): void {
    if (this.stopped) return;
    if (!this.state.stale) {
      this.state.stale = true;
      this.emitState();
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.build(), this.options.debounceMs);
  }

  /** Runs a build now. If one is already running, another runs right after it. */
  async build(): Promise<BuildState> {
    if (this.child) {
      this.rerun = true;
      return new Promise((resolve) => this.once('finished', resolve));
    }
    const run = this.state.run + 1;
    const outDir = path.join(this.options.outRoot, `build-${run}`);
    this.state = {
      ...this.state,
      status: 'building',
      run,
      startedAt: Date.now(),
      finishedAt: undefined,
      stale: false,
    };
    this.emitState();

    // Mark the child slot before the copy so a concurrent build() call queues behind us.
    this.child = PENDING;
    let result: { code: number; output: string };
    try {
      const running = this.stage().then(() => this.exec(outDir));
      this.running = running;
      result = await running;
    } catch (err) {
      this.child = undefined;
      result = { code: 1, output: err instanceof Error ? err.message : String(err) };
    }
    const { code, output } = result;
    if (this.stopped) return this.state;
    const tests = code === 0 ? await this.runTests().catch(() => undefined) : undefined;
    if (this.stopped) return this.state;

    if (code === 0) {
      await this.options.onSuccess?.(this.stageDir).catch((err: unknown) => {
        console.error('[build] onSuccess:', err);
      });
      await fs.rm(this.lastGoodDir, { recursive: true, force: true });
      await fs
        .rename(outDir, this.lastGoodDir)
        // A project whose build ignores MULTI_IDE_OUT_DIR writes to its usual `dist`.
        .catch(() => fs.rename(path.join(this.stageDir, 'dist'), this.lastGoodDir))
        .catch(async () => {
          // Build command produced no output folder: keep an empty marker so the state is coherent.
          await fs.mkdir(this.lastGoodDir, { recursive: true });
        });
    } else {
      await fs.rm(outDir, { recursive: true, force: true });
    }

    this.state = {
      ...this.state,
      status: code === 0 ? 'success' : 'failed',
      finishedAt: Date.now(),
      errors: code === 0 ? [] : extractErrors(output),
      output: output.slice(-OUTPUT_LIMIT),
      lastGoodAt: code === 0 ? Date.now() : this.state.lastGoodAt,
      tests,
    };
    await this.options
      .onFinished?.({ ...this.state }, this.stageDir, code === 0 ? this.lastGoodDir : undefined)
      .catch((err: unknown) => console.error('[build] onFinished:', err));
    this.emitState();
    this.emit('finished', this.state);

    if (this.rerun) {
      this.rerun = false;
      return this.build();
    }
    return this.state;
  }

  async stop(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    clearTimeout(this.checksTimer);
    this.child?.kill();
    this.checkChild?.kill();
    await this.watcher?.close();
    await this.checksWatcher?.close();
    await this.checking?.catch(() => {});
    // A copy of the sources still running would write into folders about to be removed.
    await this.running?.catch(() => {});
  }

  /** Copies the worktree sources into the stage folder the build will run on. */
  private async stage(): Promise<void> {
    await syncTree(this.options.cwd, this.stageDir);
    await linkModules(this.options.cwd, this.stageDir);
  }

  private exec(outDir: string): Promise<{ code: number; output: string }> {
    const { command } = this.options;
    if (!command) {
      this.child = undefined;
      return Promise.resolve({ code: 0, output: '' });
    }
    return this.run(command, { MULTI_IDE_OUT_DIR: outDir });
  }

  /** Runs a command in the stage folder; `this.child` is set while it runs. */
  private run(
    { cmd, args }: BuildCommand,
    env: NodeJS.ProcessEnv,
  ): Promise<{ code: number; output: string }> {
    return this.spawnIn(this.stageDir, { cmd, args }, env, (child) => {
      this.child = child;
    }).finally(() => {
      this.child = undefined;
    });
  }

  /**
   * Runs a command in a folder and collects its output. Arguments are passed apart, never
   * joined by us into a command line; under Windows only, cmd.exe starts it (`npm`, `mvn` are
   * `.cmd` files), which is why a check's words refuse every character cmd.exe reads.
   */
  private spawnIn(
    cwd: string,
    { cmd, args }: BuildCommand,
    env: NodeJS.ProcessEnv,
    started: (child: ChildProcess) => void,
  ): Promise<{ code: number; output: string }> {
    return new Promise((resolve) => {
      let output = '';
      const child = spawn(cmd, args, {
        cwd,
        env: { ...process.env, ...env, FORCE_COLOR: '0', CI: '1' },
        shell: process.platform === 'win32',
      });
      started(child);
      const collect = (chunk: Buffer) => {
        output = (output + chunk.toString()).slice(-OUTPUT_LIMIT * 4);
      };
      child.stdout?.on('data', collect);
      child.stderr?.on('data', collect);
      child.on('error', (err) => {
        output += `\n${err.message}`;
      });
      child.on('close', (code) => {
        resolve({ code: code ?? 1, output });
      });
    });
  }

  /**
   * Runs the tests of the build that just succeeded. `undefined` when the project has none.
   * The slot of the running command stays taken, so a build asked meanwhile waits its turn.
   */
  private async runTests(): Promise<TestsState | undefined> {
    const command = this.options.tests;
    this.child = PENDING;
    let timer: NodeJS.Timeout | undefined;
    let timedOut = false;
    try {
      if (!command || (command === DEFAULT_TESTS && !(await this.hasTestScript()))) {
        return undefined;
      }
      // Waits for a free slot; the longest time counts from the start of the run.
      const result = await testSlots.run(async () => {
        if (this.stopped) return undefined;
        const running = this.run(command, {});
        timer = setTimeout(() => {
          timedOut = true;
          this.child?.kill();
        }, TESTS_TIMEOUT_MS);
        return running;
      });
      if (!result) return undefined;
      const { code, output } = result;
      return {
        status: code === 0 ? 'passed' : 'failed',
        errors:
          code === 0
            ? []
            : timedOut
              ? [testsTimedOut(TESTS_TIMEOUT_MS)]
              : extractTestErrors(output),
        output: output.slice(-OUTPUT_LIMIT),
      };
    } finally {
      clearTimeout(timer);
      this.child = undefined;
    }
  }

  /** The project has a real `test` script (not npm's placeholder). */
  private async hasTestScript(): Promise<boolean> {
    try {
      const pkg = JSON.parse(await fs.readFile(path.join(this.stageDir, 'package.json'), 'utf8'));
      const script: unknown = pkg?.scripts?.test;
      return (
        typeof script === 'string' && script.trim() !== '' && !/no test specified/.test(script)
      );
    } catch {
      return false;
    }
  }

  private emitState(): void {
    this.emit('state', { ...this.state });
  }
}

/**
 * Links the dependencies of `source` into its copy (a junction under Windows), again when they
 * moved: an agent that installs its own (jsdom, vitest…) replaces the shared junction of its
 * worktree with a folder of its own, and its builds and tests must then use that one.
 */
export async function linkModules(source: string, copy: string): Promise<void> {
  const link = path.join(copy, 'node_modules');
  const target = await fs.realpath(path.join(source, 'node_modules')).catch(() => undefined);
  const current = await fs.realpath(link).catch(() => undefined);
  if (target && current && samePath(target, current)) return;
  const stat = await fs.lstat(link).catch(() => undefined);
  // Only a link is replaced, never a folder: that one is the copy's own.
  if (stat && !stat.isSymbolicLink()) return;
  if (stat) await fs.unlink(link);
  if (target) await fs.symlink(target, link, 'junction');
}

function samePath(a: string, b: string): boolean {
  const norm = (p: string) => path.resolve(p).replace(/[\\/]+$/, '');
  return process.platform === 'win32'
    ? norm(a).toLowerCase() === norm(b).toLowerCase()
    : norm(a) === norm(b);
}

/**
 * Output without its terminal colors and other escape sequences. `tsc` colors its errors even
 * when it does not write to a terminal; typed into an AI's terminal, an escape character is read
 * as a key (Esc interrupts Claude Code) and the codes only waste tokens.
 */
export function stripAnsi(text: string): string {
  return (
    text
      // eslint-disable-next-line no-control-regex
      .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
      // eslint-disable-next-line no-control-regex
      .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
  );
}

/** Keeps the lines that look like compiler errors (TypeScript, Vite/Rollup, esbuild). */
export function extractErrors(output: string): string[] {
  const lines = stripAnsi(output)
    .split(/\r?\n/)
    .map((l) => l.trimEnd());
  const errors = lines.filter((l) => /error|erreur|failed to|cannot find|is not/i.test(l));
  const unique = [...new Set(errors.map((l) => l.trim()))].filter(Boolean);
  if (unique.length > 0) return unique.slice(0, 20);
  const tail = lines.filter(Boolean).slice(-5);
  return tail.length > 0 ? tail : ['Le build a échoué sans message.'];
}

/**
 * What the agent reads when its tests were stopped for taking too long: no test failed, so
 * passed lines (whose names may say « error ») are never sent as failures.
 */
export function testsTimedOut(ms: number): string {
  const minutes = String(Math.round((ms / 60_000) * 10) / 10).replace('.', ',');
  return `Tests arrêtés au bout de ${minutes} min (délai dépassé), aucun échec lu : ce n'est pas forcément ton code. Ne change rien pour ça ; si ça se répète, dis-le à ton chef (réglage POLYAGENT_TESTS_DELAI_MS).`;
}

/** A line of a passed test (Vitest, Jest, pytest, TAP): never a failure, whatever its name. */
const PASSED = /^(✓|✔|√|PASS\b|ok\b|PASSED\b)|\bPASSED$/;

/** Keeps the lines that tell what failed in a test run (Vitest, Jest, pytest, Mocha). */
export function extractTestErrors(output: string): string[] {
  const lines = stripAnsi(output)
    .split(/\r?\n/)
    .map((l) => l.trim());
  const failures = lines.filter(
    (l) => !PASSED.test(l) && /fail|✗|×|assert|expected|error|erreur|timed out/i.test(l),
  );
  const unique = [...new Set(failures)].filter(Boolean);
  if (unique.length > 0) return unique.slice(0, 20);
  const tail = lines.filter(Boolean).slice(-5);
  return tail.length > 0 ? tail : ['Les tests ont échoué sans message.'];
}
