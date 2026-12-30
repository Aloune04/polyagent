import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MCP_TOOL_IDS, SKILL_ID } from './outils.js';
import type {
  AgentRole,
  OpenLegiService,
  RoleInfo,
  RolesResponse,
  TeamInfo,
} from '@multi-ide/shared';

/** Roles and teams shipped with Polyagent. */
const BUILT_IN = fileURLToPath(new URL('../equipes', import.meta.url));
/** Where a project keeps its own roles and teams, which replace Polyagent's of the same id. */
export const PROJECT_DIR = '.polyagent';

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
export const OPENLEGI_SERVICES: OpenLegiService[] = [
  'legifrance',
  'eurlex',
  'rne',
  'bodacc',
  'bofip',
];
/**
 * Claude Code tools a role may use without asking (`autoriser`): reading the web only. A
 * project's own role file cannot give more (no Bash, no edits without the person's eye).
 */
export const ALLOWED_TOOLS = ['WebSearch', 'WebFetch'];

type Tools = NonNullable<RoleInfo['tools']>;
const TOOLS: Tools[] = ['polyagent', 'direction', 'competences', 'couts', 'guide', 'idees'];

/** The roles of the Direction tab, which follow every project: never in a project's tab. */
export function directionRole(role: RoleInfo): boolean {
  return (
    role.tools === 'direction' ||
    role.tools === 'competences' ||
    role.tools === 'couts' ||
    role.tools === 'guide' ||
    role.tools === 'idees'
  );
}

/** A list written `a, b, c` in a role file. */
function list(value: string | undefined): string[] {
  return (value ?? '')
    .split(/[,\s]+/)
    .map((v) => v.trim())
    .filter(Boolean);
}

/**
 * Reads a role file: a few `clé: valeur` lines between `---` (nom, equipe, ia, modele,
 * description, outils, mcp, skills, autoriser, roles-actuels, reveil), then the instructions in Markdown.
 * `mcp` lists OpenLegi services and servers of Polyagent's list (outils.ts); anything else, and
 * tools other than those of ALLOWED_TOOLS, are left out.
 */
export function parseRole(id: string, text: string, source: RoleInfo['source']): RoleInfo {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  const meta: Record<string, string> = {};
  for (const line of (match?.[1] ?? '').split(/\r?\n/)) {
    const field = /^\s*([\w-]+)\s*:\s*(.*?)\s*$/.exec(line);
    if (field) meta[field[1].toLowerCase()] = field[2].replace(/^["']|["']$/g, '');
  }
  const mcp = list(meta.mcp).filter((m): m is OpenLegiService =>
    OPENLEGI_SERVICES.includes(m as OpenLegiService),
  );
  const mcpTools = list(meta.mcp).filter((m) => MCP_TOOL_IDS.includes(m));
  const skills = list(meta.skills).filter((m) => SKILL_ID.test(m));
  const allow = list(meta.autoriser).filter((t) => ALLOWED_TOOLS.includes(t));
  return {
    id,
    name: meta.nom || id,
    team: meta.equipe || undefined,
    ai: meta.ia || undefined,
    model: meta.modele || undefined,
    description: meta.description ?? '',
    instructions: (match ? match[2] : text).trim(),
    tools: TOOLS.includes(meta.outils as Tools) ? (meta.outils as Tools) : undefined,
    mcp: mcp.length > 0 ? mcp : undefined,
    mcpTools: mcpTools.length > 0 ? mcpTools : undefined,
    skills: skills.length > 0 ? skills : undefined,
    allow: allow.length > 0 ? allow : undefined,
    readsRoles: /^(oui|true)$/i.test(meta['roles-actuels'] ?? '') || undefined,
    freshWake: /^neuf$/i.test(meta['reveil'] ?? '') || undefined,
    source,
  };
}

async function readRoles(dir: string, source: RoleInfo['source']): Promise<RoleInfo[]> {
  const files = await fs.readdir(dir).catch(() => [] as string[]);
  const roles: RoleInfo[] = [];
  for (const file of files.sort()) {
    const id = file.replace(/\.md$/, '');
    if (!file.endsWith('.md') || !ID.test(id)) continue;
    roles.push(parseRole(id, await fs.readFile(path.join(dir, file), 'utf8'), source));
  }
  return roles;
}

async function readTeams(dir: string, source: TeamInfo['source']): Promise<TeamInfo[]> {
  const files = await fs.readdir(dir).catch(() => [] as string[]);
  const teams: TeamInfo[] = [];
  for (const file of files.sort()) {
    const id = file.replace(/\.json$/, '');
    if (!file.endsWith('.json') || !ID.test(id)) continue;
    try {
      const data = JSON.parse(await fs.readFile(path.join(dir, file), 'utf8')) as {
        nom?: string;
        description?: string;
        ordre?: number;
        roles?: unknown;
        chef?: unknown;
        apres?: unknown;
        quand?: unknown;
        defaut?: unknown;
        metier?: unknown;
      };
      teams.push({
        id,
        name: data.nom || id,
        description: data.description ?? '',
        order: typeof data.ordre === 'number' ? data.ordre : undefined,
        roles: Array.isArray(data.roles) ? data.roles.filter((r) => typeof r === 'string') : [],
        lead: typeof data.chef === 'string' && data.chef ? data.chef : undefined,
        after: Array.isArray(data.apres)
          ? data.apres.filter((a) => typeof a === 'string')
          : undefined,
        when: typeof data.quand === 'string' && data.quand ? data.quand : undefined,
        optional: data.defaut === false ? true : undefined,
        metier: data.metier === 'ecrit' || data.metier === 'lit' ? data.metier : undefined,
        source,
      });
    } catch (err) {
      console.error(`[roles] équipe illisible : ${file}`, err);
    }
  }
  return teams;
}

/** Merges two lists by id, the second one winning. */
function byId<T extends { id: string }>(base: T[], own: T[]): T[] {
  const all = new Map(base.map((item) => [item.id, item]));
  for (const item of own) all.set(item.id, item);
  return [...all.values()];
}

export type Catalog = Omit<RolesResponse, 'selected'>;

/** The roles shipped with Polyagent, as shipped (never the versions adopted since). */
export function builtInRoles(): Promise<RoleInfo[]> {
  return readRoles(path.join(BUILT_IN, 'roles'), 'polyagent');
}

/** The file of a role shipped with Polyagent. */
export function builtInText(id: string): Promise<string> {
  if (!ID.test(id)) throw new Error(`Rôle invalide : ${id}`);
  return fs.readFile(path.join(BUILT_IN, 'roles', `${id}.md`), 'utf8');
}

/**
 * Copies the role and team files in use (Polyagent's, or the version adopted on the
 * Compétences page from `adopted`, replaced by the project's of the same id) into
 * `dest/roles/` and `dest/equipes/`, for an agent that reviews them.
 */
export async function copyRoleFiles(
  projectPath: string,
  dest: string,
  adopted?: string,
): Promise<void> {
  const own = path.join(projectPath, PROJECT_DIR);
  const sources: [string, string, string][] = [
    [path.join(BUILT_IN, 'roles'), 'roles', '.md'],
    ...(adopted ? [[adopted, 'roles', '.md'] as [string, string, string]] : []),
    [path.join(own, 'roles'), 'roles', '.md'],
    [BUILT_IN, 'equipes', '.json'],
    [path.join(own, 'equipes'), 'equipes', '.json'],
  ];
  await fs.rm(dest, { recursive: true, force: true });
  for (const [dir, to, ext] of sources) {
    const files = await fs.readdir(dir).catch(() => [] as string[]);
    await fs.mkdir(path.join(dest, to), { recursive: true });
    for (const file of files) {
      if (!file.endsWith(ext) || !ID.test(file.slice(0, -ext.length))) continue;
      await fs.copyFile(path.join(dir, file), path.join(dest, to, file));
    }
  }
}

/**
 * Polyagent's roles and teams, with the versions adopted on the Compétences page (`adopted`)
 * over them, and those of the project (`.polyagent/`) on top. The roles of the Direction tab
 * (`outils: direction` or `competences`) only exist there, and only they do.
 */
export async function loadRoles(
  projectPath: string,
  direction = false,
  adopted?: string,
): Promise<Catalog> {
  const own = path.join(projectPath, PROJECT_DIR);
  const shipped = await builtInRoles();
  // An adopted version replaces a shipped role, never adds one.
  const versions = adopted
    ? (await readRoles(adopted, 'polyagent')).filter((r) => {
        const base = shipped.find((s) => s.id === r.id);
        return base && base.tools === r.tools;
      })
    : [];
  const roles = byId(
    byId(shipped, versions),
    direction ? [] : await readRoles(path.join(own, 'roles'), 'projet'),
  ).filter((r) => directionRole(r) === direction);
  if (direction) return { roles, teams: [] };
  // Teams in their `ordre`, then by id.
  const teams = byId(
    await readTeams(BUILT_IN, 'polyagent'),
    await readTeams(path.join(own, 'equipes'), 'projet'),
  ).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.id.localeCompare(b.id));
  // A team's chef is a role with the IDE's tools; without them it could not create agents.
  for (const team of teams) {
    const lead = roles.find((r) => r.id === team.lead);
    if (lead?.tools === 'polyagent') lead.leadOf = team.id;
    else team.lead = undefined;
  }
  return { roles, teams };
}

/**
 * How an agent with this role fits in the teams: its team, and whether it leads that team or
 * the whole project (a role with the IDE's tools that leads no team: the chef de projet).
 */
export function agentRole(role: RoleInfo, catalog: Catalog): AgentRole {
  const teamId = role.leadOf ?? catalog.teams.find((t) => t.roles.includes(role.id))?.id;
  const team = catalog.teams.find((t) => t.id === teamId);
  return {
    id: role.id,
    name: role.name,
    team: team && { id: team.id, name: team.name },
    leads: role.leadOf
      ? 'team'
      : role.tools === 'polyagent'
        ? 'project'
        : role.tools === 'direction'
          ? 'direction'
          : undefined,
  };
}
