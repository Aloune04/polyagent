import { spawn, execFile, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { gitBashPath } from './terminals.js';

const execFileAsync = promisify(execFile);

/**
 * The scripts of a project that prepare and tidy an agent's worktree (ADR-0049). Kept in the
 * IDE's state folder, never in the repository: an agent able to edit them would have its own
 * commands run for every new agent.
 */
export interface Preparation {
  /** Runs in a new worktree before its AI starts. */
  setup?: string;
  /** Runs in a worktree before it is removed. */
  cleanup?: string;
}

/** Longest output kept from a script: its end, where the error is. */
const OUTPUT_LIMIT = 20_000;
/** A preparation longer than this is stopped (an install that hangs). */
export const SCRIPT_TIMEOUT_MS = 10 * 60_000;
/** Longest script accepted from the settings. */
const SCRIPT_LIMIT = 20_000;

export function preparationFile(statePath: string): string {
  return path.join(statePath, 'preparation.json');
}

export async function readPreparation(statePath: string): Promise<Preparation> {
  try {
    const raw = JSON.parse(await fs.readFile(preparationFile(statePath), 'utf8')) as Preparation;
    return {
      ...(typeof raw.setup === 'string' && raw.setup.trim() ? { setup: raw.setup } : {}),
      ...(typeof raw.cleanup === 'string' && raw.cleanup.trim() ? { cleanup: raw.cleanup } : {}),
    };
  } catch {
    return {};
  }
}

/** Saves the scripts; an empty one is removed. Throws on a script that is not text or too long. */
export async function savePreparation(statePath: string, raw: unknown): Promise<Preparation> {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const result: Preparation = {};
  for (const key of ['setup', 'cleanup'] as const) {
    const value = input[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'string' || value.length > SCRIPT_LIMIT) {
      throw new Error(`Script invalide : du texte, ${SCRIPT_LIMIT} caractères au plus`);
    }
    if (value.trim()) result[key] = value.replace(/\r\n/g, '\n');
  }
  await fs.mkdir(statePath, { recursive: true });
  await fs.writeFile(preparationFile(statePath), JSON.stringify(result, null, 2), { mode: 0o600 });
  return result;
}

/**
 * The shell a script runs with: `sh` (scripts are written for it), Git Bash under Windows, or
 * PowerShell when Git for Windows is missing.
 */
export function scriptShell(
  platform: NodeJS.Platform = process.platform,
  bash: string | null = gitBashPath() ?? null,
): { file: string; args: (script: string) => string[] } {
  if (platform !== 'win32') return { file: 'sh', args: (script) => ['-c', script] };
  if (bash) return { file: bash, args: (script) => ['-c', script] };
  return {
    file: 'powershell.exe',
    args: (script) => ['-NoProfile', '-NonInteractive', '-Command', script],
  };
}

export interface ScriptResult {
  ok: boolean;
  /** The end of what it wrote, standard output and errors together. */
  output: string;
}

/** Runs a script in a folder with the given variables, never longer than `timeoutMs`. */
export function runScript(
  script: string,
  options: { cwd: string; env: Record<string, string>; timeoutMs?: number },
): Promise<ScriptResult> {
  const shell = scriptShell();
  const timeoutMs = options.timeoutMs ?? SCRIPT_TIMEOUT_MS;
  return new Promise((resolve) => {
    let output = '';
    let done = false;
    const finish = (result: ScriptResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(result);
    };
    const keep = (chunk: Buffer) => {
      output = (output + chunk.toString('utf8')).slice(-OUTPUT_LIMIT);
    };
    let child: ChildProcess;
    try {
      child = spawn(shell.file, shell.args(script), {
        cwd: options.cwd,
        env: { ...process.env, ...options.env },
        windowsHide: true,
        // Its own process group, to stop what it started along with it.
        detached: process.platform !== 'win32',
      });
    } catch (err) {
      resolve({ ok: false, output: String(err) });
      return;
    }
    const timer = setTimeout(() => {
      killTree(child);
      const seconds = Math.round(timeoutMs / 1000);
      finish({
        ok: false,
        output: `${output.trim()}\n[Polyagent] Arrêté au bout de ${seconds} s.`,
      });
    }, timeoutMs);
    child.stdout?.on('data', keep);
    child.stderr?.on('data', keep);
    child.on('error', (err) => finish({ ok: false, output: `${output}\n${String(err)}`.trim() }));
    child.on('close', (code) => finish({ ok: code === 0, output: output.trim() }));
  });
}

/** Stops a script and the programs it started. */
function killTree(child: ChildProcess): void {
  if (child.pid === undefined) return;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => {});
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

/**
 * A setup script proposed from what the project holds: its `.env` files that git ignores (a
 * worktree only gets the tracked files), and the Maven dependencies of a `pom.xml`. Empty when
 * nothing calls for one.
 */
export async function proposeSetup(projectPath: string): Promise<string> {
  const lines: string[] = [];
  let names: string[] = [];
  try {
    names = (await fs.readdir(projectPath)).filter((n) => /^\.env(\..+)?$/.test(n));
  } catch {
    // An unreadable folder proposes nothing.
  }
  for (const name of names.sort()) {
    if (await ignoredByGit(projectPath, name)) {
      lines.push(`cp "$POLYAGENT_BASE/${name}" "${name}"`);
    }
  }
  if (existsSync(path.join(projectPath, 'pom.xml'))) {
    lines.push('mvn -B -q dependency:go-offline');
  }
  return lines.join('\n');
}

async function ignoredByGit(cwd: string, file: string): Promise<boolean> {
  try {
    await execFileAsync('git', ['check-ignore', '-q', file], { cwd });
    return true;
  } catch {
    return false;
  }
}
