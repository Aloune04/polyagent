import { useState } from 'react';
import type { AgentInfo, EngineId } from '@multi-ide/shared';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { AgentCapabilities } from './AgentCapabilities';
import { BuildBadge, CiBadge } from './BuildBadge';
import { TerminalPane } from './TerminalPane';

interface Props {
  agent: AgentInfo;
  baseBranch: string;
  onRemove: (agent: AgentInfo) => void;
  onDiff: (agent: AgentInfo) => void;
  onPreview: (agent: AgentInfo) => void;
  onMerge: (agent: AgentInfo) => void;
  onFeedback: (agent: AgentInfo, enabled: boolean) => void;
  /** Chooses the teams of the project (from the chef de projet's badge). */
  onTeams: () => void;
  /** Wakes an agent asleep (ADR-0031). */
  onWake: (agent: AgentInfo) => void;
}

/**
 * The project's setup script in the agent's worktree (ADR-0049): running, or failed with its
 * output and the two ways on.
 */
function PreparationNotice({ agent }: { agent: AgentInfo }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { preparation } = agent;
  if (!preparation) return null;
  if (preparation.status === 'running') {
    return (
      <div className="agent-notice" data-testid="preparation-running">
        {t('Préparation du dossier de l’agent : son IA démarre ensuite.')}
      </div>
    );
  }
  const act = async (action: (id: string) => Promise<AgentInfo>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action(agent.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="agent-notice notice-error" data-testid="preparation-failed">
      <p>{t('Préparation échouée : son IA n’est pas lancée.')}</p>
      {preparation.output && <pre className="preparation-output">{preparation.output}</pre>}
      {error && <p className="form-error">{error}</p>}
      <div className="form-actions">
        <button
          className="button-secondary"
          disabled={busy}
          onClick={() => act(api.retryPreparation)}
        >
          {t('Relancer la préparation')}
        </button>
        <button className="button-secondary" disabled={busy} onClick={() => act(api.launchAnyway)}>
          {t('Lancer quand même')}
        </button>
      </div>
    </div>
  );
}

/** Why the merge button is disabled, or undefined when the branch can be merged. */
export function mergeBlocker(agent: AgentInfo, base: string): string | undefined {
  if (agent.merge.conflicts.length > 0) return t('Conflits à résoudre');
  if (agent.merge.inProgress) return undefined;
  if (agent.changedFiles.length > 0) return t('Commitez ou annulez les modifications d’abord');
  if (agent.commitsAhead === 0) return t('Aucun commit de plus que {base}', { base });
  return undefined;
}

/** In place of the terminal of an agent that has none. */
export function AgentAsleep({ agent, onWake }: Pick<Props, 'agent' | 'onWake'>) {
  return (
    <div className="pane-body pane-asleep" data-testid="agent-asleep">
      {agent.sleep === 'veille' ? (
        <>
          <p>
            {t(
              'En veille : son terminal est libéré pour les autres agents. Sa branche, ses fichiers et sa conversation restent.',
            )}
          </p>
          {agent.activity.last && (
            <p className="pane-asleep-last">{t('« {text} »', { text: agent.activity.last })}</p>
          )}
          <button className="button-secondary" onClick={() => onWake(agent)}>
            {t('Réveiller')}
          </button>
          <p className="pane-asleep-hint">
            {t('Il se réveille aussi seul quand on lui écrit, et reprend sa conversation.')}
          </p>
        </>
      ) : (
        <p>
          {t(
            'En attente d’un terminal libre : il démarre dès qu’un terminal se libère. Pour ne pas attendre, relevez la limite dans Réglages > Projet.',
          )}
        </p>
      )}
    </div>
  );
}

export function AgentPane({
  agent,
  baseBranch,
  onRemove,
  onDiff,
  onPreview,
  onMerge,
  onFeedback,
  onTeams,
  onWake,
}: Props) {
  const { build, feedback, merge } = agent;
  const blocker = mergeBlocker(agent, baseBranch);
  return (
    <div
      className="agent"
      data-testid="agent-pane"
      data-agent={agent.id}
      data-leads={agent.role?.leads}
    >
      <TerminalPane
        terminalId={agent.terminalId ?? ''}
        title={agent.name}
        closeLabel={t('Supprimer {name}', { name: agent.name })}
        onClose={() => onRemove(agent)}
        testId="agent-terminal"
        messageBox={agent.worktreePath}
        choosing={agent.activity.state === 'waiting' && agent.activity.menu}
        placeholder={agent.sleep && <AgentAsleep agent={agent} onWake={onWake} />}
        badges={
          <>
            {agent.role?.leads === 'project' ? (
              <button
                className="role-badge role-button"
                data-testid="role-badge"
                title={t('Choisir les équipes du projet')}
                onClick={onTeams}
              >
                {t('{role} · équipes', { role: agent.role.name })}
              </button>
            ) : (
              agent.role && (
                <span className="role-badge" data-testid="role-badge">
                  {agent.role.name}
                </span>
              )
            )}
            {agent.provider && (
              <span
                className="role-badge provider-badge"
                data-testid="provider-badge"
                title={t('Claude Code servi par {provider}', { provider: agent.provider.name })}
              >
                {agent.provider.name}
              </span>
            )}
            <AgentCapabilities agent={agent} />
            <code className="branch" title={agent.worktreePath}>
              {agent.branch}
            </code>
            <BuildBadge build={build} />
            {agent.ci && <CiBadge ci={agent.ci} />}
            {merge.conflicts.length > 0 && (
              <span className="build-badge build-failed" data-testid="conflict-badge">
                {t('Conflit')}
              </span>
            )}
          </>
        }
        footer={
          <>
            {agent.preparation && <PreparationNotice agent={agent} />}
            {agent.startError && (
              <div className="agent-notice notice-error" data-testid="start-error">
                <p>
                  <strong>{t('IA arrêtée')}</strong> {agent.startError}
                </p>
                <button
                  className="button-secondary"
                  title={t('L’IA repart dans un nouveau terminal et reprend sa conversation')}
                  onClick={() => onWake(agent)}
                >
                  {t('Relancer l’IA')}
                </button>
              </div>
            )}
            {merge.conflicts.length > 0 ? (
              <div className="agent-notice notice-error" data-testid="merge-conflicts">
                {t('Conflit avec {base} dans {files}.', {
                  base: baseBranch,
                  files: merge.conflicts.join(', '),
                })}{' '}
                {feedback.enabled
                  ? t('L’agent a reçu la liste des fichiers.')
                  : t('Résolvez les marqueurs <<<<<<< dans le terminal.')}
              </div>
            ) : (
              merge.inProgress && (
                <div className="agent-notice" data-testid="merge-resolved">
                  {t('Conflits résolus : fusionnez à nouveau pour terminer.')}
                </div>
              )
            )}
            {build.status === 'failed' && !build.stale && merge.conflicts.length === 0 && (
              <details className="build-errors" data-testid="build-errors">
                <summary>{t('{n} erreur(s) de build', { n: build.errors.length })}</summary>
                <pre>{build.errors.join('\n')}</pre>
              </details>
            )}
            {build.status === 'success' && build.tests?.status === 'failed' && (
              <details className="build-errors" data-testid="tests-errors">
                <summary>
                  {t('Tests en échec ({n} ligne(s))', { n: build.tests.errors.length })}
                </summary>
                <pre>{build.tests.errors.join('\n')}</pre>
              </details>
            )}
            {build.checks
              ?.filter((check) => check.status === 'failed')
              .map((check) => (
                <details key={check.id} className="build-errors" data-testid="check-errors">
                  <summary>
                    {t('{check} en échec ({n} ligne(s))', {
                      check: check.name,
                      n: check.errors.length,
                    })}
                  </summary>
                  <pre>{check.errors.join('\n')}</pre>
                </details>
              ))}
            {feedback.lastEscalation && (
              <div className="agent-notice" data-testid="escalation">
                {t(
                  (feedback.escalations ?? 0) > 1
                    ? 'Build ou tests toujours rouges : modèle changé {from} → {to} ({n} fois).'
                    : 'Build ou tests toujours rouges : modèle changé {from} → {to}.',
                  {
                    from: feedback.lastEscalation.from ?? '?',
                    to: feedback.lastEscalation.to,
                    n: feedback.escalations ?? 0,
                  },
                )}
              </div>
            )}
            {feedback.total > 0 && (
              <details className="feedback" data-testid="feedback">
                <summary>
                  {feedback.gaveUp
                    ? t('Auto-correction arrêtée après {n} essais', { n: feedback.attempts })
                    : t('{n} message(s) renvoyé(s) à l’agent', { n: feedback.total })}
                </summary>
                <pre>{feedback.lastMessage}</pre>
              </details>
            )}
            <div className="agent-toolbar">
              <label
                className="toggle"
                title={t('Renvoyer automatiquement les erreurs de build et les conflits à l’agent')}
              >
                <input
                  type="checkbox"
                  checked={feedback.enabled}
                  onChange={(e) => onFeedback(agent, e.target.checked)}
                />
                {t('Auto-correction')}
              </label>
              <span className="git-counts" data-testid="git-counts">
                {agent.commitsAhead > 0 && (
                  <span
                    title={t('{n} commit(s) de plus que {base}', {
                      n: agent.commitsAhead,
                      base: baseBranch,
                    })}
                  >
                    ↑{agent.commitsAhead}
                  </span>
                )}
                {agent.commitsBehind > 0 && (
                  <span
                    className="behind"
                    title={t('{n} commit(s) de {base} pas encore dans cette branche', {
                      n: agent.commitsBehind,
                      base: baseBranch,
                    })}
                  >
                    ↓{agent.commitsBehind}
                  </span>
                )}
              </span>
              <button className="button-secondary" onClick={() => onDiff(agent)}>
                {t('Diff et commit')}
                {agent.changedFiles.length > 0 && (
                  <span className="count">{agent.changedFiles.length}</span>
                )}
              </button>
              <button
                className="button-secondary"
                disabled={Boolean(blocker)}
                title={
                  blocker ??
                  t('Fusionner {branch} dans {base}', { branch: agent.branch, base: baseBranch })
                }
                onClick={() => onMerge(agent)}
              >
                {t('Fusionner')}
              </button>
              <button className="button-secondary" onClick={() => onPreview(agent)}>
                {t('Aperçu')}
              </button>
              <EngineSwitch agent={agent} />
            </div>
          </>
        }
      />
    </div>
  );
}

/** The AI programs an agent can switch between (ADR-0068). */
const ENGINE_NAMES: Record<EngineId, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  opencode: 'OpenCode',
};

/**
 * « Changer d'IA »: another AI takes over the same task, branch and files. Shown for an agent
 * whose terminal runs Claude Code or Codex.
 */
function EngineSwitch({ agent }: { agent: AgentInfo }) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const current = agent.command?.trim().split(/\s+/)[0] as EngineId | undefined;
  if (!current || !(current in ENGINE_NAMES)) return null;
  const others = (Object.keys(ENGINE_NAMES) as EngineId[]).filter((e) => e !== current);
  const change = async (target: EngineId) => {
    if (
      !confirm(
        t(
          'Remplacer {current} par {next} pour {agent} ? Même tâche, même branche, mêmes fichiers : il écrit sa passation, puis {next} reprend.',
          { current: ENGINE_NAMES[current], next: ENGINE_NAMES[target], agent: agent.name },
        ),
      )
    ) {
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await api.switchEngine(agent.id, target);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <select
        className="button-secondary"
        aria-label={t('Changer d’IA')}
        data-testid="engine-switch"
        value=""
        disabled={busy}
        title={t('IA actuelle : {ai}', { ai: ENGINE_NAMES[current] })}
        onChange={(e) => e.target.value && void change(e.target.value as EngineId)}
      >
        <option value="">
          {busy ? t('IA en cours de changement…') : t('IA : {ai}', { ai: ENGINE_NAMES[current] })}
        </option>
        {others.map((e) => (
          <option key={e} value={e}>
            {t('Passer à {ai}', { ai: ENGINE_NAMES[e] })}
          </option>
        ))}
      </select>
      {error && <span className="form-error">{error}</span>}
    </>
  );
}
