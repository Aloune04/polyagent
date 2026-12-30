import { useState } from 'react';
import type { ProjectState } from '@multi-ide/shared';
import { api } from '../lib/api';
import { locale, rich, t } from '../lib/i18n';
import { Modal } from './Modal';

interface Props {
  project: ProjectState;
  /** Opens the GitHub part of the settings (token for a private repository). */
  onGitHub: () => void;
  onClose: () => void;
}

/** Remote repository (GitHub, GitLab…) of the base branch, and push. */
export function RepoDialog({ project, onGitHub, onClose }: Props) {
  const [url, setUrl] = useState(project.remoteUrl ?? '');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const { baseBranch, push, unpushed } = project;

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const pushLabel =
    unpushed === undefined
      ? t('Pousser {branch}', { branch: baseBranch })
      : unpushed > 0
        ? t('Pousser {n} commit(s)', { n: unpushed })
        : t('Déjà à jour');

  return (
    <Modal title={t('Dépôt distant')} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => api.setRemote(url));
        }}
      >
        <label>
          {t('Adresse du dépôt')}
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={t('https://github.com/moi/projet.git')}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <p className="hint">
          {rich(
            'GitHub ou GitLab. Pour pousser en https, enregistrez un jeton d’accès dans {link} (ou lancez le serveur avec MULTI_IDE_GIT_TOKEN).',
            {
              link: (
                <button type="button" className="link-button" onClick={onGitHub}>
                  {t('Réglages, GitHub')}
                </button>
              ),
            },
          )}
        </p>
        <div className="form-actions">
          <button
            type="submit"
            className="button-secondary"
            disabled={busy || !url.trim() || url.trim() === project.remoteUrl}
          >
            {t('Enregistrer')}
          </button>
        </div>
      </form>
      <div className="repo-push">
        <p>
          {rich('La branche {branch} contient {n} commit(s).', {
            branch: <code>{baseBranch}</code>,
            n: project.baseCommits,
          })}
          {project.remoteUrl &&
            unpushed !== undefined &&
            ` ${unpushed > 0 ? t('{n} pas encore poussé(s).', { n: unpushed }) : t('Tout est poussé.')}`}
        </p>
        {push.status === 'error' && (
          <p className="form-error" data-testid="push-error">
            {push.message}
          </p>
        )}
        {push.status === 'success' && push.at && (
          <p className="hint" data-testid="push-success">
            {t('Dernier push réussi à {time}.', {
              time: new Date(push.at).toLocaleTimeString(locale),
            })}
          </p>
        )}
        {error && <p className="form-error">{error}</p>}
        <div className="form-actions">
          <button
            className="button"
            disabled={busy || !project.remoteUrl || push.status === 'pushing' || unpushed === 0}
            onClick={() => {
              if (
                confirm(
                  t('Pousser {branch} vers {url} ?', {
                    branch: baseBranch,
                    url: project.remoteUrl ?? '',
                  }),
                )
              ) {
                void run(() => api.push());
              }
            }}
          >
            {push.status === 'pushing' ? t('Push en cours…') : pushLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
