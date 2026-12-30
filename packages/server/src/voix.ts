import { HttpError } from './agents.js';

/** Where the voice service answers, and which Piper voice it uses (environment). */
export interface VoiceEngineOptions {
  /** Base address of the voice service (Speaches), e.g. `http://voix:8000`. */
  url: string;
  /** Piper voice model of the service's registry. */
  model?: string;
  /** Replaced in tests. */
  fetch?: typeof fetch;
}

/** What makes the sound of a sentence: the voice of the stack (Piper) or OpenAI's. */
export interface SpeechEngine {
  /** Whether it can be used now. */
  available(): Promise<boolean>;
  /** The text as a WAV sound. */
  speak(text: string): Promise<Buffer>;
}

/** A text is read aloud in one go: longer ones are not announcements. */
export const SPEAK_LIMIT = 500;

/** The text to say, spaces tidied; refused when empty or too long for an announcement. */
export function cleanSpeech(text: string): string {
  const clean = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) throw new HttpError(400, 'Texte vide');
  if (clean.length > SPEAK_LIMIT) {
    throw new HttpError(400, `Texte trop long (${SPEAK_LIMIT} caractères au plus)`);
  }
  return clean;
}

/** The sentences already made, to say again at once those that come back (« Alice a fini »). */
export class SentenceCache {
  private readonly sounds = new Map<string, Buffer>();

  get(text: string): Buffer | undefined {
    const sound = this.sounds.get(text);
    if (sound) {
      // Most recently used last.
      this.sounds.delete(text);
      this.sounds.set(text, sound);
    }
    return sound;
  }

  set(text: string, sound: Buffer): void {
    this.sounds.set(text, sound);
    if (this.sounds.size > CACHE_SIZE) this.sounds.delete(this.sounds.keys().next().value!);
  }
}
const DEFAULT_MODEL = 'speaches-ai/piper-fr_FR-siwis-medium';
/** The sentences already made, to say again at once those that come back (« Alice a fini »). */
const CACHE_SIZE = 40;
const REQUEST_TIMEOUT_MS = 60_000;

/**
 * Reads a text aloud with the voice service of the stack (Speaches with a Piper voice), as a WAV.
 * The browser never talks to the service: it asks Polyagent, so the service stays private in the
 * Docker network and the engine can be replaced without touching the page.
 */
export class VoiceEngine implements SpeechEngine {
  private readonly base: string;
  private readonly model: string;
  private readonly fetcher: typeof fetch;
  /** The voice of the model, found once the model is there. */
  private ready?: Promise<string>;
  private readonly cache = new SentenceCache();

  constructor(options: VoiceEngineOptions) {
    this.base = options.url.replace(/\/+$/, '');
    this.model = options.model || DEFAULT_MODEL;
    this.fetcher = options.fetch ?? fetch;
  }

  /** The engine from the environment, or none when no voice service is given. */
  static fromEnv(env: NodeJS.ProcessEnv = process.env): VoiceEngine | undefined {
    const url = env.POLYAGENT_VOIX_URL?.trim();
    return url ? new VoiceEngine({ url, model: env.POLYAGENT_VOIX_MODELE?.trim() }) : undefined;
  }

  /** Whether the service answers: the page chooses its voice from this. */
  async available(): Promise<boolean> {
    try {
      const res = await this.fetcher(`${this.base}/health`, {
        signal: AbortSignal.timeout(3000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  /** Downloads the voice model on the first use, then finds its voice. */
  private prepare(): Promise<string> {
    this.ready ??= (async () => {
      const download = await this.fetcher(`${this.base}/v1/models/${this.model}`, {
        method: 'POST',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS * 5),
      });
      if (!download.ok) throw new Error(`modèle ${this.model} : ${download.status}`);
      const info = (await (await this.fetcher(`${this.base}/v1/models/${this.model}`)).json()) as {
        voices?: { id: string }[];
      };
      return info.voices?.[0]?.id ?? 'default';
    })().catch((err: unknown) => {
      // Tried again at the next request: the service may have been starting.
      this.ready = undefined;
      throw err;
    });
    return this.ready;
  }

  /** The text as a WAV sound. */
  async speak(text: string): Promise<Buffer> {
    const clean = cleanSpeech(text);
    const cached = this.cache.get(clean);
    if (cached) return cached;
    try {
      const voice = await this.prepare();
      const res = await this.fetcher(`${this.base}/v1/audio/speech`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ model: this.model, voice, input: clean, response_format: 'wav' }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`voix : ${res.status}`);
      const wav = Buffer.from(await res.arrayBuffer());
      this.cache.set(clean, wav);
      return wav;
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(
        502,
        `Le service de voix ne répond pas (${err instanceof Error ? err.message : String(err)})`,
      );
    }
  }
}
