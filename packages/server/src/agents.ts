import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  Relance,
  EngineId,
  TimeReport,
  TimeState,
  CiSettings,
  CiState,
  ActivityState,
  AgentAttention,
  AgentInfo,
  AgentRole,
  AnnouncePriority,
  BuildState,
  CreateAgentRequest,
  Difficulty,
  DifficultyModels,
  ModelPrices,
  AiRestrictionResponse,
  AutonomyGoal,
  AutonomyLimit,
  BoardCard,
  DiffResponse,
  DraftCard,
  FakeScenario,
  ExplorerFile,
  ExplorerSearch,
  ExplorerTree,
  FileResponse,
  GraphResponse,
  MetierDecision,
  MetierState,
  HistoryResponse,
  MergeResponse,
  PendingAgent,
  PlanRequest,
  PlanStep,
  ProviderId,
  ProjectPlan,
  ProjectAdr,
  ProjectScore,
  ProjectSetup,
  ProjectSetupRequest,
  ProjectState,
  ResetRequest,
  RoleInfo,
  RolesResponse,
  TeamInfo,
  ToolsResponse,
  Verification,
  VerificationsResponse,
} from '@multi-ide/shared';
import {
  BOARD_COLUMNS,
  PREVIEW_PREFIX,
  chefFirst,
  finishedAgents,
  inProject,
} from '@multi-ide/shared';
import {
  ActivityWatcher,
  echoesTyped,
  HOOK_EVENTS,
  type HookInput,
  plainText,
  QUESTION_LIMIT,
  questionKey,
} from './activity.js';
import { doingOf } from './doing.js';
import { shownPermissionMode, withPermissionMode } from './permission-mode.js';
import { type Question, QuestionStore } from './questions.js';
import { BuildRunner, stripAnsi, type BuildCommand } from './build.js';
import { buildGraph, buildProjectGraph } from './graph.js';
import { safeCommandOf } from './auto-validation.js';
import {
  AutonomyJournal,
  cardsAdvanced,
  nextWave,
  OPEN_CARDS_LIMIT,
  reservedRequest,
  reservedSubject,
  SAME_QUESTION_LIMIT,
} from './autonomy.js';
import type { DurationLog } from './durations.js';
import { History, type RecordInput } from './history.js';
import { agentVoice, keepVoice, projectScore } from './partition.js';
import type { LiveManager } from './live.js';
import {
  describeTools,
  findProgram,
  PLUGINS,
  skillDir,
  toolConfigs,
  type ToolConfigs,
} from './outils.js';
import {
  ENGINES,
  ENGINE_IDS,
  codexHome,
  codexLogin,
  codexProfile,
  codexProfileName,
  codexProfilePath,
  coolEngine,
  nearLimit,
  nearLimitUntil,
  quotaThresholdPercent,
  noteUsage,
  engineCooledUntil,
  warmEngine,
  engineOfCommand,
  limitReached,
  opencodeConfig,
  typedLine,
  type LimitReached,
} from './moteurs.js';
import { refreshCodexUsage } from './quota-codex.js';
import { CLAUDE_KEY_VARIABLE, CODEX_KEY_VARIABLE } from './mes-ia.js';
import { aiProgram, clearCommand, withModel } from './couts.js';
import { atTopLevel, costTier, topModel } from './modeles-couteux.js';
import { AiRestrictions, cleanRestriction, permittedAis } from './ia-permises.js';
import { MemoryError, NOTE_LIMIT, ProjectMemory, type MemoryKind } from './memoire.js';
import {
  canResumeDirectionCodex,
  claudeHome,
  hasClaudeConversation,
  hasCodexSession,
  resumeCommand,
  switchConversations,
} from './resume.js';
import { lastExchanges } from './exchanges.js';
import { agentRole, copyRoleFiles, loadRoles, PROJECT_DIR, type Catalog } from './roles.js';
import { errorFiles, noneChanged, sameFile } from './scope.js';
import { Board } from './board.js';
import {
  appendDecision,
  DECISIONS_FILE,
  ofTeam,
  projectDecisions,
  readDecisions,
  setDecisionStatus,
  toDecide,
} from './metier.js';
import { JiraLink } from './jira-link.js';
import { JiraError, type JiraAccess } from './jira.js';
import {
  proposeSetup,
  readPreparation,
  runScript,
  savePreparation,
  type Preparation,
} from './preparation.js';
import { TerminalLimitError, type TerminalManager } from './terminals.js';
import { removeDir, type WorkspaceManager, type Worktree } from './workspace.js';
import { proposeVerifications, readVerifications, saveVerifications } from './verifications.js';
import { GIT_NO_PROMPT, guardSettings, withoutSecrets } from './guards.js';
import { TimeLog } from './temps.js';
import {
  readExplorerFile,
  searchContent,
  searchNames,
  tree,
  writeExplorerFile,
  type ExplorerSource,
} from './fichiers.js';
import { gitHubReader, gitHubRepo, readCiEnabled, saveCiEnabled, type CiReader } from './ci.js';
import { portText, type ProjectPort } from './ports.js';

/** Readings of a pushed commit without any check before it counts as having none (ADR-0044). */
const CI_EMPTY_READS = 5;

/** The role that improves the teams' sheets from the person's refusals (ADR-0052). */
const COACH_ROLE = 'coach-competences';
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const FAKE_AGENT_SCRIPT = fileURLToPath(new URL('../fake-agents/fake-agent.mjs', import.meta.url));
const MCP_SCRIPT = fileURLToPath(new URL('../mcp/polyagent-mcp.mjs', import.meta.url));
const CLAUDE_START_SCRIPT = fileURLToPath(new URL('../mcp/claude-start.mjs', import.meta.url));
const CLAUDE_USAGE_SCRIPT = fileURLToPath(new URL('../mcp/claude-usage.mjs', import.meta.url));
/** Run by Codex at the end of each turn (`notify`): tells the IDE the agent stopped. */
const CODEX_NOTIFY_SCRIPT = fileURLToPath(new URL('../mcp/codex-notify.mjs', import.meta.url));
/** Instructions of an agent's role, written in its worktree and kept out of git. */
const AGENT_FILE = `${PROJECT_DIR}/agent.md`;
/** The roles and teams in use, copied for the coach de compétences (never committed). */
const CURRENT_ROLES = `${PROJECT_DIR}/roles-actuels/`;
/** The handoff an agent writes before its context is emptied, read again after. */
const HANDOFF_FILE = `${PROJECT_DIR}/passation.md`;
const HANDOFF_LIMIT = 8000;
/** Longest line typed into an agent's terminal. */
/** What the agents need of Réglages > Fournisseurs (ADR-0036). */
export interface ProviderAccess {
  /** The ready provider given this role, if any. */
  forRole(role: string | undefined): { id: ProviderId; name: string } | undefined;
  /** Name of the provider when it can serve agents now. */
  ready(id: string): string | undefined;
  /** Variables of the terminal of an agent it serves (`null` removes one). */
  env(id: string): Record<string, string | null> | undefined;
}

const FEEDBACK_LIMIT = 1500;
/** Most messages kept for one agent that cannot take them yet. */
const HELD_LIMIT = 10;

/** Told to an agent paused before its quota runs out (ADR-0073). */
export function quotaPauseLine(engine: string, percent: number, back: string): string {
  return (
    `[Polyagent] Le quota de ${engine} a dépassé ${percent} % et aucune autre IA n'est disponible : ` +
    `termine seulement ce que tu fais en ce moment (pas de nouvelle étape), écris ta passation avec ` +
    `l'outil noter (type agent : fait, en cours, reste, et la commande à relancer), puis arrête-toi. ` +
    `Polyagent te met en veille et te réveille ${back}, au retour du quota.`
  );
}

/** Told to an agent woken at the end of its quota pause. */
export const QUOTA_BACK_LINE =
  "[Polyagent] Le quota est revenu : reprends ta tâche là où tu t'es arrêté, à partir de ta passation (outil memoire, ton carnet).";

/** When a quota comes back, said to people: « lun. 15:00 ». */
function pauseBack(until: number): string {
  return new Date(until).toLocaleString('fr-FR', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Told to an agent resuming its conversation when its role's sheet changed since. */
export const NEW_SHEET_LINE =
  '[Polyagent] Tes consignes ont changé (ton rôle ou la façon de travailler avec Polyagent) : relis .polyagent/agent.md en entier et applique-le dès maintenant, ta tâche reste la même.';

/**
 * The sections Polyagent writes after the task. A handoff has headings of its own: the task ends
 * at one of these only, and a heading Polyagent no longer writes stays in the task, never lost.
 */
const AFTER_TASK =
  /\n(?:Étape du plan : |## (?:Qui te dirige|Bien faire ton travail|Bien mener ton équipe|Le référentiel métier du projet|Tes outils|Port du projet|Comment Polyagent travaille)\n)/;

/** The text of the « Ta tâche » section of an agent file (its task and handoff), if it has one. */
export function taskOfAgentFile(file: string): string | undefined {
  const start = /\n## Ta tâche\n\n/.exec(file);
  if (!start) return undefined;
  const rest = file.slice(start.index + start[0].length);
  const end = AFTER_TASK.exec(rest);
  return (end ? rest.slice(0, end.index) : rest).replace(/\n+$/, '');
}

/** The « Tes outils » section of an agent file, with the blank line before it, or ''. */
export function toolsSectionOf(file: string): string {
  return /\n## Tes outils\n[\s\S]*?(?=\n## |$)/.exec(file)?.[0] ?? '';
}

/** The agent file with `tools` in place of its « Tes outils » section, before the sections after. */
export function withToolsSection(file: string, tools: string): string {
  const without = file.replace(/\n## Tes outils\n[\s\S]*?(?=\n## |$)/, '');
  if (!tools) return without;
  const at = /\n## (?:Port du projet|Comment Polyagent travaille)\n/.exec(without);
  if (!at) return `${without}${tools}`;
  return `${without.slice(0, at.index)}${tools}${without.slice(at.index)}`;
}

/** Told to an agent whose turn a restart of Polyagent cut off (see noteForRestart). */
export const INTERRUPTED_LINE =
  '[Polyagent] Polyagent a redémarré pendant ton tour, qui a été interrompu. Reprends là où tu en étais : vérifie où en est ton travail, relance la dernière commande si besoin, et traite les messages restés sans réponse.';

/** What a restart would lose, written in the project's state folder (`reprise.json`). */
interface RestartNote {
  interrupted: string[];
  held: Record<string, string[]>;
}
/** A report sent again within this delay counts as a repeat of the previous one. */
const REPEAT_REPORT_MS = 30 * 60_000;
/** A delivered question still open after this is typed again to the one who answers. */
export const QUESTION_REMINDER_MS = 10 * 60_000;
/** An agent idle this long goes to sleep (ADR-0031), unless `SLEEP_MS` says otherwise. */
export const DEFAULT_SLEEP_MS = 120_000;
/** A command running this long in the terminal of an agent at rest is told to its chef (ADR-0041). */
export const DEFAULT_COMMAND_NOTICE_MS = 30 * 60_000;
/**
 * A member idle this long after working, without a report to its chef, is reminded once.
 * It must stay under DEFAULT_SLEEP_MS by more than the minute between two checks: a sleeping
 * member is skipped, so a longer delay would never remind anyone.
 */
export const SILENT_MEMBER_MS = 45_000;
/** How a member works well, whatever its role: read first, check, report. */
/**
 * For the business teams (ADR-0052): every decision has a source and goes to the project's
 * business reference, where the developers read it.
 */
const METIER_WRITES = `## Le référentiel métier du projet

Le développeur ne connaît pas forcément le métier : tes décisions le guident. Elles vont dans
\`docs/metier/\` du dépôt : \`glossaire.md\` (les mots du métier), \`regles.md\` (les règles
et leurs exceptions) et \`decisions.md\`, une décision par titre, toujours de cette forme :

\`\`\`markdown
## D-012 Les factures sont numérotées sans trou

- Équipe : juridique
- Source : CGI, annexe II, art. 242 nonies A (Légifrance)
- Statut : à valider
\`\`\`

- Enregistre chaque décision avec l'outil \`enregistrer_decision\` : il prend le numéro et écrit
  cette forme pour toi. Le directeur la présente à la personne. Un avis écrit ailleurs ne lui est pas présenté.
- Chaque décision cite sa source : un texte trouvé avec tes outils, un document du client, ou
  « décision de la personne ». Sans source, écris « Source : aucune » : le statut reste
  « à valider ».
- Tu ne mets jamais toi-même « Statut : validée » : c'est la personne qui valide.
- Ne réécris pas une décision des autres, ajoute-en une qui la remplace.
- Les critères d'acceptation que tu proposes viennent des décisions validées.

`;

/** For the teams that code (ADR-0052): they code against the business reference. */
const METIER_READS = `## Le référentiel métier du projet

Avant de coder, lis \`docs/metier/\` s'il existe : glossaire, règles et décisions des équipes
métier. Une décision « validée » s'applique. Si ce qu'on te demande contredit une règle ou une
décision, ne tranche pas seul : pose la question à ton chef (\`poser_question\`) en commençant
par « Désaccord : », avec la décision en cause (D-…).

`;

const MEMBER_PRACTICE = `## Bien faire ton travail

- Avant de commencer : lis CLAUDE.md ou AGENTS.md, le README et la documentation liée à ta
  tâche (\`docs/\` ou \`doc/\`, décisions d'architecture). Les règles « à ne jamais enfreindre »
  passent avant ta tâche.
- Si ta tâche est floue, contredit une règle du projet ou demande plus que ton rôle, pose la
  question avant d'agir, en terminant par « (o/n) » quand c'est un oui ou un non.
- Travaille seulement dans ton dossier : jamais de \`git push\` ni de \`gh\`, pas de lecture des
  fichiers de secrets (\`.env\`, clés), rien hors de ce dossier. Polyagent pousse et fusionne pour
  toi ; un refus de permission sur ces points est voulu.
- Reste dans ton rôle et dans ta tâche : ce que tu remarques ailleurs, signale-le dans ton
  compte rendu au lieu de le faire.
- Des commits petits, un sujet chacun, avec un message clair dans la langue du projet.
- Avant de dire « Terminé : », vérifie : build vert, tests et lint qui te concernent, et relis
  ton propre diff (\`git diff\` depuis la branche principale) comme le ferait un relecteur.
- Ton compte rendu final : ce que tu as fait, comment tu l'as vérifié, ce qui reste ou bloque.
`;

/** How a chef leads well: plan, unblock, report, without doing the work itself. */
const LEAD_PRACTICE = `## Bien mener ton équipe

- Une tâche par agent, précise et vérifiable : fichiers ou sujet, livrable, critère de fin, et
  la branche dont il part.
- Lance en même temps ce qui ne dépend de rien, dans l'ordre ce qui dépend d'un autre, et
  garde peu d'agents à la fois : chacun prend un terminal.
- Regarde \`agents\` régulièrement : un agent qui attend une réponse ou tourne en rond se
  débloque tout de suite (réponse, tâche reformulée, ou question remontée).
- Ne déclare une branche prête qu'après avoir lu le compte rendu de l'agent et vu son build
  vert.
- Tes comptes rendus sont courts : ce qui est fait, ce qui reste, ce qu'on attend de qui.
- Chef de projet : toute question à la personne (adresse, choix, validation) passe par
  \`poser_question\` (une phrase, ${FEEDBACK_LIMIT} caractères au plus). Polyagent la garde, la remet
  au directeur et la relance si personne ne répond ; la réponse arrive dans ton terminal.
  Termine alors ton tour et attends : ne l'écris pas seulement dans ton terminal.
- Chaque \`message_agent\` tient en ${FEEDBACK_LIMIT} caractères au plus : le reste serait
  coupé. Une consigne plus longue va dans un fichier du dépôt dont tu donnes le chemin.
- Un agent qui a fini et dont le rôle convient pour la suite : donne-lui la tâche suivante avec
  \`nouvelle_tache\`, qui repart d'un contexte propre, plutôt qu'un message ou un nouvel agent.
  Avant cela, vérifie que son rôle et son équipe correspondent à la tâche et à l'étape du plan
  (paramètre \`etape\` pour changer d'étape) : Polyagent refuse une étape d'une autre équipe.
- Après chaque étape du plan finie, vide ta propre session : écris ta passation dans
  \`.polyagent/passation.md\` (plan, étape, agents et branches, décisions, ce qui reste), appelle
  \`vider_mon_contexte\`, puis termine ton tour.
`;

/** Task of a chef de projet created without an objective. */
const NEXT_STEP_TASK =
  'Aucun objectif donné : lis la documentation du projet, dis où il en est et propose la ' +
  'prochaine étape avec son plan.';
/** Task of a directeur created without one. */
const DIRECTION_TASK =
  'Fais le point sur les projets ouverts avec `projets`, en une ligne par projet, puis attends.';
/** Task of a directeur financier created without one. */
const COSTS_TASK =
  'Fais le point avec `consommation` : les agents qui dépensent le plus aujourd’hui et ceux ' +
  'dont le contexte est le plus long, en quelques lignes, puis attends.';
/** The guide of the Aide page (ADR-0028), an agent of the Direction tab. */
export const GUIDE_ROLE = 'guide-polyagent';
/** The directeur, above the chefs de projet (ADR-0024). */
export const DIRECTEUR_ROLE = 'directeur';
/** Task of the guide of the Aide page, created without one. */
const GUIDE_TASK =
  'Présente-toi en deux phrases (ce que tu peux expliquer, que tu ne modifies rien), puis ' +
  'attends la question de la personne.';
/** Task of a responsable des compétences created without one. */
const COMPETENCES_TASK =
  'Fais le point avec `fiches` et `travail_coachs` : ce que les coachs de compétences ont ' +
  'trouvé dans chaque projet et les versions qui attendent la personne, puis attends.';
const FAKE_SCENARIOS: FakeScenario[] = ['composant', 'erreur', 'question'];
const STEP_ID = /^[\p{L}\p{N}_-]{1,40}$/u;
const MAX_STEPS = 30;

/** An AI of « Mes IA » as the agents choose it (ADR-0069). */
export interface MyAiChoice {
  id: string;
  name: string;
  engine: EngineId;
  ready: boolean;
  /** Paid by the subscription signed in on this PC: its limit is the engine's. */
  subscription: boolean;
  local?: boolean;
  /** The tool needs the key wired in (Claude Code's helper, Codex's provider). */
  key?: 'claude' | 'codex';
}

/** Subscriptions share a login by engine. Keys and local endpoints belong to one entry. */
function quotaKey(ai: MyAiChoice): string {
  return ai.subscription ? ai.engine : 'ai:' + ai.id;
}

/** The AI chosen for an agent: an engine, and the AI of « Mes IA » behind it if any. */
interface AiTarget {
  engine: EngineId;
  ai?: MyAiChoice;
}

/** A costly model asked for an agent (ADR-0069), for the person to be told or asked. */
export interface CostlyModel {
  agent: AgentInfo;
  /** The model asked for; the agent's own model is the one it works with meanwhile. */
  model: string;
  /** Her « oui » is needed: a top model, past the day's budget, or an escalation past the grid. */
  ask?: 'pointe' | 'budget' | 'escalade';
  /** What the chef wrote, or what the escalation saw. */
  reason: string;
  /** The chef who chose it; none for an escalation. */
  chef?: string;
}

export interface OrchestratorOptions {
  /**
   * Which agents found at start run their AI again (ADR-0060): all, only the chefs, or none. The
   * others wait asleep, their branch and conversation kept. All by default.
   */
  relance?: Relance;
  buildCommand?: BuildCommand;
  /** Tests run after a successful build (default: `npm test` if the project has such a script). */
  testCommand?: BuildCommand | null;
  /** How long an escalation waits for a working AI to be at rest before restarting it (60 s). */
  escalateWaitMs?: number;
  /** Watch worktrees and rebuild on change (disabled in some tests). */
  watch?: boolean;
  debounceMs?: number;
  projectName?: string;
  /** The project's id among the open ones: the chefs' MCP tools name it in their requests. */
  projectId?: string;
  /** Live preview servers; without it agents only get the static last-good preview. */
  live?: LiveManager;
  /** How long a failed build must stay failed before its errors are sent to the agent. */
  feedbackDelayMs?: number;
  /** Messages sent for one failure streak before giving up. */
  maxFeedback?: number;
  /** Remote set on the base project at start when it has none (MULTI_IDE_REMOTE). */
  remoteUrl?: string;
  /** Silence after which an agent's terminal is read as waiting or idle. */
  quietMs?: number;
  /** Longest run of a project's setup script (ADR-0049); 10 min by default. */
  scriptTimeoutMs?: number;
  /** Address of this server's API, for the tools of the chef de projet (MCP). */
  apiUrl?: string;
  /** The port of the project's own development server, told to its agents (ADR-0057). */
  projectPort?: ProjectPort;
  /** Whether a program (`npx`, `uvx`) is installed, for the local MCP servers (tests). */
  hasProgram?: (name: string) => Promise<boolean>;
  /** How long an AI may take to start before its role and task are typed anyway. */
  readyTimeoutMs?: number;
  /** How long an agent may take to write its handoff before its context is emptied. */
  handoffTimeoutMs?: number;
  /** Token sent to a remote for a push (MULTI_IDE_GIT_TOKEN when not given). */
  gitToken?: (url: string) => string | undefined;
  /** Reads the checks of a commit (ADR-0044); GitHub's API with `gitToken` by default (tests). */
  ciReader?: CiReader;
  /** The GitHub repository of a remote, `owner/repo` (tests read a local remote). */
  ciRepo?: (url: string | undefined) => string | undefined;
  /** How often the checks of a pushed branch are read while one runs (ADR-0044). */
  ciPollMs?: number;
  /** OpenLegi's token and address, for the roles with OpenLegi MCP servers (`mcp`). */
  openlegi?: () => { token: string; url: string } | undefined;
  /** The access to Jira from the settings (ADR-0051); never given to the agents. */
  jira?: () => JiraAccess | undefined;
  /** Providers serving Claude Code in place of Anthropic (ADR-0036), from the settings. */
  providers?: ProviderAccess;
  /** Model of each task difficulty, from the settings. */
  difficultyModels?: () => DifficultyModels;
  /** The tool whose names the grid holds (`claude` by default): another keeps its default. */
  gridEngine?: () => EngineId;
  /** Whether the person reads English (ADR-0086): the agents write to her in it. */
  english?: () => boolean;
  /** Price of each model (Réglages > Coûts), to tell a costly model from the grid's. */
  modelPrices?: () => ModelPrices;
  /** Whether today's tokens passed the day's budget (ADR-0026). */
  budgetSpent?: () => Promise<boolean>;
  /** Weighted tokens spent so far in a worktree, even once its agent is removed. */
  tokensOf?: (worktreePath: string) => Promise<number>;
  /**
   * A model dearer than the grid (ADR-0069): with `ask`, the person's « oui » is needed and the
   * agent works meanwhile with a grid's model; without, she is only told.
   */
  costlyModel?: (notice: CostlyModel) => Promise<void>;
  /** Engines of a role, preferred first, from Réglages > IA (ADR-0068). */
  engines?: (role: string | undefined) => EngineId[];
  /** « Mes IA » in the order of backup, with whether each can serve now (ADR-0069). */
  myAis?: () => Promise<MyAiChoice[]>;
  /** Where Codex keeps its login and reads the agents' profiles (`~/.codex` by default). */
  codexHome?: string;
  /** How long after a limit message the AI must have stopped for it to count (tests). */
  limitSettleMs?: number;
  /** How often an agent waiting for quota checks the other providers (tests). */
  quotaRetryMs?: number;
  /** How often the quotas of the AIs in use are looked at, to pause before they run out (tests). */
  quotaCheckMs?: number;
  /** How often Polyagent looks for an AI that stopped on its own (ADR-0087, tests). */
  aiCheckMs?: number;
  /** Where Claude Code keeps its conversations, to resume them after a restart. */
  claudeHome?: string;
  /**
   * The project an agent of the Direction tab works for: the one chosen last. Its AI resumes the
   * conversation it had on that project, never one on another project.
   */
  conversationProject?: () => string | undefined;
  /** How long a restarted AI may take to get its prompt, then to start (tests). */
  relaunchMs?: number;
  /** How long a resumed AI must keep running to have found its conversation (tests). */
  settleMs?: number;
  /**
   * The Direction tab: only the roles of the direction (directeur, responsable des
   * compétences), which follow the others.
   */
  direction?: boolean;
  /**
   * A repository of the person (not the demo, not the Direction tab): opened with neither teams
   * nor Jira chosen, it is offered a preparation (ADR-0057).
   */
  preparable?: boolean;
  /** The versions of Polyagent's role sheets adopted on the Compétences page (ADR-0025). */
  adoptedRoles?: string;
  /**
   * The directeur of the Direction tab, when one is ready to be told something: the requests
   * of the agents then go to it instead of the chef de projet. Answers whether it was told.
   */
  upward?: () => ((text: string) => Promise<boolean>) | undefined;
  /** Where the directeur of the Direction tab stands, to tell why a question is not told yet. */
  directorStatus?: () => DirectorStatus;
  /** How long a project stands still before it is shown and told as such (ADR-0030). */
  stallMs?: number;
  /** File where each alert of a project standing still is written, to outlive the container's log. */
  stallLog?: string;
  /** How many successful build outputs each agent keeps for the replay preview. */
  replayKeep?: number;
  /**
   * Tells the directeur that the project stands still and its chef did not report: answers
   * whether there is a directeur to tell (it may get it once free).
   */
  onStall?: (text: string) => boolean;
  /** Wait before answering a menu in auto mode (tests make it short). */
  autoDelayMs?: number;
  /** What finished tasks took by role and difficulty, to estimate the next ones (all projects). */
  durations?: DurationLog;
  /** An agent is about to be removed: the host keeps who it was, to count its cost of the day. */
  onRemove?: (info: AgentInfo) => Promise<void> | void;
  /**
   * Frees a terminal under the limit by putting the agent idle the longest to sleep, in any tab
   * (ADR-0031). Answers whether one was freed.
   */
  freeTerminal?: () => Promise<boolean>;
  /**
   * How long a command may run in the terminal of an agent at rest before its chef is told
   * (ADR-0041). The agent stays awake for it either way.
   */
  commandNoticeMs?: number;
}

/** Agents waking at once, in every project: each one reloads a whole conversation (ADR-0033). */
const MAX_WAKING = 2;

/** Lets at most `max` jobs run at once; the others wait their turn, in order. */
class Gate {
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(private readonly max: number) {}

  async run<T>(job: () => Promise<T>): Promise<T> {
    if (this.running >= this.max) await new Promise<void>((resolve) => this.waiting.push(resolve));
    else this.running += 1;
    try {
      return await job();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.running -= 1;
    }
  }
}

const wakeGate = new Gate(MAX_WAKING);

/**
 * Model names such as `opus`, `claude-opus-4-1`, `gpt-5.1-codex` or `openrouter/x:free`. They
 * start with a letter or digit so they can never be read as another option of the AI.
 */
const MODEL_NAME = /^[A-Za-z0-9][\w.:/@-]{0,99}$/;

/** Control characters: a line typed into a terminal must hold none (Esc, Ctrl+C…). */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\x00-\x1f\x7f]+/g;

/** Ladder when the settings give no model per difficulty (tests, bare orchestrator). */
const DEFAULT_LADDER = ['haiku', 'sonnet', 'opus'];

/**
 * Models from the weakest to the strongest: a build that stays red goes up one step. It is the
 * settings' model of each difficulty, from 1 to 4, without repeats (`haiku, sonnet, sonnet,
 * opus` gives `haiku, sonnet, opus`).
 */
export function escalationLadder(models?: DifficultyModels): string[] {
  if (!models) return DEFAULT_LADDER;
  const ladder = ([1, 2, 3, 4] as const).map((level) => models[level]).filter(Boolean);
  return [...new Set(ladder)];
}

/**
 * The model one step above `model` in the ladder, or none when it is the strongest or not in
 * the ladder. A full name such as `claude-sonnet-5-5` matches the `sonnet` step.
 */
export function nextModel(model: string | undefined, ladder: string[]): string | undefined {
  if (!model) return undefined;
  const step = ladder.findIndex((name) => model === name || model.includes(name));
  return step >= 0 ? ladder[step + 1] : undefined;
}

/**
 * What is red in a build: its errors, or the failed tests of a build that succeeded (a red test
 * does not block the preview, but the agent must fix it), or a declared check that failed
 * (ADR-0042), once the build and its tests say nothing, or the continuous integration of its
 * pushed branch (ADR-0044) last of all.
 */
type RedReport = {
  kind: 'build' | 'tests' | 'check' | 'ci';
  errors: string[];
  name?: string;
};

/** How long a build of the base branch tells whose a red build is, before it is built again. */
const BASE_BUILD_MS = 5 * 60_000;

function redReport({ build, ci }: { build: BuildState; ci?: CiState }): RedReport | undefined {
  if (build.status === 'failed') return { kind: 'build', errors: build.errors };
  if (build.status === 'success' && build.tests?.status === 'failed') {
    return { kind: 'tests', errors: build.tests.errors };
  }
  const check = build.checks?.find((c) => c.status === 'failed');
  if (check) return { kind: 'check', errors: check.errors, name: check.name };
  if (ci?.status === 'failure') {
    // The commit and the links make each failure its own: two agents never share one.
    const failed = ci.failed.map((c) => (c.url ? `${c.name} (${c.url})` : c.name));
    return { kind: 'ci', errors: [`commit ${ci.sha.slice(0, 7)}`, ...failed] };
  }
  return undefined;
}

/** What is red, said to an agent: « Le build échoue », « La vérification « Tests Java » échoue ». */
function redWhat(red: RedReport): string {
  if (red.kind === 'check') return `La vérification « ${red.name} » échoue`;
  if (red.kind === 'ci') {
    return 'L’intégration continue échoue sur ta branche (lis les vérifications en lien)';
  }
  return red.kind === 'tests' ? 'Les tests échouent' : 'Le build échoue';
}

/** Grows with every build, check run and push: a new number is a new try of the agent. */
function tries({ build, ci }: { build: BuildState; ci?: CiState }): number {
  return build.run + (build.checks ?? []).reduce((sum, c) => sum + c.run, 0) + (ci?.run ?? 0);
}

interface Agent {
  info: AgentInfo;
  worktree: Worktree;
  build: BuildRunner;
  history: History;
  activity: ActivityWatcher;
  /** Stops following the terminal output. */
  detach?: () => void;
  /** End of the terminal output, where Claude Code's status bar says its permission mode. */
  statusTail?: string;
  /** End of the terminal output, read for the message of a usage limit (ADR-0068). */
  limitTail?: string;
  /** Checks, once the AI stopped, that a limit message really stopped it. */
  limitTimer?: NodeJS.Timeout;
  /** Wakes it when its quota is back and no other AI could take over. */
  quotaTimer?: NodeJS.Timeout;
  /**
   * Paused before its quota runs out, no other AI being available (ADR-0073): asked to finish
   * its turn and write its handoff, then put to sleep until `until`.
   */
  quotaPause?: { engine: EngineId; until: number; askedAt: number };
  /** Its AI is being replaced by another one. */
  switching?: boolean;
  feedbackTimer?: NodeJS.Timeout;
  /** Errors last sent to the agent, so the same failure is not sent twice. */
  lastSignature?: string;
  /** Build that failed when its errors were last sent: a later build is a new try of the agent. */
  lastFeedbackRun?: number;
  /** Its state last written to the time log (ADR-0045). */
  timeState?: TimeState;
  /** Run of each declared check whose result reached the board's criteria (ADR-0042). */
  checkRuns?: Map<string, number>;
  /** Next reading of the continuous integration of its branch (ADR-0044). */
  ciTimer?: NodeJS.Timeout;
  /** Readings that found no check yet on the pushed commit. */
  ciEmpty?: number;
  /** Its branch is being looked at or pushed: another look waits for the next change. */
  ciBusy?: boolean;
  /** Its context is being emptied (reset). */
  resetting?: boolean;
  /** When its AI last started working after a stop. */
  workStartedAt?: number;
  /** Time at work on its task, without the burst in progress (reset when the task is reported). */
  workedMs?: number;
  /** When it last reported to the directeur (`rendre_compte`). */
  reportedAt?: number;
  /** When it last reported to its chef (`rendre_compte_chef`). */
  reportedToChefAt?: number;
  /**
   * Its last report to its chef, how many times in a row it sent that same text, and whether
   * the chef de projet was warned of it.
   */
  lastReport?: { text: string; at: number; count: number; warned: boolean };
  /** When it was reminded to report; cleared by its next report, so once per silence. */
  silentNudgedAt?: number;
  /** It is waking up (ADR-0031): a second wake waits for this one. */
  waking?: Promise<boolean>;
  /** When a line was first typed to the AI running in its terminal (ADR-0041). */
  firstLineAt?: number;
  /**
   * A command its AI started still runs while it rests (ADR-0041): it stays awake. `since` is
   * when that rest began, `told` whether its chef heard of a long one.
   */
  command?: RunningCommand;
  /**
   * The terminal where its AI was seen running (ADR-0087): only there can it have stopped. Unset
   * while Polyagent starts it, so that a slow start never reads as a stop.
   */
  aiSeenIn?: string;
  /** Commands a sleep cut short, to tell it when it wakes (ADR-0041). */
  interrupted?: string[];
}

/** Where the directeur stands; `stopped`: its AI does not run any more (ADR-0087). */
type DirectorStatus = 'none' | 'starting' | 'stopped' | 'waiting' | 'ready';

interface RunningCommand {
  since: number;
  names: string[];
  told?: boolean;
}

/** Program names for a message: each once, a few at most. */
function programList(names: string[]): string {
  const unique = [...new Set(names)];
  return unique.slice(0, 4).join(', ') + (unique.length > 4 ? '…' : '');
}

interface StoredAgent {
  id: string;
  name: string;
  task: string;
  command?: string;
  shell?: string;
  model?: string;
  difficulty?: Difficulty;
  justification?: string;
  resets?: number;
  card?: { id: string; since: number };
  slug: string;
  createdAt: number;
  feedback?: boolean;
  role?: AgentRole;
  parent?: string;
  step?: string;
  provider?: AgentInfo['provider'];
  /** When its branch was last merged: an agent that merged and has nothing left is finished. */
  lastMergedAt?: number;
}

/**
 * Creates, restores and removes agents. An agent = a git worktree + branch + terminal +
 * build runner. Emits `project`, `agent` and `agent-removed` events for the UI.
 */
export class Orchestrator extends EventEmitter {
  project: ProjectState;
  /** What the directeur decided alone (ADR-0085). */
  private readonly autonomyJournal: AutonomyJournal;
  /** The cards of the directeur since the autonomy is on, to stop when none advances (ADR-0089). */
  /** Tokens each worktree had spent when the autonomy first saw it (ADR-0097). */
  private autonomyTokens = new Map<string, number>();
  private autonomyWaves = { starts: [] as number[], furthest: new Map<string, number>(), at: 0 };
  /** The project's agile board (ADR-0050). */
  readonly board: Board;
  /** Where the time goes (ADR-0045): the changes of state of the agents. */
  private readonly timeLog: TimeLog;
  /** The Jira project the board follows (ADR-0051). */
  readonly jiraLink: JiraLink;
  private readonly agents = new Map<string, Agent>();
  /** A kept business correction is being typed to the coach (ADR-0052). */
  private givingCorrection = false;
  private counter = 0;
  private merging = false;
  /** The shared dependencies being installed again (ADR-0049): build errors are not sent. */
  private installing?: Promise<void>;
  private readonly creating = new Set<PendingAgent>();
  /** Closed when another project is opened: work still in flight must not attach agents. */
  private closed = false;
  /** Runs while the project stands still, until it is shown and told as such. */
  private stallTimer?: NodeJS.Timeout;
  /** Build or test errors shared by several agents that the chef de projet was told about. */
  private readonly sharedErrors = new Set<string>();
  /** The build of the base branch, kept a moment per commit, to tell whose a red build is (ADR-0043). */
  private baseBuild?: { key: string; at: number; red: Promise<RedReport | undefined> };
  /** Errors of the base branch already told to the chef de projet. */
  private readonly baseErrorsTold = new Set<string>();
  /** The declared checks of all agents run one at a time (ADR-0042): the last one queued. */
  private checkQueue: Promise<unknown> = Promise.resolve();
  /** Reads the checks of a pushed commit (ADR-0044). */
  private readonly ciReader: CiReader;
  /** Commands of the light checks, as the auto mode compares them (ADR-0042). */
  private lightCommands: string[] = [];
  /** The pause was asked while agents worked: only work that starts after they stop ends it. */
  private pausedWhileMoving = false;
  /** The last line being typed into each terminal: the next one waits for it. */
  private readonly typingLines = new Map<string, Promise<unknown>>();
  /** Requests of the agents (permissions, questions) still to tell the chef de projet. */
  private readonly requests = new Map<string, { key: string; text: string }>();
  /** The request last told for each agent: a menu redrawn is not a new request. */
  private readonly told = new Map<string, string>();
  /** The last lines typed to each agent, so that they are not read back as its questions. */
  private readonly typed = new Map<string, string[]>();
  private telling = false;
  /** Messages an agent could not take yet (a menu on screen, no terminal), by agent. */
  private readonly held = new Map<string, string[]>();
  private flushingHeld = false;
  /**
   * Agents caught in the middle of a turn when Polyagent last stopped, read at start: their
   * conversation resumes, but nothing would make them go on. Told once their AI runs again.
   */
  private readonly interruptedAtStart = new Set<string>();
  private restartNoteTimer?: NodeJS.Timeout;
  /** The questions the agents asked on purpose, kept on disk until they are answered. */
  private readonly questions: QuestionStore;
  /** The memory of the project (ADR-0068): Markdown notes any AI reads. */
  readonly memory: ProjectMemory;
  /** The AIs this project, or a role in it, may use (ADR-0069, step 3). */
  readonly restrictions: AiRestrictions;
  private relayingQuestions = false;
  private reminderTimer?: NodeJS.Timeout;
  private quotaCheckTimer?: NodeJS.Timeout;
  private aiCheckTimer?: NodeJS.Timeout;
  private checkingAis = false;
  /** Engines whose pause was already announced, until their quota resets. */
  private readonly pauseAnnounced = new Map<EngineId, number>();
  /** Lines typed into the directeur, one after the other. */
  private directorQueue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly workspace: WorkspaceManager,
    private readonly terminals: TerminalManager,
    private readonly options: OrchestratorOptions = {},
  ) {
    super();
    this.ciReader =
      options.ciReader ??
      gitHubReader(
        () => options.gitToken?.('https://github.com/') ?? process.env.MULTI_IDE_GIT_TOKEN,
      );
    this.questions = new QuestionStore(path.join(workspace.statePath, 'questions.json'));
    this.autonomyJournal = new AutonomyJournal(path.join(workspace.statePath, 'autonomie.json'));
    this.memory = new ProjectMemory(workspace.statePath);
    this.restrictions = new AiRestrictions(AiRestrictions.fileIn(workspace.statePath));
    // The agile board (ADR-0050): each change goes to the pages following the project.
    this.timeLog = new TimeLog(TimeLog.fileIn(workspace.statePath));
    this.board = new Board(Board.fileIn(workspace.statePath), (state) => {
      this.emit('board', state);
      if (this.project.autonomy && cardsAdvanced(this.autonomyWaves.furthest, state.cards)) {
        this.autonomyWaves.at = Date.now();
      }
      // A card of Jira that moved gets what to write to Jira (ADR-0051).
      void this.jiraLink?.review(state).catch((err: unknown) => console.error('[jira] :', err));
    });
    this.jiraLink = new JiraLink(JiraLink.fileIn(workspace.statePath), this.board, () =>
      options.jira?.(),
    );
    this.project = {
      name: options.projectName ?? 'Projet de démo',
      status: 'preparing',
      baseBranch: workspace.baseBranch,
      baseCommits: 0,
      push: { status: 'idle' },
    };
    options.live?.on('state', (id: string, live: AgentInfo['live']) => {
      const agent = this.agents.get(id);
      if (!agent) return;
      agent.info.live = live;
      this.emitAgent(agent);
    });
  }

  async init(): Promise<void> {
    try {
      await this.workspace.prepare((message) => this.setProject({ status: 'preparing', message }));
      if (this.closed) return;
      // An existing repository keeps the branch it is on.
      this.setProject({ baseBranch: this.workspace.baseBranch, webApp: this.workspace.webApp });
      if (this.options.remoteUrl && !(await this.workspace.remoteUrl())) {
        await this.setRemote(this.options.remoteUrl);
      }
      await this.questions.load();
      const decided = await this.autonomyJournal.load();
      if (decided.length > 0) this.setProject({ autonomyLog: decided });
      await this.loadRestartNote();
      await this.memory.ensure(this.project.name);
      await this.readChecks();
      if (await readCiEnabled(this.workspace.statePath)) this.setProject({ ci: true });
      await this.restore();
      await this.jiraLink.start();
      this.reminderTimer = setInterval(() => {
        void this.remindQuestions().catch((err: unknown) =>
          console.error('[agents] rappel :', err),
        );
        // Kept while the person was typing in its terminal: nothing else may move to give it.
        void this.flushHeld().catch((err: unknown) =>
          console.error('[agents] messages gardés :', err),
        );
        void this.presentDecisions().catch((err: unknown) =>
          console.error('[metier] décisions à présenter :', err),
        );
        void this.checkAutonomy().catch((err: unknown) =>
          console.error('[agents] autonomie :', err),
        );
        void this.checkSprintEnd().catch((err: unknown) =>
          console.error('[tableau] fin de sprint :', err),
        );
        void this.remindSilentMembers().catch((err: unknown) =>
          console.error('[agents] membre silencieux :', err),
        );
        for (const agent of [...this.agents.values()]) {
          if (!agent.info.sleep) void this.refresh(agent, true);
        }
      }, 60_000);
      this.reminderTimer.unref();
      this.quotaCheckTimer = setInterval(() => {
        void this.checkQuotaPause().catch((err: unknown) =>
          console.error('[agents] pause de quota :', err),
        );
      }, this.options.quotaCheckMs ?? 60_000);
      this.quotaCheckTimer.unref();
      this.aiCheckTimer = setInterval(() => {
        void this.checkAis().catch((err: unknown) => console.error('[agents] IA arrêtée :', err));
      }, this.options.aiCheckMs ?? AI_CHECK_MS);
      this.aiCheckTimer.unref();
      for (const agent of this.agents.values()) this.syncAsk(agent);
      void this.relayQuestions().catch((err: unknown) =>
        console.error('[agents] questions :', err),
      );
      this.setProject({ plan: await this.loadPlan() });
      await this.refreshToPrepare();
      await this.refreshProject();
      this.setProject({ status: 'ready', message: undefined });
    } catch (err) {
      this.setProject({
        status: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /** The agents in the order of their terminals: the chef de projet first, then by creation. */
  list(): AgentInfo[] {
    for (const agent of this.agents.values()) this.refreshTiming(agent);
    return chefFirst([...this.agents.values()].map((a) => snapshot(a.info)));
  }

  get(id: string): AgentInfo | undefined {
    const agent = this.agents.get(id);
    if (agent) this.refreshTiming(agent);
    return agent && snapshot(agent.info);
  }

  /**
   * Creates an agent. With `wait: false` it answers as soon as the agent exists; its first
   * build and the start of its AI follow in the background.
   */
  async create(
    request: CreateAgentRequest = {},
    {
      wait = true,
      sheet,
    }: {
      wait?: boolean;
      /** A version of the role's sheet other than the one in use (banc d'essai). */
      sheet?: RoleInfo;
    } = {},
  ): Promise<AgentInfo> {
    if (this.project.status !== 'ready') {
      throw new HttpError(409, 'Le projet est encore en préparation');
    }
    if (request.fake && !FAKE_SCENARIOS.includes(request.fake)) {
      throw new HttpError(400, `Scénario inconnu : ${request.fake}`);
    }
    if (request.shell && !this.terminals.hasShell(request.shell)) {
      throw new HttpError(400, `Terminal inconnu sur cette machine : ${request.shell}`);
    }
    const catalog = await this.catalog();
    const role = sheet ?? (request.role ? findRole(catalog, request.role) : undefined);
    const parent = request.parent ? this.agents.get(request.parent) : undefined;
    if (request.parent && !parent) throw new HttpError(400, `Agent inconnu : ${request.parent}`);
    if (parent) await this.checkCreatable(parent, role, catalog);
    // The step of the plan: given, or the one of the chef creating the agent.
    const step = request.step?.trim() || parent?.info.step || undefined;
    if (request.step?.trim() && !this.project.plan?.steps.some((s) => s.id === step)) {
      const steps = this.project.plan?.steps.map((s) => s.id).join(', ');
      throw new HttpError(
        400,
        steps
          ? `Étape inconnue : ${step}. Étapes du plan : ${steps}.`
          : `Étape inconnue : ${step}. Publie d’abord le plan avec publier_plan.`,
      );
    }
    const card = await this.cardFor(request, role && agentRole(role, catalog).leads, parent, step);
    await this.checkPermitted(request, role?.id);
    const difficulty = this.parseDifficulty(request.difficulty);
    const justification = request.justification?.trim().slice(0, 300) || undefined;
    // The model: the one asked for, else the one of the task's difficulty, else the role's.
    const grid = this.options.difficultyModels?.();
    const fromDifficulty = difficulty && grid?.[difficulty];
    const asked = request.fake ? undefined : request.model?.trim() || undefined;
    let model = request.fake
      ? undefined
      : (request.model !== undefined ? asked : fromDifficulty || role?.model) || undefined;
    let gridModel = request.model === undefined;
    // A model dearer than the grid (ADR-0069): a top model, or the strongest level past the
    // day's budget, waits for the person's « oui » while the agent works with a grid's model;
    // a model stronger than the grid is told to her.
    let costly: { model: string; ask?: 'pointe' | 'budget' } | undefined;
    if (model && grid) {
      const prices = this.options.modelPrices?.() ?? {};
      const tier = asked ? costTier(asked, difficulty, grid, prices) : 'grille';
      const strongest = tier === 'pointe' || atTopLevel(model, grid, prices);
      const spent = (tier !== 'grille' || strongest) && Boolean(await this.options.budgetSpent?.());
      const ask = tier === 'pointe' ? 'pointe' : spent && strongest ? 'budget' : undefined;
      if (tier !== 'grille' || ask) {
        costly = { model, ask };
        if (ask) {
          // Past the budget, not even the grid's strongest level: the one below it.
          model =
            (spent ? grid[Math.min(difficulty ?? 3, 3) as Difficulty] : undefined) ||
            fromDifficulty ||
            role?.model ||
            undefined;
          gridModel = true;
        }
      }
    }
    // The model is typed into a shell: only plain model names, never shell syntax.
    if (model && !MODEL_NAME.test(model)) {
      throw new HttpError(400, `Nom de modèle invalide : ${model}`);
    }
    const provider = this.chooseProvider(request, role);
    this.counter += 1;
    const name = request.name?.trim() || `Agent ${this.counter}`;
    // Shown at once (« en cours de création »), while its worktree is made.
    const pending: PendingAgent = {
      name,
      role: role && agentRole(role, catalog),
      parent: parent?.info.id,
    };
    this.creating.add(pending);
    this.setProject({ creating: [...this.creating] });
    try {
      const info = await this.createAgent(request, {
        wait,
        name,
        role,
        parent,
        catalog,
        model,
        difficulty,
        justification,
        step,
        card,
        provider,
        gridModel,
      });
      if (costly) {
        await this.options
          .costlyModel?.({
            agent: info,
            model: costly.model,
            ask: costly.ask,
            reason:
              request.modelReason?.trim().slice(0, 300) || justification || 'sans raison donnée',
            chef: parent?.info.name,
          })
          .catch((err: unknown) => console.error('[agents] modèle coûteux :', err));
      }
      return info;
    } finally {
      this.creating.delete(pending);
      this.setProject({ creating: [...this.creating] });
    }
  }

  private async createAgent(
    request: CreateAgentRequest,
    options: {
      wait: boolean;
      name: string;
      role?: RoleInfo;
      parent?: Agent;
      catalog: Catalog;
      model?: string;
      difficulty?: Difficulty;
      justification?: string;
      step?: string;
      card?: string;
      provider?: AgentInfo['provider'];
      /** The model comes from the grid, made of Claude's names, not from the request. */
      gridModel?: boolean;
    },
  ): Promise<AgentInfo> {
    const { wait, name, role, parent, catalog, step, card } = options;
    // A new agent builds on the shared dependencies: up to date first (ADR-0049).
    await this.followDependencies().catch((err: unknown) =>
      console.error('[agents] dépendances :', err),
    );
    const slug = await this.uniqueSlug(name);
    const worktree = await this.workspace.createWorktree(slug);
    // The fake agent works in the web app folder of the repository (e.g. frontend).
    const fakeArgs = [request.fake, this.workspace.appDir].filter(Boolean).join(' ');
    const chosen = request.fake
      ? undefined
      : request.ia
        ? await this.askedAi(request.ia, role?.id)
        : request.command !== undefined
          ? undefined
          : await this.chooseAi(role);
    const ai =
      (chosen?.ai
        ? chosen.engine
        : request.command !== undefined
          ? request.command.trim()
          : (chosen?.engine ?? role?.ai)) || undefined;
    // The grid's names (haiku, sonnet, opus) are Claude's: another tool keeps its own default
    // unless a model was asked for it.
    const engine = engineOfCommand(ai);
    const model =
      options.model &&
      options.gridModel &&
      engine &&
      engine !== (this.options.gridEngine?.() ?? 'claude')
        ? undefined
        : options.model;
    // Claude Code, Codex, Gemini CLI and Aider all take the model as `--model`.
    let command = request.fake
      ? `node "${FAKE_AGENT_SCRIPT}" ${fakeArgs}`
      : ai && model
        ? `${ai} --model ${model}`
        : ai;
    // Claude Code's tools: the IDE's MCP server for the chefs, OpenLegi's for the legal team,
    // reading the web for the roles that keep watch.
    let tooling: ToolConfigs | undefined;
    if (command && !request.fake && role && /^claude\b/.test(command)) {
      const tools = await this.claudeTools(slug, role);
      command += tools.options;
      tooling = tools.tooling;
    }
    // Claude Code tells its state by its hooks (ADR-0048).
    if (command && !request.fake && /^claude\b/.test(command)) {
      command += await this.claudeHooks(
        slug,
        chosen?.ai?.key === 'claude',
        chosen?.ai?.subscription,
      );
    }
    // Codex gets the same IDE tools and tells the end of its turns, by a profile (ADR-0068).
    if (command && !request.fake && engineOfCommand(command) === 'codex') {
      command += await this.codexProfile(slug, worktree.path, role, chosen?.ai?.key === 'codex');
    }
    // OpenCode reads Polyagent's tools from its own file, named by the terminal's OPENCODE_CONFIG.
    if (command && !request.fake && engineOfCommand(command) === 'opencode') {
      await this.writeOpencodeConfig(slug, role);
    }
    // A chef directs the other agents through its tools and never edits the code.
    const directs = !request.fake && Boolean(role?.tools);
    // Without an objective, the chef de projet works out the next step from the documentation,
    // the directeur takes stock of the open projects.
    const leads = role && agentRole(role, catalog).leads;
    const task =
      request.task?.trim() ||
      (leads === 'project'
        ? NEXT_STEP_TASK
        : leads === 'direction'
          ? DIRECTION_TASK
          : role?.tools === 'competences'
            ? COMPETENCES_TASK
            : role?.tools === 'couts'
              ? COSTS_TASK
              : role?.tools === 'guide'
                ? GUIDE_TASK
                : '');
    if (role) {
      const planStep = this.project.plan?.steps.find((s) => s.id === step);
      const metier = catalog.teams.find((t) => t.roles.includes(role.id))?.metier;
      await this.writeAgentFile(
        worktree.path,
        slug,
        role,
        task,
        parent?.info,
        planStep,
        tooling,
        metier,
      );
    }

    const agent = await this.attach(
      {
        id: slug,
        name,
        task,
        command,
        shell: request.shell || undefined,
        model: ai ? model : undefined,
        difficulty: options.difficulty,
        justification: options.justification,
        slug,
        createdAt: Date.now(),
        role: role && agentRole(role, catalog),
        parent: parent?.info.id,
        step,
        // An AI of « Mes IA » serves any tool; a provider of Claude Code only Claude Code.
        provider: chosen?.ai
          ? { id: chosen.ai.id, name: chosen.ai.name }
          : command && /^claude\b/.test(command)
            ? options.provider
            : undefined,
      },
      worktree,
      directs ? 'ai' : 'build',
    );
    await this.save();
    // The agent works on its card: it goes on in progress once the agent works (ADR-0050, 0058).
    if (card) {
      await this.board
        .attachAgent(card, slug)
        .catch((err: unknown) => console.error('[tableau] agent :', err));
    }
    const launch = async () => {
      if (!command || !agent.info.terminalId || !this.agents.has(agent.info.id)) {
        return this.setStarting(agent, undefined);
      }
      // The project's setup script first (ADR-0049): its AI waits for it, or for the person.
      if (!(await this.prepare(agent))) return this.setStarting(agent, undefined);
      if (!agent.info.terminalId) return this.setStarting(agent, undefined);
      await this.terminals.whenReady(agent.info.terminalId);
      if (!this.agents.has(agent.info.id)) return;
      await this.placeConversations(agent);
      if (!agent.info.terminalId) return this.setStarting(agent, undefined);
      const typedAt = Date.now();
      this.terminals.write(agent.info.terminalId, `${command}\r`);
      if (!role || request.fake) {
        // Nothing is typed to it: seen here, so that its stop is noticed too (ADR-0087).
        if (!request.fake) void this.noteStart(agent, agent.info.terminalId, typedAt);
        return this.setStarting(agent, undefined);
      }
      // An AI with a role gets its role and task as soon as it is ready for them.
      this.setStarting(agent, 'ai');
      void this.brief(agent, role, task, typedAt).finally(() => this.setStarting(agent, undefined));
    };
    // Build the untouched branch first so the preview has a valid baseline before the agent
    // starts editing (a build racing with the first edits would be dropped). A chef never
    // edits: its AI starts at once, the build runs beside it.
    const built = agent.build.build();
    const started = directs ? Promise.resolve().then(launch) : built.then(launch);
    if (directs) built.catch((err: unknown) => console.error('[agents] build :', err));
    if (wait) await started;
    else started.catch((err: unknown) => console.error('[agents] démarrage :', err));
    this.refreshTiming(agent);
    return snapshot(agent.info);
  }

  /** The difficulty of a task: a whole number from 1 to 4, or none. */
  private parseDifficulty(raw: unknown): Difficulty | undefined {
    if (raw === undefined || raw === null || raw === '') return undefined;
    const level = Number(raw);
    if (!Number.isInteger(level) || level < 1 || level > 4) {
      throw new HttpError(400, 'Difficulté entre 1 et 4');
    }
    return level as Difficulty;
  }

  /**
   * The provider serving a new agent's Claude Code (ADR-0036): the one asked for (`anthropic`
   * for none), else the one its role is given to in Réglages > Fournisseurs.
   */
  private chooseProvider(
    request: CreateAgentRequest,
    role: RoleInfo | undefined,
  ): AgentInfo['provider'] {
    if (request.fake) return undefined;
    const asked = request.provider?.trim();
    if (!asked) return this.options.providers?.forRole(role?.id);
    if (asked === 'anthropic') return undefined;
    const name = this.options.providers?.ready(asked);
    if (!name) {
      throw new HttpError(
        400,
        `Fournisseur ${asked} pas prêt : ajoutez-le avec sa clé dans Réglages > IA (« Mes IA »)`,
      );
    }
    return { id: asked as ProviderId, name };
  }

  /** Claude Code left on « No, exit »: said, unless something runs in its terminal again. */
  private async noteRefused(agent: Agent): Promise<void> {
    const { terminalId } = agent.info;
    if (!terminalId) return;
    // Under Windows, a program that just left still counts for a moment.
    for (let i = 0; i < 20 && (await this.terminals.isBusy(terminalId)); i++) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      if (agent.info.terminalId !== terminalId || !agent.activity.trustRefused) return;
    }
    if (await this.terminals.isBusy(terminalId)) return;
    if (agent.info.startError || agent.info.sleep || !agent.activity.trustRefused) return;
    agent.info.startError = NOT_TRUSTED_MESSAGE;
    this.emitAgent(agent);
  }

  /** Forgets that the AI did not start, once a program runs in the agent's terminal. */
  private async clearStartError(agent: Agent): Promise<void> {
    const { terminalId } = agent.info;
    if (!terminalId || !(await this.terminals.isBusy(terminalId))) return;
    // A command of the person (`git status`) in the shell left by the AI is not the AI.
    if (!(await this.stillRunning(terminalId))) return;
    if (!agent.info.startError || agent.info.terminalId !== terminalId) return;
    agent.info.startError = undefined;
    agent.aiSeenIn = terminalId;
    this.emitAgent(agent);
  }

  /** Notes that an AI nothing is typed to runs, once it does. */
  private async noteStart(agent: Agent, terminalId: string, since: number): Promise<void> {
    const outcome = await this.started(terminalId, since, 60_000);
    if (outcome !== 'lost' && agent.info.terminalId === terminalId) agent.aiSeenIn = terminalId;
  }

  /**
   * Finds the AIs that stopped on their own, their terminal back at the shell (ADR-0087), and those
   * started again by hand. Read twice before it counts. Never started again from here: an AI that
   * crashes in a loop would spend for nothing, the person has a button.
   */
  async checkAis(): Promise<void> {
    if (this.checkingAis) return;
    this.checkingAis = true;
    try {
      const first = await this.changedAis();
      if (first.size === 0) return;
      const pause = Math.min(AI_CONFIRM_MS, this.options.aiCheckMs ?? AI_CONFIRM_MS);
      await new Promise((resolve) => setTimeout(resolve, pause));
      for (const [agent, terminalId] of await this.changedAis()) {
        if (this.closed || first.get(agent) !== terminalId) continue;
        if (agent.info.startError) await this.clearStartError(agent);
        else await this.noteStopped(agent);
      }
    } finally {
      this.checkingAis = false;
    }
  }

  /** The agents whose terminal contradicts what is shown of their AI, with that terminal. */
  private async changedAis(): Promise<Map<Agent, string>> {
    const changed = new Map<Agent, string>();
    for (const agent of [...this.agents.values()]) {
      const terminalId = this.aiTerminal(agent);
      if (!terminalId) continue;
      const differs = agent.info.startError
        ? await this.terminals.isBusy(terminalId)
        : await this.terminals.atShell(terminalId);
      // Polyagent may have stopped or replaced its AI while the processes were read.
      if (differs && this.aiTerminal(agent) === terminalId) changed.set(agent, terminalId);
    }
    return changed;
  }

  /** The terminal where an agent's AI should run now; none when Polyagent is handling it. */
  private aiTerminal(agent: Agent): string | undefined {
    const { command, terminalId, sleep, starting, startError, role } = agent.info;
    if (!command || command.includes(FAKE_AGENT_SCRIPT)) return undefined;
    if (!role && !engineOfCommand(command) && !OTHER_AIS.has(aiProgram(command) ?? '')) {
      return undefined;
    }
    if (sleep || starting || agent.switching || agent.resetting || agent.waking) return undefined;
    return startError || agent.aiSeenIn === terminalId ? terminalId : undefined;
  }

  private async noteStopped(agent: Agent): Promise<void> {
    const { id, name, command, activity } = agent.info;
    agent.info.startError = stoppedMessage(command!);
    // The menu or the turn it was in went with it.
    agent.activity.restart();
    agent.info.activity = { state: 'idle', since: Date.now(), last: activity.last };
    delete agent.info.doing;
    this.requests.delete(id);
    this.told.delete(id);
    this.emitAgent(agent);
    this.announce(`L’IA de ${name} s’est arrêtée. Relance-la depuis son panneau.`, 'high');
    await this.record(agent, { kind: 'message', label: 'IA arrêtée toute seule' });
  }

  /** Step of a new agent's start, shown as « en cours de création » until it is at work. */
  private setStarting(agent: Agent, step: AgentInfo['starting']): void {
    if (agent.info.starting === step) return;
    agent.info.starting = step;
    if (!this.agents.has(agent.info.id)) return;
    this.emitAgent(agent);
    // Started: the messages kept meanwhile are typed now.
    if (!step) {
      void this.flushHeld().catch((err: unknown) =>
        console.error('[agents] messages gardés :', err),
      );
    }
  }

  async remove(id: string): Promise<void> {
    const agent = this.require(id);
    await this.options.onRemove?.(agent.info);
    this.agents.delete(id);
    this.held.delete(id);
    this.typed.delete(id);
    this.typingLines.delete(id);
    await this.questions.forget(id);
    if (agent.timeState) {
      void this.timeLog
        .note({ a: id, n: agent.info.name, s: 'fin', t: Date.now() })
        .catch(() => {});
    }
    clearTimeout(agent.feedbackTimer);
    clearTimeout(agent.ciTimer);
    agent.detach?.();
    agent.activity.stop();
    await agent.build.stop();
    await this.options.live?.stop(id);
    try {
      // Its programs must be gone before its folder can be removed (Windows).
      if (agent.info.terminalId) await this.terminals.stop(agent.info.terminalId);
      await this.tidy(agent);
      // What it played stays with the project (ADR-0088).
      await keepVoice(
        this.workspace.statePath,
        this.gitDir,
        agentVoice(agent.info, agent.history),
      ).catch((err: unknown) => console.error('[partition]', err));
      await agent.history.remove();
      await this.workspace.removeWorktree(agent.worktree);
      await removeDir(this.outRoot(id));
      await fs.rm(this.mcpConfigPath(agent.info.id), { force: true });
      await fs.rm(this.hooksPath(agent.info.id), { force: true });
      await fs.rm(this.codexProfilePath(agent.info.id), { force: true });
      await fs.rm(this.opencodeConfigPath(agent.info.id), { force: true });
      clearTimeout(agent.limitTimer);
      clearTimeout(agent.quotaTimer);
    } finally {
      // Gone from the list whatever failed above: the page must not keep showing it.
      await this.save();
      this.emit('agent-removed', id);
      this.watchStall();
    }
  }

  /**
   * Roles and teams: Polyagent's and the project's own in `.polyagent/`, with the teams chosen
   * for the project. For a chef (its MCP tools ask with its id), only what it directs: its team
   * for a chef d'équipe, the chosen teams and their chefs for the chef de projet.
   */
  async roles(agentId?: string): Promise<RolesResponse> {
    const catalog = await this.catalog();
    const selected = await this.selectedTeams(catalog);
    const position = agentId ? this.position(this.require(agentId).info, catalog) : undefined;
    if (!position?.leads) return { ...catalog, selected };
    const teams = catalog.teams.filter((t) =>
      position.leads === 'team' ? t.id === position.team?.id : selected.includes(t.id),
    );
    const ids = new Set(
      teams.flatMap((t) =>
        position.leads === 'project' && t.lead ? [t.lead, ...t.roles] : t.roles,
      ),
    );
    return { roles: catalog.roles.filter((r) => ids.has(r.id)), teams, selected };
  }

  /** The roles of this project (the Direction tab has its own). */
  private catalog() {
    return loadRoles(this.workspace.projectPath, this.options.direction, this.options.adoptedRoles);
  }

  /**
   * The ADRs of the project on its base branch (`docs/adr/`), with their status read from the
   * file: to do when accepted and not said done, replaced or refused (ADR-0057, part 4).
   */
  async projectAdrs(): Promise<ProjectAdr[]> {
    const listing = await this.explorerTree(undefined, 'docs/adr').catch(() => undefined);
    const files = (listing?.entries ?? []).filter(
      (e) => e.kind === 'fichier' && /^\d{3,4}-.*\.md$/i.test(e.name),
    );
    const adrs: ProjectAdr[] = [];
    for (const entry of files) {
      const file = await this.explorerFile(undefined, entry.path).catch(() => undefined);
      adrs.push(adrOf(entry.name, file?.content ?? ''));
    }
    return adrs;
  }

  /**
   * The cutting of the ADRs into cards, proposed by the chef de projet or the directeur: a draft
   * above the board, each card with what a task of its difficulty took before.
   */
  async proposeCutting(input: { cards?: unknown; sprint?: unknown }, author: string) {
    return this.board.setDraft(
      { ...input, author },
      (difficulty) => this.options.durations?.estimate(undefined, difficulty)?.ms,
    );
  }

  /** Chooses the teams of the project, the ones its chef de projet calls on. */
  async setTeams(selected: string[]): Promise<RolesResponse> {
    const catalog = await this.catalog();
    if (!Array.isArray(selected)) throw new HttpError(400, 'Liste d’équipes attendue');
    const unknown = selected.filter((id) => !catalog.teams.some((t) => t.id === id));
    if (unknown.length > 0) throw new HttpError(400, `Équipe inconnue : ${unknown.join(', ')}`);
    await fs.writeFile(this.teamsPath, JSON.stringify({ selected: [...new Set(selected)] }));
    await this.refreshToPrepare();
    return this.roles();
  }

  /** The preparation of the project (ADR-0057): its teams and the Jira project it follows. */
  async setup(): Promise<ProjectSetup> {
    const catalog = await this.catalog();
    const jira = await this.jiraLink.state();
    return {
      toPrepare: Boolean(this.project.toPrepare),
      teams: catalog.teams.map((t) => ({
        id: t.id,
        name: t.name,
        description: t.description,
        ...(t.optional ? { optional: true } : {}),
      })),
      selected: await this.selectedTeams(catalog),
      teamsChosen: await exists(this.teamsPath),
      jira: { ...(jira.project ? { project: jira.project } : {}), access: jira.access },
    };
  }

  /** Chooses the teams and the Jira project, or sets the preparation aside (`done`). */
  async prepareProject(request: ProjectSetupRequest): Promise<ProjectSetup> {
    if (request.teams !== undefined) await this.setTeams(request.teams);
    if (request.jira !== undefined) {
      try {
        await this.jiraLink.set({ project: request.jira ?? '' });
      } catch (err) {
        if (err instanceof JiraError) throw new HttpError(err.status, err.message);
        throw err;
      }
    }
    if (request.done) {
      await fs.mkdir(this.workspace.statePath, { recursive: true });
      await fs.writeFile(this.setupPath, JSON.stringify({ done: Date.now() }));
    }
    await this.refreshToPrepare();
    return this.setup();
  }

  /** To prepare: neither teams nor a Jira project chosen, nor the preparation set aside. */
  private async refreshToPrepare(): Promise<void> {
    if (!this.options.preparable) return;
    const toPrepare =
      !(await exists(this.teamsPath)) &&
      !(await exists(this.setupPath)) &&
      !(await this.jiraLink.state()).project;
    if (toPrepare !== Boolean(this.project.toPrepare)) {
      this.setProject({ toPrepare: toPrepare || undefined });
    }
  }

  /**
   * Publishes the plan the person validated: the schema then shows its steps and follows them.
   * From a chef, only the chef de projet, or a chef d'équipe working without one. A new plan
   * replaces the previous one; agents keep their step.
   */
  async setPlan(request: PlanRequest): Promise<ProjectPlan> {
    const catalog = await this.catalog();
    const author = request.agent ? this.require(request.agent) : undefined;
    if (author) {
      const position = this.position(author.info, catalog);
      if (position?.leads !== 'project' && !(position?.leads === 'team' && !author.info.parent)) {
        throw new HttpError(403, 'Seul le chef de projet publie le plan du projet');
      }
    }
    const card = request.card ? String(request.card) : undefined;
    if (card && !(await this.board.state()).cards.some((c) => c.id === card)) {
      throw new HttpError(404, `Carte introuvable sur le tableau : ${card}`);
    }
    const plan: ProjectPlan = {
      ...checkPlan(request, catalog.teams),
      validatedAt: Date.now(),
      author: author?.info.id,
      ...(card ? { card } : {}),
    };
    await fs.writeFile(this.planPath, JSON.stringify(plan, null, 2));
    this.setProject({ plan });
    return plan;
  }

  /** Removes the plan (a new objective starts from nothing). */
  async clearPlan(): Promise<void> {
    await fs.rm(this.planPath, { force: true });
    this.setProject({ plan: undefined });
  }

  /**
   * Types a message into the agent's terminal, as if the person typed it: an answer to its
   * question, an instruction, a relay. Only while its AI runs: in a bare shell it would run as
   * a command. A numbered menu (Claude Code's permission prompts) is answered by its number.
   */
  async message(id: string, text: string, from?: string): Promise<AgentInfo & { held?: string }> {
    const agent = this.require(id);
    const clean = String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) throw new HttpError(400, 'Message vide');
    if (clean.length > FEEDBACK_LIMIT) {
      throw new HttpError(
        400,
        `Message trop long (${clean.length} caractères, ${FEEDBACK_LIMIT} au plus) : raccourcis-le, ou écris-le dans un fichier du dépôt et donne son chemin.`,
      );
    }
    if (engineOfCommand(agent.info.command) === 'codex') await this.refreshCodexQuota();
    // A menu drawn again still waits for its answer, though its terminal looks at work.
    const activity = agent.activity.openMenu ?? agent.info.activity;
    // Do not queue a fresh turn inside the AI while it finishes the current one.
    if (
      activity.state === 'working' &&
      !clean.startsWith('/') &&
      this.shouldCheckQuota(agent) &&
      (await this.quotaBackup(agent)) &&
      agent.info.activity.state === 'working'
    ) {
      return this.hold(
        agent,
        clean,
        `${agent.info.name} termine son tour. Polyagent vérifiera le quota avant de lui remettre le message.`,
      );
    }
    // An agent still starting (worktree, preparation, AI loading, its role being typed) would
    // lose the line, typed before its input box is there: it gets it once started. A menu shown
    // meanwhile (trust this folder?) is still answered now.
    // An agent without AI is told so below, as before.
    if (
      agent.info.starting &&
      agent.info.command &&
      !(activity.state === 'waiting' && activity.menu)
    ) {
      return this.hold(
        agent,
        clean,
        `${agent.info.name} démarre encore : ton message lui sera remis dès qu'il aura reçu son rôle.`,
      );
    }
    if (activity.state === 'working' && agent.activity.pendingMenu) {
      return this.hold(
        agent,
        clean,
        `${agent.info.name} vient de recevoir une réponse à son menu : ton message lui sera remis ensuite.`,
      );
    }
    let keys: string | string[] | undefined;
    if (activity.state === 'waiting' && activity.menu && activity.cursor !== undefined) {
      // Choices without numbers (« trust this folder? »): a number would be ignored and Enter
      // would pick the marked choice, « No, exit ». Move to the choice, then Enter.
      keys = menuMoves(activity.options ?? [], activity.cursor, clean);
      if (!keys) {
        return this.hold(
          agent,
          clean,
          `${agent.info.name} attend une réponse à un menu : « oui », « non » ou le numéro d'un choix (${(activity.options ?? []).map((o, i) => `${i + 1}. ${o}`).join(' ; ')}). Ton message lui sera remis dès qu'il aura répondu.`,
        );
      }
    } else if (activity.state === 'waiting' && activity.menu) {
      if (/^(oui|yes|o|y|ok)$/i.test(clean)) keys = '1';
      else if (/^(non|no|n)$/i.test(clean)) keys = '\x1b';
      else if (/^[1-9]$/.test(clean)) keys = clean;
      else {
        // A sentence typed into a menu is swallowed by it: it waits for the menu to go.
        return this.hold(
          agent,
          clean,
          `${agent.info.name} attend une réponse à un menu : « oui », « non » ou le numéro d'un choix. Ton message lui sera remis dès qu'il aura répondu.`,
        );
      }
    }
    if (agent.quotaPause && agent.info.sleep) {
      return this.hold(
        agent,
        clean,
        `${agent.info.name} est en pause : le quota de son IA est presque épuisé et aucune autre IA n'est disponible. Ton message lui sera remis à son réveil, ${pauseBack(agent.quotaPause.until)}.`,
      );
    }
    const sent = keys ? await this.typeKeys(agent, keys) : await this.typeLine(agent, clean);
    if (!sent && agent.info.sleep) {
      return this.hold(
        agent,
        clean,
        `${agent.info.name} attend un terminal libre : la limite est atteinte et aucun agent au repos ne peut se mettre en veille (Réglages > Projet). Ton message lui sera remis dès qu'il aura un terminal.`,
      );
    }
    if (!sent) {
      throw new HttpError(409, `Aucune IA ne tourne dans le terminal de ${agent.info.name}`);
    }
    await this.record(agent, { kind: 'message', label: `Message : ${clean.slice(0, 80)}` });
    // A message typed to an agent that asked a question is the answer to it, unless it comes
    // from an agent it leads: a report of its team answers nothing (ADR-0080).
    if (from && this.leadsAgent(id, from)) return snapshot(agent.info);
    if (await this.questions.answer(id)) this.syncAsk(agent);
    return snapshot(agent.info);
  }

  /** Whether an agent is above another one, at any level. */
  private leadsAgent(chef: string, member: string): boolean {
    const seen = new Set<string>();
    let parent = this.agents.get(member)?.info.parent;
    while (parent && !seen.has(parent)) {
      if (parent === chef) return true;
      seen.add(parent);
      parent = this.agents.get(parent)?.info.parent;
    }
    return false;
  }

  /** Keeps a message the agent cannot take now; the sender is told, and it is typed later. */
  private async hold(
    agent: Agent,
    line: string,
    why: string,
  ): Promise<AgentInfo & { held: string }> {
    const lines = this.held.get(agent.info.id) ?? [];
    if (lines.length >= HELD_LIMIT) {
      throw new HttpError(409, `${agent.info.name} a déjà ${HELD_LIMIT} messages en attente.`);
    }
    this.held.set(agent.info.id, [...lines, line]);
    this.noteForRestart();
    await this.record(agent, { kind: 'message', label: `Message gardé : ${line.slice(0, 80)}` });
    return { ...snapshot(agent.info), held: why };
  }

  /** Types the kept messages, in order, to the agents that can take them now. */
  private async flushHeld(): Promise<void> {
    if (this.flushingHeld || this.held.size === 0) return;
    this.flushingHeld = true;
    try {
      for (const [id, lines] of [...this.held]) {
        const agent = this.agents.get(id);
        // During restore, another agent's terminal may already be active before this one exists.
        if (!agent) continue;
        const { sleep, starting, activity, terminalId } = agent.info;
        if (
          sleep ||
          starting ||
          agent.switching ||
          !terminalId ||
          (activity.state === 'working' && this.shouldCheckQuota(agent)) ||
          agent.activity.pendingMenu ||
          (activity.state === 'waiting' && activity.menu)
        ) {
          continue;
        }
        while (lines.length > 0 && (await this.typeLine(agent, lines[0]))) {
          const [line] = lines.splice(0, 1);
          await this.record(agent, {
            kind: 'message',
            label: `Message remis : ${line.slice(0, 80)}`,
          });
        }
        if (lines.length === 0) this.held.delete(id);
      }
    } finally {
      this.flushingHeld = false;
      this.noteForRestart();
    }
  }

  private get restartNotePath(): string {
    return path.join(this.workspace.statePath, 'reprise.json');
  }

  /**
   * Writes down, soon after each change, what a restart would lose: the agents in the middle of
   * a turn (working, or on a permission menu) and the messages kept for them.
   */
  private noteForRestart(): void {
    if (this.closed || this.restartNoteTimer) return;
    this.restartNoteTimer = setTimeout(() => {
      this.restartNoteTimer = undefined;
      void this.writeRestartNote().catch((err: unknown) =>
        console.error('[agents] note de reprise :', err),
      );
    }, 500);
    this.restartNoteTimer.unref?.();
  }

  private async writeRestartNote(): Promise<void> {
    const interrupted = [...this.agents.values()]
      .filter(({ info }) => {
        const { state, menu } = info.activity;
        if (info.sleep || info.starting) return false;
        return state === 'working' || (state === 'waiting' && Boolean(menu));
      })
      .map((a) => a.info.id);
    const note: RestartNote = { interrupted, held: Object.fromEntries(this.held) };
    await fs.writeFile(this.restartNotePath, JSON.stringify(note, null, 2));
  }

  /** What the last run left (see noteForRestart): kept messages back, interrupted agents known. */
  private async loadRestartNote(): Promise<void> {
    let note: Partial<RestartNote>;
    try {
      note = JSON.parse(await fs.readFile(this.restartNotePath, 'utf8')) as Partial<RestartNote>;
    } catch {
      return;
    }
    for (const id of note.interrupted ?? []) this.interruptedAtStart.add(id);
    for (const [id, lines] of Object.entries(note.held ?? {})) {
      if (Array.isArray(lines) && lines.length > 0) this.held.set(id, lines.slice(0, HELD_LIMIT));
    }
  }

  /**
   * The person said « oui » to a costly model (ADR-0069): an agent that gave up on a red build
   * goes up to it with fresh attempts, any other takes it as `setModel` does.
   */
  async approveModel(id: string, model: string): Promise<AgentInfo> {
    const agent = this.require(id);
    if (agent.info.feedback.gaveUp && redReport(agent.info)) {
      if (!(await this.escalate(agent, model))) {
        throw new HttpError(409, `${agent.info.name} n’a pas pu passer à ${model}`);
      }
      await this.sendBuildFeedback(agent);
      return snapshot(agent.info);
    }
    return (await this.setModel(id, model)).info;
  }

  /**
   * Changes the model of an agent's AI, in its start command. With `restart`, an idle Claude Code
   * is restarted at once on its conversation (`claude --continue --model`, as a wake after a
   * sleep): the model is then used now, for this session only. Typing `/model` instead would
   * also save the model as the default of every future Claude Code of the person. Any other
   * case takes the model at the next start.
   */
  async setModel(
    id: string,
    model: string,
    restart = true,
  ): Promise<{ live: boolean; info: AgentInfo }> {
    const agent = this.require(id);
    const name = String(model ?? '').trim();
    if (!MODEL_NAME.test(name)) throw new HttpError(400, `Nom de modèle invalide : ${name}`);
    const { command } = agent.info;
    if (!command || command.includes(FAKE_AGENT_SCRIPT)) {
      throw new HttpError(409, `${agent.info.name} n’a pas d’IA dont changer le modèle`);
    }
    agent.info.model = name;
    agent.info.command = withModel(command, name);
    const { terminalId, sleep, starting, activity, merge } = agent.info;
    // Only an AI at rest is restarted: stopping one at work or on a question would lose its turn.
    const canRestart =
      restart &&
      aiProgram(command) === 'claude' &&
      Boolean(terminalId) &&
      !sleep &&
      !starting &&
      !agent.resetting &&
      !merge.inProgress &&
      activity.state === 'idle';
    let live = false;
    if (canRestart) {
      await this.sleep(id);
      await this.wake(id);
      live = Boolean(agent.info.terminalId) && !agent.info.sleep;
    }
    await this.record(agent, {
      kind: 'message',
      label: live
        ? `Modèle changé : ${name} (IA relancée)`
        : `Modèle ${name} au prochain lancement`,
    });
    await this.save();
    this.emitAgent(agent);
    return { live, info: snapshot(agent.info) };
  }

  /**
   * Empties the context of an agent's AI between two tasks, so that it stops rereading a long
   * conversation at every answer: it writes its handoff (`.polyagent/passation.md`), its
   * session is cleared (`/clear`), then it gets its role file again, with the next task (or the
   * same one) and its handoff. Runs in the background; the timeline shows each step.
   */
  async reset(id: string, request: ResetRequest = {}, callerId?: string): Promise<AgentInfo> {
    const agent = this.require(id);
    const { command, activity } = agent.info;
    if (!command || command.includes(FAKE_AGENT_SCRIPT) || !agent.info.terminalId) {
      throw new HttpError(409, `${agent.info.name} n’a pas d’IA dont vider le contexte`);
    }
    if (agent.resetting) throw new HttpError(409, `Le contexte de ${agent.info.name} se vide déjà`);
    if (activity.state === 'waiting' && activity.menu) {
      throw new HttpError(409, `${agent.info.name} attend une réponse : répondez d’abord`);
    }
    const catalog = await this.catalog();
    const role = catalog.roles.find((r) => r.id === agent.info.role?.id);
    if (!role) throw new HttpError(409, `${agent.info.name} n’a pas de rôle à lui redonner`);
    const task = String(request.task ?? '').trim() || agent.info.task;
    const card = await this.nextCard(agent, request, callerId);
    // A new task or step must still fit the agent's team.
    if (String(request.task ?? '').trim() || request.step?.trim()) {
      const step = await this.checkTaskFits(agent, role, catalog, request.step);
      if (step) agent.info.step = step;
    }
    agent.resetting = true;
    void this.runReset(agent, role, task, Boolean(request.written), card)
      .catch(async (err: unknown) => {
        console.error('[agents] remise à zéro :', err);
        await this.record(agent, {
          kind: 'message',
          label: `Contexte non vidé : ${err instanceof Error ? err.message : String(err)}`,
        }).catch(() => {});
      })
      .finally(() => {
        agent.resetting = false;
      });
    return snapshot(agent.info);
  }

  private async runReset(
    agent: Agent,
    role: RoleInfo,
    task: string,
    written: boolean,
    card?: string,
  ): Promise<void> {
    const handoff = path.join(agent.worktree.path, HANDOFF_FILE);
    await this.workspace.ignoreInWorktrees(HANDOFF_FILE);
    const idleAfter = async (since: number, timeout: number) => {
      const deadline = Date.now() + timeout;
      const done = () =>
        agent.info.activity.state !== 'working' && agent.info.activity.since > since;
      while (this.agents.has(agent.info.id) && !done() && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return this.agents.has(agent.info.id) && done();
    };
    const timeout = this.options.handoffTimeoutMs ?? 600_000;
    if (written) {
      // A chef resetting itself: its tool call ends its turn first.
      await idleAfter(Date.now(), timeout);
    } else {
      await fs.rm(handoff, { force: true });
      const asked = Date.now();
      const line =
        `[Polyagent] Ton contexte va être vidé pour la suite. Écris d'abord ta passation dans ` +
        `${HANDOFF_FILE} : ce qui est fait, ce qui reste, ta branche, les pièges et décisions ` +
        `à garder. Ne commite rien d'autre, puis écris « Passation écrite ».`;
      if (!(await this.typeLine(agent, line))) throw new Error('aucune IA ne tourne');
      if (!(await idleAfter(asked, timeout))) throw new Error('passation pas finie à temps');
    }
    if (agent.info.activity.state === 'waiting' && agent.info.activity.menu) {
      throw new Error('une demande attend une réponse');
    }
    const text = await fs.readFile(handoff, 'utf8').catch(() => '');
    // Kept in its notebook: the next AI, whatever it is, finds it there (ADR-0068).
    if (text.trim()) await this.remember(agent, 'Passation', text.trim());
    const cleared = Date.now();
    if (!(await this.typeLine(agent, clearCommand(agent.info.command)))) {
      throw new Error('aucune IA ne tourne');
    }
    await this.record(agent, { kind: 'message', label: 'Contexte vidé' });
    // The agent file gets the task and the handoff; it is read again from an empty context.
    const file = path.join(agent.worktree.path, AGENT_FILE);
    const read = await fs.readFile(file, 'utf8').catch(() => '');
    // The step line follows the task: written again from the plan, as it is now.
    const current = read.replace(/\nÉtape du plan : `[^`]*`, [^\n]*\n/, '');
    const step = this.project.plan?.steps.find((s) => s.id === agent.info.step);
    const section = /\n## Ta tâche\n\n[\s\S]*?(?=\n(?:Étape du plan|## ))/;
    const handoffText = text.trim()
      ? `\n\n### Ta passation, écrite avant que ton contexte soit vidé\n\n${text.trim().slice(0, HANDOFF_LIMIT)}\n`
      : '\n';
    const stepText = step ? planStepText(step, role) : '';
    const next = `\n## Ta tâche\n\n${task || 'Attends tes instructions dans le terminal.'}${handoffText}${stepText}`;
    if (section.test(current))
      await fs.writeFile(
        file,
        current.replace(section, () => next),
      );
    agent.info.task = task;
    agent.info.resets = (agent.info.resets ?? 0) + 1;
    await this.save();
    this.emitAgent(agent);
    await this.brief(agent, role, task, cleared);
    if (!card || !this.agents.has(agent.info.id)) return;
    // From now on its work counts for this card, no longer for the ones before.
    agent.info.card = { id: card, since: Date.now() };
    await this.save();
    await this.board.attachAgent(card, agent.info.id);
    this.emitAgent(agent);
  }

  /**
   * The card of an agent's next task (ADR-0092): the one given, else the plan's for a step given;
   * undefined when it stays on its own. A chef that gives a new task to an agent whose card is over
   * must name one while cards are left to do: else that work moves no card on the board.
   */
  private async nextCard(
    agent: Agent,
    request: ResetRequest,
    callerId?: string,
  ): Promise<string | undefined> {
    const asked = String(request.card ?? '').trim();
    if (!asked && !String(request.task ?? '').trim()) return undefined;
    const { cards } = await this.board.state();
    if (asked) return openCard(cards, asked).id;
    if (request.step?.trim() && this.project.plan?.card) return this.project.plan.card;
    if (!callerId || agent.info.role?.leads) return undefined;
    const { id, card } = agent.info;
    const own = card
      ? cards.find((c) => c.id === card.id)
      : cards.filter((c) => c.agents.includes(id)).at(-1);
    if (own && own.column !== 'validation' && own.column !== 'done') return undefined;
    const left = cardsToDo(cards);
    if (!left) return undefined;
    throw new HttpError(
      409,
      `Donne la carte de cette tâche (carte : …) : le travail se fait carte par carte. Cartes à faire : ${left}.`,
    );
  }

  /**
   * Keeps an agent's request for the chef de projet, so that the person sees them all in its
   * terminal and answers through it: every permission menu, and the questions of the agents
   * without a chef d'équipe (a member asks its chef d'équipe first).
   */
  /** Something the person should hear (the page reads it aloud when she asked for that). */
  private announce(text: string, priority: AnnouncePriority, waiting?: AgentInfo): void {
    this.emit('announce', {
      text,
      priority,
      ...(waiting ? { agent: { id: waiting.id, name: waiting.name } } : {}),
    });
  }

  /** Who speaks in an announcement: « le chef de projet de Facturation », « l'agent Alice ». */
  private speaker(info: AgentInfo): string {
    return info.role?.leads === 'project'
      ? `Le chef de projet de ${this.project.name}`
      : `L’agent ${info.name}`;
  }

  private noteRequest(agent: Agent, state: ActivityState): void {
    const { id, role, parent } = agent.info;
    // The directeur's and the guide's own requests stay in their terminal, where the person is.
    // The chef de projet's own go up to the directeur, when there is one.
    if (role?.leads === 'direction' || role?.id === GUIDE_ROLE) return;
    if (state.state === 'idle') {
      this.requests.delete(id);
      this.told.delete(id);
    }
    if (state.state !== 'waiting') return;
    const team = parent ? this.agents.get(parent)?.info.role?.leads === 'team' : false;
    if (!state.menu && team) return;
    // A message typed to the agent and shown back is not a question of its own.
    if (!state.menu && echoesTyped(state.question, this.typed.get(id) ?? [])) return;
    const key = `${questionKey(state.question)}|${state.details ?? ''}`;
    if (this.told.get(id) === key) return;
    this.told.set(id, key);
    // The auto mode answers a permission without risk itself (ADR-0038); else it goes up.
    const command =
      this.project.auto && state.menu
        ? safeCommandOf(state.details, this.lightCommands)
        : undefined;
    if (command && /^yes\b/i.test(state.options?.[0] ?? '')) {
      void this.autoAnswer(agent, state, key, command).catch((err: unknown) => {
        console.error('[agents] validation automatique :', err);
        this.queueRequest(agent, state, key);
      });
      return;
    }
    this.queueRequest(agent, state, key);
  }

  /** The request goes up to the person, who is told. */
  private queueRequest(agent: Agent, state: ActivityState, key: string): void {
    this.requests.set(agent.info.id, { key, text: requestText(agent.info, state) });
    // Decided by the directeur (ADR-0085): the person is not called.
    if (this.decidedAlone(state)) return;
    this.announce(`${this.speaker(agent.info)} attend ta réponse.`, 'high', agent.info);
  }

  /**
   * Answers « yes, this once » (the first choice, never « don't ask again ») to a menu about a
   * command without risk, and writes it down for the person. Goes up to her instead when the menu
   * is no longer the one that was read.
   */
  private async autoAnswer(
    agent: Agent,
    state: ActivityState,
    key: string,
    command: string,
  ): Promise<void> {
    // The menu is drawn in pieces: look again before typing a key into it.
    await new Promise((resolve) => setTimeout(resolve, this.options.autoDelayMs ?? 400));
    const now = agent.info.activity;
    const same =
      now.state === 'waiting' &&
      now.menu &&
      now.cursor === undefined &&
      now.details === state.details;
    if (!this.project.auto || !same || !(await this.typeKeys(agent, '1'))) {
      this.queueRequest(agent, state, key);
      return;
    }
    const entry = { at: Date.now(), agent: agent.info.id, name: agent.info.name, command };
    this.setProject({ autoLog: [...(this.project.autoLog ?? []), entry].slice(-20) });
    await this.record(agent, { kind: 'message', label: `Validé automatiquement : ${command}` });
  }

  /**
   * The person turns the auto mode on or off (ADR-0038). Only a short list of commands that
   * read or check the project is answered; the rest goes to her as without it. Never saved: the
   * mode is off again after a restart.
   */
  setAuto(enabled: boolean): ProjectState {
    if (this.options.direction) throw new HttpError(409, 'L’onglet Direction n’a pas de mode auto');
    if (enabled === Boolean(this.project.auto)) return { ...this.project };
    this.setProject({ auto: enabled ? Date.now() : undefined });
    return { ...this.project };
  }

  /** Whether the directeur answers this request alone (ADR-0085). */
  private decidedAlone(state: Parameters<typeof reservedRequest>[0]): boolean {
    return (
      Boolean(this.project.autonomy) &&
      Boolean(this.options.upward?.()) &&
      !reservedRequest(state, this.lightCommands)
    );
  }

  /** A request for the directeur: to pass on to the person, or to decide (ADR-0085). */
  private requestFor(info: AgentInfo, state: ActivityState): string {
    const { projectId } = this.options;
    const autonomy = this.project.autonomy
      ? { reserved: reservedRequest(state, this.lightCommands) }
      : undefined;
    return requestText(info, state, projectId, this.project.name, autonomy);
  }

  /**
   * The person lets the directeur run the cards in place, or takes over again (ADR-0085). It
   * needs a directeur and a card left to do; or, with a goal and its end criteria, the directeur
   * creates its own cards (ADR-0089). Never saved: off again after a restart.
   */
  async setAutonomy(
    enabled: boolean,
    target?: { but?: unknown; criteres?: unknown },
    limit?: unknown,
  ): Promise<ProjectState> {
    if (this.options.direction) {
      throw new HttpError(409, 'L’onglet Direction n’a pas de mode autonomie');
    }
    if (enabled && this.project.autonomy && target) {
      throw new HttpError(409, 'L’autonomie est déjà activée : reprends la main d’abord');
    }
    if (enabled === Boolean(this.project.autonomy)) return { ...this.project };
    const goal = enabled && target ? goalOf(target) : undefined;
    const autonomyLimit = enabled && limit ? limitOf(limit) : undefined;
    if (!enabled) {
      this.setProject({
        autonomy: undefined,
        autonomyLimit: undefined,
        autonomyStopped: undefined,
      });
      this.options.onStall?.(
        `[Polyagent] Autonomie terminée sur ${this.projectLabel()} : la personne reprend la main. ` +
          `Présente-lui de nouveau chaque demande, sans décider à sa place.`,
      );
      return { ...this.project };
    }
    const director = this.options.directorStatus?.() ?? 'none';
    if (director === 'none') {
      throw new HttpError(409, 'Il faut un directeur : crée-le dans l’onglet Direction');
    }
    if (director === 'stopped') {
      throw new HttpError(
        409,
        'L’IA du directeur est arrêtée : relance-la dans l’onglet Direction',
      );
    }
    const left = await this.cardsLeft();
    if (left.length === 0 && !goal) {
      throw new HttpError(409, 'Il faut au moins une carte à faire sur le tableau de ce projet');
    }
    // It would stop at once.
    if (left.length === 0 && goal && (await this.allServed(goal))) {
      throw new HttpError(
        409,
        'Chaque critère de fin a déjà sa carte, faite ou à valider : regarde le résultat, ou change les critères',
      );
    }
    if (await this.options.budgetSpent?.()) {
      throw new HttpError(409, 'Le budget de jetons du jour est atteint');
    }
    this.autonomyWaves = { starts: [], furthest: new Map(), at: 0 };
    cardsAdvanced(this.autonomyWaves.furthest, (await this.board.state()).cards);
    this.autonomyTokens.clear();
    if (autonomyLimit?.unit === 'jetons') await this.autonomySpent();
    this.setProject({
      autonomy: Date.now(),
      autonomyGoal: goal,
      autonomyLimit,
      autonomyStopped: undefined,
    });
    if (goal) {
      this.options.onStall?.(
        `[Polyagent] Autonomie activée sur ${this.projectLabel()}, avec tes propres cartes. But : ` +
          `${goal.goal}. C'est fini quand : ${goal.criteria.map((c, i) => `${i + 1}. ${c}`).join(' ; ')}. ` +
          `Regarde le projet avec point_projet et sprint (${left.length} carte(s) déjà à faire), crée ` +
          `les cartes qui manquent avec creer_cartes_autonomie, chacune pour un critère de fin et ` +
          `avec ses critères d'acceptation, ${OPEN_CARDS_LIMIT} ouvertes au plus, puis demande au ` +
          `chef de projet de les suivre (message_chef). Réponds aux demandes avec decider_seul. ` +
          `Tu ne coches aucun critère : la personne constate la fin. Fusionner, pousser, ` +
          `supprimer, mettre en ligne, dépenser, clés, données personnelles et règles métier ` +
          `restent à la personne : présente-les-lui et avance sur le reste.`,
      );
      return { ...this.project };
    }
    this.options.onStall?.(
      `[Polyagent] Autonomie activée sur ${this.projectLabel()} : la personne te laisse mener les ` +
        `${left.length} carte(s) en place (${left
          .slice(0, 10)
          .map((c) => `${c.id} « ${clip(c.title, 60)} »`)
          .join(' ; ')}). Regarde le projet avec point_projet et sprint, demande à son chef de ` +
        `projet de les réaliser dans le bon ordre (message_chef), et réponds aux demandes avec ` +
        `decider_seul. N'ajoute aucune carte et ne change pas leur but. Fusionner, pousser, ` +
        `supprimer, mettre en ligne, dépenser, clés, données personnelles et règles métier ` +
        `restent à la personne : présente-les-lui et avance sur le reste.`,
    );
    return { ...this.project };
  }

  private projectLabel(): string {
    const { projectId } = this.options;
    return `${this.project.name ?? projectId ?? 'ce projet'} (projet ${projectId ?? ''})`;
  }

  /** The cards still to do: not done, nor waiting for the person's validation. */
  private async cardsLeft() {
    const { cards } = await this.board.state();
    return cards.filter((c) => c.column !== 'done' && c.column !== 'validation');
  }

  /** The autonomy stops by itself; the person and the directeur are told why. */
  private stopAutonomy(reason: string): void {
    if (!this.project.autonomy) return;
    this.setProject({ autonomy: undefined, autonomyLimit: undefined, autonomyStopped: reason });
    this.announce(`Autonomie arrêtée sur ${this.project.name} : ${reason}.`, 'high');
    this.options.onStall?.(
      `[Polyagent] Autonomie arrêtée sur ${this.projectLabel()} : ${reason}. Résume à la personne ce ` +
        `qui est fait, ce que tu as décidé et ce qui l'attend, puis ne décide plus rien seul.`,
    );
  }

  /**
   * Weighted tokens the agents of this project spent since the autonomy is on (ADR-0097). A removed
   * agent still counts; the directeur, shared by every project, does not.
   */
  private async autonomySpent(): Promise<number> {
    const { tokensOf } = this.options;
    if (!tokensOf) return 0;
    const paths = [...this.agents.values()].map((a) => a.info.worktreePath);
    let spent = 0;
    for (const worktree of new Set([...this.autonomyTokens.keys(), ...paths])) {
      const total = await tokensOf(worktree);
      // One made since then may take over the folder, and the old conversations, of another.
      if (!this.autonomyTokens.has(worktree)) this.autonomyTokens.set(worktree, total);
      spent += total - this.autonomyTokens.get(worktree)!;
    }
    return spent;
  }

  /** Stops the autonomy once nothing is left to do, its limit is reached or the day's budget spent. */
  async checkAutonomy(): Promise<void> {
    if (!this.project.autonomy) return;
    if (await this.options.budgetSpent?.()) {
      return this.stopAutonomy('budget de jetons du jour atteint');
    }
    const limit = this.project.autonomyLimit;
    if (limit?.unit === 'heures' && Date.now() - this.project.autonomy >= limit.value * 3_600_000) {
      return this.stopAutonomy('limite de durée atteinte');
    }
    if (limit?.unit === 'jetons' && (await this.autonomySpent()) >= limit.value) {
      return this.stopAutonomy('limite de jetons atteinte');
    }
    if ((await this.cardsLeft()).length > 0) return;
    const goal = this.project.autonomyGoal;
    if (!goal) {
      return this.stopAutonomy('toutes les cartes sont faites ou attendent ta validation');
    }
    if (await this.allServed(goal)) {
      this.stopAutonomy(
        'toutes les cartes sont faites ou attendent ta validation, et chaque critère de fin a sa carte ; à toi de dire si le but est atteint',
      );
    }
  }

  /**
   * Whether each end criterion has a card. One proposed to the person counts: what is left there
   * is hers.
   */
  private async allServed(goal: AutonomyGoal): Promise<boolean> {
    const { cards, draft } = await this.board.state();
    const served = new Set([...cards, ...(draft?.cards ?? [])].map((c) => c.director?.criterion));
    return cards.length > 0 && goal.criteria.every((c) => served.has(c));
  }

  /**
   * The directeur creates its own cards (ADR-0089), each for an end criterion and with its
   * acceptance criteria. What stays the person's is only proposed to her, in the draft.
   */
  async createAutonomyCards(
    directorId: string,
    input: unknown,
  ): Promise<{ created: BoardCard[]; proposed: DraftCard[] }> {
    await this.checkAutonomy();
    const goal = this.project.autonomyGoal;
    if (!this.project.autonomy || !goal) {
      throw new HttpError(
        409,
        'La personne ne t’a pas laissé créer des cartes sur ce projet : propose-les avec proposer_decoupage',
      );
    }
    if (!Array.isArray(input) || input.length === 0) {
      throw new HttpError(400, 'Il faut au moins une carte');
    }
    const cards = input.map((raw: unknown) => {
      const c = (raw ?? {}) as Record<string, unknown>;
      const name = `« ${clip(oneLine(c.title), 60)} »`;
      const end = goal.criteria[Number(c.end) - 1];
      if (!end) {
        throw new HttpError(
          400,
          `Carte ${name} : dis à quel critère de fin elle sert (critere_de_fin, son numéro). ` +
            goal.criteria.map((text, i) => `${i + 1}. ${text}`).join(' ; '),
        );
      }
      // Plain texts only: a check carried by a criterion would let its author tick it.
      const criteria = Array.isArray(c.criteria) ? c.criteria.map(oneLine).filter(Boolean) : [];
      if (criteria.length === 0) {
        throw new HttpError(400, `Carte ${name} : il faut des critères d’acceptation`);
      }
      return {
        title: oneLine(c.title),
        description: typeof c.description === 'string' ? c.description : undefined,
        criteria,
        team: c.team,
        priority: c.priority,
        difficulty: c.difficulty,
        criterion: end,
        reserved: reservedSubject(oneLine(c.title), oneLine(c.description), ...criteria),
      };
    });
    const waves = this.autonomyWaves;
    if (nextWave(waves.starts, waves.at, Date.now()) === 'stuck') {
      this.stopAutonomy('deux vagues de cartes de suite sans qu’aucune carte avance');
      throw new HttpError(409, `Autonomie arrêtée : ${this.project.autonomyStopped}`);
    }
    const result = await this.board.createByDirector(cards, OPEN_CARDS_LIMIT);
    const now = Date.now();
    if (result.created.length > 0 && nextWave(waves.starts, waves.at, now) === 'new') {
      waves.starts.push(now);
    }
    const titles = (list: { title: string }[]) => list.map((c) => `« ${c.title} »`).join(', ');
    const { created, proposed } = result;
    this.setProject({
      autonomyLog: await this.autonomyJournal.add({
        at: now,
        agent: directorId,
        name: 'Directeur',
        question: 'Quelles cartes pour atteindre le but ?',
        answer:
          proposed.length === 0
            ? `Créées : ${titles(created)}`
            : created.length === 0
              ? `Proposées, à toi de choisir : ${titles(proposed)}`
              : `Créées : ${titles(created)}. Proposées, à toi de choisir : ${titles(proposed)}`,
        reason: [...new Set(cards.map((c) => c.criterion))].join(' ; '),
      }),
    });
    if (proposed.length > 0) {
      this.announce(
        `Le directeur propose ${proposed.length} carte(s) qui te reviennent pour ${this.project.name}, à voir dans le tableau.`,
        'normal',
      );
    }
    return result;
  }

  /**
   * The directeur answers an agent alone (ADR-0085): written down with its reason, then typed to
   * the agent. Refused for what stays the person's, whatever the directeur was told.
   */
  async decideAlone(
    id: string,
    input: { question?: unknown; reponse?: unknown; raison?: unknown },
  ): Promise<{ held?: string }> {
    if (!this.project.autonomy) {
      throw new HttpError(
        409,
        `L’autonomie n’est pas activée sur ce projet : présente la demande à la personne`,
      );
    }
    const agent = this.require(id);
    const answer = oneLine(input.reponse);
    const reason = oneLine(input.raison).slice(0, 300);
    if (!answer || !reason) throw new HttpError(400, 'Il faut une réponse et sa raison');
    await this.checkAutonomy();
    if (!this.project.autonomy) {
      throw new HttpError(409, `L’autonomie vient de s’arrêter : ${this.project.autonomyStopped}`);
    }
    const state = agent.activity.openMenu ?? agent.info.activity;
    const waiting = state.state === 'waiting';
    const asked = this.questions.openFor(id)?.text;
    // The chef de projet may also ask for a decision in a report: the question is then given.
    const lead = agent.info.role?.leads === 'project';
    const given = lead ? oneLine(input.question) : '';
    const question = (waiting && state.question) || asked || given;
    if (!question) {
      throw new HttpError(
        409,
        lead
          ? 'Dis à quelle question tu réponds (question)'
          : `${agent.info.name} n’attend plus de réponse`,
      );
    }
    const no = /^(non|no|n)$/i.test(answer);
    const reserved =
      (waiting ? reservedRequest(state, this.lightCommands) : undefined) ??
      reservedSubject(asked, given, answer);
    // Refusing a permission is always allowed: nothing is done.
    if (reserved && !(waiting && state.menu && no && state.cursor === undefined)) {
      throw new HttpError(
        403,
        `Réservé à la personne (${reserved}) : présente-lui la demande, puis transmets sa réponse avec repondre_agent. Avance sur le reste en attendant.`,
      );
    }
    if (waiting && state.menu && !no) {
      const permission = /^(yes|oui)\b/i.test(state.options?.[0] ?? '');
      const yes = /^(oui|yes|o|y|ok|1)$/i.test(answer);
      const choice = /^[1-9]$/.test(answer) && Number(answer) <= (state.options?.length ?? 0);
      // « Don't ask again » would allow the next ones unread.
      if (permission ? !yes : !choice) {
        throw new HttpError(
          400,
          permission ? 'Réponds « oui » ou « non »' : 'Réponds par le numéro d’un choix du menu',
        );
      }
    }
    const same = (this.project.autonomyLog ?? []).filter(
      (d) =>
        d.agent === id &&
        d.at >= this.project.autonomy! &&
        questionKey(d.question) === questionKey(question),
    );
    // A permission to check the project comes back at each change: that is no circle.
    if (!state.menu && same.length >= SAME_QUESTION_LIMIT) {
      this.stopAutonomy(`${agent.info.name} repose la même question malgré les réponses`);
      throw new HttpError(
        409,
        `Même question déjà tranchée ${same.length} fois : autonomie arrêtée`,
      );
    }
    const sent = await this.message(
      id,
      waiting && state.menu ? answer : `[Directeur, en autonomie] ${answer}`,
    );
    const entry = {
      at: Date.now(),
      agent: id,
      name: agent.info.name,
      question: clip(oneLine(question), 300),
      answer: clip(answer, 300),
      reason,
    };
    this.setProject({ autonomyLog: await this.autonomyJournal.add(entry) });
    await this.record(agent, {
      kind: 'message',
      label: `Décidé par le directeur : ${clip(answer, 60)} (${clip(reason, 80)})`,
    });
    return sent.held ? { held: sent.held } : {};
  }

  /** In autonomy the cards in place are the contract: no agent adds one or rewrites it. */
  refuseInAutonomy(): void {
    if (!this.project.autonomy) return;
    throw new HttpError(
      403,
      'En autonomie, les cartes en place ne changent pas : propose l’ajout avec proposer_decoupage, la personne choisira à son retour',
    );
  }

  /**
   * Types the pending requests into the terminal of the directeur, when the Direction tab has
   * one ready, otherwise of the chef de projet, once its AI runs and is not itself waiting on a
   * menu (the text would land in it). A request already answered is dropped.
   */
  async relayRequests(): Promise<void> {
    void this.flushHeld().catch((err: unknown) => console.error('[agents] messages gardés :', err));
    void this.relayQuestions().catch((err: unknown) => console.error('[agents] questions :', err));
    if (this.telling || this.requests.size === 0) return;
    const up = this.options.upward?.();
    const chef = [...this.agents.values()].find((a) => a.info.role?.leads === 'project');
    const chefReady = chef && !chef.info.starting && chef.info.activity.state !== 'waiting';
    if (!up && !chefReady) return;
    this.telling = true;
    try {
      for (const [id, request] of [...this.requests]) {
        const agent = this.agents.get(id);
        const { activity } = agent?.info ?? {};
        if (!agent || activity?.state !== 'waiting') {
          this.requests.delete(id);
          continue;
        }
        if (`${questionKey(activity.question)}|${activity.details ?? ''}` !== request.key) continue;
        // Without a directeur, the chef de projet's own requests stay in its terminal.
        if (!up && agent === chef) continue;
        const told = up
          ? await up(this.requestFor(agent.info, activity))
          : await this.typeLine(chef!, request.text);
        if (!told) return;
        this.requests.delete(id);
        await this.record(agent, {
          kind: 'message',
          label: up ? 'Demande remontée au directeur' : 'Demande remontée au chef de projet',
        });
        // Let the Enter of this line go before the next one.
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    } finally {
      this.telling = false;
    }
  }

  /**
   * A question an agent asks on purpose (`poser_question`): kept on disk, then typed into the
   * terminal of its chef d'équipe, else of the directeur (or the chef de projet), as soon as
   * that terminal is free. It stays open, and shown on the agent, until the agent is answered.
   */
  async ask(
    id: string,
    text: string,
    proposal: { defaut?: unknown; raison?: unknown } = {},
  ): Promise<{ id: string; delivered: boolean; defaut?: string; refusedDefault?: string }> {
    const agent = this.require(id);
    const clean = String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) throw new HttpError(400, 'Question vide');
    if (clean.length > FEEDBACK_LIMIT) {
      throw new HttpError(
        400,
        `Question trop longue (${clean.length} caractères, ${FEEDBACK_LIMIT} au plus) : raccourcis-la, le détail va dans un fichier du dépôt dont tu donnes le chemin.`,
      );
    }
    const { defaut, refusedDefault } = proposalOf(clean, proposal.defaut);
    const raison = defaut ? oneLine(proposal.raison).slice(0, 300) || undefined : undefined;
    const question = await this.questions.add(id, clean, Date.now(), undefined, {
      defaut,
      raison,
    });
    this.syncAsk(agent);
    // A member's question goes to its chef d'équipe first: the person hears it if it comes up.
    if (
      this.agents.get(agent.info.parent ?? '')?.info.role?.leads !== 'team' &&
      !this.decidedAlone({ question: clean, menu: false })
    ) {
      this.announce(`${this.speaker(agent.info)} te pose une question.`, 'high', agent.info);
    }
    await this.record(agent, { kind: 'message', label: `Question posée : ${clean.slice(0, 80)}` });
    await this.relayQuestions();
    return {
      id: question.id,
      delivered: Boolean(this.questions.openFor(id)?.deliveredAt),
      ...(defaut ? { defaut } : {}),
      ...(refusedDefault ? { refusedDefault } : {}),
    };
  }

  /**
   * The person accepts the answer an agent proposed to its question (ADR-0046): it is typed to
   * the agent as her answer. Refused when the question was answered meanwhile or has none.
   */
  async acceptDefault(id: string, questionId: string): Promise<string> {
    const agent = this.require(id);
    const question = this.questions.openFor(id);
    if (!question || question.id !== questionId) {
      throw new HttpError(409, `La question de ${agent.info.name} a déjà eu sa réponse`);
    }
    if (!question.defaut) throw new HttpError(409, 'Cette question n’a pas de réponse proposée');
    await this.message(id, `Réponse de la personne : ${question.defaut}`);
    return question.defaut;
  }

  /** Shows on the agent the question it still waits an answer to. */
  private syncAsk(agent: Agent): void {
    const question = this.questions.openFor(agent.info.id);
    const before = JSON.stringify(agent.info.ask);
    const held = question && !question.deliveredAt ? this.heldBecause(agent) : undefined;
    agent.info.ask = question && {
      id: question.id,
      text: question.text,
      since: question.createdAt,
      delivered: Boolean(question.deliveredAt),
      reminded: Boolean(question.remindedAt),
      ...(held ? { held } : {}),
      ...(question.defaut ? { defaut: question.defaut } : {}),
      ...(question.raison ? { raison: question.raison } : {}),
    };
    if (JSON.stringify(agent.info.ask) !== before) this.emitAgent(agent);
  }

  /** Who a question that is not told yet waits for, for the person who looks at the agent. */
  private heldBecause(agent: Agent): string | undefined {
    const parent = agent.info.parent ? this.agents.get(agent.info.parent) : undefined;
    if (parent?.info.role?.leads === 'team') {
      if (parent.info.startError) return `l’IA de ${parent.info.name} est arrêtée : relance-la`;
      if (parent.info.starting) return `${parent.info.name} démarre`;
      if (parent.info.activity.state === 'waiting') return `${parent.info.name} attend une réponse`;
      return undefined;
    }
    switch (this.options.directorStatus?.()) {
      case 'none':
        return 'il n’y a pas de directeur dans l’onglet Direction';
      case 'starting':
        return 'le directeur démarre';
      case 'stopped':
        return 'l’IA du directeur est arrêtée : relance-la dans l’onglet Direction';
      case 'waiting':
        return 'le directeur attend ta réponse à sa propre question : réponds-lui dans l’onglet Direction';
      default:
        return undefined;
    }
  }

  /** Types the questions not delivered yet, each to the one who answers, when it is free. */
  async relayQuestions(): Promise<void> {
    if (this.relayingQuestions) return;
    this.relayingQuestions = true;
    try {
      for (const question of this.questions.open().filter((q) => !q.deliveredAt)) {
        const agent = this.agents.get(question.agent);
        if (!agent) continue;
        if (question.kind === 'rapport') {
          if (!(await this.deliverReport(agent, question))) continue;
          await this.questions.close(question.id);
          await this.record(agent, { kind: 'message', label: 'Compte rendu remis au chef' });
          await new Promise((resolve) => setTimeout(resolve, 400));
          continue;
        }
        const told = await this.deliverQuestion(agent, question);
        if (!told) {
          // Said on the agent while it waits: the person knows who holds the question up.
          this.syncAsk(agent);
          continue;
        }
        await this.questions.markDelivered(question.id);
        this.syncAsk(agent);
        await this.record(agent, { kind: 'message', label: 'Question remise' });
        // Let the Enter of this line go before the next one.
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    } finally {
      this.relayingQuestions = false;
    }
  }

  /** Types a question to the one who answers it. Answers whether it was told. */
  private async deliverQuestion(
    agent: Agent,
    question: Question,
    reminder = false,
  ): Promise<boolean> {
    const state: ActivityState = {
      state: 'waiting',
      since: question.createdAt,
      question: question.text,
      menu: false,
    };
    const parent = agent.info.parent ? this.agents.get(agent.info.parent) : undefined;
    let told = false;
    if (parent?.info.role?.leads === 'team') {
      const lead = this.free((a) => a === parent);
      if (lead) {
        told = await this.typeLine(
          lead,
          `[Polyagent] ${reminder ? 'RAPPEL, toujours sans réponse · ' : ''}${agent.info.name} (${agent.info.role?.name ?? 'agent'}, identifiant ${agent.info.id}) te pose une question : « ${question.text} ». ` +
            `Réponds-lui avec message_agent si c'est dans ton rôle, sinon remonte-la.`,
        );
      }
    } else {
      const up = this.options.upward?.();
      const chef = [...this.agents.values()].find((a) => a.info.role?.leads === 'project');
      if (up) {
        told = await up(this.requestFor(agent.info, state));
      } else if (chef && chef !== agent && this.free((a) => a === chef)) {
        told = await this.typeLine(chef, requestText(agent.info, state));
      }
    }
    return told;
  }

  /** The chef of an agent: the one that created it, else the chef de projet. */
  private chefOf(agent: Agent): Agent | undefined {
    const parent = agent.info.parent ? this.agents.get(agent.info.parent) : undefined;
    if (parent) return parent;
    return [...this.agents.values()].find((a) => a !== agent && a.info.role?.leads === 'project');
  }

  /** Types a report of an agent into its chef's terminal, when the chef is free. */
  private async deliverReport(agent: Agent, report: Question): Promise<boolean> {
    const chef = this.chefOf(agent);
    const lead = chef && this.free((a) => a === chef);
    if (!lead) return false;
    return this.typeLine(
      lead,
      `[Polyagent] ${agent.info.name} (${agent.info.role?.name ?? 'agent'}, identifiant ${agent.info.id}) te rend compte : « ${report.text} ». ` +
        (chef.info.role?.leads === 'team'
          ? `S'il annonce un blocage, une erreur ou un travail hors de ton équipe, transmets-le au chef de projet avec message_agent avant de passer à la suite ; sinon réponds-lui avec message_agent ou passe à la suite.`
          : `Tu peux lui répondre avec message_agent ou passer à la suite.`),
    );
  }

  /**
   * The same report sent again and again means its chef does nothing with it: from the third,
   * the chef de projet (the directeur when the chef de projet is the chef) is told, once. Told
   * again by the next repeat when it could not be told, for instance because it was busy.
   */
  private async noteRepeatedReport(agent: Agent, text: string): Promise<void> {
    const last = agent.lastReport;
    const again = last && last.text === text && Date.now() - last.at < REPEAT_REPORT_MS;
    const seen = {
      text,
      at: Date.now(),
      count: again ? last.count + 1 : 1,
      warned: again ? last.warned : false,
    };
    agent.lastReport = seen;
    if (seen.count < 3 || seen.warned) return;
    const chef = this.chefOf(agent);
    const projectChef = [...this.agents.values()].find((a) => a.info.role?.leads === 'project');
    const line =
      `[Polyagent] ${agent.info.name} (${agent.info.role?.name ?? 'agent'}, identifiant ${agent.info.id}) ` +
      `a envoyé ${seen.count} fois le même compte rendu à ${chef?.info.name ?? 'son chef'} sans effet : « ${clip(text, 300)} ». ` +
      `Regarde ce qui bloque et réponds-lui avec message_agent.`;
    if (projectChef && projectChef !== chef) {
      seen.warned =
        Boolean(this.free((a) => a === projectChef)) && (await this.typeLine(projectChef, line));
    } else {
      seen.warned = Boolean(await this.options.upward?.()?.(line));
    }
  }

  /**
   * An agent without chef's tools reports to its chef (`rendre_compte_chef`): kept on disk,
   * then typed into the chef's terminal as soon as it is free. Nothing else tells a chef that
   * a member has finished.
   */
  /** A note an agent writes into the project's memory (`noter`, ADR-0068). */
  async noteMemory(
    id: string,
    request: { type?: unknown; titre?: unknown; texte?: unknown },
  ): Promise<{ file: string; path: string }> {
    const agent = this.require(id);
    const kind = String(request.type ?? 'agent') as MemoryKind;
    try {
      const file = await this.memory.note({
        agent: agent.info.id,
        kind,
        title: request.titre === undefined ? undefined : String(request.titre),
        text: String(request.texte ?? ''),
        ai: aiProgram(agent.info.command),
      });
      return { file, path: path.join(this.memory.dir, file) };
    } catch (err) {
      if (err instanceof MemoryError) throw new HttpError(400, err.message);
      throw err;
    }
  }

  /** The project's memory, read by an agent: the list of notes, or one of them. */
  async readMemory(file?: string): Promise<{ text: string }> {
    try {
      return { text: await this.memory.read(file) };
    } catch (err) {
      if (err instanceof MemoryError) throw new HttpError(404, err.message);
      throw err;
    }
  }

  /** Adds what an agent reported or handed over to its notebook; never stops the caller. */
  private async remember(agent: Agent, label: string, text: string): Promise<void> {
    const body = `**${label}** : ${text}`;
    await this.memory
      .note({
        agent: agent.info.id,
        kind: 'agent',
        text: body.length > NOTE_LIMIT ? `${body.slice(0, NOTE_LIMIT - 1)}…` : body,
        ai: aiProgram(agent.info.command),
      })
      .catch((err: unknown) => console.error('[mémoire] :', err));
  }

  async reportToChef(
    id: string,
    text: string,
  ): Promise<{ id: string; delivered: boolean; undecided?: boolean }> {
    const agent = this.require(id);
    const clean = String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) throw new HttpError(400, 'Compte rendu vide');
    if (clean.length > FEEDBACK_LIMIT) {
      throw new HttpError(
        400,
        `Compte rendu trop long (${clean.length} caractères, ${FEEDBACK_LIMIT} au plus) : raccourcis-le, le détail va dans un fichier du dépôt dont tu donnes le chemin.`,
      );
    }
    if (!this.chefOf(agent)) {
      throw new HttpError(
        409,
        'Pas de chef à qui rendre compte : écris-le ici, la personne le lit.',
      );
    }
    agent.reportedToChefAt = Date.now();
    agent.silentNudgedAt = undefined;
    await this.taskDone(agent);
    this.announce(`${this.speaker(agent.info)} a rendu compte de son travail.`, 'low');
    await this.noteRepeatedReport(agent, clean);
    const report = await this.questions.add(id, clean, Date.now(), 'rapport');
    await this.remember(agent, 'Compte rendu au chef', clean);
    await this.record(agent, {
      kind: 'message',
      label: `Compte rendu au chef : ${clean.slice(0, 80)}`,
    });
    await this.relayQuestions();
    const team = agent.info.role?.team;
    const undecided =
      team &&
      (await this.metierOf(agent.info.role)) === 'ecrit' &&
      !(await readDecisions(agent.info.worktreePath)).some((d) => ofTeam(d, team));
    return {
      id: report.id,
      delivered: !this.questions.open().some((q) => q.id === report.id),
      ...(undecided ? { undecided } : {}),
    };
  }

  /**
   * Types again, once, a question that was delivered but is still not answered after
   * QUESTION_REMINDER_MS, and shows it as late on the agent.
   */
  async remindQuestions(now = Date.now()): Promise<void> {
    for (const question of this.questions.open()) {
      const agent = this.agents.get(question.agent);
      if (!agent || question.kind === 'rapport') continue;
      const late =
        Boolean(question.deliveredAt) && now - question.deliveredAt! >= QUESTION_REMINDER_MS;
      if (!late || question.remindedAt) continue;
      if (await this.deliverQuestion(agent, question, true)) {
        await this.questions.markReminded(question.id, now);
        await this.record(agent, { kind: 'message', label: 'Question rappelée' });
      }
      this.syncAsk(agent);
    }
  }

  /**
   * A member whose AI worked, then stayed idle for SILENT_MEMBER_MS without reporting to its
   * chef or asking anything, is told once to report: nothing else tells the chef it finished.
   */
  async remindSilentMembers(now = Date.now()): Promise<void> {
    for (const agent of [...this.agents.values()]) {
      const { role, starting, sleep, activity, id } = agent.info;
      if (!role || role.leads || starting || sleep || activity.state !== 'idle') continue;
      if (agent.silentNudgedAt || !agent.workStartedAt || !this.chefOf(agent)) continue;
      if (now - activity.since < SILENT_MEMBER_MS) continue;
      if ((agent.reportedToChefAt ?? 0) >= agent.workStartedAt) continue;
      if (this.questions.open().some((q) => q.agent === id)) continue;
      const minutes = Math.round((now - activity.since) / 60_000);
      const sent = await this.typeLine(
        agent,
        `[Polyagent] Tu es inactif depuis ${minutes} min et ton chef n'a reçu aucun compte rendu. ` +
          `Si ton travail est fini, appelle rendre_compte_chef (ce que tu as fait, et la branche). ` +
          `Si tu attends une décision, appelle poser_question.`,
      );
      if (sent) {
        agent.silentNudgedAt = now;
        await this.record(agent, { kind: 'message', label: 'Compte rendu au chef demandé' });
      }
    }
  }

  /** The directeur of the Direction tab, when it can be told something now. */
  private director(): Agent | undefined {
    return this.free((a) => a.info.role?.leads === 'direction');
  }

  /** The agent found, when it can be told something now (started, its AI running, not waiting). */
  private free(match: (agent: Agent) => boolean): Agent | undefined {
    const agent = [...this.agents.values()].find(match);
    const { starting, startError, activity } = agent?.info ?? {};
    return agent && !starting && !startError && activity?.state !== 'waiting' ? agent : undefined;
  }

  /**
   * Types a line into the terminal of the agent with this role (the directeur financier's
   * budget alert), when it is free. Answers whether it was told.
   */
  async tellRole(roleId: string, text: string): Promise<boolean> {
    const agent = this.free((a) => a.info.role?.id === roleId);
    return Boolean(agent && (await this.typeLine(agent, clip(text, FEEDBACK_LIMIT))));
  }

  /**
   * Refuses a new task or step that does not fit the agent: its role must still be in a team
   * chosen for the project, and the step of the plan it works on (the one asked for, else its
   * own) must be its team's. Returns the step asked for, when there is one.
   */
  private async checkTaskFits(
    agent: Agent,
    role: RoleInfo,
    catalog: Catalog,
    asked?: string,
  ): Promise<string | undefined> {
    const { name } = agent.info;
    const wanted = asked?.trim() || undefined;
    const step = this.project.plan?.steps.find((s) => s.id === (wanted ?? agent.info.step));
    if (wanted && !step) {
      const steps = this.project.plan?.steps.map((s) => s.id).join(', ');
      throw new HttpError(
        400,
        steps
          ? `Étape inconnue : ${wanted}. Étapes du plan : ${steps}.`
          : `Étape inconnue : ${wanted}. Publie d’abord le plan avec publier_plan.`,
      );
    }
    // The Direction tab and the guide work for no team of the project.
    if (role.tools && role.tools !== 'polyagent') return wanted;
    const team = agentRole(role, catalog).team;
    if (!team) return wanted;
    if (!(await this.selectedTeams(catalog)).includes(team.id)) {
      throw new HttpError(
        409,
        `${team.name} n’est plus choisie pour ce projet : ${name} (${role.name}) ne reçoit pas de nouvelle tâche.`,
      );
    }
    if (step?.team && step.team !== team.id) {
      throw new HttpError(
        409,
        `L’étape ${step.id} (${step.title}) est celle de l’équipe ${step.team}, mais ${name} est ${role.name} de l’équipe ${team.name} (${team.id}). Donne cette tâche à un agent de l’équipe ${step.team}.`,
      );
    }
    return wanted;
  }

  /**
   * Refuses a reset asked by an agent (a chef's tools) that is not its own, nor of an agent it
   * created, nor in its project for the chef de projet.
   */
  /** A chef changes the AI of itself or the agents it leads; the chef de projet, of any. */
  checkSwitch(callerId: string, targetId: string): void {
    const caller = this.require(callerId).info;
    const target = this.require(targetId).info;
    const allowed =
      caller.role?.leads &&
      (callerId === targetId || target.parent === callerId || caller.role.leads === 'project');
    if (!allowed) throw new HttpError(403, `${caller.name} ne change pas l’IA de ${target.name}`);
  }

  checkReset(callerId: string, targetId: string): void {
    const caller = this.require(callerId).info;
    const target = this.require(targetId).info;
    const allowed =
      caller.role?.leads &&
      (callerId === targetId || target.parent === callerId || caller.role.leads === 'project');
    if (!allowed) {
      throw new HttpError(403, `${caller.name} ne vide pas le contexte de ${target.name}`);
    }
  }

  /**
   * Closes (removes) an agent whose work is finished: merged, nothing left, at rest. Asked by a
   * chef's tools (`callerId`), it is one of its own, or any for the chef de projet; the directeur
   * calls without `callerId`. Never an agent with unmerged work, a chef, or one with a question.
   */
  async closeFinished(targetId: string, callerId?: string): Promise<{ closed: string }> {
    const target = this.require(targetId).info;
    if (callerId) {
      const caller = this.require(callerId).info;
      const allowed =
        caller.role?.leads &&
        callerId !== targetId &&
        (target.parent === callerId || caller.role.leads === 'project');
      if (!allowed) throw new HttpError(403, `${caller.name} ne ferme pas ${target.name}`);
    }
    if (finishedAgents([target]).length === 0) {
      throw new HttpError(
        409,
        `${target.name} n'est pas fini : il faut que sa branche soit fusionnée, sans commit ni ` +
          `fichier modifié en attente, qu'il soit au repos et sans question, et que ce ne soit pas un chef.`,
      );
    }
    await this.remove(targetId);
    return { closed: target.name };
  }

  /** Whether the directeur of this tab can be told something now. */
  directorReady(): boolean {
    return Boolean(this.director());
  }

  /** Where the directeur of this tab stands: absent, starting, stopped, waiting, or ready. */
  directorStatus(): DirectorStatus {
    const lead = [...this.agents.values()].find((a) => a.info.role?.leads === 'direction');
    if (!lead) return 'none';
    if (lead.info.startError) return 'stopped';
    // Waiting comes first: a question at start (trust the folder?) is the person's to answer.
    if (lead.info.activity.state === 'waiting') return 'waiting';
    return lead.info.starting ? 'starting' : 'ready';
  }

  /**
   * Types a line into the directeur's terminal (a request, a report of a chef de projet).
   * Lines from several projects go one after the other, never mixed.
   */
  tellDirector(text: string): Promise<boolean> {
    const told = this.directorQueue.then(async () => {
      const lead = this.director();
      if (!lead || !(await this.typeLine(lead, text))) return false;
      // Let the Enter of this line go before the next one.
      await new Promise((resolve) => setTimeout(resolve, 400));
      return true;
    });
    this.directorQueue = told.catch(() => false);
    return told;
  }

  async diff(id: string): Promise<DiffResponse> {
    return this.workspace.diff(this.require(id).worktree.path);
  }

  /** Architecture graph of the agent's worktree, with a build status per node. */
  async graph(id: string): Promise<GraphResponse> {
    const agent = this.require(id);
    return buildGraph({
      root: this.appPath(agent),
      buildSources: agent.build.state.run > 0 ? agent.build.stageDir : undefined,
      build: agent.build.state,
      changedFromBase: await this.changedInApp(agent),
    });
  }

  /**
   * Overview of the project: the base branch, the files each agent adds or changes and the
   * files the plan announces.
   */
  /** The business decisions of the project, on its base branch and its agents' (ADR-0052). */
  async metier(): Promise<MetierState> {
    const branches = await Promise.all(
      [...this.agents.values()].map(async ({ info }) => ({
        agent: info.id,
        decisions: await readDecisions(info.worktreePath),
      })),
    );
    return {
      decisions: projectDecisions(await readDecisions(this.workspace.projectPath), branches),
    };
  }

  private presentingDecisions = false;

  /**
   * The decisions the person has not seen go to the directeur, or the chef de projet without one
   * (ADR-0081), together and once the agents writing them are at rest. Each is told once.
   */
  async presentDecisions(): Promise<void> {
    if (this.presentingDecisions || this.options.direction) return;
    this.presentingDecisions = true;
    try {
      const pending = (await this.metier()).decisions.filter(toDecide);
      if (pending.length === 0) return;
      const file = path.join(this.workspace.statePath, 'decisions-presentees.json');
      let told: string[] = [];
      try {
        told = JSON.parse(await fs.readFile(file, 'utf8')) as string[];
      } catch {
        // None told yet.
      }
      const key = (d: MetierDecision) => `${d.id} ${d.title}`;
      const fresh = pending.filter((d) => !told.includes(key(d)));
      if (fresh.length === 0) return;
      if (fresh.some((d) => this.agents.get(d.agent ?? '')?.info.activity.state === 'working')) {
        return;
      }
      const some = fresh.slice(0, 8);
      const up = this.options.upward?.();
      const line =
        `[Polyagent${up ? ` · ${this.project.name} (projet ${this.options.projectId})` : ''}] ` +
        `${some.length > 1 ? `${some.length} règles métier attendent` : 'Une règle métier attend'} l'accord de la personne : ` +
        some
          .map(
            (d) =>
              `${d.id} « ${clip(d.title, 200)} » (équipe ${d.team ?? '?'}, ${d.sourced ? `source : ${clip(d.source ?? '', 150)}` : 'SANS SOURCE'})`,
          )
          .join(' ; ') +
        `. Présente-les-lui simplement, puis enregistre sa réponse à chacune avec trancher_decision. Ne décide jamais à sa place.`;
      let sent = false;
      if (up) {
        sent = await up(line);
      } else if ((this.options.directorStatus?.() ?? 'none') === 'none') {
        const chef = this.free((a) => a.info.role?.leads === 'project');
        sent = Boolean(chef) && (await this.typeLine(chef!, line));
      }
      if (sent) await fs.writeFile(file, JSON.stringify([...told, ...some.map(key)], null, 2));
    } finally {
      this.presentingDecisions = false;
    }
  }

  /** The part of a role's team in the business reference (ADR-0052). */
  private async metierOf(role: { id: string } | undefined): Promise<TeamInfo['metier']> {
    if (!role) return undefined;
    return (await this.catalog()).teams.find((t) => t.roles.includes(role.id) || t.lead === role.id)
      ?.metier;
  }

  /** One decision at a time: two agents never take the same number. */
  private deciding: Promise<unknown> = Promise.resolve();

  /**
   * A business team records a decision (`enregistrer_decision`, ADR-0080): written on its
   * branch in `decisions.md`, with the next number of the project and « à valider ».
   */
  recordDecision(
    id: string,
    input: { titre?: unknown; source?: unknown; detail?: unknown },
  ): Promise<{ id: string }> {
    const record = async () => {
      const agent = this.require(id);
      const team = agent.info.role?.team;
      if (!team || (await this.metierOf(agent.info.role)) !== 'ecrit') {
        throw new HttpError(403, 'Seule une équipe métier enregistre une décision');
      }
      const known = (await this.metier()).decisions.map((d) => Number(d.id.slice(2)));
      const file = path.join(agent.info.worktreePath, DECISIONS_FILE);
      const before = await fs.readFile(file, 'utf8').catch((err: NodeJS.ErrnoException) => {
        if (err.code === 'ENOENT') return '';
        throw err;
      });
      let added: { id: string; markdown: string };
      try {
        added = appendDecision(before, Math.max(0, ...known) + 1, { ...input, team: team.id });
      } catch (err) {
        throw new HttpError(400, (err as Error).message);
      }
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, added.markdown);
      return { id: added.id };
    };
    const result = this.deciding.then(record);
    this.deciding = result.catch(() => {});
    return result;
  }

  /**
   * The person validates or refuses a business decision (ADR-0052): its status is rewritten in
   * `decisions.md`, on the agent's branch when it is still there, otherwise on the base branch
   * by a commit of that file alone. A refusal goes, with its reason, to the coach de compétences
   * of the project, or is kept until there is one.
   */
  async decide(
    id: string,
    action: unknown,
    note?: unknown,
    by?: string,
  ): Promise<{ status: 'validée' | 'refusée'; coach?: 'envoyé' | 'gardé' }> {
    // The person's answer comes from the directeur or the chef de projet, no other agent.
    if (by && this.require(by).info.role?.leads !== 'project') {
      throw new HttpError(403, 'Seul le chef de projet transmet la réponse de la personne');
    }
    if (action !== 'valider' && action !== 'refuser') {
      throw new HttpError(400, 'Action : valider ou refuser');
    }
    const reason = String(note ?? '')
      .trim()
      .slice(0, 1000);
    if (action === 'refuser' && !reason) throw new HttpError(400, 'Dites pourquoi vous refusez');
    const decision = (await this.metier()).decisions.find((d) => d.id === id.toUpperCase());
    if (!decision) throw new HttpError(404, `Décision introuvable : ${id}`);
    const status = action === 'valider' ? 'validée' : 'refusée';
    const owner = decision.agent ? this.agents.get(decision.agent) : undefined;
    const folder = owner ? owner.info.worktreePath : this.workspace.projectPath;
    const file = path.join(folder, DECISIONS_FILE);
    const before = await fs.readFile(file, 'utf8');
    await fs.writeFile(file, setDecisionStatus(before, decision.id, status));
    if (!owner) {
      try {
        await this.workspace.commitBaseFile(
          DECISIONS_FILE,
          `Décision ${decision.id} ${status} par la personne`,
        );
      } catch (err) {
        await fs.writeFile(file, before);
        throw new HttpError(409, (err as Error).message);
      }
    }
    if (status === 'validée') return { status };
    return { status, coach: await this.tellCoach(decision, reason) };
  }

  /** A refused decision goes to the coach de compétences, who improves the role's sheet. */
  private async tellCoach(decision: MetierDecision, reason: string): Promise<'envoyé' | 'gardé'> {
    const text =
      `[Polyagent] La personne a refusé la décision ${decision.id} « ${decision.title} »` +
      `${decision.team ? ` de l'équipe ${decision.team}` : ''} : « ${reason} ». Propose une ` +
      `meilleure version de la fiche du rôle qui l'a écrite (.polyagent/roles/), pour que l'équipe ` +
      `ne refasse pas cette erreur ; le banc d'essai la comparera à l'ancienne.`;
    const coach = [...this.agents.values()].find((a) => a.info.role?.id === COACH_ROLE);
    if (coach) {
      await this.message(coach.info.id, text);
      return 'envoyé';
    }
    const list = await this.keptCorrections();
    list.push({ at: Date.now(), text });
    await fs.writeFile(this.keptCorrectionsFile(), JSON.stringify(list, null, 2));
    return 'gardé';
  }

  private keptCorrectionsFile(): string {
    return path.join(this.workspace.statePath, 'corrections-metier.json');
  }

  private async keptCorrections(): Promise<{ at: number; text: string }[]> {
    try {
      const list = JSON.parse(await fs.readFile(this.keptCorrectionsFile(), 'utf8')) as unknown;
      return Array.isArray(list) ? (list as { at: number; text: string }[]) : [];
    } catch {
      return [];
    }
  }

  /**
   * The oldest refusal kept while the project had no coach goes to the coach, one each time it
   * is at rest: typed while it works, the next one would be lost in its turn. Removed once typed.
   */
  private async giveKeptCorrection(coach: Agent): Promise<void> {
    if (this.givingCorrection) return;
    this.givingCorrection = true;
    try {
      const list = await this.keptCorrections();
      if (list.length === 0) return;
      await this.message(coach.info.id, list[0].text);
      const rest = (await this.keptCorrections()).filter(
        (c) => c.at !== list[0].at || c.text !== list[0].text,
      );
      if (rest.length > 0) {
        await fs.writeFile(this.keptCorrectionsFile(), JSON.stringify(rest, null, 2));
      } else {
        await fs.rm(this.keptCorrectionsFile(), { force: true });
      }
    } finally {
      this.givingCorrection = false;
    }
  }

  async projectGraph(): Promise<GraphResponse> {
    const agents = await Promise.all(
      [...this.agents.values()].map(async (a) => ({
        id: a.info.id,
        root: this.appPath(a),
        changedFromBase: await this.changedInApp(a),
        build: a.build.state,
      })),
    );
    return buildProjectGraph({ root: this.workspace.appPath, agents, plan: this.project.plan });
  }

  /** What the file explorer looks at (ADR-0047): the base branch, or the agent's worktree. */
  private async explorerSource(agentId?: string): Promise<ExplorerSource> {
    if (!agentId) {
      return { kind: 'base', repo: this.workspace.projectPath, ref: this.workspace.baseBranch };
    }
    const agent = this.require(agentId);
    const folder = agent.info.worktreePath;
    const changed = await this.workspace.changedSinceBase(folder).catch(() => []);
    return { kind: 'agent', agent: agentId, folder, changed };
  }

  async explorerTree(agentId: string | undefined, dir: string): Promise<ExplorerTree> {
    return tree(await this.explorerSource(agentId), dir);
  }

  async explorerFile(agentId: string | undefined, file: string): Promise<ExplorerFile> {
    return readExplorerFile(await this.explorerSource(agentId), file);
  }

  /** Saves a file edited in the explorer into the agent's worktree; the build then runs. */
  async explorerSave(agentId: string, file: string, content: string): Promise<ExplorerFile> {
    const saved = await writeExplorerFile(await this.explorerSource(agentId), file, content);
    const agent = this.require(agentId);
    agent.build.schedule();
    return { ...saved, changed: true };
  }

  async explorerSearch(
    agentId: string | undefined,
    query: string,
    inContent: boolean,
  ): Promise<ExplorerSearch> {
    const source = await this.explorerSource(agentId);
    return inContent ? searchContent(source, query) : searchNames(source, query);
  }

  /** Reads a source file of the agent's web app (inside it only, path relative to it). */
  async readFile(id: string, file: string): Promise<FileResponse> {
    const agent = this.require(id);
    const { full, rel } = worktreePath(this.appPath(agent), file);
    const content = await fs.readFile(full, 'utf8').catch(() => {
      throw new HttpError(404, 'Fichier introuvable');
    });
    const changed = (await this.changedInApp(agent)).includes(rel);
    return { path: rel, content, changed };
  }

  /** Saves a file edited in the IDE into the agent's worktree; the watcher then rebuilds. */
  async writeFile(id: string, file: string, content: string): Promise<FileResponse> {
    const agent = this.require(id);
    if (typeof content !== 'string') throw new HttpError(400, 'Contenu manquant');
    const { full } = worktreePath(this.appPath(agent), file);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content);
    agent.build.schedule();
    return this.readFile(id, file);
  }

  /** Commits the agent's changes. Refused unless the current files built successfully. */
  async commit(id: string, message?: string): Promise<AgentInfo> {
    const agent = this.require(id);
    await this.refresh(agent);
    const { build, changedFiles, merge } = agent.info;
    if (merge.conflicts.length > 0) {
      throw new HttpError(409, `Conflits à résoudre dans : ${merge.conflicts.join(', ')}`);
    }
    if (changedFiles.length === 0 && !merge.inProgress) {
      throw new HttpError(409, 'Aucune modification à commiter');
    }
    if (build.stale || build.status === 'building') {
      throw new HttpError(409, 'Un build est en cours : attendez son résultat avant de commiter');
    }
    if (build.status !== 'success') {
      throw new HttpError(
        409,
        'Le dernier build a échoué : corrigez les erreurs avant de commiter',
      );
    }
    await this.workspace.commit(
      agent.worktree.path,
      message?.trim() ||
        (merge.inProgress
          ? `Fusion de ${this.workspace.baseBranch}`
          : `${agent.info.name} : ${agent.info.task || 'modifications'}`),
    );
    await this.record(agent, { kind: 'commit', label: 'Commit' });
    await this.refresh(agent);
    return snapshot(agent.info);
  }

  /**
   * Merges the agent branch into the base branch. The base branch is first merged into the
   * agent branch; on conflict the merge stays in progress and the agent gets the file list.
   * The base branch only moves (fast-forward) once the merged files build successfully.
   */
  async merge(id: string): Promise<MergeResponse> {
    const agent = this.require(id);
    if (this.merging) throw new HttpError(409, 'Une autre fusion est en cours');
    this.merging = true;
    try {
      const wt = agent.worktree.path;
      const base = this.workspace.baseBranch;
      await this.refresh(agent);
      const { merge, changedFiles, commitsAhead, commitsBehind } = agent.info;
      if (merge.inProgress) {
        if (merge.conflicts.length > 0) {
          throw new HttpError(409, `Conflits à résoudre dans : ${merge.conflicts.join(', ')}`);
        }
        await this.requireGreenBuild(agent, `Le build échoue après la fusion de ${base}`);
        await this.workspace.commit(wt, `Fusion de ${base}`);
      } else {
        if (changedFiles.length > 0) {
          throw new HttpError(409, 'Commitez ou annulez les modifications avant de fusionner');
        }
        if (commitsAhead === 0) {
          throw new HttpError(409, `Rien à fusionner : aucun commit de plus que ${base}`);
        }
        if (commitsBehind > 0) {
          const { conflicts } = await this.workspace.mergeBaseInto(wt);
          if (conflicts.length > 0) {
            await this.record(agent, {
              kind: 'conflict',
              label: `Conflit avec ${base} : ${conflicts.join(', ')}`,
            });
            await this.refresh(agent);
            void this.sendFeedback(
              agent,
              `Conflit de fusion avec ${base} dans : ${conflicts.join(', ')}. ` +
                'Résous les marqueurs <<<<<<< ======= >>>>>>> en gardant les deux versions quand c’est possible.',
            );
            throw new HttpError(
              409,
              `Conflit avec ${base} dans : ${conflicts.join(', ')}. Une fois résolu, fusionnez à nouveau.`,
            );
          }
        }
      }
      await this.requireGreenBuild(agent, `Le build échoue après la fusion de ${base}`);
      const aside = await this.workspace.fastForwardBase(agent.worktree.branch);
      if (aside.length > 0) {
        await this.record(agent, {
          kind: 'message',
          label: `Mis de côté avant la fusion (copie dans state/mis-de-cote) : ${aside.join(', ')}`,
        });
      }
      agent.info.merge.lastMergedAt = Date.now();
      void this.markMergedCards(agent).catch((err: unknown) =>
        console.error('[tableau] fusion :', err),
      );
      await this.save();
      await this.record(agent, { kind: 'merge', label: `Fusion dans ${base}` });
      await Promise.all([...this.agents.values()].map((a) => this.refresh(a)));
      await this.refreshProject();
      // The merge may bring a new lockfile: the shared dependencies follow it (ADR-0049).
      void this.followDependencies().catch((err: unknown) =>
        console.error('[agents] dépendances :', err),
      );
      return { agent: snapshot(agent.info), project: { ...this.project } };
    } finally {
      this.merging = false;
    }
  }

  /** Turns the automatic sending of build errors and conflicts on or off. */
  async setFeedback(id: string, enabled: boolean): Promise<AgentInfo> {
    const agent = this.require(id);
    agent.info.feedback = { ...agent.info.feedback, enabled, attempts: 0, gaveUp: false };
    agent.lastSignature = undefined;
    await this.save();
    this.emitAgent(agent);
    if (enabled && redReport(agent.info)) this.scheduleFeedback(agent);
    return snapshot(agent.info);
  }

  /** Sets the remote (`origin`) the base branch is pushed to. */
  async setRemote(url: string): Promise<ProjectState> {
    const clean = String(url ?? '').trim();
    const valid =
      /^(https:\/\/|ssh:\/\/|git@[\w.-]+:)\S+$/.test(clean) ||
      /^(\/|[A-Za-z]:[\\/])\S*$/.test(clean);
    if (!valid) {
      throw new HttpError(
        400,
        'Adresse de dépôt invalide (ex. https://github.com/moi/projet.git ou git@github.com:moi/projet.git)',
      );
    }
    await this.workspace.setRemote(clean);
    await this.refreshProject();
    return { ...this.project };
  }

  /** Pushes the base branch to the remote. */
  async push(): Promise<ProjectState> {
    if (!this.project.remoteUrl) throw new HttpError(409, 'Aucun dépôt distant configuré');
    if (this.project.push.status === 'pushing') throw new HttpError(409, 'Push déjà en cours');
    this.setProject({ push: { status: 'pushing', at: Date.now() } });
    try {
      await this.workspace.push(this.options.gitToken);
      this.setProject({
        push: {
          status: 'success',
          at: Date.now(),
          message: `${this.workspace.baseBranch} poussée`,
        },
      });
    } catch (err) {
      const message = hideCredentials(err instanceof Error ? err.message : String(err)).trim();
      this.setProject({ push: { status: 'error', at: Date.now(), message } });
      await this.refreshProject();
      throw new HttpError(502, `Le push a échoué : ${message}`);
    }
    await this.refreshProject();
    return { ...this.project };
  }

  /** Throws away uncommitted changes; the watcher then rebuilds the restored files. */
  async discard(id: string): Promise<AgentInfo> {
    const agent = this.require(id);
    await this.workspace.discard(agent.worktree.path);
    agent.build.schedule();
    await this.refresh(agent);
    return snapshot(agent.info);
  }

  async rebuild(id: string): Promise<AgentInfo> {
    const agent = this.require(id);
    await agent.build.build();
    // The answer carries the files and commits as they are after this build.
    await this.refresh(agent);
    return snapshot(agent.info);
  }

  /** Steps recorded for the agent, to replay its construction. */
  history(id: string): HistoryResponse {
    return { frames: this.require(id).history.list() };
  }

  /** The score of the whole project, from its beginning, to play its music again (ADR-0088). */
  async score(): Promise<ProjectScore> {
    return projectScore({
      gitDir: this.gitDir,
      base: this.workspace.baseBranch,
      statePath: this.workspace.statePath,
      agents: [...this.agents.values()].map((a) => agentVoice(a.info, a.history)),
      tasks: (await this.timeLog.report()).tasks,
      inApp: (files) => this.workspace.appRelative(files),
    });
  }

  private get gitDir(): string {
    return path.join(this.workspace.projectPath, '.git');
  }

  /** Architecture graph as it was at a step of the agent's history. */
  async historyGraph(id: string, index: number): Promise<GraphResponse> {
    const agent = this.require(id);
    const frame = agent.history.get(index);
    if (!frame) throw new HttpError(404, 'Étape introuvable');
    const dir = await agent.history.materialize(index);
    const base = await this.workspace.mergeBase(agent.worktree.path);
    return buildGraph({
      root: dir,
      buildSources: dir,
      build: { status: frame.status, errors: frame.errors, run: 1, output: '', stale: false },
      changedFromBase: await agent.history.changedFrom(index, this.workspace.appTree(base)),
    });
  }

  /** A source file as it was at a step of the agent's history. */
  async historyFile(id: string, index: number, file: string): Promise<FileResponse> {
    const agent = this.require(id);
    const content = await agent.history.readFile(index, file);
    if (content === undefined) throw new HttpError(404, 'Fichier introuvable à cette étape');
    return {
      path: file,
      content,
      changed: agent.history.get(index)?.files.includes(file) ?? false,
    };
  }

  /** Build output shown by the replay preview for a step (successful build steps only). */
  replayDir(id: string, index: number): string | undefined {
    const agent = this.agents.get(id);
    return agent?.history.get(index)?.previewFrame === index
      ? agent.history.outputDir(index)
      : undefined;
  }

  /** Port of the agent's live Vite dev server, when it is running. */
  livePort(id: string): number | undefined {
    return this.options.live?.port(id);
  }

  /** Starts the agent's preview server, stopped while its project was in the background. */
  wakeLive(id: string): void {
    this.options.live?.wakeOne(id);
  }

  /** Folder holding the last build that succeeded, served as the agent's preview. */
  lastGoodDir(id: string): string | undefined {
    return this.agents.get(id)?.build.lastGoodDir;
  }

  /**
   * Stops the builds and previews. With `terminals`, also closes the agents' terminals (when
   * another project is opened); their worktrees stay, and they come back with the project.
   */
  async close({ terminals = false }: { terminals?: boolean } = {}): Promise<void> {
    // The last change not yet written down: what the next start needs.
    if (this.restartNoteTimer) {
      clearTimeout(this.restartNoteTimer);
      this.restartNoteTimer = undefined;
      await this.writeRestartNote().catch(() => {});
    }
    this.closed = true;
    clearTimeout(this.stallTimer);
    clearInterval(this.reminderTimer);
    clearInterval(this.quotaCheckTimer);
    clearInterval(this.aiCheckTimer);
    this.jiraLink.stop();
    for (const agent of this.agents.values()) {
      clearTimeout(agent.feedbackTimer);
      clearTimeout(agent.ciTimer);
      clearTimeout(agent.limitTimer);
      clearTimeout(agent.quotaTimer);
      agent.detach?.();
      agent.activity.stop();
      if (terminals && agent.info.terminalId) this.terminals.kill(agent.info.terminalId);
    }
    await Promise.all([...this.agents.values()].map((a) => a.build.stop()));
    await this.options.live?.stopAll();
  }

  /**
   * Brings an agent in, with its terminal when the limit leaves one (after putting an idle
   * agent to sleep if needed). Otherwise it waits without one (ADR-0031): `wanted` (just
   * created, or a chef) in the queue, started as soon as a terminal frees up; else asleep.
   */
  private async attach(
    stored: StoredAgent,
    worktree: Worktree,
    starting?: AgentInfo['starting'],
    wanted = true,
    /** Brought back asleep (ADR-0060): its terminal stays closed until it is woken. */
    asleep = false,
  ): Promise<Agent> {
    if (this.closed) throw new HttpError(409, 'Ce projet a été fermé');
    // A shell that is no longer installed falls back to the default one.
    const shell = this.terminals.hasShell(stored.shell) ? stored.shell : undefined;
    const { live } = this.options;
    const history = new History({
      gitDir: this.gitDir,
      dir: path.join(this.workspace.statePath, 'history', stored.id),
      ref: `refs/multi-ide/history/${worktree.slug}`,
      initialTree: () => this.workspace.headTree(worktree.path),
      keepOutputs: this.options.replayKeep,
    });
    await history.load();
    const { webApp } = this.workspace;
    const build = new BuildRunner({
      cwd: this.workspace.appIn(worktree.path),
      outRoot: this.outRoot(stored.id),
      // Without a web app there is nothing to build or preview.
      command: webApp ? this.options.buildCommand : null,
      tests: webApp ? this.options.testCommand : null,
      watch: this.options.watch ?? true,
      debounceMs: this.options.debounceMs,
      // Only the exact sources of a successful build reach the live preview.
      onSuccess: live && webApp ? (sources) => live.publish(stored.id, sources) : undefined,
      // The project's light checks, after a change to their files (ADR-0042).
      checks: {
        root: worktree.path,
        list: () => this.readChecks(),
        queue: (task) => this.queueCheck(task),
      },
      // Every build becomes a replay step holding its exact sources.
      onFinished: async (state, sources, output) => {
        await history
          .record({
            kind: 'build',
            label: state.status === 'success' ? 'Build réussi' : 'Erreur de build',
            status: state.status,
            errors: state.errors,
            sources,
            output,
          })
          .catch((err: unknown) => console.error('[history]', err));
        agent.info.historyLength = history.length;
      },
    });
    // Whether the AI is working, waiting for an answer or idle, read from its terminal.
    const activity = new ActivityWatcher(
      (state) => {
        if (state.state === 'working' && agent.info.activity.state !== 'working') {
          agent.workStartedAt = state.since;
        }
        if (state.state !== 'working' && agent.info.activity.state === 'working') {
          agent.workedMs =
            (agent.workedMs ?? 0) + Math.max(0, state.since - (agent.workStartedAt ?? state.since));
        }
        agent.info.activity = state;
        if (state.state !== 'working') delete agent.info.doing;
        this.emitAgent(agent);
        this.noteForRestart();
        this.noteRequest(agent, state);
        if (state.state === 'idle' && agent.activity.trustRefused) void this.noteRefused(agent);
        void this.relayRequests().catch((err: unknown) => console.error('[agents] relais :', err));
        // Started by hand after all: the warning goes.
        if (agent.info.startError && state.state !== 'idle') void this.clearStartError(agent);
        // A coach at rest gets the refusals kept while there was none (ADR-0052).
        if (state.state === 'idle' && agent.info.role?.id === COACH_ROLE) {
          void this.giveKeptCorrection(agent).catch((err: unknown) =>
            console.error('[metier] correction gardée :', err),
          );
        }
      },
      { quietMs: this.options.quietMs },
    );
    const agent: Agent = {
      info: {
        id: stored.id,
        name: stored.name,
        task: stored.task,
        command: stored.command,
        shell,
        model: stored.model,
        difficulty: stored.difficulty,
        justification: stored.justification,
        resets: stored.resets,
        card: stored.card,
        branch: worktree.branch,
        worktreePath: worktree.path,
        createdAt: stored.createdAt,
        build: { ...build.state },
        changedFiles: [],
        commitsAhead: 0,
        commitsBehind: 0,
        live: this.options.live?.state(stored.id) ?? { status: 'stopped', url: '' },
        feedback: {
          enabled: stored.feedback ?? Boolean(stored.command),
          attempts: 0,
          total: 0,
          gaveUp: false,
        },
        merge: {
          inProgress: false,
          conflicts: [],
          ...(stored.lastMergedAt ? { lastMergedAt: stored.lastMergedAt } : {}),
        },
        historyLength: history.length,
        activity: { ...activity.state },
        role: stored.role,
        parent: stored.parent,
        step: stored.step,
        provider: stored.provider,
        starting,
      },
      worktree,
      build,
      history,
      activity,
    };
    if (asleep) {
      agent.info.sleep = 'veille';
      agent.info.starting = undefined;
    } else if (!(await this.openTerminal(agent))) {
      const lead = Boolean(stored.role?.leads);
      agent.info.sleep = wanted || lead ? 'attente' : 'veille';
      agent.info.starting = undefined;
    }
    build.on('state', (state: BuildState) => {
      agent.info.build = state;
      this.checkCriteria(agent, state);
      if (redReport(agent.info)) {
        this.scheduleFeedback(agent);
      } else if (
        state.status === 'success' &&
        // A check run again is not green yet: the streak of attempts goes on until its result.
        !state.checks?.some((c) => c.status === 'running')
      ) {
        this.greenAgain(agent);
      }
      this.emitAgent(agent);
      if (state.status !== 'building') void this.refresh(agent);
    });
    await build.start();
    agent.info.build = { ...build.state };
    this.agents.set(stored.id, agent);
    await this.refresh(agent);
    return agent;
  }

  /** Re-attaches agents whose worktrees survived a server restart. */
  private async restore(): Promise<void> {
    const stored = await this.load();
    const catalog = await this.catalog();
    // Agents deleted while their folder was in use: finish removing them, never bring them back.
    const deleted = await this.workspace.removeLeftovers();
    for (const worktree of await this.workspace.listWorktrees()) {
      if (deleted.has(worktree.slug)) continue;
      const meta = stored.find((s) => s.slug === worktree.slug) ?? {
        id: worktree.slug,
        name: worktree.slug,
        task: '',
        slug: worktree.slug,
        createdAt: Date.now(),
      };
      // The role's team may have changed (or been added) since the agent was created.
      const role = meta.role && catalog.roles.find((r) => r.id === meta.role?.id);
      if (role) meta.role = agentRole(role, catalog);
      // Left asleep by the welcome screen's choice (ADR-0060): no terminal, no build, no AI.
      const relance = this.options.relance ?? 'tous';
      // In the Direction tab only the directeur starts again (ADR-0063): its colleagues wake
      // when someone writes to them.
      const asleep =
        relance === 'aucun' ||
        (relance === 'chefs' && !meta.role?.leads) ||
        (Boolean(this.options.direction) && meta.role?.leads !== 'direction');
      // The first terminal output triggers flushHeld, even before the AI has finished loading.
      const agent = await this.attach(
        meta,
        worktree,
        meta.command ? 'ai' : undefined,
        false,
        asleep,
      );
      this.counter += 1;
      if (asleep) {
        await this.record(agent, { kind: 'message', label: 'Laissé en veille à l’ouverture' });
        continue;
      }
      // A finished agent has nothing new to build: its branch is in the base branch already.
      if (!isFinished(agent.info)) void agent.build.build();
      void this.relaunch(agent, role || undefined)
        .catch((err: unknown) => console.error('[agents] reprise :', err))
        .finally(() => this.setStarting(agent, undefined));
    }
    // Only now do we know which worktrees did not survive the restart.
    for (const id of this.held.keys()) if (!this.agents.has(id)) this.held.delete(id);
  }

  /**
   * Restarts the AI of an agent brought back after a restart. Claude Code picks up its last
   * conversation; an AI starting afresh is given its role and task again. Every agent's shell
   * starts at once then, slowly under Windows: the command waits for the prompt, and is typed
   * again if the AI did not start. A conversation Claude Code no longer finds (it stops at once)
   * gives way to a new one, briefed like a new agent.
   */
  private async relaunch(
    agent: Agent,
    role: RoleInfo | undefined,
    fresh = false,
    deferBrief = false,
  ): Promise<void> {
    const { command, terminalId, worktreePath } = agent.info;
    // The fake agent replays a script: running it again would redo its edits.
    if (!command || !terminalId || command.includes(FAKE_AGENT_SCRIPT)) return;
    agent.aiSeenIn = undefined;
    const directionResume = await this.placeConversations(agent);
    // Its instructions follow the role's current sheet: an agent made months ago keeps working
    // by the sheet of then otherwise (a chef de projet that never heard of the board).
    const newSheet = await this.refreshAgentFile(agent, role);
    await this.refreshEngineTools(agent, role);
    // Codex picks up its last session in the worktree. With none (an agent moved from Claude Code
    // to Codex), `codex resume --last` opens an empty session: start afresh and brief it instead.
    let resume =
      !fresh &&
      ((engineOfCommand(command) === 'codex' &&
        (directionResume ??
          (await hasCodexSession(worktreePath, this.options.codexHome ?? codexHome())))) ||
        engineOfCommand(command) === 'opencode' ||
        (/^claude\b/.test(command) &&
          (await hasClaudeConversation(worktreePath, this.options.claudeHome ?? claudeHome()))));
    const readyMs = this.options.relaunchMs ?? 60_000;
    let typedAt = 0;
    let running = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      // A program already runs (the AI started late): never type into it.
      if (attempt > 0 && (await this.terminals.isBusy(terminalId))) {
        running = true;
        break;
      }
      await this.terminals.whenReady(terminalId, readyMs);
      if (!this.agents.has(agent.info.id)) return;
      typedAt = Date.now();
      this.terminals.write(terminalId, `${resumeCommand(command, resume)}\r`);
      let outcome = await this.started(terminalId, typedAt, Math.min(readyMs, 20_000));
      if (outcome === 'running' && resume && !(await this.stillRunning(terminalId))) {
        outcome = 'stopped';
      }
      if (outcome === 'running') {
        running = true;
        break;
      }
      if (outcome === 'stopped' && !resume) break;
      if (outcome === 'stopped') {
        resume = false;
        await this.record(agent, { kind: 'message', label: 'Conversation introuvable : IA neuve' });
      }
      // Otherwise the shell dropped what was typed (still loading): type it again.
    }
    if (!this.agents.has(agent.info.id)) return;
    if (!running) {
      agent.info.startError = notStartedMessage(command);
      this.emitAgent(agent);
      await this.record(agent, { kind: 'message', label: 'IA non relancée' });
      return;
    }
    agent.aiSeenIn = terminalId;
    if (agent.info.startError) {
      agent.info.startError = undefined;
      this.emitAgent(agent);
    }
    await this.record(agent, {
      kind: 'message',
      label: resume ? 'IA relancée sur sa conversation' : 'IA relancée',
    });
    // Stopped in the middle of a turn: its conversation is back, but it would wait for nothing.
    // Messages kept for it wait too until it is ready: typed while it loads, they are lost.
    const interrupted = this.interruptedAtStart.delete(agent.info.id);
    if (resume && (interrupted || newSheet || this.held.has(agent.info.id))) {
      this.setStarting(agent, 'ai');
      try {
        await this.untilReady(agent, typedAt);
        // Its conversation read the old instructions: it reads the new ones first.
        if (newSheet && this.agents.has(agent.info.id)) {
          if (await this.typeLine(agent, NEW_SHEET_LINE)) {
            await this.record(agent, { kind: 'message', label: 'Consignes mises à jour' });
          }
        }
        if (interrupted && this.agents.has(agent.info.id)) {
          if (await this.typeLine(agent, INTERRUPTED_LINE)) {
            await this.record(agent, {
              kind: 'message',
              label: 'Tour interrompu : reprise demandée',
            });
          }
        }
      } finally {
        // Started: the kept messages follow (setStarting types them).
        this.setStarting(agent, undefined);
      }
      return;
    }
    // A queued line will introduce the task itself, once the new engine is ready.
    if (deferBrief) return this.untilReady(agent, typedAt);
    if (resume || !role) return;
    this.setStarting(agent, 'ai');
    await this.brief(agent, role, agent.info.task, typedAt).finally(() =>
      this.setStarting(agent, undefined),
    );
  }

  /**
   * What became of a command typed at `since`: a program runs, or the shell came back (the
   * program stopped at once), or nothing happened (the shell dropped it).
   */
  private async started(
    terminalId: string,
    since: number,
    timeoutMs: number,
  ): Promise<'running' | 'stopped' | 'lost'> {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (await this.terminals.isBusy(terminalId)) return 'running';
      const info = this.terminals.get(terminalId);
      if (!info || info.exited || this.terminals.atPrompt(terminalId, since)) return 'stopped';
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return 'lost';
  }

  /**
   * For an agent of the Direction tab, puts in place the conversations of the project chosen
   * last, before its AI starts: the others wait in `state/conversations/<agent>/<project>/`.
   */
  private async placeConversations(agent: Agent): Promise<boolean | undefined> {
    if (!this.options.conversationProject) return;
    const folder = this.options.conversationProject();
    const { command, worktreePath } = agent.info;
    const archive = path.join(this.workspace.statePath, 'conversations', agent.worktree.slug);
    if (command && engineOfCommand(command) === 'codex') {
      try {
        return await canResumeDirectionCodex(
          worktreePath,
          this.options.codexHome ?? codexHome(),
          archive,
          folder,
        );
      } catch (err) {
        console.error('[conversations]', err);
        return false;
      }
    }
    const project = folder && path.basename(folder);
    if (!project || !command || !/^claude\b/.test(command)) return;
    try {
      const moved = await switchConversations(
        worktreePath,
        this.options.claudeHome ?? claudeHome(),
        archive,
        project,
      );
      if (moved) {
        await this.record(agent, { kind: 'message', label: `Conversation du projet ${project}` });
      }
    } catch (err) {
      console.error('[conversations]', err);
    }
  }

  /** Whether the program started stays (`claude --continue` without a conversation stops). */
  private async stillRunning(terminalId: string): Promise<boolean> {
    await new Promise((resolve) => setTimeout(resolve, this.options.settleMs ?? 3000));
    return this.terminals.isBusy(terminalId);
  }

  /**
   * Reads the git state of an agent again. An agent commits from its own terminal, which nothing
   * here sees: the timer calls this with `onlyIfChanged` so that the state shown never stays old.
   */
  private async refresh(agent: Agent, onlyIfChanged = false): Promise<void> {
    if (!this.agents.has(agent.info.id)) return;
    const before = JSON.stringify([
      agent.info.changedFiles,
      agent.info.commitsAhead,
      agent.info.commitsBehind,
      agent.info.merge,
    ]);
    try {
      agent.info.changedFiles = await this.workspace.changedFiles(agent.worktree.path);
      agent.info.commitsAhead = await this.workspace.commitsAhead(agent.worktree.path);
      agent.info.commitsBehind = await this.workspace.commitsBehind(agent.worktree.path);
      const merge = await this.workspace.mergeState(agent.worktree.path);
      agent.info.merge = { ...agent.info.merge, ...merge };
    } catch {
      // worktree being removed
    }
    const after = JSON.stringify([
      agent.info.changedFiles,
      agent.info.commitsAhead,
      agent.info.commitsBehind,
      agent.info.merge,
    ]);
    if (!onlyIfChanged || after !== before) this.emitAgent(agent);
  }

  private async refreshProject(): Promise<void> {
    const url = await this.workspace.remoteUrl();
    this.setProject({
      baseCommits: await this.workspace.baseCommits(),
      remoteUrl: url && hideCredentials(url),
      unpushed: url ? await this.workspace.unpushed() : undefined,
    });
  }

  /** Nothing is red any more: the streak of attempts ends. */
  private greenAgain(agent: Agent): void {
    this.forgetFixedSharedErrors();
    clearTimeout(agent.feedbackTimer);
    agent.lastSignature = undefined;
    agent.info.feedback = {
      ...agent.info.feedback,
      attempts: 0,
      gaveUp: false,
      outOfScope: false,
    };
  }

  /** Sends the build errors once the build has stayed failed for a moment. */
  private scheduleFeedback(agent: Agent): void {
    clearTimeout(agent.feedbackTimer);
    agent.feedbackTimer = setTimeout(
      () => void this.sendBuildFeedback(agent),
      this.options.feedbackDelayMs ?? 2500,
    );
  }

  private async sendBuildFeedback(agent: Agent): Promise<void> {
    // The dependencies are being installed again: a red build now says nothing of the agent's
    // work, and the builds run again once they are back (ADR-0049).
    if (this.installing) return;
    const signature = (redReport(agent.info)?.errors ?? []).join('\n');
    // `fresh`: the errors differ from the ones last sent. Same errors are never sent twice, but
    // they still count as "stays red" once the attempts are used up.
    const pending = (fresh = true) => {
      const { build, feedback, merge } = agent.info;
      // Conflicts get their own message; their markers are what breaks the build.
      return (
        this.agents.has(agent.info.id) &&
        !isFinished(agent.info) &&
        feedback.enabled &&
        redReport(agent.info)?.errors.join('\n') === signature &&
        !build.stale &&
        merge.conflicts.length === 0 &&
        (!fresh || signature !== agent.lastSignature)
      );
    };
    if (!pending(false)) return;
    // The same errors in several agents do not come from their work but from what they share (the
    // dependencies of the project…): only the chef de projet is told, once, and the agents are
    // left alone (no attempt used, no stronger model).
    if (await this.tellSharedError(agent, signature)) return;
    // Errors in files the agent did not change, that the base branch has too: not its work
    // either (ADR-0043).
    if (await this.tellBaseError(agent, signature)) return;
    const { feedback } = agent.info;
    if (feedback.attempts >= (this.options.maxFeedback ?? 3)) {
      // The build stays red, the same errors or not: before giving up, go up one model and start
      // the attempts again. Only once the agent has tried again, that is after a build that ran
      // since its last message: a repeated event for the same failed build proves nothing.
      if (tries(agent.info) <= (agent.lastFeedbackRun ?? 0)) return;
      const grid = this.options.difficultyModels?.();
      const stronger = nextModel(agent.info.model, escalationLadder(grid));
      // Past the day's budget, the strongest level waits for the person's « oui » (ADR-0069).
      const prices = this.options.modelPrices?.() ?? {};
      const needsYes =
        stronger &&
        grid &&
        atTopLevel(stronger, grid, prices) &&
        Boolean(await this.options.budgetSpent?.());
      if (stronger && !needsYes && (await this.escalate(agent, stronger))) {
        await this.sendBuildFeedback(agent);
        return;
      }
      if (!feedback.gaveUp) {
        agent.info.feedback = { ...feedback, gaveUp: true };
        this.emitAgent(agent);
        // Still red at the top of the grid: a top model, if the person says « oui ».
        const current = agent.info.model;
        const beyond = needsYes
          ? stronger
          : grid && current && !stronger && atTopLevel(current, grid, prices)
            ? topModel(grid, prices)
            : undefined;
        if (beyond && current && !current.includes(beyond)) {
          await this.options
            .costlyModel?.({
              agent: snapshot(agent.info),
              model: beyond,
              ask: needsYes ? 'budget' : 'escalade',
              reason: `build ou tests toujours rouges avec ${agent.info.model ?? 'son modèle'}`,
            })
            .catch((err: unknown) => console.error('[agents] modèle coûteux :', err));
        }
      }
      return;
    }
    if (!pending()) return;
    const red = redReport(agent.info)!;
    const text = `${redWhat(red)}. Corrige ces erreurs : ${red.errors.join(' | ')}`;
    const stillWanted = () =>
      pending() && agent.info.feedback.attempts < (this.options.maxFeedback ?? 3);
    if (await this.sendFeedback(agent, text, stillWanted)) {
      agent.lastSignature = signature;
      agent.lastFeedbackRun = tries(agent.info);
    }
  }

  /** The agents whose build or tests fail with exactly the same errors as this one. */
  private agentsSharingError(agent: Agent, signature: string): Agent[] {
    const mine = redReport(agent.info)?.kind;
    return [...this.agents.values()].filter((other) => {
      const { build, feedback } = other.info;
      const red = redReport(other.info);
      return (
        other !== agent &&
        feedback.enabled &&
        !isFinished(other.info) &&
        !build.stale &&
        red !== undefined &&
        red.kind === mine &&
        red.errors.join('\n') === signature
      );
    });
  }

  /**
   * When other agents fail with the same errors, tells the chef de projet (once per error) and
   * answers true: the agent is not told. False when the error is the agent's alone, or when there
   * is no other chef de projet to tell.
   */
  private async tellSharedError(agent: Agent, signature: string): Promise<boolean> {
    const chef = [...this.agents.values()].find((a) => a.info.role?.leads === 'project');
    const sharing = this.agentsSharingError(agent, signature);
    if (!chef || chef === agent || sharing.length === 0) return false;
    const red = redReport(agent.info)!;
    const key = `${red.kind}\n${signature}`;
    if (this.sharedErrors.has(key)) return true;
    const names = [agent, ...sharing].map((a) => a.info.name).join(', ');
    const what = redWhat(red);
    const line =
      `[Polyagent] ${what} de la même façon pour ${sharing.length + 1} agents (${names}) : ` +
      `ça ne vient pas de leur travail mais de ce qu'ils partagent (dépendances, node_modules, ` +
      `configuration). Ils n'en sont pas prévenus. Corrige-le ou fais-le corriger : ` +
      clip(red.errors.join(' | '), 600);
    // Taken before the line is typed (it takes a moment): the other agents with this error come by
    // meanwhile and must not tell it again.
    this.sharedErrors.add(key);
    if (!this.free((a) => a === chef) || !(await this.typeLine(chef, line))) {
      // The chef cannot be told now: the agents are still spared, and it is tried again at the
      // next build.
      this.sharedErrors.delete(key);
      return true;
    }
    await this.record(chef, {
      kind: 'message',
      label: 'Erreur de build commune à plusieurs agents',
    });
    return true;
  }

  /**
   * When the agent's build fails on files it did not change and the base branch fails the same
   * way, the error is not its work (ADR-0043): the agent is not told, no attempt is used, no
   * stronger model is tried. The chef de projet is told once per error of the base branch (the
   * directeur without one). Answers whether the agent is spared. In doubt (no file named, a file
   * of the agent, a base branch that builds), false: the error stays the agent's.
   */
  private async tellBaseError(agent: Agent, signature: string): Promise<boolean> {
    const base = await this.baseBreaksIt(agent).catch(() => undefined);
    const current = () => (redReport(agent.info)?.errors ?? []).join('\n') === signature;
    if (!base || !current()) {
      if (agent.info.feedback.outOfScope && current()) {
        agent.info.feedback = { ...agent.info.feedback, outOfScope: false };
        this.emitAgent(agent);
      }
      return false;
    }
    if (!agent.info.feedback.outOfScope) {
      agent.info.feedback = { ...agent.info.feedback, outOfScope: true };
      this.refreshTiming(agent);
      this.emitAgent(agent);
      await this.record(agent, {
        kind: 'message',
        label: 'Build en échec sans lien avec son travail : la branche de base échoue aussi',
      });
    }
    const key = `${base.kind}\n${base.errors.join('\n')}`;
    if (this.baseErrorsTold.has(key)) return true;
    // Taken before the line is typed: the other agents with this error come by meanwhile.
    this.baseErrorsTold.add(key);
    const what = redWhat(base);
    const line =
      `[Polyagent] ${what} chez ${agent.info.name} sur des fichiers qu'il n'a pas modifiés, et ` +
      `la branche ${this.workspace.baseBranch} échoue de la même façon : ça ne vient pas de son ` +
      `travail (dépendances à installer, erreur déjà fusionnée). Il n'en est pas prévenu. ` +
      `Corrige la branche de base ou fais-la corriger : ` +
      clip(base.errors.join(' | '), 600);
    const chef = [...this.agents.values()].find((a) => a.info.role?.leads === 'project');
    const told =
      chef && chef !== agent
        ? Boolean(this.free((a) => a === chef)) && (await this.typeLine(chef, line))
        : Boolean(await this.options.upward?.()?.(line));
    // Nobody could be told now: tried again at the next build, the agent is spared meanwhile.
    if (!told) this.baseErrorsTold.delete(key);
    return true;
  }

  /** The red build of the base branch, when it explains the agent's: same kind, a file in common. */
  private async baseBreaksIt(agent: Agent): Promise<RedReport | undefined> {
    const red = redReport(agent.info);
    if (!red) return undefined;
    const files = errorFiles(red.errors);
    if (files.length === 0) return undefined;
    const worktree = agent.worktree.path;
    // The errors name files from the folder of the web app: the agent's files too, then.
    const app = path.relative(worktree, this.workspace.appIn(worktree)).split(path.sep).join('/');
    // Read now, not from the last look: the agent may just have changed the file in error.
    const mine = [
      ...(await this.workspace.branchFiles(worktree)),
      ...(await this.workspace.changedFiles(worktree)),
    ].map((file) => (app && file.startsWith(`${app}/`) ? file.slice(app.length + 1) : file));
    if (!noneChanged(files, mine)) return undefined;
    const base = await this.baseRed();
    if (!base || base.kind !== red.kind) return undefined;
    const theirs = errorFiles(base.errors);
    return files.some((file) => theirs.some((other) => sameFile(file, other))) ? base : undefined;
  }

  /**
   * What is red in the base branch, built on a copy like an agent's worktree. One build per
   * commit of the base branch, kept `BASE_BUILD_MS`. Undefined when it builds, when there is
   * nothing to build, or when the project folder is on another branch.
   */
  private async baseRed(): Promise<RedReport | undefined> {
    if (!this.workspace.webApp) return undefined;
    const key = await this.workspace.baseHead();
    if (!key) return undefined;
    const kept = this.baseBuild;
    if (kept && kept.key === key && Date.now() - kept.at < BASE_BUILD_MS) return kept.red;
    if (kept?.key !== key) this.baseErrorsTold.clear();
    const red = this.buildBase().catch(() => undefined);
    this.baseBuild = { key, at: Date.now(), red };
    return red;
  }

  private async buildBase(): Promise<RedReport | undefined> {
    const runner = new BuildRunner({
      cwd: this.workspace.appPath,
      outRoot: path.join(this.workspace.statePath, 'base-build'),
      command: this.options.buildCommand,
      tests: this.options.testCommand,
      watch: false,
    });
    try {
      await runner.start();
      return redReport({ build: await runner.build() });
    } finally {
      await runner.stop();
    }
  }

  /** Forgets the shared errors that no agent has any more, to tell about them if they return. */
  private forgetFixedSharedErrors(): void {
    const present = new Set<string>();
    for (const { info } of this.agents.values()) {
      const red = redReport(info);
      if (red) present.add(`${red.kind}\n${red.errors.join('\n')}`);
    }
    for (const key of this.sharedErrors) if (!present.has(key)) this.sharedErrors.delete(key);
  }

  /** Switches a stuck agent to a stronger model and gives it fresh attempts. */
  private async escalate(agent: Agent, model: string): Promise<boolean> {
    const from = agent.info.model;
    // The AI is restarted on the new model once it is at rest; if it keeps working, the model
    // is taken at its next start.
    const deadline = Date.now() + (this.options.escalateWaitMs ?? 60_000);
    while (agent.info.activity.state === 'working' && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    try {
      await this.setModel(agent.info.id, model);
    } catch {
      return false;
    }
    const { feedback } = agent.info;
    agent.info.feedback = {
      ...feedback,
      attempts: 0,
      gaveUp: false,
      escalations: (feedback.escalations ?? 0) + 1,
      lastEscalation: { from, to: model, at: Date.now() },
    };
    agent.lastSignature = undefined;
    await this.record(agent, {
      kind: 'message',
      label: `Build ou tests rouges : escalade ${from ?? '?'} → ${model}`,
    });
    this.emitAgent(agent);
    return true;
  }

  /**
   * Types a one-line message into the agent's terminal, only while the agent program runs
   * (never into a bare shell, where it would run as a command). `stillWanted` is checked again
   * after looking at the terminal, which can take a moment on Windows.
   */
  private async sendFeedback(
    agent: Agent,
    text: string,
    stillWanted: () => boolean = () => this.agents.has(agent.info.id),
  ): Promise<boolean> {
    if (!agent.info.feedback.enabled) return false;
    // One plain line: no escape sequence (it would be read as keys by the AI), no control char.
    let message = stripAnsi(`[Multi-IDE] ${text}`)
      .replace(CONTROL_CHARS, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    message = clip(message, FEEDBACK_LIMIT);
    const sent = await this.typeLine(
      agent,
      message,
      () => agent.info.feedback.enabled && stillWanted(),
    );
    if (!sent) return false;
    void this.record(agent, {
      kind: 'feedback',
      label: /^Conflit/.test(text) ? 'Conflit envoyé à l’agent' : 'Erreurs renvoyées à l’agent',
    });
    const { feedback } = agent.info;
    agent.info.feedback = {
      ...feedback,
      attempts: feedback.attempts + 1,
      total: feedback.total + 1,
      lastAt: Date.now(),
      lastMessage: message,
    };
    this.emitAgent(agent);
    return true;
  }

  /**
   * Types one line into the agent's terminal and submits it, only while a program runs there.
   * `stillWanted` is checked again after looking at the terminal, which can take a moment on
   * Windows.
   */
  /**
   * Types a line into the program of an agent's terminal and sends it. Lines go one after the
   * other, never mixed, and never while the person is typing in that terminal.
   */
  private typeLine(
    agent: Agent,
    line: string,
    stillWanted: () => boolean = () => this.agents.has(agent.info.id),
  ): Promise<boolean> {
    // Paused for its quota (ADR-0073): it wakes when the quota is back, not for a line.
    if (agent.info.sleep && agent.quotaPause) return Promise.resolve(false);
    // An agent asleep wakes first: its conversation resumes, then it reads the line.
    if (agent.info.sleep) {
      return this.wakeAgent(agent).then((awake) =>
        awake ? this.typeLine(agent, line, stillWanted) : false,
      );
    }
    if (!agent.info.terminalId) return Promise.resolve(false);
    const queue = agent.info.id;
    const typed = (this.typingLines.get(queue) ?? Promise.resolve()).then(async () => {
      let terminalId = agent.info.terminalId;
      if (!terminalId) return false;
      if (engineOfCommand(agent.info.command) === 'codex') await this.refreshCodexQuota();
      const end = Date.now() + 60_000;
      while (this.terminals.typing(terminalId) && Date.now() < end) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      // Still typing after a minute, or typing again while the terminal was looked at: the line
      // is not sent, whoever asked tries again later.
      if (this.terminals.typing(terminalId)) return false;
      // A menu on screen takes the line as its answer, and Enter picks the choice marked (« No,
      // exit » on the trust prompt): no line goes in while one waits for a number.
      const inMenu = () =>
        Boolean(agent.activity.pendingMenu) ||
        (agent.info.activity.state === 'waiting' && agent.info.activity.menu);
      if (inMenu()) return false;
      if (!(await this.terminals.isBusy(terminalId)) || !stillWanted()) return false;
      if (this.terminals.typing(terminalId) || inMenu()) return false;
      // Check inside the queue so two simultaneous messages cannot start two handoffs.
      if (
        !line.startsWith('/') &&
        !agent.switching &&
        !agent.resetting &&
        !agent.info.starting &&
        agent.info.activity.state === 'idle' &&
        this.shouldCheckQuota(agent)
      ) {
        const backup = await this.quotaBackup(agent);
        if (!stillWanted() || this.terminals.typing(terminalId) || inMenu()) return false;
        if (backup && this.shouldCheckQuota(agent) && agent.info.activity.state === 'idle') {
          await this.switchEngine(agent.info.id, backup.ai.engine, {
            ai: backup.ai,
            limit: true,
            deferBrief: true,
            reason: backup.reason,
          });
          terminalId = agent.info.terminalId;
          if (!terminalId) return false;
          if (
            agent.info.startError ||
            !(await this.terminals.isBusy(terminalId)) ||
            !stillWanted() ||
            this.terminals.typing(terminalId) ||
            inMenu()
          )
            return false;
          line = `[Polyagent] Lis ta tâche et la passation dans ${AGENT_FILE}, puis traite ce message : ${line}`;
        }
      }
      agent.aiSeenIn = terminalId;
      // From here on, what the AI starts is a command of its work (ADR-0041).
      agent.firstLineAt ??= Date.now();
      const typing = typedLine(agent.info.command, line);
      this.terminals.write(terminalId, typing.text);
      this.typed.set(agent.info.id, [...(this.typed.get(agent.info.id) ?? []), line].slice(-5));
      // Submit separately: agent CLIs treat text and Enter arriving together as a paste.
      await new Promise((resolve) => setTimeout(resolve, typing.delayMs));
      this.terminals.write(terminalId, '\r');
      return true;
    });
    // The next line waits until the program has taken this one: typed over its redraw, a line
    // stays in the input box without its Enter. The caller is not held back by it.
    this.typingLines.set(
      queue,
      typed
        .catch(() => false)
        .then((sent) => (sent ? new Promise((resolve) => setTimeout(resolve, 500)) : undefined)),
    );
    return typed;
  }

  /**
   * Sends keys (a menu number, Escape) to the program running in the agent's terminal. Several
   * keys go one by one: arrows and Enter arriving together would read as one unknown key.
   */
  private async typeKeys(agent: Agent, keys: string | string[]): Promise<boolean> {
    const { terminalId } = agent.info;
    if (!terminalId || !(await this.terminals.isBusy(terminalId))) return false;
    const list = typeof keys === 'string' ? [keys] : keys;
    agent.activity.answered();
    for (const [i, key] of list.entries()) {
      if (i > 0) await new Promise((resolve) => setTimeout(resolve, 100));
      this.terminals.write(terminalId, key);
    }
    agent.activity.answered();
    return true;
  }

  /** Waits until an AI started at `since` is ready for a line: its terminal went quiet. */
  private async untilReady(agent: Agent, since: number, orAsking = false): Promise<void> {
    const deadline = Date.now() + (this.options.readyTimeoutMs ?? 120_000);
    const ready = () => {
      const { activity } = agent.info;
      // Its first question waits for the person: nothing to wait here, others start meanwhile.
      if (orAsking && activity.state === 'waiting' && activity.menu) return true;
      return activity.state === 'idle' && activity.since > since;
    };
    while (this.agents.has(agent.info.id) && !ready() && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  /**
   * Hands an AI its role and task once it is ready: its terminal went quiet after it started,
   * without a question (a question such as « trust this folder? » is answered first).
   */
  private async brief(agent: Agent, role: RoleInfo, task: string, since: number): Promise<void> {
    await this.untilReady(agent, since, true);
    if (!this.agents.has(agent.info.id)) return;
    // Said again here: the instructions, all in French, make an AI answer in French.
    const language = this.options.english?.() ? 'Écris à la personne en anglais. ' : '';
    const start = `[Polyagent] Tu es ${role.name}. ${language}Lis d'abord tes consignes dans ${AGENT_FILE}, `;
    const inline = task ? `${start}puis fais ta tâche : ${task}`.replace(/\s+/g, ' ') : '';
    // A task too long for one line stays whole in the file: the line points to it, never cuts it.
    const line = !task
      ? `${start}puis attends tes instructions ici.`
      : inline.length <= FEEDBACK_LIMIT
        ? inline
        : `${start}puis fais ta tâche, écrite en entier dans la section « Ta tâche ».`;
    if (await this.typeLine(agent, line)) {
      await this.record(agent, { kind: 'message', label: `Rôle et tâche donnés : ${role.name}` });
      return;
    }
    // Nothing runs in the terminal: the shell did not find the AI, or it stopped at once.
    const { terminalId, command } = agent.info;
    if (!this.agents.has(agent.info.id) || !terminalId || !command) return;
    // On its first question (trust the folder): its role comes first once it is answered.
    // An AI gone because it was refused gets it when it is started again.
    if (agent.activity.pendingMenu && (await this.terminals.isBusy(terminalId))) {
      agent.aiSeenIn = terminalId;
      this.held.set(agent.info.id, [line, ...(this.held.get(agent.info.id) ?? [])]);
      this.noteForRestart();
      return;
    }
    if (await this.terminals.isBusy(terminalId)) return;
    agent.info.startError = agent.activity.trustRefused
      ? NOT_TRUSTED_MESSAGE
      : notStartedMessage(command);
    await this.record(agent, {
      kind: 'message',
      label: `${command.split(/\s+/)[0]} n’a pas démarré`,
    });
  }

  /** What an agent leads, read from the current roles and teams. */
  private position(info: AgentInfo, catalog: Catalog): AgentRole | undefined {
    const role = catalog.roles.find((r) => r.id === info.role?.id);
    return role && agentRole(role, catalog);
  }

  /**
   * Refuses what a chef may not create. A chef d'équipe creates the roles of its team. The chef
   * de projet creates the chef of each team chosen for the project (one each), and the members
   * of a chosen team only when it has no chef.
   */
  private async checkCreatable(
    parent: Agent,
    role: RoleInfo | undefined,
    catalog: Catalog,
  ): Promise<void> {
    const position = this.position(parent.info, catalog);
    if (!position?.leads) throw new HttpError(403, `${parent.info.name} ne crée pas d’agents`);
    if (!role) throw new HttpError(400, 'Il faut un rôle');
    if (position.leads === 'team') {
      const team = catalog.teams.find((t) => t.id === position.team?.id);
      if (!team?.roles.includes(role.id)) {
        throw new HttpError(
          403,
          `${role.name} n’est pas dans ton équipe. Ses rôles : ${team?.roles.join(', ') || 'aucun'}.`,
        );
      }
      return;
    }
    const team: TeamInfo | undefined = catalog.teams.find(
      (t) => t.lead === role.id || t.roles.includes(role.id),
    );
    if (!team) throw new HttpError(403, `${role.name} n’est dans aucune équipe`);
    if (!(await this.selectedTeams(catalog)).includes(team.id)) {
      throw new HttpError(403, `${team.name} n’est pas choisie pour ce projet`);
    }
    if (team.lead && team.lead !== role.id) {
      throw new HttpError(
        403,
        `Passe par le chef de cette équipe (${team.name}, rôle ${team.lead}) : c’est lui qui crée ses agents.`,
      );
    }
    const chef = team.lead && [...this.agents.values()].find((a) => a.info.role?.id === role.id);
    if (chef) {
      throw new HttpError(
        409,
        `${team.name} a déjà son chef : ${chef.info.name} (${chef.info.id}). Écris-lui avec message_agent.`,
      );
    }
  }

  /** The teams chosen for the project; all but the optional ones until a choice is made. */
  private async selectedTeams(catalog: Catalog): Promise<string[]> {
    const all = catalog.teams.filter((t) => !t.optional).map((t) => t.id);
    try {
      const { selected } = JSON.parse(await fs.readFile(this.teamsPath, 'utf8')) as {
        selected?: unknown;
      };
      return Array.isArray(selected)
        ? catalog.teams.map((t) => t.id).filter((id) => selected.includes(id))
        : all;
    } catch {
      return all;
    }
  }

  /**
   * Writes the agent file again from the role's current sheet and Polyagent's current sections
   * (the business reference, how a chef leads, how Polyagent works…), keeping its task, its
   * handoff and its tools section. Answers whether it changed.
   */
  private async refreshAgentFile(agent: Agent, role: RoleInfo | undefined): Promise<boolean> {
    if (!role?.instructions) return false;
    const file = path.join(agent.worktree.path, AGENT_FILE);
    const before = await fs.readFile(file, 'utf8').catch(() => '');
    const task = taskOfAgentFile(before);
    if (task === undefined) return false;
    const catalog = await this.catalog();
    const metier = catalog.teams.find((t) => t.roles.includes(role.id))?.metier;
    const step = this.project.plan?.steps.find((s) => s.id === agent.info.step);
    const parent = agent.info.parent ? this.agents.get(agent.info.parent)?.info : undefined;
    await this.writeAgentFile(
      agent.worktree.path,
      agent.info.id,
      role,
      task,
      parent,
      step,
      undefined,
      metier,
    );
    // Its tools were worked out when it was made, with its AI: kept as they were.
    const written = await fs.readFile(file, 'utf8');
    const after = withToolsSection(written, toolsSectionOf(before));
    if (after !== written) await fs.writeFile(file, after);
    return after !== before;
  }

  /** The role's instructions, the task and how Polyagent works, for the AI to read. */
  private async writeAgentFile(
    worktreePath: string,
    slug: string,
    role: RoleInfo,
    task: string,
    parent?: AgentInfo,
    step?: PlanStep,
    tooling?: ToolConfigs,
    metier?: TeamInfo['metier'],
  ): Promise<void> {
    await this.workspace.ignoreInWorktrees(AGENT_FILE);
    // What the Playwright MCP server writes (snapshots, captures): never committed.
    await this.workspace.ignoreInWorktrees('.playwright-mcp/');
    if (role.readsRoles) {
      await this.workspace.ignoreInWorktrees(CURRENT_ROLES);
      await copyRoleFiles(
        this.workspace.projectPath,
        path.join(worktreePath, CURRENT_ROLES),
        this.options.adoptedRoles,
      );
    }
    // Polyagent's skills the role asks for, where Claude Code finds them, out of git.
    const copied: string[] = [];
    for (const skill of role.skills ?? []) {
      const source = skillDir(skill);
      if (!(await fs.stat(source).catch(() => undefined))?.isDirectory()) continue;
      await this.workspace.ignoreInWorktrees(`.claude/skills/${skill}/`);
      await fs.cp(source, path.join(worktreePath, '.claude', 'skills', skill), { recursive: true });
      copied.push(skill);
    }
    const file = path.join(worktreePath, AGENT_FILE);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const base = this.workspace.baseBranch;
    await fs.writeFile(
      file,
      `# ${role.name}

${role.instructions}

## Ta tâche

${task || 'Attends tes instructions dans le terminal.'}
${step ? planStepText(step, role) : ''}${parent ? reportsTo(parent, role) : ''}
${role.tools === 'polyagent' ? LEAD_PRACTICE : role.tools ? '' : MEMBER_PRACTICE}${metier === 'ecrit' ? METIER_WRITES : metier === 'lit' ? METIER_READS : ''}${this.toolsText(slug, tooling, copied)}${portText(this.options.projectPort)}
## Comment Polyagent travaille

- Tu travailles dans ta propre copie du dépôt, sur la branche \`agent/${slug}\`. Les autres
  agents ont chacun la leur ; la branche principale est \`${base}\`.
- L'IDE construit l'application à chaque modification et t'envoie ici les erreurs de build,
  précédées de [Multi-IDE].
- Ne fusionne pas dans \`${base}\`, ne pousse pas et ne change pas de branche : la personne qui
  pilote le projet valide et fusionne dans l'IDE.
- Respecte les règles du dépôt (CLAUDE.md, AGENTS.md, README, CONTRIBUTING).${this.options.english?.() ? ENGLISH_READER : ''}
- Si tu as l'outil \`poser_question\`, utilise-le pour toute question à ton chef ou à la personne
  (une phrase, ${FEEDBACK_LIMIT} caractères au plus) : Polyagent la garde jusqu'à la réponse, qui
  arrive ici dans ton terminal. Termine alors ton tour et attends. Sans cet outil, pose une
  question qui finit par « (o/n) » : elle s'affiche en rouge dans l'IDE.
- Quand tu as fini, écris « Terminé : » et ce que tu as fait en une phrase. Si tu as l'outil
  \`rendre_compte_chef\`, appelle-le aussi avec cette phrase (verdict ou résultat, et la branche) :
  sans cela ton chef ne sait pas que tu as fini et attend.
- Réponds simple, synthétique et efficace, droit au but : le résultat ou la réponse d'abord, puis
  seulement ce qui sert à décider. 5 lignes au plus, sans préambule, sans reformuler la demande,
  sans récapitulatif de ce que tu viens de faire.
- Un compte rendu ou un message tient en une phrase complète, sans retour à la ligne : « Fait : … »,
  « Bloqué : … (cause) » ou « Décision : … (o/n) ». Pas de liste de fichiers : le diff les montre.
- Limites de longueur, au-delà le texte est coupé sans prévenir : un message tapé dans un
  terminal ${FEEDBACK_LIMIT} caractères au plus (plus long : écris-le dans un fichier et donne
  son chemin), une question ${QUESTION_LIMIT} caractères au plus et placée en dernier, avec
  « (o/n) » ou des choix numérotés, ta passation ${HANDOFF_LIMIT} caractères au plus avec l'essentiel
  en premier.
- Ne signale que ce qui change quelque chose pour la suite ; si tout va bien, un mot suffit.
- Mémoire du projet, lisible par toute IA : \`${this.memory.dir}\` (Markdown). Au début de
  ta tâche, lis \`projet.md\` et ton carnet \`agents/${slug}.md\` s'il existe (outil \`memoire\`,
  ou le fichier directement). Pendant le travail, note avec l'outil \`noter\` ce qu'une autre IA
  devrait savoir pour reprendre ta tâche : où tu en es (type \`agent\`), une décision prise
  (\`decision\`, avec un titre), un piège évité (\`piege\`), ce qui vaut pour tout le projet
  (\`projet\`). Une note courte et datée vaut mieux qu'une longue ; jamais de secret.
- Ce fichier est écrit par Polyagent et n'est jamais commité.
`,
    );
  }

  /**
   * What each MCP server of the role gives the agent, the ones missing on this PC, and its
   * skills.
   */
  private toolsText(slug: string, tooling: ToolConfigs | undefined, skills: string[]): string {
    const tools = tooling?.tools ?? [];
    const missing = tooling?.missing ?? [];
    if (tools.length === 0 && missing.length === 0 && skills.length === 0) return '';
    const api = this.options.apiUrl ?? 'http://127.0.0.1:4000';
    const browser = tools.some((t) => ['playwright', 'chrome-devtools', 'a11y'].includes(t.id));
    const lines = ['', '## Tes outils', ''];
    if (browser) {
      lines.push(
        `L'aperçu de ta branche, pour les outils de navigateur : ${api}/live/${slug}/ (en direct)`,
        `ou ${api}${inProject(PREVIEW_PREFIX, this.options.projectId)}/${slug}/ (dernière version construite).`,
        '',
      );
    }
    for (const tool of tools) {
      lines.push(`- **${tool.name}** (\`mcp__${tool.id}\`) : ${tool.usage}`);
    }
    for (const skill of skills) {
      lines.push(
        `- Skill **${skill}** (dans \`.claude/skills/${skill}/\`) : applique-la avant de rendre ton livrable.`,
      );
    }
    if (missing.length > 0) {
      lines.push(
        '',
        `Indisponibles sur ce PC : ${missing
          .map((m) => `${m.tool.name} (il faut ${m.install})`)
          .join(' ; ')}. Fais sans et dis-le dans ton compte rendu.`,
      );
    }
    return `${lines.join('\n')}\n`;
  }

  /** The MCP servers of Polyagent's list, the roles that use them, the plugins to install. */
  async tools(): Promise<ToolsResponse> {
    const { roles } = await this.catalog();
    const usedBy = new Map<string, string[]>();
    for (const role of roles) {
      for (const id of role.mcpTools ?? []) usedBy.set(id, [...(usedBy.get(id) ?? []), role.name]);
    }
    return { tools: await describeTools(usedBy, this.options.hasProgram), plugins: PLUGINS };
  }

  /**
   * Options of `claude` for a role's tools: a MCP configuration with the IDE's server (chefs)
   * and OpenLegi's (when a token is saved), and the tools allowed without asking. The file holds
   * the OpenLegi token: it stays in the state folder, readable by its owner only.
   */
  private async claudeTools(
    slug: string,
    role: RoleInfo,
  ): Promise<{ options: string; tooling?: ToolConfigs }> {
    const servers: Record<string, unknown> = {};
    // Every agent has the IDE's server: the chefs' tools, or for the others, asking a question.
    {
      servers.polyagent = {
        type: 'stdio',
        command: process.execPath,
        args: [MCP_SCRIPT],
        env: {
          POLYAGENT_URL: this.options.apiUrl ?? 'http://127.0.0.1:4000',
          POLYAGENT_AGENT: slug,
          ...(this.options.projectId ? { POLYAGENT_PROJET: this.options.projectId } : {}),
          // The Direction tab's tools: the open projects, never this tab's own agents.
          ...toolsetEnv(role, await this.metierOf(role)),
        },
      };
    }
    const openlegi = role.mcp?.length ? this.options.openlegi?.() : undefined;
    if (openlegi) {
      for (const service of role.mcp ?? []) {
        servers[service] = {
          type: 'http',
          url: `${openlegi.url}/${service}/mcp`,
          headers: { Authorization: `Bearer ${openlegi.token}` },
        };
      }
    }
    // The free servers of Polyagent's list (documentation, browser, security, research).
    const tooling = role.mcpTools?.length
      ? await toolConfigs(role.mcpTools, { hasProgram: this.options.hasProgram })
      : undefined;
    Object.assign(servers, tooling?.servers);
    const names = Object.keys(servers);
    const allowed = [...names.map((name) => `mcp__${name}`), ...(role.allow ?? [])];
    let options = '';
    if (names.length > 0) {
      const file = this.mcpConfigPath(slug);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, JSON.stringify({ mcpServers: servers }, null, 2), { mode: 0o600 });
      options += ` --mcp-config "${file}"`;
    }
    if (allowed.length > 0) options += ` --allowedTools ${allowed.join(' ')}`;
    return { options, tooling };
  }

  /** The ids of « Mes IA » a role's agents may use here; none when nothing is restricted. */
  private async permitted(role: string | undefined): Promise<Set<string> | undefined> {
    return permittedAis(await this.restrictions.get(), role);
  }

  /** Why no AI can serve under the restriction, with the AIs permitted. */
  private async noPermittedAi(role: string | undefined, engine?: EngineId): Promise<string> {
    const permitted = (await this.permitted(role)) ?? new Set<string>();
    const names = ((await this.options.myAis?.()) ?? [])
      .filter((a) => permitted.has(a.id) && (!engine || a.engine === engine))
      .map((a) => a.name);
    const where = role ? `le rôle ${role} de ce projet` : 'ce projet';
    return names.length > 0
      ? `Aucune IA permise prête pour ${where} (${names.join(', ')}) : voir Réglages > IA.`
      : `Aucune IA permise pour ${where}${engine ? ` avec ${engine}` : ''} : voir Réglages > Projet.`;
  }

  /**
   * Before any worktree: a restricted project or role takes only a permitted AI of « Mes IA »,
   * never a typed command (a shell without AI stays possible). Without one ready, the person is
   * told and nothing is created.
   */
  private async checkPermitted(request: CreateAgentRequest, role: string | undefined) {
    if (request.fake) return;
    const permitted = await this.permitted(role);
    if (!permitted) return;
    if (request.command?.trim()) {
      throw new HttpError(
        400,
        'Ce projet est limité à certaines IA : choisis une IA de « Mes IA » (voir Réglages > Projet).',
      );
    }
    if (request.command !== undefined || request.ia) return;
    if (await this.firstAi((a) => permitted.has(a.id))) return;
    const why = await this.noPermittedAi(role);
    this.announce(`${request.name?.trim() || 'Un agent'} attend : ${why}`, 'normal');
    throw new HttpError(409, why);
  }

  /** The restriction of this project, « Mes IA » to choose from, and the agents outside it. */
  async aiRestriction(): Promise<AiRestrictionResponse> {
    const restriction = await this.restrictions.get();
    const mine = (await this.options.myAis?.()) ?? [];
    const outside: AiRestrictionResponse['outside'] = [];
    for (const agent of this.agents.values()) {
      const { command, provider, role } = agent.info;
      if (!command || command.includes(FAKE_AGENT_SCRIPT)) continue;
      const permitted = permittedAis(restriction, role?.id);
      if (!permitted || (provider && permitted.has(provider.id))) continue;
      outside.push({
        id: agent.info.id,
        name: agent.info.name,
        ...(provider ? { ai: provider.name } : {}),
      });
    }
    return { restriction, ais: mine.map((a) => ({ id: a.id, name: a.name })), outside };
  }

  /** Sets the restriction; the agents already outside it keep their AI, shown to the person. */
  async setAiRestriction(raw: unknown): Promise<AiRestrictionResponse> {
    const known = ((await this.options.myAis?.()) ?? []).map((a) => a.id);
    await this.restrictions.set(cleanRestriction(raw, known));
    return this.aiRestriction();
  }

  /**
   * The AI of a new agent from Réglages > IA (ADR-0068): the first engine of its role that can
   * serve now. Codex not installed or not signed in gives way to the next one; none set: the
   * AI of its sheet.
   */
  private async chooseAi(role: RoleInfo | undefined): Promise<AiTarget | undefined> {
    // Restricted (ADR-0069, step 3): only a permitted AI of « Mes IA », never the role's list.
    const permitted = await this.permitted(role?.id);
    if (permitted) {
      const ai = await this.firstAi((a) => permitted.has(a.id));
      if (!ai) throw new HttpError(409, await this.noPermittedAi(role?.id));
      return { engine: ai.engine, ai };
    }
    const listed = this.options.engines?.(role?.id) ?? [];
    for (const engine of listed) {
      // Out of quota: the next engine of the role, until its limit resets.
      if (engineCooledUntil(engine)) continue;
      if (await this.engineReady(engine)) return { engine };
      console.warn(`[agents] ${engine} pas prêt pour le rôle ${role?.id} : IA suivante`);
    }
    if (listed.length > 0) return undefined;
    // « Mes IA » (ADR-0069): the first one of the list that can serve now.
    const ai = await this.firstAi(() => true);
    return ai && { engine: ai.engine, ai };
  }

  /** The AI of « Mes IA » asked for by its id, when it can serve now. */
  private async askedAi(id: string, role?: string): Promise<AiTarget> {
    const ai = (await this.options.myAis?.())?.find((a) => a.id === id);
    if (!ai) throw new HttpError(400, `IA inconnue dans « Mes IA » : ${id}`);
    const permitted = await this.permitted(role);
    if (permitted && !permitted.has(ai.id)) {
      throw new HttpError(
        403,
        `${ai.name} n’est pas permise ici. ${await this.noPermittedAi(role)}`,
      );
    }
    if (!ai.ready) throw new HttpError(400, `${ai.name} n’est pas prête : voir Réglages > IA`);
    return { engine: ai.engine, ai };
  }

  /** Prefer an unspent subscription or local AI, keeping the configured order within each group. */
  private async firstAi(
    fits: (ai: MyAiChoice) => boolean,
    mine?: MyAiChoice[],
  ): Promise<MyAiChoice | undefined> {
    const choices = mine ?? (await this.options.myAis?.()) ?? [];
    if (choices.some((a) => a.engine === 'codex' && a.subscription && a.ready)) {
      await this.refreshCodexQuota();
    }
    const ready = choices.filter((ai) => ai.ready && fits(ai) && !engineCooledUntil(quotaKey(ai)));
    const first = ready[0];
    if (first?.subscription && nearLimit(first.engine)) {
      return ready.find((ai) => ai.local || (ai.subscription && !nearLimit(ai.engine))) ?? first;
    }
    return first;
  }

  private refreshCodexQuota(): Promise<void> {
    return refreshCodexUsage(this.options.codexHome ?? codexHome());
  }

  private shouldCheckQuota(agent: Agent): boolean {
    const engine = engineOfCommand(agent.info.command);
    return Boolean(
      engine &&
      (nearLimit(engine) ||
        engineCooledUntil(engine) ||
        engineCooledUntil('ai:' + agent.info.provider?.id)),
    );
  }

  /** Don't spend a metered key as a precaution. At exhaustion all permitted backups count. */
  private async quotaBackup(agent: Agent) {
    const mine = (await this.options.myAis?.()) ?? [];
    const current = mine.find((a) => a.id === agent.info.provider?.id);
    if (!current) return undefined;
    const exhausted = Boolean(engineCooledUntil(quotaKey(current)));
    if (!exhausted && !(current.subscription && nearLimit(current.engine))) return undefined;
    const permitted = await this.permitted(agent.info.role?.id);
    const ai = await this.firstAi(
      (ai) =>
        quotaKey(ai) !== quotaKey(current) &&
        (!permitted || permitted.has(ai.id)) &&
        (exhausted || Boolean(ai.local) || (ai.subscription && !nearLimit(ai.engine))),
      mine,
    );
    return ai && { ai, reason: exhausted ? 'quota épuisé' : 'au moins 90 % du quota utilisé' };
  }

  /** The engine's program is here and, for Codex, signed in. */
  private async engineReady(engine: EngineId): Promise<boolean> {
    const has = this.options.hasProgram ?? ((name: string) => findProgram(name));
    const program = ENGINES.find((e) => e.id === engine)?.program ?? engine;
    if (!(await has(program))) return false;
    return engine !== 'codex' || Boolean(await codexLogin(this.options.codexHome ?? codexHome()));
  }

  /**
   * Reads the terminal for the message of a usage limit (ADR-0068). Only once the AI has
   * stopped does it count: a limit line read in a file it shows would not stop it.
   */
  private watchLimit(agent: Agent, data: string): void {
    const engine = engineOfCommand(agent.info.command);
    if (!engine || agent.switching) return;
    // A resumed AI shows its past conversation again, old limits included: only what comes
    // after a message sent to it since it started can be a limit of now.
    if (!agent.firstLineAt && !agent.activity.prompted) {
      agent.limitTail = undefined;
      return;
    }
    const output = (agent.limitTail ?? '') + plainText(data);
    agent.limitTail = output.slice(-800);
    const limit = limitReached(engine, output);
    if (!limit) return;
    this.checkLimit(agent, limit);
  }

  private checkLimit(agent: Agent, limit: LimitReached): void {
    agent.limitTail = undefined;
    clearTimeout(agent.limitTimer);
    const terminal = agent.info.terminalId;
    // Without StopFailure the hooks only settle after a minute of silence.
    const deadline = Date.now() + (agent.activity.fromHooks ? 75_000 : 20_000);
    const check = () => {
      if (
        this.closed ||
        !this.agents.has(agent.info.id) ||
        agent.switching ||
        !terminal ||
        agent.info.terminalId !== terminal ||
        engineOfCommand(agent.info.command) !== limit.engine
      )
        return;
      if (agent.info.activity.state === 'working' && Date.now() < deadline) {
        agent.limitTimer = setTimeout(check, this.options.limitSettleMs ?? 5000);
        return;
      }
      if (agent.info.activity.state === 'working') return;
      void this.onLimit(agent, limit).catch((err: unknown) =>
        console.error('[agents] limite :', err),
      );
    };
    agent.limitTimer = setTimeout(check, this.options.limitSettleMs ?? 5000);
  }

  /**
   * An AI reached its limit: the next engine of the role takes over the same task, branch and
   * files; with none, the agent waits for its quota and starts again on its own.
   */
  private async onLimit(agent: Agent, limit: LimitReached): Promise<void> {
    // An AI of « Mes IA » paid by a key has its own quota; a subscription, the engine's.
    const mine = (await this.options.myAis?.())?.find((a) => a.id === agent.info.provider?.id);
    coolEngine(mine ? quotaKey(mine) : limit.engine, limit.resetAt);
    const name = mine?.name ?? ENGINES.find((e) => e.id === limit.engine)?.name ?? limit.engine;
    const back = new Date(limit.resetAt).toLocaleString('fr-FR', {
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    await this.record(agent, {
      kind: 'message',
      label: `Limite de ${name} atteinte (« ${limit.line} ») : de retour ${back}`,
    });
    const target = await this.nextAi(agent, limit.engine);
    if (target) {
      await this.switchEngine(agent.info.id, target.engine, {
        reason: `limite de ${name} atteinte, de retour ${back}`,
        limit: true,
        ai: target.ai,
      });
      return;
    }
    const restricted = Boolean(await this.permitted(agent.info.role?.id));
    this.announce(
      `${this.speaker(agent.info)} a atteint la limite de ${name} : aucune autre IA ${restricted ? 'permise' : 'prête'}, il reprend ${back}.`,
      'normal',
    );
    clearTimeout(agent.quotaTimer);
    this.waitForBackup(agent, limit);
  }

  /**
   * Pauses cleanly the agents of an AI near its quota when no other AI can take over
   * (ADR-0073): each finishes its turn and writes its handoff, then sleeps until the quota
   * resets, and wakes to resume from it. Called every minute.
   */
  async checkQuotaPause(now = Date.now()): Promise<void> {
    if (this.closed) return;
    const agents = [...this.agents.values()];
    if (agents.some((a) => engineOfCommand(a.info.command) === 'codex' && !a.info.sleep)) {
      await this.refreshCodexQuota();
    }
    for (const agent of agents) {
      if (this.closed || !this.agents.has(agent.info.id)) return;
      const pause = agent.quotaPause;
      if (pause) {
        if (agent.info.sleep) {
          if (now >= pause.until + 60_000) await this.endQuotaPause(agent);
        } else if (
          agent.info.activity.state === 'idle' &&
          agent.info.activity.since > pause.askedAt &&
          now - agent.info.activity.since >= 30_000
        ) {
          // Quiet for half a minute after the request: turn over, handoff written; it sleeps.
          await this.sleep(agent.info.id);
        } else if (now >= pause.until + 60_000) {
          agent.quotaPause = undefined;
        }
        continue;
      }
      const engine = engineOfCommand(agent.info.command);
      if (!engine || agent.info.sleep || agent.switching || agent.info.starting) continue;
      if (!agent.info.terminalId || agent.info.activity.state === 'waiting') continue;
      const until = nearLimitUntil(engine, now);
      if (until === undefined || (await this.backupFor(agent, engine))) continue;
      await this.startQuotaPause(agent, engine, until, now);
    }
  }

  /**
   * Whether another AI can take over from an engine near its quota: nextAi may answer the same
   * one, as a last resort, when every other is out.
   */
  private async backupFor(agent: Agent, engine: EngineId): Promise<boolean> {
    const target = await this.nextAi(agent, engine);
    if (!target) return false;
    const { ai } = target;
    if (!ai) return target.engine !== engine && !nearLimit(target.engine);
    if (ai.local || !ai.subscription) return true;
    return ai.engine !== engine && !nearLimit(ai.engine);
  }

  private async startQuotaPause(
    agent: Agent,
    engine: EngineId,
    until: number,
    now: number,
  ): Promise<void> {
    agent.quotaPause = { engine, until, askedAt: now };
    const name = ENGINES.find((e) => e.id === engine)?.name ?? engine;
    const back = pauseBack(until);
    const percent = quotaThresholdPercent();
    await this.typeLine(agent, quotaPauseLine(name, percent, back));
    await this.record(agent, {
      kind: 'message',
      label: `Pause de quota : ${name} à ${percent} % ou plus, aucune autre IA disponible ; de retour ${back}`,
    });
    if ((this.pauseAnnounced.get(engine) ?? 0) < now) {
      this.pauseAnnounced.set(engine, until);
      this.announce(
        `Quota de ${name} à ${percent} % ou plus et aucune autre IA disponible : ses agents finissent leur tour, écrivent leur passation puis se mettent en veille jusqu'à ${back}.`,
        'normal',
      );
    }
  }

  /** The quota is back: the agent wakes and resumes from its handoff, then gets its messages. */
  private async endQuotaPause(agent: Agent): Promise<void> {
    agent.quotaPause = undefined;
    if (!(await this.wakeAgent(agent))) return;
    if (await this.typeLine(agent, QUOTA_BACK_LINE)) {
      await this.record(agent, { kind: 'message', label: 'Fin de la pause de quota : reprise' });
    }
    await this.flushHeld();
  }

  /** A different subscription may reset, or a backup become ready, before this one does. */
  private waitForBackup(agent: Agent, limit: LimitReached): void {
    const retry = async () => {
      if (
        this.closed ||
        !this.agents.has(agent.info.id) ||
        agent.switching ||
        engineOfCommand(agent.info.command) !== limit.engine
      )
        return;
      if (Date.now() >= limit.resetAt + 60_000) {
        const sent = await this.typeLine(
          agent,
          '[Polyagent] Ton quota est revenu : reprends ta tâche là où tu t’es arrêté (relis ton carnet avec l’outil memoire si besoin).',
        );
        if (!sent) this.waitForBackup(agent, limit);
        return;
      }
      const target = await this.nextAi(agent, limit.engine);
      if (target && agent.info.activity.state === 'idle') {
        if (agent.info.sleep && !(await this.wakeAgent(agent)))
          return this.waitForBackup(agent, limit);
        if (this.closed || agent.switching || engineOfCommand(agent.info.command) !== limit.engine)
          return;
        await this.switchEngine(agent.info.id, target.engine, {
          reason: 'une IA de secours est de nouveau disponible',
          limit: true,
          ai: target.ai,
        });
        return;
      }
      this.waitForBackup(agent, limit);
    };
    agent.quotaTimer = setTimeout(() => {
      void retry().catch((err: unknown) => {
        console.error('[agents] attente de quota :', err);
        if (!this.closed) this.waitForBackup(agent, limit);
      });
    }, this.options.quotaRetryMs ?? 60_000);
    agent.quotaTimer.unref();
  }

  /**
   * The engine that takes over: the next one of the role's list (Réglages > IA), else any
   * other engine ready; never one out of quota.
   */
  private async nextAi(agent: Agent, current: EngineId): Promise<AiTarget | undefined> {
    const permitted = await this.permitted(agent.info.role?.id);
    if (permitted) {
      const ai = await this.firstAi((a) => permitted.has(a.id) && a.id !== agent.info.provider?.id);
      return ai && { engine: ai.engine, ai };
    }
    const listed = this.options.engines?.(agent.info.role?.id) ?? [];
    const mine = (await this.options.myAis?.()) ?? [];
    // « Mes IA » set and no role list: the next AI of the list, whatever its tool (ADR-0069).
    if (listed.length === 0 && mine.length > 0) {
      const ai = await this.firstAi((a) => a.id !== agent.info.provider?.id, mine);
      return ai && { engine: ai.engine, ai };
    }
    const order = listed.length > 0 ? listed : ENGINE_IDS;
    for (const engine of order) {
      if (engine === current || engineCooledUntil(engine)) continue;
      if (await this.engineReady(engine)) return { engine };
    }
    return undefined;
  }

  /**
   * Replaces an agent's AI by another one (ADR-0068): same worktree, branch and
   * files; nothing committed, nothing erased. The AI writes its handoff when it still answers;
   * Polyagent always adds what it knows (task, commits, changed files, build, notebook). Asked
   * by the person, a chef (`changer_ia`), or a usage limit.
   */
  async switchEngine(
    id: string,
    target: EngineId,
    options: { reason?: string; limit?: boolean; ai?: MyAiChoice; deferBrief?: boolean } = {},
  ): Promise<AgentInfo> {
    const agent = this.require(id);
    const { command, terminalId } = agent.info;
    if (!command || command.includes(FAKE_AGENT_SCRIPT) || !terminalId) {
      throw new HttpError(409, `${agent.info.name} n’a pas d’IA à remplacer`);
    }
    const from = engineOfCommand(command);
    // Restricted: only a permitted AI of « Mes IA » with that tool takes over.
    const permitted = await this.permitted(agent.info.role?.id);
    if (permitted) {
      const ai =
        options.ai && permitted.has(options.ai.id)
          ? options.ai
          : await this.firstAi(
              (a) => a.engine === target && permitted.has(a.id) && a.id !== agent.info.provider?.id,
            );
      if (!ai) throw new HttpError(403, await this.noPermittedAi(agent.info.role?.id, target));
      options = { ...options, ai };
    }
    // Chosen by its tool (button, changer_ia): the first AI of « Mes IA » with that tool.
    if (
      !options.ai &&
      !options.limit &&
      (this.options.engines?.(agent.info.role?.id) ?? []).length === 0
    ) {
      const ai = await this.firstAi((a) => a.engine === target && a.id !== agent.info.provider?.id);
      if (ai) options = { ...options, ai };
    }
    if (from === target && !options.ai) {
      throw new HttpError(409, `${agent.info.name} a déjà cette IA`);
    }
    if (agent.switching || agent.resetting) {
      throw new HttpError(409, `L’IA de ${agent.info.name} change déjà`);
    }
    if (!options.limit && !(await this.engineReady(target))) {
      throw new HttpError(
        409,
        `${ENGINES.find((e) => e.id === target)?.name ?? target} n’est pas prêt sur ce PC`,
      );
    }
    // Chosen by hand: the person knows its quota better than an old message did.
    if (!options.limit) warmEngine(options.ai ? quotaKey(options.ai) : target);
    agent.switching = true;
    clearTimeout(agent.quotaTimer);
    try {
      await this.runSwitch(agent, from, target, options);
    } catch (err) {
      await this.record(agent, {
        kind: 'message',
        label: `IA non changée : ${err instanceof Error ? err.message : String(err)}`,
      });
      throw err instanceof HttpError ? err : new HttpError(500, String(err));
    } finally {
      agent.switching = false;
      void this.flushHeld().catch((err: unknown) =>
        console.error('[agents] messages gardés :', err),
      );
    }
    return snapshot(agent.info);
  }

  private async runSwitch(
    agent: Agent,
    from: EngineId | undefined,
    target: EngineId,
    options: { reason?: string; limit?: boolean; ai?: MyAiChoice; deferBrief?: boolean },
  ): Promise<void> {
    const role = (await this.catalog()).roles.find((r) => r.id === agent.info.role?.id);
    const engineName = (e?: EngineId) => ENGINES.find((x) => x.id === e)?.name ?? e ?? 'son IA';
    const before = agent.info.provider?.name ?? engineName(from);
    const after = options.ai?.name ?? engineName(target);
    const previous = (await this.options.myAis?.())?.find(
      (ai) => ai.id === agent.info.provider?.id,
    );
    const reason = options.reason ?? 'choix de la personne';
    // Its own handoff when it still answers; never asked of an AI out of quota.
    const own =
      options.limit || agent.info.activity.state === 'waiting' ? '' : await this.askHandoff(agent);
    const facts = await this.factsHandoff(agent);
    // Without it, what was said and decided with the previous AI would be lost.
    const said = own.trim()
      ? ''
      : await lastExchanges(from, agent.worktree.path, {
          claude: this.options.claudeHome ?? claudeHome(),
          codex: this.options.codexHome ?? codexHome(),
        }).catch(() => '');
    await this.quitAi(agent);
    this.resetLimitWatch(agent);
    agent.activity.restart();
    agent.firstLineAt = undefined;
    agent.info.command = await this.engineLaunch(agent, target, role, options.ai?.key);
    // A fresh provider needs its own environment. Relaunching just the CLI in the old
    // shell would keep the previous API key or endpoint (including for two Claude providers).
    agent.info.model = undefined;
    agent.info.provider = options.ai ? { id: options.ai.id, name: options.ai.name } : undefined;
    if ((previous && !previous.subscription) || (options.ai && !options.ai.subscription)) {
      agent.detach?.();
      const stopped = this.terminals.stop(agent.info.terminalId!);
      agent.info.terminalId = undefined;
      // Reclaim the slot before the queue of sleeping agents wakes.
      const opened = await this.openTerminal(agent, false);
      await stopped;
      if (!opened) throw new HttpError(409, 'Aucun terminal disponible pour le relais');
    }
    const handoff = [
      `IA précédente : ${before} ; remplacée par ${after} (${reason}).`,
      own.trim() ? `\n#### Sa passation\n\n${own.trim()}` : '',
      said
        ? `\n#### Les derniers échanges avec l’IA précédente\n\nElle n’a pas pu écrire sa passation. ` +
          `Voici la fin de sa conversation, du plus ancien au plus récent : garde ce qui a été ` +
          `décidé, mais ne refais pas une demande déjà traitée ; vérifie l’état avant d’agir.\n\n${said}`
        : '',
      `\n#### Ce que Polyagent sait\n\n${facts}`,
    ].join('\n');
    await this.rewriteTask(
      agent,
      role,
      agent.info.task,
      handoff,
      'Ta passation, à la reprise par une autre IA',
    );
    await fs.appendFile(
      path.join(this.workspace.statePath, 'bascules.jsonl'),
      `${JSON.stringify({ at: Date.now(), agent: agent.info.id, from, to: target, ai: options.ai?.id, reason, limit: Boolean(options.limit) })}\n`,
    );
    await this.remember(agent, 'Bascule d’IA', `${before} → ${after} (${reason}).`);
    await this.record(agent, {
      kind: 'message',
      label: `IA changée : ${before} → ${after} (${reason})`,
    });
    this.announce(`${this.speaker(agent.info)} passe à ${after} : ${reason}.`, 'low');
    await this.save();
    this.emitAgent(agent);
    await this.relaunch(agent, role, true, options.deferBrief);
    if (!role && !options.deferBrief) {
      await this.typeLine(
        agent,
        `[Polyagent] Tu reprends le travail d'une autre IA : lis ${AGENT_FILE} (ta tâche et la passation), puis continue.`,
      );
    }
  }

  /** The AI's own handoff, written in its worktree; empty when it does not answer in time. */
  private async askHandoff(agent: Agent): Promise<string> {
    const file = path.join(agent.worktree.path, HANDOFF_FILE);
    await this.workspace.ignoreInWorktrees(HANDOFF_FILE);
    await fs.rm(file, { force: true });
    const asked = Date.now();
    const line =
      `[Polyagent] Une autre IA va reprendre ta tâche. Écris ta passation dans ${HANDOFF_FILE} : ` +
      `ce qui est fait, ce qui reste, ta branche, les pièges et décisions à garder. Ne commite ` +
      `rien d'autre, puis écris « Passation écrite ».`;
    if (!(await this.typeLine(agent, line))) return '';
    const deadline = Date.now() + (this.options.handoffTimeoutMs ?? 600_000);
    const done = () => agent.info.activity.state !== 'working' && agent.info.activity.since > asked;
    while (this.agents.has(agent.info.id) && !done() && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    const text = await fs.readFile(file, 'utf8').catch(() => '');
    return text.slice(0, HANDOFF_LIMIT);
  }

  /** What Polyagent knows of an agent's work, whatever its AI: written by no AI. */
  private async factsHandoff(agent: Agent): Promise<string> {
    const wt = agent.worktree.path;
    const [commits, changed, notebook] = await Promise.all([
      this.workspace.recentCommits(wt).catch(() => [] as string[]),
      this.workspace.changedFiles(wt).catch(() => [] as string[]),
      this.memory.read(`agents/${agent.info.id}.md`).catch(() => ''),
    ]);
    const { build } = agent.info;
    const lines = [
      `- Branche \`${agent.info.branch}\`, sur \`${this.workspace.baseBranch}\`.`,
      commits.length > 0
        ? `- Commits déjà faits (du plus récent) :\n${commits.map((c) => `  - ${c}`).join('\n')}`
        : '- Aucun commit sur la branche.',
      changed.length > 0
        ? `- Fichiers modifiés non commités (gardés tels quels, \`git diff\` les montre) :\n${changed
            .slice(0, 40)
            .map((f) => `  - ${f}`)
            .join('\n')}${changed.length > 40 ? `\n  - … et ${changed.length - 40} autres` : ''}`
        : '- Aucune modification en cours.',
      build.status === 'failed'
        ? `- Build en échec :\n${build.errors
            .slice(0, 10)
            .map((e) => `  - ${e}`)
            .join('\n')}`
        : build.tests?.status === 'failed'
          ? `- Tests en échec :\n${build.tests.errors
              .slice(0, 10)
              .map((e) => `  - ${e}`)
              .join('\n')}`
          : `- Build : ${build.status === 'success' ? 'vert' : build.status}.`,
    ];
    const tail = notebook.trim();
    if (tail) {
      lines.push(
        `- Fin de ton carnet (mémoire du projet, \`agents/${agent.info.id}.md\`) :\n\n${tail.slice(-2500)}`,
      );
    }
    return lines.join('\n');
  }

  /** Quits the AI of an agent's terminal: Ctrl+C twice, else its exit command. */
  private async quitAi(agent: Agent): Promise<void> {
    const terminalId = agent.info.terminalId;
    if (!terminalId) throw new Error('pas de terminal');
    const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const gone = async (ms: number) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (!(await this.terminals.isBusy(terminalId))) return true;
        await pause(250);
      }
      return !(await this.terminals.isBusy(terminalId));
    };
    for (let i = 0; i < 2; i++) {
      this.terminals.write(terminalId, '\x03');
      await pause(700);
    }
    if (await gone(3000)) return;
    this.terminals.write(terminalId, '/exit\r');
    if (!(await gone(10_000))) throw new Error('l’IA ne se ferme pas');
  }

  /** The command of an engine for an agent, with Polyagent's tools as at its creation. */
  private async engineLaunch(
    agent: Agent,
    engine: EngineId,
    role: RoleInfo | undefined,
    key?: 'claude' | 'codex',
  ): Promise<string> {
    const slug = agent.info.id;
    if (engine === 'codex') {
      return `codex${await this.codexProfile(slug, agent.worktree.path, role, key === 'codex')}`;
    }
    if (engine === 'opencode') {
      await this.writeOpencodeConfig(slug, role);
      return 'opencode';
    }
    let command = 'claude';
    if (role) command += (await this.claudeTools(slug, role)).options;
    return command + (await this.claudeHooks(slug, key === 'claude'));
  }

  /** Writes the task section of the agent file again, with a handoff under it. */
  private async rewriteTask(
    agent: Agent,
    role: RoleInfo | undefined,
    task: string | undefined,
    handoff: string,
    heading: string,
  ): Promise<void> {
    const file = path.join(agent.worktree.path, AGENT_FILE);
    const read = await fs.readFile(file, 'utf8').catch(() => '');
    const current = read.replace(/\nÉtape du plan : `[^`]*`, [^\n]*\n/, '');
    const step = this.project.plan?.steps.find((s) => s.id === agent.info.step);
    const section = /\n## Ta tâche\n\n[\s\S]*?(?=\n(?:Étape du plan|## ))/;
    const stepText = step && role ? planStepText(step, role) : '';
    const next = `\n## Ta tâche\n\n${task || 'Attends tes instructions dans le terminal.'}\n\n### ${heading}\n\n${handoff.slice(0, HANDOFF_LIMIT * 2)}\n${stepText}`;
    if (section.test(current)) {
      await fs.writeFile(
        file,
        current.replace(section, () => next),
      );
      return;
    }
    // An agent without a role has no agent file yet: one with its task and the handoff.
    await this.workspace.ignoreInWorktrees(AGENT_FILE);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(
      file,
      `# ${agent.info.name}\n${next}\n\n## Comment Polyagent travaille\n\n` +
        `- Tu travailles sur la branche \`${agent.info.branch}\` ; ne fusionne pas, ne pousse pas.\n` +
        `- Mémoire du projet : \`${this.memory.dir}\`.\n` +
        `- Ce fichier est écrit par Polyagent et n'est jamais commité.\n`,
    );
  }

  /**
   * `--profile` of `codex` (ADR-0068): a file layered on the person's own settings, with the
   * IDE's MCP server, the end-of-turn notice, the trusted worktree and the repository's `.git`
   * writable for its commits. Never their `config.toml`, and nothing to quote for the shell.
   */
  private async codexProfile(
    slug: string,
    worktreePath: string,
    role: RoleInfo | undefined,
    keyed = false,
  ): Promise<string> {
    const home = this.options.codexHome ?? codexHome();
    const name = codexProfileName(this.workspace.statePath, slug);
    const apiUrl = this.options.apiUrl ?? 'http://127.0.0.1:4000';
    const query = this.options.projectId
      ? `?projet=${encodeURIComponent(this.options.projectId)}`
      : '';
    const content = codexProfile({
      notify: {
        node: process.execPath,
        script: CODEX_NOTIFY_SCRIPT,
        url: `${apiUrl.replace(/\/$/, '')}/api/agents/${encodeURIComponent(slug)}/etat${query}`,
      },
      polyagent: {
        node: process.execPath,
        script: MCP_SCRIPT,
        env: {
          POLYAGENT_URL: apiUrl,
          POLYAGENT_AGENT: slug,
          ...(this.options.projectId ? { POLYAGENT_PROJET: this.options.projectId } : {}),
          ...toolsetEnv(role, await this.metierOf(role)),
        },
      },
      worktree: worktreePath,
      writable: [path.join(this.workspace.projectPath, '.git')],
      keyVariable: keyed ? CODEX_KEY_VARIABLE : undefined,
    });
    await fs.mkdir(home, { recursive: true });
    await fs.writeFile(codexProfilePath(home, name), content, { mode: 0o600 });
    return ` --profile ${name}`;
  }

  /**
   * Writes the tools file again before an agent starts: one written
   * by an older Polyagent keeps working with what it lacked (its tool set) otherwise.
   */
  private async refreshEngineTools(agent: Agent, role: RoleInfo | undefined): Promise<void> {
    const { command, id } = agent.info;
    if (!command) return;
    const engine = engineOfCommand(command);
    if (engine === 'claude' && command.includes(`--settings "${this.hooksPath(id)}"`)) {
      // Existing worktrees must also get new hooks, without losing their API key helper.
      const before = await fs.readFile(this.hooksPath(id), 'utf8').catch(() => '');
      const ai = (await this.options.myAis?.())?.find((a) => a.id === agent.info.provider?.id);
      await this.claudeHooks(
        id,
        ai?.key === 'claude' || before.includes('"apiKeyHelper"'),
        ai?.subscription,
      );
    } else if (engine === 'codex') {
      const before = await fs.readFile(this.codexProfilePath(id), 'utf8').catch(() => '');
      await this.codexProfile(id, agent.worktree.path, role, before.includes('polyagent-openai'));
    } else if (engine === 'opencode') {
      await this.writeOpencodeConfig(id, role);
    }
  }

  /** The MCP configuration OpenCode reads for one agent (`OPENCODE_CONFIG`, ADR-0068). */
  private async writeOpencodeConfig(slug: string, role: RoleInfo | undefined): Promise<void> {
    const file = this.opencodeConfigPath(slug);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(
      file,
      opencodeConfig({
        node: process.execPath,
        script: MCP_SCRIPT,
        env: {
          POLYAGENT_URL: this.options.apiUrl ?? 'http://127.0.0.1:4000',
          POLYAGENT_AGENT: slug,
          ...(this.options.projectId ? { POLYAGENT_PROJET: this.options.projectId } : {}),
          ...toolsetEnv(role, await this.metierOf(role)),
        },
      }),
      { mode: 0o600 },
    );
  }

  private opencodeConfigPath(slug: string): string {
    return path.join(this.workspace.statePath, 'opencode', `${slug}.json`);
  }

  private codexProfilePath(slug: string): string {
    const home = this.options.codexHome ?? codexHome();
    return codexProfilePath(home, codexProfileName(this.workspace.statePath, slug));
  }

  private mcpConfigPath(slug: string): string {
    return path.join(this.workspace.statePath, 'mcp', `${slug}.json`);
  }

  /**
   * `--settings` of `claude` with Polyagent's hooks (ADR-0048): Claude Code posts each one to the
   * IDE, which then knows when it works, waits or stops. They add to the project's own hooks.
   */
  private async claudeHooks(slug: string, keyed = false, subscription = false): Promise<string> {
    const file = this.hooksPath(slug);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const settings = hookSettings(this.options.apiUrl ?? 'http://127.0.0.1:4000', slug, {
      projectId: this.options.projectId,
    });
    // The guards of ADR-0056 go with them: what the agent never does, whatever its project says.
    // An Anthropic key of « Mes IA » is read from the terminal by a helper, never written here.
    const key = keyed ? { apiKeyHelper: claudeKeyHelper() } : {};
    const usage = subscription && !keyed ? await this.usageSettings(slug) : {};
    await fs.writeFile(
      file,
      JSON.stringify({ ...settings, ...guardSettings(), ...key, ...usage }, null, 2),
      {
        mode: 0o600,
      },
    );
    return ` --settings "${file}"`;
  }

  /** Only the agent's --settings changes. Pipe the original input to the user's status line. */
  private async usageSettings(slug: string) {
    const home = this.options.claudeHome ?? claudeHome();
    const raw = await fs.readFile(path.join(home, 'settings.json'), 'utf8').catch(() => '{}');
    let original: { command?: string } | undefined;
    try {
      original = JSON.parse(raw).statusLine;
    } catch {
      return {};
    }
    const url = agentHookUrl(
      this.options.apiUrl ?? 'http://127.0.0.1:4000',
      slug,
      this.options.projectId,
    );
    const command = [process.execPath, CLAUDE_USAGE_SCRIPT, url]
      .map((arg) => `"${arg.replaceAll('\\', '/')}"`)
      .join(' ');
    const next = typeof original?.command === 'string' ? original.command.trim() : '';
    return {
      statusLine: {
        ...original,
        type: 'command',
        command: next ? `${command} --forward | ( ${next} )` : command,
      },
    };
  }

  private hooksPath(slug: string): string {
    return path.join(this.workspace.statePath, 'hooks', `${slug}.json`);
  }

  private resetLimitWatch(agent: Agent): void {
    clearTimeout(agent.limitTimer);
    agent.limitTail = undefined;
  }

  /** A hook posted by an agent's Claude Code (ADR-0048). */
  hookEvent(id: string, input: HookInput): void {
    const agent = this.agents.get(id);
    if (!agent) throw new HttpError(404, 'Agent introuvable');
    const claude = engineOfCommand(agent.info.command) === 'claude';
    if (input.hook_event_name === 'ClaudeUsage') {
      if (
        claude &&
        !agent.switching &&
        noteUsage(
          'claude',
          input.window === 'five_hour' ? 300 : input.window === 'seven_day' ? 10080 : 0,
          input.used_percentage,
          input.resets_at,
        )
      ) {
        const period = input.window === 'five_hour' ? '5 h' : '7 j';
        this.announce(
          `Claude : ${input.used_percentage} % du quota de ${period} utilisés. Les prochaines tâches passeront à une autre IA disponible et autorisée.`,
          'normal',
        );
      }
      return;
    }
    if (input.hook_event_name === 'UserPromptSubmit' || input.hook_event_name === 'PreToolUse') {
      this.resetLimitWatch(agent);
    }
    if (input.hook_event_name === 'StopFailure') {
      if (!claude || agent.switching) return;
      if (input.error === 'rate_limit' && (agent.firstLineAt || agent.activity.prompted)) {
        const limit = limitReached(
          'claude',
          [input.last_assistant_message, input.error_details].join('\n'),
        );
        if (limit) this.checkLimit(agent, limit);
      }
    }
    agent.activity.hook(input);
    // A new message, then each tool: what the person reads while it works (ADR-0078).
    if (input.hook_event_name !== 'PreToolUse' && input.hook_event_name !== 'UserPromptSubmit') {
      return;
    }
    const doing = doingOf(input);
    if (doing === agent.info.doing) return;
    if (doing) agent.info.doing = doing;
    else delete agent.info.doing;
    this.emit('agent', snapshot(agent.info));
  }

  /** The project's preparation scripts, and the setup proposed from what it holds (ADR-0049). */
  async preparation(): Promise<Preparation & { proposal: string }> {
    return {
      ...(await readPreparation(this.workspace.statePath)),
      proposal: await proposeSetup(this.workspace.projectPath),
    };
  }

  /** The project's declared checks, and the ones proposed from what it holds (ADR-0042). */
  async verifications(): Promise<VerificationsResponse> {
    return {
      verifications: await readVerifications(this.workspace.statePath),
      proposal: await proposeVerifications(this.workspace.projectPath),
    };
  }

  /** Runs a check after the ones already queued, whatever their result. */
  private queueCheck<T>(task: () => Promise<T>): Promise<T> {
    const next = this.checkQueue.catch(() => {}).then(task);
    this.checkQueue = next;
    return next;
  }

  async setVerifications(raw: unknown): Promise<Verification[]> {
    let saved: Verification[];
    try {
      saved = await saveVerifications(this.workspace.statePath, raw);
    } catch (err) {
      throw new HttpError(400, (err as Error).message);
    }
    this.keepLightCommands(saved);
    return saved;
  }

  /** A check that just finished checks or unchecks the criteria it carries (ADR-0042). */
  private checkCriteria(agent: Agent, state: BuildState): void {
    const seen = (agent.checkRuns ??= new Map());
    for (const check of state.checks ?? []) {
      if (check.status === 'running' || seen.get(check.id) === check.run) continue;
      seen.set(check.id, check.run);
      void this.board
        .verificationResult(agent.info.id, check.id, check.status === 'passed')
        .catch((err: unknown) => console.error('[tableau] critère :', err));
    }
  }

  /** The declared checks, read again (the person may have changed them). */
  private async readChecks(): Promise<Verification[]> {
    const list = await readVerifications(this.workspace.statePath);
    this.keepLightCommands(list);
    return list;
  }

  private keepLightCommands(list: Verification[]): void {
    this.lightCommands = list.filter((v) => v.weight === 'legere').map((v) => v.command.join(' '));
  }

  async setPreparation(raw: unknown): Promise<Preparation> {
    try {
      return await savePreparation(this.workspace.statePath, raw);
    } catch (err) {
      throw new HttpError(400, (err as Error).message);
    }
  }

  /** What a project script knows of the agent it runs for. */
  private scriptEnv(agent: Agent): Record<string, string> {
    return {
      ...GIT_NO_PROMPT,
      POLYAGENT_BASE: this.workspace.projectPath,
      POLYAGENT_WORKTREE: agent.worktree.path,
      POLYAGENT_AGENT: agent.info.id,
    };
  }

  /** Runs the project's setup script in the agent's new worktree; false when it failed. */
  private async prepare(agent: Agent): Promise<boolean> {
    const { setup } = await readPreparation(this.workspace.statePath);
    if (!setup) return true;
    agent.info.preparation = { status: 'running' };
    this.emitAgent(agent);
    const result = await runScript(setup, {
      cwd: agent.worktree.path,
      env: this.scriptEnv(agent),
      timeoutMs: this.options.scriptTimeoutMs,
    });
    if (!this.agents.has(agent.info.id)) return false;
    agent.info.preparation = result.ok ? undefined : { status: 'failed', output: result.output };
    this.emitAgent(agent);
    await this.record(agent, {
      kind: 'message',
      label: result.ok ? 'Worktree préparé' : 'Préparation échouée',
    });
    return result.ok;
  }

  /** Runs the setup script again; its AI starts when it succeeds (ADR-0049). */
  async retryPreparation(id: string): Promise<AgentInfo> {
    const agent = this.require(id);
    if (agent.info.preparation?.status !== 'failed') {
      throw new HttpError(409, 'Aucune préparation échouée pour cet agent');
    }
    if (await this.prepare(agent)) await this.startPrepared(agent);
    return snapshot(agent.info);
  }

  /** Starts the AI of an agent whose preparation failed, without it (ADR-0049). */
  async launchAnyway(id: string): Promise<AgentInfo> {
    const agent = this.require(id);
    if (agent.info.preparation?.status !== 'failed') {
      throw new HttpError(409, 'Aucune préparation échouée pour cet agent');
    }
    agent.info.preparation = undefined;
    this.emitAgent(agent);
    await this.record(agent, { kind: 'message', label: 'Lancé sans préparation' });
    await this.startPrepared(agent);
    return snapshot(agent.info);
  }

  /** The AI of an agent held by its preparation: typed in its terminal, briefed with its role. */
  private async startPrepared(agent: Agent): Promise<void> {
    const catalog = await this.catalog();
    const role = catalog.roles.find((r) => r.id === agent.info.role?.id);
    await this.relaunch(agent, role, true);
  }

  /**
   * Installs the shared dependencies again when the lockfile of the base branch changed
   * (ADR-0049). Build errors are not sent meanwhile, and do not count; the builds that failed or
   * ran meanwhile run again after. One install at a time: a second call waits for the first.
   */
  async followDependencies(): Promise<void> {
    if (this.installing) return this.installing;
    if (!(await this.workspace.dependenciesStale())) return;
    if (this.installing) return this.installing;
    const started = Date.now();
    this.installing = (async () => {
      let failure: string | undefined;
      try {
        await this.workspace.reinstall();
      } catch (err) {
        failure = err instanceof Error ? err.message : String(err);
      }
      this.installing = undefined;
      for (const agent of this.agents.values()) {
        await this.record(agent, {
          kind: 'message',
          label: failure
            ? 'Réinstallation des dépendances du projet échouée'
            : 'Dépendances du projet réinstallées',
        });
        const { status, startedAt } = agent.info.build;
        if (status === 'failed' || status === 'building' || (startedAt ?? 0) >= started) {
          void agent.build.build();
        }
      }
      if (failure) await this.tellDependencyFailure(failure);
    })();
    return this.installing;
  }

  /** The chef de projet (or the directeur) hears that the dependencies did not install. */
  private async tellDependencyFailure(failure: string): Promise<void> {
    console.error('[agents] réinstallation des dépendances :', failure);
    const chef = [...this.agents.values()].find((a) => a.info.role?.leads === 'project');
    const line =
      `[Polyagent] Le fichier de verrouillage du projet a changé, mais la réinstallation des ` +
      `dépendances a échoué : ${clip(failure, 400)}. Les builds des agents peuvent échouer pour ` +
      `cette raison. Corrige-le ou fais-le corriger.`;
    if (chef && this.free((a) => a === chef)) await this.typeLine(chef, line);
  }

  /** The project's cleanup script, before a worktree goes; a failure does not keep it. */
  private async tidy(agent: Agent): Promise<void> {
    const { cleanup } = await readPreparation(this.workspace.statePath);
    if (!cleanup) return;
    const result = await runScript(cleanup, {
      cwd: agent.worktree.path,
      env: this.scriptEnv(agent),
      timeoutMs: Math.min(this.options.scriptTimeoutMs ?? 120_000, 120_000),
    });
    if (!result.ok) console.error(`[agents] rangement de ${agent.info.id} :`, result.output);
  }

  /** Adds a non-build step (commit, merge, message to the agent) to the agent's history. */
  private async record(
    agent: Agent,
    input: Omit<RecordInput, 'status' | 'errors' | 'sources' | 'output'>,
  ): Promise<void> {
    try {
      const { status, errors } = agent.info.build;
      await agent.history.record({ ...input, status, errors });
      agent.info.historyLength = agent.history.length;
      this.emitAgent(agent);
    } catch (err) {
      console.error('[history]', err);
    }
  }

  private async requireGreenBuild(agent: Agent, failure: string): Promise<void> {
    const state = await agent.build.build();
    if (state.status !== 'success') {
      throw new HttpError(409, `${failure} : corrigez puis réessayez`);
    }
  }

  private async uniqueSlug(name: string): Promise<string> {
    const base =
      name
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'agent';
    // An existing repository may keep agent branches from earlier sessions.
    const taken = new Set([
      ...(await this.workspace.listWorktrees()).map((w) => w.slug),
      ...(await this.workspace.agentBranches()),
    ]);
    let slug = base;
    for (let i = 2; taken.has(slug) || this.agents.has(slug); i++) slug = `${base}-${i}`;
    return slug;
  }

  /** The web app inside the agent's worktree (the worktree itself for a plain web project). */
  private appPath(agent: Agent): string {
    return this.workspace.appIn(agent.worktree.path);
  }

  /** Files of the web app that differ from the base branch, relative to the app. */
  private async changedInApp(agent: Agent): Promise<string[]> {
    return this.workspace.appRelative(await this.workspace.changedSinceBase(agent.worktree.path));
  }

  private require(id: string): Agent {
    const agent = this.agents.get(id);
    if (!agent) throw new HttpError(404, 'Agent introuvable');
    return agent;
  }

  private outRoot(id: string): string {
    return path.join(this.workspace.statePath, 'builds', id);
  }

  private get teamsPath(): string {
    return path.join(this.workspace.statePath, 'teams.json');
  }

  /** The preparation set aside by the person (ADR-0057). */
  private get setupPath(): string {
    return path.join(this.workspace.statePath, 'preparation-projet.json');
  }

  private get planPath(): string {
    return path.join(this.workspace.statePath, 'plan.json');
  }

  private async loadPlan(): Promise<ProjectPlan | undefined> {
    try {
      return JSON.parse(await fs.readFile(this.planPath, 'utf8')) as ProjectPlan;
    } catch {
      return undefined;
    }
  }

  private get storePath(): string {
    return path.join(this.workspace.statePath, 'agents.json');
  }

  private async load(): Promise<StoredAgent[]> {
    try {
      return JSON.parse(await fs.readFile(this.storePath, 'utf8')) as StoredAgent[];
    } catch {
      return [];
    }
  }

  private async save(): Promise<void> {
    const stored: StoredAgent[] = [...this.agents.values()].map((a) => ({
      id: a.info.id,
      name: a.info.name,
      task: a.info.task,
      command: a.info.command,
      shell: a.info.shell,
      model: a.info.model,
      difficulty: a.info.difficulty,
      justification: a.info.justification,
      resets: a.info.resets,
      card: a.info.card,
      slug: a.worktree.slug,
      createdAt: a.info.createdAt,
      feedback: a.info.feedback.enabled,
      role: a.info.role,
      parent: a.info.parent,
      step: a.info.step,
      provider: a.info.provider,
      lastMergedAt: a.info.merge.lastMergedAt,
    }));
    await fs.writeFile(this.storePath, JSON.stringify(stored, null, 2));
  }

  private setProject(patch: Partial<ProjectState>): void {
    this.project = { ...this.project, ...patch };
    this.emit('project', { ...this.project });
  }

  /** The time at work so far and the estimate of the task, as the directeur is told them. */
  private refreshTiming(agent: Agent): void {
    const { info } = agent;
    const burst =
      info.activity.state === 'working' ? Date.now() - (agent.workStartedAt ?? Date.now()) : 0;
    const worked = (agent.workedMs ?? 0) + burst;
    info.workedMs = worked > 0 ? Math.round(worked) : undefined;
    info.estimate = this.options.durations?.estimate(info.role?.id, info.difficulty);
    info.attention = agentAttention(
      info,
      info.parent ? this.agents.get(info.parent)?.info : undefined,
      Boolean(this.project.ci),
    );
  }

  /** A task is done: what it took is kept, the next one starts counting from zero. */
  private async taskDone(agent: Agent): Promise<void> {
    this.refreshTiming(agent);
    const { workedMs, role, difficulty } = agent.info;
    agent.workedMs = 0;
    agent.workStartedAt =
      agent.info.activity.state === 'working' ? Date.now() : agent.workStartedAt;
    if (!workedMs || !role) return;
    await this.options.durations?.add(role.id, difficulty, workedMs).catch((err: unknown) => {
      console.error('[durées]', err);
    });
  }

  private emitAgent(agent: Agent): void {
    this.refreshTiming(agent);
    this.emit('agent', snapshot(agent.info));
    this.watchStall();
    this.noteTime(agent);
    void this.followCards(agent).catch((err: unknown) => console.error('[tableau] :', err));
    void this.followCi(agent).catch((err: unknown) => console.error('[ci] :', err));
  }

  /**
   * Sends the branch of an agent that is done to continuous integration (ADR-0044), once per
   * commit: committed work, nothing changed since, build and light checks green, its AI at rest.
   * Never the base branch, and only when the person turned it on for the project.
   */
  private async followCi(agent: Agent): Promise<void> {
    const { info } = agent;
    if (!this.project.ci || !this.project.remoteUrl || !this.agents.has(info.id)) return;
    const done =
      info.commitsAhead > 0 &&
      info.changedFiles.length === 0 &&
      info.build.status === 'success' &&
      !info.build.stale &&
      !(info.build.checks ?? []).some((c) => c.status !== 'passed') &&
      !info.merge.inProgress &&
      info.activity.state !== 'working' &&
      !isFinished(info);
    if (!done || agent.ciBusy) return;
    agent.ciBusy = true;
    try {
      await this.pushForCi(agent);
    } finally {
      agent.ciBusy = false;
    }
  }

  private async pushForCi(agent: Agent): Promise<void> {
    const { info } = agent;
    const sha = await this.workspace.headOf(agent.worktree.path).catch(() => '');
    if (!sha || info.ci?.sha === sha) return;
    clearTimeout(agent.ciTimer);
    agent.ciEmpty = 0;
    this.setCi(agent, {
      status: 'pushing',
      sha,
      failed: [],
      total: 0,
      run: (info.ci?.run ?? 0) + 1,
    });
    try {
      await this.workspace.pushBranch(info.branch, this.options.gitToken);
    } catch (err) {
      const message = hideCredentials(err instanceof Error ? err.message : String(err)).trim();
      if (info.ci?.sha === sha) this.setCi(agent, { ...info.ci, status: 'error', message });
      return;
    }
    if (info.ci?.sha !== sha) return;
    this.setCi(agent, { ...info.ci, status: 'pending' });
    await this.record(agent, { kind: 'message', label: 'Branche envoyée en intégration continue' });
    this.scheduleCi(agent, sha);
  }

  private scheduleCi(agent: Agent, sha: string): void {
    clearTimeout(agent.ciTimer);
    agent.ciTimer = setTimeout(
      () =>
        void this.readCi(agent, sha).catch((err: unknown) => console.error('[ci] lecture :', err)),
      this.options.ciPollMs ?? 60_000,
    );
  }

  /** Reads the checks of the pushed commit; again a minute later while one runs. */
  private async readCi(agent: Agent, sha: string): Promise<void> {
    const ci = agent.info.ci;
    if (!this.agents.has(agent.info.id) || ci?.sha !== sha) return;
    const repo = (this.options.ciRepo ?? gitHubRepo)(await this.workspace.remoteUrl());
    if (!repo) {
      this.setCi(agent, {
        ...ci,
        status: 'error',
        message: 'Le dépôt distant n’est pas sur GitHub : ses vérifications ne sont pas lues',
      });
      return;
    }
    let reading: Awaited<ReturnType<CiReader>>;
    try {
      reading = await this.ciReader(repo, sha);
    } catch (err) {
      // GitHub out of reach for a moment: tried again later, the badge says why.
      this.setCi(agent, { ...ci, status: 'pending', message: (err as Error).message });
      this.scheduleCi(agent, sha);
      return;
    }
    if (agent.info.ci?.sha !== sha) return;
    if (reading.status === 'none' && (agent.ciEmpty = (agent.ciEmpty ?? 0) + 1) < CI_EMPTY_READS) {
      // The checks of a commit just pushed take a moment to appear.
      this.setCi(agent, { ...ci, status: 'pending', message: undefined });
      this.scheduleCi(agent, sha);
      return;
    }
    this.setCi(agent, {
      ...ci,
      ...reading,
      message:
        reading.status === 'none'
          ? 'Aucune vérification sur GitHub pour ce commit : le projet a-t-il un flux d’intégration continue ?'
          : undefined,
    });
    if (reading.status === 'pending') this.scheduleCi(agent, sha);
  }

  private setCi(agent: Agent, ci: Omit<CiState, 'at'> & { at?: number }): void {
    const before = agent.info.ci?.status;
    agent.info.ci = { ...ci, at: Date.now() };
    if (ci.status !== before) {
      if (redReport(agent.info)) this.scheduleFeedback(agent);
      else if (ci.status === 'success' && before === 'pending') this.greenAgain(agent);
      this.refreshTiming(agent);
    }
    this.emit('agent', snapshot(agent.info));
  }

  /** Writes the agent's state to the time log when it changed (ADR-0045). */
  private noteTime(agent: Agent): void {
    const state = timeState(agent.info, Boolean(this.project.ci));
    if (state === agent.timeState) return;
    agent.timeState = state;
    void this.timeLog
      .note({ a: agent.info.id, n: agent.info.name, s: state, t: Date.now() })
      .catch((err: unknown) => console.error('[temps] :', err));
  }

  /** Where the time went, per day and per task, and the waits going on (ADR-0045). */
  timeReport(): Promise<TimeReport> {
    return this.timeLog.report();
  }

  /** The setting, and whether it can work: a remote on GitHub (ADR-0044). */
  async ciSettings(): Promise<CiSettings> {
    const url = await this.workspace.remoteUrl();
    return {
      enabled: Boolean(this.project.ci),
      remote: Boolean(url),
      github: Boolean(gitHubRepo(url)),
    };
  }

  /** Turns continuous integration of the agents' branches on or off for the project (ADR-0044). */
  async setCiEnabled(enabled: boolean): Promise<ProjectState> {
    await saveCiEnabled(this.workspace.statePath, enabled);
    this.setProject({ ci: enabled || undefined });
    if (enabled) for (const agent of this.agents.values()) this.emitAgent(agent);
    return { ...this.project };
  }

  /**
   * Moves the cards of an agent from what their agents do (ADR-0050, 0058): to the furthest stage
   * of their agents at work (« Tests » for a testeur, « Relecture » for a relecteur, the
   * security or the legal team, « En cours » for the others), to « À valider » once all have a
   * green build and their work committed or merged. Back to « En cours » when a build goes red
   * after « En cours ». Never to done, which stays the person's.
   */
  private async followCards(agent: Agent): Promise<void> {
    const { cards } = await this.board.state();
    for (const card of cards.filter((c) => c.agents.includes(agent.info.id))) {
      // The chefs follow the card; its stage is the one of the agents who do the work.
      const infos = card.agents
        .map((id) => this.agents.get(id)?.info)
        .filter((a): a is AgentInfo => Boolean(a) && !a?.role?.leads)
        // One that went on to another card no longer moves this one (ADR-0092).
        .filter((a) => !a.card || a.card.id === card.id);
      if (infos.length === 0) continue;
      const done = (a: AgentInfo) => {
        const since = a.card?.since ?? 0;
        // Put on this card by a new task: what it did before says nothing of this one.
        if (since && (a.activity.state !== 'idle' || a.activity.since <= since)) return false;
        return (
          a.changedFiles.length === 0 &&
          (readyToMerge(a, Boolean(this.project.ci)) || (a.merge.lastMergedAt ?? 0) > since)
        );
      };
      if (infos.every(done)) {
        await this.board.advance(card.id, 'validation');
        continue;
      }
      // A build gone red once the work was in its tests, its review or its validation.
      if (infos.some((a) => a.build.status === 'failed')) {
        await this.board.sendBack(card.id);
        continue;
      }
      const atWork = infos.filter(
        (a) =>
          !done(a) &&
          (a.activity.state === 'working' ||
            a.activity.state === 'waiting' ||
            a.changedFiles.length > 0 ||
            a.commitsAhead > 0),
      );
      const stages = atWork.map(stageOf);
      const furthest = BOARD_COLUMNS[Math.max(-1, ...stages.map((s) => BOARD_COLUMNS.indexOf(s)))];
      if (furthest) await this.board.advance(card.id, furthest as 'doing' | 'tests' | 'relecture');
    }
  }

  /** A card whose agents are all merged is marked merged: the person may then close it. */
  private async markMergedCards(agent: Agent): Promise<void> {
    const { cards } = await this.board.state();
    for (const card of cards.filter((c) => c.agents.includes(agent.info.id) && !c.mergedAt)) {
      const all = card.agents.every((id) => {
        const other = this.agents.get(id);
        const own = other?.info.card;
        const since = own?.id === card.id ? own.since : 0;
        return !other || (other.info.merge.lastMergedAt ?? 0) > since;
      });
      if (!all) continue;
      await this.board.markMerged(card.id);
      await this.board.advance(card.id, 'validation');
    }
  }

  /**
   * « Démarrer » a card (ADR-0050): the chef de projet gets it and makes its plan, published
   * with the card so that its agents are tied to it.
   */
  async startCard(id: string): Promise<{ held?: string }> {
    const card = (await this.board.state()).cards.find((c) => c.id === id);
    if (!card) throw new HttpError(404, 'Carte introuvable');
    if (card.column === 'done') throw new HttpError(409, 'Cette carte est terminée');
    const chef = [...this.agents.values()].find((a) => a.info.role?.leads === 'project');
    if (!chef) {
      throw new HttpError(
        409,
        'Il faut un chef de projet pour démarrer une carte : créez-le d’abord',
      );
    }
    const criteria = card.criteria.length
      ? ` Critères d'acceptation : ${card.criteria.map((c) => c.text).join(' ; ')}.`
      : '';
    const text =
      `[Polyagent] La personne démarre la carte « ${card.title} » (${card.id}) du tableau.` +
      `${card.description ? ` ${clip(card.description.replace(/\s+/g, ' '), 800)}` : ''}${criteria} ` +
      `Propose ton plan pour elle ; une fois validé, publie-le avec publier_plan en donnant ` +
      `carte : ${card.id}, puis crée ses agents avec leur étape.`;
    const sent = await this.message(chef.info.id, text);
    // Started: out of the backlog; it goes on in progress once one of its agents works.
    await this.board.advance(id, 'todo').catch(() => undefined);
    return sent.held ? { held: sent.held } : {};
  }

  /**
   * The card a new agent works on (ADR-0058): the one given, else the card of the plan of its
   * step, else the card of the chef creating it. On a project run from its board (a card not
   * done), an agent created by a chef that is not a chef itself must have one: the work goes
   * card by card. The person still creates what she wants from the page.
   */
  private async cardFor(
    request: CreateAgentRequest,
    /** What the new agent leads, when it is a chef: chefs need no card. */
    leads: string | undefined,
    parent: Agent | undefined,
    step: string | undefined,
  ): Promise<string | undefined> {
    const { cards } = await this.board.state();
    const asked = request.card?.trim();
    if (asked) {
      return openCard(cards, asked).id;
    }
    const found =
      (step ? this.project.plan?.card : undefined) ??
      (parent
        ? cards.filter((c) => c.agents.includes(parent.info.id) && c.column !== 'done').at(-1)?.id
        : undefined);
    if (found) return found;
    const open = cards.filter((c) => c.column !== 'done');
    if (parent && !leads && open.length > 0) {
      const list = cardsToDo(cards);
      throw new HttpError(
        409,
        `Rattache cet agent à une carte du tableau (carte : …) : le travail se fait carte par carte.${list ? ` Cartes à faire : ${list}.` : ' Démarre d’abord une carte avec demarrer_carte.'}`,
      );
    }
    return undefined;
  }

  /**
   * The end of the sprint (ADR-0058, part 4): once all its cards are done, or its end date has
   * passed, the directeur is asked for its review with the chef de projet, once per sprint.
   * Nothing without a directeur: asked again at the next check.
   */
  async checkSprintEnd(now = new Date()): Promise<void> {
    const { sprints, cards } = await this.board.state();
    const sprint = sprints.find((s) => !s.closedAt);
    if (!sprint || sprint.reviewAskedAt) return;
    const own = cards.filter((c) => c.sprint === sprint.id);
    const finished = own.filter((c) => c.column === 'done').length;
    const allDone = own.length > 0 && finished === own.length;
    const over = Boolean(sprint.ends && sprint.ends < now.toISOString().slice(0, 10));
    if (!allDone && !over) return;
    const name = this.project.name ?? this.options.projectId ?? 'ce projet';
    const text =
      `[Polyagent] Sprint ${allDone ? 'fini' : 'arrivé à sa date de fin'} sur ${name} ` +
      `(projet ${this.options.projectId ?? ''}) : « ${sprint.goal} », ${finished}/${own.length} ` +
      `cartes terminées. Fais la revue avec son chef de projet (message_chef ; détail avec ` +
      `l'outil sprint), puis propose le sprint suivant (proposer_decoupage). La personne valide ; ` +
      `clos ce sprint avec clore_sprint après son oui.`;
    if (this.options.onStall?.(text)) await this.board.reviewAsked(sprint.id);
  }

  /** Refuses a board change asked by an agent that is not the chef de projet. */
  async requireProjectLead(agentId: string): Promise<void> {
    const catalog = await this.catalog();
    const agent = this.require(agentId);
    if (this.position(agent.info, catalog)?.leads !== 'project') {
      throw new HttpError(403, 'Seul le chef de projet change le tableau');
    }
  }

  /**
   * Opens the agent's terminal and follows its output. Under the limit, first asks for an idle
   * agent to be put to sleep (`free`). False when no terminal could be had.
   */
  private async openTerminal(agent: Agent, free = true): Promise<boolean> {
    const open = () => {
      try {
        const { worktreePath, name, shell, provider } = agent.info;
        return this.terminals.create(
          { cwd: worktreePath, title: name, shell },
          // No token of the server reaches the agent; its provider adds back what it needs. Git
          // never opens a sign-in window for it (GIT_NO_PROMPT).
          {
            ...withoutSecrets(),
            ...GIT_NO_PROMPT,
            ...this.providerEnv(agent, provider?.id),
            // Where OpenCode finds Polyagent's tools, should this agent run it now or later.
            OPENCODE_CONFIG: this.opencodeConfigPath(agent.info.id),
          },
          { agent: true },
        );
      } catch (err) {
        if (err instanceof TerminalLimitError) return undefined;
        throw err;
      }
    };
    let terminal = open();
    if (!terminal && free && (await this.options.freeTerminal?.())) terminal = open();
    if (!terminal) return false;
    agent.info.terminalId = terminal.id;
    agent.info.sleep = undefined;
    // A new terminal, a new AI: no line typed to it yet, no command of its own.
    agent.firstLineAt = undefined;
    agent.command = undefined;
    this.resetLimitWatch(agent);
    agent.activity.restart();
    agent.statusTail = undefined;
    agent.detach = this.terminals.attach(
      terminal.id,
      (data) => {
        agent.activity.feed(data);
        this.notePermissionMode(agent, data);
        this.watchLimit(agent, data);
      },
      () => {},
    );
    return true;
  }

  /**
   * Keeps in the agent's command the permission mode its status bar shows (Shift+Tab), so a
   * relaunch starts in the mode the person picked, not the manual one.
   */
  private notePermissionMode(agent: Agent, data: string): void {
    const { command } = agent.info;
    if (!command || aiProgram(command) !== 'claude') return;
    agent.statusTail = ((agent.statusTail ?? '') + plainText(data)).slice(-400);
    const mode = shownPermissionMode(agent.statusTail);
    if (!mode) return;
    const next = withPermissionMode(command, mode);
    if (next === command) return;
    agent.info.command = next;
    void this.save().catch((err: unknown) => console.error('[agents] mode :', err));
  }

  /**
   * Variables sending the agent's Claude Code to its provider. A provider no longer set up
   * (key removed) leaves Anthropic serving it, said in its history.
   */
  private providerEnv(agent: Agent, id: string | undefined): Record<string, string | null> {
    if (!id) return {};
    const env = this.options.providers?.env(id);
    if (env) return env;
    void this.record(agent, {
      kind: 'message',
      label: `Fournisseur ${agent.info.provider?.name ?? id} pas prêt : Anthropic le remplace`,
    }).catch(() => {});
    return {};
  }

  /**
   * Puts an agent to sleep (ADR-0031): its terminal and its AI stop, freeing a place under the
   * limit. Its branch, files and conversation stay: it resumes when woken.
   */
  async sleep(id: string): Promise<AgentInfo> {
    const agent = this.require(id);
    const { terminalId } = agent.info;
    if (!terminalId || agent.info.sleep) return snapshot(agent.info);
    // Asked to sleep while a command of its AI runs (a forced sleep, a restart for a new model):
    // stopping the terminal kills it. It is said, never silent (ADR-0041).
    const cut = await this.terminals.commands(
      terminalId,
      agent.firstLineAt,
      aiProgram(agent.info.command),
    );
    if (agent.info.terminalId !== terminalId || agent.info.sleep) return snapshot(agent.info);
    agent.command = undefined;
    agent.detach?.();
    agent.detach = undefined;
    agent.info.terminalId = undefined;
    agent.info.sleep = 'veille';
    this.requests.delete(id);
    this.told.delete(id);
    agent.info.activity = { state: 'idle', since: Date.now(), last: agent.info.activity.last };
    this.emitAgent(agent);
    await this.terminals.stop(terminalId);
    await this.record(agent, { kind: 'message', label: 'Mis en veille : terminal libéré' });
    if (cut.length > 0) await this.commandCut(agent, cut);
    return snapshot(agent.info);
  }

  /** A sleep stopped commands the agent's AI had started: written, told to its chef, kept for its wake. */
  private async commandCut(agent: Agent, names: string[]): Promise<void> {
    const list = programList(names);
    agent.interrupted = names;
    await this.record(agent, {
      kind: 'message',
      label: `Commande interrompue par la veille : ${list}`,
    });
    const chef = this.chefOf(agent);
    const lead = chef && this.free((a) => a === chef);
    if (!lead) return;
    void this.typeLine(
      lead,
      `[Polyagent] La mise en veille de ${agent.info.name} a interrompu une commande en cours ` +
        `(${list}). Les conteneurs qu'elle a pu lancer ne sont pas arrêtés. ` +
        `Demande-lui de la relancer si son travail en dépend.`,
    ).catch(() => {});
  }

  /**
   * Notes the agents at rest whose AI still has a command running (a build, tests): they stay
   * awake for it (ADR-0041). After `commandNoticeMs`, their chef is told once; nothing is stopped.
   */
  private async watchCommands(idleMs: number): Promise<void> {
    const now = Date.now();
    const noticeMs = this.options.commandNoticeMs ?? DEFAULT_COMMAND_NOTICE_MS;
    for (const agent of [...this.agents.values()]) {
      const { terminalId, activity } = agent.info;
      if (!terminalId || !this.atRest(agent, idleMs, now)) continue;
      const names = await this.terminals.commands(
        terminalId,
        agent.firstLineAt,
        aiProgram(agent.info.command),
      );
      if (names.length === 0) {
        agent.command = undefined;
        continue;
      }
      // A rest that began later is another wait: its own count, its own notice.
      const command =
        agent.command?.since === activity.since ? agent.command : { since: activity.since, names };
      command.names = names;
      agent.command = command;
      if (!command.told && now - command.since >= noticeMs) {
        command.told = true;
        void this.tellLongCommand(agent, command).catch(() => {});
      }
    }
  }

  private async tellLongCommand(agent: Agent, command: RunningCommand): Promise<void> {
    const minutes = Math.round((Date.now() - command.since) / 60_000);
    const list = programList(command.names);
    await this.record(agent, {
      kind: 'message',
      label: `Commande en cours depuis ${minutes} min : ${list}`,
    });
    const chef = this.chefOf(agent);
    const lead = chef && this.free((a) => a === chef);
    const told =
      lead &&
      (await this.typeLine(
        lead,
        `[Polyagent] ${agent.info.name} : une commande tourne depuis ${minutes} min dans son ` +
          `terminal (${list}). Il reste éveillé pour elle, rien n'est arrêté.`,
      ));
    // The chef could not be told now: tried again at the next look.
    if (!told) command.told = false;
  }

  /** Whether an agent could go to sleep: at rest for `idleMs`, and none of those that never sleep. */
  private atRest(agent: Agent, idleMs: number, now: number): boolean {
    const { terminalId, sleep, starting, activity, role, merge } = agent.info;
    return (
      Boolean(terminalId) &&
      !sleep &&
      !starting &&
      !agent.resetting &&
      !merge.inProgress &&
      role?.leads !== 'project' &&
      role?.leads !== 'direction' &&
      activity.state === 'idle' &&
      now - activity.since >= idleMs
    );
  }

  /**
   * Wakes an agent put to sleep or waiting for a terminal: its terminal opens (an idle agent
   * may go to sleep for it) and its AI resumes its conversation. Without a free terminal, it
   * waits in the queue. Resolves once its AI is ready for a line.
   */
  async wake(id: string): Promise<AgentInfo> {
    const agent = this.require(id);
    // Its AI did not start, or left (its folder refused): a new terminal, a new start.
    if (agent.info.startError && !agent.info.sleep) await this.sleep(id);
    await this.wakeAgent(agent);
    return snapshot(agent.info);
  }

  /**
   * A message for an agent whose AI may not run (asleep, or never started): it is started in the
   * background and gets the message once ready. The caller does not wait for the person to
   * answer its first question.
   */
  async messageStarting(id: string, text: string): Promise<void> {
    const agent = this.require(id);
    if (!agent.info.sleep && !agent.info.startError) {
      await this.message(id, text);
      return;
    }
    await this.hold(agent, text, `${agent.info.name} démarre.`);
    void this.wake(id)
      .then(() => this.flushHeld())
      .catch((err: unknown) => console.error('[agents] réveil :', err));
  }

  private wakeAgent(agent: Agent, free = true): Promise<boolean> {
    if (agent.waking) return agent.waking;
    if (!agent.info.sleep) return Promise.resolve(true);
    // The gate only covers the start of the AI: waiting until it is ready (up to two minutes)
    // inside it held the other wakes back, messages to them included.
    agent.waking = wakeGate
      .run(() => this.wakeUp(agent, free))
      .then((typedAt) => (typedAt === undefined ? false : this.wakeReady(agent, typedAt)))
      .finally(() => {
        agent.waking = undefined;
      });
    return agent.waking;
  }

  /** Opens the agent's terminal and starts its AI; when it started, the time it was typed. */
  private async wakeUp(agent: Agent, free: boolean): Promise<number | undefined> {
    if (!(await this.openTerminal(agent, free))) {
      if (agent.info.sleep !== 'attente') {
        agent.info.sleep = 'attente';
        this.emitAgent(agent);
      }
      return undefined;
    }
    agent.info.startError = undefined;
    this.emitAgent(agent);
    await this.record(agent, { kind: 'message', label: 'Réveillé' });
    const catalog = await this.catalog();
    const role = catalog.roles.find((r) => r.id === agent.info.role?.id);
    const typedAt = Date.now();
    await this.relaunch(agent, role, role?.freshWake);
    return typedAt;
  }

  /** Waits until the woken AI is ready for a line. */
  private async wakeReady(agent: Agent, typedAt: number): Promise<boolean> {
    const { command } = agent.info;
    if (!command || command.includes(FAKE_AGENT_SCRIPT)) return Boolean(agent.info.terminalId);
    // Claude Code takes a moment to load its conversation before it reads a line.
    const deadline = Date.now() + (this.options.readyTimeoutMs ?? 120_000);
    const ready = () => {
      const { activity, starting, startError } = agent.info;
      if (startError) return true;
      return !starting && activity.state !== 'working' && activity.since > typedAt;
    };
    while (this.agents.has(agent.info.id) && !ready() && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (agent.interrupted && agent.info.terminalId) {
      const list = programList(agent.interrupted);
      agent.interrupted = undefined;
      // First in its terminal's queue: it reads this before the line that woke it.
      void this.typeLine(
        agent,
        `[Polyagent] Commande interrompue par la veille : ${list}. Relance-la si besoin.`,
      ).catch(() => {});
    }
    return Boolean(agent.info.terminalId);
  }

  /** Starts the agents waiting for a terminal while there are free ones, the chefs first. */
  wakeQueued(): void {
    const queued = [...this.agents.values()]
      .filter((a) => a.info.sleep === 'attente')
      .sort((a, b) => Number(Boolean(b.info.role?.leads)) - Number(Boolean(a.info.role?.leads)));
    for (const agent of queued) {
      const { active, max } = this.terminals.limit();
      if (active >= max) return;
      void this.wakeAgent(agent, false).catch((err: unknown) =>
        console.error('[agents] réveil :', err),
      );
    }
  }

  /**
   * The agent that can best go to sleep to free a terminal: idle for `idleMs` at least, not a
   * chef de projet nor the directeur, not waiting for an answer, the one idle the longest.
   * Never one seen with a command of its AI still running (ADR-0041): `sleepableCandidate`
   * looks at the commands first.
   */
  sleepCandidate(idleMs: number): { id: string; since: number } | undefined {
    const now = Date.now();
    const best = [...this.agents.values()]
      .filter((agent) => this.atRest(agent, idleMs, now) && !agent.command)
      .sort((a, b) => a.info.activity.since - b.info.activity.since)[0];
    return best && { id: best.info.id, since: best.info.activity.since };
  }

  /** `sleepCandidate`, after a look at the commands still running in the terminals (ADR-0041). */
  async sleepableCandidate(idleMs: number): Promise<{ id: string; since: number } | undefined> {
    await this.watchCommands(idleMs);
    return this.sleepCandidate(idleMs);
  }

  /** Puts to sleep every agent idle for `idleMs` (a tab in the background, ADR-0031). */
  async sleepIdle(idleMs: number): Promise<number> {
    await this.watchCommands(idleMs);
    let slept = 0;
    for (let next = this.sleepCandidate(idleMs); next; next = this.sleepCandidate(idleMs)) {
      await this.sleep(next.id);
      slept += 1;
    }
    return slept;
  }

  /** The chef de projet reported to the directeur: no need to tell it the project stopped. */
  noteReport(id: string): void {
    const agent = this.agents.get(id);
    if (agent) agent.reportedAt = Date.now();
  }

  /**
   * Watches whether the project stands still (ADR-0030): its chef de projet stopped and no
   * agent works or starts. After `stallMs`, the tab shows it and the directeur is told.
   */
  private watchStall(): void {
    if (this.closed || this.options.direction) return;
    if (this.moving()) {
      clearTimeout(this.stallTimer);
      this.stallTimer = undefined;
      // Work started again: the pause is over (unless it was asked while agents were working).
      const ends = this.project.paused && !this.pausedWhileMoving;
      if (this.project.stalledSince || ends) {
        this.setProject({ stalledSince: undefined, ...(ends ? { paused: undefined } : {}) });
      }
      return;
    }
    if (this.project.paused) {
      // Everything stopped: from now on, work that starts ends the pause.
      this.pausedWhileMoving = false;
      return;
    }
    if (this.stallTimer || this.project.stalledSince) return;
    this.stallTimer = setTimeout(() => {
      this.stallTimer = undefined;
      this.stalled();
    }, this.options.stallMs ?? 120_000);
  }

  /**
   * The person puts the project on pause (or takes it off): a standstill they asked for is no
   * alert, neither on the tab nor to the directeur (ADR-0030).
   */
  setPaused(paused: boolean): ProjectState {
    if (this.options.direction)
      throw new HttpError(409, 'L’onglet Direction ne se met pas en pause');
    if (paused === Boolean(this.project.paused)) return { ...this.project };
    clearTimeout(this.stallTimer);
    this.stallTimer = undefined;
    this.pausedWhileMoving = paused && this.moving();
    this.setProject({ paused: paused ? Date.now() : undefined, stalledSince: undefined });
    // Out of pause with nothing moving, the standstill counts again from now.
    this.watchStall();
    return { ...this.project };
  }

  /** Whether something happens in the project (true without a chef de projet: nothing to watch). */
  private moving(): boolean {
    const agents = [...this.agents.values()];
    if (!agents.some((a) => a.info.role?.leads === 'project')) return true;
    // A chef de projet waiting for a terminal (ADR-0031) is about to start: not a stop.
    return agents.some(
      (a) =>
        a.info.starting ||
        a.info.activity.state === 'working' ||
        (a.info.sleep === 'attente' && a.info.role?.leads === 'project'),
    );
  }

  private stalled(): void {
    if (this.closed || this.moving()) return;
    const agents = [...this.agents.values()];
    const chef = agents.find((a) => a.info.role?.leads === 'project')!;
    const since = Math.max(...agents.map((a) => a.info.activity.since));
    this.setProject({ stalledSince: since });
    // A question of the chef already went up with its request; a chef that reported during its
    // last turn already said where it stands.
    const { activity, startError } = chef.info;
    if (activity.state === 'waiting') return;
    if (!startError && (chef.reportedAt ?? 0) >= (chef.workStartedAt ?? 0)) return;
    const minutes = Math.max(1, Math.round((Date.now() - since) / 60_000));
    // What each agent was doing when the alert fired, to tell a real stop from a false one
    // later (names and states only: no message of the AI).
    const states = agents
      .map((a) => {
        const { name, starting, sleep, activity } = a.info;
        return `${name}=${sleep ?? (starting ? 'démarre' : activity.state)}`;
      })
      .join(' ');
    const line = `[arrêt] ${this.project.name} : ${minutes} min sans activité (${states})`;
    console.log(line);
    const { stallLog } = this.options;
    if (stallLog) {
      void fs
        .appendFile(stallLog, `${new Date().toISOString()} ${line}\n`)
        .catch((err: unknown) => console.error('[agents] journal des arrêts :', err));
    }
    const why = startError
      ? `l’IA de ${chef.info.name} est arrêtée : la personne la relance avec « Relancer l’IA » sous son terminal`
      : `${chef.info.name} ne t’a pas rendu compte. Son dernier message : « ${activity.last ?? 'illisible'} »`;
    const text =
      `[Polyagent] ${this.project.name} est à l’arrêt : personne n’y travaille depuis ` +
      `${minutes} min et ${why}. Vois avec point_projet s’il est bloqué, et dis-le à la personne.`;
    this.announce(`Le projet ${this.project.name} est à l’arrêt.`, 'normal');
    if (this.options.onStall?.(text)) {
      void this.record(chef, { kind: 'message', label: 'Arrêt du projet signalé au directeur' });
    }
  }
}

/**
 * What the agent waits for. The person, when only she can go on: an answer to a question or a
 * permission (a chef d'équipe answers its members first, so a member waiting for it goes on
 * alone), a branch ready to merge into the base branch, a build it gave up on. Alone while its AI
 * works. Nothing otherwise.
 */
/**
 * A branch ready to merge: committed work, nothing changed since, build and light checks green
 * and, when the project sends the branches to continuous integration, its CI green (ADR-0044).
 * A project whose commits get no CI at all (`none`) is not held back by it.
 */
function openCard(cards: BoardCard[], id: string): BoardCard {
  const card = cards.find((c) => c.id === id);
  if (!card) throw new HttpError(404, `Carte inconnue : ${id}. Voir l’outil tableau.`);
  if (card.column === 'done') throw new HttpError(409, `La carte ${id} est terminée`);
  return card;
}

/** The first cards left to do, as a chef's tool shows them; empty when there is none. */
function cardsToDo(cards: BoardCard[]): string {
  return cards
    .filter((c) => c.column === 'todo' || c.column === 'doing')
    .slice(0, 8)
    .map((c) => `${c.id} « ${c.title} »`)
    .join(', ');
}

export function readyToMerge(info: AgentInfo, ciRequired = false): boolean {
  return (
    info.commitsAhead > 0 &&
    info.changedFiles.length === 0 &&
    info.build.status === 'success' &&
    !(info.build.checks ?? []).some((c) => c.status !== 'passed') &&
    (!ciRequired || info.ci?.status === 'success' || info.ci?.status === 'none')
  );
}

export function agentAttention(
  info: AgentInfo,
  parent?: AgentInfo,
  ciRequired = false,
): AgentAttention | undefined {
  if (info.startError && info.sleep !== 'attente') {
    return { kind: 'person', reason: 'son IA est arrêtée : à relancer' };
  }
  if (info.activity.state === 'waiting' || info.ask) {
    if (parent?.role?.leads === 'team' && !info.role?.leads) {
      return { kind: 'alone', reason: `attend ${parent.name}, son chef d’équipe` };
    }
    const what = (info.ask?.text ?? info.activity.last ?? '').replace(/\s+/g, ' ').trim();
    return { kind: 'person', reason: `attend une réponse${what ? ` : ${clip(what, 120)}` : ''}` };
  }
  const ready =
    readyToMerge(info, ciRequired) && !info.merge.inProgress && info.activity.state !== 'working';
  if (ready) {
    return {
      kind: 'person',
      reason: 'branche prête : la fusion dans la branche de base est à valider',
    };
  }
  if (ciRequired && info.ci?.status === 'error' && info.activity.state !== 'working') {
    return {
      kind: 'person',
      reason: `intégration continue impossible : ${clip(info.ci.message ?? 'erreur', 120)}`,
    };
  }
  if (info.feedback.outOfScope) {
    return {
      kind: 'person',
      reason: 'build en échec sans lien avec son travail : la branche de base échoue aussi',
    };
  }
  if (info.feedback.gaveUp) {
    return { kind: 'person', reason: 'n’arrive pas à corriger les erreurs de build' };
  }
  if (info.activity.state === 'working' && !info.sleep) {
    return { kind: 'alone', reason: 'travaille' };
  }
  return undefined;
}

/** What stays the person's (ADR-0025): never answered by a proposal accepted in a batch. */
const PERSON_ONLY =
  /\b(fusion\w*|merge\w*|main|master|push\w*|pouss\w*|d[ée]pens\w*|paie\w*|pay\w*|ach[eèa]t\w*|abonn\w*|factur\w*|budget\w*|co[uû]ts?|donn[ée]es? personnelles|rgpd|supprim\w*|effac\w*|delete\w*|remove\w*)\b/i;

function oneLine(value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The proposed answer of a question (ADR-0046), at most 200 characters, or none: a question
 * about what stays the person's (merge, push, money, personal data, removal) never has one.
 */
export function proposalOf(
  question: string,
  raw: unknown,
): { defaut?: string; refusedDefault?: string } {
  const defaut = oneLine(raw).slice(0, 200);
  if (!defaut) return {};
  if (PERSON_ONLY.test(question) || PERSON_ONLY.test(defaut)) {
    return {
      refusedDefault:
        'pas de réponse proposée pour une fusion, un push, une dépense, des données personnelles ou une suppression : la personne répond elle-même',
    };
  }
  return { defaut };
}

/**
 * Where an agent stands for the time log (ADR-0045), from what Polyagent already knows: merged,
 * waiting for a terminal, asleep, waiting for the person, red, ready to merge, working, at rest.
 */
export function timeState(info: AgentInfo, ciRequired = false): TimeState {
  if (isFinished(info)) return 'fusionnee';
  if (info.sleep === 'attente') return 'attend-terminal';
  if (info.sleep === 'veille') return 'veille';
  if (info.activity.state === 'waiting' || info.ask) return 'attend-personne';
  if (redReport(info)) return 'rouge';
  if (readyToMerge(info, ciRequired) && info.activity.state !== 'working') return 'prete';
  return info.activity.state === 'working' ? 'travaille' : 'repos';
}

/**
 * An agent is finished when its branch was merged and nothing is left to merge: no commit ahead,
 * no changed file. It starts again as soon as a file changes. Its activity does not count: the
 * prompt of a terminal just opened makes it look busy for a moment.
 */
export function isFinished(info: AgentInfo): boolean {
  return (
    Boolean(info.merge.lastMergedAt) && info.commitsAhead === 0 && info.changedFiles.length === 0
  );
}

/** Claude Code left on « No, exit »: said to the person, who can start it again. */
const NOT_TRUSTED_MESSAGE =
  'Claude Code s’est arrêté : son dossier n’a pas été approuvé. Relancez-le et répondez « Oui ».';

/** How often the terminals are looked at for an AI that stopped, and the wait before a second look. */
const AI_CHECK_MS = 30_000;
const AI_CONFIRM_MS = 5000;

/** AIs of the « Nouvel agent » window that Polyagent has no engine for. */
const OTHER_AIS = new Set(['gemini', 'aider']);

/** An AI that ran, then stopped on its own (ADR-0087). */
function stoppedMessage(command: string): string {
  return (
    `${aiProgram(command)} s’est arrêté tout seul : le terminal est revenu au shell. ` +
    `Ce qui lui est destiné attend.`
  );
}

/** Added to the instructions when the person reads English (ADR-0086). */
const ENGLISH_READER = `
- **La personne lit l'anglais** : écris-lui toujours en anglais (terminal, questions, comptes
  rendus, voix), même si tes consignes sont en français. Garde entre guillemets les mots que
  Polyagent attend (« Terminé : », « (o/n) »). Le code, la documentation et les commits suivent
  la langue du projet, l'anglais pour un projet neuf.`;

/** What to do when an AI's command brought its terminal back to the shell. */
function notStartedMessage(command: string): string {
  const program = command.split(/\s+/)[0];
  return (
    `${program} n’a pas démarré : le terminal est revenu au shell. Vérifiez que ${program} ` +
    `est installé et trouvé par le serveur (tapez « ${program} --version » dans ce terminal), ` +
    `puis relancez l’IA.`
  );
}

/** Checks a plan sent by a chef and puts it in shape; refuses it with what to fix. */
function checkPlan(
  request: PlanRequest,
  teams: TeamInfo[],
): Pick<ProjectPlan, 'objective' | 'steps'> {
  const objective = String(request?.objective ?? '').trim();
  if (!objective) throw new HttpError(400, 'Il faut l’objectif du plan');
  if (!Array.isArray(request.steps) || request.steps.length === 0) {
    throw new HttpError(400, 'Il faut au moins une étape');
  }
  if (request.steps.length > MAX_STEPS) {
    throw new HttpError(400, `${MAX_STEPS} étapes au plus : regroupe les plus petites`);
  }
  const steps: PlanStep[] = request.steps.map((raw, i) => {
    const id = String(raw?.id ?? '').trim() || `e${i + 1}`;
    if (!STEP_ID.test(id)) {
      throw new HttpError(400, `Identifiant d’étape invalide : ${id} (lettres, chiffres, - ou _)`);
    }
    const title = String(raw?.title ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200);
    if (!title) throw new HttpError(400, `L’étape ${id} n’a pas de titre`);
    const given = String(raw?.team ?? '').trim();
    const team = given
      ? teams.find((t) => t.id === given || t.name.toLowerCase() === given.toLowerCase())?.id
      : undefined;
    if (given && !team) {
      throw new HttpError(
        400,
        `Équipe inconnue à l’étape ${id} : ${given}. Équipes : ${teams.map((t) => t.id).join(', ')}.`,
      );
    }
    const files = (Array.isArray(raw?.files) ? raw.files : []).slice(0, 30).map((f) => {
      const file = path.posix.normalize(String(f).replace(/\\/g, '/')).replace(/^\.\//, '');
      if (!file || file.startsWith('..') || file.startsWith('/') || /^[A-Za-z]:/.test(file)) {
        throw new HttpError(400, `Fichier refusé à l’étape ${id} : ${String(f)}`);
      }
      return file;
    });
    const dependsOn = Array.isArray(raw?.dependsOn) ? raw.dependsOn.map((d) => String(d)) : [];
    return { id, title, team, dependsOn: [...new Set(dependsOn)], files: [...new Set(files)] };
  });
  const ids = new Set<string>();
  for (const step of steps) {
    if (ids.has(step.id)) throw new HttpError(400, `Deux étapes ont l’identifiant ${step.id}`);
    ids.add(step.id);
  }
  for (const step of steps) {
    const unknown = step.dependsOn.filter((d) => !ids.has(d) || d === step.id);
    if (unknown.length > 0) {
      throw new HttpError(
        400,
        `L’étape ${step.id} dépend d’étapes inconnues : ${unknown.join(', ')}`,
      );
    }
  }
  return { objective: objective.slice(0, 500), steps };
}

function findRole(catalog: Catalog, id: string): RoleInfo {
  const role = catalog.roles.find((r) => r.id === id);
  if (!role) throw new HttpError(400, `Rôle inconnu : ${id}`);
  return role;
}

/** The step of the plan the agent works on, for its instructions file. */
function planStepText(step: PlanStep, role: RoleInfo): string {
  const lead =
    role.tools === 'polyagent'
      ? ' Les agents que tu crées y sont rattachés ; si ton équipe a plusieurs étapes du plan, ' +
        'donne la bonne à `creer_agent` (paramètre `etape`).'
      : '';
  return `\nÉtape du plan : \`${step.id}\`, ${step.title}.${lead}\n`;
}

/** Who created the agent and how it reports back, for its instructions file. */
function reportsTo(parent: AgentInfo, role: RoleInfo): string {
  const who = `${parent.name}${parent.role ? ` (${parent.role.name})` : ''}`;
  return role.tools === 'polyagent'
    ? `
## Qui te dirige

${who}, identifiant \`${parent.id}\`, t'a créé et suit ton travail. Rends-lui compte avec
\`message_agent\` : quand une branche de ton équipe est prête, quand ton équipe a fini, ou
quand il faut une décision qui dépasse ton équipe.
`
    : `
## Qui te dirige

${who} t'a confié cette tâche et suit ton travail depuis l'IDE. Il peut t'écrire ici. Quand tu as
fini, rends-lui compte avec \`rendre_compte_chef\` si tu as cet outil.
`;
}

/** The text cut to `limit` characters, the cut shown by « … ». */
function clip(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function snapshot(info: AgentInfo): AgentInfo {
  return {
    ...info,
    build: { ...info.build },
    changedFiles: [...info.changedFiles],
    feedback: { ...info.feedback },
    merge: { ...info.merge, conflicts: [...info.merge.conflicts] },
  };
}

/** Resolves a path given by the UI inside a worktree, refusing anything outside it. */
function worktreePath(root: string, file: string): { full: string; rel: string } {
  const full = path.resolve(root, String(file ?? ''));
  const rel = path.relative(root, full).split(path.sep).join('/');
  if (
    !rel ||
    rel.startsWith('..') ||
    path.isAbsolute(rel) ||
    // Case-insensitive: `.GIT` is the same folder on Windows and macOS.
    /(^|\/)(\.git|node_modules)(\/|$)/i.test(rel)
  ) {
    throw new HttpError(400, 'Chemin refusé');
  }
  return { full, rel };
}

/** Removes `user:token@` from URLs so credentials never reach the UI or the logs. */
export function hideCredentials(text: string): string {
  return text.replace(/(\w+:\/\/)[^@\s/]+@/g, '$1');
}

/**
 * A request of an agent, on one line: for the chef de projet, or with its project for the
 * directeur (`projectId`).
 */
function requestText(
  info: AgentInfo,
  state: ActivityState,
  projectId?: string,
  projectName?: string,
  autonomy?: { reserved?: string },
): string {
  const who = `${info.name}${info.role ? ` (${info.role.name})` : ''}`;
  const about = state.details ? ` [${state.details}]` : '';
  const choices = state.options?.length
    ? ` Choix : ${state.options.map((o, i) => `${i + 1}. ${o}`).join(' ; ')}.`
    : '';
  const answers = state.menu ? '« oui », « non » ou le numéro du choix' : 'sa réponse';
  const where = projectId ? ` · ${projectName ?? projectId}` : '';
  const how = projectId
    ? `repondre_agent (projet ${projectId}, agent ${info.id})`
    : `message_agent (agent ${info.id})`;
  const asks = `[Polyagent${where}] ${who} demande : « ${state.question} »${about}.${choices} `;
  if (autonomy && !autonomy.reserved) {
    return (
      asks +
      `Autonomie : décide selon les cartes en place, avec decider_seul (projet ${projectId}, ` +
      `agent ${info.id}), ${state.menu ? 'le numéro du choix ou « non »' : 'ta réponse'} et ta raison. ` +
      `Si tu ne peux pas trancher, pose la question à la personne.`
    );
  }
  if (autonomy) {
    return (
      asks +
      `Réservé à la personne (${autonomy.reserved}) : pose-lui la question, puis transmets ` +
      `${answers} avec ${how}. N'y réponds jamais à sa place, et avance sur le reste.`
    );
  }
  return (
    asks +
    `Pose la question à la personne, puis transmets ${answers} avec ${how}. ` +
    `N'y réponds jamais à sa place.`
  );
}

/** The limit the person gives to the autonomy (ADR-0097). */
function limitOf(input: unknown): AutonomyLimit {
  const { unite, valeur } = input as { unite?: unknown; valeur?: unknown };
  if (unite !== 'jetons' && unite !== 'heures') {
    throw new HttpError(400, 'La limite est en jetons ou en heures');
  }
  if (typeof valeur !== 'number' || !Number.isFinite(valeur) || valeur <= 0) {
    throw new HttpError(400, 'La limite doit être un nombre plus grand que zéro');
  }
  return { unit: unite, value: valeur };
}

/** The goal and the end criteria the person gives with the second level (ADR-0089). */
function goalOf(target: { but?: unknown; criteres?: unknown }): AutonomyGoal {
  const goal = oneLine(target.but);
  if (!goal) throw new HttpError(400, 'Il faut un but');
  const list = Array.isArray(target.criteres) ? target.criteres : [];
  const criteria = [...new Set(list.map(oneLine).filter(Boolean))];
  if (criteria.length === 0) {
    throw new HttpError(400, 'Il faut au moins un critère de fin : « c’est fini quand… »');
  }
  if (criteria.length > 10) throw new HttpError(400, 'Dix critères de fin au plus');
  if (goal.length > 500 || criteria.some((c) => c.length > 300)) {
    throw new HttpError(400, 'Trop long : 500 caractères pour le but, 300 par critère de fin');
  }
  return { goal, criteria };
}

/**
 * The keys that answer a menu without numbers (Claude Code's « trust this folder? »): arrows
 * from the marked choice to the one asked, then Enter. « oui » is the first choice starting
 * with yes, « non » the first with no, a number the choice in screen order. Undefined when the
 * answer names no choice.
 */
export function menuMoves(options: string[], cursor: number, answer: string): string[] | undefined {
  const text = answer.trim();
  let target = -1;
  if (/^[1-9]$/.test(text)) target = Number(text) - 1;
  else if (/^(oui|yes|o|y|ok)$/i.test(text))
    target = options.findIndex((o) => /^(yes|oui)\b/i.test(o));
  else if (/^(non|no|n)$/i.test(text)) target = options.findIndex((o) => /^(no|non)\b/i.test(o));
  if (target < 0 || target >= options.length) return undefined;
  const step = target > cursor ? '\x1b[B' : '\x1b[A';
  return [...Array<string>(Math.abs(target - cursor)).fill(step), '\r'];
}

/**
 * Claude Code settings that post its hooks to the IDE (ADR-0048), one HTTP hook per event. A
 * hook that fails or takes longer than 2 s never blocks the AI.
 */
export function hookSettings(
  apiUrl: string,
  agentId: string,
  options: { projectId?: string } = {},
): { hooks: Record<string, unknown[]> } {
  const url = agentHookUrl(apiUrl, agentId, options.projectId);
  const hook = { hooks: [{ type: 'http', url, timeout: 2 }] };
  // The start of a session takes no HTTP hook: a small script posts it, run without a shell.
  const start = {
    hooks: [
      {
        type: 'command',
        command: process.execPath.replaceAll('\\', '/'),
        args: [CLAUDE_START_SCRIPT.replaceAll('\\', '/'), url],
        timeout: 3,
      },
    ],
  };
  return {
    hooks: {
      SessionStart: [start],
      ...Object.fromEntries(HOOK_EVENTS.map((event) => [event, [hook]])),
    },
  };
}

function agentHookUrl(apiUrl: string, agentId: string, projectId?: string): string {
  const query = projectId ? `?projet=${encodeURIComponent(projectId)}` : '';
  return `${apiUrl.replace(/\/$/, '')}/api/agents/${encodeURIComponent(agentId)}/etat${query}`;
}

/** Whether this file exists. */
async function exists(file: string): Promise<boolean> {
  return fs.access(file).then(
    () => true,
    () => false,
  );
}

/**
 * An ADR read from its file: the title of its first heading, the status of its « Statut » line
 * (`- Statut : acceptée`, `Statut: Accepted`, or the line under a `## Statut` heading).
 */
export function adrOf(name: string, content: string): ProjectAdr {
  const title = /^#\s+(.+)$/m.exec(content)?.[1].trim() ?? name;
  const inline = /^\s*[-*]?\s*\**(?:statut|status)\**\s*:\s*(.+)$/im.exec(content)?.[1];
  const below = /^#{2,3}\s*(?:statut|status)\s*\n+\s*(.+)$/im.exec(content)?.[1];
  const status = (inline ?? below ?? '').replace(/\*+/g, '').trim();
  const accepted = /accept|adopt/i.test(status);
  const over =
    /(?<!\p{L})(fait|faite|faites|done|implémentée?|terminée?|remplacée?|superseded|refusée?|rejected|abandonnée?|dépréciée?|deprecated)(?!\p{L})/iu;
  // « acceptée (parties 3 et 5 faites) » is still to do: only a status that starts as over is.
  const finished = over.test(status.split('(')[0]);
  return { file: name, title, status: status || 'inconnu', todo: accepted && !finished };
}

/**
 * The column of the board an agent's work stands for (ADR-0058): the testeur's « Tests », the
 * relecteur's, the security's and the legal team's « Relecture », the others' « En cours ».
 */
export function stageOf(agent: AgentInfo): 'doing' | 'tests' | 'relecture' {
  const role = agent.role?.id;
  if (role === 'testeur') return 'tests';
  if (role === 'relecteur' || role === 'securite' || agent.role?.team?.id === 'juridique') {
    return agent.role?.leads ? 'doing' : 'relecture';
  }
  return 'doing';
}

/**
 * Claude Code's key helper (its `apiKeyHelper` setting): prints the Anthropic key of « Mes IA »
 * from the agent's terminal (ADR-0069). The key is in no file, only in that terminal.
 */
function claudeKeyHelper(): string {
  return `node -e "process.stdout.write(process.env.${CLAUDE_KEY_VARIABLE}||'')"`;
}

/**
 * The tool set of Polyagent's MCP server for a role, whatever its AI (`POLYAGENT_OUTILS`): the
 * chefs' tools by default (`polyagent`), the Direction tab's or a member's otherwise. An agent
 * without a role only asks questions.
 */
export function toolsetEnv(
  role: RoleInfo | undefined,
  metier?: TeamInfo['metier'],
): Record<string, string> {
  // A business team also records its decisions (ADR-0080).
  const decides: Record<string, string> = metier === 'ecrit' ? { POLYAGENT_METIER: metier } : {};
  if (role?.tools === 'polyagent') return decides;
  return { POLYAGENT_OUTILS: role?.tools ?? 'membre', ...decides };
}
