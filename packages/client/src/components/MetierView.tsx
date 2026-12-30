import { useCallback, useEffect, useState } from 'react';
import type { MetierDecision } from '@multi-ide/shared';
import { t } from '../lib/i18n';
import { api } from '../lib/api';

/** How often the view reads the business reference again while it is shown. */
const REFRESH_MS = 30_000;

const teamName = (d: MetierDecision) => {
  const name = (d.team ?? '').replace(/^équipe\s+/i, '') || t('sans nom');
  return t('Équipe {name}', { name });
};

/**
 * The business rules the person validated (ADR-0081), by team: what the developers must follow.
 * What still waits for the person goes through the directeur, never here.
 */
export function MetierView() {
  const [rules, setRules] = useState<MetierDecision[]>();
  const [error, setError] = useState<string>();

  const read = useCallback(() => {
    api
      .metier()
      .then(({ decisions }) => {
        setRules(decisions.filter((d) => /^valid[ée]e/.test(d.status)));
        setError(undefined);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  useEffect(() => {
    read();
    const timer = setInterval(read, REFRESH_MS);
    return () => clearInterval(timer);
  }, [read]);

  if (!rules) return <p className="empty schema-message">{error ?? t('Chargement…')}</p>;
  const teams = [...new Set(rules.map(teamName))];
  return (
    <div className="metier" data-testid="metier">
      {error && <p className="form-error">{error}</p>}
      {rules.length === 0 && (
        <p className="hint">
          {t(
            'Aucune règle métier actée. Quand une équipe en propose une, le directeur vous demande de la valider ; elle s’affiche ensuite ici et les développeurs la suivent.',
          )}
        </p>
      )}
      {teams.map((team) => (
        <section key={team} aria-label={team}>
          <h3>{team}</h3>
          <ul className="metier-list">
            {rules
              .filter((d) => teamName(d) === team)
              .map((d) => (
                <li key={d.id} data-testid="metier-decision">
                  <strong>{d.id}</strong> {d.title}
                  <small>
                    {t('Source : {source}', { source: d.source ?? '' })}
                    {d.agent && ` · ${t('pas encore fusionnée')}`}
                  </small>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
