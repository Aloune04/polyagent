import { useEffect, useState, type FormEvent } from 'react';
import type {
  CloneProjectRequest,
  FoldersResponse,
  GitHubRepo,
  NewProjectRequest,
  ProjectTemplate,
  SettingsResponse,
  ToolsResponse,
} from '@multi-ide/shared';
import { api } from '../lib/api';
import { rich, t } from '../lib/i18n';
import { CompetencesSettings } from './CompetencesSettings';
import { CostsSettings } from './CostsSettings';
import { TimeSettings } from './TimeSettings';
import { DevicesSettings } from './DevicesSettings';
import { JiraSettings } from './JiraSettings';
import { ThemeSettings } from './ThemeSettings';
import { VerificationsSettings } from './VerificationsSettings';
import { CiSettings } from './CiSettings';
import { Modal } from './Modal';
import { ModelsList } from './ModelsList';
import { DifficultyGrid } from './DifficultyGrid';
import { MyAisSettings } from './MyAisSettings';
import { AiRestrictionSettings } from './AiRestrictionSettings';
import { VoiceSettings } from './VoiceSettings';

export type SettingsTab =
  | 'projet'
  | 'github'
  | 'openlegi'
  | 'jira'
  | 'voix'
  | 'apparence'
  | 'fournisseurs'
  | 'outils'
  | 'competences'
  | 'couts'
  | 'temps'
  | 'telephone';
export type ProjectAction = 'ouvrir' | 'cloner' | 'nouveau';
type Action = ProjectAction;

const ACTIONS: { value: Action; label: string }[] = [
  { value: 'ouvrir', label: t('Ouvrir un dossier') },
  { value: 'cloner', label: t('Cloner depuis GitHub') },
  { value: 'nouveau', label: t('Nouveau projet') },
];

interface Props {
  onInstallation?: () => void;
  onGuide: () => void;
  /** Agents of the open project: they stop when another project is opened. */
  agentCount: number;
  initialTab?: SettingsTab;
  /** Opens the project in a new tab, beside the others, instead of in place of this one. */
  adding?: boolean;
  /** What the project tab shows first: open a folder, clone, or create a project. */
  initialAction?: ProjectAction;
  /** A project was opened: the id of its tab. */
  onOpened?: (id: string) => void;
  onClose: () => void;
}

/**
 * Settings of the IDE: the project it works on, the GitHub and OpenLegi tokens, the tools of
 * the roles and the versions of their sheets.
 */
export function SettingsDialog({
  onInstallation,
  onGuide,
  agentCount,
  initialTab = 'projet',
  adding = false,
  initialAction,
  onOpened,
  onClose,
}: Props) {
  const [settings, setSettings] = useState<SettingsResponse>();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [error, setError] = useState<string>();

  useEffect(() => {
    api.settings().then(setSettings, (err: Error) => setError(err.message));
  }, []);

  return (
    <Modal
      title={adding ? t('Ouvrir un autre projet') : t('Réglages')}
      onClose={onClose}
      persistent
      className="settings-modal"
    >
      {adding && tab === 'github' && (
        <button className="link-button" onClick={() => setTab('projet')}>
          {t('Revenir au projet')}
        </button>
      )}
      {!adding && (
        <div className="segmented settings-tabs" role="tablist" aria-label={t('Réglages')}>
          {(
            [
              'projet',
              'github',
              'openlegi',
              'jira',
              'voix',
              'apparence',
              'fournisseurs',
              'outils',
              'competences',
              'couts',
              'temps',
              'telephone',
            ] as const
          ).map((id) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? 'active' : ''}
              onClick={() => setTab(id)}
            >
              {TAB_NAMES[id]}
            </button>
          ))}
        </div>
      )}
      {error && <p className="form-error">{error}</p>}
      {onInstallation && tab === 'projet' && (
        <button className="link-button" onClick={onInstallation}>
          {t('Configuration guidée')}
        </button>
      )}
      {settings && tab === 'projet' && (
        <ProjectSettings
          onGuide={onGuide}
          settings={settings}
          agentCount={agentCount}
          adding={adding}
          initialAction={initialAction}
          onDone={(id) => {
            onOpened?.(id);
            onClose();
          }}
          onGitHub={() => setTab('github')}
        />
      )}
      {settings && tab === 'projet' && !adding && (
        <TerminalLimit settings={settings} onChange={setSettings} />
      )}
      {settings && tab === 'projet' && !adding && (
        <QuotaPause settings={settings} onChange={setSettings} />
      )}
      {settings && tab === 'projet' && !adding && <PreparationSettings />}
      {settings && tab === 'projet' && !adding && <VerificationsSettings />}
      {settings && tab === 'projet' && !adding && <CiSettings />}
      {settings && tab === 'projet' && !adding && <AiRestrictionSettings />}
      {settings && tab === 'github' && (
        <GitHubSettings settings={settings} onChange={setSettings} />
      )}
      {settings && tab === 'openlegi' && (
        <OpenLegiSettings settings={settings} onChange={setSettings} />
      )}
      {settings && tab === 'jira' && <JiraSettings settings={settings} onChange={setSettings} />}
      {settings && tab === 'voix' && <VoiceSettings settings={settings} onChange={setSettings} />}
      {tab === 'apparence' && <ThemeSettings />}
      {settings && tab === 'fournisseurs' && (
        <>
          <MyAisSettings />
          <DifficultyGrid />
          <ModelsList />
        </>
      )}
      {tab === 'outils' && <ToolsSettings />}
      {tab === 'competences' && <CompetencesSettings />}
      {tab === 'couts' && <CostsSettings />}
      {tab === 'temps' && <TimeSettings />}
      {tab === 'telephone' && <DevicesSettings />}
    </Modal>
  );
}

/**
 * The share of a quota past which the agents of an AI pause cleanly when no other AI is free
 * (ADR-0073): they finish their turn, write their handoff, sleep and wake when it is back.
 */
function QuotaPause({
  settings,
  onChange,
}: {
  settings: SettingsResponse;
  onChange: (settings: SettingsResponse) => void;
}) {
  const current = settings.quotaPause;
  const [value, setValue] = useState(String(current));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setSaved(false);
    try {
      const next = await api.setQuotaPause(Number(value));
      onChange(next);
      setValue(String(next.quotaPause));
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="form settings-section quota-pause" onSubmit={save}>
      <label>
        {t('Pause propre quand le quota d’une IA dépasse (%)')}
        <input
          type="number"
          min={50}
          max={99}
          value={value}
          data-testid="quota-pause"
          onChange={(e) => {
            setValue(e.target.value);
            setSaved(false);
          }}
        />
      </label>
      <p className="hint">
        {t(
          'Au-delà, le nouveau travail passe à une autre IA. S’il n’y en a aucune de disponible, les agents de cette IA finissent leur tour, écrivent leur passation et se mettent en veille ; ils reprennent seuls au retour du quota. Lu sur Claude Code et Codex.',
        )}
      </p>
      {error && <p className="form-error">{error}</p>}
      {saved && (
        <p className="hint" role="status">
          {t('Enregistré : pause à {n} %.', { n: settings.quotaPause })}
        </p>
      )}
      <div className="form-actions">
        <button
          type="submit"
          className="button-secondary"
          disabled={busy || !value || Number(value) === current}
        >
          {t('Enregistrer')}
        </button>
      </div>
    </form>
  );
}

/**
 * The most terminals active at once, agents included, all tabs together: changed at once,
 * kept for the next starts.
 */
function TerminalLimit({
  settings,
  onChange,
}: {
  settings: SettingsResponse;
  onChange: (settings: SettingsResponse) => void;
}) {
  const { active, max } = settings.terminals;
  const [value, setValue] = useState(String(max));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setSaved(false);
    try {
      const next = await api.setMaxTerminals(Number(value));
      onChange(next);
      setValue(String(next.terminals.max));
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="form settings-section terminal-limit" onSubmit={save}>
      <label>
        {t('Terminaux actifs au maximum, tous les onglets ensemble ({n} ouverts)', { n: active })}
        <input
          type="number"
          min={1}
          max={64}
          value={value}
          data-testid="terminal-limit"
          onChange={(e) => {
            setValue(e.target.value);
            setSaved(false);
          }}
        />
      </label>
      <p className="hint">
        {t(
          'Chaque agent prend un terminal et son IA (Claude Code : quelques centaines de Mo). Les aperçus ne tournent que dans l’onglet devant.',
        )}
      </p>
      {error && <p className="form-error">{error}</p>}
      {saved && (
        <p className="hint" role="status">
          {t('Enregistré : {n} terminaux au maximum.', { n: settings.terminals.max })}
        </p>
      )}
      <div className="form-actions">
        <button
          type="submit"
          className="button-secondary"
          disabled={busy || !value || Number(value) === max}
        >
          {t('Enregistrer')}
        </button>
      </div>
    </form>
  );
}

/**
 * The scripts that prepare an agent's worktree before its AI starts, and tidy it before it goes
 * (ADR-0049). Kept by Polyagent, never in the repository.
 */
function PreparationSettings() {
  const [setup, setSetup] = useState('');
  const [cleanup, setCleanup] = useState('');
  const [proposal, setProposal] = useState('');
  const [saved, setSaved] = useState<{ setup: string; cleanup: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .preparation()
      .then((p) => {
        if (!live) return;
        setSetup(p.setup ?? '');
        setCleanup(p.cleanup ?? '');
        setProposal(p.proposal);
        setSaved({ setup: p.setup ?? '', cleanup: p.cleanup ?? '' });
      })
      .catch((err: unknown) => live && setError(err instanceof Error ? err.message : String(err)));
    return () => {
      live = false;
    };
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setDone(false);
    try {
      const next = await api.setPreparation({ setup, cleanup });
      setSaved({ setup: next.setup ?? '', cleanup: next.cleanup ?? '' });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (!saved) return null;
  const changed = setup !== saved.setup || cleanup !== saved.cleanup;
  return (
    <form className="form settings-section preparation" onSubmit={save}>
      <h3>{t('Préparation des agents')}</h3>
      <p className="hint">
        {rich(
          'Tourne dans le dossier d’un nouvel agent avant le lancement de son IA : copier un `.env`, installer des dépendances. Variables : {base} (dossier du projet), {worktree}, {agent}. Écrit pour sh (Git Bash sous Windows). Gardé par Polyagent, jamais dans le dépôt.',
          {
            base: <code>$POLYAGENT_BASE</code>,
            worktree: <code>$POLYAGENT_WORKTREE</code>,
            agent: <code>$POLYAGENT_AGENT</code>,
          },
        )}
      </p>
      <label>
        {t('Script de préparation')}
        <textarea
          rows={4}
          spellCheck={false}
          value={setup}
          data-testid="preparation-setup"
          placeholder={proposal || 'cp "$POLYAGENT_BASE/.env" .env'}
          onChange={(e) => {
            setSetup(e.target.value);
            setDone(false);
          }}
        />
      </label>
      {proposal && !setup && (
        <p className="hint">
          {t('Proposé d’après le projet.')}{' '}
          <button type="button" className="link-button" onClick={() => setSetup(proposal)}>
            {t('Reprendre la proposition')}
          </button>
        </p>
      )}
      <label>
        {t('Script de rangement, avant la suppression d’un agent (facultatif)')}
        <textarea
          rows={2}
          spellCheck={false}
          value={cleanup}
          data-testid="preparation-cleanup"
          onChange={(e) => {
            setCleanup(e.target.value);
            setDone(false);
          }}
        />
      </label>
      {error && <p className="form-error">{error}</p>}
      {done && (
        <p className="hint" role="status">
          {t('Enregistré : il servira aux prochains agents.')}
        </p>
      )}
      <div className="form-actions">
        <button type="submit" className="button-secondary" disabled={busy || !changed}>
          {t('Enregistrer')}
        </button>
      </div>
    </form>
  );
}

interface ProjectProps {
  onGuide: () => void;
  settings: SettingsResponse;
  agentCount: number;
  adding: boolean;
  initialAction?: ProjectAction;
  onDone: (id: string) => void;
  onGitHub: () => void;
}

function ProjectSettings({
  onGuide,
  settings,
  agentCount,
  adding,
  initialAction = 'ouvrir',
  onDone,
  onGitHub,
}: ProjectProps) {
  const [action, setAction] = useState<Action>(initialAction);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const { project } = settings;
  const recent = settings.recent.filter((p) => p !== project.path);
  // On the welcome screen no project is open yet, and the server then names the demo.
  const demoOffered = adding || !project.demo;

  /**
   * Opens another project, once the person agreed to stop the agents of this one (in a new
   * tab, nothing stops).
   */
  const run = async (label: string, work: () => Promise<SettingsResponse>) => {
    if (
      !adding &&
      agentCount > 0 &&
      !confirm(
        t(
          'Les agents de {project} s’arrêtent. Leurs branches restent : ils reviendront quand vous rouvrirez ce projet. Continuer ?',
          { project: project.demo ? t('la démo') : project.name },
        ),
      )
    ) {
      return;
    }
    setBusy(label);
    setError(undefined);
    try {
      onDone((await work()).project.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(undefined);
    }
  };
  const open = (path?: string) =>
    run(t('Ouverture du projet…'), () => api.openProject(path, adding || undefined));

  return (
    <div className="settings-section">
      {adding ? (
        <p className="hint">
          {t(
            'Le projet s’ouvre dans un nouvel onglet. Les projets déjà ouverts continuent, avec leurs agents.',
          )}
        </p>
      ) : (
        <p className="settings-current" data-testid="current-project">
          {rich('Projet ouvert : {project}', {
            project: <strong>{project.demo ? t('projet de démo') : project.name}</strong>,
          })}
          {project.path && <code className="settings-path">{project.path}</code>}
        </p>
      )}
      {project.fromEnv && (
        <p className="hint">
          {t(
            'MULTI_IDE_PROJECT est donné au lancement : c’est ce dépôt qui s’ouvrira au prochain démarrage, quel que soit le choix fait ici.',
          )}
        </p>
      )}
      {(recent.length > 0 || demoOffered) && (
        <div className="recent-projects">
          {recent.length > 0 && <h3>{t('Rouvrir')}</h3>}
          <ul>
            {recent.map((p) => (
              <li key={p}>
                <button className="link-button" disabled={Boolean(busy)} onClick={() => open(p)}>
                  {baseName(p)}
                </button>
                <small>{p}</small>
              </li>
            ))}
            {demoOffered && (
              <li>
                <button className="link-button" disabled={Boolean(busy)} onClick={() => open()}>
                  {t('Projet de démo')}
                </button>
                <small>{t('pour essayer l’IDE')}</small>
              </li>
            )}
          </ul>
        </div>
      )}
      <div className="segmented settings-actions" role="group" aria-label={t('Choisir le projet')}>
        {ACTIONS.map((a) => (
          <button
            key={a.value}
            aria-pressed={action === a.value}
            className={action === a.value ? 'active' : ''}
            onClick={() => (a.value === 'nouveau' ? onGuide() : setAction(a.value))}
          >
            {a.label}
          </button>
        ))}
      </div>
      {action === 'ouvrir' && <FolderPicker start={settings.folder} busy={busy} onOpen={open} />}
      {action === 'cloner' && (
        <CloneForm
          settings={settings}
          busy={busy}
          onGitHub={onGitHub}
          onClone={(body) =>
            run(t('Clonage du dépôt… (une minute pour un gros dépôt)'), () =>
              api.cloneProject({ ...body, keep: adding || undefined }),
            )
          }
        />
      )}
      {action === 'nouveau' && (
        <NewProjectForm
          folder={settings.folder}
          recent={settings.recent}
          busy={busy}
          onCreate={(body) =>
            run(t('Création du projet…'), () =>
              api.newProject({ ...body, keep: adding || undefined }),
            )
          }
        />
      )}
      {busy && (
        <p className="settings-busy" role="status">
          <span className="spinner" aria-hidden="true" />
          {busy}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

interface FolderProps {
  start: string;
  busy?: string;
  onOpen: (path: string) => void;
}

/** Folders of the machine running the server: a git repository is picked, another entered. */
function FolderPicker({ start, busy, onOpen }: FolderProps) {
  const [list, setList] = useState<FoldersResponse>();
  const [typed, setTyped] = useState(start);
  const [selected, setSelected] = useState<string>();
  const [error, setError] = useState<string>();

  const go = (path?: string) =>
    api.folders(path).then(
      (next) => {
        setList(next);
        setTyped(next.path);
        setSelected(undefined);
        setError(undefined);
      },
      (err: Error) => setError(err.message),
    );

  useEffect(() => {
    void go(start);
    // Loaded once, from the folder holding Polyagent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The folder shown can itself be the repository to open.
  const chosen = selected ?? (list?.git ? list.path : undefined);

  return (
    <div className="folder-picker" data-testid="folder-picker">
      <form
        className="folder-path"
        onSubmit={(e) => {
          e.preventDefault();
          void go(typed);
        }}
      >
        <input
          aria-label={t('Dossier')}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="button-secondary">
          {t('Aller')}
        </button>
      </form>
      {list?.roots && list.roots.length > 1 && (
        <div className="folder-roots">
          {list.roots.map((root) => (
            <button key={root} className="button-secondary" onClick={() => void go(root)}>
              {root}
            </button>
          ))}
        </div>
      )}
      <div className="folder-list" role="listbox" aria-label={t('Dossiers')}>
        {list?.parent && (
          <button className="folder-row folder-up" onClick={() => void go(list.parent)}>
            {t('↑ Dossier parent')}
          </button>
        )}
        {list?.folders.map((f) => (
          <button
            key={f.path}
            role="option"
            aria-selected={selected === f.path}
            className={`folder-row ${selected === f.path ? 'folder-selected' : ''}`}
            onClick={() => (f.git ? setSelected(f.path) : void go(f.path))}
            onDoubleClick={() => f.git && onOpen(f.path)}
          >
            <span className="folder-name">{f.name}</span>
            {f.git && <span className="folder-git">{t('dépôt git')}</span>}
          </button>
        ))}
        {list && list.folders.length === 0 && <p className="hint">{t('Aucun sous-dossier.')}</p>}
      </div>
      {error && <p className="form-error">{error}</p>}
      <p className="hint">
        {t(
          'Touchez un dépôt git pour le choisir, un autre dossier pour y entrer. Les agents travaillent dans des copies (worktrees) : votre dossier ne change que quand vous fusionnez.',
        )}
      </p>
      <div className="form-actions">
        <button
          className="button"
          disabled={!chosen || Boolean(busy)}
          onClick={() => onOpen(chosen!)}
        >
          {chosen ? t('Ouvrir {name}', { name: baseName(chosen) }) : t('Ouvrir ce projet')}
        </button>
      </div>
    </div>
  );
}

interface CloneProps {
  settings: SettingsResponse;
  busy?: string;
  onGitHub: () => void;
  onClone: (body: CloneProjectRequest) => void;
}

function CloneForm({ settings, busy, onGitHub, onClone }: CloneProps) {
  const [url, setUrl] = useState('');
  const [folder, setFolder] = useState(settings.folder);
  const [name, setName] = useState('');
  const [repos, setRepos] = useState<GitHubRepo[]>();
  const hasToken = settings.github.token;

  useEffect(() => {
    if (hasToken) api.githubRepos().then(setRepos, () => setRepos([]));
  }, [hasToken]);

  const guessed = repositoryName(url);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onClone({ url: url.trim(), folder: folder.trim(), name: name.trim() || undefined });
  };

  return (
    <form className="form" onSubmit={submit}>
      {repos && repos.length > 0 && (
        <label>
          {t('Vos dépôts GitHub')}
          <select
            value={repos.some((r) => r.url === url) ? url : ''}
            onChange={(e) => setUrl(e.target.value)}
          >
            <option value="">{t('Choisir un dépôt…')}</option>
            {repos.map((r) => (
              <option key={r.url} value={r.url}>
                {r.fullName}
                {r.private ? t(' (privé)') : ''}
              </option>
            ))}
          </select>
        </label>
      )}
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
      {!hasToken && (
        <p className="hint">
          {rich('Pour un dépôt privé, enregistrez d’abord un jeton dans l’onglet {tab}.', {
            tab: (
              <button type="button" className="link-button" onClick={onGitHub}>
                GitHub
              </button>
            ),
          })}
        </p>
      )}
      <div className="form-row">
        <label>
          {t('Dans le dossier')}
          <input value={folder} onChange={(e) => setFolder(e.target.value)} spellCheck={false} />
        </label>
        <label>
          {t('Nom du dossier')}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={guessed || t('projet')}
            spellCheck={false}
          />
        </label>
      </div>
      {(name || guessed) && (
        <p className="hint">
          {t('Cloné dans {path}, puis ouvert.', { path: joinPath(folder, name || guessed) })}
        </p>
      )}
      <div className="form-actions">
        <button type="submit" className="button" disabled={!url.trim() || Boolean(busy)}>
          {t('Cloner et ouvrir')}
        </button>
      </div>
    </form>
  );
}

interface NewProps {
  folder: string;
  /** Projects whose settings the new one may start with (ADR-0061). */
  recent: string[];
  busy?: string;
  onCreate: (body: NewProjectRequest) => void;
}

function NewProjectForm({ folder: initialFolder, recent, busy, onCreate }: NewProps) {
  const [name, setName] = useState('');
  const [folder, setFolder] = useState(initialFolder);
  const [template, setTemplate] = useState<ProjectTemplate>('web');
  const [remote, setRemote] = useState('');
  const [reprendre, setReprendre] = useState(recent.length > 0);
  const [from, setFrom] = useState(recent[0] ?? '');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onCreate({
      name: name.trim(),
      folder: folder.trim(),
      template,
      remote: remote.trim() || undefined,
      reglagesDe: reprendre && from ? from : undefined,
      // The directeur asks what the project is about (ADR-0063).
      directeur: true,
    });
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="form-row">
        <label>
          {t('Nom du projet')}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('mon-projet')}
            spellCheck={false}
          />
        </label>
        <label>
          {t('Dans le dossier')}
          <input value={folder} onChange={(e) => setFolder(e.target.value)} spellCheck={false} />
        </label>
      </div>
      <fieldset className="template-choice">
        <legend>{t('Pour commencer')}</legend>
        <label>
          <input
            type="radio"
            name="template"
            checked={template === 'web'}
            onChange={() => setTemplate('web')}
          />
          <span>
            <strong>{t('Application web')}</strong>
            <small>{t('React + Vite : build, aperçu en direct et schéma prêts.')}</small>
          </span>
        </label>
        <label>
          <input
            type="radio"
            name="template"
            checked={template === 'vide'}
            onChange={() => setTemplate('vide')}
          />
          <span>
            <strong>{t('Vide')}</strong>
            <small>{t('Un README seul, pour tout autre projet (sans aperçu).')}</small>
          </span>
        </label>
      </fieldset>
      <label>
        {t('Dépôt GitHub (facultatif)')}
        <input
          value={remote}
          onChange={(e) => setRemote(e.target.value)}
          placeholder={t('https://github.com/moi/mon-projet.git')}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <p className="hint">
        {t(
          'Créez d’abord un dépôt vide sur github.com (sans README), puis collez son adresse : le bouton de la branche, en haut, y poussera votre travail.',
        )}
      </p>
      {recent.length > 0 && (
        <div className="reglages-repris">
          <label>
            <input
              type="checkbox"
              checked={reprendre}
              onChange={(e) => setReprendre(e.target.checked)}
            />
            {t('Reprendre les réglages de')}
          </label>
          <select
            aria-label={t('Projet dont reprendre les réglages')}
            value={from}
            disabled={!reprendre}
            onChange={(e) => setFrom(e.target.value)}
          >
            {recent.map((p) => (
              <option key={p} value={p}>
                {baseName(p)}
              </option>
            ))}
          </select>
          <p className="hint">
            {t(
              'Équipes, lien Jira et intégration continue. Les clés (GitHub, Jira, OpenAI…) servent déjà à tous les projets ; le dépôt, le tableau et les agents restent ceux de l’autre projet.',
            )}
          </p>
        </div>
      )}
      {name.trim() && (
        <p className="hint">
          {t('Créé dans {path}, puis ouvert.', { path: joinPath(folder, name.trim()) })}
        </p>
      )}
      <div className="form-actions">
        <button type="submit" className="button" disabled={!name.trim() || Boolean(busy)}>
          {t('Créer et ouvrir')}
        </button>
      </div>
    </form>
  );
}

interface GitHubProps {
  settings: SettingsResponse;
  onChange: (settings: SettingsResponse) => void;
}

function GitHubSettings({ settings, onChange }: GitHubProps) {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { github } = settings;

  const save = async (value: string) => {
    setBusy(true);
    setError(undefined);
    try {
      onChange(await api.setGitHubToken(value));
      setToken('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="form settings-section"
      onSubmit={(e) => {
        e.preventDefault();
        void save(token);
      }}
    >
      <p className="settings-current" data-testid="github-status">
        {!github.token
          ? t('Aucun jeton enregistré.')
          : github.login
            ? rich('Jeton enregistré {hint} pour le compte {login}.', {
                hint: <code>{github.hint}</code>,
                login: <strong>{github.login}</strong>,
              })
            : rich('Jeton enregistré {hint}.', { hint: <code>{github.hint}</code> })}
      </p>
      {github.env && !github.token && (
        <p className="hint">
          {t(
            'MULTI_IDE_GIT_TOKEN est donné au lancement : il sert tant qu’aucun jeton n’est enregistré ici.',
          )}
        </p>
      )}
      <label>
        {github.token ? t('Remplacer le jeton') : t('Jeton d’accès GitHub')}
        <input
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={t('github_pat_… ou ghp_…')}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      {error && <p className="form-error">{error}</p>}
      <div className="form-actions">
        {github.token && (
          <button
            type="button"
            className="button-secondary"
            disabled={busy}
            onClick={() => confirm(t('Supprimer le jeton GitHub enregistré ?')) && void save('')}
          >
            {t('Supprimer le jeton')}
          </button>
        )}
        <button type="submit" className="button" disabled={!token.trim() || busy}>
          {busy ? t('Vérification…') : t('Enregistrer')}
        </button>
      </div>
      <div className="settings-help">
        <h3>{t('Créer un jeton')}</h3>
        <ol>
          <li>
            {rich('Sur GitHub : {link}.', {
              link: (
                <a
                  href="https://github.com/settings/personal-access-tokens/new"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Settings › Developer settings › Fine-grained tokens › Generate new token
                </a>
              ),
            })}
          </li>
          <li>
            {t('Repository access : les dépôts à cloner et pousser (ou « All repositories »).')}
          </li>
          <li>{t('Permissions : Contents en « Read and write » (Metadata suit en lecture).')}</li>
          <li>{t('Generate token, copiez-le et collez-le ici.')}</li>
        </ol>
        <p>
          {rich(
            'Le jeton reste sur ce PC, dans {file} : ignoré par git, jamais affiché en entier. Il n’est envoyé qu’à github.com, pour cloner, pousser et lister vos dépôts.',
            { file: <code>.workspaces/reglages.json</code> },
          )}
        </p>
      </div>
    </form>
  );
}

/** OpenLegi's token: the legal team reads French and European law through its MCP servers. */
function OpenLegiSettings({ settings, onChange }: GitHubProps) {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { openlegi } = settings;

  const save = async (value: string) => {
    setBusy(true);
    setError(undefined);
    try {
      onChange(await api.setOpenLegiToken(value));
      setToken('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="form settings-section"
      onSubmit={(e) => {
        e.preventDefault();
        void save(token);
      }}
    >
      <p className="settings-current" data-testid="openlegi-status">
        {openlegi.token
          ? rich('Jeton enregistré {hint}.', { hint: <code>{openlegi.hint}</code> })
          : t('Aucun jeton enregistré.')}
      </p>
      {openlegi.env && !openlegi.token && (
        <p className="hint">
          {t(
            'OPENLEGI_TOKEN est donné au lancement : il sert tant qu’aucun jeton n’est enregistré ici.',
          )}
        </p>
      )}
      <label>
        {openlegi.token ? t('Remplacer le jeton') : t('Jeton OpenLegi')}
        <input
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      {error && <p className="form-error">{error}</p>}
      <div className="form-actions">
        {openlegi.token && (
          <button
            type="button"
            className="button-secondary"
            disabled={busy}
            onClick={() => confirm(t('Supprimer le jeton OpenLegi enregistré ?')) && void save('')}
          >
            {t('Supprimer le jeton')}
          </button>
        )}
        <button type="submit" className="button" disabled={!token.trim() || busy}>
          {busy ? t('Vérification…') : t('Enregistrer')}
        </button>
      </div>
      <div className="settings-help">
        <h3>{t('À quoi il sert')}</h3>
        <p>
          {t(
            'L’équipe juridique (DPO, juristes IA, licences et marketing) lit les textes officiels par les serveurs MCP d’OpenLegi : Légifrance (codes, lois, jurisprudence, décisions de la CNIL) et EUR-Lex (RGPD, règlement européen sur l’IA). Sans jeton, ses agents travaillent quand même mais marquent chaque référence « à vérifier ».',
          )}
        </p>
        <h3>{t('Obtenir un jeton')}</h3>
        <ol>
          <li>
            {rich(
              'Créez un compte gratuit sur {link} et activez les sources Légifrance et EUR-Lex.',
              {
                link: (
                  <a href="https://www.openlegi.fr/" target="_blank" rel="noopener noreferrer">
                    openlegi.fr
                  </a>
                ),
              },
            )}
          </li>
          <li>{t('Copiez votre jeton MCP depuis votre espace OpenLegi et collez-le ici.')}</li>
        </ol>
        <p>
          {rich(
            'Le jeton reste sur ce PC, dans {file} : ignoré par git, jamais affiché en entier. Il n’est envoyé qu’à mcp.openlegi.fr, par les agents de l’équipe juridique.',
            { file: <code>.workspaces/reglages.json</code> },
          )}
        </p>
      </div>
    </form>
  );
}

const TAB_NAMES: Record<SettingsTab, string> = {
  projet: t('Projet'),
  github: 'GitHub',
  openlegi: 'OpenLegi',
  jira: 'Jira',
  voix: t('Voix'),
  apparence: t('Apparence'),
  fournisseurs: t('IA'),
  outils: t('Outils'),
  competences: t('Compétences'),
  couts: t('Coûts'),
  temps: t('Temps'),
  telephone: t('Téléphone'),
};

/**
 * The free MCP servers the roles use (whether they can run on this PC) and the Claude Code
 * plugins to install once, with their command to copy.
 */
function ToolsSettings() {
  const [tools, setTools] = useState<ToolsResponse>();
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState<string>();

  useEffect(() => {
    api.tools().then(setTools, (err: Error) => setError(err.message));
  }, []);

  const copy = (id: string, command: string) => {
    void navigator.clipboard?.writeText(command).then(
      () => setCopied(id),
      () => setCopied(undefined),
    );
  };

  if (error) return <p className="form-error">{error}</p>;
  if (!tools) return <p className="hint">{t('Chargement…')}</p>;
  return (
    <div className="settings-section tools-settings" data-testid="tools-settings">
      <p className="hint">
        {rich(
          'Serveurs MCP gratuits donnés aux agents Claude Code selon leur rôle (ligne {line} de la fiche). Chaque agent n’a que les siens, autorisés sans confirmation.',
          { line: <code>mcp:</code> },
        )}
      </p>
      <ul className="tools-list">
        {tools.tools.map((tool) => (
          <li key={tool.id} data-tool={tool.id} data-available={tool.available}>
            <div className="tools-head">
              <strong>{tool.name}</strong>
              <span className={`tools-state ${tool.available ? 'ok' : 'missing'}`}>
                {tool.remote
                  ? t('En ligne')
                  : tool.available
                    ? t('Prêt')
                    : t('Il faut {tool}', { tool: tool.install ?? '' })}
              </span>
            </div>
            <div>{tool.description}</div>
            <div className="hint">
              {tool.roles.length > 0
                ? t('Rôles : {roles}', { roles: tool.roles.join(', ') })
                : t('Aucun rôle ne l’utilise')}
              {tool.key &&
                (tool.keySet
                  ? t(' · clé {key} donnée', { key: tool.key })
                  : t(' · clé facultative : variable {key} au lancement, pour plus de requêtes', {
                      key: tool.key,
                    }))}
            </div>
            <div className="hint">{tool.source}</div>
          </li>
        ))}
      </ul>
      <div className="settings-help">
        <h3>{t('Plugins Claude Code')}</h3>
        <p>
          {t(
            'À installer une fois sur ce PC, dans un terminal : ils servent ensuite à tous les agents Claude. Polyagent ne les installe pas lui-même.',
          )}
        </p>
        <ul className="tools-list">
          {tools.plugins.map((p) => (
            <li key={p.id} data-plugin={p.id}>
              <div className="tools-head">
                <strong>{p.id}</strong>
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => copy(p.id, p.command)}
                >
                  {copied === p.id ? t('Copié') : t('Copier la commande')}
                </button>
              </div>
              <div>{p.description}</div>
              <code className="tools-command">{p.command}</code>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function baseName(p: string): string {
  return (
    p
      .replace(/[\\/]+$/, '')
      .split(/[\\/]/)
      .pop() || p
  );
}

/** `projet` for https://github.com/moi/projet.git or git@github.com:moi/projet.git. */
function repositoryName(url: string): string {
  const last =
    url
      .trim()
      .replace(/[\\/]+$/, '')
      .split(/[\\/:]/)
      .pop() ?? '';
  return last.replace(/\.git$/i, '');
}

function joinPath(folder: string, name: string): string {
  const sep = folder.includes('\\') ? '\\' : '/';
  return `${folder.replace(/[\\/]+$/, '')}${sep}${name}`;
}
