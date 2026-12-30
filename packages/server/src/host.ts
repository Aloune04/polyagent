import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import type {
  MyAiRequest,
  ModelPermission,
  DifficultyGridOrigin,
  EngineId,
  DifficultyModels,
  ModelCatalogResponse,
  MyAisResponse,
  AccueilResponse,
  EngineRequest,
  EngineSettings,
  Relance,
  ReprendreRequest,
  AcceptDefaultsResponse,
  PendingQuestion,
  AgentCosts,
  AgentInfo,
  ChefStatus,
  BenchRun,
  CloneProjectRequest,
  CostsResponse,
  Difficulty,
  ModelChange,
  ModelsRequest,
  LevelCosts,
  ProjectCosts,
  RemovedCosts,
  FoldersResponse,
  NewProjectRequest,
  GuidedProjectRequest,
  BoardDraft,
  IdeaDecisionRequest,
  IdeaNote,
  PendingJiraWrite,
  StudyPart,
  WhiteboardIdea,
  ProjectSetup,
  ProjectSummary,
  SettingsResponse,
  SheetVersion,
  DirecteurResponse,
  GuideResponse,
} from '@multi-ide/shared';
import { DEFAULT_SERVER_PORT, REGLAGES_REPRIS, RELANCES, TRACKING } from '@multi-ide/shared';
import { STUDY_ROLES } from '@multi-ide/shared';
import { loadRoles } from './roles.js';
import { DOCS_INDEX, firstTask, startingDocs } from './documentation.js';
import {
  DEFAULT_SLEEP_MS,
  DIRECTEUR_ROLE,
  GUIDE_ROLE,
  HttpError,
  Orchestrator,
  hideCredentials,
  type OrchestratorOptions,
} from './agents.js';
import { Competences } from './competences.js';
import {
  addUsage,
  aiProgram,
  Budget,
  costOf,
  dayOf,
  emptyUsage,
  priceOf,
  TokenMeter,
} from './couts.js';
import { claudeHome } from './resume.js';
import { LiveManager, PREVIEW_PORTS } from './live.js';
import { ReportQueue } from './reports.js';
import { DurationLog } from './durations.js';
import { Speech } from './speech.js';
import type { SpeechEngine } from './voix.js';
import type { Transcriber } from './ecoute.js';
import { RemovedAgents } from './removed.js';
import { findProvider } from './providers.js';
import {
  codexHome,
  codexLogin,
  engineSettings,
  engineStates,
  opencodeDataDir,
  opencodeLogins,
  setQuotaThreshold,
} from './moteurs.js';
import { describeAi, MY_AI_KINDS, usesKey, aiEnv, type StoredAi } from './mes-ia.js';
import type { CostlyModel, MyAiChoice } from './agents.js';
import { findProgram } from './outils.js';
import { ModelCatalog } from './modeles.js';
import { DEFAULT_DIFFICULTY_MODELS, isGitHubUrl, type Settings } from './settings.js';
import { defaultGrid } from './grille.js';
import type { TerminalManager } from './terminals.js';
import { WorkspaceManager, gitAuth, gitRemote, pathExists } from './workspace.js';
import { detectProjectPorts, PortRegistry, type ProjectPort } from './ports.js';
import { JiraWrites } from './jira-writes.js';
import { ModelPermissions } from './modeles-couteux.js';
import { Ideas } from './ideas.js';
import { JiraError } from './jira.js';

/** The project given when the server starts (MULTI_IDE_PROJECT and its companions). */
export interface StartProject {
  /** Existing repository; none for the demo project. */
  project?: string;
  /** Folder of its worktrees and state (MULTI_IDE_HOME). */
  home?: string;
  app?: string;
  baseBranch?: string;
  /** Remote set when it has none (MULTI_IDE_REMOTE). */
  remoteUrl?: string;
}

export interface ProjectHostOptions {
  terminals: TerminalManager;
  /** The voice of the stack (Piper), when a voice service is given. */
  voix?: SpeechEngine;
  /** Whisper of the stack's voice service, when one is given (ADR-0070). */
  ecoute?: Transcriber;
  settings: Settings;
  /** Holds the demo project, the worktrees and state of the other projects (`depots/`). */
  dataDir: string;
  /** Template of the demo project and of new web projects. */
  template: string;
  /** Folder proposed for cloning or creating a project. */
  folder: string;
  start?: StartProject;
  orchestrator?: Omit<
    OrchestratorOptions,
    'live' | 'projectName' | 'remoteUrl' | 'gitToken' | 'openlegi'
  >;
  live?: { firstPort?: number; servers?: boolean };
  /** The port this server listens on: never given to a project (ADR-0057). */
  serverPort?: number;
  /** Install the web app's dependencies (skipped in tests). */
  install?: boolean;
  /**
   * Terminals saved under the limit (ADR-0031): an agent of a tab in the background goes to
   * sleep after `sleepMs` idle (0: never), and one idle for `freeIdleMs` may go to sleep to
   * give its terminal to another.
   */
  sleepMs?: number;
  freeIdleMs?: number;
  /**
   * Start with no project open, on the welcome screen, unless a project is given at start
   * (ADR-0060). Off: the project chosen last and the other tabs reopen at once (ADR-0027).
   */
  welcome?: boolean;
}

interface Opened {
  /** Stable identifier: the name of its state folder (`demo` for the demo project). */
  id: string;
  /** Folder of the repository; none for the demo project. */
  path?: string;
  workspace: WorkspaceManager;
  orchestrator: Orchestrator;
  live: LiveManager;
  /** The port of its own development server (ADR-0057); none for the demo and Direction. */
  port?: ProjectPort;
  /** Its agents are back and new ones can be created. */
  ready?: Promise<void>;
}

const GIT_IDENTITY = ['-c', 'user.name=Multi-IDE', '-c', 'user.email=multi-ide@localhost'];

/** Who writes each part of the study of an idea (ADR-0059), in the Direction tab, and what. */
const STUDY_AGENTS: Record<StudyPart, { name: string; asked: string }> = {
  chef: {
    name: 'Chef de projet (études)',
    asked: 'Ta partie : les grandes étapes, les équipes, la durée estimée.',
  },
  finances: {
    name: 'Directeur financier',
    asked: 'Ta partie : le coût estimé en jetons et sa place dans le budget.',
  },
  competences: {
    name: 'Responsable des compétences',
    asked: 'Ta partie : les rôles nécessaires, ceux qui manquent ou sont à renforcer.',
  },
  innovation: {
    name: 'Innovation (idées)',
    asked: 'Ta partie : les améliorations, les concurrents, les idées voisines.',
  },
  critique: {
    name: 'Critique (idées)',
    asked:
      'Ta partie : les questions dures, les risques, les hypothèses à vérifier, les raisons de ne pas le faire.',
  },
};
const FOLDER_NAME = /^[\p{L}\p{N}_][\p{L}\p{N}_.-]{0,99}$/u;
const REMOTE = /^(https:\/\/|ssh:\/\/|git@[\w.-]+:)\S+$/;
const FOLDER_LIMIT = 300;
/** A report kept this long for the directeur shows as late on the Direction tab. */
export const REPORT_LATE_MS = 10 * 60_000;

/** What the directeur says aloud in one go: more is a report, not a sentence. */
const SPOKEN_LIMIT = 300;
/**
 * After the person spoke to the directeur, what it says aloud within this time answers her
 * (ADR-0071): read even with the announcements off, the microphone open for her answer.
 */
const CONVERSATION_MS = 10 * 60_000;
const DIRECTION_README = `# Direction

Dossier de l'onglet Direction de Polyagent : le directeur y suit tous les projets ouverts,
reçoit les comptes rendus des chefs de projet et les demandes d'autorisation des agents.
Polyagent l'a créé ; rien n'y est à modifier.
`;

/**
 * The projects the IDE works on: the demo, existing repositories, clones or new projects,
 * chosen in the settings. Several can be open at once, each with its agents; the active one
 * (opened or chosen last) gets the requests that name no project. `open` replaces the active
 * project (its agents stop, their worktrees stay, they come back with it); `add` opens one
 * beside the others. Emits the events of every open project with its id (`project`, `agent`,
 * `agent-removed`), `projects` when the list or what it shows changes, and `switched` when
 * the active project changes.
 */
/** Why the person's « oui » is asked for a model, in her words. */
const MODEL_ASK_WHY: Record<ModelPermission['why'], string> = {
  pointe: 'modèle de pointe',
  budget: 'budget du jour dépassé',
  escalade: 'toujours rouge au plus haut de la grille',
};

export class ProjectHost extends EventEmitter {
  /** Preparation of the project opened last (copy, install, restoring its agents). */
  ready: Promise<void> = Promise.resolve();
  private readonly opened = new Map<string, Opened>();
  /** The project chosen last, the Direction tab aside: the one its AIs work for. */
  private chosenProject?: string;
  private current?: Opened;
  private busy?: string;
  /** Reopening the tabs of the last start: the list in the settings stays as it is. */
  private restoring = false;
  private lastSummary = '';
  /** Reports of the chefs de projet kept on disk until the directeur is free. */
  private readonly reports: ReportQueue;
  /** The agents removed lately, so that their cost of the day is still counted. */
  private readonly removed: RemovedAgents;
  /** What finished tasks took, to estimate the next ones: one log for every project. */
  private readonly durations: DurationLog;
  /** Puts the idle agents of the tabs in the background to sleep (ADR-0031). */
  private sleepTimer?: NodeJS.Timeout;
  /** Terminals being freed for someone (ADR-0031). */
  private freeing = 0;
  /** The kept reports are being typed: a second round would type the same one twice. */
  private tellingReports = false;
  /** When the person last spoke to the directeur (ADR-0071). */
  private spokeToDirectorAt = 0;
  /** The versions of Polyagent's role sheets, for every project (ADR-0025). */
  readonly competences: Competences;
  /** The tokens of the agents' AIs and the daily budget (ADR-0026). */
  private readonly meter: TokenMeter;
  readonly budget: Budget;
  /** One port per project, never Polyagent's nor another project's (ADR-0057). */
  readonly ports: PortRegistry;
  /** The directeur's writes to Jira, waiting for the person's « oui » (ADR-0057). */
  readonly jiraWrites: JiraWrites;
  /** The costly models waiting for the person's « oui » (ADR-0069). */
  readonly modelPermissions: ModelPermissions;
  /** The whiteboard of ideas, before any project (ADR-0059). */
  readonly ideas: Ideas;
  /** The models each AI offers here, chosen in lists rather than typed. */
  readonly models: ModelCatalog;
  /** The default grid drawn from the main AI of « Mes IA » (ADR-0069); none: Claude's. */
  private drawnGrid?: { grid: DifficultyModels; engine: EngineId; from: string };
  /** The budget alert already given today: 0.8 (80 %), then 1 (spent). */
  private alerted = { day: '', level: 0 };

  constructor(private readonly options: ProjectHostOptions) {
    super();
    this.reports = new ReportQueue(path.join(options.dataDir, 'comptes-rendus.json'));
    this.removed = new RemovedAgents(path.join(options.dataDir, 'agents-supprimes.json'));
    this.durations = new DurationLog(path.join(options.dataDir, 'durees.json'));
    this.competences = new Competences(path.join(options.dataDir, 'competences'));
    this.meter = new TokenMeter(options.orchestrator?.claudeHome ?? claudeHome());
    this.budget = new Budget(path.join(options.dataDir, 'couts.json'));
    this.ports = new PortRegistry(path.join(options.dataDir, 'ports.json'), {
      server: options.serverPort ?? DEFAULT_SERVER_PORT,
      previews: { first: options.live?.firstPort ?? 5300, count: PREVIEW_PORTS },
    });
    this.ideas = new Ideas(Ideas.fileIn(options.dataDir));
    this.models = new ModelCatalog({
      file: path.join(options.dataDir, 'modeles.json'),
      hasProgram: (name) => findProgram(name),
      ollamaUrl: () => this.settings.providers().find((p) => p.id === 'ollama')?.url,
    });
    this.modelPermissions = new ModelPermissions(ModelPermissions.fileIn(options.dataDir));
    this.jiraWrites = new JiraWrites(
      JiraWrites.fileIn(options.dataDir),
      () => this.options.settings.jiraAccess,
    );
    void this.refreshGrid().catch((err: unknown) => console.error('[grille] :', err));
    // A terminal ended or the limit went up: the agents waiting for one start.
    options.terminals.onFreed(() => this.wakeQueued());
    const sleepMs = options.sleepMs ?? DEFAULT_SLEEP_MS;
    if (sleepMs > 0) {
      this.sleepTimer = setInterval(() => void this.sleepIdle(sleepMs), Math.min(30_000, sleepMs));
      this.sleepTimer.unref();
    }
  }

  /** Puts to sleep the agents idle for `idleMs`, in every tab (ADR-0031, ADR-0033). */
  async sleepIdle(idleMs: number): Promise<void> {
    for (const opened of this.opened.values()) {
      await opened.orchestrator
        .sleepIdle(idleMs)
        .catch((err: unknown) => console.error('[projet] veille :', err));
    }
  }

  /**
   * Frees a terminal under the limit (ADR-0031): the agent idle the longest goes to sleep, in a
   * tab in the background first. Never a chef de projet, the directeur, nor an agent that works
   * or waits for an answer. False when none can.
   */
  async freeTerminal(): Promise<boolean> {
    const idleMs = this.options.freeIdleMs ?? 60_000;
    // Never an agent whose AI still has a command running: stopping its terminal kills it
    // (ADR-0041).
    const best = async (tabs: Opened[]) => {
      const candidates = await Promise.all(
        tabs.map(async (o) => {
          const candidate = await o.orchestrator.sleepableCandidate(idleMs);
          return candidate ? [{ orchestrator: o.orchestrator, ...candidate }] : [];
        }),
      );
      return candidates.flat().sort((a, b) => a.since - b.since)[0];
    };
    const tabs = [...this.opened.values()];
    const chosen =
      (await best(tabs.filter((o) => o !== this.current))) ??
      (await best(tabs.filter((o) => o === this.current)));
    if (!chosen) return false;
    // The freed place goes to whoever asked, not to an agent of the queue: the asker opens its
    // terminal as soon as this resolves, before the queue is looked at again.
    this.freeing += 1;
    try {
      await chosen.orchestrator.sleep(chosen.id);
    } finally {
      setImmediate(() => {
        this.freeing -= 1;
        this.wakeQueued();
      });
    }
    return true;
  }

  /** Starts the agents waiting for a terminal, the tab in front first. */
  private wakeQueued(): void {
    if (this.freeing > 0) return;
    const tabs = [...this.opened.values()].sort(
      (a, b) => Number(b === this.current) - Number(a === this.current),
    );
    for (const opened of tabs) opened.orchestrator.wakeQueued();
  }

  /** What every agent of every open project spent, today and in all, and its context now. */
  /** The questions of every project waiting for the person, the oldest first (ADR-0046). */
  pendingQuestions(): PendingQuestion[] {
    const pending: PendingQuestion[] = [];
    for (const opened of this.opened.values()) {
      for (const info of opened.orchestrator.list()) {
        if (!info.ask) continue;
        pending.push({
          projectId: opened.id,
          projectName: opened.orchestrator.project.name ?? opened.id,
          agentId: info.id,
          agentName: info.name,
          questionId: info.ask.id,
          text: info.ask.text,
          ...(info.ask.defaut ? { defaut: info.ask.defaut } : {}),
          ...(info.ask.raison ? { raison: info.ask.raison } : {}),
          since: info.ask.since,
        });
      }
    }
    return pending.sort((a, b) => a.since - b.since);
  }

  /** Accepts the proposed answers the person chose, one after the other (ADR-0046). */
  async acceptDefaults(items: unknown): Promise<AcceptDefaultsResponse> {
    const list = Array.isArray(items) ? items.slice(0, 50) : [];
    const accepted: AcceptDefaultsResponse['accepted'] = [];
    const refused: AcceptDefaultsResponse['refused'] = [];
    for (const raw of list as Record<string, unknown>[]) {
      const questionId = String(raw?.questionId ?? '');
      const opened = this.opened.get(String(raw?.projectId ?? ''));
      const agent = opened?.orchestrator.get(String(raw?.agentId ?? ''));
      if (!opened || !agent) {
        refused.push({ questionId, reason: 'Agent introuvable' });
        continue;
      }
      try {
        const defaut = await opened.orchestrator.acceptDefault(agent.id, questionId);
        accepted.push({ agentName: agent.name, defaut });
      } catch (err) {
        refused.push({ questionId, reason: err instanceof Error ? err.message : String(err) });
      }
    }
    return { accepted, refused };
  }

  async costs(now = new Date()): Promise<CostsResponse> {
    const direction = this.directionOpened();
    const ordered = [...this.opened.values()].sort(
      (a, b) => Number(b === direction) - Number(a === direction),
    );
    const today = emptyUsage();
    const prices = this.settings.modelPrices;
    const levels = new Map<number, LevelCosts>();
    // The tasks of one level: agents, tokens and money (an unknown price counts as « unpriced »).
    const level = (difficulty: Difficulty | undefined): LevelCosts => {
      let entry = levels.get(difficulty ?? 0);
      if (!entry) {
        entry = {
          ...(difficulty ? { level: difficulty } : {}),
          agents: 0,
          weightedToday: 0,
          weightedTotal: 0,
          costToday: 0,
          costTotal: 0,
          unpriced: 0,
        };
        levels.set(difficulty ?? 0, entry);
      }
      return entry;
    };
    let cost = 0;
    const projects: ProjectCosts[] = [];
    for (const opened of ordered) {
      const agents: AgentCosts[] = [];
      const projectToday = emptyUsage();
      let projectCost = 0;
      for (const info of opened.orchestrator.list()) {
        const ai = aiProgram(info.command);
        const usage = await this.meter.usage(info.worktreePath, now);
        addUsage(projectToday, usage.today);
        // Another provider than Anthropic charges its own prices: not known here.
        const price = info.provider ? undefined : priceOf(info.model, prices);
        const costToday = costOf(usage.today.weighted, price);
        const costTotal = costOf(usage.total.weighted, price);
        projectCost += costToday ?? 0;
        const row = level(info.difficulty);
        row.agents += 1;
        row.weightedToday += usage.today.weighted;
        row.weightedTotal += usage.total.weighted;
        row.costToday += costToday ?? 0;
        row.costTotal += costTotal ?? 0;
        if (price === undefined && usage.total.weighted > 0) row.unpriced += 1;
        agents.push({
          id: info.id,
          name: info.name,
          role: info.role?.name,
          team: info.role?.team?.name,
          leads: info.role?.leads,
          ai,
          model: info.model,
          ...(info.difficulty ? { difficulty: info.difficulty } : {}),
          measured: usage.found || ai === 'claude',
          today: usage.today,
          total: usage.total,
          ...(costToday !== undefined ? { cost: costToday, totalCost: costTotal } : {}),
          context: usage.context,
          ...(info.resets ? { resets: info.resets } : {}),
        });
      }
      addUsage(today, projectToday);
      cost += projectCost;
      projects.push({
        id: opened.id,
        name: opened.orchestrator.project.name,
        ...(opened === direction ? { direction: true } : {}),
        agents,
        today: projectToday,
        cost: projectCost,
      });
    }
    // Removed agents still count for the day: the AI kept their conversations. One that came
    // back under the same name shares its conversations with the agent now there: counted once.
    const alive = new Set(
      ordered.flatMap((o) => o.orchestrator.list().map((a) => path.resolve(a.worktreePath))),
    );
    const removed: RemovedCosts[] = [];
    for (const gone of this.removed.list()) {
      if (alive.has(path.resolve(gone.path))) continue;
      const usage = await this.meter.usage(gone.path, now);
      if (usage.today.turns === 0) continue;
      addUsage(today, usage.today);
      const price = gone.provider ? undefined : priceOf(gone.model, prices);
      const goneCost = costOf(usage.today.weighted, price);
      cost += goneCost ?? 0;
      // Removed agents add to the level of the day only: their older tokens are not counted.
      const row = level(gone.difficulty);
      row.weightedToday += usage.today.weighted;
      row.costToday += goneCost ?? 0;
      if (price === undefined) row.unpriced += 1;
      removed.push({
        name: gone.name,
        project: gone.project,
        role: gone.role,
        model: gone.model,
        ...(gone.difficulty ? { difficulty: gone.difficulty } : {}),
        today: usage.today,
        ...(goneCost !== undefined ? { cost: goneCost } : {}),
      });
    }
    return {
      day: dayOf(now),
      projects,
      removed,
      today,
      cost,
      levels: [...levels.entries()].sort(([a], [b]) => a - b).map(([, row]) => row),
      prices,
      budget: await this.budget.get(),
    };
  }

  /**
   * Changes the model of the agents matching every filter given (project, team, role, agents
   * named one by one); without a filter, every agent of the projects. The Direction tab's own
   * agents change only when it is named.
   */
  async setModels(request: ModelsRequest): Promise<ModelChange[]> {
    const same = (wanted: string | undefined, ...values: (string | undefined)[]) =>
      !wanted || values.some((v) => v?.toLowerCase() === wanted.trim().toLowerCase());
    const direction = this.directionOpened();
    const named = new Set((request.agents ?? []).map(String));
    const changes: ModelChange[] = [];
    for (const opened of this.opened.values()) {
      if (opened === direction && request.project !== opened.id) continue;
      if (!same(request.project, opened.id, opened.orchestrator.project.name)) continue;
      for (const info of opened.orchestrator.list()) {
        if (named.size > 0 && !named.has(`${opened.id}/${info.id}`)) continue;
        if (!same(request.team, info.role?.team?.id, info.role?.team?.name)) continue;
        if (!same(request.role, info.role?.id, info.role?.name)) continue;
        // Agents without an AI (a shell, the fake agent) keep theirs.
        if (!info.command || !aiProgram(info.command)) continue;
        try {
          // In bulk, no AI is restarted: each takes the model at its next start.
          const { live } = await opened.orchestrator.setModel(info.id, request.model, false);
          changes.push({
            project: opened.id,
            agent: info.id,
            name: info.name,
            model: request.model.trim(),
            live,
          });
        } catch (err) {
          if (err instanceof HttpError && err.status === 400) throw err;
        }
      }
    }
    if (changes.length === 0) throw new HttpError(404, 'Aucun agent ne correspond');
    return changes;
  }

  /**
   * Tells the directeur financier (else the directeur) when today's tokens pass 80 % then
   * 100 % of the budget, once per level and per day, with the biggest spenders.
   */
  async checkBudget(now = new Date()): Promise<boolean> {
    const budget = await this.budget.get();
    if (!budget) return false;
    const costs = await this.costs(now);
    const used = costs.today.weighted / 1_000_000;
    const level = used >= budget ? 1 : used >= budget * 0.8 ? 0.8 : 0;
    if (this.alerted.day !== costs.day) this.alerted = { day: costs.day, level: 0 };
    if (level <= this.alerted.level) return false;
    const top = costs.projects
      .flatMap((p) => p.agents.map((a) => ({ ...a, project: p.name })))
      .sort((a, b) => b.today.weighted - a.today.weighted)
      .slice(0, 3)
      .map((a) => `${a.name} (${a.project}) ${(a.today.weighted / 1_000_000).toFixed(1)} M`);
    const text =
      `[Polyagent · Coûts] Budget du jour ${level === 1 ? 'dépassé' : 'à 80 %'} : ` +
      `${used.toFixed(1)} M sur ${budget} M jetons pondérés. Plus gros : ${top.join(', ')}.`;
    const finance = this.directionOpened()?.orchestrator;
    const told =
      (await finance?.tellRole('directeur-financier', text)) ||
      (finance?.directorReady() && (await finance.tellDirector(text)));
    if (told) this.alerted.level = level;
    return Boolean(told);
  }

  /**
   * Who proposes a new version of a role sheet: an agent of the Direction tab (its MCP tools
   * name it), or the person from the page.
   */
  proposer(from: Orchestrator | undefined, agentId: string | undefined): string {
    if (!agentId) return 'la personne';
    const agent = from === this.directionOpened()?.orchestrator ? from?.get(agentId) : undefined;
    if (!agent) {
      throw new HttpError(403, 'Seuls les agents de l’onglet Direction peuvent faire cela');
    }
    return agent.name;
  }

  /**
   * Banc d'essai of a proposed version: in an open project, for each reference task of the
   * role, one agent with the sheet in use (A) and one with the proposed sheet (B), same task,
   * same AI. `command` replaces the role's AI (tests).
   */
  async bench(
    role: string,
    version: number,
    projectId: string,
    command?: string,
  ): Promise<BenchRun[]> {
    const direction = this.directionOpened();
    const opened = this.opened.get(projectId);
    if (!opened || opened === direction) {
      const ids = [...this.opened.values()].filter((o) => o !== direction).map((o) => o.id);
      throw new HttpError(
        404,
        `Projet ouvert attendu pour le banc d’essai : ${ids.join(', ') || 'aucun'}`,
      );
    }
    const { before, beforeVersion, after, tasks } = await this.competences.benchSheets(
      role,
      version,
    );
    const { orchestrator } = opened;
    const runs: BenchRun[] = [];
    const created: string[] = [];
    try {
      for (const [i, task] of tasks.entries()) {
        const text =
          `${task.task}\n\nCritères de réussite : ${task.criteria}\n\n` +
          'Banc d’essai d’une fiche de rôle : travaille comme d’habitude et commite sur ta ' +
          'branche ; ne fusionne et ne pousse rien.';
        const agents: string[] = [];
        for (const [label, sheet] of [
          ['A', before],
          ['B', after],
        ] as const) {
          const agent = await orchestrator.create(
            { name: `Banc ${role} ${label}${i + 1}`, task: text, command },
            { wait: false, sheet },
          );
          created.push(agent.id);
          agents.push(agent.id);
        }
        runs.push({
          project: opened.id,
          projectName: orchestrator.project.name,
          task: task.title,
          before: agents[0],
          beforeVersion,
          after: agents[1],
        });
      }
    } catch (err) {
      // Half a bench compares nothing.
      for (const id of created) await orchestrator.remove(id).catch(() => {});
      throw err;
    }
    await this.competences.recordRuns(role, version, runs);
    return runs;
  }

  /**
   * The comparison of a bench. The work of its agents is kept with the version (their diffs),
   * then they leave the project.
   */
  async judge(
    role: string,
    version: number,
    body: { verdict?: string; details?: string },
    by: string,
  ): Promise<SheetVersion> {
    const entry = await this.competences.judge(
      role,
      version,
      String(body.verdict ?? ''),
      String(body.details ?? ''),
      by,
    );
    const dir = this.competences.resultsDir(role, version);
    await fs.mkdir(dir, { recursive: true });
    for (const run of entry.bench?.runs ?? []) {
      const orchestrator = this.opened.get(run.project)?.orchestrator;
      for (const id of [run.before, run.after]) {
        if (!orchestrator?.get(id)) continue;
        try {
          const { diff } = await orchestrator.diff(id);
          await fs.writeFile(path.join(dir, `${id}.diff`), diff);
          await orchestrator.remove(id);
        } catch (err) {
          console.error(`[competences] banc ${id} :`, err);
        }
      }
    }
    return entry;
  }

  get orchestrator(): Orchestrator {
    if (!this.current) throw new HttpError(503, 'Aucun projet ouvert');
    return this.current.orchestrator;
  }

  /** The active project, if any (none before `start`). */
  get active(): Orchestrator | undefined {
    return this.current?.orchestrator;
  }

  get activeId(): string | undefined {
    return this.current?.id;
  }

  /** An open project by its id. */
  get(id: string): Orchestrator | undefined {
    return this.opened.get(id)?.orchestrator;
  }

  /** The open projects, in the order they were opened, the Direction tab first. */
  projects(now = Date.now()): ProjectSummary[] {
    const direction = this.directionOpened();
    const ordered = [...this.opened.values()].sort(
      (a, b) => Number(b === direction) - Number(a === direction),
    );
    return ordered.map((opened) => {
      const { id, path: folder, orchestrator } = opened;
      const agents = orchestrator.list();
      const lead = agents.find(
        (a) => a.role?.leads === (opened === direction ? 'direction' : 'project'),
      );
      const { stalledSince, paused, toPrepare } = orchestrator.project;
      return {
        id,
        name: orchestrator.project.name,
        path: folder,
        active: id === this.current?.id,
        status: orchestrator.project.status,
        agents: agents.length,
        waiting: agents.filter((a) => a.activity.state === 'waiting').length,
        working: agents.filter((a) => a.activity.state === 'working' && !a.sleep).length,
        ...(opened === direction ? { direction: true } : {}),
        ...(lead ? { chef: chefStatus(lead) } : {}),
        ...(stalledSince ? { stalledSince } : {}),
        ...(paused ? { paused } : {}),
        ...(orchestrator.project.autonomy ? { autonomy: orchestrator.project.autonomy } : {}),
        ...(toPrepare ? { toPrepare } : {}),
        ...(opened.port
          ? {
              port: opened.port.port,
              ...(opened.port.conflict ? { portConflict: opened.port.conflict } : {}),
            }
          : {}),
        ...(opened === direction && this.reports.length > 0
          ? {
              reports: {
                count: this.reports.length,
                since: this.reports.since()!,
                late: now - this.reports.since()! >= REPORT_LATE_MS,
              },
            }
          : {}),
      };
    });
  }

  /**
   * Opens the Direction tab, where the directeur follows every open project, creating its
   * small repository the first time.
   */
  async openDirection({
    select = true,
    relance,
  }: { select?: boolean; relance?: Relance } = {}): Promise<ProjectSummary[]> {
    const dir = this.directionPath;
    if (!(await pathExists(path.join(dir, '.git')))) {
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, 'README.md'), DIRECTION_README);
      const git = simpleGit(dir);
      await git.init(['-b', 'main']);
      await git.add('.');
      await git.raw([...GIT_IDENTITY, 'commit', '-m', 'Direction']);
    }
    await this.open(dir, { keep: true, remember: false, select, relance });
    return this.projects();
  }

  /**
   * The guide of the Aide page (ADR-0028): its agent in the Direction tab, created the first
   * time, the tab opened in the background when it is not open yet.
   */
  async guide(command?: string): Promise<GuideResponse> {
    const { project, agent } = await this.directionAgent(GUIDE_ROLE, 'Guide', command);
    return { project, agent };
  }

  /**
   * The directeur, ready when Polyagent starts (`pnpm demarrer`): the Direction tab opened in
   * the background when it is not open yet, its directeur created the first time. An existing
   * directeur restarts on its own, on its last conversation.
   */
  directeur(command?: string): Promise<DirecteurResponse> {
    return this.directionAgent(
      DIRECTEUR_ROLE,
      this.settings.english ? 'Director' : 'Directeur',
      command,
    );
  }

  /** The agent of the Direction tab with this role, created when there is none. */
  private async directionAgent(
    role: string,
    name: string,
    command?: string,
  ): Promise<DirecteurResponse> {
    if (!this.directionOpened()) await this.openDirection({ select: false });
    const direction = this.directionOpened()!;
    await direction.ready;
    const existing = direction.orchestrator.list().find((a) => a.role?.id === role);
    if (existing) return { project: direction.id, agent: existing, created: false };
    const agent = await direction.orchestrator.create(
      { name, role, ...(command ? { command } : {}) },
      { wait: false },
    );
    return { project: direction.id, agent, created: true };
  }

  /**
   * A report to the directeur, from a chef de projet or from a colleague of the Direction tab
   * (directeur financier, responsable des compétences), typed into its terminal at once, or as
   * soon as it is free (it may be waiting on the person). Refused without a directeur: the
   * agent then tells the person in its own terminal.
   */
  async report(from: Orchestrator, agentId: string, text: string): Promise<'told' | 'kept'> {
    const line = String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!line) throw new HttpError(400, 'Compte rendu vide');
    const direction = this.directionOpened()?.orchestrator;
    const agent = from.get(agentId);
    // The directeur's colleagues of the Direction tab (directeur financier, responsable des
    // compétences) report to it too.
    const colleague =
      Boolean(agent?.role) && from === direction && agent?.role?.leads !== 'direction';
    if (agent?.role?.leads !== 'project' && !colleague) {
      throw new HttpError(
        403,
        'Seuls les chefs de projet et l’onglet Direction rendent compte au directeur',
      );
    }
    if (!direction?.list().some((a) => a.role?.leads === 'direction')) {
      throw new HttpError(
        409,
        'Pas de directeur dans l’onglet Direction : dis-le à la personne ici.',
      );
    }
    from.noteReport(agentId);
    this.emit('announce', {
      text: colleague
        ? `${agent!.role!.name} te fait un rapport.`
        : `Le chef de projet de ${from.project.name} te fait un rapport.`,
      priority: 'normal',
    });
    await this.reports.push(
      colleague
        ? `[${agent!.role!.name}] ${line}`
        : `[Chef de projet · ${from.project.name}] ${line}`,
    );
    await this.tellReports();
    return this.reports.length === 0 ? 'told' : 'kept';
  }

  /**
   * The preparation of a project (ADR-0057), with the teams of another open project proposed
   * while it has chosen none: the person often keeps the same teams from one project to the next.
   */
  async setup(of: Orchestrator): Promise<ProjectSetup> {
    const setup = await of.setup();
    if (setup.teamsChosen) return setup;
    const direction = this.directionOpened();
    for (const opened of this.opened.values()) {
      if (opened.orchestrator === of || opened === direction || !opened.path) continue;
      const other = await opened.orchestrator.setup();
      const teams = other.selected.filter((id) => setup.teams.some((t) => t.id === id));
      if (other.teamsChosen && teams.length > 0) {
        return { ...setup, proposed: { project: opened.orchestrator.project.name, teams } };
      }
    }
    return setup;
  }

  /**
   * The person's decision about an idea (ADR-0059, part 3). Later or refused: the idea stays.
   * A POC or a launch: a new repository holding the idea and its study (`docs/idee.md`), opened
   * in a tab, with its chef de projet created and told what to do; the directeur is told too.
   * A POC takes the dev team alone.
   */
  async decideIdea(
    id: string,
    input: IdeaDecisionRequest,
    /** The AI of the chef de projet (tests). */
    command?: string,
  ): Promise<WhiteboardIdea> {
    const idea = await this.ideas.idea(id);
    if (input.choix === 'plus-tard' || input.choix === 'refuser') {
      return this.ideas.decide(id, input.choix === 'refuser' ? 'refusee' : 'plus-tard');
    }
    if (input.choix !== 'poc' && input.choix !== 'lancer') {
      throw new HttpError(400, 'Choix : plus-tard, refuser, poc ou lancer');
    }
    const poc = input.choix === 'poc';
    const name =
      String(input.nom ?? '').trim() || `${folderName(idea.title) || 'idee'}${poc ? '-poc' : ''}`;
    const { notes } = await this.ideaSheet(id);
    await this.create(
      {
        name,
        template: input.modele === 'web' ? 'web' : 'vide',
        keep: true,
        ...(input.dossier ? { folder: input.dossier } : {}),
      },
      { 'docs/idee.md': ideaMarkdown(idea, notes, poc) },
      undefined,
      // The person stays with the directeur, who prepares the project with her (ADR-0065).
      false,
    );
    const opened = [...this.opened.values()].find((o) => path.basename(o.path ?? '') === name);
    if (!opened?.path) throw new HttpError(500, `Projet ${name} créé mais pas ouvert`);
    await opened.ready;
    const of = opened.orchestrator;
    if (poc) await of.prepareProject({ teams: ['dev'], done: true });
    const task = poc
      ? `POC de l'idée « ${idea.title} » : lis docs/idee.md, dis en une phrase ce que le POC doit prouver (la partie « Étapes » de l'étude le propose), puis fais-en une seule carte avec proposer_decoupage et un sprint court. Équipe dev seule, le plus petit code qui prouve. À la fin, rends compte : prouvé ou non, et pourquoi.`
      : `Nouveau projet né de l'idée « ${idea.title} » : lis docs/idee.md (l'idée et son étude). Le directeur l'a préparé avec la personne (Jira, équipes). Propose d'abord les premières ADR (une par décision structurante) et fais-les écrire ; puis le découpage en plusieurs cartes et le premier sprint (proposer_decoupage), la première carte complétant la documentation de docs/ créée avec le projet.`;
    // The chef de projet waits for the directeur (ADR-0065): it starts once Jira and the teams
    // are set, with this task.
    await this.saveLaunch(opened.path, task);
    const project = { id: opened.id, name, path: opened.path };
    const decided = await this.ideas.decide(id, poc ? 'poc' : 'lancee', project);
    // The directeur gets the report and prepares the project (ADR-0065): created when none.
    await this.directeur(command);
    await this.tellDirectorOf(
      poc
        ? `[Polyagent] Rapport : la personne fait un POC de l'idée « ${idea.title} » : projet ${name} (projet ${opened.id}), équipe dev seule ; docs/idee.md a l'idée et son étude (lire_idee ${idea.id}). Demande-lui s'il faut un projet Jira : en créer un (jira_creer_projet, Kanban, elle valide), en suivre un existant (preparer_projet), ou aucun. Puis lance son chef de projet avec lancer_chef ; suis-le avec sprint.`
        : `[Polyagent] Rapport : la personne lance le projet ${name} (projet ${opened.id}) depuis l'idée « ${idea.title} » ; docs/idee.md a l'idée et son étude (lire_idee ${idea.id}). Prépare-le avec elle, une question à la fois : 1) le projet Jira : en créer un (jira_creer_projet, Scrum ou Kanban, elle valide) ou suivre un existant (preparer_projet jira) ; 2) les équipes (preparer_projet equipes), à partir de celles que l'étude propose ; 3) quand tout est prêt, lance son chef de projet avec lancer_chef : premières ADR, découpage, premier sprint.`,
    );
    return decided;
  }

  /** The file of a project's state folder keeping the task of its chef de projet to come. */
  private async launchFile(project: string): Promise<string> {
    return path.join(await this.rootFor(project), 'state', 'lancement.json');
  }

  private async saveLaunch(project: string, task: string): Promise<void> {
    const file = await this.launchFile(project);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, `${JSON.stringify({ task }, null, 2)}\n`);
  }

  /**
   * The chef de projet of a project, started by the directeur once the project is ready
   * (ADR-0065): with the task kept at the launch of its idea, and the directeur's word.
   */
  async startChef(projectId: string, note?: string, command?: string): Promise<AgentInfo> {
    const opened = this.opened.get(projectId);
    if (!opened?.path || opened === this.directionOpened()) {
      throw new HttpError(404, `Projet ouvert inconnu : ${projectId}`);
    }
    await opened.ready;
    const of = opened.orchestrator;
    if (of.list().some((a) => a.role?.leads === 'project')) {
      throw new HttpError(409, `${path.basename(opened.path)} a déjà un chef de projet`);
    }
    const file = await this.launchFile(opened.path);
    const kept = await fs
      .readFile(file, 'utf8')
      .then((raw) => String((JSON.parse(raw) as { task?: unknown }).task ?? ''))
      .catch(() => '');
    const word = String(note ?? '').trim();
    const task = [
      kept ||
        'Le directeur te confie ce projet : lis le README et docs/, propose les premières ADR, puis le découpage en cartes et le premier sprint (proposer_decoupage).',
      word && `Le directeur ajoute : ${word}`,
    ]
      .filter(Boolean)
      .join(' ');
    const chef = await of.create(
      {
        name: this.settings.english ? 'Project lead' : 'Chef de projet',
        role: 'chef-de-projet',
        task,
        ...(command ? { command } : {}),
      },
      { wait: false },
    );
    await fs.rm(file, { force: true });
    return chef;
  }

  /**
   * The study of an idea of the whiteboard (ADR-0059, part 2): each part asked of its agent in
   * the Direction tab, created when there is none, which reads the idea and writes its part.
   */
  async askStudy(id: string, innovation: boolean, choices?: unknown): Promise<WhiteboardIdea> {
    const idea = await this.ideas.askStudy(id, innovation, choices);
    for (const part of idea.study!.parts) {
      const { name, asked } = STUDY_AGENTS[part];
      const { agent } = await this.directionAgent(STUDY_ROLES[part], name);
      const direction = this.directionOpened()!.orchestrator;
      await direction.messageStarting(
        agent.id,
        `[Polyagent] Étude de l'idée « ${idea.title} » (${idea.id}) : lis-la avec lire_idee, ` +
          `puis écris ta partie avec ecrire_etude (idee : ${idea.id}, partie : ${part}). ${asked}`,
      );
    }
    this.emit('announce', {
      text: `L'étude de l'idée « ${idea.title} » est lancée.`,
      priority: 'normal',
    });
    return idea;
  }

  /** A part of a study, written by an agent of the Direction tab; the directeur told at the end. */
  async writeStudy(
    from: Orchestrator,
    agentId: string,
    id: string,
    part: unknown,
    text: unknown,
    advised?: unknown,
  ): Promise<WhiteboardIdea> {
    const agent = from.get(agentId);
    if (!agent || from !== this.directionOpened()?.orchestrator) {
      throw new HttpError(403, 'Seuls les agents de l’onglet Direction écrivent une étude');
    }
    const { teams: known } = await loadRoles(this.options.template);
    const teams = Array.isArray(advised)
      ? known.map((t) => t.id).filter((team) => advised.includes(team))
      : undefined;
    const idea = await this.ideas.writeStudy(id, part, { text, by: agent.name, teams });
    if (idea.status === 'etudiee') {
      await this.tellDirectorOf(
        `[Polyagent] Étude finie pour l'idée « ${idea.title} » (${idea.id}) : lis-la avec ` +
          `lire_idee et résume-la à la personne en cinq lignes (étapes et durée, coût, ` +
          `compétences, améliorations, critiques). Elle décide : plus tard, un POC, ou lancer.`,
      );
    }
    return idea;
  }

  /** An idea with its post-its, its study, and what tasks took before, for the agents. */
  async ideaSheet(id: string): Promise<{
    idea: WhiteboardIdea;
    notes: IdeaNote[];
    durations: { difficulty: Difficulty; ms: number; samples: number }[];
  }> {
    const board = await this.ideas.board();
    const idea = board.ideas.find((i) => i.id === id);
    if (!idea) throw new HttpError(404, 'Idée introuvable');
    const durations = ([1, 2, 3, 4] as Difficulty[]).flatMap((difficulty) => {
      const estimate = this.durations.estimate(undefined, difficulty);
      return estimate ? [{ difficulty, ms: estimate.ms, samples: estimate.samples }] : [];
    });
    return { idea, notes: board.notes.filter((n) => n.idea === id), durations };
  }

  /**
   * Asks the directeur to prepare a project (the button of the « Projet à préparer » banner):
   * created when the Direction tab has none, told at once or as soon as it is free.
   */
  async askSetup(of: Orchestrator): Promise<void> {
    const name = of.project.name;
    const id = [...this.opened.entries()].find(([, o]) => o.orchestrator === of)?.[0];
    if (!id) throw new HttpError(404, 'Projet introuvable');
    await this.directeur();
    await this.reports.push(
      `[Polyagent] La personne te demande de préparer le projet ${name} (projet ${id}) : ` +
        'ses équipes et le projet Jira qu’il suit. Regarde l’outil preparer_projet, puis ' +
        'pose-lui les questions une à une, chacune avec ta réponse proposée.',
    );
    await this.tellReports();
  }

  /**
   * A write of the directeur to Jira (ADR-0057): done at once when the person turned on
   * automatic writes for the Polyagent project concerned and it follows that Jira project (never
   * for a new Jira project), else kept for her « oui ».
   */
  async askJira(
    from: Orchestrator,
    agentId: string,
    raw: unknown,
    projet?: string,
  ): Promise<{ done: string } | { waiting: PendingJiraWrite }> {
    if (
      from.get(agentId)?.role?.leads !== 'direction' ||
      from !== this.directionOpened()?.orchestrator
    ) {
      throw new HttpError(403, 'Seul le directeur écrit dans Jira');
    }
    const target = projet ? this.opened.get(projet) : undefined;
    if (projet && !target) throw new HttpError(404, `Projet introuvable : ${projet}`);
    const link = target ? await target.orchestrator.jiraLink.state() : undefined;
    const key = String((raw as { project?: unknown; key?: unknown })?.project ?? '').toUpperCase();
    const auto = Boolean(link?.autoWrite && link.project && link.project === key);
    try {
      const result = await this.jiraWrites.ask(raw, {
        auto,
        ...(target ? { from: target.orchestrator.project.name } : {}),
      });
      if ('waiting' in result) {
        this.emit('announce', {
          text: `Le directeur veut écrire dans Jira : ${result.waiting.summary}. À valider.`,
          priority: 'normal',
        });
      } else if (target) {
        void target.orchestrator.jiraLink.sync().catch(() => undefined);
      }
      return result;
    } catch (err) {
      if (err instanceof JiraError)
        throw new HttpError(err.status === 502 ? 502 : 400, err.message);
      throw err;
    }
  }

  /** The person's answer to a write of the directeur: written or not, the directeur is told. */
  async answerJira(id: string, yes: boolean): Promise<string> {
    try {
      if (!yes) {
        const write = await this.jiraWrites.refuse(id);
        await this.tellDirectorOf(
          `[Polyagent] Jira : la personne a refusé « ${write.summary} ». Rien n’est écrit.`,
        );
        return 'Refusé : rien n’est écrit dans Jira.';
      }
      const { write, done } = await this.jiraWrites.confirm(id);
      await this.tellDirectorOf(
        `[Polyagent] Jira : la personne a dit oui. ${done} (« ${write.summary} »).`,
      );
      for (const opened of this.opened.values()) {
        void opened.orchestrator.jiraLink.sync().catch(() => undefined);
      }
      return done;
    } catch (err) {
      if (err instanceof JiraError) {
        throw new HttpError(err.status === 404 ? 404 : err.status === 502 ? 502 : 400, err.message);
      }
      throw err;
    }
  }

  /**
   * The directeur proposes a cutting of a project's ADRs into cards (ADR-0057, part 4): a draft
   * on that project's board, which the person keeps, changes or drops.
   */
  async proposeCutting(
    from: Orchestrator,
    agentId: string,
    projet: string,
    input: { cards?: unknown; sprint?: unknown },
  ): Promise<BoardDraft> {
    if (
      from.get(agentId)?.role?.leads !== 'direction' ||
      from !== this.directionOpened()?.orchestrator
    ) {
      throw new HttpError(403, 'Seul le directeur propose un découpage depuis la Direction');
    }
    const target = this.opened.get(projet);
    if (!target || target === this.directionOpened()) {
      throw new HttpError(404, `Projet introuvable : ${projet}`);
    }
    const draft = await target.orchestrator.proposeCutting(input, 'Directeur');
    this.emit('announce', {
      text: `Le directeur propose ${draft.cards.length} cartes pour ${target.orchestrator.project.name}, à voir dans le tableau.`,
      priority: 'normal',
    });
    return draft;
  }

  /** Whether today's weighted tokens reached the day's budget (ADR-0026); never without one. */
  async budgetSpent(now = new Date()): Promise<boolean> {
    const budget = await this.budget.get();
    if (!budget) return false;
    const costs = await this.costs(now);
    return costs.today.weighted / 1_000_000 >= budget;
  }

  /**
   * A costly model for an agent (ADR-0069): the person is told of a model stronger than the
   * grid by the directeur (else by an announce), and asked for a top model or one past the day's
   * budget; the agent works meanwhile with the grid's model.
   */
  async costlyModel(projectId: string, notice: CostlyModel): Promise<void> {
    const projectName = this.opened.get(projectId)?.orchestrator.project.name ?? projectId;
    const { agent, model, ask, reason, chef } = notice;
    const who = chef ? `${chef} a choisi` : 'L’escalade demande';
    if (!ask) {
      if (this.hasDirector()) {
        await this.tellDirectorOf(
          `[Polyagent · Modèles] ${who} ${model}, plus fort que la grille, pour ${agent.name} ` +
            `(${projectName}) : ${reason}. Dis-le à la personne.`,
        );
      } else {
        this.emit('announce', {
          text: `${chef ?? 'Un chef'} a pris ${model} pour ${agent.name} : ${reason}.`,
          priority: 'normal',
        });
      }
      return;
    }
    await this.modelPermissions.ask({
      project: projectId,
      projectName,
      agent: agent.id,
      agentName: agent.name,
      model,
      ...(agent.model ? { current: agent.model } : {}),
      ...(agent.difficulty ? { difficulty: agent.difficulty } : {}),
      why: ask,
      reason,
    });
    const why = MODEL_ASK_WHY[ask];
    this.emit('announce', {
      text: `Modèle à valider : ${model} pour ${agent.name} (${why}).`,
      priority: 'normal',
    });
    const meanwhile = agent.model ? ` En attendant, il travaille avec ${agent.model}.` : '';
    await this.tellDirectorOf(
      `[Polyagent · Modèles] ${who} ${model} pour ${agent.name} (${projectName}), ${why} : ` +
        `${reason}. Il faut le « oui » de la personne, dans « Modèles à valider ».${meanwhile} ` +
        'Explique-lui ce choix.',
    );
  }

  /** The costly models still asked for, of agents that still exist. */
  async pendingModels(): Promise<ModelPermission[]> {
    const all = await this.modelPermissions.list();
    return all.filter((p) => this.opened.get(p.project)?.orchestrator.get(p.agent));
  }

  /** The person's answer to a costly model: taken or not, the directeur is told. */
  async answerModel(id: string, yes: boolean): Promise<string> {
    const asked = await this.modelPermissions.take(id);
    if (!asked) throw new HttpError(404, 'Demande introuvable');
    const orchestrator = this.opened.get(asked.project)?.orchestrator;
    if (!orchestrator?.get(asked.agent)) {
      return `${asked.agentName} n’existe plus : rien à changer.`;
    }
    if (!yes) {
      await this.tellDirectorOf(
        `[Polyagent · Modèles] La personne a refusé ${asked.model} pour ${asked.agentName} ` +
          `(${asked.projectName}) : il garde ${asked.current ?? 'son modèle'}.`,
      );
      return `Refusé : ${asked.agentName} garde ${asked.current ?? 'son modèle'}.`;
    }
    const info = await orchestrator.approveModel(asked.agent, asked.model);
    await this.tellDirectorOf(
      `[Polyagent · Modèles] La personne a dit oui : ${asked.agentName} (${asked.projectName}) ` +
        `passe à ${info.model ?? asked.model}.`,
    );
    return `${asked.agentName} passe à ${info.model ?? asked.model}.`;
  }

  /**
   * What the person said aloud goes to the directeur (ADR-0071), with the project she is
   * looking at; false when there is no directeur, so that the fixed commands answer instead.
   */
  async voiceToDirector(from: Orchestrator, text: string): Promise<boolean> {
    if (!this.hasDirector()) return false;
    const said = String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!said) return false;
    const direction = this.directionOpened()?.orchestrator;
    const where =
      from === direction ? '' : ` (elle regarde le projet « ${from.project.name ?? '?'} »)`;
    this.spokeToDirectorAt = Date.now();
    await this.tellDirectorOf(
      `[Polyagent · Voix] La personne te dit à voix haute${where} : « ${said} ». ` +
        'Réponds-lui avec l’outil parler, en une ou deux phrases ' +
        '(attendre_reponse quand tu attends sa réponse) ; le détail reste à l’écrit.' +
        (this.settings.english ? ' Elle parle anglais : réponds en anglais.' : ''),
    );
    return true;
  }

  /** Whether the Direction tab has its directeur. */
  private hasDirector(): boolean {
    const direction = this.directionOpened()?.orchestrator;
    return Boolean(direction?.list().some((a) => a.role?.leads === 'direction'));
  }

  /** A line for the directeur, typed when it is free; none when there is no directeur. */
  async tellDirectorOf(line: string): Promise<void> {
    const direction = this.directionOpened()?.orchestrator;
    if (!direction?.list().some((a) => a.role?.leads === 'direction')) return;
    await this.reports.push(line);
    await this.tellReports();
  }

  /**
   * The directeur speaks to the person aloud, in its own words (its `parler` tool): the page
   * reads it when she turned the announcements on. With `reply`, the microphone opens for her
   * answer, which goes to the directeur's terminal.
   */
  speakAs(from: Orchestrator, agentId: string, text: string, reply: boolean): void {
    const agent = from.get(agentId);
    if (agent?.role?.leads !== 'direction') {
      throw new HttpError(403, 'Seul le directeur parle à voix haute');
    }
    const said = String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!said) throw new HttpError(400, 'Texte vide');
    if (said.length > SPOKEN_LIMIT) {
      throw new HttpError(400, `Trop long pour être dit (${SPOKEN_LIMIT} caractères au plus)`);
    }
    const project = [...this.opened.entries()].find(([, o]) => o.orchestrator === from)?.[0];
    this.emit('announce', {
      text: said,
      priority: reply ? 'high' : 'normal',
      ...(reply ? { agent: { id: agent.id, name: agent.name } } : {}),
      ...(project ? { project } : {}),
      ...(Date.now() - this.spokeToDirectorAt < CONVERSATION_MS ? { conversation: true } : {}),
    });
  }

  /** Types the reports kept for the directeur, while it is free. */
  private async tellReports(): Promise<void> {
    if (this.tellingReports) return;
    this.tellingReports = true;
    try {
      const direction = this.directionOpened()?.orchestrator;
      while (this.reports.length > 0 && direction?.directorReady()) {
        if (!(await direction.tellDirector(this.reports.first()!))) return;
        await this.reports.shift();
      }
    } finally {
      this.tellingReports = false;
    }
  }

  get workspace(): WorkspaceManager {
    if (!this.current) throw new HttpError(503, 'Aucun projet ouvert');
    return this.current.workspace;
  }

  get settings(): Settings {
    return this.options.settings;
  }

  /**
   * Opens the project given at start, otherwise the one chosen last in the settings (the demo
   * when it no longer exists).
   */
  async start(): Promise<void> {
    // Reports kept before the last stop are told again to the directeur, once it is ready.
    await this.reports.load();
    await this.removed.load();
    await this.durations.load();
    const given = this.options.start?.project;
    // The welcome screen chooses what opens, and which agents start again (ADR-0060).
    if (this.options.welcome && !given) return;
    let project = given ?? this.settings.project;
    if (!given && project && !(await checkRepository(project).then(Boolean, () => false))) {
      console.error(`[projet] ${project} n’est plus un dépôt git : ouverture du projet de démo`);
      project = undefined;
    }
    // A project given at start that cannot be opened shows its error in the IDE, where
    // another project can then be chosen.
    const tabs = this.settings.open;
    this.restoring = true;
    try {
      await this.open(project, { remember: false, check: !given });
      await this.restore(tabs);
    } finally {
      this.restoring = false;
    }
    await this.rememberOpen();
    void this.tellReports().catch((err: unknown) => console.error('[projet] relais :', err));
  }

  /**
   * Reopens, beside the active project, the tabs open when Polyagent stopped, the Direction tab
   * included (ADR-0027). Their agents come back on their last conversation; their previews
   * wait until their tab is chosen. A folder that is no longer a repository is left out.
   */
  private async restore(tabs: string[]): Promise<void> {
    for (const folder of tabs) {
      if ([...this.opened.values()].some((o) => samePath(o.path, folder))) continue;
      try {
        if (samePath(folder, this.directionPath)) await this.openDirection({ select: false });
        else await this.open(folder, { remember: false, select: false });
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        console.error(`[projet] ${folder} n’a pas été rouvert : ${reason}`);
      }
    }
  }

  /** What the welcome screen offers (ADR-0060). */
  accueil(): AccueilResponse {
    const tabs = this.settings.open;
    const last = this.settings.project;
    const session = [
      ...(last ? [last] : []),
      ...tabs.filter((t) => !samePath(t, this.directionPath) && !samePath(t, last)),
    ];
    return {
      ouvert: this.opened.size > 0,
      firstRun: this.settings.firstRun,
      session,
      direction: tabs.some((t) => samePath(t, this.directionPath)),
      recent: this.settings.recent,
    };
  }

  /**
   * Opens projects from the welcome screen (ADR-0060): the ones named, the first in front, else
   * the last session, the Direction tab included. `relance` says which agents start again.
   */
  async reprendre(request: ReprendreRequest): Promise<SettingsResponse> {
    const relance = request.relance;
    if (!RELANCES.includes(relance)) {
      throw new HttpError(400, `Relance inconnue : ${String(relance)} (tous, chefs ou aucun)`);
    }
    if (request.projets !== undefined && !Array.isArray(request.projets)) {
      throw new HttpError(400, 'projets : une liste de dossiers');
    }
    if (request.direction) {
      await this.openDirection({ select: true, relance });
      await this.rememberOpen();
      return this.info();
    }
    const last = this.accueil();
    const folders = request.projets ?? (last.session.length > 0 ? last.session : ['']);
    const [first, ...others] = folders.map((f) => String(f ?? '').trim());
    await this.open(first || undefined, { keep: true, relance });
    this.restoring = true;
    try {
      for (const folder of others) {
        await this.open(folder || undefined, { keep: true, select: false, relance }).catch(
          (err: unknown) => {
            const reason = err instanceof Error ? err.message : String(err);
            console.error(`[projet] ${folder} n’a pas été rouvert : ${reason}`);
          },
        );
      }
      if (request.projets === undefined && last.direction && !this.directionOpened()) {
        await this.openDirectionWith(relance);
      }
    } finally {
      this.restoring = false;
    }
    await this.rememberOpen();
    return this.info();
  }

  /** The Direction tab, opened in the background with the agents `relance` lets start again. */
  private async openDirectionWith(relance: Relance): Promise<void> {
    await this.openDirection({ select: false, relance }).catch((err: unknown) => {
      const reason = err instanceof Error ? err.message : String(err);
      console.error(`[projet] Direction n’a pas été rouverte : ${reason}`);
    });
  }

  /** Keeps the list of the open tabs in the settings, for the next start. */
  private async rememberOpen(): Promise<void> {
    if (this.restoring) return;
    const folders = [...this.opened.values()].flatMap((o) => (o.path ? [o.path] : []));
    await this.settings.setOpen(folders);
  }

  /**
   * Opens a repository of this machine, or the demo project without `project`, in place of
   * the active one. With `keep`, opens it beside the projects already open. A project already
   * open becomes the active one. Without `select`, a project opens beside the others, in the
   * background (`keep` then goes without saying).
   */
  async open(
    project?: string,
    {
      remember = true,
      check = true,
      keep = false,
      select = true,
      relance,
    }: {
      remember?: boolean;
      check?: boolean;
      keep?: boolean;
      select?: boolean;
      /** Which agents start again (ADR-0060); all of them by default. */
      relance?: Relance;
    } = {},
  ): Promise<SettingsResponse> {
    const given = project?.trim();
    const target = !given ? undefined : check ? await checkRepository(given) : path.resolve(given);
    const known = [...this.opened.values()].find((o) => samePath(target, o.path));
    if (known) {
      if (select && known !== this.current) await this.activate(known, remember);
      return this.info();
    }
    this.lock('Un autre projet est en cours d’ouverture');
    try {
      const previous = this.current;
      if (previous && !keep && select) await this.shut(previous);
      const opened = await this.prepare(target, relance);
      this.opened.set(opened.id, opened);
      const front = select || !previous;
      if (front) await this.activate(opened, remember);
      // In the background, no preview server starts before its tab is chosen.
      else void opened.live.sleep();
      const ready = opened.orchestrator.init();
      opened.ready = ready;
      if (front) this.ready = ready;
      void ready.finally(() => this.summarize());
    } finally {
      this.busy = undefined;
    }
    await this.rememberOpen();
    return this.info();
  }

  /** Opens a project beside the others and makes it the active one. */
  add(project?: string): Promise<SettingsResponse> {
    return this.open(project, { keep: true });
  }

  /** Makes an open project the active one (the tab chosen in the IDE). */
  async select(id: string): Promise<ProjectSummary[]> {
    const opened = this.opened.get(id);
    if (!opened) throw new HttpError(404, 'Projet introuvable ou déjà fermé');
    if (opened !== this.current) await this.activate(opened, true);
    return this.projects();
  }

  /** The id of an open project. */
  idOf(orchestrator: Orchestrator): string | undefined {
    for (const [id, opened] of this.opened) if (opened.orchestrator === orchestrator) return id;
    return undefined;
  }

  /** The terminals of the agents of every open project. */
  agentTerminals(): Set<string> {
    const ids = new Set<string>();
    for (const { orchestrator } of this.opened.values()) {
      for (const agent of orchestrator.list()) if (agent.terminalId) ids.add(agent.terminalId);
    }
    return ids;
  }

  /**
   * Closes an open project: its agents stop (their worktrees stay, they come back with it).
   * The last open project stays.
   */
  async closeProject(id: string): Promise<ProjectSummary[]> {
    const opened = this.opened.get(id);
    if (!opened) throw new HttpError(404, 'Projet introuvable ou déjà fermé');
    if (this.opened.size === 1) throw new HttpError(409, 'Gardez au moins un projet ouvert');
    await this.shut(opened);
    if (this.current === opened) {
      await this.activate([...this.opened.values()][0], true);
    }
    this.summarize();
    await this.rememberOpen();
    return this.projects();
  }

  /** Clones a repository into a folder of this machine, then opens it (beside, with `keep`). */
  async clone(request: CloneProjectRequest): Promise<SettingsResponse> {
    const url = String(request.url ?? '').trim();
    if (!REMOTE.test(url) && !path.isAbsolute(url)) {
      throw new HttpError(
        400,
        'Adresse de dépôt invalide (ex. https://github.com/moi/projet.git ou git@github.com:moi/projet.git)',
      );
    }
    if (/^https:\/\/[^/@]*@/i.test(url)) {
      throw new HttpError(
        400,
        'Ne mettez pas de jeton dans l’adresse : enregistrez-le dans la partie GitHub des réglages',
      );
    }
    const name = checkName(request.name?.trim() || repositoryName(url));
    const dest = await this.newFolder(request.folder, name);
    this.lock('Un autre clonage est en cours');
    try {
      await gitRemote(
        path.dirname(dest),
        [...gitAuth(url, this.tokenFor(url)), 'clone', '--', url, dest],
        600_000,
      );
    } catch (err) {
      const message = hideCredentials(err instanceof Error ? err.message : String(err));
      const hint = /could not read Username|Authentication failed|not found|403/i.test(message)
        ? ' Vérifiez l’adresse et, pour un dépôt privé, le jeton GitHub des réglages.'
        : '';
      throw new HttpError(502, `Le clonage a échoué : ${message}${hint}`);
    } finally {
      this.busy = undefined;
    }
    return this.open(dest, { keep: Boolean(request.keep) });
  }

  /**
   * Creates a new git repository (a web app to start from, or a README only), then opens it
   * (beside, with `keep`).
   */
  async create(
    request: NewProjectRequest,
    /** Files written before the first commit, by path (an idea and its study, ADR-0059). */
    files: Record<string, string> = {},
    /** The directeur's command, when it is created (tests). */
    command?: string,
    /** Put in front; an idea launched leaves the Direction tab in front (ADR-0065). */
    select = true,
  ): Promise<SettingsResponse> {
    const name = checkName(String(request.name ?? '').trim());
    if (request.template !== 'web' && request.template !== 'vide') {
      throw new HttpError(400, `Type de projet inconnu : ${String(request.template)}`);
    }
    const remote = request.remote?.trim();
    if (remote && !REMOTE.test(remote)) {
      throw new HttpError(
        400,
        'Adresse GitHub invalide (ex. https://github.com/moi/projet.git ou git@github.com:moi/projet.git)',
      );
    }
    const from = request.reglagesDe?.trim();
    if (from && !this.settings.recent.some((p) => samePath(p, from))) {
      throw new HttpError(400, `Projet inconnu pour reprendre ses réglages : ${from}`);
    }
    const dest = await this.newFolder(request.folder, name);
    const existed = await pathExists(dest);
    try {
      await fs.mkdir(dest, { recursive: true });
      if (request.template === 'web') {
        await fs.cp(this.options.template, dest, {
          recursive: true,
          filter: (src) => !/[\\/](node_modules|dist)([\\/]|$)/.test(src),
        });
        const pkgFile = path.join(dest, 'package.json');
        const pkg = JSON.parse(await fs.readFile(pkgFile, 'utf8')) as Record<string, unknown>;
        pkg.name = packageName(name);
        await fs.writeFile(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`);
      }
      await fs.writeFile(path.join(dest, 'README.md'), `# ${name}\n\n${DOCS_INDEX}`);
      for (const [file, content] of Object.entries({ ...startingDocs(name), ...files })) {
        await fs.mkdir(path.dirname(path.join(dest, file)), { recursive: true });
        await fs.writeFile(path.join(dest, file), content);
      }
      const git = simpleGit(dest);
      await git.init(['-b', 'main']);
      const email = await git.raw(['config', 'user.email']).catch(() => '');
      await git.add('.');
      await git.raw([...(email.trim() ? [] : GIT_IDENTITY), 'commit', '-m', 'Projet initial']);
      if (remote) await git.raw(['remote', 'add', 'origin', remote]);
    } catch (err) {
      if (!existed) await fs.rm(dest, { recursive: true, force: true });
      throw err;
    }
    if (from) await this.copySettings(from, dest);
    const settings = await this.open(dest, { keep: Boolean(request.keep), select });
    if (request.directeur) await this.welcomeProject(dest, name, command);
    return settings;
  }

  /** The person has already answered the preparation questions in the wizard (ADR-0074). */
  async guidedProject(input: GuidedProjectRequest): Promise<{ id: string; warning?: string }> {
    const description = String(input.description ?? '').trim();
    if ((!description && !input.ideaId) || description.length > 8000) {
      throw new HttpError(400, 'Décrivez votre idée en 8 000 caractères maximum.');
    }
    if (!TRACKING.includes(input.tracking))
      throw new HttpError(400, 'Choisissez un mode de suivi.');
    const jira =
      input.tracking === 'jira'
        ? String(input.jira ?? '')
            .trim()
            .toUpperCase()
        : '';
    if (
      input.tracking === 'jira' &&
      (!this.settings.jiraAccess || !/^[A-Z][A-Z0-9_]{0,49}$/.test(jira))
    ) {
      throw new HttpError(400, 'Connectez Jira et choisissez un projet Jira.');
    }
    const { teams } = await loadRoles(this.options.template);
    if (
      !Array.isArray(input.teams) ||
      !input.teams.length ||
      input.teams.some((id) => !teams.some((t) => t.id === id))
    ) {
      throw new HttpError(400, 'Choisissez au moins une équipe parmi celles proposées.');
    }
    if (input.ai || input.startChef === true) {
      const { ais } = await this.myAis();
      if (!ais.some((a) => (!input.ai || a.id === input.ai) && a.ready && !a.paused)) {
        throw new HttpError(
          400,
          'Choisissez une IA disponible ou créez le projet sans lancer le chef.',
        );
      }
    }
    const sheet = input.ideaId ? await this.ideaSheet(input.ideaId) : undefined;
    if (sheet?.idea.decision?.project) throw new HttpError(409, 'Cette idée a déjà un projet.');
    const name = checkName(String(input.name ?? '').trim());
    const content = sheet
      ? ideaMarkdown(sheet.idea, sheet.notes, false) +
        (description ? '\n## Précisions\n\n' + description + '\n' : '')
      : '# ' + name + '\n\n' + description + '\n';
    const folder = String(input.folder ?? '').trim() || this.settings.folder || this.options.folder;
    await this.create(
      { name, folder, template: input.template, keep: true },
      { 'docs/idee.md': content },
    );
    // Another tab can become active while the repository is being initialized.
    const dest = path.resolve(folder, name);
    const opened = [...this.opened.values()].find((o) => samePath(o.path, dest));
    if (!opened) throw new HttpError(409, 'Projet créé mais fermé pendant la préparation.');
    const { id } = opened;
    const of = opened.orchestrator;
    const tracking = jira
      ? 'Pilotage par le tableau : oui, Jira ' + jira + '.'
      : input.tracking === 'kanban'
        ? 'Pilotage par le tableau : oui, Kanban intégré, sans Jira.'
        : 'Pilotage par le tableau : non. Travailler par objectifs, sans Jira, cartes ni sprints.';
    // The repository exists from here on. Never invite the person to create it twice.
    try {
      await opened.ready;
      if (of.project.status === 'error') throw new Error(of.project.message);
      await of.prepareProject({ teams: input.teams, jira: jira || null, done: true });
      if (input.ai) await of.setAiRestriction({ projet: [input.ai], roles: {} });
      await of.memory.note({
        agent: 'polyagent',
        kind: 'projet',
        text: 'Objectif dans docs/idee.md. ' + tracking,
      });
      if (sheet) await this.ideas.decide(sheet.idea.id, 'lancee', { id, name, path: dest });
      await this.saveLaunch(dest, firstTask(input.tracking !== 'libre', tracking));
      if (input.startChef === true) return await this.startGuidedTeam(id);
      return { id };
    } catch (err) {
      return {
        id,
        warning:
          'Projet créé. Préparation incomplète. ' +
          (err instanceof Error ? err.message : String(err)),
      };
    }
  }

  /** The wizard has already prepared the project. Its director only needs a handover. */
  async startGuidedTeam(id: string): Promise<{ id: string; warning?: string }> {
    const chef = await this.startChef(id);
    try {
      await this.directeur();
      // Persist the handover before returning. Waking a sleeping AI can take minutes.
      await this.reports.push(
        `[Polyagent] Le projet ${id} est désormais ton projet de suivi. Vérifie-le avec projets. ` +
          `Ne poursuis pas les tâches d’un ancien projet. Le chef de projet a déjà reçu cette mission : « ${chef.task} ». ` +
          'Les équipes et le suivi sont déjà choisis. Confirme le projet à la personne puis attends ' +
          'les comptes rendus du chef, sans le relancer ni reposer les questions de préparation.',
      );
      void this.tellReports().catch((err: unknown) => console.error('[projet] relais :', err));
      return { id };
    } catch (err) {
      return {
        id,
        warning:
          'Le chef de projet est lancé, mais le directeur n’a pas pu être prévenu. ' +
          (err instanceof Error ? err.message : String(err)),
      };
    }
  }

  /**
   * A project made from the « Nouveau projet » form (ADR-0063): the directeur, created when
   * there is none, asks the person what it is about, and offers the Idées page first.
   */
  private async welcomeProject(dest: string, name: string, command?: string): Promise<void> {
    const opened = [...this.opened.values()].find((o) => o.path && samePath(o.path, dest));
    await this.directeur(command);
    await this.tellDirectorOf(
      `[Polyagent] La personne crée le projet ${name}${opened ? ` (projet ${opened.id})` : ''}. ` +
        `Demande-lui sur quoi on travaille. Propose-lui, si elle le veut, de poser d'abord ses ` +
        `idées sur la page Idées de l'onglet Direction ; sinon prépare le projet avec elle ` +
        `(preparer_projet : équipes, Jira). Ne réveille tes collègues que si tu as besoin d'eux.`,
    );
  }

  /**
   * The settings of a project given to a new one (ADR-0061): teams, Jira link, continuous
   * integration, copied into its state folder before it opens. The keys are already shared by
   * every project (`reglages.json` and the keychain).
   */
  private async copySettings(from: string, to: string): Promise<void> {
    const source = path.join(await this.rootFor(from), 'state');
    const target = path.join(await this.rootFor(to), 'state');
    await fs.mkdir(target, { recursive: true });
    for (const file of REGLAGES_REPRIS) {
      await fs.copyFile(path.join(source, file), path.join(target, file)).catch((err: unknown) => {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      });
    }
  }

  /** Sub-folders of a folder of this machine, to pick a project or where to put one. */
  async folders(dir?: string): Promise<FoldersResponse> {
    const given = dir?.trim();
    if (given && !path.isAbsolute(given)) {
      throw new HttpError(400, `Donnez le chemin complet du dossier (ex. C:/projets) : ${given}`);
    }
    const target = path.resolve(given || this.settings.folder || this.options.folder);
    const entries = await fs.readdir(target, { withFileTypes: true }).catch(() => {
      throw new HttpError(400, `Dossier introuvable : ${target}`);
    });
    const names = entries
      .filter((e) => e.isDirectory() && !/^[.$]/.test(e.name) && e.name !== 'node_modules')
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }))
      .slice(0, FOLDER_LIMIT);
    const folders = await Promise.all(
      names.map(async (name) => {
        const full = path.join(target, name);
        return { name, path: full, git: await pathExists(path.join(full, '.git')) };
      }),
    );
    const parent = path.dirname(target);
    return {
      path: target,
      git: await pathExists(path.join(target, '.git')),
      parent: parent === target ? undefined : parent,
      folders,
      roots: process.platform === 'win32' ? await drives() : undefined,
    };
  }

  /** Saves the terminal limit, all tabs together, and applies it at once. */
  async setQuotaPause(percent: unknown): Promise<SettingsResponse> {
    setQuotaThreshold(await this.settings.setQuotaPause(percent));
    return this.info();
  }

  async setMaxTerminals(max: unknown): Promise<SettingsResponse> {
    this.options.terminals.setMaxTerminals(await this.settings.setMaxTerminals(max));
    return this.info();
  }

  /** What tells whether an AI of « Mes IA » can serve: programs, logins. */
  private aiChecks() {
    return {
      hasProgram: (name: string) => findProgram(name),
      codexLogin: () => codexLogin(codexHome()),
      opencodeLogins: () => opencodeLogins(opencodeDataDir()),
    };
  }

  /**
   * « Mes IA » (ADR-0069), filled once from what existed before it: Claude Code installed,
   * Codex signed in, OpenCode installed, the providers given a key. Nothing to type again.
   */
  async myAis(): Promise<MyAisResponse> {
    if (!this.settings.aisSet) await this.settings.fillAis(await this.existingAis());
    const checks = this.aiChecks();
    await this.refreshGrid();
    return {
      ais: await Promise.all(this.settings.ais.map((ai) => describeAi(ai, checks))),
      kinds: [...MY_AI_KINDS],
    };
  }

  private async existingAis(): Promise<StoredAi[]> {
    const checks = this.aiChecks();
    const found: StoredAi[] = [];
    if (await checks.hasProgram('claude')) {
      found.push({ id: 'claude', kind: 'claude', name: 'Claude', access: 'abonnement' });
    }
    if ((await checks.hasProgram('codex')) && (await checks.codexLogin())) {
      found.push({ id: 'codex', kind: 'codex', name: 'Codex (OpenAI)', access: 'abonnement' });
    }
    if (await checks.hasProgram('opencode')) {
      found.push({ id: 'opencode', kind: 'opencode', name: 'OpenCode', access: 'abonnement' });
    }
    for (const p of this.settings.providers()) {
      if (!p.ready) continue;
      const stored = this.settings.providerStored(p.id);
      found.push({
        id: p.id,
        kind: p.id,
        name: p.name,
        access: p.id === 'ollama' ? 'local' : 'cle',
        key: p.id === 'ollama' ? undefined : stored?.key,
        url: p.id === 'ollama' && p.url !== 'http://localhost:11434' ? p.url : undefined,
        model: stored?.model,
      });
    }
    return found;
  }

  /** « Mes IA » as the agents choose among them: in order, ready or not. */
  /**
   * The grid of models by difficulty: the levels the person chose, over the default one drawn
   * from the main AI of « Mes IA » (its first ready one) and the prices (ADR-0069).
   */
  difficultyModels(): DifficultyModels {
    return this.settings.difficultyModelsOver(this.drawnGrid?.grid ?? DEFAULT_DIFFICULTY_MODELS);
  }

  /** Where the default grid comes from: the AI and its tool; Claude's names without one. */
  gridOrigin(): DifficultyGridOrigin {
    const chosen = this.settings.savedDifficultyLevels;
    return this.drawnGrid
      ? { from: this.drawnGrid.from, engine: this.drawnGrid.engine, chosen }
      : { engine: 'claude', chosen };
  }

  /** Draws the default grid again: « Mes IA », its order, the models read, the prices changed. */
  async refreshGrid(): Promise<void> {
    const mine = this.myAisInUse() ? await this.myAiChoices() : [];
    const main = mine.find((a) => a.ready) ?? mine[0];
    if (!main) {
      this.drawnGrid = undefined;
      return;
    }
    const grid = defaultGrid(
      main.engine,
      (await this.models.list()).models,
      this.settings.modelPrices,
    );
    this.drawnGrid = grid && { grid, engine: main.engine, from: main.name };
  }

  /** Asks every AI its models again, then draws the grid from them. */
  async refreshModels(): Promise<ModelCatalogResponse> {
    const read = await this.models.refresh();
    await this.refreshGrid();
    return read;
  }

  /** « Mes IA » holds at least one AI: the former settings by role no longer count. */
  private myAisInUse(): boolean {
    return this.settings.aisSet && this.settings.ais.length > 0;
  }

  private async myAiChoices(): Promise<MyAiChoice[]> {
    if (!this.settings.aisSet) return [];
    const checks = this.aiChecks();
    return Promise.all(
      this.settings.ais.map(async (ai) => {
        const shown = await describeAi(ai, checks);
        return {
          id: ai.id,
          name: ai.name,
          engine: shown.engine,
          ready: shown.ready,
          subscription: ai.access === 'abonnement',
          local: ai.access === 'local',
          key: usesKey(ai),
        };
      }),
    );
  }

  async addAi(request: MyAiRequest): Promise<MyAisResponse> {
    await this.myAis();
    await this.settings.addAi(request);
    return this.myAis();
  }

  async updateAi(id: string, request: MyAiRequest): Promise<MyAisResponse> {
    await this.settings.updateAi(id, request);
    return this.myAis();
  }

  async removeAi(id: string): Promise<MyAisResponse> {
    await this.settings.removeAi(id);
    return this.myAis();
  }

  async orderAis(ids: unknown): Promise<MyAisResponse> {
    await this.settings.orderAis(ids);
    return this.myAis();
  }

  /** Réglages > IA (ADR-0068): the engines found on this computer, and those of each role. */
  async engineSettings(): Promise<EngineSettings> {
    const states = await engineStates({ hasProgram: (name) => findProgram(name) });
    return engineSettings(states, this.settings.engines);
  }

  async setEngines(request: EngineRequest): Promise<EngineSettings> {
    await this.settings.setEngines(request);
    return this.engineSettings();
  }

  info(): SettingsResponse {
    const start = this.options.start?.project;
    return {
      github: this.settings.github(),
      openlegi: this.settings.openlegi(),
      jira: this.settings.jira(),
      voice: new Speech(this.settings, this.options.voix, this.options.ecoute).info(),
      providers: this.settings.providers(),
      project: {
        id: this.current?.id ?? '',
        path: this.current?.path,
        name: this.current?.orchestrator.project.name ?? '',
        demo: !this.current?.path,
        fromEnv: Boolean(start),
      },
      recent: this.settings.recent,
      folder: this.settings.folder || this.options.folder,
      tracking: this.settings.tracking,
      terminals: this.options.terminals.limit(),
      quotaPause: this.settings.quotaPause,
    };
  }

  async close(): Promise<void> {
    clearInterval(this.sleepTimer);
    await Promise.all([...this.opened.values()].map((o) => o.orchestrator.close()));
  }

  private async activate(opened: Opened, remember: boolean): Promise<void> {
    const previous = this.current;
    this.current = opened;
    if (opened.path && !samePath(opened.path, this.directionPath)) this.chosenProject = opened.path;
    // Only the tab in front runs its previews (ADR-0027); the others keep building.
    if (previous && previous !== opened && this.opened.get(previous.id) === previous) {
      void previous.live.sleep();
    }
    opened.live.wake();
    // The Direction tab is never the project that opens with the IDE.
    if (remember && opened !== this.directionOpened()) await this.settings.setProject(opened.path);
    this.emit('switched');
    this.summarize();
  }

  /** Stops a project's agents and forgets it. */
  private async shut(opened: Opened): Promise<void> {
    this.opened.delete(opened.id);
    opened.orchestrator.removeAllListeners();
    await opened.orchestrator.close({ terminals: true });
  }

  /** Called every minute: a report kept too long shows as late even if nothing else changed. */
  checkReports(): void {
    this.summarize();
  }

  /** Emits `projects` when what the list shows changed (an agent waiting, a new agent…). */
  private summarize(): void {
    const projects = this.projects();
    const text = JSON.stringify(projects);
    if (text === this.lastSummary) return;
    this.lastSummary = text;
    this.emit('projects', projects);
  }

  private get directionPath(): string {
    return path.join(this.options.dataDir, 'direction');
  }

  private directionOpened(): Opened | undefined {
    return [...this.opened.values()].find((o) => samePath(o.path, this.directionPath));
  }

  /** How a project's agents reach the directeur, when one is ready. */
  /**
   * A project standing still whose chef did not report (ADR-0030): told to the directeur, at
   * once or as soon as it is free. False without a directeur.
   */
  private stallReport(text: string): boolean {
    const direction = this.directionOpened()?.orchestrator;
    if (!direction?.list().some((a) => a.role?.leads === 'direction')) return false;
    void this.reports
      .push(text)
      .then(() => this.tellReports())
      .catch((err: unknown) => console.error('[projet] relais :', err));
    return true;
  }

  private upward(): ((text: string) => Promise<boolean>) | undefined {
    const direction = this.directionOpened()?.orchestrator;
    return direction?.directorReady() ? (text) => direction.tellDirector(text) : undefined;
  }

  /** Token for a remote: the GitHub one of the settings, else MULTI_IDE_GIT_TOKEN. */
  private tokenFor(url: string): string | undefined {
    return (isGitHubUrl(url) && this.settings.githubToken) || process.env.MULTI_IDE_GIT_TOKEN;
  }

  private lock(message: string): void {
    if (this.busy) throw new HttpError(409, this.busy);
    this.busy = message;
  }

  private async prepare(project: string | undefined, relance?: Relance): Promise<Opened> {
    const { start } = this.options;
    // MULTI_IDE_APP, MULTI_IDE_BRANCH… only apply to the project they were given with.
    const given = start && samePath(project, start.project) ? start : undefined;
    const root = given?.home ?? (await this.rootFor(project));
    const id = project ? projectId(root, project) : 'demo';
    const direction = samePath(project, this.directionPath);
    const workspace = new WorkspaceManager({
      root,
      template: this.options.template,
      project,
      app: given?.app,
      baseBranch: given?.baseBranch,
      install: this.options.install,
    });
    // Its own development server's port, free of Polyagent's and the other projects'.
    const port =
      project && !direction
        ? await this.ports
            .assign(project, await detectProjectPorts(project))
            .catch((err: unknown) => void console.error('[ports]', err))
        : undefined;
    const live = new LiveManager({
      root: path.join(workspace.statePath, 'live'),
      modules: () => path.join(workspace.appPath, 'node_modules'),
      firstPort: this.options.live?.firstPort,
      servers: this.options.live?.servers,
    });
    const orchestrator = new Orchestrator(workspace, this.options.terminals, {
      ...this.options.orchestrator,
      live,
      projectName: direction ? 'Direction' : project && path.basename(project),
      projectId: id,
      direction,
      // The Direction serves every project: its AIs resume their conversation on the one chosen
      // last, never one on another project.
      ...(direction
        ? {
            conversationProject: () => {
              const chosen = this.chosenProject ?? this.settings.project;
              return chosen ? path.resolve(chosen) : undefined;
            },
          }
        : {}),
      preparable: Boolean(project) && !direction,
      ...(relance ? { relance } : {}),
      ...(port ? { projectPort: port } : {}),
      adoptedRoles: this.competences.activeDir,
      // The requests of the directeur's colleagues of the Direction tab go up to it as well.
      upward: () => this.upward(),
      directorStatus: () => this.directionOpened()?.orchestrator.directorStatus() ?? 'none',
      onStall: (text) => this.stallReport(text),
      stallLog: path.join(this.options.dataDir, 'arrets.log'),
      durations: this.durations,
      onRemove: (info) =>
        this.removed.add({
          path: info.worktreePath,
          name: info.name,
          project: direction
            ? 'Direction'
            : (project && path.basename(project)) || 'Projet de démo',
          role: info.role?.name,
          model: info.model,
          difficulty: info.difficulty,
          provider: Boolean(info.provider),
          removedAt: Date.now(),
        }),
      freeTerminal: () => this.freeTerminal(),
      remoteUrl: given?.remoteUrl,
      gitToken: (url) => this.tokenFor(url),
      jira: () => this.settings.jiraAccess,
      openlegi: () => {
        const token = this.settings.openlegiToken;
        return token ? { token, url: this.settings.openlegiUrl } : undefined;
      },
      difficultyModels: () => this.difficultyModels(),
      gridEngine: () => this.drawnGrid?.engine ?? 'claude',
      modelPrices: () => this.settings.modelPrices,
      budgetSpent: () => this.budgetSpent(),
      tokensOf: async (worktree) => (await this.meter.usage(worktree)).total.weighted,
      english: () => this.settings.english,
      costlyModel: (notice) => this.costlyModel(id, notice),
      providers: {
        // The former settings by role, without a screen since ADR-0069 (step 4): only while
        // « Mes IA » is empty.
        forRole: (role) => {
          if (this.myAisInUse()) return undefined;
          const entry = this.settings.providerForRole(role);
          return entry && { id: entry.id, name: entry.name };
        },
        ready: (id) => (this.settings.providerReady(id) ? findProvider(id)?.name : undefined),
        // An AI of « Mes IA » first (ADR-0069), else a provider of Claude Code (ADR-0036).
        env: (id) => {
          const mine = this.settings.ai(id);
          return mine ? aiEnv(mine) : this.settings.providerEnv(id);
        },
      },
      engines: (role) => (this.myAisInUse() ? [] : this.settings.enginesForRole(role)),
      myAis: () => this.myAiChoices(),
    });
    orchestrator.on('announce', (announce: object) => {
      // With its project: the answer to a question goes back to that project's agent.
      if (this.opened.get(id)?.orchestrator === orchestrator) {
        this.emit('announce', { ...announce, project: id });
      }
    });
    for (const event of ['project', 'agent', 'agent-removed', 'board'] as const) {
      orchestrator.on(event, (arg: unknown) => {
        if (this.opened.get(id)?.orchestrator !== orchestrator) return;
        this.emit(event, arg, id);
        this.summarize();
        // The directeur is free again: the requests kept by the projects can go up.
        if (direction && event === 'agent') {
          void this.tellReports().catch((err: unknown) => console.error('[projet] relais :', err));
          for (const other of this.opened.values()) {
            if (other.orchestrator === orchestrator) continue;
            void other.orchestrator
              .relayRequests()
              .catch((err: unknown) => console.error('[projet] relais :', err));
          }
        }
      });
    }
    return { id, path: project, workspace, orchestrator, live, ...(port ? { port } : {}) };
  }

  /**
   * Where a project keeps its worktrees and state: the data folder for the demo, otherwise
   * `depots/<name>`, or `depots/<name>-<hash>` when another repository of the same name
   * already uses it.
   */
  private async rootFor(project: string | undefined): Promise<string> {
    if (!project) return this.options.dataDir;
    const depots = path.join(this.options.dataDir, 'depots');
    const name = path.basename(project);
    for (const folder of [name, `${name}-${hashOf(project)}`]) {
      const root = path.join(depots, folder);
      const marker = path.join(root, 'project-path.txt');
      const owner = await fs.readFile(marker, 'utf8').catch(() => undefined);
      if (owner === undefined || samePath(owner.trim(), project)) {
        await fs.mkdir(root, { recursive: true });
        if (owner === undefined) await fs.writeFile(marker, `${project}\n`);
        return root;
      }
    }
    throw new HttpError(409, `Dossier d’état introuvable pour ${project}`);
  }

  /** `<folder>/<name>`, which must not exist yet (or be empty). */
  private async newFolder(folder: string | undefined, name: string): Promise<string> {
    const parent = folder?.trim() || this.settings.folder || this.options.folder;
    if (!path.isAbsolute(parent)) {
      throw new HttpError(400, `Donnez le chemin complet du dossier (ex. C:/projets) : ${parent}`);
    }
    await fs.mkdir(parent, { recursive: true }).catch(() => {
      throw new HttpError(400, `Impossible de créer le dossier ${parent}`);
    });
    const dest = path.join(path.resolve(parent), name);
    const entries = await fs.readdir(dest).catch(() => undefined);
    if (entries && entries.length > 0) {
      throw new HttpError(
        409,
        `Le dossier ${dest} existe déjà : choisissez un autre nom, ou ouvrez-le comme projet`,
      );
    }
    return dest;
  }
}

/** Checks that a folder is a git repository on a branch; returns its absolute path. */
export async function checkRepository(project: string): Promise<string> {
  if (!path.isAbsolute(project)) {
    throw new HttpError(
      400,
      `Donnez le chemin complet du dossier (ex. C:/projets/mon-projet) : ${project}`,
    );
  }
  const full = path.resolve(project);
  const stat = await fs.stat(full).catch(() => undefined);
  if (!stat?.isDirectory()) throw new HttpError(400, `Dossier introuvable : ${full}`);
  if (!(await pathExists(path.join(full, '.git')))) {
    throw new HttpError(
      400,
      `${full} n’est pas un dépôt git : clonez-le ou créez un nouveau projet depuis les réglages`,
    );
  }
  const branch = await simpleGit(full)
    .raw(['symbolic-ref', '-q', '--short', 'HEAD'])
    .catch(() => '');
  if (!branch.trim()) {
    throw new HttpError(400, `${full} n’est sur aucune branche : faites d’abord git checkout main`);
  }
  return full;
}

function samePath(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return !a && !b;
  const norm = (p: string) => {
    const full = path.resolve(p);
    return process.platform === 'win32' ? full.toLowerCase() : full;
  };
  return norm(a) === norm(b);
}

/**
 * A repository's id: the name of its state folder (`depots/<name>`, or `<name>-<hash>` beside
 * another repository of the same name), never `demo`, which names the demo project.
 */
function projectId(root: string, project: string): string {
  const name = path.basename(root).replace(/[^\w.-]+/g, '-') || 'projet';
  return name === 'demo' ? `demo-${hashOf(project)}` : name;
}

function hashOf(text: string): string {
  return createHash('sha256').update(path.resolve(text)).digest('hex').slice(0, 8);
}

function checkName(name: string): string {
  if (!FOLDER_NAME.test(name) || name === '.' || name === '..') {
    throw new HttpError(
      400,
      `Nom de dossier invalide : « ${name} » (lettres, chiffres, tirets, points ou soulignés)`,
    );
  }
  return name;
}

/** `projet` for https://github.com/moi/projet.git, git@github.com:moi/projet.git or a path. */
function repositoryName(url: string): string {
  const last =
    url
      .replace(/[\\/]+$/, '')
      .split(/[\\/:]/)
      .pop() ?? '';
  return last.replace(/\.git$/i, '');
}

/** A valid npm package name from a folder name. */
function packageName(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^[._-]+/, '') || 'projet'
  );
}

/** Drives of a Windows machine (C:\, D:\…). */
async function drives(): Promise<string[]> {
  const letters = 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const found = await Promise.all(
    letters.map(async (l) => ((await pathExists(`${l}:\\`)) ? `${l}:\\` : undefined)),
  );
  return found.filter((d): d is string => Boolean(d));
}

/** What a chef de projet (or the directeur) is doing, for its tab. */
function chefStatus(agent: AgentInfo): ChefStatus {
  const { id, name, activity, starting, startError } = agent;
  const base = { id, name, since: activity.since };
  if (agent.sleep === 'attente')
    return { ...base, state: 'starting', text: 'attend un terminal libre' };
  if (startError) return { ...base, state: 'error', text: startError };
  // A question asked while starting (« trust this folder? ») is what matters.
  if (starting && activity.state !== 'waiting') return { ...base, state: 'starting' };
  const text =
    activity.state === 'waiting'
      ? activity.question
      : activity.state === 'idle'
        ? activity.last
        : undefined;
  return { ...base, state: activity.state, ...(text ? { text } : {}) };
}

/** A folder name from an idea's title: « Club de lecture ! » → `club-de-lecture`. */
export function folderName(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

const STUDY_TITLES: Record<StudyPart, string> = {
  chef: 'Étapes, équipes, durée',
  finances: 'Coût',
  competences: 'Compétences',
  innovation: 'Améliorations',
  critique: 'Critique',
};

/** The idea and its study, as the new project keeps them (`docs/idee.md`). */
export function ideaMarkdown(idea: WhiteboardIdea, notes: IdeaNote[], poc: boolean): string {
  const lines = [
    `# ${idea.title}`,
    '',
    poc
      ? "POC né du tableau blanc des idées de Polyagent (ADR-0059) : prouver l'essentiel, vite."
      : 'Projet né du tableau blanc des idées de Polyagent (ADR-0059).',
    '',
    "## L'idée",
    '',
    ...(notes.length
      ? notes.map((n) => `- ${n.text.replace(/\s+/g, ' ')}`)
      : ['- (aucun post-it)']),
  ];
  for (const part of idea.study?.parts ?? []) {
    const written = idea.study?.written[part];
    if (!written) continue;
    lines.push('', `## ${STUDY_TITLES[part]}`, '', `_Par ${written.by}._`, '', written.text.trim());
  }
  return `${lines.join('\n')}\n`;
}
