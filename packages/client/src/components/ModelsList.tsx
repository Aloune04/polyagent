import { useState } from 'react';
import { locale, t } from '../lib/i18n';
import { groupModels, refreshModels, useModels } from './ModelSelect';

/** The models each AI announces here: those of every list of Polyagent, re-read on request. */
export function ModelsList() {
  const catalog = useModels();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const refresh = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await refreshModels();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  const groups = groupModels(catalog?.models ?? []);
  return (
    <div className="models-list" data-testid="models-list">
      <h3>{t('Modèles disponibles')}</h3>
      <p className="hint">
        {t(
          'Lus auprès de chaque IA installée (et d’Ollama) : ce sont eux que proposent les listes « Modèle » de Polyagent. « Autre… » reste possible pour un modèle tout juste sorti.',
        )}
        {catalog?.at
          ? t(' Dernière lecture : {at}.', { at: new Date(catalog.at).toLocaleString(locale) })
          : ''}
      </p>
      <button
        type="button"
        className="button-secondary"
        disabled={busy || catalog?.refreshing}
        onClick={() => void refresh()}
      >
        {busy || catalog?.refreshing ? t('Lecture des modèles…') : t('Actualiser')}
      </button>
      {groups.map(([group, models]) => (
        <details key={group}>
          <summary>
            {t(models.length > 1 ? '{group} : {n} modèles' : '{group} : {n} modèle', {
              group,
              n: models.length,
            })}
          </summary>
          <ul>
            {models.map((m) => (
              <li key={m.value}>{m.label}</li>
            ))}
          </ul>
        </details>
      ))}
      {error && <p className="form-error">{error}</p>}
    </div>
  );
}
