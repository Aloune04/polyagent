import { useEffect, useState } from 'react';
import type { CostsResponse } from '@multi-ide/shared';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { millions, thousands } from './CostsSettings';

/** Millions above a million, thousands below: 1 234 567 → « 1,2 M », 52 340 → « 52 k ». */
function short(n: number): string {
  return n >= 1_000_000 ? millions(n) : thousands(n);
}

/**
 * The tokens spent today by every project, at the right of the project tabs (ADR-0026 weights).
 * The tooltip gives each project and the all-time total; the share of the daily budget turns it
 * orange at 80 % and red at 100 %.
 */
export function TokenCounter() {
  const [costs, setCosts] = useState<CostsResponse>();
  // The last request failed (server stopped): the figure shown is no longer current.
  const [stale, setStale] = useState(false);

  useEffect(() => {
    let live = true;
    const load = () =>
      api.costs().then(
        (c) => {
          if (!live) return;
          setCosts(c);
          setStale(false);
        },
        () => live && setStale(true),
      );
    void load();
    const timer = setInterval(load, 15_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  if (!costs) return null;
  const budget = costs.budget ? costs.budget * 1_000_000 : undefined;
  const share = budget ? costs.today.weighted / budget : 0;
  const tone = share >= 1 ? 'over' : share >= 0.8 ? 'near' : 'ok';
  const total = costs.projects.reduce(
    (sum, p) => sum + p.agents.reduce((s, a) => s + a.total.weighted, 0),
    0,
  );
  const title = [
    budget
      ? t('Jetons pondérés dépensés aujourd’hui : {spent} sur {budget} ({share} %)', {
          spent: short(costs.today.weighted),
          budget: short(budget),
          share: Math.round(share * 100),
        })
      : t('Jetons pondérés dépensés aujourd’hui : {spent}', {
          spent: short(costs.today.weighted),
        }),
    ...costs.projects.map((p) =>
      t('{name} : {spent}', { name: p.name, spent: short(p.today.weighted) }),
    ),
    t('Depuis le début : {spent}', { spent: short(total) }),
    ...(stale ? [t('Le serveur ne répond plus : ce chiffre n’est plus à jour.')] : []),
  ].join('\n');

  return (
    <span
      className="token-counter"
      data-tone={tone}
      data-stale={stale}
      data-testid="token-counter"
      title={title}
    >
      {t(stale ? '{spent} jetons · hors ligne' : '{spent} jetons', {
        spent: short(costs.today.weighted),
      })}
      {budget ? ` · ${t('{n} %', { n: Math.round(share * 100) })}` : ''}
    </span>
  );
}
