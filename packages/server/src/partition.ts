import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { promisify } from 'node:util';
import type { ProjectScore, TimeTask } from '@multi-ide/shared';
import { SECRET_PATH } from './auto-validation.js';
import type { History } from './history.js';

/**
 * The score of a project, to play its music again (ADR-0088): the steps of its agents, those
 * closed since included, completed by the commits of the base branch. Bounded in size and time.
 */

const execFileAsync = promisify(execFile);
/** Three instruments a bar over some sixty bars: more steps would not be heard. */
const MAX_STEPS = 180;
const MAX_COMMITS = 5000;
/** Steps kept of an agent that is closed. */
const KEPT_STEPS = 60;
const KEPT_FILES = 500;
const LINES = 3;
const LINE_LENGTH = 120;
const GIT_MS = 10_000;
const DIFF_BYTES = 64 * 1024 * 1024;
/** Files nobody writes by hand: no music in them. */
const GENERATED = /[-.]lock\b|\.svg$|\.min\./;

interface Step {
  at: number;
  /** End of a build: green, or red. */
  green?: boolean;
  /** Trees before and after, to read the lines added. */
  from?: string;
  to?: string;
  lines: string[];
}

export interface Voice {
  id: string;
  name: string;
  role?: string;
  /** While it worked, and the files it changed: the commits it made are not played twice. */
  start: number;
  end?: number;
  files: string[];
  steps: Step[];
}

/** What an agent's history gives to play: the builds that changed something, or turned red. */
export function agentVoice(
  agent: { id: string; name: string; role?: { name: string } },
  history: History,
): Voice {
  const frames = history.list();
  return {
    id: agent.id,
    name: agent.name,
    role: agent.role?.name,
    start: frames[0]?.at ?? Date.now(),
    files: [...new Set(frames.flatMap((f) => f.files))],
    steps: frames
      .filter((f) => f.kind === 'build' && (f.files.length > 0 || f.status === 'failed'))
      .map((f) => ({
        at: f.at,
        green: f.status === 'success',
        from: history.tree(f.index - 1),
        to: history.tree(f.index),
        lines: [],
      })),
  };
}

const closedFile = (statePath: string) => path.join(statePath, 'partition.jsonl');

/** Keeps what an agent played, before its history goes with it. */
export async function keepVoice(statePath: string, gitDir: string, voice: Voice): Promise<void> {
  if (voice.steps.length === 0) return;
  const steps = spread(voice.steps, KEPT_STEPS).map((s) => ({ ...s, lines: [...s.lines] }));
  await readLines(gitDir, steps);
  const kept: Voice = {
    ...voice,
    end: Date.now(),
    files: voice.files.slice(0, KEPT_FILES),
    steps: steps.map(({ at, green, lines }) => ({ at, green, lines })),
  };
  await fs.appendFile(closedFile(statePath), `${JSON.stringify(kept)}\n`);
}

async function closedVoices(statePath: string): Promise<Voice[]> {
  const text = await fs.readFile(closedFile(statePath), 'utf8').catch(() => '');
  return text.split('\n').flatMap((line) => {
    try {
      return line ? [JSON.parse(line) as Voice] : [];
    } catch {
      return []; // a line cut by a stop of the server
    }
  });
}

interface Commit extends Step {
  /** Agent or author, as found. */
  id: string;
  name: string;
  files: string[];
}

/**
 * The commits of the base branch. Their agent is the one named by the merge that brought them
 * (`agent/<name>`), else the only one whose task, ended by a merge, was going on; else the author.
 */
async function baseCommits(gitDir: string, base: string, tasks: TimeTask[]): Promise<Commit[]> {
  const format = '--format=%x1e%H%x00%P%x00%T%x00%ct%x00%an%x00%s%x00';
  const { stdout } = await execFileAsync(
    'git',
    [
      ...['--git-dir', gitDir, '-c', 'core.quotePath=false', 'log', `-${MAX_COMMITS}`],
      ...['--topo-order', '--name-only', '--no-renames', format, base, '--'],
    ],
    { maxBuffer: DIFF_BYTES, timeout: GIT_MS },
  );
  const log = stdout
    .split('\x1e')
    .slice(1)
    .map((record) => {
      const [hash, parents, tree, seconds, author, subject, files] = record.split('\0');
      return {
        hash,
        parents: parents.split(' ').filter(Boolean),
        tree,
        at: Number(seconds) * 1000,
        author,
        subject,
        files: files.split('\n').filter(Boolean),
      };
    });
  const byHash = new Map(log.map((c) => [c.hash, c]));
  const mainline = new Set<string>();
  for (let c = log[0]; c; c = byHash.get(c.parents[0])!) mainline.add(c.hash);
  // Newest first: a merge names the branch it brings, which goes on until it meets the base.
  const branch = new Map<string, string>();
  for (const { hash, parents, subject } of log) {
    const named = parents.length > 1 ? /\bagent\/([\w.-]+)/.exec(subject)?.[1] : undefined;
    if (named) branch.set(parents[1], named);
    const mine = branch.get(hash);
    if (mine && parents[0] && !mainline.has(hash) && !branch.has(parents[0])) {
      branch.set(parents[0], mine);
    }
  }
  const merged = tasks.filter((t) => t.merged && t.end !== undefined);
  return log
    .filter((c) => c.parents.length < 2)
    .map((c) => {
      const named = mainline.has(c.hash) ? undefined : branch.get(c.hash);
      const during = merged.filter((t) => t.start <= c.at + 999 && c.at <= t.end!);
      const [id, name] = named
        ? [named, named]
        : during.length === 1
          ? [during[0].agentId, during[0].name ?? during[0].agentId]
          : [`auteur:${c.author}`, c.author];
      const from = byHash.get(c.parents[0])?.tree;
      return { id, name, at: c.at, from, to: c.tree, files: c.files, lines: [] };
    });
}

/** At most `max` items, evenly spread from the first to the last. */
export function spread<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items;
  if (max < 2) return items.slice(0, Math.max(0, max));
  return Array.from(
    { length: max },
    (_, i) => items[Math.round((i * (items.length - 1)) / (max - 1))],
  );
}

/**
 * Reads the first lines each step added, by one git command for all of them. Files that may hold
 * secrets are left out. Past the limits, the steps left have no line: only their agent is heard.
 */
function readLines(gitDir: string, steps: Step[]): Promise<void> {
  const byTrees = new Map<string, Step[]>();
  for (const step of steps) {
    if (!step.from || !step.to || step.from === step.to) continue;
    const key = `${step.from} ${step.to}`;
    byTrees.set(key, [...(byTrees.get(key) ?? []), step]);
  }
  if (byTrees.size === 0) return Promise.resolve();
  return new Promise((resolve) => {
    const git = spawn(
      'git',
      [
        ...['--git-dir', gitDir, '-c', 'core.quotePath=false', 'diff-tree', '--stdin', '-r', '-p'],
        ...['-U0', '--no-renames', '--no-ext-diff', '--no-textconv', '--no-color'],
      ],
      { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true },
    );
    const timer = setTimeout(() => git.kill(), GIT_MS);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    git.on('error', done);
    let bytes = 0;
    git.stdout.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > DIFF_BYTES) git.kill();
    });
    let current: Step[] = [];
    let read = false;
    let skipped = false;
    const reader = readline.createInterface({ input: git.stdout, crlfDelay: Infinity });
    reader.on('line', (line) => {
      if (/^[0-9a-f]{40,64} [0-9a-f]{40,64}$/.test(line)) {
        current = byTrees.get(line) ?? [];
        read = false;
      } else if (line.startsWith('diff --git ')) {
        read = false;
        // The path alone: `a/<path> b/<path>`, the same twice without renames.
        const both = line.slice(11).replaceAll('"', '');
        const file = both.slice((both.length + 1) / 2 + 2);
        skipped = SECRET_PATH.test(file) || GENERATED.test(file);
      } else if (line.startsWith('@@')) {
        read = !skipped;
      } else if (read && line.startsWith('+') && /[\p{L}\p{N}]/u.test(line)) {
        const text = line.slice(1, 1 + LINE_LENGTH);
        for (const step of current) if (step.lines.length < LINES) step.lines.push(text);
      }
    });
    reader.on('close', done);
    git.stdin.on('error', () => {}); // killed before it read everything
    git.stdin.end([...byTrees.keys()].map((key) => `${key}\n`).join(''));
  });
}

export async function projectScore(options: {
  gitDir: string;
  base: string;
  statePath: string;
  /** The agents still there. */
  agents: Voice[];
  /** The tasks of the time log (ADR-0045). */
  tasks: TimeTask[];
  /** Paths of the repository as the histories write them (inside the web app). */
  inApp: (files: string[]) => string[];
}): Promise<ProjectScore> {
  const recorded = [...(await closedVoices(options.statePath)), ...options.agents];
  const commits = await baseCommits(options.gitDir, options.base, options.tasks).catch(
    (err: unknown) => {
      console.error('[partition] historique git :', err);
      return [];
    },
  );
  const spans = recorded.map((v) => ({ ...v, files: new Set(v.files) }));
  const voices = new Map<string, { name: string; role?: string }>();
  const steps: (Step & { id: string })[] = [];
  for (const v of recorded) {
    if (v.steps.length === 0) continue;
    voices.set(v.id, { name: v.name, role: v.role });
    steps.push(...v.steps.map((s) => ({ ...s, id: v.id, lines: [...s.lines] })));
  }
  for (const c of commits) {
    const files = options.inApp(c.files);
    // Already heard, build after build, from the agent that wrote it.
    const heard = spans.some(
      (v) =>
        v.start <= c.at + 999 &&
        c.at <= (v.end ?? Infinity) &&
        files.some((file) => v.files.has(file)),
    );
    if (heard) continue;
    if (!voices.has(c.id)) voices.set(c.id, { name: c.name });
    steps.push(c);
  }
  steps.sort((a, b) => a.at - b.at);

  // Everyone is heard once at least, as far as there is room; the rest is spread evenly.
  const firsts = new Map<string, Step>();
  for (const s of steps) if (!firsts.has(s.id)) firsts.set(s.id, s);
  const first = new Set(spread([...firsts.values()], MAX_STEPS));
  const others = spread(
    steps.filter((s) => !first.has(s)),
    MAX_STEPS - first.size,
  );
  const chosen = steps.length <= MAX_STEPS ? steps : [...first, ...others];
  const played = (chosen as typeof steps).sort((a, b) => a.at - b.at);
  await readLines(
    options.gitDir,
    played.filter((s) => s.lines.length === 0),
  );
  const ids = [...new Set(played.map((s) => s.id))];
  return {
    players: ids.map((id) => voices.get(id)!),
    steps: played.map(({ at, id, green, lines }) => ({ at, who: ids.indexOf(id), green, lines })),
  };
}
