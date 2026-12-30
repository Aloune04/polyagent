import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { pauseReplay, startReplay, stopReplay, useMusic } from '../lib/music';
import { NoteReplayIcon } from './Icons';
import { MusicVolume } from './MusicVolume';
import { locale, t } from '../lib/i18n';

/** Plays the music of the project shown again, from its beginning (ADR-0088). */
export function ReplayMusic({ project }: { project: string }) {
  const { replay } = useMusic();
  const button = useRef<HTMLButtonElement>(null);
  const label = t('Rejouer la musique du projet');
  const close = () => {
    stopReplay();
    button.current?.focus();
  };
  const ready = replay?.status === 'playing' || replay?.status === 'paused';
  return (
    <>
      <button
        ref={button}
        className="button-secondary icon-only"
        aria-pressed={Boolean(replay)}
        aria-label={label}
        data-testid="replay-music-button"
        title={t('Rejouer la musique du projet, du début à aujourd’hui')}
        onClick={() => (replay ? stopReplay() : void startReplay(project))}
      >
        <NoteReplayIcon />
      </button>
      {replay &&
        createPortal(
          <section className="music-replay" aria-label={label} data-testid="music-replay">
            <strong>{t('Musique du projet {project}', { project: replay.project })}</strong>
            {ready ? (
              <>
                <progress
                  aria-label={t('Avancement de la musique')}
                  value={replay.bar + 1}
                  max={replay.bars}
                />
                <span className="hint" data-testid="music-replay-players">
                  {new Date(replay.at).toLocaleDateString(locale, { dateStyle: 'medium' })}
                  {' · '}
                  {replay.players
                    .map((p) =>
                      t('{name} : {instrument}', {
                        name: p.role && p.role !== p.name ? `${p.name} (${p.role})` : p.name,
                        instrument: t(p.instrument),
                      }),
                    )
                    .join(', ')}
                </span>
                <MusicVolume />
              </>
            ) : (
              <span role="status">
                {replay.status === 'loading'
                  ? t('Lecture de l’historique…')
                  : replay.status === 'empty'
                    ? t('Rien à rejouer : ce projet n’a pas encore d’historique.')
                    : replay.error}
              </span>
            )}
            <div className="music-replay-actions">
              {ready && (
                <button type="button" className="button-secondary" onClick={pauseReplay}>
                  {replay.status === 'paused' ? t('Reprendre') : t('Pause')}
                </button>
              )}
              {/* Reached at once with the keyboard: the page is far longer than this window. */}
              <button type="button" className="button-secondary" autoFocus onClick={close}>
                {ready ? t('Arrêter') : t('Fermer')}
              </button>
            </div>
          </section>,
          document.body,
        )}
    </>
  );
}
