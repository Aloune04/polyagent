import { useCallback, useEffect, useState } from 'react';
import type { TimeReport } from '@multi-ide/shared';
import { api } from '../lib/api';
import { rich, t } from '../lib/i18n';

/** « 45 min », « 2 h 05 ». */
export function duration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/**
 * Réglages > Temps (ADR-0045): where the time of the project goes. Per day, the share spent
 * waiting for the person, the median delay before a merge and the tasks merged; the waits going
 * on, the oldest first; the last tasks. Every improvement is judged on these figures.
 */
export function TimeSettings() {
  const [report, setReport] = useState<TimeReport>();
  const [error, setError] = useState<string>();
  /** When the report was read: the waits are counted up to then. */
  const [now, setNow] = useState(0);

  const load = useCallback(() => {
    api.time().then(
      (r) => {
        setReport(r);
        setNow(Date.now());
      },
      (err: Error) => setError(err.message),
    );
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load]);

  if (error) return <p className="form-error">{error}</p>;
  if (!report) return null;
  return (
    <div className="settings-section" data-testid="time-settings">
      <h3>{t('Où part le temps')}</h3>
      <p className="hint">
        {t(
          'Relevé à partir des états des agents, sans rien de leur travail. Une amélioration se juge sur ces chiffres, avant et après.',
        )}
      </p>

      <h4>{t('En attente')}</h4>
      {report.waits.length === 0 ? (
        <p className="hint">{t('Personne n’attend.')}</p>
      ) : (
        <ul data-testid="time-waits">
          {report.waits.map((w) => (
            <li key={w.agentId}>
              {rich(
                w.state === 'prete'
                  ? '{agent} : branche prête, fusion à valider depuis {time}'
                  : '{agent} : attend une réponse depuis {time}',
                { agent: <strong>{w.name ?? w.agentId}</strong>, time: duration(now - w.since) },
              )}
            </li>
          ))}
        </ul>
      )}

      <h4>{t('Par jour')}</h4>
      {report.days.length === 0 ? (
        <p className="hint">{t('Pas encore de temps relevé.')}</p>
      ) : (
        <table className="costs-levels" data-testid="time-days">
          <thead>
            <tr>
              <th>{t('Jour')}</th>
              <th>{t('Attente de vous')}</th>
              <th>{t('Délai avant fusion (médiane)')}</th>
              <th>{t('Fusionnées')}</th>
            </tr>
          </thead>
          <tbody>
            {[...report.days].reverse().map((d) => (
              <tr key={d.day}>
                <td>{d.day}</td>
                <td
                  title={t('{wait} sur {active}', {
                    wait: duration(d.waitPersonMs),
                    active: duration(d.activeMs),
                  })}
                >
                  {t('{n} %', { n: Math.round(d.waitShare * 100) })}
                </td>
                <td>
                  {d.medianReadyToMergeMs === undefined ? '—' : duration(d.medianReadyToMergeMs)}
                </td>
                <td>{d.merged}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {report.tasks.length > 0 && (
        <>
          <h4>{t('Dernières tâches')}</h4>
          <table className="costs-levels" data-testid="time-tasks">
            <thead>
              <tr>
                <th>{t('Agent')}</th>
                <th>{t('Travail')}</th>
                <th>{t('Attente de vous')}</th>
                <th>{t('En rouge')}</th>
                <th>{t('Prête → fusion')}</th>
              </tr>
            </thead>
            <tbody>
              {report.tasks.slice(0, 15).map((task) => (
                <tr key={`${task.agentId}-${task.start}`}>
                  <td>
                    {task.name ?? task.agentId}
                    {task.merged ? ' ✓' : ''}
                  </td>
                  <td>{duration(task.workMs)}</td>
                  <td>{duration(task.waitPersonMs)}</td>
                  <td>{duration(task.redMs)}</td>
                  <td>{task.readyToMergeMs === undefined ? '—' : duration(task.readyToMergeMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
