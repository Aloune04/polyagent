import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Settings } from '../src/settings.js';
import { Speech } from '../src/speech.js';
import type { SpeechEngine } from '../src/voix.js';
import { OpenAIVoice } from '../src/voix-openai.js';

const WAV = Buffer.from('RIFF....WAVEfmt voix openai');

/** Stands in for OpenAI's speech API: records what it was asked, answers like it does. */
function fakeOpenAI(answer: (key: string) => { status: number; body?: unknown } | undefined) {
  const asked: { key: string; body: Record<string, string> }[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const key = String(req.headers.authorization ?? '').replace('Bearer ', '');
      asked.push({ key, body: JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') });
      const failure = req.url === '/v1/audio/speech' ? answer(key) : { status: 404 };
      if (failure) {
        res.writeHead(failure.status, { 'Content-Type': 'application/json' });
        return void res.end(JSON.stringify(failure.body ?? {}));
      }
      res.writeHead(200, { 'Content-Type': 'audio/wav' });
      res.end(WAV);
    });
  });
  return { server, asked };
}

let openai: ReturnType<typeof fakeOpenAI>;
let url: string;
let dir: string;

async function serve(answer: Parameters<typeof fakeOpenAI>[0] = () => undefined) {
  openai = fakeOpenAI(answer);
  await new Promise<void>((r) => openai.server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(openai.server.address() as AddressInfo).port}`;
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'voix-'));
});

afterEach(async () => {
  await new Promise((r) => openai?.server.close(r));
  await fs.rm(dir, { recursive: true, force: true });
});

describe('the OpenAI voice', () => {
  it('reads a sentence with the key and voice of the person, as a WAV', async () => {
    await serve();
    const voice = new OpenAIVoice({ key: 'sk-test-1234', voice: 'nova', url });
    expect(await voice.speak('Travail   terminé par l’agent Alice.')).toEqual(WAV);
    expect(openai.asked).toEqual([
      {
        key: 'sk-test-1234',
        body: {
          model: 'gpt-4o-mini-tts',
          voice: 'nova',
          input: 'Travail terminé par l’agent Alice.',
          response_format: 'wav',
        },
      },
    ]);
  });

  it('says again at once a sentence it already made, and refuses empty or too long texts', async () => {
    await serve();
    const voice = new OpenAIVoice({ key: 'sk-test-1234', url });
    await voice.speak('Alice a fini.');
    await voice.speak('Alice a fini.');
    expect(openai.asked).toHaveLength(1);
    await expect(voice.speak('  ')).rejects.toMatchObject({ status: 400 });
    await expect(voice.speak('a'.repeat(501))).rejects.toMatchObject({ status: 400 });
    expect(openai.asked).toHaveLength(1);
  });

  it('tells the person what went wrong: bad key, limit reached, service down', async () => {
    await serve((key) =>
      key === 'refusee'
        ? { status: 401 }
        : key === 'limite'
          ? { status: 429 }
          : { status: 500, body: { error: { message: 'panne' } } },
    );
    const say = (key: string) => new OpenAIVoice({ key, url }).speak('Bonjour').catch((e) => e);
    expect(await say('refusee')).toMatchObject({
      status: 502,
      message: expect.stringContaining('refuse la clé'),
    });
    expect(await say('limite')).toMatchObject({ message: expect.stringContaining('crédits') });
    expect(await say('autre')).toMatchObject({ message: 'OpenAI : 500 panne' });
    const down = new OpenAIVoice({ key: 'sk-test-1234', url: 'http://127.0.0.1:1' });
    expect(await down.speak('Bonjour').catch((e) => e)).toMatchObject({ status: 502 });
  });

  it('is ready as soon as there is a key, without calling OpenAI', async () => {
    await serve();
    expect(await new OpenAIVoice({ key: '', url }).available()).toBe(false);
    expect(await new OpenAIVoice({ key: 'sk-test-1234', url }).available()).toBe(true);
    expect(openai.asked).toEqual([]);
  });
});

describe('the choice of the voice', () => {
  const piper: SpeechEngine = {
    available: async () => true,
    speak: async () => WAV,
  };
  const settings = () => new Settings(path.join(dir, 'reglages.json'));

  it('is the stack’s voice by default when there is one, else the browser’s', () => {
    expect(new Speech(settings(), piper).chosen()).toBe('piper');
    expect(new Speech(settings(), piper).engine()).toBe(piper);
    expect(new Speech(settings()).chosen()).toBe('navigateur');
    expect(new Speech(settings()).engine()).toBeUndefined();
    expect(new Speech().chosen()).toBe('navigateur');
  });

  it('follows the settings, and falls back to the browser when its engine is not there', async () => {
    const s = settings();
    await s.setVoice({ engine: 'navigateur' });
    expect(new Speech(s, piper).chosen()).toBe('navigateur');
    expect(new Speech(s, piper).engine()).toBeUndefined();

    await s.setVoice({ engine: 'piper' });
    expect(new Speech(s).chosen()).toBe('navigateur');
    expect(new Speech(s, piper).chosen()).toBe('piper');
  });

  it('needs a key to choose OpenAI, and goes back to the browser when the key is removed', async () => {
    const s = settings();
    await expect(s.setVoice({ engine: 'openai' })).rejects.toMatchObject({ status: 400 });
    await expect(s.setVoice({ openaiKey: 'pas de espaces' })).rejects.toMatchObject({
      status: 400,
    });
    await s.setVoice({ openaiKey: 'sk-test-abcd1234', openaiVoice: 'onyx', engine: 'openai' });

    const speech = new Speech(s, piper);
    expect(speech.chosen()).toBe('openai');
    const engine = speech.engine();
    expect(engine).toBeInstanceOf(OpenAIVoice);
    // The same engine while the key and voice stay: its sentences are kept.
    expect(speech.engine()).toBe(engine);
    expect(speech.info()).toMatchObject({
      engine: 'openai',
      openai: { key: true, hint: '…1234', voice: 'onyx' },
    });
    expect(JSON.stringify(speech.info())).not.toContain('sk-test-abcd1234');

    await s.setVoice({ openaiVoice: 'echo' });
    expect(speech.engine()).not.toBe(engine);

    await s.setVoice({ openaiKey: '' });
    expect(new Speech(s, piper).chosen()).toBe('piper');
    expect(s.voiceChoice.engine).toBeUndefined();
  });

  it('refuses an engine or a voice it does not know, and keeps the choice after a restart', async () => {
    const s = settings();
    await expect(s.setVoice({ engine: 'robot' as unknown as 'piper' })).rejects.toMatchObject({
      status: 400,
    });
    await expect(s.setVoice({ openaiVoice: 'inconnue' })).rejects.toMatchObject({ status: 400 });
    await s.setVoice({ openaiKey: 'sk-test-abcd1234', engine: 'openai', openaiVoice: 'shimmer' });

    const again = settings();
    await again.load();
    expect(again.voiceChoice).toEqual({
      engine: 'openai',
      director: true,
      openaiKey: 'sk-test-abcd1234',
      openaiVoice: 'shimmer',
    });
  });

  it('tells the settings page what each engine can do', () => {
    const info = new Speech(settings(), piper).info();
    expect(info.engines).toEqual([
      { id: 'navigateur', ready: true },
      { id: 'piper', ready: true },
      { id: 'openai', ready: false, note: 'Pas de clé enregistrée' },
    ]);
    expect(info.openai.voices).toContain('alloy');
    expect(new Speech(settings()).info().engines[1]).toMatchObject({ id: 'piper', ready: false });
  });
});
