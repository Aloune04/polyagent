import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aiEnv, describeAi, usesKey, type AiChecks } from '../src/mes-ia.js';
import { codexProfile } from '../src/moteurs.js';
import { memorySecrets } from '../src/secrets.js';
import { Settings } from '../src/settings.js';

let dir: string;
let file: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-mes-ia-'));
  file = path.join(dir, 'reglages.json');
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

const checks = (over: Partial<AiChecks> = {}): AiChecks => ({
  hasProgram: async () => true,
  codexLogin: async () => 'chatgpt',
  opencodeLogins: async () => [],
  ...over,
});

describe('« Mes IA » (ADR-0069)', () => {
  it('adds AIs one by one, keeps their keys in the keychain only, and orders them', async () => {
    const secrets = memorySecrets();
    const settings = new Settings(file, { secrets });
    await settings.load();
    expect(settings.aisSet).toBe(false);
    await settings.fillAis([]);
    const claude = await settings.addAi({ kind: 'claude', access: 'abonnement' });
    const keyed = await settings.addAi({
      kind: 'claude',
      access: 'cle',
      key: 'sk-ant-cle-12345678',
    });
    const codex = await settings.addAi({ kind: 'codex', access: 'cle', key: 'sk-openai-87654321' });
    expect([claude.id, keyed.id, codex.id]).toEqual(['claude', 'claude-2', 'codex']);

    // Keys: in the keychain, never in the file.
    const onDisk = await fs.readFile(file, 'utf8');
    expect(onDisk).not.toContain('sk-ant-cle-12345678');
    expect(onDisk).not.toContain('sk-openai-87654321');
    expect(secrets.get('ia:claude-2')).toBe('sk-ant-cle-12345678');
    const again = new Settings(file, { secrets });
    await again.load();
    expect(again.ai('codex')?.key).toBe('sk-openai-87654321');

    // Shown without its key, with its last characters.
    const shown = await describeAi(again.ai('claude-2')!, checks());
    expect(shown).toMatchObject({ ready: true, hint: '…5678', key: true });
    expect(JSON.stringify(shown)).not.toContain('sk-ant-cle');

    await again.orderAis(['codex', 'claude', 'claude-2']);
    expect(again.ais.map((a) => a.id)).toEqual(['codex', 'claude', 'claude-2']);
    await expect(again.orderAis(['codex'])).rejects.toThrow('toutes les IA');
    await again.updateAi('codex', { paused: true });
    expect((await describeAi(again.ai('codex')!, checks())).ready).toBe(false);
    await again.removeAi('claude-2');
    expect(secrets.get('ia:claude-2')).toBeUndefined();
    await expect(again.addAi({ kind: 'opencode', access: 'cle' })).rejects.toThrow();
    await expect(again.addAi({ kind: 'claude', access: 'abonnement', key: 'x' })).rejects.toThrow();
  });

  it('says what an AI lacks', async () => {
    const ai = {
      id: 'codex',
      kind: 'codex' as const,
      name: 'Codex',
      access: 'abonnement' as const,
    };
    expect((await describeAi(ai, checks({ codexLogin: async () => undefined }))).state).toContain(
      'codex login',
    );
    expect((await describeAi(ai, checks({ hasProgram: async () => false }))).state).toContain(
      'pas installé',
    );
    expect(await describeAi(ai, checks({ codexLogin: async () => 'apikey' }))).toMatchObject({
      ready: false,
      state: expect.stringContaining('clé API'),
    });
    const ollama = {
      id: 'ollama',
      kind: 'ollama' as const,
      name: 'Ollama',
      access: 'local' as const,
    };
    expect((await describeAi(ollama, checks())).state).toBe('modèle à choisir');
  });

  it('gives each tool its key by the terminal only, never a key of the PC', () => {
    const claudeKey = {
      id: 'c',
      kind: 'claude' as const,
      name: 'C',
      access: 'cle' as const,
      key: 'k1',
    };
    expect(aiEnv(claudeKey)).toEqual({
      POLYAGENT_ANTHROPIC_KEY: 'k1',
      ANTHROPIC_API_KEY: null,
      ANTHROPIC_AUTH_TOKEN: null,
    });
    expect(usesKey(claudeKey)).toBe('claude');
    // A subscription: no stray key of the PC overrides it.
    expect(
      aiEnv({ ...claudeKey, access: 'abonnement', key: undefined }).ANTHROPIC_API_KEY,
    ).toBeNull();
    const deepseek = {
      id: 'd',
      kind: 'deepseek' as const,
      name: 'D',
      access: 'cle' as const,
      key: 'k2',
    };
    expect(aiEnv(deepseek)).toMatchObject({
      ANTHROPIC_AUTH_TOKEN: 'k2',
      ANTHROPIC_BASE_URL: 'https://api.deepseek.com/anthropic',
    });
    expect(usesKey(deepseek)).toBeUndefined();
  });

  it('points Codex to an OpenAI key read from the terminal', () => {
    const profile = codexProfile({
      notify: { node: 'node', script: 'n.mjs', url: 'http://x' },
      worktree: '/w',
      writable: ['/w/.git'],
      keyVariable: 'POLYAGENT_OPENAI_KEY',
    });
    expect(profile.startsWith('model_provider = "polyagent-openai"')).toBe(true);
    expect(profile).toContain('[model_providers.polyagent-openai]');
    expect(profile).toContain('env_key = "POLYAGENT_OPENAI_KEY"');
    expect(profile).not.toContain('sk-');
  });
});
