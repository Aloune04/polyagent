import fs from 'node:fs/promises';
import path from 'node:path';
import type { AiRestriction } from '@multi-ide/shared';

/**
 * The AIs a project, or a role in it, may use (ADR-0069, step 3): for sensitive data, « this
 * project uses only Claude by a key », « the lawyer uses only the local AI ». Kept in the
 * project's state folder, out of reach of its agents.
 */

const EMPTY: AiRestriction = { projet: [], roles: {} };

/** The ids of « Mes IA » permitted to a role's agents; none when nothing is restricted. */
export function permittedAis(
  restriction: AiRestriction,
  role: string | undefined,
): Set<string> | undefined {
  const project = restriction.projet;
  const own = role ? (restriction.roles[role] ?? []) : [];
  if (project.length === 0 && own.length === 0) return undefined;
  if (project.length === 0) return new Set(own);
  if (own.length === 0) return new Set(project);
  return new Set(own.filter((id) => project.includes(id)));
}

/** A restriction as sent by the page: known ids only, no empty role, no repeat. */
export function cleanRestriction(raw: unknown, known: string[]): AiRestriction {
  const ids = (list: unknown) =>
    Array.isArray(list) ? [...new Set(list.map(String).filter((id) => known.includes(id)))] : [];
  const input = (raw ?? {}) as { projet?: unknown; roles?: unknown };
  const roles: Record<string, string[]> = {};
  if (input.roles && typeof input.roles === 'object') {
    for (const [role, list] of Object.entries(input.roles as Record<string, unknown>)) {
      const kept = ids(list);
      if (/^[a-z0-9-]{1,60}$/.test(role) && kept.length > 0) roles[role] = kept;
    }
  }
  return { projet: ids(input.projet), roles };
}

export class AiRestrictions {
  constructor(private readonly file: string) {}

  static fileIn(stateDir: string): string {
    return path.join(stateDir, 'ia-permises.json');
  }

  async get(): Promise<AiRestriction> {
    try {
      const read = JSON.parse(await fs.readFile(this.file, 'utf8')) as Partial<AiRestriction>;
      return { projet: read.projet ?? [], roles: read.roles ?? {} };
    } catch {
      return { ...EMPTY, roles: {} };
    }
  }

  async set(restriction: AiRestriction): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, `${JSON.stringify(restriction, null, 2)}\n`);
  }
}
