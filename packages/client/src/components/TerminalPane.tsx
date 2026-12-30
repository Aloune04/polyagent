import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { TerminalSocket, type SocketStatus } from '../lib/terminalSocket';
import { useHoverZoom } from '../lib/hoverZoom';
import { mayTakeFocus } from '../lib/typing';
import { choiceOnScreen } from '../lib/aiChoice';
import { copiedText, copyText } from '../lib/copyText';
import { effectiveTheme, terminalTheme } from '../lib/theme';
import { FullIcon, NormalIcon } from './Icons';
import { MessageBox } from './MessageBox';
import { t } from '../lib/i18n';

/**
 * The keys a phone keyboard lacks, for the AI in the terminal: Tab accepts its suggestion,
 * Maj+Tab changes its mode, Échap interrupts, the arrows pick in a menu. Each sends what the PC
 * keyboard sends.
 */
const PHONE_KEYS: { label: string; title: string; data: string }[] = [
  { label: 'Tab', title: t('Tab : accepter la proposition'), data: '\t' },
  { label: '⇧Tab', title: t('Maj+Tab : changer de mode'), data: '\x1b[Z' },
  { label: t('Échap'), title: t('Échap : interrompre, annuler'), data: '\x1b' },
  { label: '↑', title: t('Flèche haut'), data: '\x1b[A' },
  { label: '↓', title: t('Flèche bas'), data: '\x1b[B' },
  { label: '←', title: t('Flèche gauche'), data: '\x1b[D' },
  { label: '→', title: t('Flèche droite'), data: '\x1b[C' },
  { label: '⏎', title: t('Entrée : valider'), data: '\r' },
  { label: 'Ctrl+C', title: t('Ctrl+C : arrêter'), data: '\x03' },
];

/**
 * Scrolling a terminal with the finger: xterm.js only follows the mouse wheel. A vertical drag
 * moves through the history (the director's conversation); in a full-screen program (alternate
 * screen) it becomes the wheel, which the program reads as it reads the mouse's.
 */
export function touchScroll(element: HTMLElement, term: Terminal): () => void {
  let lastY: number | undefined;
  let rest = 0;
  const lineHeight = () => element.clientHeight / Math.max(1, term.rows);
  const start = (e: TouchEvent) => {
    lastY = e.touches.length === 1 ? e.touches[0].clientY : undefined;
    rest = 0;
  };
  const move = (e: TouchEvent) => {
    if (lastY === undefined || e.touches.length !== 1) return;
    const y = e.touches[0].clientY;
    rest += lastY - y;
    lastY = y;
    const lines = Math.trunc(rest / lineHeight());
    if (lines === 0) return;
    rest -= lines * lineHeight();
    e.preventDefault();
    if (term.buffer.active.type === 'normal') {
      term.scrollLines(lines);
      return;
    }
    const target = term.element?.querySelector('.xterm-screen') ?? term.element;
    target?.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: lines * lineHeight(),
        deltaMode: WheelEvent.DOM_DELTA_PIXEL,
        bubbles: true,
        cancelable: true,
      }),
    );
  };
  const end = () => {
    lastY = undefined;
  };
  element.addEventListener('touchstart', start, { passive: true });
  element.addEventListener('touchmove', move, { passive: false });
  element.addEventListener('touchend', end, { passive: true });
  element.addEventListener('touchcancel', end, { passive: true });
  return () => {
    element.removeEventListener('touchstart', start);
    element.removeEventListener('touchmove', move);
    element.removeEventListener('touchend', end);
    element.removeEventListener('touchcancel', end);
  };
}

/** A screen touched with the finger, without a mouse: a phone or a tablet. */
const TOUCH = '(hover: none) and (pointer: coarse)';

function useTouch(): boolean {
  const [touch] = useState(() => window.matchMedia?.(TOUCH).matches ?? false);
  return touch;
}

const FONT_SIZE = 13;
const FULL_FONT_SIZE = 15;
const MAX_ZOOM_FONT_SIZE = 24;
const MIN_FONT_SIZE = 5;
/** A page being laid out goes through several sizes: only the last one reaches the AI. */
const RESIZE_SETTLE_MS = 80;

/**
 * The largest letters, up to `max`, that show the terminal whole in its box. Zoomed, they grow and
 * the terminal keeps its columns and rows: a new size would make the AI redraw its whole
 * conversation each time the mouse comes and goes (ADR-0082). They shrink when another page, larger,
 * has given its size to the terminal (ADR-0095).
 */
function fitLetters(term: Terminal, fit: FitAddon, max: number): void {
  for (let size = max; size >= MIN_FONT_SIZE; size--) {
    term.options.fontSize = size;
    const room = fit.proposeDimensions();
    if (room && room.cols >= term.cols && room.rows >= term.rows) return;
  }
}

/** The lines on the screen, as text. */
export function visibleLines(term: Terminal): string[] {
  const { active } = term.buffer;
  return Array.from(
    { length: term.rows },
    (_, i) => active.getLine(active.baseY + i)?.translateToString(true, 0, term.cols) ?? '',
  );
}

/** What the mouse has selected, ready to be pasted elsewhere. */
export function selectedText(term: Terminal, ai: boolean): string {
  const range = term.getSelectionPosition();
  if (!range || !term.hasSelection()) return '';
  const lines = [];
  for (let y = range.start.y; y <= range.end.y; y++) {
    const line = term.buffer.active.getLine(y);
    if (!line) continue;
    const from = y === range.start.y ? range.start.x : 0;
    const to = y === range.end.y ? range.end.x : term.cols;
    lines.push({
      full: line.translateToString(true, 0, term.cols).trimEnd(),
      text: line.translateToString(false, from, to),
      wrapped: line.isWrapped,
    });
  }
  return copiedText(lines, term.cols, ai);
}

const MAC = /Mac/.test(navigator.platform);

/**
 * An AI on the whole screen asks for the mouse: selecting would then need Maj, which nobody
 * guesses, and the first move would undo it. Here the left button always selects, and what is
 * selected is copied at once (ADR-0098). The wheel still goes to the AI.
 */
function mouseSelects(element: HTMLElement, term: Terminal, onSelected: () => void): () => void {
  let pressed = false;
  const down = (e: globalThis.MouseEvent) => {
    if (e.button !== 0) return;
    pressed = true;
    if (term.modes.mouseTrackingMode === 'none') return;
    // The key with which xterm.js takes the mouse back from the program.
    Object.defineProperty(e, MAC ? 'altKey' : 'shiftKey', { value: true });
  };
  const move = (e: globalThis.MouseEvent) => {
    // Told to the AI, a move counts as something typed, which clears the selection.
    if (e.buttons === 0 && term.hasSelection()) e.stopPropagation();
  };
  const up = () => {
    if (!pressed) return;
    pressed = false;
    // Once xterm.js has ended its selection.
    setTimeout(onSelected);
  };
  element.addEventListener('mousedown', down, true);
  element.addEventListener('mousemove', move, true);
  window.addEventListener('mouseup', up);
  return () => {
    element.removeEventListener('mousedown', down, true);
    element.removeEventListener('mousemove', move, true);
    window.removeEventListener('mouseup', up);
  };
}

/** How long « Copié » shows. */
const COPIED_MS = 1500;

const STATUS_LABEL: Record<SocketStatus, string> = {
  connecting: t('Connexion…'),
  connected: t('Connecté'),
  exited: t('Terminé'),
  error: t('Erreur'),
};

interface Props {
  terminalId: string;
  title: string;
  onClose: () => void;
  closeLabel?: string;
  /** Extra header content (branch, build status…) shown instead of the connection status. */
  badges?: ReactNode;
  /** Content under the terminal (agent toolbar). */
  footer?: ReactNode;
  /** Shown in place of the terminal, when there is none (an agent asleep). */
  placeholder?: ReactNode;
  /** For an AI: writes in a message box under the terminal, whose draft is kept by this name. */
  messageBox?: string;
  /** The server saw the AI wait for a choice in a menu. */
  choosing?: boolean;
  testId?: string;
}

export function TerminalPane({
  terminalId,
  title,
  onClose,
  closeLabel,
  badges,
  footer,
  placeholder,
  messageBox,
  choosing = false,
  testId = 'terminal-pane',
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal>(undefined);
  const socketRef = useRef<TerminalSocket>(undefined);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const touch = useTouch();
  /** Where the person writes: the message box, or the terminal itself when it has none. */
  const focusWriting = useCallback(() => {
    if (boxRef.current) boxRef.current.focus();
    else termRef.current?.focus();
  }, []);
  // The mouse resting on a terminal is enough to write in it, without a click.
  const takeFocus = useCallback(() => {
    if (paneRef.current?.contains(document.activeElement)) return true;
    if (!mayTakeFocus(paneRef.current)) return false;
    focusWriting();
    return true;
  }, [focusWriting]);
  const { zoomRect, onMouseEnter, onMouseLeave } = useHoverZoom(slotRef, takeFocus);
  // Whole page, under the top bar, until the button puts it back. Not Échap: the AI uses it.
  const [full, setFull] = useState(false);
  const zoomed = !full && zoomRect !== undefined;
  const zoomedRef = useRef(false);
  const fullRef = useRef(false);
  /** What the screen says: a menu to answer, the AI's own input line, or neither. */
  const [screen, setScreen] = useState<'choice' | 'line'>();
  const boxed = Boolean(messageBox) && !placeholder;
  const [status, setStatus] = useState<SocketStatus>('connecting');
  const [detail, setDetail] = useState<string>();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const term = new Terminal({
      cursorBlink: true,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: FONT_SIZE,
      theme: terminalTheme(effectiveTheme()),
      macOptionClickForcesSelection: true,
      // With a message box, the only cursor is the one of the box.
      ...(boxed ? { cursorInactiveStyle: 'none' as const } : {}),
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    termRef.current = term;
    // The terminal's colors follow the theme (ADR-0054).
    const onTheme = () => {
      term.options.theme = terminalTheme(effectiveTheme());
    };
    window.addEventListener('polyagent:theme', onTheme);

    // Keys always go to the message box, even once the mouse has selected text in the terminal.
    if (boxed) {
      term.attachCustomKeyEventHandler((e) => {
        if (e.type === 'keydown') boxRef.current?.focus();
        return false;
      });
      term.onWriteParsed(() => setScreen(choiceOnScreen(visibleLines(term))));
    }

    // The size of the page is given only once the terminal is drawn at the size it had.
    let drawn = false;
    const socket = new TerminalSocket(terminalId, {
      onState: (state) => {
        if (!state.reflow) term.options.windowsPty = { backend: 'conpty', buildNumber: 19000 };
        term.resize(state.cols, state.rows);
        term.write(state.data, () => {
          if (termRef.current !== term) return;
          drawn = true;
          claim();
        });
      },
      onSize: (cols, rows) => {
        // In order with the output: what comes next is drawn for this size.
        term.write('', () => {
          if (termRef.current !== term) return;
          term.resize(cols, rows);
          draw();
        });
      },
      onOutput: (data) => term.write(data),
      onStatus: (next, text) => {
        setStatus(next);
        setDetail(text);
      },
    });
    socketRef.current = socket;
    const input = term.onData((data) => socket.send({ type: 'input', data }));

    const visible = () => Boolean(drawn && container.clientWidth && container.clientHeight);
    const letters = () => (fullRef.current ? FULL_FONT_SIZE : FONT_SIZE);
    /** Shows the terminal whole at the size it has, whoever chose it. */
    const draw = () => {
      if (visible()) fitLetters(term, fit, zoomedRef.current ? MAX_ZOOM_FONT_SIZE : letters());
    };
    /**
     * Asks for the size of this page. The terminal only takes it here once the server has told it
     * to every page: drawn at two sizes, the AI's screen is cut in two (ADR-0095).
     */
    const claim = () => {
      if (!visible() || zoomedRef.current || document.hidden) return;
      term.options.fontSize = letters();
      const room = fit.proposeDimensions();
      if (room) socket.send({ type: 'resize', cols: room.cols, rows: room.rows });
      draw();
    };
    let settle: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(() => {
      draw();
      clearTimeout(settle);
      settle = setTimeout(claim, RESIZE_SETTLE_MS);
    });
    observer.observe(container);
    // Coming back to this page, or writing here: the terminal takes its size again.
    const pane = paneRef.current;
    pane?.addEventListener('focusin', claim);
    window.addEventListener('focus', claim);
    document.addEventListener('visibilitychange', claim);
    const stopTouchScroll = touchScroll(container, term);
    const stopSelecting = mouseSelects(container, term, () => {
      if (termRef.current !== term) return;
      const text = selectedText(term, boxed);
      if (text.trim()) void copyText(text).then((done) => done && setCopied(true));
    });
    // Pasted on the terminal (its menu, the right button): it goes where the person writes.
    const paste = (e: ClipboardEvent) => {
      const box = boxRef.current;
      const text = e.clipboardData?.getData('text/plain');
      if (!box || !text) return;
      e.preventDefault();
      e.stopPropagation();
      box.focus();
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', text);
      const again = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
      // The box may refuse it: an AI that waits for a choice.
      if (box.dispatchEvent(again)) document.execCommand('insertText', false, text);
    };
    container.addEventListener('paste', paste, true);

    return () => {
      window.removeEventListener('polyagent:theme', onTheme);
      observer.disconnect();
      clearTimeout(settle);
      pane?.removeEventListener('focusin', claim);
      window.removeEventListener('focus', claim);
      document.removeEventListener('visibilitychange', claim);
      stopTouchScroll();
      stopSelecting();
      container.removeEventListener('paste', paste, true);
      input.dispose();
      socket.close();
      socketRef.current = undefined;
      term.dispose();
      termRef.current = undefined;
    };
  }, [terminalId, boxed]);

  // Before the page is laid out again: the resize observer then sizes the letters or the terminal.
  useLayoutEffect(() => {
    zoomedRef.current = zoomed;
    fullRef.current = full;
  }, [zoomed, full]);

  // On the whole page, ready to write; on a phone, the keyboard would cover it.
  useEffect(() => {
    if (full && !touch) focusWriting();
  }, [full, touch, focusWriting]);

  // A click anywhere on the window of the terminal, except on what is there to be clicked.
  const onClick = (e: MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, textarea, a, label, summary, pre, .key-bar')) {
      if (!target.closest('.xterm')) return;
    }
    if (touch && !target.closest('.pane-body')) return;
    focusWriting();
  };

  return (
    <div
      className="pane-slot"
      ref={slotRef}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <section
        ref={paneRef}
        onClick={onClick}
        className={`pane ${zoomed ? 'pane-zoomed' : ''} ${full ? 'pane-full' : ''}`}
        data-testid={testId}
        data-status={status}
        data-zoomed={zoomed}
        data-full={full}
        style={zoomed ? zoomRect : undefined}
      >
        <header className="pane-header">
          <span className={`dot dot-${status}`} title={detail ?? STATUS_LABEL[status]} />
          <span className="pane-title">{title}</span>
          {badges ?? <span className="pane-status">{STATUS_LABEL[status]}</span>}
          <button
            className="icon-only pane-full-button"
            data-testid="pane-full"
            aria-pressed={full}
            aria-label={
              full
                ? t('Remettre {title} dans la grille', { title })
                : t('Afficher {title} en plein écran', { title })
            }
            title={full ? t('Remettre dans la grille') : t('Plein écran')}
            onClick={() => setFull((f) => !f)}
          >
            {full ? <NormalIcon /> : <FullIcon />}
          </button>
          {/* In full screen, the cross closes the full screen: deleting an agent from there
              surprised the person, who looked for a way back to the grid. */}
          <button
            className="icon-button"
            data-testid="pane-close"
            aria-label={
              full ? t('Quitter le plein écran') : (closeLabel ?? t('Fermer {title}', { title }))
            }
            title={
              full ? t('Quitter le plein écran') : (closeLabel ?? t('Fermer {title}', { title }))
            }
            onClick={full ? () => setFull(false) : onClose}
          >
            ×
          </button>
        </header>
        {placeholder ?? <div className="pane-body" ref={containerRef} />}
        {copied && (
          <span className="pane-copied" role="status" data-testid="pane-copied">
            {t('Copié')}
          </span>
        )}
        {touch && !placeholder && (
          <div className="key-bar" role="toolbar" aria-label={t('Touches')} data-testid="key-bar">
            {PHONE_KEYS.map((key) => (
              <button
                key={key.label}
                type="button"
                title={key.title}
                aria-label={key.title}
                // The terminal keeps the focus, so the phone keyboard stays open.
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  socketRef.current?.send({ type: 'input', data: key.data });
                  focusWriting();
                }}
              >
                {key.label}
              </button>
            ))}
          </div>
        )}
        {boxed && messageBox && (
          <MessageBox
            // Another agent in the same place has its own draft.
            key={messageBox}
            draftKey={messageBox}
            inputRef={boxRef}
            term={() => termRef.current}
            send={(data) => socketRef.current?.send({ type: 'input', data }) ?? false}
            choosing={screen === 'choice' || (screen === undefined && choosing)}
          />
        )}
        {footer}
      </section>
    </div>
  );
}
