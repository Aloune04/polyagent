import { useEffect, useState } from 'react';
import type { CiSettings as Settings } from '@multi-ide/shared';
import { api } from '../lib/api';
import { rich, t } from '../lib/i18n';

/**
 * Réglages > Projet: send the branches of the agents to continuous integration once they are
 * done (ADR-0044). Off by default: turning it on sends their code to GitHub.
 */
export function CiSettings() {
  const [settings, setSettings] = useState<Settings>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let live = true;
    api
      .ciSettings()
      .then((s) => live && setSettings(s))
      .catch((err: unknown) => live && setError(err instanceof Error ? err.message : String(err)));
    return () => {
      live = false;
    };
  }, []);

  if (!settings) return error ? <p className="form-error">{error}</p> : null;

  const toggle = async (enabled: boolean) => {
    setError(undefined);
    try {
      await api.setCi(enabled);
      setSettings({ ...settings, enabled });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section className="form settings-section" data-testid="ci-settings">
      <h3>{t('Intégration continue des branches')}</h3>
      <label className="team-choice">
        <input
          type="checkbox"
          checked={settings.enabled}
          disabled={!settings.enabled && !settings.github}
          onChange={(e) => void toggle(e.target.checked)}
        />
        {t('Vérifier les branches des agents en intégration continue')}
      </label>
      <p className="hint">
        {rich(
          'Quand un agent a fini (build et vérifications légères verts), sa branche {branch} part sur GitHub et Polyagent lit ses vérifications toutes les minutes. Le code des branches d’agents quitte donc ce PC. Jamais la branche de base : la pousser reste votre geste. Le jeton GitHub doit pouvoir lire « Checks » et « Commit statuses ».',
          {
            // i18n-ignore : branch name
            branch: <code>agent/…</code>,
          },
        )}
      </p>
      {!settings.remote && (
        <p className="hint">{t('Le projet n’a pas de dépôt distant : rien ne peut partir.')}</p>
      )}
      {settings.remote && !settings.github && (
        <p className="hint">
          {t('Le dépôt distant n’est pas sur GitHub : ses vérifications ne sont pas lues.')}
        </p>
      )}
      {error && <p className="form-error">{error}</p>}
    </section>
  );
}
