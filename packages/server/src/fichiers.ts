/**
 * The file explorer (ADR-0047): the tree of the whole repository, a file's content and a search,
 * read straight from git, without an agent. What is looked at is the base branch (read from its
 * commit, never from a folder) or an agent's worktree. Never listed nor served: `.git`,
 * `node_modules`, files ignored by git, files that hold secrets (the list of the auto mode,
 * ADR-0038), symbolic links, and any path leaving the repository.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  ExplorerEntry,
  ExplorerFile,
  ExplorerHit,
  ExplorerSearch,
  ExplorerTree,
} from '@multi-ide/shared';
import { SECRET_PATH } from './auto-validation.js';

/** A file over this size is not opened: its name and size are enough. */
export const MAX_FILE_BYTES = 1_000_000;
/** Hits returned by a search. */
export const MAX_HITS = 100;

/** The base branch (read from its commit) or an agent's worktree (read from its folder). */
export type ExplorerSource =
  | { kind: 'base'; repo: string; ref: string }
  | { kind: 'agent'; agent: string; folder: string; changed: string[] };

export class ExplorerError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Whether a path of the repository is shown: not in `.git` nor `node_modules`, not a secret. */
export function visible(file: string): boolean {
  const parts = file.split('/');
  return !parts.includes('.git') && !parts.includes('node_modules') && !SECRET_PATH.test(file);
}

/**
 * A path asked by the client, checked and made relative to the repository's root (with `/`):
 * no absolute path, no `..`, nothing hidden. `''` is the root.
 */
export function cleanPath(asked: string): string {
  const slashed = asked.replace(/\\/g, '/');
  if (slashed.startsWith('/') || /^[A-Za-z]:/.test(slashed) || slashed.includes('\0')) {
    throw new ExplorerError(400, 'Chemin refusé');
  }
  const parts = slashed.split('/').filter((p) => p !== '' && p !== '.');
  if (parts.includes('..')) throw new ExplorerError(400, 'Chemin refusé');
  const rel = parts.join('/');
  if (rel && !visible(rel)) throw new ExplorerError(404, 'Fichier introuvable');
  return rel;
}

function git(cwd: string, args: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      ['--no-optional-locks', '--literal-pathspecs', '-c', 'core.quotepath=false', ...args],
      { cwd, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, windowsHide: true },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
  });
}

function fields(out: Buffer): string[] {
  return out.toString('utf8').split('\0').filter(Boolean);
}

interface Listed {
  path: string;
  size?: number;
}

/** Every visible file of the source under `dir` (all of them for `''`), symbolic links aside. */
async function listFiles(source: ExplorerSource, dir: string): Promise<Listed[]> {
  const spec = dir ? ['--', `${dir}/`] : [];
  if (source.kind === 'base') {
    // « <mode> <type> <object> <size>\t<path> »; 120000 is a link, 160000 a submodule.
    const out = await git(source.repo, ['ls-tree', '-r', '-l', '-z', source.ref, ...spec]);
    const files: Listed[] = [];
    for (const line of fields(out)) {
      const tab = line.indexOf('\t');
      const [mode, type, , size] = line.slice(0, tab).split(/\s+/);
      const file = line.slice(tab + 1);
      const plain = (mode === '100644' || mode === '100755') && type === 'blob';
      if (plain && visible(file)) files.push({ path: file, size: Number(size) });
    }
    return files;
  }
  const out = await git(source.folder, [
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    ...spec,
  ]);
  return [...new Set(fields(out))].filter(visible).map((file) => ({ path: file }));
}

/** The folders and files directly in `dir`, folders first. */
export async function tree(source: ExplorerSource, asked: string): Promise<ExplorerTree> {
  const dir = cleanPath(asked);
  const files = await listFiles(source, dir);
  const changed = source.kind === 'agent' ? source.changed : [];
  const prefix = dir ? `${dir}/` : '';
  const entries = new Map<string, ExplorerEntry>();
  for (const file of files) {
    const rest = file.path.slice(prefix.length);
    const slash = rest.indexOf('/');
    const name = slash === -1 ? rest : rest.slice(0, slash);
    const full = prefix + name;
    if (slash !== -1) {
      if (!entries.has(name)) {
        entries.set(name, {
          name,
          path: full,
          kind: 'dossier',
          ...(changed.some((c) => c.startsWith(`${full}/`)) ? { changed: true } : {}),
        });
      }
      continue;
    }
    let size = file.size;
    if (source.kind === 'agent') {
      // Listed by git but deleted, or a link: not shown.
      const stat = await fs.lstat(path.join(source.folder, full)).catch(() => undefined);
      if (!stat?.isFile()) continue;
      size = stat.size;
    }
    entries.set(name, {
      name,
      path: full,
      kind: 'fichier',
      size,
      ...(changed.includes(full) ? { changed: true } : {}),
    });
  }
  if (dir && entries.size === 0) throw new ExplorerError(404, 'Dossier introuvable');
  const sorted = [...entries.values()].sort((a, b) =>
    a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dossier' ? -1 : 1,
  );
  return { ...(source.kind === 'agent' ? { agent: source.agent } : {}), dir, entries: sorted };
}

/** Whether these bytes are text: no NUL byte at the start, as git decides it. */
function isBinary(bytes: Buffer): boolean {
  return bytes.subarray(0, 8000).includes(0);
}

/** A file's content, or only its size when it is binary or too big. */
export async function readExplorerFile(
  source: ExplorerSource,
  asked: string,
): Promise<ExplorerFile> {
  const file = cleanPath(asked);
  if (!file) throw new ExplorerError(400, 'Chemin manquant');
  // Listed means tracked or not ignored, visible, and not a link (in the commit).
  const listed = (await listFiles(source, path.posix.dirname(file).replace(/^\.$/, ''))).find(
    (f) => f.path === file,
  );
  if (!listed) throw new ExplorerError(404, 'Fichier introuvable');
  const changed = source.kind === 'agent' && source.changed.includes(file);
  const readOnly = source.kind === 'base';
  let size: number;
  let read: () => Promise<Buffer>;
  if (source.kind === 'base') {
    size = listed.size ?? 0;
    read = () => git(source.repo, ['cat-file', 'blob', `${source.ref}:${file}`]);
  } else {
    const full = path.join(source.folder, file);
    // A link, even a folder above the file, could lead out of the worktree.
    const [real, root] = await Promise.all([
      fs.realpath(full).catch(() => undefined),
      fs.realpath(source.folder),
    ]);
    const rel = real && path.relative(root, real);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new ExplorerError(404, 'Fichier introuvable');
    }
    const stat = await fs.lstat(full);
    if (!stat.isFile()) throw new ExplorerError(404, 'Fichier introuvable');
    size = stat.size;
    read = () => fs.readFile(full);
  }
  if (size > MAX_FILE_BYTES) return { path: file, size, tooBig: true, readOnly, changed };
  const bytes = await read();
  if (isBinary(bytes)) return { path: file, size, binary: true, readOnly, changed };
  return { path: file, size, content: bytes.toString('utf8'), readOnly, changed };
}

/**
 * Rank of a path for a name search, lower first, or undefined when it does not match: the file's
 * name starting with the words, then containing them, then the path containing them, then their
 * letters in order (as Ctrl+P in VS Code).
 */
export function nameRank(file: string, query: string): number | undefined {
  const q = query.toLowerCase().replace(/\s+/g, '');
  if (!q) return undefined;
  const lower = file.toLowerCase();
  const name = lower.slice(lower.lastIndexOf('/') + 1);
  if (name.startsWith(q)) return 0;
  if (name.includes(q)) return 1;
  if (lower.includes(q)) return 2;
  let at = 0;
  for (const ch of lower) if (ch === q[at]) at++;
  return at === q.length ? 3 : undefined;
}

/** Files whose name matches the query, best first. */
export async function searchNames(source: ExplorerSource, query: string): Promise<ExplorerSearch> {
  const ranked = (await listFiles(source, ''))
    .map((f) => ({ path: f.path, rank: nameRank(f.path, query) }))
    .filter((f): f is { path: string; rank: number } => f.rank !== undefined)
    .sort(
      (a, b) => a.rank - b.rank || a.path.length - b.path.length || a.path.localeCompare(b.path),
    );
  return {
    hits: ranked.slice(0, MAX_HITS).map((f) => ({ path: f.path })),
    truncated: ranked.length > MAX_HITS,
  };
}

/** Lines holding the text (case aside), with `git grep`: files known to git only. */
export async function searchContent(
  source: ExplorerSource,
  query: string,
): Promise<ExplorerSearch> {
  if (!query.trim()) return { hits: [], truncated: false };
  const args = ['grep', '-z', '-n', '-I', '-i', '-F', '--no-color', '-e', query];
  const cwd = source.kind === 'base' ? source.repo : source.folder;
  if (source.kind === 'base') args.push(source.ref);
  else args.push('--untracked');
  let out: Buffer;
  try {
    out = await git(cwd, args);
  } catch (err) {
    // `git grep` ends with 1 when nothing matches.
    if ((err as { code?: number }).code === 1) return { hits: [], truncated: false };
    throw err;
  }
  const refPrefix = source.kind === 'base' ? `${source.ref}:` : '';
  const hits: ExplorerHit[] = [];
  let truncated = false;
  // « path\0line\0text\n » for each hit.
  for (const record of out.toString('utf8').split('\n')) {
    const [rawPath, line, ...text] = record.split('\0');
    if (!line) continue;
    const file = rawPath.startsWith(refPrefix) ? rawPath.slice(refPrefix.length) : rawPath;
    if (!visible(file)) continue;
    if (hits.length === MAX_HITS) {
      truncated = true;
      break;
    }
    hits.push({ path: file, line: Number(line), text: text.join('\0').trim().slice(0, 300) });
  }
  return { hits, truncated };
}

/**
 * Saves a file edited in the explorer into an agent's worktree. Only a file the explorer serves
 * (listed, not a link, inside the worktree, text): no creation, no secret, never the base branch.
 */
export async function writeExplorerFile(
  source: ExplorerSource,
  asked: string,
  content: string,
): Promise<ExplorerFile> {
  if (source.kind === 'base') {
    throw new ExplorerError(403, 'La branche de base est en lecture seule');
  }
  if (typeof content !== 'string') throw new ExplorerError(400, 'Contenu manquant');
  const before = await readExplorerFile(source, asked);
  if (before.content === undefined) throw new ExplorerError(400, 'Fichier non modifiable ici');
  await fs.writeFile(path.join(source.folder, before.path), content);
  return readExplorerFile(source, before.path);
}
