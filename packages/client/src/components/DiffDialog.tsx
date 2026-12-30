import { useCallback, useEffect, useState } from 'react';
import type { AgentInfo, DiffResponse } from '@multi-ide/shared';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { BuildBadge } from './BuildBadge';
import { Modal } from './Modal';

interface Props {
  agent: AgentInfo;
  onClose: () => void;
}

export function DiffDialog({ agent, onClose }: Props) {
  const [diff, setDiff] = useState<DiffResponse>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const changeKey = `${agent.changedFiles.join('|')}#${agent.commitsAhead}#${agent.build.run}`;
  const load = useCallback(() => {
    api.diff(agent.id).then(setDiff, (err: Error) => setError(err.message));
  }, [agent.id]);
  useEffect(load, [load, changeKey]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      setMessage('');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const { build } = agent;
  const canCommit =
    agent.changedFiles.length > 0 && build.status === 'success' && !build.stale && !busy;

  return (
    <Modal title={t('Diff de {agent}', { agent: agent.name })} onClose={onClose} wide>
      <div className="diff-meta">
        <code>{agent.branch}</code>
        <BuildBadge build={build} />
        <span>
          {t('{files} fichier(s) non commité(s), {commits} commit(s)', {
            files: agent.changedFiles.length,
            commits: agent.commitsAhead,
          })}
        </span>
      </div>
      <pre className="diff" data-testid="diff">
        {diff === undefined
          ? t('Chargement…')
          : diff.diff
            ? diff.diff.split('\n').map((line, i) => (
                <span key={i} className={diffClass(line)}>
                  {line}
                  {'\n'}
                </span>
              ))
            : t('Aucune différence avec la branche principale.')}
      </pre>
      {error && <p className="form-error">{error}</p>}
      <div className="commit-row">
        <input
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={`${agent.name} : ${agent.task || 'modifications'}`}
          aria-label={t('Message de commit')}
        />
        <button
          className="button"
          disabled={!canCommit}
          title={canCommit ? undefined : t('Il faut des modifications et un build réussi')}
          onClick={() => run(() => api.commit(agent.id, message))}
        >
          {t('Commiter')}
        </button>
        <button
          className="button-danger"
          disabled={agent.changedFiles.length === 0 || busy}
          onClick={() => {
            if (confirm(t('Annuler toutes les modifications non commitées de cet agent ?'))) {
              void run(() => api.discard(agent.id));
            }
          }}
        >
          {t('Annuler les modifs')}
        </button>
      </div>
    </Modal>
  );
}

export function diffClass(line: string): string | undefined {
  if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff '))
    return 'diff-file';
  if (line.startsWith('@@')) return 'diff-hunk';
  if (line.startsWith('+')) return 'diff-add';
  if (line.startsWith('-')) return 'diff-del';
  return undefined;
}
