import { useEffect, useState, type FormEvent } from 'react';
import {
  BOARD_COLUMNS,
  type AgentInfo,
  type BoardCard,
  type BoardColumn,
  type BoardState,
  type Verification,
} from '@multi-ide/shared';
import { rich, t } from '../lib/i18n';
import { api } from '../lib/api';
import { COLUMN_NAMES } from '../lib/columns';
import { JiraBar } from './JiraBar';
import { DraftPanel } from './DraftPanel';

const PRIORITY_NAMES = { haute: t('Haute'), normale: t('Normale'), basse: t('Basse') } as const;

const JIRA_CATEGORY_NAMES = {
  new: t('à faire'),
  indeterminate: t('en cours'),
  done: t('terminé'),
} as const;

interface Props {
  /** The board as last sent by the server, once it changed since the page opened. */
  live?: BoardState;
  /** Changes when the page gets a whole new state (other project, server restarted). */
  generation: number;
  agents: AgentInfo[];
  onSelectAgent: (id: string) => void;
}

/**
 * The agile board of the project (ADR-0050): five columns, cards with their acceptance
 * criteria, optional sprints. On a narrow screen, one column at a time.
 */
export function BoardView({ live, generation, agents, onSelectAgent }: Props) {
  const [loaded, setLoaded] = useState<BoardState>();
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState<string>();
  const [column, setColumn] = useState<BoardColumn>('backlog');
  const [notice, setNotice] = useState<string>();
  const [checks, setChecks] = useState<Verification[]>([]);

  useEffect(() => {
    let alive = true;
    api
      .board()
      .then((b) => alive && setLoaded(b))
      .catch((err: unknown) => alive && setError(message(err)));
    api
      .verifications()
      .then((v) => alive && setChecks(v.verifications.filter((c) => c.weight === 'legere')))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [generation]);

  const board = live ?? loaded;
  /** Runs an action; its refusal (a card not ready for done…) is shown above the board. */
  const act = async (action: () => Promise<unknown>): Promise<boolean> => {
    setError(undefined);
    setNotice(undefined);
    try {
      await action();
      return true;
    } catch (err) {
      setError(message(err));
      return false;
    }
  };

  if (!board) {
    return <p className="empty schema-message">{error ?? t('Chargement du tableau…')}</p>;
  }
  const sprint = board.sprints.find((s) => !s.closedAt);
  return (
    <div className="board" data-testid="board">
      <JiraBar />
      {board.draft && (
        <DraftPanel
          key={board.draft.at}
          draft={board.draft}
          onCommit={(request) =>
            act(async () => {
              const { jira } = await api.commitDraft(request);
              if (jira?.error) {
                throw new Error(
                  t('{n} ticket(s) Jira créé(s), puis Jira a refusé : {error}', {
                    n: jira.created.length,
                    error: jira.error,
                  }),
                );
              }
              if (jira)
                setNotice(
                  t('{n} ticket(s) Jira créé(s) : {tickets}', {
                    n: jira.created.length,
                    tickets: jira.created.join(', '),
                  }),
                );
            })
          }
          onDrop={() => act(() => api.dropDraft())}
        />
      )}
      <SprintBar
        goal={sprint?.goal}
        ends={sprint?.ends}
        onCreate={(goal, ends) => act(() => api.createSprint(goal, ends))}
        onClose={sprint ? () => act(() => api.closeSprint(sprint.id)) : undefined}
      />
      {error && (
        <p className="form-error board-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="hint board-error" role="status">
          {notice}
        </p>
      )}
      <div
        className="segmented board-columns-picker"
        role="group"
        aria-label={t('Colonne affichée')}
      >
        {BOARD_COLUMNS.map((c) => (
          <button
            key={c}
            aria-pressed={column === c}
            className={column === c ? 'active' : ''}
            onClick={() => setColumn(c)}
          >
            {COLUMN_NAMES[c]} ({board.cards.filter((card) => card.column === c).length})
          </button>
        ))}
      </div>
      <div className="board-columns">
        {BOARD_COLUMNS.map((c) => {
          const cards = board.cards.filter((card) => card.column === c);
          return (
            <section
              key={c}
              className={`board-column ${column === c ? 'shown' : ''}`}
              aria-label={COLUMN_NAMES[c]}
              data-column={c}
            >
              <h3>
                {COLUMN_NAMES[c]} <small>{cards.length}</small>
              </h3>
              {cards.map((card, i) => (
                <Card
                  key={card.id}
                  card={card}
                  open={open === card.id}
                  first={i === 0}
                  last={i === cards.length - 1}
                  sprintId={sprint?.id}
                  agents={agents}
                  onToggle={() => setOpen(open === card.id ? undefined : card.id)}
                  onSelectAgent={onSelectAgent}
                  act={act}
                  notify={setNotice}
                  checks={checks}
                />
              ))}
              {c === 'backlog' && (
                <NewCard
                  onCreate={(title, criteria) => act(() => api.createCard({ title, criteria }))}
                />
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** What waits to be written to Jira: a status, the end comment, or both. */
function pendingText({
  category,
  comment,
}: NonNullable<NonNullable<BoardCard['jira']>['pending']>) {
  const status = category && JIRA_CATEGORY_NAMES[category];
  if (status && comment)
    return t('À écrire dans Jira : statut « {status} », commentaire de fin', { status });
  if (status) return t('À écrire dans Jira : statut « {status} »', { status });
  return t('À écrire dans Jira : commentaire de fin');
}

function Card({
  card,
  open,
  first,
  last,
  sprintId,
  agents,
  onToggle,
  onSelectAgent,
  act,
  notify,
  checks,
}: {
  card: BoardCard;
  /** The light checks of the project, which a criterion may carry (ADR-0042). */
  checks: Verification[];
  open: boolean;
  first: boolean;
  last: boolean;
  sprintId?: string;
  agents: AgentInfo[];
  onToggle: () => void;
  onSelectAgent: (id: string) => void;
  act: (action: () => Promise<unknown>) => Promise<boolean>;
  notify: (text: string) => void;
}) {
  const checked = card.criteria.filter((c) => c.checked).length;
  const index = BOARD_COLUMNS.indexOf(card.column);
  return (
    <article
      className={`board-card priority-${card.priority}`}
      data-testid="board-card"
      data-card={card.id}
    >
      <button className="board-card-title" aria-expanded={open} onClick={onToggle}>
        {card.title}
      </button>
      <div className="board-card-meta">
        {card.priority !== 'normale' && (
          <span className={`board-badge priority-${card.priority}`}>
            {PRIORITY_NAMES[card.priority]}
          </span>
        )}
        {card.jira && (
          <a
            className="board-badge"
            href={card.jira.url}
            target="_blank"
            rel="noreferrer"
            title={t('{status} dans Jira', { status: card.jira.status })}
          >
            {card.jira.key}
          </a>
        )}
        {card.director && (
          <span
            className="board-badge"
            data-testid="director-card"
            title={t('Critère de fin : {criterion}', { criterion: card.director.criterion })}
          >
            {t('créée par le directeur')}
          </span>
        )}
        {card.team && <span className="board-badge">{card.team}</span>}
        {card.criteria.length > 0 && (
          <span className="board-badge" title={t('Critères d’acceptation cochés')}>
            ✓ {checked}/{card.criteria.length}
          </span>
        )}
        {card.sprint && card.sprint === sprintId && (
          <span className="board-badge">{t('Sprint')}</span>
        )}
        {(card.returns ?? 0) > 0 && (
          <span
            className="board-badge board-badge-returns"
            title={t(
              'Retours en « En cours » depuis les tests, la relecture ou la validation (build rouge)',
            )}
          >
            ↩ {card.returns}
          </span>
        )}
        {card.director && card.column !== 'done' && (
          <button
            className="link-button"
            title={t('Retirer cette carte du tableau')}
            aria-label={t('Retirer {title}', { title: card.title })}
            onClick={() => void act(() => api.abandonCard(card.id))}
          >
            {t('Retirer')}
          </button>
        )}
      </div>
      {card.jira?.pending && (
        <div className="board-jira-pending" data-testid="jira-pending">
          <span>{pendingText(card.jira.pending)}</span>
          <button className="button-secondary" onClick={() => act(() => api.sendToJira(card.id))}>
            {t('Envoyer à Jira')}
          </button>
          <button className="link-button" onClick={() => act(() => api.ignoreForJira(card.id))}>
            {t('Ignorer')}
          </button>
        </div>
      )}
      {open && (
        <div className="board-card-details">
          {card.description && <p className="board-card-description">{card.description}</p>}
          {card.director && (
            <p className="hint">
              {t('Critère de fin : {criterion}', { criterion: card.director.criterion })}
            </p>
          )}
          {card.criteria.length > 0 && (
            <ul className="board-criteria" aria-label={t('Critères d’acceptation')}>
              {card.criteria.map((criterion) => (
                <CriterionBox
                  key={criterion.id}
                  text={criterion.text}
                  checked={criterion.checked}
                  onChange={(checked) =>
                    act(() => api.checkCriterion(card.id, criterion.id, checked))
                  }
                  checks={checks}
                  verification={criterion.verification}
                  onCarry={(verification) =>
                    act(() =>
                      api.updateCard(card.id, {
                        criteria: card.criteria.map((c) => ({
                          text: c.text,
                          verification: c.id === criterion.id ? verification : c.verification,
                        })),
                      }),
                    )
                  }
                />
              ))}
            </ul>
          )}
          {card.agents.length > 0 && (
            <p className="board-card-agents">
              {t('Agents :')}{' '}
              {card.agents.map((id) => (
                <button key={id} className="link-button" onClick={() => onSelectAgent(id)}>
                  {agents.find((a) => a.id === id)?.name ?? id}
                </button>
              ))}
            </p>
          )}
          {(card.column === 'backlog' || card.column === 'todo') && card.agents.length === 0 && (
            <button
              className="button-secondary board-start"
              title={t('Le chef de projet reçoit la carte et propose son plan')}
              onClick={() =>
                act(async () => {
                  const { held } = await api.startCard(card.id);
                  notify(
                    held
                      ? t(
                          'Le chef de projet est occupé : il recevra la carte dès qu’il sera libre.',
                        )
                      : t('Le chef de projet a reçu « {title} » : il propose son plan.', {
                          title: card.title,
                        }),
                  );
                })
              }
            >
              {t('Démarrer')}
            </button>
          )}
          <div className="board-card-actions">
            <button
              className="button-secondary"
              disabled={index === 0}
              onClick={() => act(() => api.moveCard(card.id, BOARD_COLUMNS[index - 1]))}
            >
              ← {index > 0 ? COLUMN_NAMES[BOARD_COLUMNS[index - 1]] : ''}
            </button>
            <button
              className="button-secondary"
              disabled={index === BOARD_COLUMNS.length - 1}
              onClick={() => act(() => api.moveCard(card.id, BOARD_COLUMNS[index + 1]))}
            >
              {index < BOARD_COLUMNS.length - 1 ? COLUMN_NAMES[BOARD_COLUMNS[index + 1]] : ''} →
            </button>
            <button
              className="icon-button"
              aria-label={t('Monter {title}', { title: card.title })}
              disabled={first}
              onClick={() => act(() => api.moveCard(card.id, card.column, card.rank - 1))}
            >
              ↑
            </button>
            <button
              className="icon-button"
              aria-label={t('Descendre {title}', { title: card.title })}
              disabled={last}
              onClick={() => act(() => api.moveCard(card.id, card.column, card.rank + 1))}
            >
              ↓
            </button>
            {sprintId && card.column !== 'done' && (
              <button
                className="link-button"
                onClick={() =>
                  act(() =>
                    api.updateCard(card.id, { sprint: card.sprint === sprintId ? null : sprintId }),
                  )
                }
              >
                {card.sprint === sprintId ? t('Sortir du sprint') : t('Mettre dans le sprint')}
              </button>
            )}
            <button
              className="link-button board-abandon"
              onClick={() => {
                if (
                  confirm(
                    t('Abandonner « {title} » ? Elle quitte le tableau.', { title: card.title }),
                  )
                ) {
                  void act(() => api.abandonCard(card.id));
                }
              }}
            >
              {t('Abandonner')}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

/**
 * A criterion to check. Checked at once on the page, then as the server says: the board update
 * that follows the request may take a moment.
 */
function CriterionBox({
  text,
  checked,
  onChange,
  checks,
  verification,
  onCarry,
}: {
  text: string;
  checked: boolean;
  onChange: (checked: boolean) => Promise<boolean>;
  checks: Verification[];
  /** The check that carries it: checked when it passes (ADR-0042). */
  verification?: string;
  onCarry: (verification: string | null) => Promise<boolean>;
}) {
  // What the person just clicked, until the server's board says the same.
  const [pending, setPending] = useState<boolean>();
  if (pending !== undefined && pending === checked) setPending(undefined);
  return (
    <li>
      <label>
        <input
          type="checkbox"
          checked={pending ?? checked}
          onChange={(e) => {
            const next = e.target.checked;
            setPending(next);
            // Refused or failed: back to what the server holds.
            void onChange(next).then((ok) => {
              if (!ok) setPending(undefined);
            });
          }}
        />
        {text}
      </label>
      {(checks.length > 0 || verification) && (
        <select
          className="board-criterion-check"
          aria-label={t('Vérification qui coche ce critère')}
          title={t('Coché seul quand cette vérification passe chez un agent de la carte')}
          value={verification ?? ''}
          onChange={(e) => void onCarry(e.target.value || null)}
        >
          <option value="">{t('Cochée à la main')}</option>
          {checks.map((c) => (
            <option key={c.id} value={c.id}>
              {t('Cochée par « {name} »', { name: c.name })}
            </option>
          ))}
          {verification && !checks.some((c) => c.id === verification) && (
            <option value={verification}>
              {t('Vérification retirée ({verification})', { verification })}
            </option>
          )}
        </select>
      )}
    </li>
  );
}

/** A card for the backlog: a title, and its criteria, one per line. */
function NewCard({
  onCreate,
}: {
  onCreate: (title: string, criteria: string[]) => Promise<unknown>;
}) {
  const [title, setTitle] = useState('');
  const [criteria, setCriteria] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    await onCreate(
      title.trim(),
      criteria
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean),
    );
    setBusy(false);
    setTitle('');
    setCriteria('');
  };
  return (
    <form className="form board-new-card" onSubmit={submit}>
      <input
        aria-label={t('Titre de la nouvelle carte')}
        placeholder={t('Nouvelle carte')}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      {title && (
        <textarea
          aria-label={t('Critères d’acceptation, un par ligne')}
          placeholder={t('Critères d’acceptation, un par ligne (facultatif)')}
          rows={3}
          value={criteria}
          onChange={(e) => setCriteria(e.target.value)}
        />
      )}
      {title && (
        <button type="submit" className="button-secondary" disabled={busy}>
          {t('Ajouter')}
        </button>
      )}
    </form>
  );
}

/** The sprint in progress, or a way to start one. Sprints are optional. */
function SprintBar({
  goal,
  ends,
  onCreate,
  onClose,
}: {
  goal?: string;
  ends?: string;
  onCreate: (goal: string, ends?: string) => Promise<unknown>;
  onClose?: () => Promise<unknown>;
}) {
  const [adding, setAdding] = useState(false);
  const [newGoal, setNewGoal] = useState('');
  const [newEnds, setNewEnds] = useState('');
  if (goal) {
    return (
      <div className="board-sprint" data-testid="board-sprint">
        <span>
          {rich('Sprint : {goal}', { goal: <strong>{goal}</strong> })}
          {ends && (
            <small> · {t('fin le {date}', { date: ends.split('-').reverse().join('/') })}</small>
          )}
        </span>
        <button className="link-button" onClick={onClose}>
          {t('Clore le sprint')}
        </button>
      </div>
    );
  }
  if (!adding) {
    return (
      <div className="board-sprint">
        <span className="hint">{t('Pas de sprint en cours.')}</span>
        <button className="link-button" onClick={() => setAdding(true)}>
          {t('Démarrer un sprint')}
        </button>
      </div>
    );
  }
  return (
    <form
      className="board-sprint"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!newGoal.trim()) return;
        await onCreate(newGoal.trim(), newEnds || undefined);
        setAdding(false);
        setNewGoal('');
        setNewEnds('');
      }}
    >
      <input
        aria-label={t('Objectif du sprint')}
        placeholder={t('Objectif du sprint')}
        value={newGoal}
        onChange={(e) => setNewGoal(e.target.value)}
      />
      <input
        type="date"
        aria-label={t('Fin du sprint')}
        value={newEnds}
        onChange={(e) => setNewEnds(e.target.value)}
      />
      <button type="submit" className="button-secondary">
        {t('Démarrer')}
      </button>
      <button type="button" className="link-button" onClick={() => setAdding(false)}>
        {t('Annuler')}
      </button>
    </form>
  );
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
