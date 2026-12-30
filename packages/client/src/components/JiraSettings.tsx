import { useState, type FormEvent } from 'react';
import type { JiraTestResponse, SettingsResponse } from '@multi-ide/shared';
import { api, jiraAccessChanged } from '../lib/api';
import { rich, t } from '../lib/i18n';

/**
 * The access to Jira (ADR-0051), Cloud or Server / Data Center: the site, the e-mail (Cloud) or
 * the user name (Server with a password), and the token. « Tester » says which Jira it is, who
 * the token belongs to and its projects. The token stays on this computer and never comes back.
 */
export function JiraSettings({
  settings,
  onChange,
}: {
  settings: SettingsResponse;
  onChange: (settings: SettingsResponse) => void;
}) {
  const { jira } = settings;
  const [site, setSite] = useState(jira.site ?? '');
  const [user, setUser] = useState(jira.user ?? '');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [tested, setTested] = useState<JiraTestResponse>();

  const run = async (action: () => Promise<void>) => {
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

  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      onChange(await api.setJira({ site, user, ...(token ? { token } : {}) }));
      jiraAccessChanged();
      setToken('');
      setTested(await api.testJira());
    });
  };

  return (
    <form className="form settings-section" onSubmit={save} data-testid="jira-settings">
      <p className="hint">
        {rich(
          'Jira Cloud : l’adresse du site ({url}), votre e-mail et un jeton d’API. Jira Server ou Data Center : l’adresse, et un jeton d’accès personnel (sans identifiant), ou votre identifiant et votre mot de passe. Polyagent reconnaît seul lequel. Le jeton reste sur cet ordinateur et n’est jamais donné aux agents.',
          { url: <code>{t('https://votre-site.atlassian.net')}</code> },
        )}
      </p>
      {jira.token && (
        <p className="settings-current" data-testid="jira-status">
          {rich('Accès enregistré pour {site}, jeton {hint}.', {
            site: <strong>{jira.site}</strong>,
            hint: <code>{jira.hint}</code>,
          })}
        </p>
      )}
      <label>
        {t('Adresse du site')}
        <input
          value={site}
          placeholder={t('https://votre-site.atlassian.net')}
          onChange={(e) => setSite(e.target.value)}
        />
      </label>
      <label>
        {t('E-mail (Cloud) ou identifiant (Server avec mot de passe)')}
        <input value={user} autoComplete="username" onChange={(e) => setUser(e.target.value)} />
      </label>
      <label>
        {jira.token ? t('Remplacer le jeton (laisser vide pour le garder)') : t('Jeton')}
        <input
          type="password"
          value={token}
          autoComplete="off"
          onChange={(e) => setToken(e.target.value)}
        />
      </label>
      {error && <p className="form-error">{error}</p>}
      {tested && (
        <p className="hint" role="status" data-testid="jira-tested">
          {rich(
            tested.projects.length > 1
              ? 'Connecté à Jira {kind} en tant que {user} : {n} projets{keys}.'
              : 'Connecté à Jira {kind} en tant que {user} : {n} projet{keys}.',
            {
              kind: tested.kind === 'cloud' ? 'Cloud' : 'Server / Data Center',
              user: <strong>{tested.user}</strong>,
              n: tested.projects.length,
              keys:
                tested.projects.length > 0 &&
                ` (${tested.projects
                  .slice(0, 5)
                  .map((p) => p.key)
                  .join(', ')}${tested.projects.length > 5 ? '…' : ''})`,
            },
          )}
        </p>
      )}
      <div className="form-actions">
        {jira.token && (
          <button
            type="button"
            className="button-secondary"
            disabled={busy}
            onClick={() => void run(async () => setTested(await api.testJira()))}
          >
            {t('Tester')}
          </button>
        )}
        {jira.token && (
          <button
            type="button"
            className="link-button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                onChange(await api.setJira({ token: '' }));
                jiraAccessChanged();
                setTested(undefined);
                setSite('');
                setUser('');
              })
            }
          >
            {t('Retirer l’accès')}
          </button>
        )}
        <button
          type="submit"
          className="button-secondary"
          disabled={busy || !site.trim() || (!jira.token && !token)}
        >
          {t('Enregistrer et tester')}
        </button>
      </div>
    </form>
  );
}
