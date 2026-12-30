import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type { ModelCatalogResponse, ModelChoice } from '@multi-ide/shared';

const execFileAsync = promisify(execFile);

/**
 * The models each AI offers on this computer, read from the AIs themselves so that no screen
 * has model names written in it: Claude Code's aliases (which always follow its latest models),
 * `codex debug models`, `opencode models`, and the models pulled in Ollama. Kept in a file, as
 * `opencode models` takes seconds: read at start and by « Actualiser », never on each dialog.
 */

/** Claude Code's own aliases: each follows the latest model of its family. */
const CLAUDE_ALIASES: readonly ModelChoice[] = [
  { value: 'opus', label: 'opus (le plus capable)', source: 'claude', group: 'Claude Code' },
  { value: 'sonnet', label: 'sonnet (équilibré)', source: 'claude', group: 'Claude Code' },
  { value: 'haiku', label: 'haiku (rapide, économique)', source: 'claude', group: 'Claude Code' },
];

/** Runs a program, its output or nothing (absent, too slow, failing). */
export type ModelRunner = (program: string, args: string[]) => Promise<string | undefined>;

const runProgram: ModelRunner = async (program, args) => {
  try {
    const { stdout } = await execFileAsync(program, args, {
      timeout: 60_000,
      windowsHide: true,
      shell: process.platform === 'win32',
      maxBuffer: 8 * 1024 * 1024,
    });
    return stdout;
  } catch {
    return undefined;
  }
};

/** `codex debug models`: `{ models: [{ slug, display_name, description }] }`. */
export function codexModels(output: string | undefined): ModelChoice[] {
  if (!output) return [];
  try {
    const parsed = JSON.parse(output) as {
      models?: {
        slug?: string;
        display_name?: string;
        description?: string;
        visibility?: string;
      }[];
    };
    return (parsed.models ?? [])
      .filter((m) => m.slug && m.visibility !== 'hide')
      .map((m) => ({
        value: m.slug!,
        label:
          m.display_name && m.display_name !== m.slug ? `${m.display_name} (${m.slug})` : m.slug!,
        source: 'codex' as const,
        group: 'Codex',
      }));
  } catch {
    return [];
  }
}

/** `opencode models`: one `fournisseur/modèle` a line, grouped by provider. */
export function opencodeModels(output: string | undefined): ModelChoice[] {
  if (!output) return [];
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^[\w.-]+\/\S+$/.test(line))
    .map((value) => {
      const provider = value.slice(0, value.indexOf('/'));
      return {
        value,
        label: value.slice(provider.length + 1),
        source: 'opencode' as const,
        group: `OpenCode › ${provider}`,
      };
    });
}

/** `GET /api/tags` of Ollama: the models pulled on this PC. */
export function ollamaModels(body: unknown): ModelChoice[] {
  const models = (body as { models?: { name?: string }[] } | undefined)?.models ?? [];
  return models
    .filter((m) => m.name)
    .map((m) => ({ value: m.name!, label: m.name!, source: 'ollama' as const, group: 'Ollama' }));
}

async function fetchOllama(url: string): Promise<unknown> {
  try {
    const res = await fetch(new URL('/api/tags', url), { signal: AbortSignal.timeout(2000) });
    return res.ok ? await res.json() : undefined;
  } catch {
    return undefined;
  }
}

export interface ModelCatalogOptions {
  /** `modeles.json` in the data folder. */
  file: string;
  /** Whether a program is installed (the engines' own test). */
  hasProgram: (name: string) => Promise<boolean>;
  /** Ollama's address, from Réglages > Fournisseurs. */
  ollamaUrl?: () => string | undefined;
  run?: ModelRunner;
  fetchJson?: (url: string) => Promise<unknown>;
}

export class ModelCatalog {
  private kept?: ModelCatalogResponse;
  private running?: Promise<ModelCatalogResponse>;

  constructor(private readonly options: ModelCatalogOptions) {}

  /** The last list, read from the file once; Claude Code's aliases before any reading. */
  async list(): Promise<ModelCatalogResponse> {
    if (!this.kept) {
      try {
        this.kept = JSON.parse(
          await fs.readFile(this.options.file, 'utf8'),
        ) as ModelCatalogResponse;
      } catch {
        this.kept = { models: [...CLAUDE_ALIASES] };
      }
    }
    return { ...this.kept, refreshing: Boolean(this.running) };
  }

  /** Asks every installed AI its models again (one reading at a time). */
  refresh(): Promise<ModelCatalogResponse> {
    this.running ??= this.read().finally(() => (this.running = undefined));
    return this.running;
  }

  private async read(): Promise<ModelCatalogResponse> {
    const run = this.options.run ?? runProgram;
    const has = this.options.hasProgram;
    const ollamaUrl = this.options.ollamaUrl?.() || 'http://localhost:11434';
    const [codex, opencode, ollama] = await Promise.all([
      (async () =>
        (await has('codex')) ? codexModels(await run('codex', ['debug', 'models'])) : [])(),
      (async () =>
        (await has('opencode')) ? opencodeModels(await run('opencode', ['models'])) : [])(),
      (async () => ollamaModels(await (this.options.fetchJson ?? fetchOllama)(ollamaUrl)))(),
    ]);
    const next: ModelCatalogResponse = {
      models: [...CLAUDE_ALIASES, ...codex, ...opencode, ...ollama],
      at: Date.now(),
    };
    this.kept = next;
    await fs.mkdir(path.dirname(this.options.file), { recursive: true });
    await fs.writeFile(this.options.file, `${JSON.stringify(next, null, 2)}\n`);
    return { ...next, refreshing: false };
  }
}
