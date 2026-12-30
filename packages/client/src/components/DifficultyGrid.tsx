import { useEffect, useState } from 'react';
import type { Difficulty, DifficultyGridOrigin, DifficultyModels } from '@multi-ide/shared';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { ModelSelect, sourcesOf } from './ModelSelect';

const LEVELS: { level: Difficulty; name: string }[] = [
  { level: 1, name: t('1 · rapide et économique') },
  { level: 2, name: t('2 · équilibré') },
  { level: 3, name: t('3 · fort') },
  { level: 4, name: t('4 · le plus fort') },
];

/**
 * The grid of models by difficulty (ADR-0069), folded under « Avancé »: the chefs give a task's
 * difficulty, the grid gives its model. A top model (like Fable) is never in it: it waits for
 * the person's « oui ».
 */
export function DifficultyGrid() {
  const [grid, setGrid] = useState<DifficultyModels>();
  // The grid as saved, to send only the levels changed: the others follow the default.
  const [kept, setKept] = useState<DifficultyModels>();
  const [origin, setOrigin] = useState<DifficultyGridOrigin>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);

  const load = (next: DifficultyModels) => {
    setGrid(next);
    setKept(next);
    api.difficultyOrigin().then(setOrigin, () => {});
  };

  useEffect(() => {
    api.difficultyModels().then(load, (err: unknown) => setError(String(err)));
  }, []);

  const change = (level: Difficulty, model: string) => {
    setSaved(false);
    setGrid((g) => g && { ...g, [level]: model });
  };

  const send = async (changes: Partial<DifficultyModels>) => {
    setBusy(true);
    setError(undefined);
    try {
      load(await api.setDifficultyModels(changes));
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /** Only the levels changed here; the others keep following the default grid. */
  const changed = (): Partial<DifficultyModels> =>
    Object.fromEntries(
      LEVELS.filter(({ level }) => grid?.[level] !== kept?.[level]).map(({ level }) => [
        level,
        grid?.[level] ?? '',
      ]),
    );

  return (
    <details className="settings-section" data-testid="difficulty-grid">
      <summary>{t('Avancé : modèle par difficulté')}</summary>
      <p className="hint">
        {t(
          'Les chefs donnent la difficulté d’une tâche (1 à 4), la grille en donne le modèle. Un chef peut en choisir un autre avec une raison ; un modèle de pointe attend votre accord.',
        )}
      </p>
      {origin && (
        <p className="hint" data-testid="difficulty-origin">
          {origin.from
            ? t(
                'Par défaut, tirée des modèles de {ai}, votre première IA, rangés par tarif (Réglages > Coûts).',
                { ai: origin.from },
              )
            : t('Par défaut, les modèles de Claude.')}
        </p>
      )}
      {grid &&
        LEVELS.map(({ level, name }) => (
          <label key={level} className="team-choice">
            <span>
              {t('Niveau {name}', { name })}
              {origin?.chosen.includes(level) && <span className="hint"> {t('(choisi)')}</span>}
            </span>
            <ModelSelect
              value={grid[level]}
              onChange={(model) => change(level, model)}
              sources={sourcesOf(origin?.engine ?? 'claude')}
              empty={null}
              testId={`difficulty-${level}`}
            />
          </label>
        ))}
      {grid && (
        <div>
          <button
            type="button"
            className="button"
            disabled={busy || Object.keys(changed()).length === 0}
            onClick={() => void send(changed())}
          >
            {t('Enregistrer')}
          </button>{' '}
          {origin && origin.chosen.length > 0 && (
            <button
              type="button"
              className="button-secondary"
              disabled={busy}
              onClick={() => void send({ 1: '', 2: '', 3: '', 4: '' })}
            >
              {t('Revenir à la grille par défaut')}
            </button>
          )}
        </div>
      )}
      {saved && <span className="hint"> {t('Enregistré.')}</span>}
      {error && <p className="form-error">{error}</p>}
    </details>
  );
}
