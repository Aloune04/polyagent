import { type ToggleEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { restoreMusic, setMusic, useMusic } from '../lib/music';
import { NoteIcon } from './Icons';
import { MusicVolume } from './MusicVolume';
import { t } from '../lib/i18n';

const PANEL_ID = 'music-panel';
/** Width of the panel in the styles, and its distance to the button and to the edges. */
const PANEL_WIDTH = 240;
const GAP = 8;

/**
 * The background music the agents play by working (ADR-0083). The note starts it and opens its
 * panel: the volume, and the button that stops it.
 */
export function MusicButton() {
  const { on, players, replay } = useMusic();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(restoreMusic, []);
  const orchestra = players
    .map((p) => t('{name} : {instrument}', { name: p.name, instrument: t(p.instrument) }))
    .join('\n');
  /** Under the note, wherever the top bar shows it. */
  const place = (e: ToggleEvent<HTMLDivElement>) => {
    setOpen(e.newState === 'open');
    if (e.newState !== 'open' || !button.current) return;
    const at = button.current.getBoundingClientRect();
    const left = at.left + at.width / 2 - PANEL_WIDTH / 2;
    e.currentTarget.style.left = `${Math.max(GAP, Math.min(left, innerWidth - PANEL_WIDTH - GAP))}px`;
    e.currentTarget.style.top = `${at.bottom + GAP}px`;
  };
  return (
    <>
      <button
        ref={button}
        className="button-secondary icon-only"
        aria-pressed={on}
        aria-label={t('Musique d’ambiance')}
        data-testid="music-button"
        data-players={players.length}
        title={
          !on
            ? t('Musique d’ambiance : les agents la jouent avec le code qu’ils écrivent')
            : orchestra
              ? `${t('Régler le volume ou couper la musique. Jouent en ce moment :')}\n${orchestra}`
              : t('Régler le volume ou couper la musique. Elle reprend dès qu’un agent travaille')
        }
        // The browser opens and closes the panel, with Escape and a click elsewhere too.
        popoverTarget={PANEL_ID}
        onClick={() => setMusic(true)}
      >
        <NoteIcon />
      </button>
      {createPortal(
        <div
          ref={panel}
          id={PANEL_ID}
          popover="auto"
          // Closed, it stays in the page: a dialog there would hold Escape and the keyboard of the
          // terminals (lib/typing.ts).
          role={open ? 'dialog' : undefined}
          aria-label={t('Musique d’ambiance')}
          className="music-panel"
          data-testid="music-panel"
          onBeforeToggle={place}
        >
          <MusicVolume />
          {/* Else the silence looks like a fault. */}
          {players.length === 0 && !replay && (
            <span className="hint" role="status">
              {t('Aucun agent ne travaille : la musique reprendra avec eux.')}
            </span>
          )}
          <button
            type="button"
            className="button-secondary"
            onClick={() => {
              setMusic(false);
              panel.current?.hidePopover();
            }}
          >
            {t('Couper la musique')}
          </button>
        </div>,
        document.body,
      )}
    </>
  );
}
