import type { BuildState, CiState } from '@multi-ide/shared';
import { t } from '../lib/i18n';

/** Node-like status from the plan: à faire, en cours, terminé, erreur. */
export function buildLabel(build: BuildState): { label: string; tone: string } {
  // A project without web app: nothing is built.
  if (build.skipped) return { label: t('Sans build'), tone: 'idle' };
  if (build.status === 'building') return { label: t('Build en cours'), tone: 'building' };
  if (build.stale) return { label: t('Modifié'), tone: 'building' };
  switch (build.status) {
    case 'success':
      return { label: t('Build réussi'), tone: 'success' };
    case 'failed':
      return { label: t('Erreur de build'), tone: 'failed' };
    default:
      return { label: t('À faire'), tone: 'idle' };
  }
}

const CI_SAYS: Record<CiState['status'], [string, string]> = {
  pushing: [t('CI : envoi…'), 'building'],
  pending: [t('CI en cours'), 'building'],
  success: [t('CI verte'), 'success'],
  failure: [t('CI rouge'), 'failed'],
  none: [t('Pas de CI'), 'idle'],
  error: [t('CI : erreur'), 'failed'],
};

/** Continuous integration of the agent's branch (ADR-0044), with the checks that failed. */
export function CiBadge({ ci }: { ci: CiState }) {
  const [label, tone] = CI_SAYS[ci.status];
  const failed = ci.failed.map((c) => c.name).join(', ');
  const title = [
    `Commit ${ci.sha.slice(0, 7)}`,
    failed && t('En échec : {checks}', { checks: failed }),
    ci.message,
  ]
    .filter(Boolean)
    .join(' · ');
  const link = ci.failed.find((c) => c.url)?.url;
  const badge = (
    <span
      className={`build-badge build-${tone}`}
      data-testid="ci-status"
      data-ci={ci.status}
      title={title}
    >
      {label}
    </span>
  );
  return link ? (
    <a href={link} target="_blank" rel="noreferrer">
      {badge}
    </a>
  ) : (
    badge
  );
}

const CHECK_TONE = { running: 'building', passed: 'success', failed: 'failed' } as const;
const CHECK_SAYS = {
  running: t('vérification en cours'),
  passed: t('réussie'),
  failed: t('en échec'),
};

export function BuildBadge({ build }: { build: BuildState }) {
  const { label, tone } = buildLabel(build);
  return (
    <>
      <span className={`build-badge build-${tone}`} data-testid="build-status" data-build={tone}>
        {label}
      </span>
      {/* One badge per declared check (ADR-0042). */}
      {build.checks?.map((check) => (
        <span
          key={check.id}
          className={`build-badge build-${CHECK_TONE[check.status]}`}
          data-testid="check-status"
          data-check={check.status}
          title={t('{name} : {status}', { name: check.name, status: CHECK_SAYS[check.status] })}
        >
          {check.status === 'running' ? `${check.name}…` : check.name}
        </span>
      ))}
    </>
  );
}
