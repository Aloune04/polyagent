import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Verification } from '@multi-ide/shared';

/** Most checks a project may declare. */
const LIMIT = 20;
/** Bounds of a check's duration, in seconds. */
export const TIMEOUT_SEC = { min: 10, max: 2 * 60 * 60, default: 10 * 60 };
/**
 * A program name or an argument: printable, no shell character (nothing runs through a shell;
 * under Windows a `.cmd` such as `mvn` needs cmd.exe, hence `%` and `^` refused too).
 */
const WORD = /^[^\s|&;<>`$(){}\\"'*?![\]%^]{1,200}$/;
/** A file pattern: a relative path with `*` and `**`, no way out of the project. */
const PATTERN = /^[\w.@/*-]{1,200}$/;

export function verificationsFile(statePath: string): string {
  return path.join(statePath, 'verifications.json');
}

/** The checks of a project; an unreadable file reads as none. */
export async function readVerifications(statePath: string): Promise<Verification[]> {
  try {
    const raw = JSON.parse(await fs.readFile(verificationsFile(statePath), 'utf8')) as unknown;
    return Array.isArray(raw) ? raw.map((v) => checkVerification(v)) : [];
  } catch {
    return [];
  }
}

/** Saves the checks, after checking each one; throws with a message the person can act on. */
export async function saveVerifications(statePath: string, raw: unknown): Promise<Verification[]> {
  if (!Array.isArray(raw)) throw new Error('Liste de vérifications attendue');
  if (raw.length > LIMIT) throw new Error(`${LIMIT} vérifications au plus`);
  const list = raw.map((v) => checkVerification(v));
  const ids = new Set<string>();
  for (const v of list) {
    if (ids.has(v.id)) throw new Error(`Deux vérifications portent le nom « ${v.name} »`);
    ids.add(v.id);
  }
  await fs.mkdir(statePath, { recursive: true });
  await fs.writeFile(verificationsFile(statePath), JSON.stringify(list, null, 2), { mode: 0o600 });
  return list;
}

/** One check, cleaned; throws on what could run something else than declared. */
export function checkVerification(raw: unknown): Verification {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = String(v.name ?? '').trim();
  if (!name || name.length > 60) throw new Error('Chaque vérification a un nom (60 caractères)');
  const command = Array.isArray(v.command)
    ? v.command.map((w) => String(w))
    : String(v.command ?? '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
  if (command.length === 0) throw new Error(`« ${name} » : la commande est vide`);
  for (const word of command) {
    if (!WORD.test(word)) {
      throw new Error(
        `« ${name} » : « ${word} » n'est pas accepté (pas de guillemet ni de caractère du shell : la commande ne passe pas par un shell)`,
      );
    }
  }
  const folder = cleanRelative(String(v.folder ?? '.').trim() || '.', name);
  const files = String(v.files ?? '').trim() || (folder === '.' ? '**' : `${folder}/**`);
  if (!PATTERN.test(files) || files.split('/').includes('..') || files.startsWith('/')) {
    throw new Error(`« ${name} » : motif de fichiers invalide (${files})`);
  }
  const timeout = Number(v.timeoutSec ?? TIMEOUT_SEC.default);
  if (!Number.isInteger(timeout) || timeout < TIMEOUT_SEC.min || timeout > TIMEOUT_SEC.max) {
    throw new Error(
      `« ${name} » : durée entre ${TIMEOUT_SEC.min} secondes et ${TIMEOUT_SEC.max / 3600} heures`,
    );
  }
  return {
    id: slug(name),
    name,
    folder,
    command,
    timeoutSec: timeout,
    files,
    weight: v.weight === 'lourde' ? 'lourde' : 'legere',
  };
}

/**
 * Whether a file (relative to the project, `/` separated) matches a check's pattern: `*` stands
 * for any name part, `**` for any number of folders.
 */
export function matchesFiles(pattern: string, file: string): boolean {
  const source = pattern
    .split(/(\*\*\/|\*\*|\*)/)
    .map((part) =>
      part === '**/'
        ? '(?:.*/)?'
        : part === '**'
          ? '.*'
          : part === '*'
            ? '[^/]*'
            : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('');
  return new RegExp(`^${source}$`).test(file);
}

function cleanRelative(value: string, name: string): string {
  const clean = value.replace(/\\/g, '/').replace(/\/+$/, '') || '.';
  if (
    path.isAbsolute(clean) ||
    /^[a-z]:/i.test(clean) ||
    clean.split('/').includes('..') ||
    !/^[\w.@/-]{1,200}$/.test(clean)
  ) {
    throw new Error(`« ${name} » : dossier invalide (${value}), relatif au projet`);
  }
  return clean;
}

function slug(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'verification'
  );
}

/**
 * Checks proposed from what the project holds, at its root and one folder down: `mvn -B test`
 * for a `pom.xml`, `./gradlew test` for Gradle, the `typecheck`, `lint` and `test` scripts of a
 * `package.json`. The person confirms before any of them runs.
 */
export async function proposeVerifications(projectPath: string): Promise<Verification[]> {
  const folders = ['.'];
  try {
    for (const entry of await fs.readdir(projectPath, { withFileTypes: true })) {
      if (entry.isDirectory() && !/^(\.|node_modules$|target$|dist$|build$)/.test(entry.name)) {
        folders.push(entry.name);
      }
    }
  } catch {
    return [];
  }
  const runner = existsSync(path.join(projectPath, 'pnpm-lock.yaml'))
    ? 'pnpm'
    : existsSync(path.join(projectPath, 'yarn.lock'))
      ? 'yarn'
      : 'npm';
  const run = (script: string) => (runner === 'npm' ? ['npm', 'run', script] : [runner, script]);
  const proposed: Verification[] = [];
  const add = (name: string, folder: string, command: string[], timeoutSec: number) => {
    proposed.push(
      checkVerification({
        name: folder === '.' ? name : `${name} (${folder})`,
        folder,
        command,
        timeoutSec,
      }),
    );
  };
  for (const folder of folders) {
    const dir = path.join(projectPath, folder);
    if (existsSync(path.join(dir, 'pom.xml'))) {
      add('Tests Java', folder, ['mvn', '-B', 'test'], 1200);
    } else if (existsSync(path.join(dir, 'gradlew'))) {
      add('Tests Java', folder, ['./gradlew', 'test'], 1200);
    }
    let scripts: Record<string, unknown> = {};
    try {
      const pkg = JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf8')) as {
        scripts?: Record<string, unknown>;
      };
      scripts = pkg.scripts ?? {};
    } catch {
      continue;
    }
    if (typeof scripts.typecheck === 'string') add('Types', folder, run('typecheck'), 300);
    if (typeof scripts.lint === 'string') add('Lint', folder, run('lint'), 300);
    if (typeof scripts.test === 'string') add('Tests', folder, run('test'), 600);
  }
  return proposed.slice(0, LIMIT);
}
