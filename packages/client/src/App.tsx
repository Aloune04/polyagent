import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type {
  AgentInfo,
  CreateAgentRequest,
  ProjectSummary,
  TerminalInfo,
  WhiteboardIdea,
} from '@multi-ide/shared';
import { chefFirst, finishedAgents } from '@multi-ide/shared';
import { api, showProject } from './lib/api';
import { locale, rich, t } from './lib/i18n';
import { useEvents } from './lib/useEvents';
import { setHoverZoomEnabled, useHoverZoomEnabled } from './lib/hoverZoom';
import { useShells } from './lib/shells';
import { announce } from './lib/announce';
import { detectVoice, readWakeSetting, saveWakeSetting } from './lib/speech';
import { useViews } from './lib/views';
import { AgentAsleep, AgentPane } from './components/AgentPane';
import { OfficeView } from './components/OfficeView';
import { useOffice } from './lib/office';
import { AgentStrip, shownInDirection, workingFirst } from './components/AgentStrip';
import { ChefsBoard } from './components/ChefsBoard';
import { Whiteboard } from './components/Whiteboard';
import { CreationProgress } from './components/CreationProgress';
import { DiffDialog } from './components/DiffDialog';
import { FileExplorer, type ExplorerRequest } from './components/FileExplorer';
import { explorerWindowRequest, useExplorerPlace } from './lib/explorerPlace';
import { HelpDialog } from './components/HelpDialog';
import { BellIcon, ChevronIcon, GearIcon, HelpIcon, MicIcon, ZoomIcon } from './components/Icons';
import { NotificationsButton } from './components/NotificationsButton';
import { PendingQuestionsButton } from './components/PendingQuestions';
import { JiraWritesButton } from './components/JiraWrites';
import { ModelPermissionsButton } from './components/ModelPermissions';
import { NewAgentDialog } from './components/NewAgentDialog';
import { PreviewPanel } from './components/PreviewPanel';
import { Accueil } from './components/Accueil';
import { Assistant } from './components/Assistant';
import { AutonomyDialog, DirectionAutonomy } from './components/AutonomyDialog';
import { ProjectTabs } from './components/ProjectTabs';
import { RepoDialog } from './components/RepoDialog';
import { SettingsDialog, type ProjectAction, type SettingsTab } from './components/SettingsDialog';
import { TeamsDialog } from './components/TeamsDialog';
import { VoicePanel } from './components/VoicePanel';
import { MusicButton } from './components/MusicButton';
import { ReplayMusic } from './components/ReplayMusic';
import { TerminalGrid } from './components/TerminalGrid';
import { TerminalPane } from './components/TerminalPane';

/** Role of the agent that plans the work and calls the teams. */
const CHEF = 'chef-de-projet';
/** Role of the agent of the Direction tab, above the chefs de projet. */
const DIRECTEUR = 'directeur';
const RESPONSABLE = 'responsable-competences';
const FINANCIER = 'directeur-financier';

type Dialog =
  | { kind: 'installation' }
  | { kind: 'guide'; idea?: WhiteboardIdea }
  | { kind: 'new'; role?: string }
  | { kind: 'repo' }
  | { kind: 'help' }
  | { kind: 'teams' }
  | { kind: 'settings'; tab?: SettingsTab; adding?: boolean; action?: ProjectAction }
  | { kind: 'diff'; agentId: string }
  | undefined;

export function App() {
  // The tab chosen in this page; none: the active project, the one chosen last.
  const [chosen, setChosen] = useState<string>();
  const { connected, project, agents, projects, generation, board } = useEvents(
    chosen,
    () => setChosen(undefined),
    announce,
  );
  // The stack's own voice (Piper), when it has one, reads aloud instead of the browser's.
  useEffect(() => {
    void detectVoice();
  }, []);
  // A project closed (here or in another page): back to the active one.
  const chosenOpen = !chosen || projects.length === 0 || projects.some((p) => p.id === chosen);
  if (!chosenOpen) setChosen(undefined);
  const shownId = chosenOpen && chosen ? chosen : projects.find((p) => p.active)?.id;
  // Set before the children read anything: each request names the project of this tab.
  showProject(shownId);
  // The Direction tab follows the projects: no code of its own to draw or preview.
  const inDirection = projects.some((p) => p.id === shownId && p.direction);
  const [terminals, setTerminals] = useState<TerminalInfo[]>([]);
  const [dialog, setDialog] = useState<Dialog>();
  const [guidedId, setGuidedId] = useState<string>();
  const [launching, setLaunching] = useState(false);
  /** The whiteboard of ideas, over the Direction tab (ADR-0059). */
  const [whiteboard, setWhiteboard] = useState(false);
  /** The idea the whiteboard opens on: its study was just asked (ADR-0076). */
  const [studiedId, setStudiedId] = useState<string>();
  const [error, setError] = useState<string>();
  // Opened from a notification (ADR-0053): the agent that waits is shown first.
  const [previewId, setPreviewId] = useState<string | undefined>(
    () => new URLSearchParams(location.search).get('agent') ?? undefined,
  );
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [wake, setWake] = useState(readWakeSetting);
  // Node to show, requested by a voice command (seq changes for each request).
  const [focus, setFocus] = useState<{ agentId: string; file: string; seq: number }>();
  // The Fichiers panel (ADR-0047): opened by its button, Ctrl+P or « ouvre le fichier … ».
  const [explorerOpen, setExplorerOpen] = useState(false);
  const [explorerRequest, setExplorerRequest] = useState<ExplorerRequest>();
  // Docked on a side (the terminals move aside), or on the whole page, as Win + arrow does.
  const explorerPlace = useExplorerPlace();
  // This page is a window showing only the panel, opened from it (« Ouvrir dans une fenêtre »).
  const [explorerWindow] = useState(() => {
    const asked = explorerWindowRequest();
    return asked && { file: asked.file, agent: asked.agent };
  });
  const [searchSeq, setSearchSeq] = useState(0);
  const hoverZoom = useHoverZoomEnabled();
  const { shells, shell, setShell } = useShells();
  // The office instead of the terminals (ADR-0099), and whose terminal is open beside it.
  const [office, setOffice] = useOffice();
  const [officeAgent, setOfficeAgent] = useState<string>();
  // Schema and preview, each shown or hidden in a click; a newly validated plan shows itself.
  const { views, update: updateViews } = useViews(project?.plan);
  const panelOpen = !inDirection && (views.schema || views.preview);
  // Beside the terminals: at least one of them at its normal size, none on the whole page.
  const docked =
    panelOpen &&
    ((views.schema && views.schemaSize === 'normal') ||
      (views.preview && views.previewSize === 'normal')) &&
    !(views.schema && views.schemaSize === 'full') &&
    !(views.preview && views.previewSize === 'full');

  // Ctrl+P (as in VS Code) opens the files on the name search, even from a terminal; Ctrl+Alt
  // and an arrow place them as Win + arrow places a window, ↓ closes them.
  const { setSide } = explorerPlace;
  useEffect(() => {
    if (inDirection || explorerWindow) return;
    const sides: Record<string, 'gauche' | 'droite' | 'plein'> = {
      ArrowLeft: 'gauche',
      ArrowRight: 'droite',
      ArrowUp: 'plein',
    };
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey) return;
      if (e.altKey && (sides[e.key] || e.key === 'ArrowDown')) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'ArrowDown') return setExplorerOpen(false);
        setSide(sides[e.key]);
        setExplorerOpen(true);
        return;
      }
      if (e.altKey || e.key.toLowerCase() !== 'p') return;
      e.preventDefault();
      e.stopPropagation();
      setExplorerOpen(true);
      setSearchSeq((n) => n + 1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inDirection, explorerWindow]);

  // Read again with each full state: opening another project closes its agents' terminals.
  useEffect(() => {
    api.listTerminals().then(
      (list) => setTerminals(list.filter((t) => !t.exited)),
      (err: Error) => setError(err.message),
    );
  }, [generation]);

  // Agent terminals are shown inside their agent pane, not as plain terminals.
  const agentTerminalIds = useMemo(() => new Set(agents.map((a) => a.terminalId)), [agents]);
  const plainTerminals = terminals.filter((t) => !agentTerminalIds.has(t.id));
  // Forgotten for good once known as an agent's: when the agent goes to sleep its terminal closes,
  // and would come back here as a plain one, dead.
  if (plainTerminals.length < terminals.length) setTerminals(plainTerminals);

  const guard = useCallback(async (action: () => Promise<unknown>) => {
    try {
      await action();
      setError(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const addTerminal = () =>
    guard(async () => {
      const created = await api.createTerminal({ shell });
      setTerminals((prev) => [...prev, created]);
      setOffice(false);
    });

  const closeTerminal = (id: string) => {
    setTerminals((prev) => prev.filter((t) => t.id !== id));
    void api.deleteTerminal(id).catch(() => {});
  };

  /** Shows an agent: in the preview, and its pane scrolled into view with a flash. */
  const goToAgent = (agent: AgentInfo) => {
    setPreviewId(agent.id);
    if (office) return setOfficeAgent(agent.id);
    if (!panelOpen && !inDirection) updateViews({ schema: true, preview: true });
    const pane = document.querySelector<HTMLElement>(`[data-agent="${agent.id}"]`);
    pane?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    pane?.classList.add('pane-flash');
    setTimeout(() => pane?.classList.remove('pane-flash'), 1500);
  };
  // An agent to show once its tab is there (the chef de projet chosen in the Direction tab).
  const wanted = useRef<string>(undefined);
  useEffect(() => {
    const agent = wanted.current && agents.find((a) => a.id === wanted.current);
    if (!agent) return;
    wanted.current = undefined;
    // Its pane is drawn with the tab: show it at the next frame.
    requestAnimationFrame(() => goToAgent(agent));
  });
  // Started with no project open (ADR-0060): the welcome screen, until one opens.
  const [noProject, setNoProject] = useState(false);
  const [autonomyOpen, setAutonomyOpen] = useState(false);
  useEffect(() => {
    if (project) return;
    let gone = false;
    api.accueil().then(
      (a) => !gone && setNoProject(!a.ouvert),
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [project, connected]);
  // The desktop shortcut can open the welcome screen while other tabs keep working.
  const [homeRequested, setHomeRequested] = useState(() =>
    new URLSearchParams(location.search).has('accueil'),
  );
  const welcome = homeRequested || (noProject && !project);
  const enterProject = (id?: string, ideas = false) => {
    if (homeRequested) {
      const url = new URL(location.href);
      url.searchParams.delete('accueil');
      history.replaceState(history.state, '', url);
      setHomeRequested(false);
    }
    if (id) setChosen(id);
    setWhiteboard(ideas);
  };

  // In the Direction tab, its directeur takes the place of the chef de projet.
  const chef = agents.find((a) => a.role?.leads === (inDirection ? 'direction' : 'project'));
  const chefLabel = inDirection ? t('Directeur') : t('Chef de projet');
  const beside = agents.find((a) => a.id === officeAgent);
  const emptyAgents = (
    <>
      <p>{t('Aucun agent pour le moment.')}</p>
      <p>
        {t(
          "Créez un agent : il aura son terminal, sa branche git et son build. Choisissez un agent factice pour tester l'interface sans IA.",
        )}
      </p>
      <p>
        <button className="link-button" onClick={() => setDialog({ kind: 'help' })}>
          {t('Comment ça marche ?')}
        </button>
      </p>
    </>
  );
  const responsable = inDirection ? agents.find((a) => a.role?.id === RESPONSABLE) : undefined;
  const financier = inDirection ? agents.find((a) => a.role?.id === FINANCIER) : undefined;

  const selectProject = (p: ProjectSummary) => {
    setChosen(p.id);
    setPreviewId(undefined);
    // The project chosen last is the one that opens with the IDE.
    void guard(() => api.activateProject(p.id));
  };

  const closeProject = (p: ProjectSummary) => {
    const warning = t(
      p.agents > 0
        ? 'Fermer {name} ? Ses agents s’arrêtent ; leurs branches restent et ils reviendront quand vous le rouvrirez.'
        : 'Fermer {name} ?',
      { name: p.name },
    );
    if (confirm(warning)) void guard(() => api.closeProject(p.id));
  };

  const createAgent = async (request: CreateAgentRequest) => {
    await api.createAgent(request);
  };

  const removeAgent = (agent: AgentInfo) => {
    const pending = agent.changedFiles.length > 0 || agent.commitsAhead > 0;
    const warning = pending
      ? t('Supprimer {name} ? Sa branche {branch} et ses modifications seront perdues.', {
          name: agent.name,
          branch: agent.branch,
        })
      : t('Supprimer {name} ?', { name: agent.name });
    if (confirm(warning)) void guard(() => api.deleteAgent(agent.id));
  };

  // One after the other: each removal touches the repository of the project.
  const removeAllAgents = () => {
    const lost = agents.filter((a) => a.changedFiles.length > 0 || a.commitsAhead > 0);
    const warning = t(
      lost.length > 0
        ? 'Supprimer les {n} agents de {project} ? Les branches et modifications de {names} seront perdues.'
        : 'Supprimer les {n} agents de {project} ?',
      {
        n: agents.length,
        project: project?.name ?? t('ce projet'),
        names: lost.map((a) => a.name).join(', '),
      },
    );
    if (!confirm(warning)) return;
    void guard(async () => {
      for (const agent of agents) await api.deleteAgent(agent.id);
    });
  };

  // The agents whose work is merged: closing them tidies the strip, nothing is lost.
  const finished = finishedAgents(agents);
  const closeFinished = () => {
    const names = finished.map((a) => a.name).join(', ');
    const warning = t(
      finished.length > 1
        ? 'Fermer les {n} agents finis ({names}) ? Leur travail est déjà fusionné dans {base} : leurs dossiers, branches et conversations seront supprimés.'
        : 'Fermer l’agent fini ({names}) ? Leur travail est déjà fusionné dans {base} : leurs dossiers, branches et conversations seront supprimés.',
      { n: finished.length, names, base: project?.baseBranch ?? 'main' },
    );
    if (!confirm(warning)) return;
    void guard(async () => {
      for (const agent of finished) await api.deleteAgent(agent.id);
    });
  };

  // The auto mode answers the permissions without risk itself: only after a clear warning.
  const toggleAuto = () => {
    if (!project) return;
    if (project.auto) return void guard(() => api.setAuto(false));
    const warning = t(
      'Mode auto : Polyagent répondra « oui, cette fois » à la place de la personne, mais seulement pour une commande qui lit ou vérifie le projet (git status, git diff, git log, ls, cat, pnpm test, pnpm lint, pnpm typecheck, pnpm build, npx tsc --noEmit…). Tout le reste (installer, supprimer, écrire, pousser, fusionner, un fichier à modifier, internet) te revient. Chaque validation est écrite dans l’historique de l’agent. Le mode s’éteint au redémarrage. L’activer pour ce projet ?',
    );
    if (confirm(warning)) void guard(() => api.setAuto(true));
  };

  const mergeAgent = (agent: AgentInfo) => {
    const base = project?.baseBranch ?? 'main';
    if (!confirm(t('Fusionner {branch} dans {base} ?', { branch: agent.branch, base }))) return;
    // A conflict is shown in the agent pane, which the agent then resolves: no error banner.
    void guard(() =>
      api.merge(agent.id).catch((err: Error) => {
        if (!err.message.startsWith('Conflit')) throw err;
      }),
    );
  };

  const dialogAgent =
    dialog?.kind === 'diff' ? agents.find((a) => a.id === dialog.agentId) : undefined;
  const ready = project?.status === 'ready';
  const building = agents.filter((a) => a.build.status === 'building').length;

  if (explorerWindow) {
    return (
      <div className="app explorer-window">
        <FileExplorer
          agents={agents}
          baseBranch={project?.baseBranch ?? 'main'}
          request={
            explorerWindow.file
              ? { ...explorerWindow, file: explorerWindow.file, seq: 1 }
              : undefined
          }
          searchSeq={searchSeq}
          place="fenetre"
          width={0}
          onClose={() => window.close()}
        />
      </div>
    );
  }

  const guide = dialog?.kind === 'guide' && (
    <Assistant
      key="project-guide"
      idea={dialog.idea}
      onClose={() => setDialog(undefined)}
      onQuick={(action) => setDialog({ kind: 'settings', adding: true, action })}
      onBoard={
        welcome
          ? async () => {
              const result = await api.reprendre({ direction: true, relance: 'aucun' });
              enterProject(result.project.id, true);
              setDialog(undefined);
            }
          : undefined
      }
      onStudy={async (idea) => {
        // The study opened the Direction tab already: no agent of another project starts.
        const direction = (await api.openDirection()).find((p) => p.direction);
        setStudiedId(idea.id);
        enterProject(direction?.id, true);
        setDialog(undefined);
      }}
      onProject={(id, started, warning) => {
        enterProject(id);
        setGuidedId(warning || started ? undefined : id);
        setPreviewId(undefined);
        setDialog(undefined);
        setError(warning);
      }}
    />
  );
  if (welcome) {
    return (
      <div className="app">
        {guide}
        <Accueil
          onGuide={() => setDialog({ kind: 'guide' })}
          onOther={(action) => setDialog({ kind: 'settings', adding: true, action })}
          onOpened={enterProject}
          onResume={project ? () => enterProject() : undefined}
        />
        {dialog?.kind === 'settings' && (
          <SettingsDialog
            onGuide={() => setDialog({ kind: 'guide' })}
            agentCount={0}
            adding
            initialAction={dialog.action}
            onOpened={enterProject}
            onClose={() => setDialog(undefined)}
          />
        )}
      </div>
    );
  }

  // Docked on a side, the panel takes its width from the terminals instead of covering them.
  const explorerShown = explorerOpen && !inDirection;
  const explorerDock =
    explorerShown && explorerPlace.side !== 'plein' ? explorerPlace.side : undefined;

  return (
    <div
      className={`app ${explorerDock ? `explorer-dock-${explorerDock}` : ''}`}
      style={
        explorerDock
          ? ({ '--explorer-width': `${explorerPlace.width}px` } as CSSProperties)
          : undefined
      }
    >
      {guide}
      {dialog?.kind === 'installation' && (
        <Assistant installation onClose={() => setDialog(undefined)} />
      )}
      <header className="topbar">
        <div className="topbar-group topbar-project">
          <h1>
            <a href="/?accueil" title={t('Retour à l’accueil')} aria-label={t('Accueil Polyagent')}>
              <img src="/icone.svg" width="24" height="24" alt="" />
              Polyagent
            </a>
          </h1>
          <button
            className="project-name"
            data-testid="project-button"
            title={t('Changer de projet')}
            onClick={() => setDialog({ kind: 'settings' })}
          >
            {project?.name ?? '…'}
          </button>
          {project && !inDirection && (
            <button
              className="button-secondary"
              data-testid="repo-button"
              title={project.remoteUrl ?? t('Configurer le dépôt distant (GitHub, GitLab…)')}
              onClick={() => setDialog({ kind: 'repo' })}
            >
              {project.baseBranch} · {project.baseCommits}
              {project.push.status === 'error' ? (
                <span className="count count-error">!</span>
              ) : (
                (project.unpushed ?? 0) > 0 && (
                  <span className="count" title={t('Commits à pousser')}>
                    ↑{project.unpushed}
                  </span>
                )
              )}
            </button>
          )}
          {project && !inDirection && ready && (
            <button
              className="button-secondary"
              data-testid="pause-button"
              aria-pressed={Boolean(project.paused)}
              title={
                project.paused
                  ? t('Reprendre : l’alerte « à l’arrêt » revient si plus personne ne travaille')
                  : t('Mettre en pause : plus d’alerte « à l’arrêt » tant que tu ne reprends pas')
              }
              onClick={() => void guard(() => api.setPaused(!project.paused))}
            >
              {project.paused ? t('Reprendre') : 'Pause'}
            </button>
          )}
          {project && !inDirection && ready && (
            <button
              className="button-secondary"
              data-testid="auto-button"
              aria-pressed={Boolean(project.auto)}
              title={
                project.auto
                  ? [
                      t(
                        'Mode auto activé : les commandes qui lisent ou vérifient le projet sont validées sans toi. Cliquer pour l’éteindre.',
                      ),
                      ...(project.autoLog ?? []).slice(-5).map((v) =>
                        t('{time} · {name} : {command}', {
                          time: new Date(v.at).toLocaleTimeString(locale),
                          name: v.name,
                          command: v.command,
                        }),
                      ),
                    ].join('\n')
                  : t(
                      'Mode auto : valider sans toi les commandes qui lisent ou vérifient le projet (éteint)',
                    )
              }
              onClick={toggleAuto}
            >
              {project.auto
                ? project.autoLog?.length
                  ? t('Auto activé ({n})', { n: project.autoLog.length })
                  : t('Auto activé')
                : 'Auto'}
            </button>
          )}
          {project && !inDirection && ready && (
            <button
              className="button-secondary"
              data-testid="autonomy-button"
              aria-pressed={Boolean(project.autonomy)}
              title={t('Laisser le directeur mener les cartes en place, et lire ses décisions')}
              onClick={() => setAutonomyOpen(true)}
            >
              {project.autonomy ? t('Autonomie activée') : t('Autonomie')}
            </button>
          )}
          <span className="badge" data-testid="active-count">
            {t(agents.length > 1 ? '{n} agents actifs' : '{n} agent actif', { n: agents.length })}
            {building > 0 &&
              `, ${t(building > 1 ? '{n} builds en cours' : '{n} build en cours', { n: building })}`}
          </span>
          {!connected && <span className="badge badge-warn">{t('Serveur déconnecté')}</span>}
        </div>
        <div className="topbar-actions">
          <div className="topbar-group" role="group" aria-label="Agents">
            <button
              className="button-secondary"
              disabled={!ready}
              title={
                chef
                  ? t(
                      inDirection
                        ? 'Aller à {name}, le directeur'
                        : 'Aller à {name}, le chef de projet',
                      { name: chef.name },
                    )
                  : inDirection
                    ? t(
                        'Un agent qui suit tous les projets, reçoit les comptes rendus des chefs de projet et les demandes des agents',
                      )
                    : t(
                        'Un agent qui reçoit l’objectif, propose un plan et lance un chef par équipe',
                      )
              }
              onClick={() =>
                chef
                  ? goToAgent(chef)
                  : setDialog({ kind: 'new', role: inDirection ? DIRECTEUR : CHEF })
              }
            >
              {chefLabel}
            </button>
            {inDirection && (
              <button
                className="button-secondary"
                data-testid="direction-autonomy-button"
                aria-pressed={projects.some((p) => p.autonomy)}
                title={t('Laisser le directeur mener un projet seul : Kanban ou projet complet')}
                onClick={() => setAutonomyOpen(true)}
              >
                {t('Autonomie')}
              </button>
            )}
            {inDirection && (
              <button
                className="button-secondary"
                data-testid="ideas-button"
                aria-pressed={whiteboard}
                title={t('Le tableau blanc des idées : les poser avant même d’avoir un projet')}
                onClick={() => setWhiteboard((w) => !w)}
              >
                {t('Idées')}
              </button>
            )}
            {inDirection && (
              <button
                className="button-secondary"
                data-testid="competences-button"
                disabled={!ready}
                title={
                  responsable
                    ? t('Aller à {name}, le responsable des compétences', {
                        name: responsable.name,
                      })
                    : t(
                        'Un agent qui interroge les coachs de compétences de chaque projet et propose de meilleures fiches de rôle, à appliquer dans Réglages > Compétences',
                      )
                }
                onClick={() =>
                  responsable
                    ? goToAgent(responsable)
                    : setDialog({ kind: 'new', role: RESPONSABLE })
                }
              >
                {t('Compétences')}
              </button>
            )}
            {inDirection && (
              <button
                className="button-secondary"
                data-testid="costs-button"
                disabled={!ready}
                title={
                  financier
                    ? t('Aller à {name}, le directeur financier', { name: financier.name })
                    : t(
                        'Un agent qui suit les jetons de chaque agent, alerte au-delà du budget, change les modèles en lot et fait vider les contextes trop longs',
                      )
                }
                onClick={() =>
                  financier ? goToAgent(financier) : setDialog({ kind: 'new', role: FINANCIER })
                }
              >
                {t('Coûts')}
              </button>
            )}
            {!inDirection && finished.length > 0 && (
              <button
                className="button-secondary"
                data-testid="close-finished-agents"
                disabled={!ready}
                title={t(
                  'Supprimer les agents dont le travail est fusionné (ni modification ni commit en attente)',
                )}
                onClick={closeFinished}
              >
                {t('Fermer les finis ({n})', { n: finished.length })}
              </button>
            )}
            {!inDirection && agents.length > 0 && (
              <button
                className="button-secondary"
                data-testid="remove-all-agents"
                disabled={!ready}
                title={t('Supprimer tous les agents de ce projet')}
                onClick={removeAllAgents}
              >
                {t('Tout supprimer')}
              </button>
            )}
            <button className="button" disabled={!ready} onClick={() => setDialog({ kind: 'new' })}>
              {t('+ Nouvel agent')}
            </button>
          </div>
          <div className="topbar-group">
            <button
              className="button-secondary"
              data-testid="toggle-office"
              aria-pressed={office}
              title={
                office
                  ? t('Revenir aux terminaux')
                  : t('Voir les agents au travail dans leur bureau, à la place des terminaux')
              }
              onClick={() => setOffice(!office)}
            >
              {t('Bureau')}
            </button>
          </div>
          {!inDirection && (
            <div className="topbar-group joined" role="group" aria-label={t('Affichage')}>
              <button
                className="button-secondary"
                data-testid="toggle-schema"
                aria-pressed={views.schema && !office}
                title={views.schema && !office ? t('Masquer le schéma') : t('Afficher le schéma')}
                onClick={() => {
                  // The office takes the whole page: the schema is beside the terminals.
                  setOffice(false);
                  updateViews({ schema: office || !views.schema, schemaSize: 'normal' });
                }}
              >
                {t('Schéma')}
              </button>
              <button
                className="button-secondary"
                data-testid="toggle-preview"
                aria-pressed={views.preview && !office}
                title={views.preview && !office ? t('Masquer l’aperçu') : t('Afficher l’aperçu')}
                onClick={() => {
                  setOffice(false);
                  updateViews({ preview: office || !views.preview, previewSize: 'normal' });
                }}
              >
                {t('Aperçu')}
              </button>
              <button
                className="button-secondary"
                data-testid="toggle-explorer"
                aria-pressed={explorerOpen}
                title={
                  explorerOpen
                    ? t('Masquer les fichiers')
                    : t('Fichiers du dépôt : lire une classe ou un ADR sans agent (Ctrl+P)')
                }
                onClick={() => setExplorerOpen((o) => !o)}
              >
                {t('Fichiers')}
              </button>
            </div>
          )}
          <div className="topbar-group joined" role="group" aria-label={t('Terminaux')}>
            <button
              className="button-secondary"
              title={
                shells.length > 1
                  ? t('Nouveau terminal : {shell}', {
                      shell: shells.find((s) => s.id === shell)?.label ?? '',
                    })
                  : t('Nouveau terminal')
              }
              onClick={addTerminal}
            >
              {t('+ Terminal')}
            </button>
            {shells.length > 1 && (
              // A small arrow; the list of shells opens on it, full names included.
              <label
                className="button-secondary shell-picker"
                title={t('Type des nouveaux terminaux')}
              >
                <ChevronIcon />
                <select
                  aria-label={t('Type des nouveaux terminaux')}
                  value={shell}
                  onChange={(e) => setShell(e.target.value)}
                >
                  {shells.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="topbar-group" role="group" aria-label={t('Outils')}>
            <PendingQuestionsButton />
            <JiraWritesButton />
            <ModelPermissionsButton />
            <button
              className="button-secondary icon-only"
              aria-pressed={voiceOpen}
              aria-label={t('Voix')}
              title={
                wake
                  ? t('Commande vocale : à l’écoute de « Dis Polyagent »')
                  : t('Commande vocale (ou maintenez la barre d’espace)')
              }
              onClick={() => setVoiceOpen((v) => !v)}
            >
              <MicIcon />
              {wake && <span className="wake-dot" aria-label={t('à l’écoute')} />}
            </button>
            <button
              className="button-secondary icon-only hide-touch"
              aria-pressed={hoverZoom}
              aria-label={t('Zoom au survol')}
              title={t(
                'Zoom au survol : agrandir un terminal ou une étape du schéma quand la souris reste 3 secondes dessus',
              )}
              onClick={() => setHoverZoomEnabled(!hoverZoom)}
            >
              <ZoomIcon />
            </button>
            <MusicButton />
            <ReplayMusic project={project?.name ?? ''} />
            <NotificationsButton icon={<BellIcon />} />
            <button
              className="button-secondary icon-only"
              data-testid="settings-button"
              aria-label={t('Réglages')}
              title={t('Réglages : projet ouvert et jeton GitHub')}
              onClick={() => setDialog({ kind: 'settings' })}
            >
              <GearIcon />
            </button>
            <button
              className="button-secondary icon-only"
              data-testid="help-button"
              aria-label={t('Aide')}
              title={t('Aide : le principe et comment l’utiliser')}
              onClick={() => setDialog({ kind: 'help' })}
            >
              <HelpIcon />
            </button>
          </div>
        </div>
      </header>
      <ProjectTabs
        projects={projects}
        shownId={shownId}
        onSelect={selectProject}
        onClose={closeProject}
        onAdd={() => setDialog({ kind: 'settings', adding: true })}
        onDirection={() =>
          void guard(async () => {
            const open = await api.openDirection();
            const direction = open.find((p) => p.direction);
            if (direction) setChosen(direction.id);
            setPreviewId(undefined);
          })
        }
      />
      <AgentStrip agents={agents} selectedId={previewId} onSelect={goToAgent} />
      {inDirection && whiteboard && (
        <Whiteboard
          key={studiedId}
          initialFocus={studiedId}
          agents={agents}
          onGuide={(idea) => setDialog({ kind: 'guide', idea })}
          onClose={() => {
            setWhiteboard(false);
            setStudiedId(undefined);
          }}
        />
      )}
      {inDirection && (
        <ChefsBoard
          projects={projects}
          onOpen={(p) => {
            selectProject(p);
            wanted.current = p.chef?.id;
          }}
        />
      )}
      {project && project.status !== 'ready' && (
        <div className={project.status === 'error' ? 'error' : 'notice'} role="status">
          {project.status === 'error'
            ? t('Erreur : {message}', {
                message: project.message ?? t('Préparation du projet…'),
              })
            : (project.message ?? t('Préparation du projet…'))}
          {project.status === 'error' && (
            <>
              {' '}
              <button className="link-button" onClick={() => setDialog({ kind: 'settings' })}>
                {t('Choisir un autre projet')}
              </button>
            </>
          )}
        </div>
      )}
      {guidedId && shownId === guidedId && !chef && ready && (
        <div className="notice setup-banner" role="status" data-testid="guided-project-ready">
          <span>
            {t(
              'Votre idée est enregistrée. Le chef de projet proposera un plan et le directeur suivra son avancement. Leur lancement utilise votre crédit IA.',
            )}
          </span>
          <button
            className="button-secondary"
            disabled={launching}
            onClick={() => setDialog({ kind: 'installation' })}
          >
            {t('Configuration guidée')}
          </button>
          <button
            className="button"
            disabled={launching}
            onClick={() =>
              void guard(async () => {
                setLaunching(true);
                try {
                  const { ais } = await api.myAis();
                  if (!ais.some((a) => a.ready && !a.paused)) {
                    setDialog({ kind: 'installation' });
                    return;
                  }
                  const { warning } = await api.startGuidedTeam(guidedId);
                  setGuidedId(undefined);
                  if (warning) throw new Error(warning);
                } finally {
                  setLaunching(false);
                }
              })
            }
          >
            {launching ? t('Lancement…') : t('Lancer le chef de projet et le directeur')}
          </button>
          <button
            className="icon-button"
            aria-label={t('Masquer le conseil')}
            onClick={() => setGuidedId(undefined)}
          >
            ×
          </button>
        </div>
      )}
      {project?.toPrepare &&
        project.status === 'ready' &&
        !inDirection &&
        dialog?.kind !== 'guide' && (
          <div className="notice setup-banner" role="status" data-testid="setup-banner">
            <span>
              {rich(
                '{title} : ni équipes ni Jira choisis. Le directeur te pose les questions, une à une.',
                { title: <strong>{t('Projet à préparer')}</strong> },
              )}
            </span>
            <button
              className="button"
              data-testid="setup-ask"
              onClick={() =>
                void guard(async () => {
                  await api.askSetup();
                  const direction = projects.find((p) => p.direction);
                  if (direction) selectProject(direction);
                })
              }
            >
              {t('Préparer avec le directeur')}
            </button>
            <button
              className="link-button"
              data-testid="setup-skip"
              title={t(
                'Le bandeau disparaît ; le directeur peut toujours préparer ce projet si tu le lui demandes',
              )}
              onClick={() => void guard(() => api.prepare({ done: true }))}
            >
              {t('Ne plus proposer')}
            </button>
          </div>
        )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <main className={`main ${docked && !office ? 'with-preview' : ''}`}>
        {panelOpen && !office && (
          <PreviewPanel
            agents={agents}
            selectedId={previewId}
            onSelect={setPreviewId}
            focus={focus}
            webApp={project?.webApp !== false}
            views={views}
            onViews={updateViews}
            plan={project?.plan}
            board={board}
            generation={generation}
            baseCommits={project?.baseCommits}
            onClose={() => updateViews({ schema: false, preview: false })}
          />
        )}
        {office ? (
          <OfficeView
            agents={agents}
            selectedId={beside?.id}
            onSelect={goToAgent}
            empty={emptyAgents}
          >
            {beside && (
              <>
                <TerminalPane
                  key={beside.id}
                  terminalId={beside.terminalId ?? ''}
                  title={beside.name}
                  closeLabel={t('Fermer ce terminal, sans arrêter {name}', { name: beside.name })}
                  onClose={() => setOfficeAgent(undefined)}
                  testId="office-terminal"
                  messageBox={beside.worktreePath}
                  choosing={beside.activity.state === 'waiting' && beside.activity.menu}
                  placeholder={
                    beside.sleep && (
                      <AgentAsleep
                        agent={beside}
                        onWake={(a) => void guard(() => api.wake(a.id))}
                      />
                    )
                  }
                />
                <div className="office-terminal-links">
                  <button
                    className="link-button"
                    onClick={() => {
                      wanted.current = beside.id;
                      setOffice(false);
                    }}
                  >
                    {t('Diff, fusion et aperçu de {name}', { name: beside.name })}
                  </button>
                </div>
              </>
            )}
          </OfficeView>
        ) : (
          <TerminalGrid direction={inDirection} empty={emptyAgents}>
            {[
              // The Direction tab keeps each agent in its place, by creation: nothing moves when one
              // starts working. Its directeur keeps the top left corner (styles.css), alone at
              // rest; the others show their terminal only while active, the strip lists them all.
              ...(inDirection
                ? [...agents].filter(shownInDirection).sort((a, b) => a.createdAt - b.createdAt)
                : chefFirst([...agents].sort(workingFirst))
              ).map((agent) => (
                <AgentPane
                  key={agent.id}
                  agent={agent}
                  baseBranch={project?.baseBranch ?? 'main'}
                  onRemove={removeAgent}
                  onMerge={mergeAgent}
                  onFeedback={(a, enabled) => void guard(() => api.setFeedback(a.id, enabled))}
                  onTeams={() => setDialog({ kind: 'teams' })}
                  onWake={(a) => void guard(() => api.wake(a.id))}
                  onDiff={(a) => setDialog({ kind: 'diff', agentId: a.id })}
                  onPreview={(a) => {
                    setPreviewId(a.id);
                    updateViews({ preview: true });
                  }}
                />
              )),
              ...plainTerminals.map((t) => (
                <TerminalPane
                  key={t.id}
                  terminalId={t.id}
                  title={t.title}
                  onClose={() => closeTerminal(t.id)}
                />
              )),
            ]}
          </TerminalGrid>
        )}
      </main>
      {explorerShown && (
        <FileExplorer
          agents={agents}
          baseBranch={project?.baseBranch ?? 'main'}
          request={explorerRequest}
          searchSeq={searchSeq}
          place={explorerPlace.side}
          width={explorerPlace.width}
          onPlace={explorerPlace.setSide}
          onWidth={explorerPlace.setWidth}
          onClose={() => setExplorerOpen(false)}
        />
      )}
      <CreationProgress project={project} agents={agents} onSelect={goToAgent} />
      <VoicePanel
        open={voiceOpen}
        agentId={previewId ?? agents[0]?.id}
        wake={wake}
        onWakeChange={(on) => {
          setWake(on);
          saveWakeSetting(on);
        }}
        onFocus={(f) => {
          setOffice(false);
          setPreviewId(f.agentId);
          updateViews({ schema: true, preview: true, kind: 'agent' });
          setFocus((prev) => ({ ...f, seq: (prev?.seq ?? 0) + 1 }));
        }}
        onOpenFile={(file) => {
          setExplorerOpen(true);
          setExplorerRequest((prev) => ({ file, seq: (prev?.seq ?? 0) + 1 }));
        }}
        onOpen={() => setVoiceOpen(true)}
        onClose={() => setVoiceOpen(false)}
      />
      {dialog?.kind === 'new' && (
        <NewAgentDialog
          initialRole={dialog.role}
          shells={shells}
          shell={shell}
          onShellChange={setShell}
          onCreate={createAgent}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog?.kind === 'teams' && <TeamsDialog onClose={() => setDialog(undefined)} />}
      {dialog?.kind === 'settings' && (
        <SettingsDialog
          agentCount={agents.length}
          onInstallation={() => setDialog({ kind: 'installation' })}
          initialAction={dialog.action}
          onGuide={() => setDialog({ kind: 'guide' })}
          initialTab={dialog.tab}
          adding={dialog.adding}
          onOpened={(id) => {
            setChosen(id);
            setPreviewId(undefined);
          }}
          onClose={() => setDialog(undefined)}
        />
      )}
      {autonomyOpen && project && !inDirection && (
        <AutonomyDialog
          project={project}
          onToggle={async (enabled, choice) => {
            await api.setAutonomy(enabled, choice);
            setAutonomyOpen(false);
          }}
          onClose={() => setAutonomyOpen(false)}
        />
      )}
      {autonomyOpen && inDirection && (
        <DirectionAutonomy
          projects={projects.filter((p) => !p.direction)}
          onClose={() => setAutonomyOpen(false)}
        />
      )}
      {dialog?.kind === 'help' && (
        <HelpDialog
          baseBranch={project?.baseBranch ?? 'main'}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog?.kind === 'repo' && project && (
        <RepoDialog
          project={project}
          onGitHub={() => setDialog({ kind: 'settings', tab: 'github' })}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog?.kind === 'diff' && dialogAgent && (
        <DiffDialog agent={dialogAgent} onClose={() => setDialog(undefined)} />
      )}
    </div>
  );
}
