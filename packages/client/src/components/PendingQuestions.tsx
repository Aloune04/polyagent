import { useCallback, useEffect, useState } from 'react';
import type { AcceptDefaultsResponse, PendingQuestion } from '@multi-ide/shared';
import { api } from '../lib/api';
import { rich, t } from '../lib/i18n';
import { Modal } from './Modal';

const key = (q: PendingQuestion) => `${q.projectId}/${q.agentId}/${q.questionId}`;

/** « 12 min », « 2 h 05 » since a time. */
function since(t: number, now: number): string {
  const minutes = Math.max(0, Math.round((now - t) / 60_000));
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/**
 * « À valider » (ADR-0046): the questions of every project waiting for the person, the oldest
 * first, each with the answer its agent proposes. One click accepts a proposal; several are
 * accepted at once after a summary. Nothing is ever answered without her.
 */
export function PendingQuestionsButton() {
  const [pending, setPending] = useState<PendingQuestion[]>([]);
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    api.pendingQuestions().then(setPending, () => {});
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
        data-testid="pending-button"
        title={t('Les questions des agents qui attendent votre réponse, avec leur proposition')}
        onClick={() => setOpen(true)}
      >
        {t('À valider ({n})', { n: pending.length })}
      </button>
      {open && (
        <PendingDialog
          pending={pending}
          onChanged={load}
          onClose={() => {
            setOpen(false);
            load();
          }}
        />
      )}
    </>
  );
}

function PendingDialog({
  pending,
  onChanged,
  onClose,
}: {
  pending: PendingQuestion[];
  onChanged: () => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [summary, setSummary] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AcceptDefaultsResponse>();
  const [error, setError] = useState<string>();
  const [now] = useState(() => Date.now());

  const picked = pending.filter((q) => q.defaut && chosen.has(key(q)));

  const accept = async (list: PendingQuestion[]) => {
    setBusy(true);
    setError(undefined);
    try {
      setResult(
        await api.acceptDefaults({
          items: list.map((q) => ({
            projectId: q.projectId,
            agentId: q.agentId,
            questionId: q.questionId,
          })),
        }),
      );
      setChosen(new Set());
      setSummary(false);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={t('À valider')} onClose={onClose} wide>
      <div data-testid="pending-dialog">
        {pending.length === 0 && (
          <p className="hint">{t('Aucune question n’attend votre réponse.')}</p>
        )}
        {summary ? (
          <div data-testid="pending-summary">
            <p>{t('Vous allez répondre, à votre nom :')}</p>
            <ul>
              {picked.map((q) => (
                <li key={key(q)}>
                  {rich('{agent} ({project}) : « {answer} »', {
                    agent: <strong>{q.agentName}</strong>,
                    project: q.projectName,
                    answer: q.defaut,
                  })}
                  <br />
                  <small>{q.text}</small>
                </li>
              ))}
            </ul>
            <div className="form-actions">
              <button className="button-secondary" onClick={() => setSummary(false)}>
                {t('Revenir')}
              </button>
              <button disabled={busy} onClick={() => void accept(picked)}>
                {t(picked.length > 1 ? 'Confirmer {n} réponses' : 'Confirmer {n} réponse', {
                  n: picked.length,
                })}
              </button>
            </div>
          </div>
        ) : (
          <>
            <ul className="pending-list">
              {pending.map((q) => (
                <li key={key(q)} className="pending-item" data-testid="pending-item">
                  <div className="pending-head">
                    {q.defaut && (
                      <input
                        type="checkbox"
                        aria-label={t('Choisir la proposition de {agent}', { agent: q.agentName })}
                        checked={chosen.has(key(q))}
                        onChange={(e) => {
                          const next = new Set(chosen);
                          if (e.target.checked) next.add(key(q));
                          else next.delete(key(q));
                          setChosen(next);
                        }}
                      />
                    )}
                    <strong>{q.agentName}</strong> · {q.projectName} ·{' '}
                    {t('depuis {time}', { time: since(q.since, now) })}
                  </div>
                  <p>{q.text}</p>
                  {q.defaut ? (
                    <p className="pending-default">
                      {rich('Proposé : {answer}', {
                        answer: <strong>{t('« {text} »', { text: q.defaut })}</strong>,
                      })}
                      {q.raison && <span className="hint"> — {q.raison}</span>}{' '}
                      <button
                        className="button-secondary"
                        disabled={busy}
                        onClick={() => void accept([q])}
                      >
                        {t('Accepter')}
                      </button>
                    </p>
                  ) : (
                    <p className="hint">
                      {t('Sans proposition : répondez dans son terminal ou par le directeur.')}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            {picked.length > 0 && (
              <div className="form-actions">
                <button onClick={() => setSummary(true)}>
                  {t('Accepter la sélection ({n})', { n: picked.length })}
                </button>
              </div>
            )}
          </>
        )}
        {result && (
          <p className="hint" role="status">
            {result.accepted.length > 0 &&
              t('Réponse envoyée à {agents}.', {
                agents: result.accepted.map((a) => a.agentName).join(', '),
              })}
            {result.refused.length > 0 &&
              ` ${t('Pas envoyée : {reasons}.', { reasons: result.refused.map((r) => r.reason).join(t(' ; ')) })}`}
          </p>
        )}
        {error && <p className="form-error">{error}</p>}
      </div>
    </Modal>
  );
}
