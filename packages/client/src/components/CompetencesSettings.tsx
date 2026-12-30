import { useCallback, useEffect, useState } from 'react';
import type {
  CompetencesResponse,
  RoleSheets,
  SheetBench,
  SheetResponse,
  SheetVersion,
} from '@multi-ide/shared';
import { api } from '../lib/api';
import { locale, t } from '../lib/i18n';
import { diffClass } from './DiffDialog';

const STATUS: Record<SheetVersion['status'], string> = {
  proposee: t('Proposée'),
  active: t('En usage'),
  retiree: t('Retirée'),
  refusee: t('Refusée'),
};

/**
 * The versions of Polyagent's role sheets (ADR-0025): the responsable des compétences proposes,
 * the person compares, applies or refuses, and goes back to an earlier version in one click.
 */
export function CompetencesSettings() {
  const [data, setData] = useState<CompetencesResponse>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [shown, setShown] = useState<SheetResponse>();

  const load = useCallback(() => {
    api.competences().then(setData, (err: Error) => setError(err.message));
  }, []);
  useEffect(load, [load]);

  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    setError(undefined);
    try {
      await action();
      setShown(undefined);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(undefined);
    }
  };

  const show = (role: string, version: number) => {
    if (shown?.role === role && shown.version === version) return setShown(undefined);
    api.sheet(role, version).then(setShown, (err: Error) => setError(err.message));
  };

  if (!data)
    return error ? (
      <p className="form-error">{error}</p>
    ) : (
      <p className="hint">{t('Chargement…')}</p>
    );
  const versioned = data.roles.filter((r) => r.versions.length > 1);
  const others = data.roles.filter((r) => r.versions.length <= 1);
  return (
    <div className="settings-section competences" data-testid="competences-settings">
      <p className="hint">
        {t(
          'Les fiches de rôle de Polyagent, version par version. Le responsable des compétences (onglet Direction) propose une nouvelle version à partir de ce que les coachs de compétences ont vu dans les projets ; rien ne change sans vous. Une fiche appliquée vaut pour les agents créés ensuite, et « Revenir » remet la version d’avant.',
        )}
      </p>
      {error && <p className="form-error">{error}</p>}
      {versioned.length === 0 && (
        <p className="hint" data-testid="competences-empty">
          {t('Aucune nouvelle version pour l’instant : chaque rôle a sa fiche d’origine.')}
        </p>
      )}
      <ul className="competences-list">
        {versioned.map((role) => (
          <RoleItem
            key={role.role}
            role={role}
            busy={busy}
            shown={shown}
            onShow={show}
            onRun={run}
          />
        ))}
      </ul>
      {others.length > 0 && (
        <details className="competences-others">
          <summary>
            {t(
              others.length > 1
                ? '{n} rôles avec leur fiche d’origine'
                : '{n} rôle avec leur fiche d’origine',
              { n: others.length },
            )}
          </summary>
          <ul className="competences-list">
            {others.map((role) => (
              <RoleItem
                key={role.role}
                role={role}
                busy={busy}
                shown={shown}
                onShow={show}
                onRun={run}
              />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

interface RoleProps {
  role: RoleSheets;
  busy?: string;
  shown?: SheetResponse;
  onShow: (role: string, version: number) => void;
  onRun: (key: string, action: () => Promise<unknown>) => Promise<void>;
}

function RoleItem({ role, busy, shown, onShow, onRun }: RoleProps) {
  const active = role.versions.find((v) => v.version === role.active);
  return (
    <li data-role={role.role}>
      <div className="tools-head">
        <strong>{role.name}</strong>
        <span className="hint">
          {role.active === 0
            ? t('fiche d’origine en usage')
            : t('version {n} en usage', { n: role.active })}
        </span>
        {role.active > 0 && (
          <button
            type="button"
            className="button-secondary"
            data-testid="sheet-revert"
            disabled={Boolean(busy)}
            title={t('Remettre la version en usage avant la {n}', { n: role.active })}
            onClick={() => void onRun(`${role.role}-revert`, () => api.revertSheet(role.role))}
          >
            {t('Revenir à la précédente')}
          </button>
        )}
      </div>
      {role.versions.length > 1 && (
        <ol className="sheet-versions">
          {role.versions.map((v) => {
            const key = `${role.role}-${v.version}`;
            const open = shown?.role === role.role && shown.version === v.version;
            return (
              <li key={v.version} data-version={v.version} data-status={v.status}>
                <div className="tools-head">
                  <span>{v.version === 0 ? t('Origine') : `v${v.version}`}</span>
                  <span className={`sheet-status sheet-${v.status}`}>{STATUS[v.status]}</span>
                  <span className="hint">
                    {v.author}
                    {v.createdAt > 0 && ` · ${new Date(v.createdAt).toLocaleString(locale)}`}
                  </span>
                </div>
                <div>{v.reason}</div>
                {(v.bench || v.status === 'proposee') && <BenchLine version={v} />}
                <div className="sheet-actions">
                  {v !== active && (
                    <button
                      type="button"
                      className="button-secondary"
                      aria-pressed={open}
                      onClick={() => onShow(role.role, v.version)}
                    >
                      {open ? t('Masquer') : t('Comparer')}
                    </button>
                  )}
                  {v.status === 'proposee' && (
                    <>
                      {v.bench?.verdict !== 'moins-bonne' && (
                        <button
                          type="button"
                          className={v.bench?.verdict ? 'button' : 'button-secondary'}
                          data-testid="sheet-apply"
                          disabled={Boolean(busy)}
                          title={
                            v.bench?.verdict
                              ? undefined
                              : t(
                                  'Sans banc d’essai, rien ne prouve qu’elle fait au moins aussi bien',
                                )
                          }
                          onClick={() => {
                            const tested = Boolean(v.bench?.verdict);
                            if (
                              !tested &&
                              !window.confirm(
                                t(
                                  'Appliquer cette version sans banc d’essai ? Rien ne prouve qu’elle fait au moins aussi bien que celle en usage ; vous pourrez revenir en arrière.',
                                ),
                              )
                            ) {
                              return;
                            }
                            void onRun(key, () => api.applySheet(role.role, v.version, !tested));
                          }}
                        >
                          {v.bench?.verdict ? t('Appliquer') : t('Appliquer sans essai')}
                        </button>
                      )}
                      <button
                        type="button"
                        className="button-secondary"
                        disabled={Boolean(busy)}
                        onClick={() => void onRun(key, () => api.refuseSheet(role.role, v.version))}
                      >
                        {t('Refuser')}
                      </button>
                    </>
                  )}
                  {v.status === 'retiree' && (
                    <button
                      type="button"
                      className="button-secondary"
                      disabled={Boolean(busy)}
                      onClick={() => void onRun(key, () => api.revertSheet(role.role, v.version))}
                    >
                      {t('Revenir à celle-ci')}
                    </button>
                  )}
                </div>
                {open && (
                  <pre className="diff" data-testid="sheet-diff">
                    {shown.diff.split('\n').map((line, i) => (
                      <span key={i} className={diffClass(line)}>
                        {line}
                        {'\n'}
                      </span>
                    ))}
                  </pre>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </li>
  );
}

const VERDICTS: Record<NonNullable<SheetBench['verdict']>, string> = {
  meilleure: t('meilleure que celle en usage'),
  egale: t('aussi bonne que celle en usage'),
  'moins-bonne': t('moins bonne que celle en usage : à refuser'),
};

/** Where the banc d'essai of a version stands: not run, running, or its verdict. */
function BenchLine({ version }: { version: SheetVersion }) {
  const { bench } = version;
  if (!bench) {
    return (
      <div className="hint" data-testid="sheet-bench">
        {t('Banc d’essai pas encore lancé : le responsable des compétences le lance.')}
      </div>
    );
  }
  const where = [...new Set(bench.runs.map((r) => r.projectName))].join(', ');
  const tasks = bench.runs.map((r) => r.task).join(', ');
  if (!bench.verdict) {
    return (
      <div className="hint" data-testid="sheet-bench">
        {t('Banc d’essai en cours dans {where} : {tasks}.', { where, tasks })}
      </div>
    );
  }
  return (
    <details className={`sheet-bench sheet-bench-${bench.verdict}`} data-testid="sheet-bench">
      <summary>
        {bench.judgedBy
          ? t('Banc d’essai ({tasks}, dans {where}) : {verdict}, selon {judge}', {
              tasks,
              where,
              verdict: VERDICTS[bench.verdict],
              judge: bench.judgedBy,
            })
          : t('Banc d’essai ({tasks}, dans {where}) : {verdict}', {
              tasks,
              where,
              verdict: VERDICTS[bench.verdict],
            })}
      </summary>
      <p>{bench.details}</p>
    </details>
  );
}
