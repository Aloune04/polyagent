import fs from 'node:fs/promises';
import path from 'node:path';
import type { ModelPrices, TokenUsage } from '@multi-ide/shared';
import { claudeConversations } from './resume.js';

/** Weight of each kind of token, as billed relative to an input token of the same model. */
const WEIGHTS = { input: 1, cacheWrite: 1.25, cacheRead: 0.1, output: 5 };

/**
 * Dollars per million input tokens until the settings say otherwise. Prices and model names
 * change: they are only a start, edited in Réglages (`PUT /api/settings/tarifs`).
 *
 * Anthropic's prices of November 2026: the bare names are the current models (Haiku 5.5, Sonnet
 * 5.5, Opus 5.5, Fable 5.2), which Claude Code's aliases launch; the `-4` names keep the earlier
 * generation, still served, at its own price (the longest name wins, see `priceOf`).
 */
export const DEFAULT_MODEL_PRICES: ModelPrices = {
  haiku: 0.1,
  sonnet: 2,
  opus: 4,
  fable: 8,
  'haiku-4': 1,
  'sonnet-4': 3,
  'opus-4': 5,
};

/**
 * Price of a model: the entry whose name is part of the model's (`claude-opus-5-5` → `opus`),
 * the longest first. None for an unknown model, or when no model was named.
 */
export function priceOf(model: string | undefined, prices: ModelPrices): number | undefined {
  const name = model?.toLowerCase();
  if (!name) return undefined;
  const key = Object.keys(prices)
    .filter((k) => name.includes(k.toLowerCase()))
    .sort((a, b) => b.length - a.length)[0];
  return key === undefined ? undefined : prices[key];
}

/** Money for weighted tokens, which count as input tokens of the model. */
export function costOf(weighted: number, price: number | undefined): number | undefined {
  return price === undefined ? undefined : (weighted / 1_000_000) * price;
}

export function emptyUsage(): TokenUsage {
  return { input: 0, cacheWrite: 0, cacheRead: 0, output: 0, weighted: 0, turns: 0 };
}

export function addUsage(to: TokenUsage, from: TokenUsage): TokenUsage {
  to.input += from.input;
  to.cacheWrite += from.cacheWrite;
  to.cacheRead += from.cacheRead;
  to.output += from.output;
  to.weighted += from.weighted;
  to.turns += from.turns;
  return to;
}

/** The local day of a moment, `AAAA-MM-JJ`. */
export function dayOf(time: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`;
}

interface FileState {
  /** Bytes read so far: the file only grows, the rest is read on the next look. */
  offset: number;
  /** A line not finished yet at the end of the file. */
  rest: string;
  /** Claude Code logs one line per block of an answer, each with the answer's usage. */
  lastId?: string;
  byDay: Map<string, TokenUsage>;
  /** Tokens read on the last answer: the size of the context. */
  context: number;
  contextAt: number;
}

export interface ConversationUsage {
  today: TokenUsage;
  total: TokenUsage;
  context: number;
  /** Claude Code kept conversations there. */
  found: boolean;
}

interface UsageLine {
  type?: string;
  timestamp?: string;
  message?: {
    id?: string;
    usage?: {
      input_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
      output_tokens?: number;
    };
  };
}

/**
 * The tokens of the AIs of the agents, read from the conversations Claude Code keeps for each
 * worktree (`~/.claude/projects/<dossier>/*.jsonl`). Each file is read once, then only what
 * was added since: the server can look every minute without rereading long conversations.
 */
export class TokenMeter {
  private readonly files = new Map<string, FileState>();

  constructor(private readonly home: string) {}

  async usage(worktreePath: string, now = new Date()): Promise<ConversationUsage> {
    const today = dayOf(now);
    const files = await claudeConversations(worktreePath, this.home);
    const result: ConversationUsage = {
      today: emptyUsage(),
      total: emptyUsage(),
      context: 0,
      found: files.length > 0,
    };
    let contextAt = 0;
    for (const file of files) {
      const state = await this.read(file);
      for (const [day, usage] of state.byDay) {
        addUsage(result.total, usage);
        if (day === today) addUsage(result.today, usage);
      }
      if (state.contextAt >= contextAt) {
        contextAt = state.contextAt;
        result.context = state.context;
      }
    }
    return result;
  }

  private async read(file: string): Promise<FileState> {
    let state = this.files.get(file);
    const size = (await fs.stat(file).catch(() => undefined))?.size ?? 0;
    // A file shorter than what was read was replaced: read it again.
    if (!state || size < state.offset) {
      state = { offset: 0, rest: '', byDay: new Map(), context: 0, contextAt: 0 };
      this.files.set(file, state);
    }
    if (size === state.offset) return state;
    const handle = await fs.open(file, 'r');
    try {
      const buffer = Buffer.alloc(size - state.offset);
      await handle.read(buffer, 0, buffer.length, state.offset);
      state.offset = size;
      const lines = (state.rest + buffer.toString('utf8')).split('\n');
      state.rest = lines.pop() ?? '';
      for (const line of lines) this.count(state, line);
    } finally {
      await handle.close();
    }
    return state;
  }

  private count(state: FileState, line: string): void {
    if (!line.includes('"usage"')) return;
    let data: UsageLine;
    try {
      data = JSON.parse(line) as UsageLine;
    } catch {
      return;
    }
    const usage = data.message?.usage;
    if (data.type !== 'assistant' || !usage) return;
    const id = data.message?.id;
    if (id && id === state.lastId) return;
    state.lastId = id;
    const time = data.timestamp ? new Date(data.timestamp) : new Date();
    const counted: TokenUsage = {
      input: usage.input_tokens ?? 0,
      cacheWrite: usage.cache_creation_input_tokens ?? 0,
      cacheRead: usage.cache_read_input_tokens ?? 0,
      output: usage.output_tokens ?? 0,
      weighted: 0,
      turns: 1,
    };
    counted.weighted =
      counted.input * WEIGHTS.input +
      counted.cacheWrite * WEIGHTS.cacheWrite +
      counted.cacheRead * WEIGHTS.cacheRead +
      counted.output * WEIGHTS.output;
    const day = dayOf(time);
    state.byDay.set(day, addUsage(state.byDay.get(day) ?? emptyUsage(), counted));
    if (time.getTime() >= state.contextAt) {
      state.contextAt = time.getTime();
      state.context = counted.input + counted.cacheWrite + counted.cacheRead;
    }
  }
}

/** The program of an AI command (`claude --model opus` → `claude`). */
export function aiProgram(command: string | undefined): string | undefined {
  const first = command?.trim().split(/\s+/)[0];
  // Windows paths too, whatever the server runs on.
  return first
    ? first
        .split(/[\\/]/)
        .pop()!
        .replace(/\.(exe|cmd)$/i, '')
        .replace(/^["']|["']$/g, '')
    : undefined;
}

/** What empties the context of a running AI: its own command. */
export function clearCommand(command: string | undefined): string {
  const program = aiProgram(command);
  return program === 'codex' || program === 'opencode' ? '/new' : '/clear';
}

/** The start command with another model, for the next start of the AI. */
export function withModel(command: string, model: string): string {
  return /\s--model\s+\S+/.test(command)
    ? command.replace(/(\s--model\s+)\S+/, `$1${model}`)
    : `${command} --model ${model}`;
}

/** Where the daily budget is kept. */
export class Budget {
  constructor(private readonly file: string) {}

  async get(): Promise<number | undefined> {
    try {
      const data = JSON.parse(await fs.readFile(this.file, 'utf8')) as { parJour?: number };
      return typeof data.parJour === 'number' && data.parJour > 0 ? data.parJour : undefined;
    } catch {
      return undefined;
    }
  }

  async set(perDay: unknown): Promise<number | undefined> {
    const value = perDay === null || perDay === '' || perDay === undefined ? 0 : Number(perDay);
    if (!Number.isFinite(value) || value < 0 || value > 100_000) {
      throw new RangeError('Budget en millions de jetons pondérés par jour, de 0 à 100 000');
    }
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify({ parJour: value }));
    return value > 0 ? value : undefined;
  }
}
