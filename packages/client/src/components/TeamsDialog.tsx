import { useEffect, useState, type FormEvent } from 'react';
import type { RolesResponse } from '@multi-ide/shared';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { Modal } from './Modal';

interface PickerProps {
  /** Title of the list, when the dialog does not already give it. */
  legend?: string;
  catalog: RolesResponse;
  selected: string[];
  onChange: (selected: string[]) => void;
}

/** One checkbox per team, with its chef and its roles: the teams the chef de projet calls on. */
export function TeamPicker({ legend, catalog, selected, onChange }: PickerProps) {
  const name = (id?: string) => catalog.roles.find((r) => r.id === id)?.name;
  // « Designer UX » reads « designer UX » inside a sentence; « SEO » stays as it is.
  const lower = (text?: string) =>
    text && /^\p{Lu}\p{Ll}/u.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
  const members = (ids: string[]) =>
    ids
      .map((id) => lower(name(id)))
      .filter(Boolean)
      .join(', ');
  return (
    <fieldset className="team-picker" data-testid="team-picker">
      {legend && <legend>{legend}</legend>}
      {catalog.teams.map((team) => (
        <label key={team.id} className="team-choice">
          <input
            type="checkbox"
            checked={selected.includes(team.id)}
            onChange={(e) =>
              onChange(
                e.target.checked ? [...selected, team.id] : selected.filter((id) => id !== team.id),
              )
            }
          />
          <span>
            <strong>{team.name}</strong>
            <small>
              {team.lead
                ? t('{lead}, puis {roles}', {
                    lead: String(name(team.lead)),
                    roles: members(team.roles),
                  })
                : members(team.roles)}
            </small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** Chooses the teams of the project once the chef de projet is running. */
export function TeamsDialog({ onClose }: { onClose: () => void }) {
  const [catalog, setCatalog] = useState<RolesResponse>();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    api.roles().then(
      (loaded) => {
        setCatalog(loaded);
        setSelected(loaded.selected);
      },
      (err: Error) => setError(err.message),
    );
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.setTeams(selected);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={t('Équipes du projet')} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <p className="hint">
          {t(
            'Le chef de projet fait appel aux équipes cochées, chacune par son chef d’équipe. Vous pouvez toujours créer vous-même un agent de n’importe quelle équipe.',
          )}
        </p>
        {catalog && <TeamPicker catalog={catalog} selected={selected} onChange={setSelected} />}
        {error && <p className="form-error">{error}</p>}
        <div className="form-actions">
          <button type="button" className="button-secondary" onClick={onClose}>
            {t('Annuler')}
          </button>
          <button type="submit" className="button" disabled={busy || !catalog}>
            {busy ? t('Enregistrement…') : t('Enregistrer')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
