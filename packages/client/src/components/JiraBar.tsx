import { useEffect, useState } from 'react';
import {
  BOARD_COLUMNS,
  type BoardColumn,
  type JiraCategory,
  type JiraLinkState,
} from '@multi-ide/shared';
import { locale, rich, t } from '../lib/i18n';
import { api, JIRA_ACCESS_EVENT } from '../lib/api';
import { COLUMN_NAMES } from '../lib/columns';

const CATEGORY_NAMES: Record<JiraCategory, string> = {
  new: t('À faire dans Jira'),
  indeterminate: t('En cours dans Jira'),
  done: t('Terminé dans Jira'),
};

/**
 * The Jira project the board follows (ADR-0051): which one, when it was last read, and how
 * its statuses map to the columns. Shown only once an access to Jira is saved.
 */
export function JiraBar() {
  const [link, setLink] = useState<JiraLinkState>();
  const [projects, setProjects] = useState<{ key: string; name: string }[]>();
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // Read at once, and again whenever the access is saved or removed in the settings: the board
  // may already be open then.
  useEffect(() => {
    let alive = true;
    const read = () => {
      api
        .jiraLink()
        .then((l) => alive && setLink(l))
        .catch(() => undefined);
    };
    read();
    window.addEventListener(JIRA_ACCESS_EVENT, read);
    return () => {
      alive = false;
      window.removeEventListener(JIRA_ACCESS_EVENT, read);
    };
  }, []);

  const run = async (action: () => Promise<JiraLinkState | void>) => {
    setBusy(true);
    setError(undefined);
    try {
      const next = await action();
      if (next) setLink(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (!link?.access) return null;
  if (!link.project) {
    return (
      <div className="board-sprint jira-bar" data-testid="jira-bar">
        {projects ? (
          <>
            <select
              aria-label={t('Projet Jira à suivre')}
              value={choice}
              onChange={(e) => setChoice(e.target.value)}
            >
              <option value="">{t('Projet Jira…')}</option>
              {projects.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.key} · {p.name}
                </option>
              ))}
            </select>
            <button
              className="button-secondary"
              disabled={busy || !choice}
              onClick={() => run(() => api.setJiraLink({ project: choice }))}
            >
              {t('Suivre')}
            </button>
          </>
        ) : (
          <button
            className="link-button"
            disabled={busy}
            onClick={() => run(async () => setProjects((await api.testJira()).projects))}
          >
            {t('Suivre un projet Jira')}
          </button>
        )}
        {error && <span className="form-error">{error}</span>}
      </div>
    );
  }

  const last = link.lastSync;
  return (
    <div className="board-sprint jira-bar" data-testid="jira-bar">
      <span>
        {rich('Jira : {project}', { project: <strong>{link.project}</strong> })}
        {last && (
          <small>
            {' '}
            ·{' '}
            {t('lu à {time}', {
              time: new Date(last.at).toLocaleTimeString(locale, { timeStyle: 'short' }),
            })}
            {last.error
              ? ` · ${last.error}`
              : ` · ${t(last.created > 1 ? '{n} nouvelles' : '{n} nouvelle', { n: last.created })}, ${t(last.updated > 1 ? '{n} mises à jour' : '{n} mise à jour', { n: last.updated })}`}
          </small>
        )}
      </span>
      <button className="link-button" disabled={busy} onClick={() => run(api.syncJira)}>
        {t('Lire maintenant')}
      </button>
      <details className="jira-settings">
        <summary>{t('Réglages')}</summary>
        {(Object.keys(CATEGORY_NAMES) as JiraCategory[]).map((category) => (
          <label key={category}>
            {CATEGORY_NAMES[category]}
            <select
              value={link.columns[category]}
              disabled={busy}
              onChange={(e) =>
                run(() =>
                  api.setJiraLink({
                    columns: { ...link.columns, [category]: e.target.value as BoardColumn },
                  }),
                )
              }
            >
              {BOARD_COLUMNS.map((c) => (
                <option key={c} value={c}>
                  {COLUMN_NAMES[c]}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label>
          {t('Champ des critères (sinon la section « Critères d’acceptation » de la description)')}
          <input
            placeholder="customfield_10042"
            defaultValue={link.criteriaField ?? ''}
            onBlur={(e) => {
              if (e.target.value.trim() !== (link.criteriaField ?? '')) {
                void run(() => api.setJiraLink({ criteriaField: e.target.value.trim() }));
              }
            }}
          />
        </label>
        <label className="jira-auto">
          <input
            type="checkbox"
            checked={link.autoWrite}
            disabled={busy}
            onChange={(e) => run(() => api.setJiraLink({ autoWrite: e.target.checked }))}
          />
          {t('Écrire dans Jira sans me demander (statut, commentaire de fin)')}
        </label>
        <button
          className="link-button board-abandon"
          disabled={busy}
          onClick={() => run(() => api.setJiraLink({ project: '' }))}
        >
          {t('Ne plus suivre ce projet')}
        </button>
      </details>
      {error && <span className="form-error">{error}</span>}
    </div>
  );
}
