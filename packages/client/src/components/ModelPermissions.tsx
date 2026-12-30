import { useCallback, useEffect, useState } from 'react';
import type { ModelPermission } from '@multi-ide/shared';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { Modal } from './Modal';

/** Why her « oui » is asked, in her words. */
const WHY: Record<ModelPermission['why'], string> = {
  pointe: t('Modèle de pointe'),
  budget: t('Budget du jour dépassé'),
  escalade: t('Toujours rouge au plus haut de la grille'),
};

/**
 * « Modèles à valider » (ADR-0069): a top model, or a strong one past the day's budget, asked
 * by a chef or an escalation. The agent works meanwhile with the grid's model; « Oui » switches
 * it, « Non » keeps it. Either way the directeur is told.
 */
export function ModelPermissionsButton() {
  const [pending, setPending] = useState<ModelPermission[]>([]);
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    api.pendingModels().then(setPending, () => {});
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
        data-testid="model-permissions-button"
        title={t('Les modèles coûteux demandés pour des agents : rien ne change sans ton accord')}
        onClick={() => setOpen(true)}
      >
        {t('Modèles à valider ({n})', { n: pending.length })}
      </button>
      {open && (
        <Modal title={t('Modèles à valider')} onClose={() => setOpen(false)}>
          <ModelPermissionList pending={pending} onChanged={setPending} />
        </Modal>
      )}
    </>
  );
}

function ModelPermissionList({
  pending,
  onChanged,
}: {
  pending: ModelPermission[];
  onChanged: (next: ModelPermission[]) => void;
}) {
  const [busy, setBusy] = useState<string>();
  const [done, setDone] = useState<string>();
  const [error, setError] = useState<string>();

  const answer = async (asked: ModelPermission, yes: boolean) => {
    setBusy(asked.id);
    setError(undefined);
    try {
      const result = await api.answerModel(asked.id, yes);
      setDone(result.done);
      onChanged(result.pending);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <div className="jira-writes" data-testid="model-permissions">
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
        {pending.map((p) => (
          <li key={p.id} data-testid="model-permission">
            <p>
              <strong>{t('{model} pour {agent}', { model: p.model, agent: p.agentName })}</strong>
              <span className="muted"> · {p.projectName}</span>
            </p>
            <p>
              {p.difficulty
                ? t('{why}, difficulté {n}.', { why: WHY[p.why], n: p.difficulty })
                : `${WHY[p.why]}.`}{' '}
              {p.reason}
            </p>
            {p.current && (
              <p className="muted">{t('En attendant : {model}.', { model: p.current })}</p>
            )}
            <div className="jira-write-actions">
              <button
                className="button"
                disabled={busy !== undefined}
                onClick={() => void answer(p, true)}
              >
                {t('Oui, passer à {model}', { model: p.model })}
              </button>
              <button
                className="button-secondary"
                disabled={busy !== undefined}
                onClick={() => void answer(p, false)}
              >
                {t('Non')}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
