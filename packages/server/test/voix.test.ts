import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { HttpError } from '../src/agents.js';
import { createApp, type App } from '../src/app.js';
import { TerminalManager } from '../src/terminals.js';
import { SPEAK_LIMIT, VoiceEngine } from '../src/voix.js';

const MODEL = 'speaches-ai/piper-fr_FR-siwis-medium';
const WAV = Buffer.from('RIFF....WAVEfmt fausse voix');

/** Stands in for Speaches: counts what it was asked, answers like it does. */
function fakeSpeaches() {
  const calls = { downloads: 0, speeches: [] as string[] };
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      if (req.url === '/health') return void res.writeHead(200).end('OK');
      if (req.url === `/v1/models/${MODEL}` && req.method === 'POST') {
        calls.downloads += 1;
        return void res.writeHead(200).end('downloaded');
      }
      if (req.url === `/v1/models/${MODEL}`) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return void res.end(JSON.stringify({ id: MODEL, voices: [{ id: 'siwis' }] }));
      }
      if (req.url === '/v1/audio/speech') {
        const asked = JSON.parse(body) as { input: string; voice: string; model: string };
        calls.speeches.push(`${asked.model}|${asked.voice}|${asked.input}`);
        res.writeHead(200, { 'Content-Type': 'audio/wav' });
        return void res.end(WAV);
      }
      res.writeHead(404).end();
    });
  });
  return { server, calls };
}

let speaches: ReturnType<typeof fakeSpeaches>;
let url: string;
let app: App | undefined;
let terminals: TerminalManager | undefined;

beforeEach(async () => {
  speaches = fakeSpeaches();
  await new Promise<void>((r) => speaches.server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(speaches.server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await app?.close();
  app = undefined;
  terminals?.killAll();
  terminals = undefined;
  await new Promise((r) => speaches.server.close(r));
});

describe('the voice of the stack', () => {
  it('reads a sentence with the Piper voice of the service, downloading the model once', async () => {
    const engine = new VoiceEngine({ url });
    expect(await engine.speak('Travail   terminé par l’agent Alice.')).toEqual(WAV);
    expect(await engine.speak('Le projet est à l’arrêt.')).toEqual(WAV);
    expect(speaches.calls.downloads).toBe(1);
    // The spaces are tidied, and the voice is the one of the model.
    expect(speaches.calls.speeches).toEqual([
      `${MODEL}|siwis|Travail terminé par l’agent Alice.`,
      `${MODEL}|siwis|Le projet est à l’arrêt.`,
    ]);
  });

  it('says again at once a sentence it already made', async () => {
    const engine = new VoiceEngine({ url });
    await engine.speak('Alice a fini.');
    await engine.speak('Alice a fini.');
    expect(speaches.calls.speeches).toHaveLength(1);
  });

  it('refuses an empty text and one too long for an announcement', async () => {
    const engine = new VoiceEngine({ url });
    await expect(engine.speak('   ')).rejects.toMatchObject({ status: 400 });
    await expect(engine.speak('a'.repeat(SPEAK_LIMIT + 1))).rejects.toMatchObject({ status: 400 });
    expect(speaches.calls.speeches).toHaveLength(0);
  });

  it('knows whether the service answers, and fails cleanly when it does not', async () => {
    expect(await new VoiceEngine({ url }).available()).toBe(true);
    const down = new VoiceEngine({ url: 'http://127.0.0.1:1' });
    expect(await down.available()).toBe(false);
    const error = await down.speak('Bonjour').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(502);
  });

  it('is there only when a voice service is given', () => {
    expect(VoiceEngine.fromEnv({})).toBeUndefined();
    expect(VoiceEngine.fromEnv({ POLYAGENT_VOIX_URL: '  ' })).toBeUndefined();
    expect(VoiceEngine.fromEnv({ POLYAGENT_VOIX_URL: url })).toBeInstanceOf(VoiceEngine);
  });

  it('serves the sound to the page, and says which voice reads aloud', async () => {
    terminals = new TerminalManager({ shell: 'bash' });
    app = createApp({ terminals, voix: new VoiceEngine({ url }) });
    await new Promise<void>((r) => app!.server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
    const status = await fetch(`${base}/api/voice/status`);
    expect(await status.json()).toEqual({ speech: true, engine: 'piper', listen: 'navigateur' });
    const speech = await fetch(`${base}/api/voice/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Alice a fini.' }),
    });
    expect(speech.status).toBe(200);
    expect(speech.headers.get('content-type')).toBe('audio/wav');
    expect(Buffer.from(await speech.arrayBuffer())).toEqual(WAV);
  });

  it('leaves the voice to the browser without a service', async () => {
    terminals = new TerminalManager({ shell: 'bash' });
    app = createApp({ terminals });
    await new Promise<void>((r) => app!.server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
    expect(await (await fetch(`${base}/api/voice/status`)).json()).toEqual({
      speech: false,
      engine: 'navigateur',
      listen: 'navigateur',
    });
    const speech = await fetch(`${base}/api/voice/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Alice a fini.' }),
    });
    expect(speech.status).toBe(501);
    // No Whisper chosen: the browser's recognition listens (ADR-0070).
    const words = await fetch(`${base}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'audio/webm' },
      body: 'son',
    });
    expect(words.status).toBe(501);
  });
});
