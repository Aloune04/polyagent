import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Budget, clearCommand, dayOf, TokenMeter, withModel } from '../src/couts.js';

let tmp: string;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'couts-'));
});

afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

/** A line of a Claude Code conversation: one block of an answer, with the answer's usage. */
export function answerLine(
  id: string,
  time: string,
  usage: { input?: number; write?: number; read?: number; output?: number },
): string {
  return JSON.stringify({
    type: 'assistant',
    timestamp: time,
    message: {
      id,
      usage: {
        input_tokens: usage.input ?? 0,
        cache_creation_input_tokens: usage.write ?? 0,
        cache_read_input_tokens: usage.read ?? 0,
        output_tokens: usage.output ?? 0,
      },
    },
  });
}

/** Where Claude Code files the conversations started in `cwd`. */
export function conversationDir(home: string, cwd: string): string {
  return path.join(home, 'projects', path.resolve(cwd).replace(/[^a-zA-Z0-9]/g, '-'));
}

describe('the token meter', () => {
  it('adds up the answers of every conversation of a worktree, today and in all', async () => {
    const home = path.join(tmp, 'claude');
    const worktree = path.join(tmp, 'wt', 'agent-a');
    const dir = conversationDir(home, worktree);
    await fs.mkdir(dir, { recursive: true });
    const now = new Date(2026, 9, 9, 15, 0);
    const today = new Date(2026, 9, 9, 10, 0).toISOString();
    const yesterday = new Date(2026, 9, 8, 10, 0).toISOString();
    await fs.writeFile(
      path.join(dir, 'a.jsonl'),
      [
        JSON.stringify({ type: 'user', message: { content: 'bonjour' } }),
        answerLine('m1', yesterday, { input: 10, write: 1000, output: 100 }),
        // Two blocks of the same answer: counted once.
        answerLine('m2', today, { input: 5, read: 20_000, output: 50 }),
        answerLine('m2', today, { input: 5, read: 20_000, output: 50 }),
        'pas du json',
        '',
      ].join('\n'),
    );
    const meter = new TokenMeter(home);
    let usage = await meter.usage(worktree, now);
    expect(usage.found).toBe(true);
    expect(usage.today).toEqual({
      input: 5,
      cacheWrite: 0,
      cacheRead: 20_000,
      output: 50,
      weighted: 5 + 2000 + 250,
      turns: 1,
    });
    expect(usage.total.turns).toBe(2);
    expect(usage.total.weighted).toBe(10 + 1250 + 500 + 2255);
    expect(usage.context).toBe(20_005);

    // A second conversation (after /clear), and the first one going on: only what was added.
    const later = new Date(2026, 9, 9, 11, 0).toISOString();
    await fs.appendFile(
      path.join(dir, 'a.jsonl'),
      answerLine('m3', later, { input: 1, read: 30_000, output: 10 }),
    );
    usage = await meter.usage(worktree, now);
    // The line has no end yet: it is read once finished.
    expect(usage.today.turns).toBe(1);
    await fs.appendFile(path.join(dir, 'a.jsonl'), '\n');
    const latest = new Date(2026, 9, 9, 12, 0).toISOString();
    await fs.writeFile(
      path.join(dir, 'b.jsonl'),
      `${answerLine('n1', latest, { input: 3, write: 4000 })}\n`,
    );
    usage = await meter.usage(worktree, now);
    expect(usage.today.turns).toBe(3);
    expect(usage.context).toBe(4003);

    expect((await meter.usage(path.join(tmp, 'wt', 'autre'), now)).found).toBe(false);
  });

  it('dates in the local day', () => {
    expect(dayOf(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('models and contexts of the AIs', () => {
  it('changes the model in the start command', () => {
    expect(withModel('claude --model opus --verbose', 'sonnet')).toBe(
      'claude --model sonnet --verbose',
    );
    expect(withModel('claude', 'sonnet')).toBe('claude --model sonnet');
  });

  it('empties the context with the AI’s own command', () => {
    expect(clearCommand('claude --model opus')).toBe('/clear');
    expect(clearCommand('C:\\outils\\codex.exe')).toBe('/new');
    expect(clearCommand('gemini')).toBe('/clear');
  });
});

describe('the daily budget', () => {
  it('keeps a positive budget in millions of weighted tokens; 0 removes it', async () => {
    const budget = new Budget(path.join(tmp, 'couts.json'));
    expect(await budget.get()).toBeUndefined();
    expect(await budget.set(50)).toBe(50);
    expect(await budget.get()).toBe(50);
    await expect(budget.set(-1)).rejects.toThrow('Budget');
    await expect(budget.set('beaucoup')).rejects.toThrow('Budget');
    expect(await budget.set(0)).toBeUndefined();
    expect(await budget.get()).toBeUndefined();
  });
});
