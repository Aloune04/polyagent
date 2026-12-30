/**
 * The engines of the agents (ADR-0068): the AI program launched in an agent's terminal. Claude
 * Code is the default; Codex runs on the person's own login (ChatGPT subscription or API key).
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { EngineId, EngineSettings, EngineState } from '@multi-ide/shared';

export const ENGINE_IDS: readonly EngineId[] = ['claude', 'codex', 'opencode'];

interface EngineEntry {
  id: EngineId;
  name: string;
  /** The program typed in the terminal. */
  program: string;
  note: string;
}

export const ENGINES: readonly EngineEntry[] = [
  {
    id: 'claude',
    name: 'Claude Code',
    program: 'claude',
    note: 'Par défaut. Seule IA dont Polyagent compte les jetons ; accepte les fournisseurs ci-dessous.',
  },
  {
    id: 'codex',
    name: 'Codex',
    program: 'codex',
    note: 'Ton abonnement ChatGPT ou ta clé OpenAI, connectés par « codex login » dans un terminal.',
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    program: 'opencode',
    note: 'Libre, presque tous les modèles (OpenAI, Google, Anthropic, Ollama en local) : connectés par « opencode auth login » ; modèle choisi par « --model fournisseur/modèle ».',
  },
];

export function isEngineId(id: unknown): id is EngineId {
  return typeof id === 'string' && (ENGINE_IDS as readonly string[]).includes(id);
}

/** The engine of an AI command: `codex --model x` is Codex. */
export function engineOfCommand(command: string | undefined): EngineId | undefined {
  const program = command?.trim().split(/\s+/)[0]?.toLowerCase();
  return ENGINES.find((e) => e.program === program)?.id;
}

/**
 * How a line is typed into an AI before its Enter. Text arriving at once reads as a paste, and
 * Codex takes an Enter that follows a long one as a new line of it: the line stays in its input
 * box, whatever the wait (a 645-character line after 800 ms, Codex 0.179, 21 Dec 2026). Sent as
 * a bracketed paste (Codex turns that mode on), it ends where the markers say: Enter then sends.
 */
export function typedLine(
  command: string | undefined,
  line: string,
): { text: string; delayMs: number } {
  if (engineOfCommand(command) === 'codex') {
    return { text: `\x1b[200~${line}\x1b[201~`, delayMs: 300 };
  }
  return { text: line, delayMs: 150 };
}

/** Where Codex keeps its login, its settings and its sessions. */
export function codexHome(env: NodeJS.ProcessEnv = process.env): string {
  return env.CODEX_HOME || path.join(os.homedir(), '.codex');
}

/**
 * How Codex is signed in, read from `auth.json` without ever keeping or sending its tokens:
 * `chatgpt` for a subscription, `apikey` for a key, undefined when not signed in.
 */
export async function codexLogin(home: string): Promise<'chatgpt' | 'apikey' | undefined> {
  let raw: string;
  try {
    raw = await fs.readFile(path.join(home, 'auth.json'), 'utf8');
  } catch {
    return undefined;
  }
  try {
    const auth = JSON.parse(raw) as {
      auth_mode?: unknown;
      tokens?: unknown;
      OPENAI_API_KEY?: unknown;
    };
    if (auth.auth_mode === 'chatgpt' || (auth.tokens && !auth.OPENAI_API_KEY)) return 'chatgpt';
    if (auth.OPENAI_API_KEY || auth.auth_mode === 'apikey') return 'apikey';
  } catch {
    // A file being rewritten: read as not signed in until the next look.
  }
  return undefined;
}

/** Where OpenCode keeps its credentials (`auth.json`) and its sessions. */
export function opencodeDataDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'opencode');
}

/** The providers OpenCode is signed in to, read from `auth.json` without their keys. */
export async function opencodeLogins(dataDir: string): Promise<string[]> {
  try {
    const auth = JSON.parse(await fs.readFile(path.join(dataDir, 'auth.json'), 'utf8')) as unknown;
    return auth && typeof auth === 'object' ? Object.keys(auth).sort() : [];
  } catch {
    return [];
  }
}

/**
 * The configuration OpenCode reads for one agent (`OPENCODE_CONFIG`, layered on the person's
 * own): Polyagent's MCP server. Their providers, keys and settings stay theirs.
 */
export function opencodeConfig(polyagent: {
  node: string;
  script: string;
  env: Record<string, string>;
}): string {
  return `${JSON.stringify(
    {
      $schema: 'https://opencode.ai/config.json',
      mcp: {
        polyagent: {
          type: 'local',
          command: [polyagent.node, polyagent.script],
          environment: polyagent.env,
          enabled: true,
        },
      },
    },
    null,
    2,
  )}\n`;
}

/** The state of each engine, as Réglages > IA shows it. */
export async function engineStates(options: {
  hasProgram: (name: string) => Promise<boolean>;
  codexHome?: string;
  opencodeData?: string;
}): Promise<EngineState[]> {
  return Promise.all(
    ENGINES.map(async (e): Promise<EngineState> => {
      const installed = await options.hasProgram(e.program);
      if (e.id === 'claude') {
        return { id: e.id, name: e.name, note: e.note, installed, ready: installed };
      }
      if (e.id === 'opencode') {
        // Ollama or a key in the environment need no sign-in: installed is ready.
        const logins = installed
          ? await opencodeLogins(options.opencodeData ?? opencodeDataDir())
          : [];
        return {
          id: e.id,
          name: e.name,
          note: e.note,
          installed,
          ready: installed,
          login: logins.length > 0 ? `connecté à ${logins.join(', ')}` : undefined,
        };
      }
      const login = installed ? await codexLogin(options.codexHome ?? codexHome()) : undefined;
      return {
        id: e.id,
        name: e.name,
        note: e.note,
        installed,
        ready: installed && Boolean(login),
        login:
          login === 'chatgpt'
            ? 'connecté par ton abonnement ChatGPT'
            : login === 'apikey'
              ? 'connecté par une clé OpenAI'
              : undefined,
      };
    }),
  );
}

/** What Réglages > IA keeps: for each role, its engines in order (preferred first). */
export function engineSettings(
  states: EngineState[],
  roles: Record<string, EngineId[]> | undefined,
): EngineSettings {
  return { engines: states, roles: roles ?? {} };
}

/** A TOML basic string. */
export function tomlString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
}

function tomlArray(values: string[]): string {
  return `[${values.map(tomlString).join(', ')}]`;
}

/** What Polyagent gives one agent's Codex. */
export interface CodexProfileOptions {
  /** Script Codex runs at the end of each turn, with the address it posts to. */
  notify: { node: string; script: string; url: string };
  /** The IDE's MCP server for the chefs, as for Claude Code. */
  polyagent?: { node: string; script: string; env: Record<string, string> };
  /** The worktree, trusted so that Codex never asks. */
  worktree: string;
  /** Folders the agent writes besides its worktree: the repository's `.git`, for its commits. */
  writable: string[]; /** The terminal variable holding an OpenAI key of « Mes IA » (ADR-0069); none: its login. */
  keyVariable?: string;
}

/**
 * The profile layered on the person's own `config.toml` for one agent (`codex --profile`): it
 * never touches their settings, and nothing has to be quoted for the terminal's shell.
 */
export function codexProfile(options: CodexProfileOptions): string {
  const lines = [
    '# Écrit par Polyagent pour un agent (ADR-0068) ; supprimé avec l’agent.',
    `notify = ${tomlArray([options.notify.node, options.notify.script, options.notify.url])}`,
    'sandbox_mode = "workspace-write"',
    '',
    '[sandbox_workspace_write]',
    `writable_roots = ${tomlArray(options.writable)}`,
    '',
    // Its conversation in the terminal's own history, with a scroll bar: on the whole screen,
    // Codex keeps it to itself.
    '[tui]',
    'alternate_screen = "never"',
    '',
    `[projects.${tomlString(options.worktree)}]`,
    'trust_level = "trusted"',
  ];
  // An OpenAI key of « Mes IA » (ADR-0069): Codex reads it from the agent's terminal only.
  if (options.keyVariable) {
    lines.unshift('model_provider = "polyagent-openai"');
    lines.push(
      '',
      '[model_providers.polyagent-openai]',
      'name = "OpenAI (clé de Polyagent)"',
      'base_url = "https://api.openai.com/v1"',
      `env_key = ${tomlString(options.keyVariable)}`,
      'wire_api = "responses"',
    );
  }
  if (options.polyagent) {
    lines.push(
      '',
      '[mcp_servers.polyagent]',
      `command = ${tomlString(options.polyagent.node)}`,
      `args = ${tomlArray([options.polyagent.script])}`,
      // Polyagent's own tools run without asking, as under Claude Code (`--allowedTools
      // mcp__polyagent`): Codex would else stop on each new tool, its « Always allow » lost
      // when this file is written again.
      'default_tools_approval_mode = "approve"',
      '',
      '[mcp_servers.polyagent.env]',
      ...Object.entries(options.polyagent.env).map(([k, v]) => `${k} = ${tomlString(v)}`),
    );
  }
  return `${lines.join('\n')}\n`;
}

/** Name of an agent's profile: one per project folder and agent, never another's. */
export function codexProfileName(statePath: string, slug: string): string {
  const project = createHash('sha1').update(path.resolve(statePath)).digest('hex').slice(0, 8);
  return `polyagent-${project}-${slug}`;
}

/** The file `codex --profile <name>` reads. */
export function codexProfilePath(home: string, name: string): string {
  return path.join(home, `${name}.config.toml`);
}

/** An engine whose limit was reached: when it comes back, as its message said. */
export interface LimitReached {
  engine: EngineId;
  /** When the limit resets (ms); unknown: in an hour, to try again. */
  resetAt: number;
  /** The line that said it, for the timeline. */
  line: string;
}

/**
 * Lines that say an engine reached its usage limit. Claude Code: « Claude usage limit
 * reached », « 5-hour limit reached ∙ resets 3pm », « You've hit your session limit · resets
 * 2:30pm ». Codex: « You've hit your usage limit. … try again in 2 hours 5 minutes ». Never
 * a warning (« approaching »), never an API rate limit (a retry fixes it).
 */
const LIMIT_LINE =
  /(?:usage limit reached|hit your (?:5-hour |usage |session |weekly |opus )?limit\b|(?:5-hour|weekly|session|opus|daily) limit reached|exceeded your current quota|insufficient_quota)[^\n]*/i;

const UNIT_MS: Record<string, number> = {
  second: 1000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * When a limit resets, from its message: « try again in 2 days 3 hours », « resets 3pm »,
 * « reset at 3:30pm », « resets Oct 9, 10am », « try again at 3:05 PM ». A time of day already
 * past is tomorrow. Local time: the person's computer is where both tools show it.
 */
export function limitResetAt(line: string, now = new Date()): number | undefined {
  const within =
    /try again in\s+((?:\d+\s*(?:days?|hours?|minutes?|seconds?)[\s,]*(?:and\s+)?)+)/i.exec(line);
  if (within) {
    let ms = 0;
    for (const [, n, unit] of within[1].matchAll(/(\d+)\s*(day|hour|minute|second)s?/gi)) {
      ms += Number(n) * UNIT_MS[unit.toLowerCase()];
    }
    if (ms > 0) return now.getTime() + ms;
  }
  const at =
    /(?:resets?|reset at|try again at)\s+(?:(?:on\s+)?([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(?:at\s+)?)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(
      line,
    );
  if (!at) return undefined;
  const [, month, day, hourText, minuteText, meridiem] = at;
  let hour = Number(hourText);
  if (meridiem?.toLowerCase() === 'pm' && hour < 12) hour += 12;
  if (meridiem?.toLowerCase() === 'am' && hour === 12) hour = 0;
  if (hour > 23) return undefined;
  const when = new Date(now);
  when.setHours(hour, Number(minuteText ?? 0), 0, 0);
  const monthIndex = month ? MONTHS.indexOf(month.toLowerCase()) : -1;
  if (monthIndex >= 0) {
    when.setMonth(monthIndex, Number(day));
    if (when.getTime() <= now.getTime()) when.setFullYear(when.getFullYear() + 1);
  } else if (when.getTime() <= now.getTime()) {
    when.setDate(when.getDate() + 1);
  }
  return when.getTime();
}

/** The limit an engine's terminal says it reached, if any, in its latest output. */
export function limitReached(
  engine: EngineId,
  text: string,
  now = new Date(),
): LimitReached | undefined {
  const match = LIMIT_LINE.exec(text);
  if (!match) return undefined;
  const line = match[0].trim().slice(0, 200);
  return { engine, line, resetAt: limitResetAt(line, now) ?? now.getTime() + 3_600_000 };
}

/**
 * Engines out of quota for the whole server, whatever the project: one account serves them
 * all. Not kept across a restart: the next limit says it again.
 */
const cooled = new Map<string, number>();

/** Leave room for turns in flight. A warning never makes the only available AI unusable. */
const reserveUntil = new Map<EngineId, number>();

/**
 * The share of a quota, in percent, past which an engine is kept for the turns in flight: new
 * work goes to another AI, and with none the agents pause cleanly (ADR-0073). Réglages > Projet.
 */
export const QUOTA_PAUSE = { min: 50, max: 99, default: 90 } as const;
let quotaThreshold: number = QUOTA_PAUSE.default;

export function setQuotaThreshold(percent: number | undefined): void {
  quotaThreshold =
    typeof percent === 'number' &&
    Number.isInteger(percent) &&
    percent >= QUOTA_PAUSE.min &&
    percent <= QUOTA_PAUSE.max
      ? percent
      : QUOTA_PAUSE.default;
}

export function quotaThresholdPercent(): number {
  return quotaThreshold;
}

export function noteUsage(
  engine: EngineId,
  minutes: unknown,
  used: unknown,
  reset: unknown,
  now = Date.now(),
): boolean {
  const window =
    typeof minutes === 'number' && Number.isInteger(minutes) && minutes > 0 && minutes <= 10080
      ? minutes * 60_000
      : 0;
  if (
    typeof used !== 'number' ||
    !Number.isFinite(used) ||
    used < quotaThreshold ||
    used > 100 ||
    typeof reset !== 'number' ||
    !Number.isSafeInteger(reset) ||
    reset * 1000 <= now ||
    reset * 1000 > now + window
  )
    return false;
  const previous = reserveUntil.get(engine) ?? 0;
  reserveUntil.set(engine, Math.max(previous, reset * 1000));
  if (used === 100) coolEngine(engine, reset * 1000);
  return previous <= now;
}

export function nearLimit(engine: EngineId, now = Date.now()): boolean {
  return (reserveUntil.get(engine) ?? 0) > now;
}

/** Until when an engine is kept for the turns in flight (its quota resets), if it is. */
export function nearLimitUntil(engine: EngineId, now = Date.now()): number | undefined {
  const until = reserveUntil.get(engine) ?? 0;
  return until > now ? until : undefined;
}

export function coolEngine(engine: EngineId | string, until: number): void {
  cooled.set(engine, Math.max(until, cooled.get(engine) ?? 0));
}

/** The person chose this engine again: it is no longer taken for out of quota. */
export function warmEngine(engine: string): void {
  cooled.delete(engine);
  if (isEngineId(engine)) reserveUntil.delete(engine);
}

/** Until when an engine is out of quota, if it still is. */
export function engineCooledUntil(engine: EngineId | string, now = Date.now()): number | undefined {
  const until = cooled.get(engine);
  if (until === undefined || until <= now) {
    cooled.delete(engine);
    return undefined;
  }
  return until;
}

/** Forgets every limit: for the tests. */
export function resetCooledEngines(): void {
  cooled.clear();
  reserveUntil.clear();
  quotaThreshold = QUOTA_PAUSE.default;
}
