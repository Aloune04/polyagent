import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type { BuildStatus, HistoryFrame, HistoryKind } from '@multi-ide/shared';

const execFileAsync = promisify(execFile);
const IDENTITY = ['-c', 'user.name=Multi-IDE', '-c', 'user.email=multi-ide@localhost'];

export interface HistoryOptions {
  /** Git directory of the base project (shared by every agent worktree). */
  gitDir: string;
  /** Folder for this agent's history files (build outputs, extracted sources). */
  dir: string;
  /** Ref holding the chain of history commits, e.g. `refs/multi-ide/history/alice`. */
  ref: string;
  /** Tree to use for steps recorded before the first build. */
  initialTree: () => Promise<string>;
  /**
   * Successful build outputs kept for the replay preview (default 30): older ones are removed,
   * their steps keep their sources and errors but no longer show a preview.
   */
  keepOutputs?: number;
}

export interface RecordInput {
  kind: HistoryKind;
  label: string;
  status: BuildStatus;
  errors?: string[];
  /** Folder holding the exact sources of this step (build steps). */
  sources?: string;
  /** Build output to keep for the replay preview (successful builds). */
  output?: string;
}

/**
 * Records an agent's construction step by step so it can be replayed. Each step is a git
 * commit on a private ref (never on a branch): its tree is the snapshot of the built
 * sources, its message the step's metadata. Git deduplicates identical files, so a step
 * costs little. Successful build outputs are copied next to it for the replay preview.
 */
export class History {
  private frames: HistoryFrame[] = [];
  private trees: string[] = [];
  private head?: string;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: HistoryOptions) {}

  get length(): number {
    return this.frames.length;
  }

  list(): HistoryFrame[] {
    return this.frames.map((f) => ({ ...f, files: [...f.files], errors: [...f.errors] }));
  }

  get(index: number): HistoryFrame | undefined {
    return this.frames[index];
  }

  tree(index: number): string | undefined {
    return this.trees[index];
  }

  /** Reloads the steps recorded before a restart. */
  async load(): Promise<void> {
    const head = await this.git(['rev-parse', '-q', '--verify', this.options.ref]).catch(() => '');
    if (!head) return;
    const out = await this.git(['log', '--reverse', '--format=%T%x00%B%x1e', this.options.ref]);
    this.frames = [];
    this.trees = [];
    for (const record of out.split('\x1e')) {
      const [tree, message] = record.trim().split('\0');
      if (!tree || !message) continue;
      try {
        this.frames.push({ ...(JSON.parse(message) as HistoryFrame), index: this.frames.length });
        this.trees.push(tree);
      } catch {
        // not one of our steps
      }
    }
    this.head = head;
    await this.prune();
  }

  /** Adds a step. Steps are written one at a time, in the order they were recorded. */
  record(input: RecordInput): Promise<HistoryFrame> {
    const next = this.queue.then(() => this.write(input));
    this.queue = next.catch(() => {});
    return next;
  }

  /** Extracts a step's sources into a folder (cached) and returns its path. */
  async materialize(index: number): Promise<string> {
    const tree = this.trees[index];
    if (!tree) throw new Error('Étape introuvable');
    const dir = path.join(this.options.dir, String(index), 'src');
    if (await exists(dir)) return dir;
    const tmp = `${dir}.tmp-${process.pid}`;
    await fs.rm(tmp, { recursive: true, force: true });
    const files = (await this.git(['ls-tree', '-r', '--name-only', tree])).split('\n');
    for (const file of files.filter(Boolean)) {
      const target = path.join(tmp, file);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, await this.blob(`${tree}:${file}`));
    }
    await fs.mkdir(tmp, { recursive: true });
    await fs.rename(tmp, dir).catch(() => fs.rm(tmp, { recursive: true, force: true }));
    return dir;
  }

  /** Content of a file at a given step. */
  async readFile(index: number, file: string): Promise<string | undefined> {
    const tree = this.trees[index];
    if (!tree) return undefined;
    return (await this.blob(`${tree}:${file}`).catch(() => undefined))?.toString('utf8');
  }

  /**
   * Files of a step whose content differs from the given commit or tree (e.g. the base
   * branch). Only content counts: a step is a snapshot of copied sources, so a file that is
   * executable in the repository would otherwise always show as changed.
   */
  async changedFrom(index: number, commit: string): Promise<string[]> {
    const tree = this.trees[index];
    if (!tree) return [];
    const [base, step] = await Promise.all([this.blobs(commit), this.blobs(tree)]);
    const changed = new Set<string>();
    for (const [file, hash] of step) if (base.get(file) !== hash) changed.add(file);
    for (const file of base.keys()) if (!step.has(file)) changed.add(file);
    return [...changed].sort();
  }

  /** Blob hash of every file of a tree, by path. */
  private async blobs(spec: string): Promise<Map<string, string>> {
    const out = await this.git(['ls-tree', '-r', '-z', spec]);
    const files = new Map<string, string>();
    for (const entry of out.split('\0')) {
      // `<mode> blob <hash>\t<path>`; submodules (`commit`) are not sources.
      const match = /^\d+ blob ([0-9a-f]+)\t(.+)$/s.exec(entry);
      if (match) files.set(match[2], match[1]);
    }
    return files;
  }

  /** Build output kept for a step, if it was a successful build. */
  outputDir(index: number): string {
    return path.join(this.options.dir, String(index), 'dist');
  }

  async remove(): Promise<void> {
    await this.queue;
    await this.git(['update-ref', '-d', this.options.ref]).catch(() => {});
    await fs.rm(this.options.dir, { recursive: true, force: true });
    this.frames = [];
    this.trees = [];
    this.head = undefined;
  }

  private async write(input: RecordInput): Promise<HistoryFrame> {
    const index = this.frames.length;
    const previous = this.trees.at(-1);
    const tree = input.sources
      ? await this.writeTree(input.sources)
      : (previous ?? (await this.options.initialTree()));
    const files = previous
      ? (await this.git(['diff-tree', '-r', '--name-only', previous, tree])).split('\n')
      : [];
    let previewFrame = this.frames.at(-1)?.previewFrame;
    if (input.output) {
      await fs.cp(input.output, this.outputDir(index), { recursive: true });
      previewFrame = index;
    }
    const frame: HistoryFrame = {
      index,
      kind: input.kind,
      at: Date.now(),
      label: input.label,
      status: input.status,
      errors: input.errors ?? [],
      files: files.filter(Boolean),
      previewFrame,
    };
    const parent = this.head ? ['-p', this.head] : [];
    const commit = await this.git([
      ...IDENTITY,
      'commit-tree',
      tree,
      ...parent,
      '-m',
      JSON.stringify(frame),
    ]);
    await this.git(['update-ref', this.options.ref, commit]);
    this.head = commit;
    this.frames.push(frame);
    this.trees.push(tree);
    if (input.output) await this.prune();
    return frame;
  }

  /**
   * Removes the build outputs older than the last `keepOutputs` successful builds, and the
   * extracted sources of those steps (extracted again from git when asked).
   */
  private async prune(): Promise<void> {
    const keep = Math.max(1, this.options.keepOutputs ?? 30);
    const builds = this.frames.filter((f) => f.previewFrame === f.index).map((f) => f.index);
    for (const index of builds.slice(0, -keep)) {
      await fs.rm(path.join(this.options.dir, String(index)), { recursive: true, force: true });
    }
  }

  /** Snapshot of a folder as a git tree, through a private index (no branch is touched). */
  private async writeTree(folder: string): Promise<string> {
    await fs.mkdir(this.options.dir, { recursive: true });
    const index = path.join(this.options.dir, 'index.tmp');
    await fs.rm(index, { force: true });
    const env = { ...process.env, GIT_INDEX_FILE: index };
    const args = ['--git-dir', this.options.gitDir, '--work-tree', folder];
    await this.git([...args, 'add', '--all', '--', '.'], env, folder);
    return this.git([...args, 'write-tree'], env, folder);
  }

  private async blob(spec: string): Promise<Buffer> {
    const { stdout } = await execFileAsync(
      'git',
      ['--git-dir', this.options.gitDir, 'show', spec],
      {
        encoding: 'buffer',
        maxBuffer: 32 * 1024 * 1024,
      },
    );
    return stdout;
  }

  private async git(args: string[], env?: NodeJS.ProcessEnv, cwd?: string): Promise<string> {
    const full = args[0] === '--git-dir' ? args : ['--git-dir', this.options.gitDir, ...args];
    const { stdout } = await execFileAsync('git', full, {
      env,
      cwd,
      maxBuffer: 32 * 1024 * 1024,
    });
    return stdout.trim();
  }
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}
