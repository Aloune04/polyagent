import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/** Where Claude Code keeps its conversations: CLAUDE_CONFIG_DIR, or ~/.claude. */
export function claudeHome(env: NodeJS.ProcessEnv = process.env): string {
  return env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
}

/**
 * Whether Claude Code kept a conversation started in `cwd`. It files them in
 * `projects/<folder>/`, the folder being the path with every other character than a letter or
 * a digit turned into `-` (`C:\projets\x` → `C--projets-x`). The drive letter's case may differ.
 */
export async function hasClaudeConversation(cwd: string, home: string): Promise<boolean> {
  return (await claudeConversations(cwd, home)).length > 0;
}

/** The files of the conversations Claude Code kept for `cwd` (see hasClaudeConversation). */
export async function claudeConversations(cwd: string, home: string): Promise<string[]> {
  const wanted = path
    .resolve(cwd)
    .replace(/[^a-zA-Z0-9]/g, '-')
    .toLowerCase();
  const projects = path.join(home, 'projects');
  let folders: string[];
  try {
    folders = await fs.readdir(projects);
  } catch {
    return [];
  }
  const files: string[] = [];
  for (const folder of folders.filter((f) => f.toLowerCase() === wanted)) {
    try {
      for (const file of await fs.readdir(path.join(projects, folder))) {
        if (file.endsWith('.jsonl')) files.push(path.join(projects, folder, file));
      }
    } catch {
      // not a folder
    }
  }
  return files;
}

/**
 * Whether Codex kept a session started in `cwd`. It files them in
 * `sessions/<year>/<month>/<day>/rollout-*.jsonl`, the first line holding the session's `cwd`.
 * Without one, `codex resume --last` does not stop: it opens an empty session, and the agent
 * would never be given its role and task again (an agent moved from Claude Code to Codex).
 */
export async function hasCodexSession(cwd: string, home: string): Promise<boolean> {
  return Boolean(await latestCodexSession(cwd, home));
}

/** Direction shares one worktree. Only resume a session created since this project took over. */
export async function canResumeDirectionCodex(
  cwd: string,
  home: string,
  archive: string,
  project: string | undefined,
): Promise<boolean> {
  const file = path.join(archive, 'codex-project.json');
  const latest = await latestCodexSession(cwd, home);
  const previous = await fs
    .readFile(file, 'utf8')
    .then((text) => JSON.parse(text) as { project?: string; before?: string | null })
    .catch(() => undefined);
  if (project && previous?.project === project && previous.before !== undefined) {
    return Boolean(latest && latest !== previous.before);
  }
  // An old session with no known owner, or a startup interrupted before Codex wrote a
  // session, must not become the new project's conversation. Never move Codex's own files.
  await fs.mkdir(archive, { recursive: true });
  await fs.writeFile(file, JSON.stringify({ project, before: latest ?? null }));
  return false;
}

async function latestCodexSession(cwd: string, home: string): Promise<string | undefined> {
  for await (const file of codexFiles(cwd, home)) return path.basename(file);
  return undefined;
}

/** The files of the sessions Codex kept for `cwd`, the one started last first. */
export async function codexSessions(cwd: string, home: string): Promise<string[]> {
  const files: string[] = [];
  for await (const file of codexFiles(cwd, home)) files.push(file);
  return files;
}

async function* codexFiles(cwd: string, home: string): AsyncGenerator<string> {
  const wanted = path.resolve(cwd).toLowerCase();
  const sorted = async (dir: string): Promise<string[]> => {
    try {
      return (await fs.readdir(dir)).sort().reverse();
    } catch {
      return [];
    }
  };
  const root = path.join(home, 'sessions');
  for (const year of await sorted(root)) {
    for (const month of await sorted(path.join(root, year))) {
      for (const day of await sorted(path.join(root, year, month))) {
        const dir = path.join(root, year, month, day);
        for (const file of await sorted(dir)) {
          if (!file.endsWith('.jsonl')) continue;
          const full = path.join(dir, file);
          if ((await sessionCwd(full))?.toLowerCase() === wanted) yield full;
        }
      }
    }
  }
}

/** The `cwd` of a Codex session file, read from its beginning only. */
async function sessionCwd(file: string): Promise<string | undefined> {
  let handle: fs.FileHandle | undefined;
  try {
    handle = await fs.open(file, 'r');
    const buffer = Buffer.alloc(16_384);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const match = buffer.toString('utf8', 0, bytesRead).match(/"cwd":("(?:[^"\\]|\\.)*")/);
    return match ? path.resolve(JSON.parse(match[1]) as string) : undefined;
  } catch {
    return undefined;
  } finally {
    await handle?.close();
  }
}

/**
 * The command that restarts an AI: Claude Code picks up its last conversation in its folder,
 * Codex its last session there (ADR-0068).
 */
export function resumeCommand(command: string, resume: boolean): string {
  if (!resume) return command;
  return command
    .replace(/^claude\b/, 'claude --continue')
    .replace(/^codex\b/, 'codex resume --last')
    .replace(/^opencode\b/, 'opencode --continue');
}

/** The file, in an agent's archive, that names the project of the conversations in place. */
const CURRENT = 'projet-actuel.txt';

/**
 * Puts in place the conversations of `project` for an agent of the Direction tab, which serves
 * every project: Claude Code keeps them by folder, the same for all projects, and `--continue`
 * would else resume the last one, on another project. Those in place go to
 * `<archive>/<their project>/`; those of `project`, if any, come back from
 * `<archive>/<project>/`. Answers whether the agent changed project.
 */
export async function switchConversations(
  cwd: string,
  home: string,
  archive: string,
  project: string,
): Promise<boolean> {
  let current: string | undefined;
  try {
    current = (await fs.readFile(path.join(archive, CURRENT), 'utf8')).trim() || undefined;
  } catch {
    current = undefined;
  }
  if (current === project) return false;
  const wanted = path.resolve(cwd).replace(/[^a-zA-Z0-9]/g, '-');
  const projects = path.join(home, 'projects');
  let folders: string[] = [];
  try {
    folders = (await fs.readdir(projects)).filter((f) => f.toLowerCase() === wanted.toLowerCase());
  } catch {
    folders = [];
  }
  // Conversations from before this archive: of no known project.
  const away = path.join(archive, safeName(current ?? 'sans-projet'));
  for (const folder of folders) await moveEntries(path.join(projects, folder), away);
  await moveEntries(
    path.join(archive, safeName(project)),
    path.join(projects, folders[0] ?? wanted),
  );
  await fs.mkdir(archive, { recursive: true });
  await fs.writeFile(path.join(archive, CURRENT), `${project}\n`);
  return true;
}

function safeName(name: string): string {
  return name.replace(/[^\w.-]+/g, '-') || 'projet';
}

/** Moves every file and folder of `from` into `to`; an entry already in `to` is kept aside. */
async function moveEntries(from: string, to: string): Promise<void> {
  let entries: string[];
  try {
    entries = await fs.readdir(from);
  } catch {
    return;
  }
  if (entries.length === 0) return;
  await fs.mkdir(to, { recursive: true });
  for (const entry of entries) {
    let target = path.join(to, entry);
    try {
      await fs.access(target);
      target = path.join(to, `${Date.now()}-${entry}`);
    } catch {
      // free
    }
    await move(path.join(from, entry), target);
  }
}

/**
 * Renames, or copies then removes when the archive is on another disk than Claude Code's
 * conversations (`D:` and `C:` under Windows: EXDEV).
 */
async function move(from: string, to: string): Promise<void> {
  try {
    await fs.rename(from, to);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EXDEV') throw err;
    await fs.cp(from, to, { recursive: true, preserveTimestamps: true });
    await fs.rm(from, { recursive: true, force: true });
  }
}
