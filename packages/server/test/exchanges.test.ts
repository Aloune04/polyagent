import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { lastExchanges } from '../src/exchanges.js';

let home: string;
const cwd = path.resolve('/projets/direction/agents/directeur');
const homes = () => ({ claude: home, codex: home });

beforeEach(async () => {
  home = await fs.mkdtemp(path.join(os.tmpdir(), 'echanges-'));
});

afterEach(async () => {
  await fs.rm(home, { recursive: true, force: true });
});

const lines = (entries: unknown[]) => entries.map((e) => JSON.stringify(e)).join('\n') + '\n';

async function codexSession(day: string, folder: string, messages: unknown[]): Promise<string> {
  const dir = path.join(home, 'sessions', '2026', '12', day);
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `rollout-2026-12-${day}.jsonl`);
  await fs.writeFile(
    file,
    lines([{ type: 'session_meta', payload: { cwd: folder } }, ...messages]) + '{"coupé',
  );
  return file;
}

const said = (role: string, text: string, more = {}) => ({
  type: 'response_item',
  timestamp: '2026-12-30T01:58:00.000Z',
  payload: { type: 'message', role, content: [{ type: 'input_text', text }], ...more },
});

describe('last messages for the AI that takes over (ADR-0068)', () => {
  it('reads the Codex session written last, only what was said', async () => {
    const resumed = await codexSession('24', cwd, [
      said('developer', 'consignes'),
      said('user', '<environment_context>\n<cwd>x</cwd>'),
      said('user', 'Je veux des services séparés'),
      said('assistant', 'Je regarde', { phase: 'commentary' }),
      { type: 'response_item', payload: { type: 'function_call_output', output: 'secret' } },
      said('assistant', '## Rapport\nD’accord ?', { phase: 'final_answer' }),
    ]);
    const other = await codexSession('29', cwd, [said('user', 'ancienne demande')]);
    await codexSession('30', path.resolve('/ailleurs'), [said('user', 'autre dossier')]);
    await fs.utimes(other, 1000, 1000);
    await fs.utimes(resumed, 2000, 2000);

    expect(await lastExchanges('codex', cwd, homes())).toBe(
      '**Reçu** (2026-12-30 01:58 UTC) :\n> Je veux des services séparés\n\n' +
        '**Réponse de l’IA** (2026-12-30 01:58 UTC) :\n> ## Rapport\n> D’accord ?',
    );
  });

  it('reads the conversation of Claude Code, without tools, sub-agents nor its limit', async () => {
    const dir = path.join(home, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
    await fs.mkdir(dir, { recursive: true });
    const assistant = (text: string, more = {}) => ({
      type: 'assistant',
      message: { content: [{ type: 'text', text }, { type: 'tool_use' }] },
      ...more,
    });
    await fs.writeFile(
      path.join(dir, 'a.jsonl'),
      lines([
        { type: 'user', message: { content: 'Garde le bleu' } },
        { type: 'user', message: { content: [{ type: 'tool_result', content: 'sortie' }] } },
        { type: 'user', isMeta: true, message: { content: 'note' } },
        assistant('sous-agent', { isSidechain: true }),
        assistant('C’est noté'),
        assistant('You’ve hit your limit', { isApiErrorMessage: true }),
      ]),
    );
    expect(await lastExchanges('claude', cwd, homes())).toBe(
      '**Reçu** :\n> Garde le bleu\n\n**Réponse de l’IA** :\n> C’est noté',
    );
  });

  it('keeps the newest within its limit, and the end of a long message', async () => {
    const long = (i: number) => said('user', `début ${i} ${'x'.repeat(2000)} question ${i} ?`);
    await codexSession(
      '30',
      cwd,
      Array.from({ length: 30 }, (_, i) => long(i)),
    );
    const text = await lastExchanges('codex', cwd, homes());
    expect(text.length).toBeLessThanOrEqual(8100);
    expect(text).toContain('début 29');
    expect(text).toMatch(/question 29 \?$/);
    expect(text).not.toContain('début 2 ');
  });

  it('gives nothing without a conversation it can read', async () => {
    for (const engine of ['claude', 'codex', 'opencode', undefined] as const) {
      expect(await lastExchanges(engine, cwd, homes())).toBe('');
    }
  });
});
