import { useEffect, useState } from 'react';
import type { AiRestriction, AiRestrictionResponse, RoleInfo } from '@multi-ide/shared';
import { api } from '../lib/api';
import { t } from '../lib/i18n';

/**
 * « IA permises » (ADR-0069, step 3): this project, or a role in it, limited to some AIs of
 * « Mes IA », for sensitive data. Nothing checked: no restriction. Neither a chef's choice, nor
 * an escalation, nor a switch on a limit goes outside it.
 */
export function AiRestrictionSettings() {
  const [state, setState] = useState<AiRestrictionResponse>();
  const [draft, setDraft] = useState<AiRestriction>({ projet: [], roles: {} });
  const [roles, setRoles] = useState<RoleInfo[]>([]);
  const [adding, setAdding] = useState('');
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.aiRestriction().then(
      (next) => {
        setState(next);
        setDraft(next.restriction);
      },
      (err: unknown) => setError(String(err)),
    );
    api.roles().then(
      (r) => setRoles(r.roles),
      () => {},
    );
  }, []);

  if (!state) return error ? <p className="form-error">{error}</p> : null;

  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  const roleName = (id: string) => roles.find((r) => r.id === id)?.name ?? id;

  const save = async () => {
    setBusy(true);
    setError(undefined);
    setSaved(false);
    try {
      const next = await api.setAiRestriction(draft);
      setState(next);
      setDraft(next.restriction);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const checks = (chosen: string[], onChange: (next: string[]) => void, name: string) => (
    <div className="ai-restriction-checks" role="group" aria-label={name}>
      {state.ais.map((ai) => (
        <label key={ai.id}>
          <input
            type="checkbox"
            checked={chosen.includes(ai.id)}
            onChange={() => onChange(toggle(chosen, ai.id))}
          />{' '}
          {ai.name}
        </label>
      ))}
    </div>
  );

  return (
    <div className="settings-section" data-testid="ai-restriction">
      <h3>{t('IA permises')}</h3>
      <p className="hint">
        {t(
          'Pour des données sensibles : ce projet, ou un rôle de ce projet, n’utilise que les IA cochées. Ni le choix d’un chef, ni l’escalade, ni la bascule sur limite n’en sortent ; sans IA permise prête, l’agent attend et un message vous prévient. Rien de coché : toutes vos IA.',
        )}
      </p>
      {state.ais.length === 0 ? (
        <p className="hint">{t('Ajoutez d’abord vos IA dans Réglages > IA.')}</p>
      ) : (
        <>
          <h4>{t('Tout le projet')}</h4>
          {checks(draft.projet, (projet) => setDraft({ ...draft, projet }), t('Tout le projet'))}
          <h4>{t('Par rôle')}</h4>
          {Object.entries(draft.roles).map(([role, list]) => (
            <div key={role} data-testid={`ai-restriction-role-${role}`}>
              <strong>{roleName(role)}</strong>
              {checks(
                list,
                (next) => setDraft({ ...draft, roles: { ...draft.roles, [role]: next } }),
                roleName(role),
              )}
            </div>
          ))}
          <label>
            {t('Limiter un rôle :')}{' '}
            <select
              value={adding}
              onChange={(e) => {
                const role = e.target.value;
                setAdding('');
                if (role && !draft.roles[role]) {
                  setDraft({ ...draft, roles: { ...draft.roles, [role]: [] } });
                }
              }}
            >
              <option value="">{t('Choisir un rôle…')}</option>
              {roles
                .filter((r) => !draft.roles[r.id])
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
          </label>
          <div>
            <button className="button" disabled={busy} onClick={() => void save()}>
              {t('Enregistrer')}
            </button>
            {saved && <span className="hint"> {t('Enregistré.')}</span>}
          </div>
        </>
      )}
      {error && <p className="form-error">{error}</p>}
      {state.outside.length > 0 && (
        <p className="form-error" data-testid="ai-restriction-outside">
          {t('Hors des IA permises, à changer (bouton IA de l’agent) : {agents}.', {
            agents: state.outside.map((a) => `${a.name}${a.ai ? ` (${a.ai})` : ''}`).join(', '),
          })}
        </p>
      )}
    </div>
  );
}
