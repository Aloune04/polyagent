import { DEFAULT_OPENAI_VOICE } from '@multi-ide/shared';
import { HttpError } from './agents.js';
import { SentenceCache, cleanSpeech, type SpeechEngine } from './voix.js';

export const OPENAI_SPEECH_MODEL = 'gpt-4o-mini-tts';
const REQUEST_TIMEOUT_MS = 30_000;

export interface OpenAIVoiceOptions {
  /** The API key of the person: billed on her OpenAI API account, not on a ChatGPT plan. */
  key: string;
  voice?: string;
  model?: string;
  /** Replaced in tests. */
  url?: string;
  fetch?: typeof fetch;
}

/**
 * Reads a text aloud with OpenAI's speech API, with the key the person gave. Only the sentence
 * to say leaves the machine, from Polyagent's server: the page never sees the key.
 */
export class OpenAIVoice implements SpeechEngine {
  private readonly cache = new SentenceCache();
  private readonly base: string;
  private readonly fetcher: typeof fetch;

  constructor(private readonly options: OpenAIVoiceOptions) {
    this.base = (options.url ?? 'https://api.openai.com').replace(/\/+$/, '');
    this.fetcher = options.fetch ?? fetch;
  }

  /** Ready as soon as there is a key: asking OpenAI just to know would cost a call. */
  async available(): Promise<boolean> {
    return Boolean(this.options.key);
  }

  async speak(text: string): Promise<Buffer> {
    const clean = cleanSpeech(text);
    const cached = this.cache.get(clean);
    if (cached) return cached;
    let res: Response;
    try {
      res = await this.fetcher(`${this.base}/v1/audio/speech`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          Authorization: `Bearer ${this.options.key}`,
        },
        body: JSON.stringify({
          model: this.options.model ?? OPENAI_SPEECH_MODEL,
          voice: this.options.voice ?? DEFAULT_OPENAI_VOICE,
          input: clean,
          response_format: 'wav',
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new HttpError(
        502,
        `OpenAI ne répond pas (${err instanceof Error ? err.message : String(err)})`,
      );
    }
    if (!res.ok) throw new HttpError(502, await failure(res));
    const wav = Buffer.from(await res.arrayBuffer());
    this.cache.set(clean, wav);
    return wav;
  }
}

/** What OpenAI said went wrong, in words the person can act on. */
async function failure(res: Response): Promise<string> {
  if (res.status === 401) return 'OpenAI refuse la clé : vérifie-la dans Réglages > Voix';
  if (res.status === 429) {
    return 'OpenAI refuse pour l’instant (limite atteinte ou crédits épuisés sur le compte API)';
  }
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
  return `OpenAI : ${res.status} ${body.error?.message ?? ''}`.trim();
}
