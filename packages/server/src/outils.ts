import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { McpToolInfo, PluginInfo } from '@multi-ide/shared';

/**
 * MCP servers a role may ask for in its file (`mcp:`), all free (lot 1 chosen on 2026-10-09).
 * Versions are pinned: a server changes only when Polyagent changes it. Local servers run
 * through `npx` (Node) or `uvx` (uv); a missing program leaves the server out, and the agent is
 * told so.
 */
interface ToolDef {
  id: string;
  name: string;
  /** What it gives the agent, for its instructions and the settings. */
  description: string;
  /** How the agent uses it, in a sentence (written in its instructions). */
  usage: string;
  /** Remote server (`http`) or local command (`stdio`). */
  url?: string;
  /** Environment variable holding an optional key, sent as `Authorization: Bearer`. */
  bearerEnv?: string;
  /** Environment variable holding an optional key, added to the url as this parameter. */
  queryEnv?: [env: string, param: string];
  program?: 'npx' | 'uvx';
  args?: string[];
  /** Where the tool comes from, for the settings. */
  source: string;
}

const TOOLS: ToolDef[] = [
  {
    id: 'context7',
    name: 'Context7',
    description: 'Documentation à jour des bibliothèques, à la bonne version.',
    usage:
      'avant d’utiliser une bibliothèque, lis sa documentation à la version du projet (outils `resolve-library-id` puis `query-docs`).',
    url: 'https://mcp.context7.com/mcp',
    bearerEnv: 'CONTEXT7_API_KEY',
    source: 'Upstash, https://github.com/upstash/context7',
  },
  {
    id: 'playwright',
    name: 'Playwright',
    description: 'Un vrai navigateur à piloter : parcours, formulaires, captures.',
    usage:
      'ouvre l’aperçu de ta branche dans le navigateur et parcours-le comme une personne : clics, saisie, captures.',
    program: 'npx',
    args: ['-y', '@playwright/mcp@0.0.83', '--headless', '--isolated'],
    source: 'Microsoft, https://github.com/microsoft/playwright-mcp',
  },
  {
    id: 'chrome-devtools',
    name: 'Chrome DevTools',
    description: 'Audit Lighthouse (accessibilité, SEO, bonnes pratiques), performance, console.',
    usage:
      'lance `lighthouse_audit` sur l’aperçu de ta branche, lis la console et le réseau, mesure la performance.',
    program: 'npx',
    args: [
      '-y',
      'chrome-devtools-mcp@1.10.1',
      '--headless',
      '--isolated',
      '--no-usage-statistics',
      '--no-performance-crux',
    ],
    source: 'Google Chrome, https://github.com/ChromeDevTools/chrome-devtools-mcp',
  },
  {
    id: 'a11y',
    name: 'Accessibilité (axe-core)',
    description: 'Audit WCAG d’une page.',
    usage:
      'lance `audit_webpage` sur l’aperçu de ta branche et corrige ou signale chaque écart WCAG.',
    program: 'npx',
    args: ['-y', 'a11y-mcp@1.1.0'],
    source: 'communauté, https://github.com/priyankark/a11y-mcp',
  },
  {
    id: 'semgrep',
    name: 'Semgrep',
    description: 'Analyse statique de sécurité et recherche de secrets dans le code.',
    usage: 'analyse les fichiers modifiés par la branche avant de rendre ton avis.',
    program: 'uvx',
    args: ['semgrep==1.180.0', 'mcp'],
    source: 'Semgrep, https://github.com/semgrep/semgrep',
  },
  {
    id: 'socket',
    name: 'Socket',
    description: 'Note de sécurité et de licence de chaque dépendance (npm, PyPI, Maven…).',
    usage:
      'vérifie toute dépendance ajoutée ou mise à jour (`depscore`) : sécurité et licence, avant de l’accepter.',
    url: 'https://mcp.socket.dev/',
    source: 'Socket, https://docs.socket.dev/docs/guide-to-socket-mcp',
  },
  {
    id: 'arxiv',
    name: 'arXiv',
    description: 'Recherche et lecture d’articles scientifiques.',
    usage:
      'cherche les articles récents sur ton sujet (`search_papers`), lis les plus utiles et cite-les.',
    program: 'uvx',
    args: ['arxiv-mcp-server==0.8.2'],
    source: 'communauté, https://github.com/blazickjp/arxiv-mcp-server',
  },
  {
    id: 'exa',
    name: 'Exa',
    description: 'Recherche web de qualité, avec le contenu des pages.',
    usage: 'cherche sur le web avec Exa et donne la source de chaque information.',
    url: 'https://mcp.exa.ai/mcp',
    queryEnv: ['EXA_API_KEY', 'exaApiKey'],
    source: 'Exa, https://github.com/exa-labs/exa-mcp-server',
  },
];

export const MCP_TOOL_IDS = TOOLS.map((t) => t.id);

/** How to install the programs the local servers need. */
const PROGRAM_HELP: Record<NonNullable<ToolDef['program']>, string> = {
  npx: 'Node.js (déjà là pour Polyagent)',
  uvx: 'uv : winget install astral-sh.uv (Windows) ou https://docs.astral.sh/uv/',
};

/**
 * Claude Code plugins that go with the tools. Polyagent does not install anything in Claude
 * Code: the person runs these commands once on their PC.
 */
export const PLUGINS: PluginInfo[] = [
  {
    id: 'code-review',
    description: 'Relecture de code outillée (relecteur, chef dev).',
    command: 'claude plugin install code-review@claude-plugins-official',
  },
  {
    id: 'pr-review-toolkit',
    description: 'Agents de relecture spécialisés : tests, erreurs, types (relecteur).',
    command: 'claude plugin install pr-review-toolkit@claude-plugins-official',
  },
  {
    id: 'security-guidance',
    description: 'Rappels de sécurité pendant l’écriture du code (sécurité, développeurs).',
    command: 'claude plugin install security-guidance@claude-plugins-official',
  },
  {
    id: 'frontend-design',
    description: 'Interfaces plus soignées, moins génériques (designer UI, dev front).',
    command: 'claude plugin install frontend-design@claude-plugins-official',
  },
  {
    id: 'typescript-lsp',
    description: 'Erreurs et navigation TypeScript (développeurs, architecte).',
    command: 'claude plugin install typescript-lsp@claude-plugins-official',
  },
  {
    id: 'jdtls-lsp',
    description: 'Erreurs et navigation Java, pour un backend Java (dev back, architecte).',
    command: 'claude plugin install jdtls-lsp@claude-plugins-official',
  },
  {
    id: 'claude-md-management',
    description: 'Garder CLAUDE.md à jour avec ce que les agents apprennent (chef de projet).',
    command: 'claude plugin install claude-md-management@claude-plugins-official',
  },
  {
    id: 'skill-creator',
    description: 'Écrire et tester des skills (coach de compétences).',
    command: 'claude plugin install skill-creator@claude-plugins-official',
  },
  {
    id: 'document-skills',
    description: 'Vrais fichiers Word, PDF, PowerPoint et Excel (juridique, marketing).',
    command:
      'claude plugin marketplace add anthropics/skills && claude plugin install document-skills@anthropic-agent-skills',
  },
  {
    id: 'example-skills',
    description: 'Dont webapp-testing : tester une application web avec Playwright (testeur).',
    command:
      'claude plugin marketplace add anthropics/skills && claude plugin install example-skills@anthropic-agent-skills',
  },
];

/** Skills shipped with Polyagent, copied into the worktree of the roles that ask for them. */
const SKILLS_DIR = fileURLToPath(new URL('../skills', import.meta.url));
export const SKILL_ID = /^[a-z0-9][a-z0-9-]{0,60}$/;

export async function listSkills(): Promise<string[]> {
  const entries = await fs.readdir(SKILLS_DIR, { withFileTypes: true }).catch(() => []);
  return entries.filter((e) => e.isDirectory() && SKILL_ID.test(e.name)).map((e) => e.name);
}

export function skillDir(id: string): string {
  return path.join(SKILLS_DIR, id);
}

export interface ToolConfigs {
  /** `mcpServers` entries for Claude Code, by server name. */
  servers: Record<string, unknown>;
  /** Tools left out because their program is missing on this PC, with how to install it. */
  missing: { tool: ToolDef; install: string }[];
  tools: ToolDef[];
}

/**
 * Claude Code configuration of the tools a role asks for. On Windows, `npx` is a script that
 * Claude Code can only start through `cmd /c`.
 */
export async function toolConfigs(
  ids: string[],
  options: {
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
    hasProgram?: (name: string) => Promise<boolean>;
  } = {},
): Promise<ToolConfigs> {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const hasProgram = options.hasProgram ?? ((name) => findProgram(name, env, platform));
  const result: ToolConfigs = { servers: {}, missing: [], tools: [] };
  for (const id of ids) {
    const tool = TOOLS.find((t) => t.id === id);
    if (!tool) continue;
    if (tool.url) {
      const url = new URL(tool.url);
      const query = tool.queryEnv && env[tool.queryEnv[0]];
      if (query && tool.queryEnv) url.searchParams.set(tool.queryEnv[1], query);
      const bearer = tool.bearerEnv && env[tool.bearerEnv];
      result.servers[id] = {
        type: 'http',
        url: url.toString(),
        ...(bearer ? { headers: { Authorization: `Bearer ${bearer}` } } : {}),
      };
    } else if (tool.program) {
      if (!(await hasProgram(tool.program))) {
        result.missing.push({ tool, install: PROGRAM_HELP[tool.program] });
        continue;
      }
      const args = tool.args ?? [];
      result.servers[id] =
        platform === 'win32' && tool.program === 'npx'
          ? { type: 'stdio', command: 'cmd', args: ['/c', 'npx', ...args] }
          : { type: 'stdio', command: tool.program, args };
    }
    result.tools.push(tool);
  }
  return result;
}

/** The tools for the settings: what each gives, which roles use it, whether it can run here. */
export async function describeTools(
  usedBy: Map<string, string[]>,
  hasProgram: (name: string) => Promise<boolean> = (name) => findProgram(name),
): Promise<McpToolInfo[]> {
  return Promise.all(
    TOOLS.map(async (tool) => ({
      id: tool.id,
      name: tool.name,
      description: tool.description,
      source: tool.source,
      remote: Boolean(tool.url),
      program: tool.program,
      available: tool.program ? await hasProgram(tool.program) : true,
      install: tool.program ? PROGRAM_HELP[tool.program] : undefined,
      key: tool.bearerEnv ?? tool.queryEnv?.[0],
      keySet: Boolean(
        (tool.bearerEnv && process.env[tool.bearerEnv]) ||
        (tool.queryEnv && process.env[tool.queryEnv[0]]),
      ),
      roles: usedBy.get(tool.id) ?? [],
    })),
  );
}

/** Finds a program in the PATH, as the shell of an agent's terminal would. */
export async function findProgram(
  name: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): Promise<boolean> {
  const dirs = (env.PATH ?? env.Path ?? '').split(platform === 'win32' ? ';' : ':');
  const exts = platform === 'win32' ? (env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';') : [''];
  for (const dir of dirs.filter(Boolean)) {
    for (const ext of exts) {
      const stat = await fs.stat(path.join(dir, name + ext)).catch(() => undefined);
      if (stat?.isFile()) return true;
    }
  }
  return false;
}
