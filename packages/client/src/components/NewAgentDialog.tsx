import { useEffect, useState, type FormEvent } from 'react';
import type {
  CreateAgentRequest,
  MyAi,
  OpenLegiService,
  RolesResponse,
  ShellInfo,
} from '@multi-ide/shared';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { readAgentDefaults, saveAgentDefaults } from '../lib/agentDefaults';
import { Modal } from './Modal';
import { TeamPicker } from './TeamsDialog';
import { ModelSelect, sourcesOf } from './ModelSelect';

/** Agent CLIs offered by default; any other command can be typed in. */
const PRESETS = [
  { value: 'fake:composant', label: t('Agent factice : ajoute un composant') },
  { value: 'fake:erreur', label: t('Agent factice : erreur puis correction') },
  { value: 'fake:question', label: t('Agent factice : pose une question') },
  { value: 'claude', label: 'Claude Code (claude)' },
  { value: 'codex', label: 'Codex (codex)' },
  { value: 'gemini', label: 'Gemini CLI (gemini)' },
  { value: 'aider', label: 'Aider (aider)' },
  { value: 'shell', label: t('Shell seul, sans agent') },
  { value: 'custom', label: t('Autre commande…') },
];

/** What was typed, kept if the dialog closes before the agent is created. */
interface Draft {
  name: string;
  task: string;
  roleId: string;
  teams?: string[];
}

const DRAFT_KEY = 'polyagent.nouvel-agent';

const OPENLEGI_NAMES: Record<OpenLegiService, string> = {
  legifrance: 'Légifrance', // i18n-ignore : proper noun
  eurlex: 'EUR-Lex',
  rne: t('Registre national des entreprises'),
  bodacc: 'BODACC',
  bofip: 'BOFiP',
};

function readDraft(): Draft | undefined {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Draft) : undefined;
  } catch {
    return undefined;
  }
}

function saveDraft(draft?: Draft): void {
  try {
    if (draft) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // private browsing: the draft is simply not kept
  }
}

interface Props {
  /** Role chosen when the dialog opens (the « Chef de projet » button). */
  initialRole?: string;
  /** Shells the server can run; the choice is only offered when there are several. */
  shells: ShellInfo[];
  shell?: string;
  onShellChange: (id: string) => void;
  onCreate: (request: CreateAgentRequest) => Promise<void>;
  onClose: () => void;
}

export function NewAgentDialog({
  initialRole,
  shells,
  shell,
  onShellChange,
  onCreate,
  onClose,
}: Props) {
  // A draft for another role than the one asked for is left aside.
  const [draft] = useState(() => {
    const saved = readDraft();
    return saved && (!initialRole || saved.roleId === initialRole) ? saved : undefined;
  });
  const [name, setName] = useState(draft?.name ?? '');
  const [task, setTask] = useState(draft?.task ?? '');
  const [defaults] = useState(readAgentDefaults);
  const [preset, setPreset] = useState(
    PRESETS.some((p) => p.value === defaults.preset) || defaults.preset?.startsWith('ia:')
      ? defaults.preset!
      : PRESETS[0].value,
  );
  // « Mes IA » (ADR-0069): chosen by name, each with its tool, key and address.
  const [myAis, setMyAis] = useState<MyAi[]>([]);
  const mine = preset.startsWith('ia:') ? myAis.find((a) => `ia:${a.id}` === preset) : undefined;
  const [custom, setCustom] = useState(defaults.custom ?? '');
  const [models, setModels] = useState<Record<string, string>>(defaults.models ?? {});
  const [catalog, setCatalog] = useState<RolesResponse>({ roles: [], teams: [], selected: [] });
  const [teams, setTeams] = useState<string[]>([]);
  const [roleId, setRoleId] = useState('');
  // Whether an OpenLegi token is there, for the roles reading the law through OpenLegi.
  const [openlegi, setOpenlegi] = useState<boolean>();
  const role = catalog.roles.find((r) => r.id === roleId);
  // The chefs receive an objective, the others a task.
  const leads = role?.tools === 'polyagent';
  // The chef de projet calls on the teams chosen here, each through its chef.
  const coordinates = leads && !role?.leadOf;

  /** A role brings its AI and model, which can still be changed. */
  const chooseRole = (id: string, roles = catalog.roles) => {
    setRoleId(id);
    const chosen = roles.find((r) => r.id === id);
    if (!chosen?.ai) return;
    const known = PRESETS.some((p) => p.value === chosen.ai && !p.value.startsWith('fake:'));
    const next = known ? chosen.ai : 'custom';
    if (!known) setCustom(chosen.ai);
    setPreset(next);
    setModels((m) => ({ ...m, [next]: chosen.model ?? '' }));
  };

  useEffect(() => {
    api.settings().then(
      (s) => {
        setOpenlegi(s.openlegi.token || s.openlegi.env);
      },
      () => {},
    );
    api.myAis().then(
      (loaded) => {
        setMyAis(loaded.ais.filter((a) => a.ready));
        // An AI of the list chosen last time and gone since: back to the first choice.
        setPreset((p) =>
          p.startsWith('ia:') && !loaded.ais.some((a) => a.ready && `ia:${a.id}` === p)
            ? PRESETS[0].value
            : p,
        );
      },
      () => {},
    );
    api.roles().then(
      (loaded) => {
        setCatalog(loaded);
        setTeams(draft?.teams ?? loaded.selected);
        const start = initialRole ?? draft?.roleId;
        if (start) chooseRole(start, loaded.roles);
      },
      () => {},
    );
    // Loaded once, when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const model = models[preset] ?? '';
  // Only a real AI takes a model; a provider of « Mes IA » (DeepSeek, Ollama…) has its own.
  const takesModel = preset.startsWith('ia:')
    ? Boolean(mine && ['claude', 'codex', 'opencode'].includes(mine.kind))
    : !preset.startsWith('fake:') && preset !== 'shell';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // Kept while typing: closing by mistake (Échap, ×) does not lose it.
  const loaded = catalog.teams.length > 0;
  useEffect(() => {
    // Before the roles are loaded, the role and teams are not known yet.
    if (loaded) saveDraft({ name, task, roleId, teams });
    else if (name || task)
      saveDraft({ name, task, roleId: draft?.roleId ?? '', teams: draft?.teams });
  }, [loaded, name, task, roleId, teams, draft]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // The dialog closes as soon as the agent exists; its start is followed on the page.
    const request: CreateAgentRequest = { name: name || role?.name, task, shell, wait: false };
    if (preset.startsWith('fake:')) request.fake = preset.slice(5) as CreateAgentRequest['fake'];
    else if (preset.startsWith('ia:')) request.ia = preset.slice(3);
    else if (preset === 'custom') request.command = custom;
    // No AI: said explicitly, or the role would bring its own.
    else request.command = preset === 'shell' ? '' : preset;
    if (takesModel) request.model = model.trim();
    if (role) request.role = role.id;
    if (coordinates && teams.length === 0) {
      setError(t('Choisissez au moins une équipe pour le chef de projet.'));
      return;
    }
    setBusy(true);
    try {
      const chosen = catalog.teams.map((team) => team.id).filter((id) => teams.includes(id));
      if (coordinates && chosen.join() !== catalog.selected.join()) await api.setTeams(chosen);
      await onCreate(request);
      saveAgentDefaults({ preset, custom, models });
      saveDraft(undefined);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={t('Nouvel agent')} onClose={onClose} persistent>
      <form className="form" onSubmit={submit}>
        <label>
          {t('Rôle')}
          <select value={roleId} onChange={(e) => chooseRole(e.target.value)}>
            <option value="">{t('Aucun : un agent seul')}</option>
            {catalog.roles
              .filter((r) => r.tools && !r.leadOf)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            {catalog.teams.map((team) => (
              <optgroup key={team.id} label={team.name}>
                {/* The team's chef first. */}
                {[...(team.lead ? [team.lead] : []), ...team.roles]
                  .map((id) => catalog.roles.find((r) => r.id === id))
                  .filter((r) => r !== undefined)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        {role && (
          <p className="hint" data-testid="role-description">
            {role.description}
            {coordinates &&
              ' ' +
                t(
                  'Il attend votre « oui » sur son plan, puis crée le chef de chaque équipe cochée. Personne ne fusionne ni ne pousse à votre place.',
                )}
            {role.leadOf &&
              ' ' +
                t(
                  'Créé par vous, il attend votre « oui » sur son plan avant de créer les agents de son équipe. Il ne fusionne ni ne pousse jamais.',
                )}
          </p>
        )}
        {role?.mcp && (
          <p className={openlegi === false ? 'form-error' : 'hint'} data-testid="role-openlegi">
            {t('Sources OpenLegi : {sources}.', {
              sources: role.mcp.map((m) => OPENLEGI_NAMES[m]).join(', '),
            })}
            {openlegi === false &&
              ' ' +
                t(
                  'Aucun jeton OpenLegi : enregistrez-le dans Réglages, onglet OpenLegi, sinon ses références seront « à vérifier ».',
                )}
          </p>
        )}
        {coordinates && (
          <TeamPicker
            legend={t('Équipes du projet')}
            catalog={catalog}
            selected={teams}
            onChange={setTeams}
          />
        )}
        <label>
          {t('Nom')}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={role?.name ?? t('Agent 1')}
          />
        </label>
        <label>
          {leads ? t('Objectif') : t('Tâche')}
          <input
            value={task}
            onChange={(e) => setTask(e.target.value)}
            placeholder={
              coordinates
                ? t('Facultatif : sans objectif, il propose la suite d’après la documentation')
                : leads
                  ? t('Ajouter un espace client avec connexion')
                  : t('Ajouter une liste de tâches')
            }
          />
        </label>
        <label>
          {t('IA lancée dans le terminal')}
          <select value={preset} onChange={(e) => setPreset(e.target.value)}>
            {myAis.length > 0 && (
              <optgroup label={t('Mes IA')}>
                {myAis.map((a) => (
                  <option key={a.id} value={`ia:${a.id}`}>
                    {a.name}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label={myAis.length > 0 ? t('Autres') : t('Programmes')}>
              {PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        {takesModel && (
          <label>
            {t('Modèle')}
            <ModelSelect
              value={model}
              onChange={(next) => setModels((m) => ({ ...m, [preset]: next }))}
              sources={sourcesOf(mine ? mine.engine : preset)}
              testId="new-agent-model"
            />
          </label>
        )}
        {shells.length > 1 && (
          <label>
            {t('Terminal')}
            <select value={shell} onChange={(e) => onShellChange(e.target.value)}>
              {shells.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {preset === 'custom' && (
          <label>
            {t('Commande')}
            <input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="mon-agent --flag"
            />
          </label>
        )}
        <p className="hint">
          {t(
            "L'agent travaille dans son propre worktree git, sur une branche dédiée. L'IA choisie doit être installée sur la machine qui fait tourner le serveur. L’IA, le modèle et le terminal choisis sont proposés par défaut pour l’agent suivant.",
          )}
        </p>
        {error && <p className="form-error">{error}</p>}
        <div className="form-actions">
          <button
            type="button"
            className="button-secondary"
            onClick={() => {
              saveDraft(undefined);
              onClose();
            }}
          >
            {t('Annuler')}
          </button>
          <button type="submit" className="button" disabled={busy}>
            {busy ? t('Création…') : t("Créer l'agent")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
