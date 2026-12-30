import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { memorySecrets } from '../src/secrets.js';
import { Settings } from '../src/settings.js';

let dir: string;
let file: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-secrets-'));
  file = path.join(dir, 'reglages.json');
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

const onDisk = async () => JSON.parse(await fs.readFile(file, 'utf8')) as Record<string, unknown>;

describe('secrets in the keychain (ADR-0055)', () => {
  it('moves the tokens saved in the file to the keychain, and reads them back', async () => {
    await fs.writeFile(
      file,
      JSON.stringify({
        project: 'D:/projet',
        jiraSite: 'https://x.atlassian.net',
        jiraUser: 'moi@x.fr',
        jiraToken: 'jeton-jira-123',
        openaiKey: 'sk-cle-openai-456',
        providers: { kimi: { key: 'cle-kimi-789', model: 'kimi-k3' } },
      }),
    );
    const secrets = memorySecrets();
    const settings = new Settings(file, { secrets });
    await settings.load();

    // Nothing secret left in the file; everything else stays.
    const saved = await onDisk();
    expect(JSON.stringify(saved)).not.toMatch(/jeton-jira|sk-cle|cle-kimi/);
    expect(saved).toMatchObject({ project: 'D:/projet', jiraUser: 'moi@x.fr' });
    expect(saved.providers).toEqual({ kimi: { model: 'kimi-k3' } });
    expect(Object.fromEntries(secrets.values)).toEqual({
      jiraToken: 'jeton-jira-123',
      openaiKey: 'sk-cle-openai-456',
      'provider:kimi': 'cle-kimi-789',
    });
    expect(settings.jiraAccess?.token).toBe('jeton-jira-123');

    // After a restart, the tokens come from the keychain.
    const again = new Settings(file, { secrets });
    await again.load();
    expect(again.jiraAccess?.token).toBe('jeton-jira-123');
    expect(again.voiceChoice.openaiKey).toBe('sk-cle-openai-456');

    // Removing the Jira access removes its token from the keychain too.
    await again.setJira({ site: '', user: '', token: '' });
    expect(secrets.values.has('jiraToken')).toBe(false);
    const third = new Settings(file, { secrets });
    await third.load();
    expect(third.jiraAccess).toBeUndefined();
  });

  it('keeps the secrets in the file where there is no keychain', async () => {
    await fs.writeFile(
      file,
      JSON.stringify({ jiraSite: 'https://x.atlassian.net', jiraToken: 'jeton-1' }),
    );
    const absent = { ...memorySecrets(), available: () => false };
    const settings = new Settings(file, { secrets: absent });
    await settings.load();
    await settings.setMaxTerminals(4);
    expect((await onDisk()).jiraToken).toBe('jeton-1');
  });
});
