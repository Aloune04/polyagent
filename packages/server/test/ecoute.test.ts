import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {
  LOCAL_LISTEN_MODEL,
  OPENAI_LISTEN_MODEL,
  Transcriber,
  listenPrompt,
} from '../src/ecoute.js';
import { Settings } from '../src/settings.js';
import { Speech } from '../src/speech.js';

const SOUND = Buffer.from('OggS fausse phrase enregistrée');

interface Asked {
  url: string;
  method: string;
  key: string;
  /** The multipart body, as text: its fields and the file are found in it. */
  body: string;
}

/** Stands in for an API like OpenAI's (OpenAI itself, or Speaches): answers with the words. */
function fakeService(
  answer: () => { status: number; body: unknown } = () => ok('Fusionne cadran.'),
) {
  const asked: Asked[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      asked.push({
        url: req.url ?? '',
        method: req.method ?? '',
        key: String(req.headers.authorization ?? '').replace('Bearer ', ''),
        body: Buffer.concat(chunks).toString('utf8'),
      });
      if (req.url?.startsWith('/v1/models/')) return void res.writeHead(200).end('{}');
      const { status, body } = req.url === '/v1/audio/transcriptions' ? answer() : notFound();
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    });
  });
  return { server, asked };
}

const ok = (text: string) => ({ status: 200, body: { text } });
const notFound = () => ({ status: 404, body: {} });

let service: ReturnType<typeof fakeService> | undefined;
let url: string;
let dir: string;

async function serve(answer?: Parameters<typeof fakeService>[0]) {
  service = fakeService(answer);
  await new Promise<void>((r) => service!.server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(service.server.address() as AddressInfo).port}`;
}

/** The value of a field of the multipart body. */
function field(body: string, name: string): string | undefined {
  const match = body.match(new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)\\r\\n`));
  return match?.[1];
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ecoute-'));
});

afterEach(async () => {
  if (service) await new Promise((r) => service!.server.close(r));
  service = undefined;
  await fs.rm(dir, { recursive: true, force: true });
});

describe('Whisper', () => {
  it('sends the recording to OpenAI with the key, in French, with the words to expect', async () => {
    await serve();
    const whisper = new Transcriber({ url, model: OPENAI_LISTEN_MODEL, key: 'sk-test-1234' });
    const text = await whisper.transcribe(SOUND, 'audio/webm;codecs=opus', 'cadran, Polyagent.');
    expect(text).toBe('Fusionne cadran.');
    expect(service!.asked).toHaveLength(1);
    const [asked] = service!.asked;
    expect(asked).toMatchObject({ url: '/v1/audio/transcriptions', method: 'POST' });
    expect(asked.key).toBe('sk-test-1234');
    expect(field(asked.body, 'model')).toBe(OPENAI_LISTEN_MODEL);
    expect(field(asked.body, 'language')).toBe('fr');
    expect(field(asked.body, 'prompt')).toBe('cadran, Polyagent.');
    expect(asked.body).toContain('filename="phrase.webm"');
    expect(asked.body).toContain(SOUND.toString('utf8'));
  });

  it('downloads the model of the stack’s service once, without a key', async () => {
    await serve();
    const whisper = Transcriber.local({ POLYAGENT_VOIX_URL: url })!;
    await whisper.transcribe(SOUND, 'audio/ogg', 'Polyagent.');
    await whisper.transcribe(SOUND, 'audio/mp4', 'Polyagent.');
    const urls = service!.asked.map((a) => `${a.method} ${a.url}`);
    expect(urls).toEqual([
      `POST /v1/models/${LOCAL_LISTEN_MODEL}`,
      'POST /v1/audio/transcriptions',
      'POST /v1/audio/transcriptions',
    ]);
    expect(service!.asked[1].key).toBe('');
    expect(service!.asked[1].body).toContain('filename="phrase.ogg"');
    expect(service!.asked[2].body).toContain('filename="phrase.mp4"');
    expect(Transcriber.local({})).toBeUndefined();

    const medium = Transcriber.local({
      POLYAGENT_VOIX_URL: url,
      POLYAGENT_ECOUTE_MODELE: 'Systran/faster-whisper-medium',
    })!;
    await medium.transcribe(SOUND, 'audio/webm', '');
    expect(field(service!.asked.at(-1)!.body, 'model')).toBe('Systran/faster-whisper-medium');
  });

  it('sends nothing for an empty recording', async () => {
    await serve();
    const whisper = new Transcriber({ url, model: OPENAI_LISTEN_MODEL, key: 'sk-test-1234' });
    expect(await whisper.transcribe(Buffer.alloc(0), 'audio/webm', '')).toBe('');
    expect(service!.asked).toEqual([]);
  });

  it('tells the person what went wrong: bad key, limit reached, service down', async () => {
    await serve(() => ({ status: 401, body: { error: { message: 'Incorrect API key' } } }));
    const whisper = new Transcriber({ url, model: OPENAI_LISTEN_MODEL, key: 'sk-test-1234' });
    await expect(whisper.transcribe(SOUND, 'audio/webm', '')).rejects.toMatchObject({
      status: 502,
      message: 'OpenAI refuse la clé : vérifie-la dans Réglages > Voix',
    });
    await new Promise((r) => service!.server.close(r));

    await serve(() => ({ status: 429, body: {} }));
    const limited = new Transcriber({ url, model: OPENAI_LISTEN_MODEL, key: 'sk-test-1234' });
    await expect(limited.transcribe(SOUND, 'audio/webm', '')).rejects.toThrow(/crédits épuisés/);
    await new Promise((r) => service!.server.close(r));
    service = undefined;

    const down = new Transcriber({ url, model: LOCAL_LISTEN_MODEL });
    await expect(down.transcribe(SOUND, 'audio/webm', '')).rejects.toMatchObject({
      status: 502,
      message: expect.stringMatching(/^Le service de voix ne répond pas/),
    });
  });
});

describe('the words Whisper expects', () => {
  it('names the agents first, then the IDE’s vocabulary, without repeats', () => {
    const prompt = listenPrompt(['Theme-son', 'cadran', ' ', 'cadran']);
    expect(prompt).toMatch(
      /^Où en est l’agent Theme-son \? Fais le point\. Fusionne cadran\. Réveille Theme-son\. Theme-son, cadran, Polyagent, agent/,
    );
    expect(listenPrompt([])).toMatch(/^Où en est l’agent cadran \?/);
    expect(prompt.endsWith('.')).toBe(true);
  });

  it('stays short whatever the number of agents', () => {
    const names = Array.from({ length: 200 }, (_, i) => `agent-numero-${i}`);
    expect(listenPrompt(names).length).toBeLessThanOrEqual(801);
  });
});

describe('the choice of who listens', () => {
  const settings = () => new Settings(path.join(dir, 'reglages.json'));
  const local = () => new Transcriber({ url: 'http://voix:8000', model: LOCAL_LISTEN_MODEL });

  it('is the browser by default, even with a voice service', () => {
    expect(new Speech(settings(), undefined, local()).listening()).toBe('navigateur');
    expect(new Speech(settings(), undefined, local()).transcriber()).toBeUndefined();
    expect(new Speech().listening()).toBe('navigateur');
  });

  it('follows the settings, and falls back to the browser when Whisper is not there', async () => {
    const s = settings();
    await s.setVoice({ listen: 'local' });
    const whisper = local();
    expect(new Speech(s, undefined, whisper).listening()).toBe('local');
    expect(new Speech(s, undefined, whisper).transcriber()).toBe(whisper);
    expect(new Speech(s).listening()).toBe('navigateur');
  });

  it('needs a key for OpenAI, and goes back to the browser when the key is removed', async () => {
    const s = settings();
    await expect(s.setVoice({ listen: 'openai' })).rejects.toMatchObject({ status: 400 });
    await expect(s.setVoice({ listen: 'robot' as unknown as 'local' })).rejects.toMatchObject({
      status: 400,
    });
    await s.setVoice({ openaiKey: 'sk-test-abcd1234', listen: 'openai' });
    const speech = new Speech(s);
    expect(speech.listening()).toBe('openai');
    const whisper = speech.transcriber();
    expect(whisper).toBeInstanceOf(Transcriber);
    expect(speech.transcriber()).toBe(whisper);
    expect(speech.info().listen).toEqual({
      engine: 'openai',
      engines: [
        { id: 'navigateur', ready: true },
        { id: 'local', ready: false, note: 'Pas de service de voix donné à Polyagent' },
        { id: 'openai', ready: true },
      ],
    });

    const again = settings();
    await again.load();
    expect(again.voiceChoice.listen).toBe('openai');

    await s.setVoice({ openaiKey: '' });
    expect(s.voiceChoice.listen).toBeUndefined();
    expect(new Speech(s).listening()).toBe('navigateur');
  });
});
