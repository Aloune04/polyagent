import { useEffect, useRef, useState } from 'react';
import type { VoiceResponse } from '@multi-ide/shared';
import { t } from '../lib/i18n';
import { api } from '../lib/api';
import {
  holdAnnouncements,
  registerAnswerer,
  setAnnouncementsEnabled,
  setListenAfterAnswers,
  useAnnouncementsEnabled,
  useListenAfterAnswers,
  type AnswerTarget,
} from '../lib/announce';
import {
  listen,
  listenForWakeWord,
  speak,
  speechRecognitionSupported,
  stopSpeaking,
  useWhisper,
  wakeWordSupported,
  type Listener,
  type WakeListener,
} from '../lib/speech';

const SPEAK_KEY = 'multi-ide:voice-speak';
/** A press shorter than this is a tap: listen hands-free until the person is silent. */
const TAP_MS = 350;

interface Exchange {
  id: number;
  said: string;
  response?: VoiceResponse;
  error?: string;
}

interface Props {
  open: boolean;
  /** Agent shown in the panel: used when a command names no agent. */
  agentId?: string;
  /** Listen all the time for « Dis Polyagent ». */
  wake: boolean;
  onWakeChange: (on: boolean) => void;
  onFocus: (focus: NonNullable<VoiceResponse['focus']>) => void;
  /** « Ouvre le fichier … » (ADR-0047): the file to show in the file explorer. */
  onOpenFile: (file: string) => void;
  onOpen: () => void;
  onClose: () => void;
}

function readSpeakSetting(): boolean {
  try {
    return localStorage.getItem(SPEAK_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Where the space bar types a space instead of starting to listen. */
function typesText(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return (
    target.closest(
      'input:not([type=checkbox]):not([type=radio]):not([type=button]), textarea, select, .xterm, .monaco-editor, [role=dialog]',
    ) !== null
  );
}

/**
 * Voice commands, three ways to speak: tap the button and talk (it sends once you are silent)
 * or hold it, hold the space bar, or say « Dis Polyagent… » when that is turned on. Typing works
 * too. The transcript and the answer are shown, and the answer is read aloud. Risky actions wait
 * for a « oui ». The panel stays mounted while closed so the space bar and the wake word work.
 */
export function VoicePanel({
  open,
  agentId,
  wake,
  onWakeChange,
  onFocus,
  onOpenFile,
  onOpen,
  onClose,
}: Props) {
  // Re-rendered when Whisper is chosen or dropped in the settings (ADR-0070).
  useWhisper();
  const supported = speechRecognitionSupported();
  // « Dis Polyagent » needs the browser's recognition, even when Whisper hears the sentences.
  const wakeSupported = wakeWordSupported();
  // How the current sentence ends: on release (hold) or on silence (auto).
  const [mode, setMode] = useState<'hold' | 'auto'>();
  const [interim, setInterim] = useState('');
  // Words heard after « Dis Polyagent », until the command is sent.
  const [wakeHeard, setWakeHeard] = useState<string>();
  const [history, setHistory] = useState<Exchange[]>([]);
  const [text, setText] = useState('');
  const [speakAnswers, setSpeakAnswers] = useState(readSpeakSetting);
  const announcements = useAnnouncementsEnabled();
  const listenAfter = useListenAfterAnswers();
  const [micError, setMicError] = useState<string>();
  const listener = useRef<Listener>(undefined);
  const wakeListener = useRef<WakeListener>(undefined);
  const starting = useRef(false);
  // What a release or a tap asked for while the microphone was still starting.
  const pending = useRef<'auto' | 'stop'>(undefined);
  const press = useRef({ at: 0, sends: false });
  // Who the sentence being heard answers (after a spoken question), and how to say it was heard.
  const answerFor = useRef<(AnswerTarget & { resolve: () => void }) | undefined>(undefined);
  const counter = useRef(0);
  const logRef = useRef<HTMLDivElement>(null);
  const listening = mode !== undefined;
  // Bubble, panel or large: the panel never has to stay over the page (a phone).
  const [size, setSize] = useState<VoiceSize>(readVoiceSize);
  const resize = (next: VoiceSize) => {
    setSize(next);
    saveVoiceSize(next);
  };

  const last = history.at(-1);
  const waiting = last?.response?.confirmation;

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [history, interim, wakeHeard]);

  const send = async (said: string) => {
    const clean = said.trim();
    if (!clean) return;
    const id = ++counter.current;
    setHistory((h) => [...h.slice(-19), { id, said: clean }]);
    try {
      const response = await api.voice({ text: clean, agentId });
      setHistory((h) => h.map((e) => (e.id === id ? { ...e, response } : e)));
      // The directeur answers in its own words, aloud (ADR-0071).
      if (speakAnswers && !response.silent) void speak(response.reply);
      if (response.focus) onFocus(response.focus);
      if (response.file) onOpenFile(response.file);
      // « Tu confirmes ? »: a plain « oui » will do, without the wake word.
      if (response.confirmation) wakeListener.current?.expectAnswer();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setHistory((h) => h.map((e) => (e.id === id ? { ...e, error: message } : e)));
    }
  };

  /** What the person said after a question: it goes to the agent that asked it. */
  const answerAgent = async (target: AnswerTarget, said: string) => {
    const id = ++counter.current;
    setHistory((h) => [...h.slice(-19), { id, said }]);
    try {
      await (target.project
        ? api.messageIn(target.project, target.agent.id, said)
        : api.message(target.agent.id, said));
      const response: VoiceResponse = {
        intent: 'message',
        ok: true,
        reply: t('Réponse envoyée à {name}.', { name: target.agent.name }),
      };
      setHistory((h) => h.map((e) => (e.id === id ? { ...e, response } : e)));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setHistory((h) => h.map((e) => (e.id === id ? { ...e, error: message } : e)));
    }
  };

  const start = async (how: 'hold' | 'auto') => {
    if (listener.current || starting.current) return;
    starting.current = true;
    pending.current = how === 'auto' ? 'auto' : undefined;
    stopSpeaking();
    // Nothing is announced while the person speaks.
    holdAnnouncements(true);
    setMicError(undefined);
    setInterim('');
    setWakeHeard(undefined);
    // One recognition at a time: the wake word waits while this sentence is heard.
    await wakeListener.current?.pause();
    starting.current = false;
    const current = listen({
      onInterim: setInterim,
      onFinal: (said) => {
        listener.current = undefined;
        setMode(undefined);
        setInterim('');
        holdAnnouncements(false);
        wakeListener.current?.resume();
        const target = answerFor.current;
        answerFor.current = undefined;
        if (said) void (target ? answerAgent(target, said) : send(said));
        target?.resolve();
      },
      onError: (message) => {
        setMicError(message);
        holdAnnouncements(false);
        answerFor.current?.resolve();
        answerFor.current = undefined;
      },
    });
    listener.current = current;
    if (!current) {
      wakeListener.current?.resume();
      holdAnnouncements(false);
      answerFor.current?.resolve();
      answerFor.current = undefined;
      return;
    }
    // Read again: a release or a tap may have changed it during the wait above.
    const then = pending.current as 'auto' | 'stop' | undefined;
    pending.current = undefined;
    setMode(then === 'auto' ? 'auto' : 'hold');
    if (then === 'auto') current.untilSilence();
    if (then === 'stop') current.stop();
  };

  const stop = () => {
    if (listener.current) listener.current.stop();
    else if (starting.current) pending.current = 'stop';
  };

  const handsFree = () => {
    setMode('auto');
    if (listener.current) listener.current.untilSilence();
    else if (starting.current) pending.current = 'auto';
  };

  // The handlers below outlive a render: they call the latest functions.
  const latest = useRef({ send, start, stop, onOpen, onWakeChange });
  useEffect(() => {
    latest.current = { send, start, stop, onOpen, onWakeChange };
  });

  // After a question said aloud, the microphone opens for the answer, panel shown.
  useEffect(
    () =>
      registerAnswerer(
        (target) =>
          new Promise<void>((resolve) => {
            if (!supported || listener.current || starting.current) return resolve();
            answerFor.current = { ...target, resolve };
            latest.current.onOpen();
            void latest.current.start('auto');
          }),
      ),
    [supported],
  );

  // Closing the panel ends the sentence being heard.
  useEffect(() => {
    if (!open) listener.current?.stop();
  }, [open]);

  useEffect(() => () => listener.current?.stop(), []);

  // Hold the space bar to talk, anywhere text is not being typed.
  useEffect(() => {
    if (!supported) return;
    let held = false;
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.ctrlKey || e.altKey || e.metaKey || typesText(e.target)) return;
      e.preventDefault();
      if (e.repeat || held) return;
      held = true;
      latest.current.onOpen();
      void latest.current.start('hold');
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || !held) return;
      e.preventDefault();
      held = false;
      latest.current.stop();
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
    };
  }, [supported]);

  // « Dis Polyagent… »: listens all the time while it is turned on.
  useEffect(() => {
    if (!wake || !wakeSupported) return;
    const current = listenForWakeWord({
      onCommand: (said) => {
        setWakeHeard(undefined);
        latest.current.onOpen();
        void latest.current.send(said);
      },
      onHeard: (said) => {
        setWakeHeard(said);
        if (said !== undefined) latest.current.onOpen();
      },
      onError: (message, fatal) => {
        setMicError(message);
        if (fatal) latest.current.onWakeChange(false);
      },
    });
    wakeListener.current = current;
    return () => {
      current?.close();
      wakeListener.current = undefined;
      setWakeHeard(undefined);
    };
  }, [wake, wakeSupported]);

  const toggleSpeak = () => {
    const next = !speakAnswers;
    setSpeakAnswers(next);
    if (!next) stopSpeaking();
    try {
      localStorage.setItem(SPEAK_KEY, next ? 'on' : 'off');
    } catch {
      // not persisted
    }
  };

  return (
    <>
      {open && size === 'bulle' && (
        <button
          type="button"
          className={`voice-bubble ${listening || wakeHeard !== undefined ? 'listening' : ''} ${wake ? 'awake' : ''}`}
          data-testid="voice-bubble"
          aria-label={t('Ouvrir la commande vocale')}
          title={
            listening
              ? interim || t('J’écoute…')
              : t('Commande vocale : touchez pour ouvrir le volet')
          }
          onClick={() => resize('volet')}
        >
          <MicIcon />
        </button>
      )}
      <section
        className={`voice-panel voice-${size}`}
        data-testid="voice-panel"
        data-size={size}
        aria-label={t('Commande vocale')}
        hidden={!open || size === 'bulle'}
      >
        <header className="voice-header">
          <strong>{t('Commande vocale')}</strong>
          <div className="voice-options">
            <label
              className="toggle"
              title={t(
                'Le micro écoute en permanence : dites « Dis Polyagent » puis votre phrase, sans toucher au clavier. Demande Chrome ou Edge (c’est le navigateur qui entend ces mots, même avec Whisper).',
              )}
            >
              <input
                type="checkbox"
                checked={wake}
                disabled={!wakeSupported}
                onChange={() => onWakeChange(!wake)}
              />
              {t('« Dis Polyagent »')}
              <span className="info-mark" aria-hidden="true">
                ⓘ
              </span>
            </label>
            <label
              className="toggle"
              title={t(
                'Lit à voix haute la réponse à ce que vous venez de dire ou d’écrire ici. Décochée : la réponse s’affiche seulement.',
              )}
            >
              <input type="checkbox" checked={speakAnswers} onChange={toggleSpeak} />
              {t('Réponse parlée')}
              <span className="info-mark" aria-hidden="true">
                ⓘ
              </span>
            </label>
            <label
              className="toggle"
              title={t(
                'Polyagent parle de lui-même, sans que vous ayez rien demandé : fin de travail d’un agent, rapport d’un chef, question du directeur. Les réponses du directeur à ce que vous venez de lui dire sont lues même quand c’est décoché.',
              )}
            >
              <input
                type="checkbox"
                data-testid="voice-announce"
                checked={announcements}
                onChange={() => setAnnouncementsEnabled(!announcements)}
              />
              {t('Annonces vocales')}{' '}
              <span className="info-mark" aria-hidden="true">
                ⓘ
              </span>
            </label>
            <label
              className="toggle"
              title={t(
                'Quand le directeur ou un chef vous pose une question à voix haute, le micro s’ouvre tout seul pour votre réponse, qui lui est envoyée. Après que vous avez parlé au directeur, ses questions ouvrent le micro même quand c’est décoché.',
              )}
            >
              <input
                type="checkbox"
                data-testid="voice-listen-after"
                checked={listenAfter}
                disabled={!supported}
                onChange={() => setListenAfterAnswers(!listenAfter)}
              />
              {t('Écouter ma réponse')}
              <span className="info-mark" aria-hidden="true">
                ⓘ
              </span>
            </label>
          </div>
          <div className="voice-size-buttons">
            <button
              type="button"
              className="icon-button"
              data-testid="voice-to-bubble"
              aria-label={t('Réduire la commande vocale en bulle')}
              title={t('Réduire en bulle : le micro et les annonces continuent')}
              onClick={() => resize('bulle')}
            >
              –
            </button>
            <button
              type="button"
              className="icon-button"
              data-testid="voice-grow"
              aria-label={
                size === 'grand' ? t('Rétablir la taille du volet') : t('Agrandir le volet')
              }
              title={size === 'grand' ? t('Rétablir') : t('Agrandir')}
              onClick={() => resize(size === 'grand' ? 'volet' : 'grand')}
            >
              {size === 'grand' ? '❐' : '□'}
            </button>
            <button
              className="icon-button"
              aria-label={t('Fermer la commande vocale')}
              onClick={onClose}
            >
              ×
            </button>
          </div>
        </header>
        <div className="voice-log" ref={logRef} data-testid="voice-log">
          {history.length === 0 && !listening && wakeHeard === undefined && (
            <p className="hint">
              {t(
                'Touchez « Parler » et parlez : la phrase part quand vous vous taisez. Au clavier, maintenez la barre d’espace. Ce que vous dites va au directeur, qui vous répond à voix haute ; sans directeur, ou en commençant par « commande », ce sont les commandes rapides (« où en est l’agent 1 ? », « aide » pour la liste).',
              )}
            </p>
          )}
          {history.map((e) => (
            <div key={e.id} className="voice-exchange">
              <p className="voice-said" data-testid="voice-said">
                {e.said}
              </p>
              {e.response ? (
                <p
                  className={`voice-reply ${e.response.confirmation ? 'voice-ask' : ''} ${e.response.ok ? '' : 'voice-ko'}`}
                  data-testid="voice-reply"
                  data-intent={e.response.intent}
                >
                  {e.response.reply}
                </p>
              ) : e.error ? (
                <p className="voice-reply voice-ko">{e.error}</p>
              ) : (
                <p className="voice-reply hint">…</p>
              )}
            </div>
          ))}
          {(listening || wakeHeard !== undefined) && (
            <p className="voice-said voice-interim" data-testid="voice-interim">
              {(listening ? interim : wakeHeard) || t('J’écoute…')}
            </p>
          )}
        </div>
        {waiting && (
          <div className="voice-confirm" data-testid="voice-confirm">
            <span>{t('Dites « oui » ou « non »')}</span>
            <button className="button" onClick={() => void send('oui')}>
              {t('Oui')}
            </button>
            <button className="button-secondary" onClick={() => void send('non')}>
              {t('Non')}
            </button>
          </div>
        )}
        {micError && <p className="form-error voice-error">{micError}</p>}
        <div className="voice-input">
          <button
            className={`voice-mic ${listening ? 'listening' : ''}`}
            disabled={!supported}
            aria-pressed={listening}
            title={
              supported
                ? t(
                    'Touchez et parlez, la phrase part quand vous vous taisez ; ou maintenez et relâchez pour envoyer. Au clavier : maintenez la barre d’espace.',
                  )
                : t(
                    'Reconnaissance vocale indisponible dans ce navigateur (essayez Chrome ou Edge)',
                  )
            }
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              // Already listening: this touch sends the sentence.
              press.current = { at: Date.now(), sends: listening };
              if (listening) stop();
              else void start('hold');
            }}
            onPointerUp={() => {
              if (press.current.sends) return;
              if (Date.now() - press.current.at < TAP_MS) handsFree();
              else stop();
            }}
            onPointerCancel={stop}
            onContextMenu={(e) => e.preventDefault()}
          >
            {mode === 'auto'
              ? t('Touchez pour envoyer')
              : mode === 'hold'
                ? t('Relâchez pour envoyer')
                : t('Parler')}
          </button>
          <form
            className="voice-text"
            onSubmit={(e) => {
              e.preventDefault();
              void send(text);
              setText('');
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('ou écrivez une commande')}
              aria-label={t('Commande écrite')}
            />
          </form>
        </div>
        {!supported && (
          <p className="hint voice-error">
            {t(
              'Ce navigateur ne reconnaît pas la voix : écrivez la commande, utilisez Chrome ou Edge, ou choisissez Whisper dans Réglages > Voix.',
            )}
          </p>
        )}
      </section>
    </>
  );
}

type VoiceSize = 'bulle' | 'volet' | 'grand';

const SIZE_KEY = 'multi-ide:voice-size';

function readVoiceSize(): VoiceSize {
  try {
    const saved = localStorage.getItem(SIZE_KEY);
    if (saved === 'bulle' || saved === 'volet' || saved === 'grand') return saved;
  } catch {
    // Storage refused: the panel, as before.
  }
  return 'volet';
}

function saveVoiceSize(size: VoiceSize): void {
  try {
    localStorage.setItem(SIZE_KEY, size);
  } catch {
    // Not kept: the next visit opens the panel.
  }
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"
      />
    </svg>
  );
}
