import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import type { Terminal } from '@xterm/xterm';
import { choiceOnScreen } from '../lib/aiChoice';
import { t } from '../lib/i18n';
import { copyText } from '../lib/copyText';
import { selectedText, visibleLines } from './TerminalPane';

/** Between the text and its Enter: an AI reads both at once as a paste (see `typedLine`). */
const ENTER_DELAY_MS = 150;
const PASTE_ENTER_DELAY_MS = 300;
/** A menu that comes up while the person types: what they were typing must not answer it. */
const TYPING_MS = 1000;
const MENU_GUARD_MS = 800;

/** Keys that go to the AI while the box is empty: its menus, its history, its modes. */
const KEYS: Record<string, string> = {
  Enter: '\r',
  Tab: '\t',
  Backspace: '\x7f',
  Delete: '\x1b[3~',
  PageUp: '\x1b[5~',
  PageDown: '\x1b[6~',
  F1: '\x1bOP',
  F2: '\x1bOQ',
  F3: '\x1bOR',
  F4: '\x1bOS',
};
/** Arrows, Home and End, whose code depends on the mode of the program. */
const CURSOR_KEYS: Record<string, string> = {
  ArrowUp: 'A',
  ArrowDown: 'B',
  ArrowRight: 'C',
  ArrowLeft: 'D',
  Home: 'H',
  End: 'F',
};

const storageKey = (key: string) => `polyagent:brouillon:${key}`;

function readDraft(key: string): string {
  try {
    return sessionStorage.getItem(storageKey(key)) ?? '';
  } catch {
    return '';
  }
}

function saveDraft(key: string, text: string): void {
  try {
    if (text) sessionStorage.setItem(storageKey(key), text);
    else sessionStorage.removeItem(storageKey(key));
  } catch {
    // storage unavailable: the draft lasts as long as the pane
  }
}

interface Props {
  /** The draft is kept in this tab of the browser under this name. */
  draftKey: string;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  term: () => Terminal | undefined;
  /** Sends keys to the terminal; false when it is not connected. */
  send: (data: string) => boolean;
  /** The AI waits for a choice in a menu. */
  choosing: boolean;
}

/**
 * « Bloc de discours »: the one place where the person writes to an AI, under its terminal
 * (ADR-0095). While the AI shows a menu, an empty box hands each key to it; a text already begun
 * stays, and is never sent as an answer.
 */
export function MessageBox({ draftKey, inputRef, term, send, choosing }: Props) {
  const [draft, setDraft] = useState(() => readDraft(draftKey));
  const [answering, setAnswering] = useState(false);
  const [offline, setOffline] = useState(false);
  const lastKeyAt = useRef(0);
  const guardUntil = useRef(0);
  const sending = useRef(Promise.resolve());

  // The menu is gone: the text begun before it comes back.
  if (!choosing && answering) setAnswering(false);
  const direct = choosing && (draft === '' || answering);
  /** A text begun before the menu: it waits, until the person chooses to answer. */
  const held = choosing && !direct;

  useEffect(() => {
    if (!choosing) return;
    guardUntil.current =
      Date.now() - lastKeyAt.current < TYPING_MS ? Date.now() + MENU_GUARD_MS : 0;
  }, [choosing]);

  const write = (text: string) => {
    setDraft(text);
    saveDraft(draftKey, text);
  };
  const key = (data: string) => {
    setOffline(!send(data));
  };
  const guarded = () => Date.now() < guardUntil.current;
  const menuNow = () => {
    const terminal = term();
    return Boolean(terminal && choiceOnScreen(visibleLines(terminal)) === 'choice');
  };

  const submit = () => {
    if (!draft.trim()) return;
    if (choosing || menuNow()) return;
    const paste = term()?.modes.bracketedPasteMode ?? false;
    const text = draft.replace(/\r?\n/g, paste ? '\n' : '\r');
    if (!send(paste ? `\x1b[200~${text}\x1b[201~` : text)) return setOffline(true);
    setOffline(false);
    write('');
    // One message after the other: a second one must not come before the Enter of the first.
    sending.current = sending.current.then(async () => {
      await new Promise((r) => setTimeout(r, paste ? PASTE_ENTER_DELAY_MS : ENTER_DELAY_MS));
      // A menu that came up meanwhile would take this Enter as its answer.
      if (!menuNow()) send('\r');
    });
  };

  const answer = () => {
    setAnswering(true);
    inputRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    const typedJustBefore = guarded();
    lastKeyAt.current = Date.now();
    const terminal = term();
    const pass = (data: string) => {
      e.preventDefault();
      e.stopPropagation();
      if (!typedJustBefore) key(data);
    };
    const letter = e.key.length === 1 ? e.key.toLowerCase() : '';
    const command = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
    if (command && letter === 'c') {
      const { selectionStart, selectionEnd } = e.currentTarget;
      if (selectionStart !== selectionEnd) return;
      if (terminal?.hasSelection()) {
        e.preventDefault();
        void copyText(selectedText(terminal, true));
        terminal.clearSelection();
      } else if (e.ctrlKey) pass('\x03');
      return;
    }
    if (e.key === 'Escape') return pass('\x1b');
    if (e.key === 'Tab' && e.shiftKey) return pass('\x1b[Z');
    if (e.key === 'Enter' && !e.shiftKey && !direct && draft.trim()) {
      e.preventDefault();
      submit();
      return;
    }
    if ((draft !== '' && !direct) || e.shiftKey || e.altKey || e.metaKey) return;
    if (e.ctrlKey) {
      // Left to the page and the browser: select all, paste, cut, undo, redo, find a file, copy.
      if (/^[a-z]$/.test(letter) && !'avxzypc'.includes(letter)) {
        pass(String.fromCharCode(letter.charCodeAt(0) - 96));
      }
      return;
    }
    const cursor = CURSOR_KEYS[e.key];
    if (cursor) pass(`\x1b${terminal?.modes.applicationCursorKeysMode ? 'O' : '['}${cursor}`);
    else if (KEYS[e.key]) pass(KEYS[e.key]);
  };

  // Letters and digits come through here, from any keyboard, a phone's included.
  const onChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    if (!direct) {
      setOffline(false);
      return write(e.target.value);
    }
    if (e.target.value && !guarded()) key(e.target.value);
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!direct) return;
    e.preventDefault();
    // As a paste, which a menu ignores: pasted text never picks an answer.
    if (term()?.modes.bracketedPasteMode) term()?.paste(e.clipboardData.getData('text/plain'));
  };

  const placeholder = direct
    ? t('L’IA attend un choix : flèches, chiffres, Entrée et Échap lui vont directement')
    : window.matchMedia?.('(hover: none)').matches
      ? t('Écrivez ici')
      : t('Écrivez ici : Entrée envoie, Maj+Entrée passe à la ligne');

  const message = offline
    ? t('Terminal non connecté : votre texte est gardé.')
    : held
      ? t('L’IA attend un choix : votre texte n’est pas envoyé.')
      : answering && draft
        ? t('Votre texte est gardé, il revient après le choix.')
        : undefined;

  return (
    <div
      className={`message-box ${held ? 'message-box-held' : ''}`}
      data-testid="message-box"
      data-choosing={direct}
    >
      <div className="message-box-field">
        <textarea
          ref={inputRef}
          rows={1}
          value={direct ? '' : draft}
          aria-label={t('Bloc de discours')}
          placeholder={placeholder}
          onChange={onChange}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          spellCheck={false}
        />
        {message && (
          <p className="message-box-note" role="status" data-testid="message-box-note">
            {message}
          </p>
        )}
        <button
          type="button"
          className="button"
          disabled={direct || !draft.trim()}
          // The field keeps the focus, so the phone keyboard stays open.
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={held ? answer : submit}
        >
          {held ? t('Répondre au choix') : t('Envoyer')}
        </button>
      </div>
    </div>
  );
}
