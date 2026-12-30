import { HttpError } from './agents.js';

/** OpenAI's transcription model: Whisper's successor, better on names and technical words. */
export const OPENAI_LISTEN_MODEL = 'gpt-4o-transcribe';
/** Whisper in the stack's voice service (Speaches, faster-whisper): good French, runs on a CPU. */
export const LOCAL_LISTEN_MODEL = 'Systran/faster-whisper-small';
/** A sentence for Polyagent is short: longer recordings are refused before they cost anything. */
export const LISTEN_LIMIT_BYTES = 10_000_000;
const REQUEST_TIMEOUT_MS = 60_000;
/** Whisper reads at most this much of its prompt. */
const PROMPT_LIMIT = 800;

/** The words Whisper should expect, besides the agents' names. */
const VOCABULARY = [
  'Polyagent',
  'agent',
  'chef de projet',
  'directeur',
  'chef d’équipe',
  'fusionne',
  'build',
  'branche',
  'worktree',
  'commit',
  'carte',
  'sprint',
  'tableau',
  'aperçu',
  'schéma',
  'terminal',
  'réveille',
  'mets en veille',
  'clear',
];

/**
 * The prompt that steers Whisper towards the words of the IDE: the names of the agents first
 * (« Theme-son », « cadran »), then its vocabulary. Whisper takes it as text it heard before.
 */
export function listenPrompt(names: string[]): string {
  const known = names.map((n) => n.trim()).filter(Boolean);
  const words = [...new Set([...known, ...VOCABULARY])];
  // Sentences like the ones the person says: Whisper follows their wording and spelling.
  const one = known[0] ?? 'cadran';
  const two = known[1] ?? one;
  let prompt = `Où en est l’agent ${one} ? Fais le point. Fusionne ${two}. Réveille ${one}. `;
  for (const word of words) {
    const next = prompt.endsWith(' ') ? `${prompt}${word}` : `${prompt}, ${word}`;
    if (next.length > PROMPT_LIMIT) break;
    prompt = next;
  }
  return `${prompt}.`;
}

export interface TranscriberOptions {
  /** Base address of an API like OpenAI's (`https://api.openai.com`, `http://voix:8000`). */
  url: string;
  model: string;
  /** API key; none for the stack's own service. */
  key?: string;
  /** The service downloads its model on demand (Speaches): asked once before the first use. */
  download?: boolean;
  /** Replaced in tests. */
  fetch?: typeof fetch;
}

/**
 * Turns a recording of the person into French text with Whisper (ADR-0070), through an API like
 * OpenAI's: OpenAI itself with the person's key, or the stack's voice service. The page never
 * talks to either: it sends the sound to Polyagent, which keeps the key.
 */
export class Transcriber {
  private readonly base: string;
  private readonly fetcher: typeof fetch;
  /** The model, once the service has it. */
  private ready?: Promise<void>;

  constructor(private readonly options: TranscriberOptions) {
    this.base = options.url.replace(/\/+$/, '');
    this.fetcher = options.fetch ?? fetch;
  }

  /** Whisper of the stack's voice service, when one is given. */
  static local(env: NodeJS.ProcessEnv = process.env): Transcriber | undefined {
    const url = env.POLYAGENT_VOIX_URL?.trim();
    if (!url) return undefined;
    const model = env.POLYAGENT_ECOUTE_MODELE?.trim() || LOCAL_LISTEN_MODEL;
    return new Transcriber({ url, model, download: true });
  }

  /** Same key, same engine: the settings ask for one at each request. */
  get key(): string | undefined {
    return this.options.key;
  }

  private prepare(): Promise<void> {
    if (!this.options.download) return Promise.resolve();
    this.ready ??= (async () => {
      const res = await this.fetcher(`${this.base}/v1/models/${this.options.model}`, {
        method: 'POST',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS * 10),
      });
      if (!res.ok) throw new Error(`modèle ${this.options.model} : ${res.status}`);
    })().catch((err: unknown) => {
      // Tried again at the next sentence: the service may have been starting.
      this.ready = undefined;
      throw err;
    });
    return this.ready;
  }

  /** The words of a recording (WebM, Ogg, MP4…). */
  async transcribe(
    audio: Buffer,
    type: string,
    prompt: string,
    language: 'fr' | 'en' = 'fr',
  ): Promise<string> {
    if (audio.length === 0) return '';
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(audio)], { type }), `phrase.${extension(type)}`);
    form.append('model', this.options.model);
    form.append('language', language);
    form.append('response_format', 'json');
    if (prompt) form.append('prompt', prompt);
    let res: Response;
    try {
      await this.prepare();
      res = await this.fetcher(`${this.base}/v1/audio/transcriptions`, {
        method: 'POST',
        headers: this.options.key ? { Authorization: `Bearer ${this.options.key}` } : {},
        body: form,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new HttpError(
        502,
        `${this.who()} ne répond pas (${err instanceof Error ? err.message : String(err)})`,
      );
    }
    if (!res.ok) throw new HttpError(502, await this.failure(res));
    const body = (await res.json().catch(() => ({}))) as { text?: unknown };
    return typeof body.text === 'string' ? body.text.trim() : '';
  }

  private who(): string {
    return this.options.key ? 'OpenAI' : 'Le service de voix';
  }

  /** What went wrong, in words the person can act on. */
  private async failure(res: Response): Promise<string> {
    if (this.options.key && res.status === 401) {
      return 'OpenAI refuse la clé : vérifie-la dans Réglages > Voix';
    }
    if (this.options.key && res.status === 429) {
      return 'OpenAI refuse pour l’instant (limite atteinte ou crédits épuisés sur le compte API)';
    }
    const body = (await res.json().catch(() => ({}))) as {
      error?: { message?: string } | string;
      detail?: string;
    };
    const why =
      typeof body.error === 'string' ? body.error : (body.error?.message ?? body.detail ?? '');
    return `${this.who()} : ${res.status} ${why}`.trim();
  }
}

/** The file name tells the service how to read the sound. */
function extension(type: string): string {
  const kind = type.split(';')[0].trim().toLowerCase();
  if (kind.includes('webm')) return 'webm';
  if (kind.includes('ogg')) return 'ogg';
  if (kind.includes('mp4') || kind.includes('m4a') || kind.includes('aac')) return 'mp4';
  if (kind.includes('wav')) return 'wav';
  if (kind.includes('mpeg') || kind.includes('mp3')) return 'mp3';
  return 'webm';
}
