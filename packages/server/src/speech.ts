import {
  DEFAULT_OPENAI_VOICE,
  OPENAI_VOICES,
  type ListenEngineId,
  type VoiceEngineId,
  type VoiceSettings,
} from '@multi-ide/shared';
import type { Settings } from './settings.js';
import type { SpeechEngine } from './voix.js';
import { OpenAIVoice } from './voix-openai.js';
import { OPENAI_LISTEN_MODEL, Transcriber } from './ecoute.js';

/**
 * Which voice reads aloud (ADR 0039): the one the person chose in the settings, else the voice of
 * the stack when there is one, else the browser's. Only the browser's needs no engine here.
 */
export class Speech {
  /** The OpenAI engine, kept while its key and voice do not change (it keeps its sentences). */
  private openai?: { key: string; voice: string; engine: OpenAIVoice };
  /** OpenAI's Whisper, kept while its key does not change. */
  private openaiListen?: Transcriber;

  constructor(
    private readonly settings?: Settings,
    /** The voice of the stack (Piper), when a voice service is given. */
    readonly piper?: SpeechEngine,
    /** Whisper of the stack's voice service, when one is given (ADR-0070). */
    readonly localListen?: Transcriber,
  ) {}

  /** Who listens (ADR-0070): the person's choice when it can work, else the browser. */
  listening(): ListenEngineId {
    const asked = this.settings?.voiceChoice.listen;
    if (asked === 'openai' && this.settings?.voiceChoice.openaiKey) return 'openai';
    if (asked === 'local' && this.localListen) return 'local';
    return 'navigateur';
  }

  /** What turns a recording into words; none: the browser listens. */
  transcriber(): Transcriber | undefined {
    const id = this.listening();
    if (id === 'local') return this.localListen;
    if (id !== 'openai') return undefined;
    const key = this.settings!.voiceChoice.openaiKey!;
    if (this.openaiListen?.key !== key) {
      this.openaiListen = new Transcriber({
        url: 'https://api.openai.com',
        model: OPENAI_LISTEN_MODEL,
        key,
      });
    }
    return this.openaiListen;
  }

  /** The engine in use. */
  chosen(): VoiceEngineId {
    const asked = this.settings?.voiceChoice.engine;
    if (asked === 'openai' && !this.settings?.voiceChoice.openaiKey) return 'navigateur';
    if (asked === 'piper' && !this.piper) return 'navigateur';
    return asked ?? (this.piper ? 'piper' : 'navigateur');
  }

  /** What makes the sound; none: the browser reads aloud. */
  engine(): SpeechEngine | undefined {
    const id = this.chosen();
    if (id === 'piper') return this.piper;
    if (id !== 'openai') return undefined;
    const { openaiKey, openaiVoice } = this.settings!.voiceChoice;
    if (!openaiKey) return undefined;
    const voice = openaiVoice ?? DEFAULT_OPENAI_VOICE;
    if (this.openai?.key !== openaiKey || this.openai.voice !== voice) {
      this.openai = { key: openaiKey, voice, engine: new OpenAIVoice({ key: openaiKey, voice }) };
    }
    return this.openai.engine;
  }

  /** For the settings page. */
  info(): VoiceSettings {
    const choice = this.settings?.voiceChoice;
    const key = choice?.openaiKey;
    return {
      engine: this.chosen(),
      director: choice?.director ?? true,
      engines: [
        { id: 'navigateur', ready: true },
        {
          id: 'piper',
          ready: Boolean(this.piper),
          ...(this.piper ? {} : { note: 'Pas de service de voix donné à Polyagent' }),
        },
        { id: 'openai', ready: Boolean(key), ...(key ? {} : { note: 'Pas de clé enregistrée' }) },
      ],
      listen: {
        engine: this.listening(),
        engines: [
          { id: 'navigateur', ready: true },
          {
            id: 'local',
            ready: Boolean(this.localListen),
            ...(this.localListen ? {} : { note: 'Pas de service de voix donné à Polyagent' }),
          },
          { id: 'openai', ready: Boolean(key), ...(key ? {} : { note: 'Pas de clé enregistrée' }) },
        ],
      },
      openai: {
        key: Boolean(key),
        hint: key ? `…${key.slice(-4)}` : undefined,
        voice: choice?.openaiVoice ?? DEFAULT_OPENAI_VOICE,
        voices: [...OPENAI_VOICES],
      },
    };
  }
}
