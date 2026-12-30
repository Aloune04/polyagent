// Speech: recognition (Web Speech API, Chrome/Edge/Safari, or Whisper on the server, ADR-0070)
// and speech synthesis.

import { useSyncExternalStore } from 'react';
import { afterWakeWord } from '@multi-ide/shared';
import { language, locale, t } from './i18n';
import { api } from './api';

interface RecognitionResult {
  readonly isFinal: boolean;
  readonly 0: { transcript: string };
}

interface RecognitionEvent {
  readonly resultIndex: number;
  readonly results: ArrayLike<RecognitionResult>;
}

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionConstructor = new () => Recognition;

function recognitionClass(): RecognitionConstructor | undefined {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

/** Whisper listens (ADR-0070): the page records, the server turns the sound into words. */
let whisper = false;
const whisperWatchers = new Set<() => void>();

function setWhisper(on: boolean): void {
  if (whisper === on) return;
  whisper = on;
  whisperWatchers.forEach((w) => w());
}

/** Whether Whisper listens, re-rendering when the settings change it. */
export function useWhisper(): boolean {
  return useSyncExternalStore(
    (watch) => {
      whisperWatchers.add(watch);
      return () => whisperWatchers.delete(watch);
    },
    () => whisper,
  );
}

const recordingSupported = () =>
  typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

/** Whether the person can speak to the IDE: the browser recognizes, or Whisper does. */
export const speechRecognitionSupported = () =>
  recognitionClass() !== undefined || (whisper && recordingSupported());

/** « Dis Polyagent » is heard by the browser only: Whisper does not listen all the time. */
export const wakeWordSupported = () => recognitionClass() !== undefined;

export interface Listener {
  /** Stops listening; the final transcript is delivered through `onFinal`. */
  stop: () => void;
  /** Hands-free: stops by itself once the person is silent. */
  untilSilence: () => void;
}

/** After the button is released, how long to wait for the recognizer's final words. */
const FINAL_WAIT_MS = 350;
/** Hands-free: silence after the last word that ends the sentence. */
const SILENCE_MS = 1300;
/** Hands-free: how long to wait for a first word before giving up. */
const NO_WORDS_MS = 8000;

/**
 * Listens until `stop()` is called (push-to-talk), or until the person is silent after
 * `untilSilence()` (hands-free), showing the words as they come, then hands over the whole
 * sentence once. The browser can take a second or two to close its recognition after `stop()`:
 * the sentence is handed over as soon as its words are final, or after a short wait with the
 * words heard so far, without waiting for that.
 */
export function listen(handlers: {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
}): Listener | undefined {
  if (whisper && recordingSupported()) return record(handlers);
  const Recognition = recognitionClass();
  if (!Recognition) return undefined;
  const recognition = new Recognition();
  recognition.lang = locale;
  recognition.interimResults = true;
  recognition.continuous = true;
  let finalText = '';
  let interim = '';
  let delivered = false;
  let stopping = false;
  let untilSilence = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let silence: ReturnType<typeof setTimeout> | undefined;
  const heard = () => `${finalText}${interim}`.trim();
  const deliver = () => {
    if (delivered) return;
    delivered = true;
    clearTimeout(timer);
    clearTimeout(silence);
    handlers.onFinal(heard());
  };
  const stop = () => {
    if (stopping) return;
    stopping = true;
    clearTimeout(silence);
    recognition.stop();
    // Nothing heard yet: wait for the recognizer to end instead.
    timer = setTimeout(() => heard() && deliver(), FINAL_WAIT_MS);
  };
  // Hands-free: each word heard pushes the end back.
  const waitForSilence = () => {
    if (!untilSilence || stopping) return;
    clearTimeout(silence);
    silence = setTimeout(stop, heard() ? SILENCE_MS : NO_WORDS_MS);
  };
  recognition.onresult = (event) => {
    interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (result.isFinal) finalText += result[0].transcript;
      else interim += result[0].transcript;
    }
    if (delivered) return;
    handlers.onInterim(heard());
    // Released and every word is final: no reason to wait any longer.
    if (stopping && !interim) deliver();
    waitForSilence();
  };
  recognition.onerror = (event) => {
    if (event.error === 'no-speech' || event.error === 'aborted') return;
    handlers.onError(
      event.error === 'not-allowed'
        ? t('Micro refusé : autorisez-le dans le navigateur.')
        : t('Reconnaissance vocale : {error}', { error: event.error }),
    );
  };
  // Words still being recognized when the button was released count too.
  recognition.onend = deliver;
  recognition.start();
  return {
    stop,
    untilSilence: () => {
      untilSilence = true;
      waitForSilence();
    },
  };
}

/** Loudness (RMS, 0 to 1) above which the microphone hears someone speak. */
const VOICE_LEVEL = 0.02;
/** A sentence for the IDE never lasts longer: the recording stops by itself. */
const MAX_RECORDING_MS = 60_000;

/**
 * Whisper (ADR-0070): records the sentence, then sends it to the server, which returns its
 * words. Same behaviour as the browser's recognition: push-to-talk ends on `stop()`, hands-free
 * on silence (the loudness of the microphone tells when the person speaks). No words appear
 * while speaking: Whisper hears the whole sentence at once, better than word by word.
 */
function record(handlers: {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
}): Listener {
  let stopped = false;
  let delivered = false;
  let untilSilence = false;
  let spoke = false;
  const startedAt = Date.now();
  let lastVoice = startedAt;
  let recorder: MediaRecorder | undefined;
  let stream: MediaStream | undefined;
  let audio: AudioContext | undefined;
  let watch: ReturnType<typeof setInterval> | undefined;
  const chunks: Blob[] = [];

  const release = () => {
    clearInterval(watch);
    stream?.getTracks().forEach((track) => track.stop());
    void audio?.close().catch(() => undefined);
  };
  const deliver = (text: string) => {
    if (delivered) return;
    delivered = true;
    release();
    handlers.onFinal(text);
  };
  const fail = (message: string) => {
    release();
    handlers.onError(message);
    deliver('');
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(watch);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  };
  const transcribe = async () => {
    release();
    const sound = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' });
    // Nothing said (hands-free that heard only silence): nothing to send.
    if (!spoke || sound.size === 0) return deliver('');
    handlers.onInterim(t('Transcription…'));
    try {
      deliver(await api.transcribe(sound));
    } catch (err) {
      fail(t('Whisper : {message}', { message: err instanceof Error ? err.message : String(err) }));
    }
  };

  navigator.mediaDevices
    .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    .then((s) => {
      stream = s;
      // Released before the microphone opened: the sentence is empty.
      if (stopped) return deliver('');
      recorder = new MediaRecorder(s);
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => void transcribe();
      recorder.start();
      // How loud the microphone is, to know when the person speaks and when the room is silent.
      audio = new AudioContext();
      const analyser = audio.createAnalyser();
      analyser.fftSize = 1024;
      audio.createMediaStreamSource(s).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      watch = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const v of samples) sum += v * v;
        const now = Date.now();
        if (Math.sqrt(sum / samples.length) > VOICE_LEVEL) {
          spoke = true;
          lastVoice = now;
        }
        if (now - startedAt > MAX_RECORDING_MS) return stop();
        if (!untilSilence) return;
        if (spoke ? now - lastVoice > SILENCE_MS : now - startedAt > NO_WORDS_MS) stop();
      }, 100);
    })
    .catch((err: unknown) => {
      const name = err instanceof DOMException ? err.name : '';
      fail(
        name === 'NotAllowedError'
          ? t('Micro refusé : autorisez-le dans le navigateur.')
          : name === 'NotFoundError'
            ? t('Aucun micro trouvé.')
            : t('Micro : {message}', { message: err instanceof Error ? err.message : String(err) }),
      );
    });

  return {
    stop,
    untilSilence: () => {
      untilSilence = true;
    },
  };
}

/** « Dis Polyagent » has the microphone open now. */
let waiting = false;
/** When it last heard someone's words, whatever they were. */
let wordsAt = 0;
/** After a word, how long someone is held to be still speaking. */
const TALKING_MS = 3000;

/** Whether the microphone waits for « Dis Polyagent »: what the page plays may cover it. */
export const awaitsWakeWord = () => waiting;
/** Whether it has just heard words: the rest of the sentence is coming. */
export const hearsWords = () => waiting && Date.now() - wordsAt < TALKING_MS;

/** How long the words after the wake word (or an expected « oui ») are awaited. */
const ARMED_MS = 8000;
/** Pause before listening again once the browser closed its recognition. */
const RESTART_MS = 300;
/** Recognition that ended sooner than this failed to start (no network, microphone busy…). */
const SHORT_SESSION_MS = 2000;

export interface WakeListener {
  /** Stops listening for a while (push-to-talk needs the microphone); resolves once stopped. */
  pause: () => Promise<void>;
  resume: () => void;
  /** Takes the next short sentence as the command, without the wake word (« oui », « non »). */
  expectAnswer: () => void;
  close: () => void;
}

/**
 * Listens all the time and hands over what is said after « Dis Polyagent ». The words around it
 * are ignored, and so is what the IDE reads aloud. The browser ends its recognition now and then
 * (silence, network): it is started again, less and less often if it keeps failing.
 */
export function listenForWakeWord(handlers: {
  /** The command, once its words are final. */
  onCommand: (text: string) => void;
  /** The wake word was heard: the words of the command as they come, then `undefined` once over. */
  onHeard: (text: string | undefined) => void;
  /** `fatal`: listening stopped for good (microphone refused or missing). */
  onError: (message: string, fatal: boolean) => void;
}): WakeListener | undefined {
  const Recognition = recognitionClass();
  if (!Recognition) return undefined;
  let recognition: Recognition | undefined;
  let closed = false;
  let paused = false;
  let startedAt = 0;
  let delay = RESTART_MS;
  let restart: ReturnType<typeof setTimeout> | undefined;
  let ended: (() => void) | undefined;
  // After the wake word alone, or when a « oui » is expected: the next sentence is the command.
  let armed: 'wake' | 'answer' | undefined;
  let disarm: ReturnType<typeof setTimeout> | undefined;

  const arm = (kind: 'wake' | 'answer') => {
    armed = kind;
    clearTimeout(disarm);
    disarm = setTimeout(() => {
      if (armed === 'wake') handlers.onHeard(undefined);
      armed = undefined;
    }, ARMED_MS);
  };
  const command = (text: string) => {
    armed = undefined;
    clearTimeout(disarm);
    handlers.onCommand(text);
  };

  const begin = () => {
    if (closed || paused || recognition) return;
    const r = new Recognition();
    r.lang = locale;
    r.interimResults = true;
    r.continuous = true;
    r.onresult = (event) => {
      wordsAt = Date.now();
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0].transcript.trim();
        const said = afterWakeWord(text);
        if (said !== undefined) {
          // The person speaks to the IDE: stop reading the last answer.
          stopSpeaking();
          if (!result.isFinal) handlers.onHeard(said);
          else if (said) command(said);
          else {
            arm('wake');
            handlers.onHeard('');
          }
        } else if (armed === 'wake') {
          if (!result.isFinal) handlers.onHeard(text);
          else if (text) command(text);
        } else if (armed === 'answer' && result.isFinal && !hearsItself()) {
          // Only a short answer: anything longer is talk around the computer.
          if (text && text.split(/\s+/).length <= 4) command(text);
        }
      }
    };
    r.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      const fatal = ['not-allowed', 'service-not-allowed', 'audio-capture'].includes(event.error);
      if (fatal) {
        closed = true;
        waiting = false;
      }
      handlers.onError(
        event.error === 'not-allowed' || event.error === 'service-not-allowed'
          ? t('Micro refusé : autorisez-le dans le navigateur.')
          : event.error === 'audio-capture'
            ? t('Aucun micro trouvé.')
            : t('Reconnaissance vocale : {error}', { error: event.error }),
        fatal,
      );
    };
    r.onend = () => {
      // Already replaced: it was stopped and its `end` came late.
      if (recognition !== r) return;
      recognition = undefined;
      ended?.();
      ended = undefined;
      if (closed || paused) return;
      delay = Date.now() - startedAt < SHORT_SESSION_MS ? Math.min(delay * 2, 10_000) : RESTART_MS;
      restart = setTimeout(begin, delay);
    };
    recognition = r;
    startedAt = Date.now();
    try {
      r.start();
    } catch {
      recognition = undefined;
      restart = setTimeout(begin, (delay = Math.min(delay * 2, 10_000)));
    }
  };

  const halt = () => {
    clearTimeout(restart);
    if (!recognition) return Promise.resolve();
    const done = new Promise<void>((resolve) => (ended = resolve));
    recognition.abort();
    // Some browsers never send `end` after `abort()`.
    return Promise.race([done, new Promise<void>((r) => setTimeout(r, 300))]).then(() => {
      recognition = undefined;
      ended = undefined;
    });
  };

  waiting = true;
  begin();
  return {
    pause: () => {
      paused = true;
      waiting = false;
      return halt();
    },
    resume: () => {
      paused = false;
      waiting = !closed;
      delay = RESTART_MS;
      begin();
    },
    expectAnswer: () => arm('answer'),
    close: () => {
      closed = true;
      waiting = false;
      clearTimeout(disarm);
      void halt();
    },
  };
}

/** When the IDE last finished reading aloud. */
let spokeUntil = 0;
/** The sound of the stack's voice being played, if any. */
let playing: HTMLAudioElement | undefined;
/** Whether the stack has a voice of its own (Piper): found once at the start. */
let stackVoice = false;
/** Counts the sentences asked: a new one, or a stop, cancels the one still being made. */
let sentence = 0;

/** Asks the server which voice reads aloud: the stack's (Piper), or else the browser's. */
export async function detectVoice(): Promise<void> {
  try {
    const status = await api.voiceStatus();
    stackVoice = status.speech;
    setWhisper(Boolean(status.listen && status.listen !== 'navigateur'));
  } catch {
    stackVoice = false;
  }
  checkedAt = Date.now();
}

/** When the voice was last asked for, and how long an answer holds before asking again. */
let checkedAt = 0;
const RECHECK_MS = 30_000;
/** While the stack's voice is not there (its service still starting), look again sooner. */
const RECHECK_MISSING_MS = 3_000;

/**
 * The voice is asked for when the page opens, but the voice service may not be ready yet (it
 * starts beside Polyagent) or the person may change it in another page: asking again before
 * speaking keeps every reading on the same voice.
 */
async function ensureVoice(): Promise<void> {
  const age = Date.now() - checkedAt;
  if (age > (stackVoice ? RECHECK_MS : RECHECK_MISSING_MS)) await detectVoice();
}

/**
 * Reads a sentence with the voice chosen in the settings and says what went wrong, if anything
 * (a refused key, a service that does not answer): the other readings fall back to the
 * browser's voice silently, a test must not.
 */
export async function testVoice(text: string): Promise<string | undefined> {
  stopSpeaking();
  try {
    if (stackVoice) await speakWithStack(text, sentence);
    else await speakWithBrowser(text);
    return undefined;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

/** Whether what the microphone hears may be the IDE's own voice. */
export function hearsItself(): boolean {
  const speaking = 'speechSynthesis' in window && window.speechSynthesis.speaking;
  return speaking || playing !== undefined || Date.now() - spokeUntil < 1500;
}

/** The voice of the browser: installed voices start at once; an online one can lag. */
function speakWithBrowser(text: string): Promise<void> {
  if (!('speechSynthesis' in window)) return Promise.resolve();
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = locale;
    utterance.rate = 1.15;
    const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith(language));
    const voice = voices.find((v) => v.localService) ?? voices[0];
    if (voice) utterance.voice = voice;
    const done = () => {
      spokeUntil = Date.now();
      resolve();
    };
    utterance.onend = done;
    utterance.onerror = done;
    window.speechSynthesis.speak(utterance);
  });
}

/**
 * One player for every sentence. A phone plays a sound only after a touch on the page; the
 * announcements come by themselves. The player unlocked by the first touch stays allowed.
 */
let player: HTMLAudioElement | undefined;
// Half a second of silence, to unlock the player and the browser's voice with the first touch.
const SILENCE =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

function audioPlayer(): HTMLAudioElement {
  player ??= new Audio();
  return player;
}

/** Unlocks sound at the first touch or key of the page: needed on phones (and Safari). */
export function unlockAudioOnFirstTouch(): void {
  const unlock = () => {
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    const audio = audioPlayer();
    if (!audio.src || audio.paused) {
      audio.src = SILENCE;
      audio.play().catch(() => {});
    }
    if ('speechSynthesis' in window) {
      const silent = new SpeechSynthesisUtterance(' ');
      silent.volume = 0;
      window.speechSynthesis.speak(silent);
    }
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
}

/** The voice of the stack: the server makes the sound, this plays it. */
async function speakWithStack(text: string, mine: number): Promise<void> {
  const blob = await api.speakAudio(text);
  if (mine !== sentence) return;
  const url = URL.createObjectURL(blob);
  const audio = audioPlayer();
  audio.src = url;
  playing = audio;
  await new Promise<void>((resolve, reject) => {
    audio.onended = () => resolve();
    audio.onerror = () => reject(new Error(t('lecture impossible')));
    audio.onpause = () => resolve();
    audio
      .play()
      .catch((err: unknown) =>
        reject(
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? new Error(t('son bloqué par le navigateur : touchez la page une fois'))
            : err,
        ),
      );
  }).finally(() => {
    audio.onended = audio.onerror = audio.onpause = null;
    if (playing === audio) playing = undefined;
    spokeUntil = Date.now();
    URL.revokeObjectURL(url);
  });
}

/**
 * Reads a text aloud (cancels what was being said), with the voice of the stack when
 * it has one, else the browser's. Resolves when it has been said, or cut short.
 */
export async function speak(text: string): Promise<void> {
  stopSpeaking();
  const mine = sentence;
  await ensureVoice();
  // Another sentence, or a stop, came while the voice was being asked for.
  if (mine !== sentence) return;
  if (stackVoice) {
    try {
      await speakWithStack(text, mine);
      return;
    } catch {
      // The service does not answer: the browser reads it, so nothing is lost.
      if (mine !== sentence) return;
    }
  }
  await speakWithBrowser(text);
}

export function stopSpeaking(): void {
  sentence += 1;
  playing?.pause();
  playing = undefined;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

const WAKE_KEY = 'multi-ide:voice-wake';

/** Whether « Dis Polyagent » was left on: it stays on from one visit to the next. */
export function readWakeSetting(): boolean {
  try {
    return localStorage.getItem(WAKE_KEY) === 'on';
  } catch {
    return false;
  }
}

export function saveWakeSetting(on: boolean): void {
  try {
    localStorage.setItem(WAKE_KEY, on ? 'on' : 'off');
  } catch {
    // not persisted
  }
}
