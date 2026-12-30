import { useEffect, useState } from 'react';
import type { BoardDraft, DraftCommitRequest } from '@multi-ide/shared';
import { t } from '../lib/i18n';
import { api } from '../lib/api';

interface Choice {
  keep: boolean;
  title: string;
  inSprint: boolean;
}

/** « 2 h 05 » for a duration in milliseconds. */
function hours(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/**
 * The cutting of the ADRs proposed by the directeur or the chef de projet (ADR-0057, part 4):
 * each card kept or not, renamed, in the first sprint or not; then « Créer les cartes ». Nothing
 * goes on the board before. A new proposal comes as a new panel (`key`), its choices fresh.
 */
export function DraftPanel({
  draft,
  onCommit,
  onDrop,
}: {
  draft: BoardDraft;
  onCommit: (request: DraftCommitRequest) => Promise<boolean>;
  onDrop: () => Promise<boolean>;
}) {
  const fresh = () =>
    Object.fromEntries(
      draft.cards.map((c) => [c.id, { keep: true, title: c.title, inSprint: c.inSprint }]),
    ) as Record<string, Choice>;
  const [choices, setChoices] = useState<Record<string, Choice>>(fresh);
  const [goal, setGoal] = useState(draft.sprint?.goal ?? '');
  const [days, setDays] = useState(draft.sprint?.days ?? 14);
  const [busy, setBusy] = useState(false);
  /** The Jira project the board follows: its cards may become tickets too (ADR-0057). */
  const [jiraProject, setJiraProject] = useState<string>();
  const [toJira, setToJira] = useState(false);
  useEffect(() => {
    api.jiraLink().then(
      (link) => setJiraProject(link.access ? link.project : undefined),
      () => {},
    );
  }, []);

  const set = (id: string, patch: Partial<Choice>) =>
    setChoices((all) => ({ ...all, [id]: { ...all[id], ...patch } }));
  const kept = draft.cards.filter((c) => choices[c.id]?.keep);
  const sprintCards = kept.filter((c) => choices[c.id]?.inSprint);
  const measured = sprintCards.filter((c) => c.estimateMs);
  const total = measured.reduce((sum, c) => sum + (c.estimateMs ?? 0), 0);

  const commit = async () => {
    setBusy(true);
    await onCommit({
      cards: kept.map((c) => ({
        id: c.id,
        title: choices[c.id].title,
        inSprint: choices[c.id].inSprint,
      })),
      ...(goal.trim() ? { sprint: { goal: goal.trim(), days } } : {}),
      ...(jiraProject && toJira ? { jira: true } : {}),
    });
    setBusy(false);
  };

  return (
    <section className="board-draft" data-testid="board-draft" aria-label={t('Découpage proposé')}>
      <header>
        <strong>
          {draft.author
            ? t('Découpage proposé par le {author}', { author: t(draft.author.toLowerCase()) })
            : t('Découpage proposé')}
        </strong>{' '}
        <small>
          {t('{n} cartes · rien n’est sur le tableau avant « Créer les cartes »', {
            n: draft.cards.length,
          })}
        </small>
      </header>
      <ul>
        {draft.cards.map((c) => {
          const choice = choices[c.id];
          if (!choice) return null;
          return (
            <li key={c.id} className={choice.keep ? '' : 'dropped'} data-testid="draft-card">
              <label className="draft-keep" title={t('Garder cette carte')}>
                <input
                  type="checkbox"
                  checked={choice.keep}
                  onChange={(e) => set(c.id, { keep: e.target.checked })}
                />
              </label>
              <div className="draft-body">
                <input
                  className="draft-title"
                  aria-label={t('Titre de la carte')}
                  value={choice.title}
                  disabled={!choice.keep}
                  onChange={(e) => set(c.id, { title: e.target.value })}
                />
                <small>
                  {[
                    c.team,
                    c.difficulty && t('difficulté {difficulty}', { difficulty: c.difficulty }),
                    c.estimateMs && `~${hours(c.estimateMs)}`,
                    c.adr,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
                {c.criteria.length > 0 && (
                  <ul className="draft-criteria">
                    {c.criteria.map((k) => (
                      <li key={k}>{k}</li>
                    ))}
                  </ul>
                )}
              </div>
              <label className="draft-sprint">
                <input
                  type="checkbox"
                  checked={choice.inSprint}
                  disabled={!choice.keep}
                  onChange={(e) => set(c.id, { inSprint: e.target.checked })}
                />
                {t('Sprint')}
              </label>
            </li>
          );
        })}
      </ul>
      <div className="draft-footer">
        <label>
          {t('Objectif du sprint')}{' '}
          <input
            value={goal}
            placeholder={t('Sans objectif : pas de sprint')}
            onChange={(e) => setGoal(e.target.value)}
          />
        </label>
        <label>
          {t('Durée')}{' '}
          <input
            type="number"
            min={1}
            max={30}
            value={days}
            onChange={(e) => setDays(Math.max(1, Math.min(30, Number(e.target.value) || 14)))}
          />{' '}
          {t('jours')}
        </label>
        <small data-testid="draft-total">
          {t('{n} carte(s) dans le sprint', { n: sprintCards.length })}
          {measured.length > 0 &&
            ` · ${t('~{time} de travail d’agent mesuré pour {n} d’entre elles', { time: hours(total), n: measured.length })}`}
        </small>
      </div>
      {jiraProject && (
        <label className="draft-jira" data-testid="draft-jira">
          <input type="checkbox" checked={toJira} onChange={(e) => setToJira(e.target.checked)} />
          {t('Créer aussi un ticket Jira par carte, dans {project}', { project: jiraProject })}
        </label>
      )}
      <div className="draft-actions">
        <button
          className="button"
          disabled={busy || kept.length === 0}
          onClick={() => void commit()}
        >
          {t('Créer les cartes ({n})', { n: kept.length })}
        </button>
        <button className="link-button" disabled={busy} onClick={() => void onDrop()}>
          {t('Jeter le découpage')}
        </button>
      </div>
    </section>
  );
}
