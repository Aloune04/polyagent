import { type ReactNode, useEffect, useState } from 'react';
import type { ProjectState, ProjectSummary } from '@multi-ide/shared';
import { api, type AutonomyLimitRequest, type AutonomyTarget } from '../lib/api';
import { locale, t } from '../lib/i18n';
import { Modal } from './Modal';

interface Props {
  project: ProjectState;
  /** Turns it on, with a goal for the directeur's own cards, or off; throws when refused. */
  onToggle: (
    enabled: boolean,
    choice?: { objectif?: AutonomyTarget; limite?: AutonomyLimitRequest },
  ) => Promise<void>;
  onClose: () => void;
  /** The choice of the project, from the Direction tab. */
  picker?: ReactNode;
}

const MILLION = 1_000_000;
/** The limits offered (ADR-0097), by the value of their choice in the list. */
const LIMITS: Record<string, AutonomyLimitRequest> = {
  '500k': { unite: 'jetons', valeur: MILLION / 2 },
  '1M': { unite: 'jetons', valeur: MILLION },
  '5M': { unite: 'jetons', valeur: 5 * MILLION },
  '1h': { unite: 'heures', valeur: 1 },
  '4h': { unite: 'heures', valeur: 4 },
  '8h': { unite: 'heures', valeur: 8 },
};

const limitText = (unit: 'jetons' | 'heures', value: number) =>
  unit === 'heures'
    ? t(value > 1 ? '{n} heures' : '{n} heure', { n: value.toLocaleString(locale) })
    : value < MILLION
      ? t('{n} jetons', { n: value.toLocaleString(locale) })
      : t(value >= 2 * MILLION ? '{n} millions de jetons' : '{n} million de jetons', {
          n: (value / MILLION).toLocaleString(locale),
        });

/**
 * The directeur runs the cards in place alone (ADR-0085), or creates its own for a goal
 * (ADR-0089): what it may do, and what it decided.
 */
export function AutonomyDialog({ project, onToggle, onClose, picker }: Props) {
  const on = Boolean(project.autonomy);
  const last = project.autonomyGoal;
  const [own, setOwn] = useState(Boolean(last));
  const [goal, setGoal] = useState(last?.goal ?? '');
  const [ends, setEnds] = useState(last?.criteria.join('\n') ?? '');
  const [limit, setLimit] = useState('');
  const [free, setFree] = useState('');
  const [freeUnit, setFreeUnit] = useState<'jetons' | 'heures'>('jetons');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const criteres = ends
    .split('\n')
    .map((c) => c.trim())
    .filter(Boolean);
  // A decimal comma too, as typed in French.
  const amount = Number(free.trim().replace(',', '.'));
  const limite: AutonomyLimitRequest | undefined =
    limit === 'libre'
      ? { unite: freeUnit, valeur: freeUnit === 'jetons' ? amount * MILLION : amount }
      : LIMITS[limit];
  const incomplete =
    !on &&
    ((own && (!goal.trim() || criteres.length === 0)) || (limit === 'libre' && !(amount > 0)));
  const toggle = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await onToggle(
        !on,
        on ? undefined : { objectif: own ? { but: goal.trim(), criteres } : undefined, limite },
      );
    } catch (err) {
      // Refused (no directeur, no card…): the goal typed stays.
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };
  const decisions = [...(project.autonomyLog ?? [])].reverse();
  return (
    <Modal title={t('Autonomie du directeur')} onClose={onClose} className="autonomy">
      {picker}
      {on && (
        <p>
          {t(
            own
              ? 'Le directeur crée ses cartes et les mène sans toi depuis {time}.'
              : 'Le directeur mène les cartes en place sans toi depuis {time}.',
            {
              time: new Date(project.autonomy!).toLocaleTimeString(locale, {
                hour: '2-digit',
                minute: '2-digit',
              }),
            },
          )}
        </p>
      )}
      {on && last && (
        <div data-testid="autonomy-goal">
          <p>{t('But : {goal}', { goal: last.goal })}</p>
          <p>{t('C’est fini quand :')}</p>
          <ul>
            {last.criteria.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
      {on && project.autonomyLimit && (
        <p data-testid="autonomy-limit-on">
          {t('Limite : {limit}', {
            limit: limitText(project.autonomyLimit.unit, project.autonomyLimit.value),
          })}
        </p>
      )}
      {project.autonomyStopped && (
        <p className="form-error" data-testid="autonomy-stopped">
          {t('L’autonomie s’est arrêtée : {reason}.', { reason: project.autonomyStopped })}
        </p>
      )}
      {!on && (
        <div className="form">
          <fieldset className="template-choice autonomy-levels">
            <legend>{t('Que peut faire le directeur sans t’attendre ?')}</legend>
            <label>
              <input
                type="radio"
                name="autonomy-level"
                checked={!own}
                onChange={() => setOwn(false)}
              />
              <span>
                <strong>{t('Kanban')}</strong>
                <small>
                  {t(
                    'Le directeur fait réaliser les cartes déjà sur le tableau, jusqu’à « À valider », sans t’attendre.',
                  )}
                </small>
              </span>
            </label>
            <label>
              <input
                type="radio"
                name="autonomy-level"
                data-testid="autonomy-own-cards"
                checked={own}
                onChange={() => setOwn(true)}
              />
              <span>
                <strong>{t('Projet complet')}</strong>
                <small>
                  {t(
                    'Tu donnes un but. Le directeur crée les cartes qu’il faut et demande au chef de projet de les suivre. Le tableau peut être vide.',
                  )}
                </small>
              </span>
            </label>
          </fieldset>
          {own && (
            <>
              <label>
                {t('Le but')}
                <textarea
                  data-testid="autonomy-goal-input"
                  rows={2}
                  maxLength={500}
                  placeholder={t('Un site qui présente le restaurant et prend les réservations')}
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                />
              </label>
              <label>
                {t('C’est fini quand… (un critère par ligne)')}
                <textarea
                  data-testid="autonomy-ends-input"
                  rows={3}
                  placeholder={t('On peut lire le menu sur un téléphone')}
                  value={ends}
                  onChange={(e) => setEnds(e.target.value)}
                />
              </label>
              <p className="autonomy-warning" data-testid="autonomy-warning">
                {t('Attention : les jetons partent plus vite. Mets une limite.')}
              </p>
            </>
          )}
          <label>
            {t('Limite')}
            <select
              data-testid="autonomy-limit"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            >
              <option value="">{t('Sans limite')}</option>
              {(['jetons', 'heures'] as const).map((unit) => (
                <optgroup key={unit} label={unit === 'jetons' ? t('Jetons') : t('Durée')}>
                  {Object.entries(LIMITS)
                    .filter(([, l]) => l.unite === unit)
                    .map(([id, l]) => (
                      <option key={id} value={id}>
                        {limitText(unit, l.valeur)}
                      </option>
                    ))}
                </optgroup>
              ))}
              <option value="libre">{t('Libre…')}</option>
            </select>
          </label>
          {limit === 'libre' && (
            <div className="autonomy-free">
              <input
                data-testid="autonomy-free-value"
                aria-label={t('Ta limite')}
                inputMode="decimal"
                placeholder="2,5"
                value={free}
                onChange={(e) => setFree(e.target.value)}
              />
              <select
                data-testid="autonomy-free-unit"
                aria-label={t('Unité')}
                value={freeUnit}
                onChange={(e) => setFreeUnit(e.target.value as 'jetons' | 'heures')}
              >
                <option value="jetons">{t('millions de jetons')}</option>
                <option value="heures">{t('heures')}</option>
              </select>
            </div>
          )}
          {limite?.unite === 'jetons' && (
            <p className="hint">
              {t('Compte les agents de ce projet, pas le directeur. Claude Code seulement.')}
            </p>
          )}
        </div>
      )}
      <ul>
        <li>{t('Il avance seul : il choisit l’ordre du travail et répond aux agents.')}</li>
        <li>
          {t(
            'Il te demande toujours avant de fusionner, publier, supprimer ou dépenser, et pour les clés, les données personnelles et les règles métier.',
          )}
        </li>
        <li>
          {own
            ? t(
                'Il crée ses cartes, dix ouvertes au plus. Tu peux les retirer, et c’est toi qui dis si le but est atteint.',
              )
            : t('Il n’ajoute aucune carte et ne change pas leur but.')}
        </li>
        <li>
          {t(
            'Il s’arrête seul : travail fini, limite atteinte, s’il tourne en rond, ou si Polyagent redémarre.',
          )}
        </li>
      </ul>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button
          type="button"
          className={on ? 'button-secondary' : 'button'}
          data-testid="autonomy-toggle"
          disabled={busy || incomplete}
          onClick={() => void toggle()}
        >
          {on ? t('Reprendre la main') : t('Activer l’autonomie')}
        </button>
      </div>
      <h3>{t('Ses décisions')}</h3>
      {decisions.length === 0 ? (
        <p className="hint">{t('Aucune décision pour l’instant.')}</p>
      ) : (
        <ol className="autonomy-log" data-testid="autonomy-log">
          {decisions.map((d) => (
            <li key={`${d.at}-${d.agent}`}>
              <span className="hint">
                {new Date(d.at).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}
                {` · ${d.name}`}
              </span>
              <span>{d.question}</span>
              <strong>{d.answer}</strong>
              <span>{t('Raison : {reason}', { reason: d.reason })}</span>
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}

/**
 * The same window from the Direction tab (ADR-0096): the open projects first, each with its state,
 * then the autonomy of the one chosen.
 */
export function DirectionAutonomy({
  projects,
  onClose,
}: {
  projects: ProjectSummary[];
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState(projects.length === 1 ? projects[0].id : undefined);
  const [state, setState] = useState<ProjectState & { of: string }>();
  const [error, setError] = useState<string>();
  const current = projects.find((p) => p.id === chosen);
  // Read again when the autonomy starts, or stops by itself.
  const since = current?.autonomy;
  useEffect(() => {
    if (!chosen) return;
    let gone = false;
    api.projectState(chosen).then(
      (project) => {
        if (gone) return;
        setState({ ...project, of: chosen });
        setError(undefined);
      },
      (err: Error) => !gone && setError(err.message),
    );
    return () => {
      gone = true;
    };
  }, [chosen, since]);

  const picker = (
    <>
      <p>{t('Choisis le projet que le directeur mène seul. Une autonomie par projet.')}</p>
      <div className="autonomy-projects" role="radiogroup" aria-label={t('Projet')}>
        {projects.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={p.id === chosen}
            onClick={() => setChosen(p.id)}
          >
            <strong>{p.name}</strong>
            <span className={p.autonomy ? 'autonomy-on' : 'hint'}>
              {p.autonomy ? t('En autonomie') : t('À la main')}
            </span>
          </button>
        ))}
      </div>
      {projects.length === 0 && (
        <p className="hint">{t('Aucun projet ouvert : ouvre un projet, puis reviens ici.')}</p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
  if (!chosen || state?.of !== chosen) {
    return (
      <Modal title={t('Autonomie du directeur')} onClose={onClose} className="autonomy">
        {picker}
      </Modal>
    );
  }
  return (
    <AutonomyDialog
      // Another project, or another state: the form starts again.
      key={`${chosen}-${state.autonomy ?? ''}`}
      project={state}
      picker={picker}
      onToggle={async (enabled, choice) => {
        setState({ ...(await api.setAutonomy(enabled, choice, chosen)), of: chosen });
      }}
      onClose={onClose}
    />
  );
}
