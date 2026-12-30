import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { costOf, DEFAULT_MODEL_PRICES, priceOf } from '../src/couts.js';
import { Settings } from '../src/settings.js';

let tmp: string;
let settings: Settings;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'fournisseurs-'));
  settings = new Settings(path.join(tmp, 'reglages.json'));
  await settings.load();
});

afterEach(() => fs.rm(tmp, { recursive: true, force: true }));

const find = (id: string) => settings.providers().find((p) => p.id === id)!;

describe('models by task difficulty', () => {
  it('starts from the defaults, keeps the changes and goes back on an empty name', async () => {
    expect(settings.difficultyModels).toEqual({ 1: 'haiku', 2: 'sonnet', 3: 'sonnet', 4: 'opus' });
    await settings.setDifficultyModels({ 4: 'sonnet' });
    expect(settings.difficultyModels[4]).toBe('sonnet');
    const again = new Settings(settings.file);
    await again.load();
    expect(again.difficultyModels[4]).toBe('sonnet');
    await settings.setDifficultyModels({ 4: '' });
    expect(settings.difficultyModels[4]).toBe('opus');
    await expect(settings.setDifficultyModels({ 5: 'opus' })).rejects.toThrow('inconnu');
    await expect(settings.setDifficultyModels({ 1: 'a b; rm' })).rejects.toThrow('invalide');
  });
});

describe('providers of Claude Code (ADR-0036)', () => {
  it('keeps the key on the PC, never sends it back, and serves the roles given', async () => {
    expect(find('deepseek')).toMatchObject({ ready: false, key: false, needsKey: true });
    await settings.setProvider('deepseek', { key: 'sk-cle-deepseek-1234', roles: ['testeur'] });
    expect(find('deepseek')).toMatchObject({ ready: true, key: true, hint: '…1234' });
    expect(JSON.stringify(settings.providers())).not.toContain('sk-cle');
    expect(settings.providerForRole('testeur')?.id).toBe('deepseek');
    expect(settings.providerForRole('relecteur')).toBeUndefined();

    // Kept for the next start, readable by its owner only.
    const again = new Settings(settings.file);
    await again.load();
    expect(again.providerEnv('deepseek')).toEqual({
      ANTHROPIC_BASE_URL: 'https://api.deepseek.com/anthropic',
      ANTHROPIC_AUTH_TOKEN: 'sk-cle-deepseek-1234',
      ANTHROPIC_API_KEY: null,
    });
    if (process.platform !== 'win32') {
      expect((await fs.stat(settings.file)).mode & 0o077).toBe(0);
    }

    // Without its key, it serves nobody.
    await settings.setProvider('deepseek', { key: '' });
    expect(settings.providerForRole('testeur')).toBeUndefined();
    expect(settings.providerEnv('deepseek')).toBeUndefined();
  });

  it('gives a role to one provider at a time', async () => {
    await settings.setProvider('deepseek', { key: 'sk-cle-deepseek-1234', roles: ['testeur'] });
    await settings.setProvider('kimi', { key: 'sk-cle-kimi-5678', roles: ['testeur', 'veilleur'] });
    expect(find('deepseek').roles).toEqual([]);
    expect(settings.providerForRole('testeur')?.id).toBe('kimi');
  });

  it('gives Ollama its model for every name, and lets its address change', async () => {
    expect(find('ollama')).toMatchObject({ needsKey: false, needsModel: true, ready: false });
    await settings.setProvider('ollama', {
      model: 'qwen3-coder:30b',
      url: 'http://host.docker.internal:11434/',
    });
    expect(settings.providerEnv('ollama')).toMatchObject({
      ANTHROPIC_BASE_URL: 'http://host.docker.internal:11434',
      ANTHROPIC_AUTH_TOKEN: 'ollama',
      ANTHROPIC_DEFAULT_OPUS_MODEL: 'qwen3-coder:30b',
      ANTHROPIC_DEFAULT_HAIKU_MODEL: 'qwen3-coder:30b',
      CLAUDE_CODE_SUBAGENT_MODEL: 'qwen3-coder:30b',
    });
  });

  it('refuses what could not be a key, a model, an address or a role', async () => {
    await expect(settings.setProvider('inconnu', {})).rejects.toThrow(/Fournisseur inconnu/);
    await expect(settings.setProvider('deepseek', { key: 'a b' })).rejects.toThrow(/Clé invalide/);
    await expect(settings.setProvider('kimi', { model: 'kimi; rm -rf ~' })).rejects.toThrow(
      /Nom de modèle invalide/,
    );
    await expect(
      settings.setProvider('deepseek', { url: 'https://ailleurs.test' }),
    ).rejects.toThrow(/adresse de DeepSeek est fixe/);
    await expect(settings.setProvider('ollama', { url: 'file:///etc/passwd' })).rejects.toThrow(
      /Adresse invalide/,
    );
    await expect(settings.setProvider('deepseek', { roles: ['../x'] })).rejects.toThrow(
      /Rôles invalides/,
    );
    // The model of Kimi's documentation, brackets included.
    await settings.setProvider('kimi', { model: 'kimi-k3[1m]' });
    expect(find('kimi').model).toBe('kimi-k3[1m]');
  });
});

describe('prices of the models', () => {
  it('matches a model by part of its name, longest first, and keeps the changes', async () => {
    const prices = settings.modelPrices;
    expect(priceOf('opus', prices)).toBe(4);
    expect(priceOf('claude-sonnet-5-5', prices)).toBe(2);
    expect(priceOf('claude-fable-5-2', prices)).toBe(8);
    expect(priceOf('claude-haiku-5-5', prices)).toBe(0.1);
    expect(priceOf('claude-opus-4-8', prices)).toBe(5);
    expect(priceOf('claude-sonnet-4-6', prices)).toBe(3);
    expect(priceOf('kimi-k3[1m]', prices)).toBeUndefined();
    expect(priceOf(undefined, prices)).toBeUndefined();
    expect(priceOf('claude-opus-fast', { opus: 5, 'opus-fast': 30 })).toBe(30);
    expect(costOf(2_000_000, 3)).toBe(6);
    expect(costOf(2_000_000, undefined)).toBeUndefined();

    await settings.setModelPrices({ opus: 7.5, 'kimi-k3': 0.6 });
    const again = new Settings(settings.file);
    await again.load();
    expect(again.modelPrices).toMatchObject({ haiku: 0.1, opus: 7.5, 'kimi-k3': 0.6 });
    await settings.setModelPrices({ opus: '', 'kimi-k3': null });
    expect(settings.modelPrices).toEqual(DEFAULT_MODEL_PRICES);
    await expect(settings.setModelPrices({ opus: -1 })).rejects.toThrow('Tarif invalide');
    await expect(settings.setModelPrices({ 'a b': 1 })).rejects.toThrow('invalide');
  });
});

describe('access to Jira (ADR-0051)', () => {
  it('keeps the site, the user and the token, never shows the token, and removes it all', async () => {
    expect(settings.jira()).toEqual({ token: false });
    await expect(
      settings.setJira({ site: 'pas une adresse', token: 'jeton-1234' }),
    ).rejects.toThrow('invalide');
    await expect(settings.setJira({ site: 'https://acme.atlassian.net' })).rejects.toThrow(
      'Il faut le jeton',
    );
    const saved = await settings.setJira({
      site: 'https://acme.atlassian.net/',
      user: 'a@b.fr',
      token: 'jeton-secret-1234',
    });
    expect(saved).toEqual({
      site: 'https://acme.atlassian.net',
      user: 'a@b.fr',
      token: true,
      hint: '…1234',
    });
    expect(JSON.stringify(saved)).not.toContain('secret');
    // The token kept when only the site changes.
    await settings.setJira({ site: 'https://autre.atlassian.net', user: 'a@b.fr' });
    expect(settings.jiraAccess).toEqual({
      site: 'https://autre.atlassian.net',
      user: 'a@b.fr',
      token: 'jeton-secret-1234',
    });
    await settings.setJira({ token: '' });
    expect(settings.jira()).toEqual({ token: false });
    expect(settings.jiraAccess).toBeUndefined();
  });
});
