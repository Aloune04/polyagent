import { useEffect, useState } from 'react';
import type { AccueilResponse, Relance } from '@multi-ide/shared';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { Assistant } from './Assistant';
import { NoteIcon } from './Icons';
import { LanguageSwitch } from './LanguageSwitch';
import type { ProjectAction } from './SettingsDialog';
import { Usine } from './Usine';

interface Props {
  /** Create a project, or open one (the dialog « Ouvrir un autre projet », on that choice). */
  onOther: (action: ProjectAction) => void;
  onOpened: (id: string, ideas?: boolean) => void;
  onResume?: () => void;
  onGuide: () => void;
}

const CHOICES: { value: Relance; label: string; detail: string }[] = [
  {
    value: 'chefs',
    label: t('Seulement les chefs'),
    detail: t('Les autres agents restent en veille ; un chef les réveille quand il en a besoin.'),
  },
  { value: 'tous', label: t('Tous les agents'), detail: t('Chacun reprend sa conversation.') },
  {
    value: 'aucun',
    label: t('Aucun'),
    detail: t('Tous en veille : rien ne tourne, aucun jeton dépensé.'),
  },
];

/** Last part of a folder path, as a project name. */
function nameOf(folder: string): string {
  return folder.split(/[\\/]/).filter(Boolean).pop() ?? folder;
}

/**
 * Welcome screen at startup (ADR-0060) or on request, leaving running projects alone.
 */
export function Accueil({ onOther, onOpened, onResume, onGuide }: Props) {
  const [accueil, setAccueil] = useState<AccueilResponse>();
  const [relance, setRelance] = useState<Relance>('chefs');
  const [busy, setBusy] = useState(false);
  const [installation, setInstallation] = useState(false);
  const [error, setError] = useState<string>();
  /** The factory plays: always off when the page opens (ADR-0094). */
  const [sound, setSound] = useState(false);

  useEffect(() => {
    let active = true;
    api.accueil().then(
      (data) => {
        if (!active) return;
        setAccueil(data);
      },
      (err: Error) => setError(err.message),
    );
    return () => {
      active = false;
    };
  }, []);

  const reprendre = async (projets?: string[], direction?: boolean, ideas = false) => {
    setBusy(true);
    setError(undefined);
    try {
      if (ideas) await api.archiveIdeas();
      const result = await api.reprendre({ projets, relance, ...(direction ? { direction } : {}) });
      onOpened(result.project.id, ideas);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const session = accueil?.session ?? [];
  const tabs = [...session.map(nameOf), ...(accueil?.direction ? ['Direction'] : [])];
  const recent = (accueil?.recent ?? []).slice(0, 8);
  const running = Boolean(onResume || accueil?.ouvert);
  // Proposed first on a new installation, never opened by itself (ADR-0074).
  const firstRun = Boolean(accueil?.firstRun) && !running && tabs.length === 0;
  const guided = (
    <button
      className={firstRun ? 'button' : 'button-secondary'}
      disabled={busy}
      onClick={() => setInstallation(true)}
    >
      {t('Démarrage guidé')}
    </button>
  );

  return (
    <div className="accueil-page">
      <main className="accueil" data-testid="accueil">
        <div className="accueil-head">
          <h1>
            <img src="/icone.svg" width="48" height="48" alt="" />
            Polyagent
          </h1>
          <div className="accueil-tools">
            <button
              className="button-secondary icon-only"
              aria-pressed={sound}
              aria-label={t('Musique de l’usine')}
              title={
                sound
                  ? t('Couper la musique de l’usine')
                  : t('Écouter l’usine : chaque fenêtre est un instrument, le sable aussi')
              }
              data-testid="usine-musique"
              onClick={() => setSound(!sound)}
            >
              <NoteIcon />
            </button>
            <LanguageSwitch />
          </div>
        </div>
        <p className="accueil-lead">
          {running
            ? t('Votre session reste ouverte. Les agents en cours continuent leur travail.')
            : recent.length || tabs.length
              ? t('Rien ne tourne encore. Choisissez un projet.')
              : t('Décrivez votre idée et laissez-vous guider pour créer votre premier projet.')}
        </p>

        {(recent.length > 0 || (!running && tabs.length > 0)) && (
          <fieldset className="accueil-relance" disabled={busy}>
            <legend>
              {running ? t('Agents à relancer pour les projets fermés') : t('Agents à relancer')}
            </legend>
            {CHOICES.map((c) => (
              <label key={c.value}>
                <input
                  type="radio"
                  name="relance"
                  value={c.value}
                  checked={relance === c.value}
                  onChange={() => setRelance(c.value)}
                />
                <span>
                  <strong>{c.label}</strong> <span className="accueil-detail">{c.detail}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        <div className="accueil-actions">
          {firstRun && guided}
          {running ? (
            <button className="button" disabled={busy || !onResume} onClick={onResume}>
              {t('Revenir à la session en cours')}
            </button>
          ) : (
            tabs.length > 0 && (
              <button
                className="button"
                disabled={busy}
                data-testid="accueil-reprendre"
                onClick={() => void reprendre()}
              >
                {t('Reprendre la dernière session : {tabs}', { tabs: tabs.join(', ') })}
              </button>
            )
          )}
          <button
            className={running || tabs.length || firstRun ? 'button-secondary' : 'button'}
            disabled={busy}
            data-testid="accueil-nouveau"
            onClick={onGuide}
          >
            {t('Nouveau projet')}
          </button>
          <button
            className="button-secondary"
            disabled={busy}
            data-testid="accueil-ouvrir"
            onClick={() => onOther('ouvrir')}
          >
            {t('Ouvrir un projet')}
          </button>
          {!firstRun && guided}
        </div>
        {installation && (
          <Assistant
            installation
            onClose={() => setInstallation(false)}
            onNew={() => {
              setInstallation(false);
              onGuide();
            }}
          />
        )}
        <details>
          <summary>{t('Autres façons de démarrer')}</summary>
          <section className="accueil-nouveau" data-testid="accueil-nouveau-choix">
            <button
              className="button"
              disabled={busy}
              data-testid="accueil-idee"
              onClick={() => void reprendre(undefined, true, true)}
            >
              {t('Partir d’une idée')}
            </button>
            <span className="accueil-detail">
              {t(
                'Un tableau des idées neuf, sans agent (les précédentes sont rangées dans « Anciennes idées »). Posez vos idées, demandez une étude ou choisissez « Lancer le projet » pour être guidé.',
              )}
            </span>
            <button
              className="button-secondary"
              disabled={busy}
              data-testid="accueil-direction"
              onClick={() => void reprendre(undefined, true)}
            >
              {t('Aller à la Direction')}
            </button>
            <span className="accueil-detail">
              {t('L’onglet Direction tel quel : le directeur se crée avec son bouton.')}
            </span>
            <button
              className="button-secondary"
              disabled={busy}
              data-testid="accueil-depot"
              onClick={() => onOther('nouveau')}
            >
              {t('Créer le dépôt tout de suite')}
            </button>
            <span className="accueil-detail">
              {t(
                'Nom, dossier, départ (vide ou application web), réglages d’un autre projet. Le directeur vous demande ensuite sur quoi on travaille.',
              )}
            </span>
          </section>
        </details>

        {recent.length > 0 && (
          <details className="accueil-recents">
            <summary>
              {t('Projets récents')} <span className="accueil-detail">({recent.length})</span>
            </summary>
            <ul>
              {recent.map((folder) => (
                <li key={folder}>
                  <button
                    className="link-button"
                    disabled={busy}
                    title={folder}
                    onClick={() => void reprendre([folder])}
                  >
                    {nameOf(folder)}
                  </button>
                  <span className="accueil-detail">{folder}</span>
                </li>
              ))}
            </ul>
          </details>
        )}

        {busy && <p role="status">{t('Ouverture du projet…')}</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </main>
      <Usine sound={sound} />
    </div>
  );
}
