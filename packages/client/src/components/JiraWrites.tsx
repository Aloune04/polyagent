import { useCallback, useEffect, useState } from 'react';
import type { PendingJiraWrite } from '@multi-ide/shared';
import { t } from '../lib/i18n';
import { api } from '../lib/api';
import { Modal } from './Modal';

/**
 * « Jira à valider » (ADR-0057): what the directeur asks to write to Jira, a project, a ticket,
 * a sprint. Nothing is written before the person says « Écrire »; « Refuser » writes nothing.
 * Either way the directeur is told.
 */
export function JiraWritesButton() {
  const [pending, setPending] = useState<PendingJiraWrite[]>([]);
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    api.jiraWrites().then(setPending, () => {});
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 10_000);
    return () => clearInterval(timer);
  }, [load]);

  if (pending.length === 0 && !open) return null;
  return (
    <>
      <button
        className="button-secondary"
        data-testid="jira-writes-button"
        title={t(
          'Ce que le directeur demande d’écrire dans Jira : rien n’est écrit sans ton accord',
        )}
        onClick={() => setOpen(true)}
      >
        {t('Jira à valider ({n})', { n: pending.length })}
      </button>
      {open && (
        <Modal title={t('Jira à valider')} onClose={() => setOpen(false)}>
          <JiraWritesList pending={pending} onChanged={setPending} />
        </Modal>
      )}
    </>
  );
}

function JiraWritesList({
  pending,
  onChanged,
}: {
  pending: PendingJiraWrite[];
  onChanged: (next: PendingJiraWrite[]) => void;
}) {
  const [busy, setBusy] = useState<string>();
  const [done, setDone] = useState<string>();
  const [error, setError] = useState<string>();

  const answer = async (write: PendingJiraWrite, yes: boolean) => {
    setBusy(write.id);
    setError(undefined);
    try {
      const result = await api.answerJiraWrite(write.id, yes);
      setDone(result.done);
      onChanged(result.pending);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <div className="jira-writes" data-testid="jira-writes">
      {done && (
        <p className="notice" role="status">
          {done}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {pending.length === 0 && <p>{t('Plus rien à valider.')}</p>}
      <ul>
        {pending.map((w) => (
          <li key={w.id} data-testid="jira-write">
            <p>
              <strong>{w.summary}</strong>
              {w.from && <span className="muted"> · {w.from}</span>}
            </p>
            {w.write.kind === 'ticket' && w.write.description && (
              <p className="jira-write-text">{w.write.description}</p>
            )}
            {w.write.kind === 'ticket' && w.write.criteria && (
              <ul>
                {w.write.criteria.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            )}
            <div className="jira-write-actions">
              <button
                className="button"
                disabled={busy !== undefined}
                onClick={() => void answer(w, true)}
              >
                {t('Écrire dans Jira')}
              </button>
              <button
                className="button-secondary"
                disabled={busy !== undefined}
                onClick={() => void answer(w, false)}
              >
                {t('Refuser')}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
