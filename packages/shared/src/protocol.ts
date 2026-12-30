import type { DurationEstimate } from './duration.js';

/** Terminal metadata returned by the REST API. */
export interface TerminalInfo {
  id: string;
  title: string;
  pid: number;
  cols: number;
  rows: number;
  createdAt: number;
  exited: boolean;
  exitCode?: number;
}

export interface CreateTerminalRequest {
  cols?: number;
  rows?: number;
  cwd?: string;
  title?: string;
  /** Shell to run (id from `GET /api/shells`); the server's default when omitted. */
  shell?: string;
}

/** A shell terminals can run: PowerShell, Git Bash… on Windows, bash, zsh… elsewhere. */
export interface ShellInfo {
  id: string;
  label: string;
}

export interface ShellsResponse {
  shells: ShellInfo[];
  /** Shell used when none is chosen. */
  default: string;
}

/** Messages sent by the browser over a terminal WebSocket. */
export type ClientMessage =
  { type: 'input'; data: string } | { type: 'resize'; cols: number; rows: number };

/** Messages sent by the server over a terminal WebSocket. */
export type ServerMessage =
  | {
      /** The terminal as it stands, sent first: to draw at this size (ADR-0082). */
      type: 'state';
      cols: number;
      rows: number;
      /** False when the terminal behind redraws its own lines on a resize (Windows). */
      reflow: boolean;
      data: string;
    }
  | {
      /** The terminal's new size, whichever page asked for it: every page draws at it (ADR-0095). */
      type: 'size';
      cols: number;
      rows: number;
    }
  | { type: 'output'; data: string }
  | { type: 'exit'; code: number }
  | { type: 'error'; message: string };

export const API_PREFIX = '/api';
export const WS_TERMINAL_PATH = '/ws/terminals';
export const DEFAULT_SERVER_PORT = 4000;

// ---- Agents, workspaces and builds (phases 2 and 3) ----

export type BuildStatus = 'idle' | 'building' | 'success' | 'failed';

export interface BuildState {
  status: BuildStatus;
  /** Incremented for every build started. */
  run: number;
  startedAt?: number;
  finishedAt?: number;
  /** Error lines extracted from the build output (empty on success). */
  errors: string[];
  /** Last few KB of raw build output. */
  output: string;
  /** When the preview was last updated from a successful build. */
  lastGoodAt?: number;
  /** True when files changed since the last finished build. */
  stale: boolean;
  /** The project has no web app: nothing is built, every « build » succeeds at once. */
  skipped?: boolean;
  /** Tests run after a successful build, when the project has a `test` script. */
  tests?: TestsState;
  /** The project's light checks run after a change to their files (ADR-0042). */
  checks?: CheckState[];
}

/** Réglages > Projet: continuous integration of the agents' branches (ADR-0044). */
export interface CiSettings {
  enabled: boolean;
  /** The project has an `origin` remote. */
  remote: boolean;
  /** That remote is on GitHub: its checks can be read. */
  github: boolean;
}

/** A check of continuous integration, by its name on GitHub. */
export interface CiCheck {
  name: string;
  url?: string;
}

/**
 * Continuous integration of an agent's branch (ADR-0044): pushed once the agent is done, then its
 * checks read on GitHub every minute while one runs.
 */
export interface CiState {
  /** `none`: the commit has no check on GitHub; `error`: the push or the reading failed. */
  status: 'pushing' | 'pending' | 'success' | 'failure' | 'none' | 'error';
  /** The commit pushed. */
  sha: string;
  /** Incremented at every push: a new push is a new try of the agent. */
  run: number;
  /** The checks that failed, with their links. */
  failed: CiCheck[];
  /** How many checks the commit has. */
  total: number;
  /** Why it failed to push or to read, or why there is no check. */
  message?: string;
  /** Last change. */
  at: number;
}

/** Last run of a declared check (ADR-0042). A red check does not block the preview. */
export interface CheckState {
  /** Id of the declared check (`tests-java`). */
  id: string;
  name: string;
  /** `running` from a change to its files until its result. */
  status: 'running' | 'passed' | 'failed';
  /** Incremented for every run started. */
  run: number;
  /** Lines that tell what failed (empty when it passed). */
  errors: string[];
  /** Last few KB of raw output. */
  output: string;
  finishedAt?: number;
}

/** Result of the tests of a build. A red test does not fail the build: the preview still updates. */
export interface TestsState {
  status: 'passed' | 'failed';
  /** Lines that tell what failed (empty when the tests passed). */
  errors: string[];
  /** Last few KB of raw test output. */
  output: string;
}

/** Difficulty of a task: 1 mechanical, 2 bounded feature, 3 several modules or risk, 4 decision. */
export type Difficulty = 1 | 2 | 3 | 4;

/** Model for each difficulty level, set in the settings (the chef may still choose another). */
export type DifficultyModels = Record<Difficulty, string>;

/** Where the default grid of models comes from (ADR-0069), for Réglages > IA. */
export interface DifficultyGridOrigin {
  /** The main AI of « Mes IA » it is drawn from; none: Claude's names by default. */
  from?: string;
  /** The tool whose models the grid holds. */
  engine: EngineId;
  /** The levels the person chose herself, over the default. */
  chosen: Difficulty[];
}

/**
 * What a task waits for: `person` when only the person can move it on (an answer, a merge to
 * approve, a build the agent gives up on), `alone` when the agents carry on without anyone.
 */
export interface AgentAttention {
  kind: 'person' | 'alone';
  reason: string;
}

export interface AgentInfo {
  id: string;
  name: string;
  task: string;
  branch: string;
  worktreePath: string;
  terminalId?: string;
  /** Command launched in the terminal (agent CLI or fake agent), if any. */
  command?: string;
  /** Shell of the agent's terminal (id from `GET /api/shells`), the default when unset. */
  shell?: string;
  /** Model asked of the AI (`--model`), its own default when unset. */
  model?: string;
  /** Difficulty (1 to 4) the chef gave the task, which chose the model (étude difficulté). */
  difficulty?: Difficulty;
  /** One sentence from the chef on why the task has this difficulty. */
  justification?: string;
  /** Time at work on its task so far (the AI working, not waiting), in milliseconds. */
  workedMs?: number;
  /** How long this kind of task took before (same role and difficulty); absent without enough measures. */
  estimate?: DurationEstimate;
  /** Whether it waits for the person or goes on by itself, and why; absent when nothing is going on. */
  attention?: AgentAttention;
  /** Times its context was emptied between two tasks (ResetRequest). */
  resets?: number;
  /** The card a new task put it on, and since when (ADR-0092); its earlier cards stay as they are. */
  card?: { id: string; since: number };
  createdAt: number;
  build: BuildState;
  /** Continuous integration of its branch, when the project sends it there (ADR-0044). */
  ci?: CiState;
  /** Files changed in the worktree and not yet committed. */
  changedFiles: string[];
  /** Commits on the agent branch that are not on the base branch. */
  commitsAhead: number;
  /** Commits on the base branch that the agent branch does not have. */
  commitsBehind: number;
  live: LiveState;
  feedback: FeedbackState;
  merge: MergeInfo;
  /** Steps recorded in the agent's history (phase 7). */
  historyLength: number;
  /** What the program in the agent's terminal is doing, read from its output. */
  activity: ActivityState;
  /** While it works: its last action in plain words, from its hooks (ADR-0078). */
  doing?: string;
  /** A question the agent asked on purpose (`poser_question`) that nobody answered yet. */
  ask?: {
    id: string;
    text: string;
    since: number;
    delivered: boolean;
    reminded: boolean;
    /** Why it is not delivered yet: who it waits for (« le directeur attend ta réponse »). */
    held?: string;
    /** The answer the agent proposes (ADR-0046); the person still answers. */
    defaut?: string;
    raison?: string;
  };
  /** Role of the agent in a team (développeur front, testeur, chef de projet…). */
  role?: AgentRole;
  /** The agent that created this one (a chef de projet or a chef d'équipe). */
  parent?: string;
  /**
   * Set while a new agent starts: its first build, then its AI starting and receiving its
   * role and task. Absent once it is at work (and for agents restored after a restart).
   */
  starting?: 'build' | 'ai';
  /**
   * Its AI does not run: it did not start (program not installed or not in the PATH of the
   * server), or it stopped on its own (ADR-0087). The terminal went back to the shell. Cleared once
   * a program runs in the terminal again.
   */
  startError?: string;
  /**
   * The project's setup script in its new worktree (ADR-0049): running, or failed with the end
   * of its output, in which case its AI waits for « Relancer la préparation » or « Lancer quand
   * même ». Absent once done, or without a script.
   */
  preparation?: { status: 'running' | 'failed'; output?: string };
  /**
   * Without a terminal, to save places under the limit (ADR-0031): `veille` put to sleep while
   * idle, it wakes when chosen or written to and resumes its conversation; `attente` waiting
   * for a free terminal, it starts on its own as soon as one frees up.
   */
  sleep?: 'veille' | 'attente';
  /** Step of the project plan the agent works on (`id` of a `PlanStep`). */
  step?: string;
  /**
   * Another provider than Anthropic serving its Claude Code (ADR-0036): DeepSeek, Kimi…
   * Absent for Anthropic.
   */
  /** Who serves its AI: a provider of Claude Code, or an AI of « Mes IA » (ADR-0069). */
  provider?: { id: string; name: string };
}

/** An agent being created: its worktree is being made, it is not in the list yet. */
export interface PendingAgent {
  name: string;
  role?: AgentRole;
  parent?: string;
}

export interface AgentRole {
  id: string;
  name: string;
  /** The team the role belongs to. */
  team?: { id: string; name: string };
  /**
   * Leads its team (chef d'équipe), the whole project (chef de projet), or every open project
   * from the Direction tab (directeur).
   */
  leads?: 'team' | 'project' | 'direction';
}

/**
 * `working`: the terminal is writing; `waiting`: it went quiet on a question or a permission
 * request; `idle`: it went quiet otherwise.
 */
export interface ActivityState {
  state: 'working' | 'waiting' | 'idle';
  since: number;
  /** The line holding the question, when waiting. */
  question?: string;
  /** The question is a numbered menu (« ❯ 1. Yes »): answered by its number. */
  menu?: boolean;
  /** What a permission menu is about: the lines above its question (a command, a file). */
  details?: string;
  /** The choices of a numbered menu, in order (« Yes », « No »…). */
  options?: string[];
  /**
   * A menu whose choices have no number (Claude Code's « trust this folder? »): the choice
   * marked « ❯ », from 0. It is answered with the arrows and Enter, never by a number.
   */
  cursor?: number;
  /** When idle: the last message of the AI (Claude Code's last paragraph), on one line. */
  last?: string;
}

export type FakeScenario = 'composant' | 'erreur' | 'question';

export interface CreateAgentRequest {
  name?: string;
  task?: string;
  /** Command typed into the agent's terminal at start, e.g. `claude` or `codex`. */
  command?: string;
  /** Run a scripted fake agent in the terminal instead of a real one. */
  fake?: FakeScenario;
  /** Shell of the agent's terminal (id from `GET /api/shells`). */
  shell?: string;
  /** Model passed to the AI with `--model` (e.g. `opus` for Claude Code). */
  model?: string;
  /**
   * Difficulty of the task (1 to 4): the model is taken from the settings' table, unless
   * `model` is given. `justification` says why, in one sentence.
   */
  difficulty?: Difficulty;
  justification?: string;
  /**
   * Why `model` was chosen instead of the grid's (ADR-0069), in one sentence: told to the person
   * with a model stronger than the grid, asked to her with a top model.
   */
  modelReason?: string;
  /**
   * Provider serving Claude Code (ADR-0036): `anthropic`, or one set up in Réglages >
   * Fournisseurs. When omitted, the provider the agent's role is given to, else Anthropic.
   */
  provider?: ProviderId | 'anthropic';
  /** An AI of « Mes IA » (ADR-0069), by its id: its tool, key and address. Over `command`. */
  ia?: string;
  /**
   * Role id (`GET /api/roles`): its AI and model are used unless given, its instructions are
   * handed to the AI with the task.
   */
  role?: string;
  /**
   * The agent creating this one (its MCP tools pass it). A chef d'équipe may only create the
   * roles of its team, a chef de projet only the chefs of the project's teams.
   */
  parent?: string;
  /**
   * Step of the project plan the agent works on. Without it, the agent takes the step of the
   * chef that creates it.
   */
  step?: string;
  /**
   * The card of the board the agent works on (ADR-0058). Without it, the card of the plan of its
   * step, else the card of the chef creating it.
   */
  card?: string;
  /**
   * `false` to get the answer as soon as the agent exists, without waiting for its first
   * build and the start of its AI (the page follows them through `starting`).
   */
  wait?: boolean;
}

/** A role an agent can take in a team, from a `.md` file with its instructions. */
export interface RoleInfo {
  id: string;
  name: string;
  /** Team the role belongs to (`dev`, `coordination`…). */
  team?: string;
  /** AI command launched by default (`claude`, `codex`, `gemini`, `aider`). */
  ai?: string;
  model?: string;
  description: string;
  /** Instructions handed to the AI (Markdown). */
  instructions: string;
  /**
   * Tools of the IDE the AI gets (`polyagent`: create agents, follow them, write to them;
   * `direction`: follow every open project and write to its chef de projet, in the Direction
   * tab only; `competences`: the responsable des compétences, in the Direction tab too, reads
   * the work of the coachs de compétences and proposes new versions of the role sheets;
   * `couts`: the directeur financier, in the Direction tab too, follows the tokens of every
   * agent, changes their models in batch and empties their context between two tasks).
   */
  tools?: 'polyagent' | 'direction' | 'competences' | 'couts' | 'guide' | 'idees';
  /**
   * OpenLegi MCP servers the AI gets with Claude Code (`mcp` in the file): `legifrance`,
   * `eurlex`, `rne`, `bodacc`, `bofip`. They need the OpenLegi token of the settings.
   */
  mcp?: OpenLegiService[];
  /**
   * Free MCP servers of Polyagent's list the AI gets with Claude Code (also `mcp` in the file):
   * `context7`, `playwright`, `chrome-devtools`, `a11y`, `semgrep`, `socket`, `arxiv`, `exa`.
   */
  mcpTools?: string[];
  /** Skills of Polyagent copied into `.claude/skills/` of the worktree (`skills` in the file). */
  skills?: string[];
  /**
   * Polyagent copies the current roles and teams into `.polyagent/roles-actuels/` of its
   * worktree (`roles-actuels: oui` in the file): the coach de compétences reads them there.
   */
  readsRoles?: boolean;
  /**
   * Wakes with a new conversation instead of resuming the old one (`reveil: neuf` in the file):
   * for roles that work on events and only need the current state (ADR-0033).
   */
  freshWake?: boolean;
  /** Claude Code tools allowed without asking (`autoriser` in the file): `WebSearch`, `WebFetch`. */
  allow?: string[];
  /** Id of the team this role leads (`chef` in the team file): a chef d'équipe. */
  leadOf?: string;
  /**
   * Built into Polyagent (a version adopted on the Compétences page replaces the shipped one),
   * or from the project's `.polyagent/roles/` (which wins).
   */
  source: 'polyagent' | 'projet';
}

export interface TeamInfo {
  id: string;
  name: string;
  description: string;
  /** Place in the lists (`ordre` in the file): dev, design, marketing, juridique, innovation. */
  order?: number;
  /** Role ids, in the order the work goes through them. */
  roles: string[];
  /** Role id of the team's chef (`chef` in the file), who creates and follows its agents. */
  lead?: string;
  /** Team ids to finish before this one (`apres` in the file). */
  after?: string[];
  /** In which case the chef de projet calls this team (`quand` in the file). */
  when?: string;
  /**
   * `"defaut": false` in the file: the team is not chosen until the person (or the chef de
   * projet's plan) picks it, so adding it to the catalogue changes no existing project.
   */
  optional?: boolean;
  /**
   * Its part in the business reference of the project, `docs/metier/` (ADR-0052): `ecrit`, a
   * business team that writes sourced decisions there; `lit`, a team that codes against it.
   */
  metier?: 'ecrit' | 'lit';
  source: 'polyagent' | 'projet';
}

export interface RolesResponse {
  roles: RoleInfo[];
  teams: TeamInfo[];
  /** Ids of the teams chosen for this project, the ones the chef de projet calls on. */
  selected: string[];
}

/** The preparation of a project (ADR-0057): its teams and the Jira project it follows. */
export interface ProjectSetup {
  toPrepare: boolean;
  teams: { id: string; name: string; description: string; optional?: boolean }[];
  /** The teams chosen, or those by default while none were chosen (`teamsChosen` false). */
  selected: string[];
  teamsChosen: boolean;
  /** The teams of another open project, proposed while this one has chosen none. */
  proposed?: { project: string; teams: string[] };
  jira: { project?: string; access: boolean };
}

/** A write of the directeur to Jira (ADR-0057): never a deletion. */
export type JiraWriteRequest =
  | { kind: 'projet'; key: string; name: string; template: 'scrum' | 'kanban' }
  | {
      kind: 'ticket';
      /** Its Jira project; for a change, the one of `key`. */
      project: string;
      /** The ticket to change; none: a new ticket. */
      key?: string;
      title?: string;
      /** In Markdown. */
      description?: string;
      criteria?: string[];
      priority?: string;
      labels?: string[];
    }
  | {
      kind: 'sprint';
      project: string;
      name: string;
      goal?: string;
      /** `YYYY-MM-DD`. */
      start?: string;
      end?: string;
      issues: string[];
    };

/** A write waiting for the person's « oui ». */
export interface PendingJiraWrite {
  id: string;
  at: number;
  write: JiraWriteRequest;
  /** The write in one sentence. */
  summary: string;
  /** The Polyagent project it is for, when the directeur said. */
  from?: string;
}

/** Changes to the preparation; `done` sets it aside without choosing anything. */
export interface ProjectSetupRequest {
  teams?: string[];
  /** A Jira project key; empty or null: follows none. */
  jira?: string | null;
  done?: boolean;
}

export interface TeamsRequest {
  selected: string[];
}

export interface MessageRequest {
  text: string;
  /** The agent writing (its MCP tools pass it); the person when unset. */
  from?: string;
}

export interface CommitRequest {
  message?: string;
}

export interface DiffResponse {
  /** Unified diff of the agent branch (commits + uncommitted changes) against the base. */
  diff: string;
  files: string[];
}

/** A permission the auto mode answered « yes, this once » in place of the person. */
export interface AutoValidation {
  at: number;
  /** The agent that asked. */
  agent: string;
  name: string;
  command: string;
}

/** What the directeur decided alone in the autonomy mode (ADR-0085). */
export interface AutonomyDecision {
  at: number;
  /** The agent answered. */
  agent: string;
  name: string;
  question: string;
  answer: string;
  /** Why, in the words of the directeur. */
  reason: string;
}

/** What the directeur works towards when it creates its own cards (ADR-0089). */
export interface AutonomyGoal {
  goal: string;
  /** « It is finished when… »: the person alone says they are met. */
  criteria: string[];
}

/** Where the person wants the autonomy to stop, whatever is left to do (ADR-0097). */
export interface AutonomyLimit {
  unit: 'jetons' | 'heures';
  value: number;
}

export interface ProjectState {
  name: string;
  status: 'preparing' | 'ready' | 'error';
  message?: string;
  baseBranch: string;
  /** Commits on the base branch (grows with each merge). */
  baseCommits: number;
  /** Remote the base branch is pushed to (GitHub, GitLab…), without credentials. */
  remoteUrl?: string;
  /** Base branch commits not pushed yet (undefined when unknown). */
  unpushed?: number;
  push: PushState;
  /**
   * False when the project has no web app (no package.json with a `build` script): no build,
   * no preview. Unknown while the project is being prepared.
   */
  webApp?: boolean;
  /** Agents being created, before they appear in the list. */
  creating?: PendingAgent[];
  /** Plan validated by the person and published by the chef de projet. */
  plan?: ProjectPlan;
  /**
   * Since when the project is at a standstill: its chef de projet stopped and no agent works
   * (ADR-0030). Undefined while something moves.
   */
  stalledSince?: number;
  /**
   * Since when the auto mode is on (ADR-0038): the permissions without risk (reading or checking
   * the project) are answered « yes, this once » without the person. Off until she turns it on,
   * and off again when the server restarts.
   */
  auto?: number;
  /** The last permissions the auto mode answered, the newest last. */
  autoLog?: AutoValidation[];
  /**
   * Since when the directeur runs the cards in place alone (ADR-0085). Off until the person turns
   * it on, and off again when the server restarts.
   */
  autonomy?: number;
  /**
   * The goal given with the second level of the autonomy (ADR-0089): the directeur then creates
   * its cards. Absent at the first level. Kept after the end, to compare it with the result.
   */
  autonomyGoal?: AutonomyGoal;
  /** Its limit while it is on, when the person gave one (ADR-0097). */
  autonomyLimit?: AutonomyLimit;
  /** Why the autonomy stopped by itself, until it is turned on again. */
  autonomyStopped?: string;
  /** The last decisions of the directeur, the newest last; kept on disk. */
  autonomyLog?: AutonomyDecision[];
  /**
   * The branches of the agents go to continuous integration once they are done (ADR-0044):
   * their code leaves for GitHub. Off by default, kept per project.
   */
  ci?: boolean;
  /**
   * Since when the person put the project on pause: the standstill is wanted, so it is neither
   * shown nor told to the directeur. Lifted by the person, or when an agent works again.
   */
  paused?: number;
  /**
   * A new project with neither teams nor a Jira project chosen, whose preparation the person has
   * not set aside (ADR-0057): the page offers to prepare it with the directeur.
   */
  toPrepare?: boolean;
}

// ---- Project plan ----

/**
 * The plan the person said « oui » to, published by the chef de projet (`publier_plan`). The
 * schema shows its steps and follows them through the agents working on each one.
 */
export interface ProjectPlan {
  objective: string;
  steps: PlanStep[];
  /** When the plan was published. */
  validatedAt: number;
  /** Agent that published it (a chef), none when it came from elsewhere. */
  author?: string;
  /** The card of the agile board it was made for: its agents are tied to it (ADR-0050). */
  card?: string;
}

export interface PlanStep {
  /** Short id, e.g. `e1` or `maquettes`. */
  id: string;
  title: string;
  /** Team of the step (`dev`, `design`…). */
  team?: string;
  /** Steps that must be done first. */
  dependsOn: string[];
  /** Files of the web app the step creates or changes, e.g. `src/pages/Contact.tsx`. */
  files: string[];
}

/**
 * The columns of the agile board (ADR-0050, 0058), in order: the work, then its tests, its
 * review (code, security, legal), the person's validation, done.
 */
export const BOARD_COLUMNS = [
  'backlog',
  'todo',
  'doing',
  'tests',
  'relecture',
  'validation',
  'done',
] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];

export type CardPriority = 'haute' | 'normale' | 'basse';

/** What must be true at the end of a card, written by the business teams (ADR-0052). */
export interface Criterion {
  id: string;
  text: string;
  checked: boolean;
  /**
   * Id of the declared check that carries it (ADR-0042): checked when the check passes on an
   * agent of the card, unchecked when it fails.
   */
  verification?: string;
}

/** A card of the board: a piece of work, from the backlog to done (ADR-0050). */
export interface BoardCard {
  id: string;
  title: string;
  description?: string;
  criteria: Criterion[];
  team?: string;
  priority: CardPriority;
  difficulty?: Difficulty;
  column: BoardColumn;
  /** Order in its column, smallest first. */
  rank: number;
  sprint?: string;
  /** The agents working on it. */
  agents: string[];
  /** Times it went back to « En cours » from the tests, the review or the validation (ADR-0058). */
  returns?: number;
  createdAt: number;
  updatedAt: number;
  /** Its work was merged into the base branch with a green build: it may go to done. */
  mergedAt?: number;
  /** Created by the directeur in autonomy, for this end criterion (ADR-0089). */
  director?: { criterion: string };
  /** The Jira ticket it follows (ADR-0051). */
  jira?: {
    key: string;
    url: string;
    status: string;
    category: JiraCategory;
    /** What Polyagent would write to Jira, waiting for the person (ADR-0051). */
    pending?: { category?: JiraCategory; comment?: string };
    /** The end comment was written. */
    commented?: boolean;
  };
}

/** Category of a Jira status, the same on every workflow. */
export type JiraCategory = 'new' | 'indeterminate' | 'done';

/** How a project follows a Jira project (ADR-0051). */
export interface JiraLinkState {
  /** Key of the Jira project followed; none when the project follows none. */
  project?: string;
  /** Column of the board for each category of Jira status. */
  columns: Record<JiraCategory, BoardColumn>;
  /** Custom field holding the acceptance criteria (`customfield_10042`); else the description. */
  criteriaField?: string;
  /** Last reading of Jira: when, and what it did or why it failed. */
  lastSync?: { at: number; created: number; updated: number; error?: string };
  /** An access to Jira is saved in the settings. */
  access: boolean;
  /** The writes to Jira go at once instead of waiting for the person. */
  autoWrite: boolean;
}

export interface Sprint {
  id: string;
  goal: string;
  /** End date, `AAAA-MM-JJ`. */
  ends?: string;
  closedAt?: number;
  /** When the directeur was asked for its review: its cards done, or its end date passed. */
  reviewAskedAt?: number;
}

export interface BoardState {
  cards: BoardCard[];
  sprints: Sprint[];
  /** The cards the directeur or the chef de projet proposes from the ADRs (ADR-0057). */
  draft?: BoardDraft;
}

/** A card proposed from an ADR or the spec, not on the board until the person keeps it. */
export interface DraftCard {
  id: string;
  title: string;
  description?: string;
  criteria: string[];
  team?: string;
  difficulty?: Difficulty;
  /** The ADR it comes from: `0012-connexion.md`. */
  adr?: string;
  /** Proposed for the first sprint. */
  inSprint: boolean;
  /** What a task of this difficulty took before (`durees.json`), when measured. */
  estimateMs?: number;
  /** Proposed by the directeur in autonomy: reserved to the person (ADR-0089). */
  director?: { criterion: string };
}

/** A proposed cutting of the ADRs into cards, and a first sprint (ADR-0057, part 4). */
export interface BoardDraft {
  at: number;
  /** Who proposed it: « Directeur », « Chef de projet ». */
  author?: string;
  cards: DraftCard[];
  sprint?: { goal: string; days: number };
}

/** The draft as the person keeps it: the cards listed are created, the others dropped. */
export interface DraftCommitRequest {
  cards: { id: string; title?: string; inSprint?: boolean }[];
  sprint?: { goal: string; days: number };
  /** Each card also becomes a ticket of the Jira project followed (ADR-0057). */
  jira?: boolean;
}

/** The cards created from a draft, and the Jira tickets made of them when asked. */
export interface DraftCommitResponse {
  cards: BoardCard[];
  jira?: { created: string[]; error?: string };
}

/** An ADR of the project and whether it is still to do (ADR-0057). */
export interface ProjectAdr {
  file: string;
  title: string;
  status: string;
  /** Accepted, and not said done, replaced or refused. */
  todo: boolean;
}

/** A business decision of `docs/metier/decisions.md` (ADR-0052). */
export interface MetierDecision {
  /** `D-012`. */
  id: string;
  title: string;
  team?: string;
  source?: string;
  /** As written: `à valider`, `validée`, `remplacée`… */
  status: string;
  /** It names a source (not « aucune »). */
  sourced: boolean;
  /** Still on an agent's branch, not merged into the base branch yet. */
  agent?: string;
}

export interface MetierState {
  decisions: MetierDecision[];
}

export interface PlanRequest {
  objective: string;
  steps: Partial<PlanStep>[];
  /** The chef publishing it (its MCP tools pass it). */
  agent?: string;
  /** The card of the agile board the plan is for (ADR-0050). */
  card?: string;
}

/**
 * À faire (no agent yet), en cours, attend une réponse, erreur (build or conflict), prête à
 * fusionner, terminée (merged).
 */
export type StepStatus = 'todo' | 'in-progress' | 'waiting' | 'error' | 'ready' | 'done';

/** How much an announcement matters: a question waits for the person, a report can wait. */
export type AnnouncePriority = 'low' | 'normal' | 'high';

/** A thing to say aloud, as pushed to every client (see EventMessage). */
export type AnnounceMessage = Extract<EventMessage, { type: 'announce' }>;

/** Messages pushed to every client over the events WebSocket. */
export type EventMessage =
  | {
      type: 'announce';
      text: string;
      priority: AnnouncePriority;
      at: number;
      /** The agent waiting for the person's answer: she can answer it aloud. */
      agent?: { id: string; name: string };
      /** The project of that agent (the page may be showing another one). */
      project?: string;
      /**
       * The directeur answers what the person said aloud (ADR-0071): read even when the
       * announcements are off, and the microphone opens for her answer.
       */
      conversation?: boolean;
    }
  | { type: 'snapshot'; project: ProjectState; agents: AgentInfo[] }
  | { type: 'project'; project: ProjectState }
  | { type: 'agent'; agent: AgentInfo }
  | { type: 'agent-removed'; id: string }
  | { type: 'board'; board: BoardState }
  | { type: 'projects'; projects: ProjectSummary[] };

/**
 * A project open in the IDE: several can be open at once, each with its agents. A request is
 * for the project named by the `X-Polyagent-Projet` header (or the `projet` query parameter,
 * or the `polyagent-projet` cookie for the previews), otherwise for the active one.
 */
export interface ProjectSummary {
  /** Stable while the project is open and across restarts. */
  id: string;
  name: string;
  /** Folder of the repository; none for the demo project. */
  path?: string;
  /** The one chosen last: requests without a project go to it. */
  active: boolean;
  status: ProjectState['status'];
  agents: number;
  /** Agents waiting for an answer. */
  waiting: number;
  /** Agents working right now (asleep ones do not count). */
  working: number;
  /** The Direction tab: its agents follow every other project. */
  direction?: boolean;
  /** Its chef de projet (the directeur in the Direction tab): what it is doing. */
  chef?: ChefStatus;
  /** Since when the project is at a standstill (see ProjectState). */
  stalledSince?: number;
  /** Since when the person put the project on pause (see ProjectState). */
  paused?: number;
  /** Since when the directeur runs it alone (see ProjectState). */
  autonomy?: number;
  /** Port of the project's own development server, never Polyagent's (ADR-0057). */
  port?: number;
  /** The port its configuration says, taken by Polyagent or another project: to change there. */
  portConflict?: { port: number; file: string; reason: string };
  /** Neither teams nor Jira chosen yet (see ProjectState). */
  toPrepare?: boolean;
  /** The Direction tab: reports kept for the directeur, not told yet; `late` when too old. */
  reports?: { count: number; since: number; late: boolean };
}

/**
 * What the chef de projet of a tab is doing, to see at a glance whether it is blocked:
 * `error` its AI did not start, `starting` it is starting, then its activity.
 */
export interface ChefStatus {
  id: string;
  name: string;
  state: 'working' | 'waiting' | 'idle' | 'starting' | 'error';
  since: number;
  /** Its question when waiting, its last message when idle, the error when its AI stopped. */
  text?: string;
}

/** Header (or query parameter `projet`) naming the project a request is for. */
export const PROJECT_HEADER = 'x-polyagent-projet';
/** The language of the page that asks (`fr`, `en`): the agents write to the person in it (ADR-0086). */
export const LANGUAGE_HEADER = 'x-polyagent-langue';
/** Cookie naming the project of the previews (frames cannot send a header). */
export const PROJECT_COOKIE = 'polyagent-projet';

export const WS_EVENTS_PATH = '/ws/events';
export const PREVIEW_PREFIX = '/preview';
/**
 * The start of the address of a built version, its project named in it (`/preview/~demo`): the
 * files a sandboxed frame asks for carry neither header nor cookie, only their address.
 */
export const inProject = (prefix: string, project: string | undefined): string =>
  project ? `${prefix}/~${encodeURIComponent(project)}` : prefix;

// ---- Live preview (phase 4) ----

export interface LiveState {
  status: 'stopped' | 'starting' | 'running' | 'error';
  /** Path of the live preview, proxied by the IDE server to the agent's Vite dev server. */
  url: string;
  port?: number;
  /** When the snapshot last received a successful build. */
  syncedAt?: number;
  /** Files updated in the preview by the last sync. */
  changedFiles?: string[];
  error?: string;
}

export const LIVE_PREFIX = '/live';

// ---- Architecture graph (phase 5) ----

/** Node states from the plan: à faire, en cours, terminé, erreur. */
export type NodeStatus = 'todo' | 'in-progress' | 'done' | 'error';

export type NodeKind = 'entry' | 'component' | 'module' | 'style';

export interface GraphNode {
  /** Path of the file relative to the project root, e.g. `src/App.tsx`. */
  id: string;
  label: string;
  kind: NodeKind;
  status: NodeStatus;
  /** The file differs from the base branch (added or modified by the agent). */
  changed: boolean;
  /** Declared in the agent's architecture plan. */
  planned: boolean;
  description?: string;
  /** Build errors that mention this file. */
  errors: string[];
  /** Project view: the agents whose branch adds or changes the file. */
  agents?: string[];
  /** Project view: steps of the plan that list the file. */
  steps?: string[];
}

export interface GraphEdge {
  from: string;
  to: string;
  /** Planned link to a file that does not exist yet. */
  planned: boolean;
}

export interface GraphResponse {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface FileResponse {
  path: string;
  content: string;
  changed: boolean;
}

/**
 * Optional file an agent writes at the project root to declare the architecture it is
 * building. Files that do not exist yet appear as "à faire" nodes.
 */
export const ARCHITECTURE_FILE = 'architecture.json';

export interface ArchitecturePlan {
  nodes: { file: string; label?: string; description?: string; parent?: string }[];
}

// ---- Fix loop, merge and push (phase 6) ----

/** Build errors and merge conflicts typed back into the agent's terminal. */
export interface FeedbackState {
  /** Send build errors and conflicts to the agent automatically. */
  enabled: boolean;
  /** Messages sent since the last successful build. */
  attempts: number;
  /** Total messages sent to this agent. */
  total: number;
  lastAt?: number;
  lastMessage?: string;
  /** Stopped after too many attempts without a successful build. */
  gaveUp: boolean;
  /**
   * The red build does not come from the agent's work (ADR-0043): the base branch fails the same
   * way on files it did not change. The agent is not told, its chef is.
   */
  outOfScope?: boolean;
  /** Times the agent went up to a stronger model because its build stayed red. */
  escalations?: number;
  /** The last such change of model. */
  lastEscalation?: { from?: string; to: string; at: number };
}

/** Commits on the base branch that the agent branch does not have yet. */
export interface MergeInfo {
  /** A merge of the base branch into the agent branch is in progress. */
  inProgress: boolean;
  /** Files that still contain conflict markers. */
  conflicts: string[];
  lastMergedAt?: number;
}

export interface PushState {
  status: 'idle' | 'pushing' | 'success' | 'error';
  at?: number;
  message?: string;
}

export interface RemoteRequest {
  url: string;
}

export interface FeedbackRequest {
  enabled: boolean;
}

export interface MergeResponse {
  agent: AgentInfo;
  project: ProjectState;
}

// ---- Replay (phase 7) ----

export type HistoryKind = 'build' | 'feedback' | 'commit' | 'conflict' | 'merge' | 'message';

/** One step of an agent's history; build steps keep a snapshot of the built sources. */
export interface HistoryFrame {
  index: number;
  kind: HistoryKind;
  at: number;
  label: string;
  /** Build status at that moment. */
  status: BuildStatus;
  errors: string[];
  /** Files that changed since the previous step. */
  files: string[];
  /** Step whose build output the preview shows (last successful build so far). */
  previewFrame?: number;
}

export interface HistoryResponse {
  frames: HistoryFrame[];
}

/** The music of a project, played again from its history (ADR-0088). */
export interface ProjectScore {
  players: { name: string; role?: string }[];
  /** From the oldest to the newest, a bounded number of them. */
  steps: ScoreStep[];
}

export interface ScoreStep {
  at: number;
  /** Index in `players`. */
  who: number;
  /** The first lines of code it added, never those of a file that may hold secrets. */
  lines: string[];
  /** End of a build: green, or red; absent for a commit. */
  green?: boolean;
}

export const REPLAY_PREFIX = '/replay';

// ---- Voice commands (phase 8) ----

export interface VoiceRequest {
  /** What the user said (transcript) or typed. */
  text: string;
  /** Agent shown in the panel, used when the command names none. */
  agentId?: string;
}

export type VoiceIntent =
  | 'help'
  | 'status'
  | 'create'
  | 'remove'
  | 'commit'
  | 'discard'
  | 'merge'
  | 'push'
  | 'build'
  | 'focus'
  | 'file'
  | 'message'
  | 'accept'
  | 'confirm'
  | 'cancel'
  | 'director'
  | 'unknown';

export interface VoiceResponse {
  intent: VoiceIntent;
  /** Answer shown on screen and spoken. */
  reply: string;
  /** A risky action waits for an explicit « oui ». */
  confirmation?: { question: string; expiresAt: number };
  /** Node to center in the schema and outline in the preview. */
  focus?: { agentId: string; file: string };
  /** File to open in the file explorer, on the base branch (ADR-0047). */
  file?: string;
  /** The action ran (or the answer is complete). */
  ok: boolean;
  /** Not read aloud: the directeur answers in its own words (ADR-0071). */
  silent?: boolean;
}

// ---- Settings: GitHub token and choice of the project ----

/**
 * A check the project declares (ADR-0042): run without a shell on a frozen copy of its folder
 * after a change to its files. Kept by Polyagent, never in the repository.
 */
export interface Verification {
  /** Stable id, from the name (`tests-java`). */
  id: string;
  name: string;
  /** Folder it runs in, relative to the project (`.` for its root). */
  folder: string;
  /** The program and its arguments, separately: `["mvn", "-B", "test"]`. */
  command: string[];
  /** Longest run, in seconds. */
  timeoutSec: number;
  /** The files it checks, a pattern relative to the project (`backend/**`). */
  files: string;
  /** Light: runs on this PC after each change; heavy: left to continuous integration. */
  weight: 'legere' | 'lourde';
}

export interface VerificationsResponse {
  verifications: Verification[];
  /** Checks proposed from what the project holds (`pom.xml`, scripts of a `package.json`). */
  proposal: Verification[];
}

export interface GitHubSettings {
  /** A token is saved in the settings (it is never sent back, only its last characters). */
  token: boolean;
  /** Last characters of the saved token, e.g. `…a1b2`. */
  hint?: string;
  /** GitHub account of the saved token, when GitHub confirmed it. */
  login?: string;
  /** A token is also given by MULTI_IDE_GIT_TOKEN (used when none is saved). */
  env: boolean;
}

/** Who reads aloud: the browser's voice, the stack's Piper, or OpenAI with the person's key. */
export type VoiceEngineId = 'navigateur' | 'piper' | 'openai';

/**
 * Who turns the person's speech into words (ADR-0070): the browser's recognition, Whisper in the
 * stack's voice service, or OpenAI's Whisper with the person's key.
 */
export type ListenEngineId = 'navigateur' | 'local' | 'openai';

/** The voices of OpenAI's speech API (the same set for its current models). */
export const OPENAI_VOICES = [
  'alloy',
  'ash',
  'coral',
  'echo',
  'fable',
  'nova',
  'onyx',
  'sage',
  'shimmer',
] as const;
export const DEFAULT_OPENAI_VOICE = 'alloy';

export interface VoiceSettings {
  /** The one that reads aloud now. */
  engine: VoiceEngineId;
  engines: { id: VoiceEngineId; ready: boolean; note?: string }[];
  /** What the person says goes to the directeur, the fixed commands as a fallback (ADR-0071). */
  director: boolean;
  /** Who listens (ADR-0070). */
  listen: {
    /** The one in use now. */
    engine: ListenEngineId;
    engines: { id: ListenEngineId; ready: boolean; note?: string }[];
  };
  openai: {
    /** A key is saved (never sent back, only its last characters). */
    key: boolean;
    hint?: string;
    voice: string;
    voices: string[];
  };
}

export interface VoiceSettingsRequest {
  engine?: VoiceEngineId;
  /** Who listens (ADR-0070). */
  listen?: ListenEngineId;
  /** Everything said goes to the directeur (ADR-0071). */
  director?: boolean;
  /** Empty removes the key. */
  openaiKey?: string;
  openaiVoice?: string;
}

/** OpenLegi's MCP servers: French and European law, companies, legal notices, tax doctrine. */
export type OpenLegiService = 'legifrance' | 'eurlex' | 'rne' | 'bodacc' | 'bofip';

export interface OpenLegiSettings {
  /** A token is saved in the settings (never sent back, only its last characters). */
  token: boolean;
  hint?: string;
  /** A token is also given by OPENLEGI_TOKEN (used when none is saved). */
  env: boolean;
}

/** The access to Jira (ADR-0051): Cloud or Server / Data Center. The token never comes back. */
export interface JiraSettings {
  site?: string;
  /** E-mail (Cloud) or user name (Server with a password); none for a personal access token. */
  user?: string;
  token: boolean;
  hint?: string;
}

export interface JiraSettingsRequest {
  site?: string;
  user?: string;
  /** Empty: removes the access. Absent: keeps the saved token. */
  token?: string;
}

/** What « Tester » found on the Jira site. */
export interface JiraTestResponse {
  kind: 'cloud' | 'server';
  user: string;
  projects: { key: string; name: string }[];
}

export interface OpenLegiTokenRequest {
  token: string;
}

/** A free MCP server of Polyagent's list, for the settings. */
export interface McpToolInfo {
  id: string;
  name: string;
  description: string;
  /** Who publishes it, with its address. */
  source: string;
  /** Remote server: nothing to install. */
  remote: boolean;
  /** Program a local server runs with (`npx`, `uvx`). */
  program?: string;
  /** Its program was found on this PC (always true for a remote server). */
  available: boolean;
  /** How to install the missing program. */
  install?: string;
  /** Environment variable of an optional key (more requests), and whether it is set. */
  key?: string;
  keySet: boolean;
  /** Roles that use it. */
  roles: string[];
}

/** A Claude Code plugin that goes with the roles, installed once by the person. */
export interface PluginInfo {
  id: string;
  description: string;
  command: string;
}

export interface ToolsResponse {
  tools: McpToolInfo[];
  plugins: PluginInfo[];
}

/**
 * Providers that serve Claude Code in place of Anthropic, through their Anthropic-compatible
 * API (ADR-0036).
 */
export type ProviderId = 'deepseek' | 'kimi' | 'glm' | 'ollama';

/** A provider of Réglages > Fournisseurs, as the page sees it (the key is never sent back). */
export interface ProviderSettings {
  id: ProviderId;
  name: string;
  /** Its Anthropic-compatible address. */
  url: string;
  /** Only Ollama's address can be changed (another PC, or the host seen from Docker). */
  urlEditable: boolean;
  /** It needs a key (Ollama on this PC does not). */
  needsKey: boolean;
  /** A key is saved, with its last characters. */
  key: boolean;
  hint?: string;
  /** Model given to Claude Code for every model name; the provider's mapping when unset. */
  model?: string;
  /** It needs a model name (Ollama: the model pulled on the PC). */
  needsModel: boolean;
  /** Ready to serve agents: key and model given when needed. */
  ready: boolean;
  /** Roles whose new agents use it, unless chosen otherwise when created. */
  roles: string[];
  /** Where to get a key, and what it costs or what it is good for. */
  site: string;
  note: string;
}

/** The AI program launched in an agent's terminal (ADR-0068). */
export type EngineId = 'claude' | 'codex' | 'opencode';

/** One engine, as Réglages > IA shows it. */
export interface EngineState {
  id: EngineId;
  name: string;
  note: string;
  /** Its program is found on this computer. */
  installed: boolean;
  /** It can serve agents now: installed and, for Codex, signed in (OpenCode: installed). */
  ready: boolean;
  /** How it is signed in (« connecté par ton abonnement ChatGPT »), never its token. */
  login?: string;
}

/** Réglages > IA: the engines, and for each role its engines in order, preferred first. */
export interface EngineSettings {
  engines: EngineState[];
  /** Role id to engines; a role not listed uses its sheet's AI (Claude Code by default). */
  roles: Record<string, EngineId[]>;
}

/** Changes the engines of one role; an empty list gives it back its sheet's AI. */
export interface EngineRequest {
  role: string;
  engines: EngineId[];
}

/** Changes one provider: an absent field stays as it is, an empty key removes it. */
export interface ProviderRequest {
  key?: string;
  model?: string;
  url?: string;
  roles?: string[];
}

/**
 * Which agents start again when a project is reopened from the welcome screen (ADR-0060): all
 * of them, only the chefs (the members wait asleep until a chef or the person wakes them), or
 * none.
 */
export type Relance = 'tous' | 'chefs' | 'aucun';
export const RELANCES: Relance[] = ['tous', 'chefs', 'aucun'];

/** The welcome screen shown when Polyagent starts with no project open (ADR-0060). */
export interface AccueilResponse {
  /** Only installations without pre-existing settings get the automatic walkthrough. */
  firstRun: boolean;
  /** A project is open: the welcome screen is not needed. */
  ouvert: boolean;
  /** The tabs open when Polyagent last stopped (folders; the Direction tab left out). */
  session: string[];
  /** The Direction tab was open too: it comes back with the session. */
  direction: boolean;
  /** Projects opened before, most recent first. */
  recent: string[];
}

/** Opens projects from the welcome screen (ADR-0060). */
export interface ReprendreRequest {
  /** Folders to open, the first in front; `''` is the demo project. None: the last session. */
  projets?: string[];
  /**
   * The Direction tab alone, in front (ADR-0062): to start from an idea, or to go to the
   * directeur. Its agents start again as `relance` says; none is created.
   */
  direction?: boolean;
  relance: Relance;
}

export const TRACKING = ['kanban', 'jira', 'libre'] as const;
export type Tracking = (typeof TRACKING)[number];
export interface InstallationRequest {
  folder?: string;
  tracking?: Tracking;
  voiceDirector?: boolean;
}

export interface GuidedProjectRequest {
  name: string;
  folder?: string;
  template: ProjectTemplate;
  ideaId?: string;
  description: string;
  tracking: Tracking;
  jira?: string;
  teams: string[];
  ai?: string;
  startChef: boolean;
}

/** The choices made in the wizard before the study of an idea, kept with it (ADR-0077). */
export type IdeaPlan = Pick<
  GuidedProjectRequest,
  'name' | 'folder' | 'template' | 'tracking' | 'jira'
>;

export interface SettingsResponse {
  tracking: Tracking;
  github: GitHubSettings;
  openlegi: OpenLegiSettings;
  jira: JiraSettings;
  voice: VoiceSettings;
  providers: ProviderSettings[];
  project: {
    /** Identifier of the active project (see ProjectSummary). */
    id: string;
    /** Folder of the project; none for the demo project. */
    path?: string;
    name: string;
    demo: boolean;
    /** Given by MULTI_IDE_PROJECT: opened again at each start, whatever is chosen here. */
    fromEnv: boolean;
  };
  /** Projects opened before, most recent first. */
  recent: string[];
  /** Folder proposed for cloning or creating a project (the one holding Polyagent). */
  folder: string;
  /** Terminals running now, agents included, in every tab, and the most allowed at once. */
  terminals: { active: number; max: number };
  /** Share of a quota, in percent, past which agents pause cleanly when no other AI is free. */
  quotaPause: number;
}

export interface QuotaPauseRequest {
  percent: number;
}

export interface TerminalLimitRequest {
  max: number;
}

export interface GitHubTokenRequest {
  /** Empty to remove the saved token. */
  token: string;
}

export interface GitHubRepo {
  fullName: string;
  /** https address to clone. */
  url: string;
  private: boolean;
  description?: string;
  updatedAt?: string;
}

export interface OpenProjectRequest {
  /** Folder of a git repository on this machine; none for the demo project. */
  path?: string;
  /** Opens it in a new tab, beside the open projects, instead of in place of the active one. */
  keep?: boolean;
}

export interface CloneProjectRequest {
  /** https://github.com/moi/projet.git, git@github.com:moi/projet.git… */
  url: string;
  /** Folder in which the clone is made; the default folder when omitted. */
  folder?: string;
  /** Name of the clone's folder; the repository's name when omitted. */
  name?: string;
  /** Opens it in a new tab, beside the open projects. */
  keep?: boolean;
}

export type ProjectTemplate = 'web' | 'vide';

export interface NewProjectRequest {
  name: string;
  folder?: string;
  /** `web`: a React + Vite app to start from; `vide`: a README only. */
  template: ProjectTemplate;
  /** Remote (`origin`) to push to, e.g. an empty repository created on GitHub. */
  remote?: string;
  /**
   * A recent project whose settings the new one starts with (ADR-0061): teams, Jira link,
   * continuous integration. Never its repository, board or agents.
   */
  reglagesDe?: string;
  /** Opens it in a new tab, beside the open projects. */
  keep?: boolean;
  /**
   * The directeur, created when there is none, asks the person what the project is about
   * (ADR-0063). Sent by the « Nouveau projet » form.
   */
  directeur?: boolean;
}

/** Settings files of a project's state folder that a new project may start with (ADR-0061). */
export const REGLAGES_REPRIS = ['teams.json', 'jira.json', 'integration.json'] as const;

export interface FolderEntry {
  name: string;
  path: string;
  /** The folder is a git repository. */
  git: boolean;
}

export interface FoldersResponse {
  path: string;
  /** The folder itself is a git repository. */
  git: boolean;
  /** Folder above, none at the root of a drive. */
  parent?: string;
  folders: FolderEntry[];
  /** Drives of the machine (Windows), to leave the current one. */
  roots?: string[];
}

// ---- Compétences: versioned role sheets ----

/**
 * Where a version of a role sheet stands. `proposee`: waiting for the person; `active`: the
 * sheet new agents get; `retiree`: was active, replaced since; `refusee`: the person said no.
 */
export type SheetStatus = 'proposee' | 'active' | 'retiree' | 'refusee';

export interface SheetVersion {
  /** 0 is the sheet shipped with Polyagent, never stored. */
  version: number;
  status: SheetStatus;
  /** Why this version: the problem seen (with its proof) and the expected effect. */
  reason: string;
  /** Who proposed it: an agent's name, or `Polyagent` for version 0. */
  author: string;
  createdAt: number;
  /** When the person applied, refused or rolled it back. */
  decidedAt?: number;
  /** The bench run on a proposed version, against the version in use. */
  bench?: SheetBench;
}

/**
 * Banc d'essai: the version in use (A) and the proposed one (B) do the same reference tasks
 * with real agents in an open project, then their work is compared.
 */
export interface SheetBench {
  runs: BenchRun[];
  /** The comparison of B with A, once the agents are done. */
  verdict?: BenchVerdict;
  /** Task by task, what A and B did against the criteria. */
  details?: string;
  judgedAt?: number;
  /** Who compared: the responsable des compétences' name, or `la personne`. */
  judgedBy?: string;
}

export type BenchVerdict = 'meilleure' | 'egale' | 'moins-bonne';

export interface BenchRun {
  project: string;
  projectName: string;
  /** Title of the reference task. */
  task: string;
  /** The agent working with the version in use, and that version. */
  before: string;
  beforeVersion: number;
  /** The agent working with the proposed version. */
  after: string;
}

/** A task a role does again with each new version of its sheet. */
export interface ReferenceTask {
  title: string;
  /** Precise and checkable, as a chef would give it. */
  task: string;
  /** What a good result has: the comparison checks each one. */
  criteria: string;
}

export interface RoleSheets {
  role: string;
  name: string;
  /** The version new agents get: 0 for Polyagent's. */
  active: number;
  /** Newest first, version 0 last. */
  versions: SheetVersion[];
}

export interface CompetencesResponse {
  /** Roles with at least one stored version first, then the others. */
  roles: RoleSheets[];
  /** Versions waiting for the person's answer. */
  waiting: number;
}

export interface SheetResponse {
  role: string;
  version: number;
  /** Its status, reason and bench. */
  entry: SheetVersion;
  text: string;
  /** Unified diff from the active version to this one (empty for the active one). */
  diff: string;
}

export interface SheetProposal {
  role: string;
  /** The whole role file: `---` header, then the instructions. */
  text: string;
  reason: string;
  /** The agent proposing it (its MCP tools give it); none from the page. */
  agent?: string;
}

/** What a coach de compétences changed on its branch, for the responsable des compétences. */
export interface CoachWork {
  project: string;
  projectName: string;
  agent: string;
  status: string;
  /** Unified diff of `.polyagent/roles/`, `.claude/skills/` and `docs/innovation/`. */
  diff: string;
}

// ---- Coûts: the tokens of the agents ----

/**
 * Tokens of an AI, as Claude Code logs them. `weighted` counts them as input tokens of the same
 * model: a cache read weighs 0.1, a cache write 1.25, an output token 5, as they are billed.
 */
export interface TokenUsage {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
  weighted: number;
  /** Answers of the AI. */
  turns: number;
}

export interface AgentCosts {
  id: string;
  name: string;
  role?: string;
  team?: string;
  /** A chef: its context grows all day. */
  leads?: AgentRole['leads'];
  /** The AI program (`claude`, `codex`…). */
  ai?: string;
  model?: string;
  /** Difficulty the chef gave its task. */
  difficulty?: Difficulty;
  /** Claude Code logs its tokens; the other AIs are not measured. */
  measured: boolean;
  today: TokenUsage;
  total: TokenUsage;
  /** Money spent today and in all, from the price of its model; none when the price is unknown. */
  cost?: number;
  totalCost?: number;
  /** Tokens the AI read on its last answer: the size of its context now. */
  context: number;
  /** Times its context was emptied between two tasks. */
  resets?: number;
}

export interface ProjectCosts {
  id: string;
  name: string;
  direction?: boolean;
  agents: AgentCosts[];
  today: TokenUsage;
  cost?: number;
}

/** What an agent removed since spent today: still part of the total of the day. */
export interface RemovedCosts {
  name: string;
  project: string;
  role?: string;
  model?: string;
  difficulty?: Difficulty;
  today: TokenUsage;
  cost?: number;
}

/** Price of each model in dollars per million input tokens, matched on a part of its name. */
export type ModelPrices = Record<string, number>;

/** What the tasks of one difficulty level cost (agents still there and removed ones of the day). */
export interface LevelCosts {
  /** Absent: tasks given no difficulty. */
  level?: Difficulty;
  agents: number;
  /** Weighted tokens spent today, then in all (the removed agents count for today only). */
  weightedToday: number;
  weightedTotal: number;
  /** Money for the agents whose model has a price. */
  costToday: number;
  costTotal: number;
  /** Agents of this level whose model has no price: their cost is missing from the sums. */
  unpriced: number;
}

export interface CostsResponse {
  /** Local day, `AAAA-MM-JJ`. */
  day: string;
  projects: ProjectCosts[];
  /** Agents removed that spent something today; `today` counts them. */
  removed: RemovedCosts[];
  today: TokenUsage;
  /** Money spent today by the agents whose model has a price. */
  cost?: number;
  /** Cost per difficulty level, to compare the grid with a single model. */
  levels: LevelCosts[];
  prices: ModelPrices;
  /** Daily budget in millions of weighted tokens, for all projects; none: no alert. */
  budget?: number;
}

/** Changes the model of several agents at once: those matching every filter given. */
export interface ModelsRequest {
  model: string;
  project?: string;
  team?: string;
  role?: string;
  /** Agents named one by one, `<project>/<agent>`. */
  agents?: string[];
  /** The agent asking (the directeur financier's tools). */
  agent?: string;
}

export interface ModelChange {
  project: string;
  agent: string;
  name: string;
  model: string;
  /** Switched in its running AI (`/model`); otherwise from its next start. */
  live: boolean;
}

/** A question an agent asks its chef (or the person) on purpose. */
export interface QuestionRequest {
  text: string;
  /** The answer the asker would give (ADR-0046): one of the choices of the question. */
  defaut?: string;
  /** Why, in one sentence. */
  raison?: string;
}

/** A question waiting for the person, with the answer proposed (ADR-0046). */
export interface PendingQuestion {
  projectId: string;
  projectName: string;
  agentId: string;
  agentName: string;
  questionId: string;
  text: string;
  defaut?: string;
  raison?: string;
  since: number;
}

/** The questions whose proposed answer the person accepts, one or several at once. */
export interface AcceptDefaultsRequest {
  items: { projectId: string; agentId: string; questionId: string }[];
}

export interface AcceptDefaultsResponse {
  accepted: { agentName: string; defaut: string }[];
  /** Those that could not be: answered meanwhile, no proposal, agent gone. */
  refused: { questionId: string; reason: string }[];
}

/** Empties an agent's context: handoff written, session cleared, role and task given again. */
export interface ResetRequest {
  /** The next task; without it, the same task goes on from the handoff. */
  task?: string;
  /** The step of the plan the next task belongs to; refused when it is another team's. */
  step?: string;
  /** The card of the board the next task belongs to (ADR-0092); the agent leaves its earlier one. */
  card?: string;
  /** The agent already wrote its handoff (`.polyagent/passation.md`): a chef resetting itself. */
  written?: boolean;
}

/** A page of Polyagent's own documentation, read by the guide of the Aide page (ADR-0028). */
export interface GuideDoc {
  /** Path in Polyagent's repository, `docs/runbook.md`. */
  path: string;
  title: string;
}

export interface GuideHit {
  path: string;
  line: number;
  /** The heading the line is under. */
  section: string;
  text: string;
}

export interface GuideRequest {
  /** AI command instead of the role's (tests). */
  command?: string;
}

/** The guide of the Aide page: an agent of the Direction tab, created the first time. */
export interface GuideResponse {
  /** Id of the Direction tab. */
  project: string;
  agent: AgentInfo;
}

/** The directeur made ready at start (`pnpm demarrer`): created, or already there. */
export interface DirecteurResponse extends GuideResponse {
  created: boolean;
}

/** A phone or other computer allowed to use Polyagent over the network (ADR-0033). */
export interface DeviceInfo {
  id: string;
  name: string;
  pairedAt: number;
  lastSeen: number;
}

/** Where a model was found: the AI that offers it, or Ollama (served through Claude Code). */
export type ModelSource = 'claude' | 'codex' | 'opencode' | 'ollama';

/** One model an AI offers on this computer, to choose in a list rather than type. */
export interface ModelChoice {
  /** What `--model` receives: `opus`, `gpt-5.5`, `openai/gpt-5.5`, `qwen3-coder:30b`. */
  value: string;
  label: string;
  source: ModelSource;
  /** The heading it is listed under: `Codex`, `OpenCode › openai`. */
  group: string;
}

/** The models of every AI, as last read (`GET /api/modeles`). */
export interface ModelCatalogResponse {
  models: ModelChoice[];
  /** When the AIs were last asked; none: never yet. */
  at?: number;
  /** A reading is under way. */
  refreshing?: boolean;
}

/** A kind of AI the person can add to « Mes IA » (ADR-0069). */
export type MyAiKind = 'claude' | 'codex' | 'opencode' | 'deepseek' | 'kimi' | 'glm' | 'ollama';

/** How it is paid: the subscription signed in on this PC, a key, or nothing (on this PC). */
export type MyAiAccess = 'abonnement' | 'cle' | 'local';

/** What « Ajouter une IA » offers for each kind. */
export interface MyAiKindInfo {
  kind: MyAiKind;
  name: string;
  /** The tool Polyagent runs for it. */
  engine: EngineId;
  access: MyAiAccess[];
  /** Its address can be changed (Ollama on another PC). */
  urlEditable: boolean;
  /** It needs a model name (Ollama: the model pulled). */
  needsModel: boolean;
  site?: string;
  note: string;
}

/** One AI of « Mes IA », in the order of the list (the order of backup). */
export interface MyAi {
  id: string;
  kind: MyAiKind;
  name: string;
  access: MyAiAccess;
  engine: EngineId;
  /** A key is kept in the keychain, with its last characters; never the key itself. */
  key: boolean;
  hint?: string;
  url?: string;
  model?: string;
  paused: boolean;
  /** It can serve agents now. */
  ready: boolean;
  /** What it lacks, or how it is signed in. */
  state: string;
}

export interface MyAisResponse {
  ais: MyAi[];
  kinds: MyAiKindInfo[];
}

/** Adds an AI (POST) or changes one (PUT): what is absent stays as it is. */
export interface MyAiRequest {
  kind?: MyAiKind;
  access?: MyAiAccess;
  name?: string;
  /** Empty: removes the key. */
  key?: string;
  url?: string;
  model?: string;
  paused?: boolean;
}

/**
 * The AIs of « Mes IA » a project may use, and a role in it (ADR-0069, step 3): ids of « Mes
 * IA ». Empty lists mean no restriction. With both, a role's agents use only the AIs in both.
 */
export interface AiRestriction {
  projet: string[];
  roles: Record<string, string[]>;
}

/** Réglages > Projet > IA permises: the restriction, and what is outside it now. */
export interface AiRestrictionResponse {
  restriction: AiRestriction;
  /** « Mes IA », to choose from. */
  ais: { id: string; name: string }[];
  /** Agents whose AI is not permitted (started before, or outside « Mes IA »). */
  outside: { id: string; name: string; ai?: string }[];
}

/**
 * A costly model a chef or an escalation asked for (ADR-0069): the agent works with the grid's
 * model until the person says « oui ».
 */
export interface ModelPermission {
  id: string;
  at: number;
  /** The project (tab) of the agent. */
  project: string;
  projectName: string;
  agent: string;
  agentName: string;
  /** The model asked for, and the one the agent has meanwhile. */
  model: string;
  current?: string;
  difficulty?: Difficulty;
  /** Why it is asked: a top model, past the day's budget, or an agent still red at the top. */
  why: 'pointe' | 'budget' | 'escalade';
  /** What the chef wrote, or what the escalation saw. */
  reason: string;
}

/** Réglages > Téléphone, asked from the PC only. */
export interface DevicesResponse {
  /** The server listens on the network (`pnpm demarrer --reseau`). */
  network: boolean;
  /** Addresses of the PC on the local network, with the port: `http://192.168.1.20:4000`. */
  addresses: string[];
  devices: DeviceInfo[];
  /** Tailscale on this PC (ADR-0053): HTTPS and access from anywhere. */
  tailscale: {
    installed: boolean;
    running: boolean;
    /** The PC's name in the person's Tailscale network, `pc.tailnet.ts.net`. */
    name?: string;
    command: string;
    /** Where its HTTPS address leads now (`http://127.0.0.1:5173`); none: nothing published. */
    served?: string;
    /** That address leads to this Polyagent; `false`: to another program (a phone gets a 502). */
    servesUs?: boolean;
  };
}

/** A code to pair one device, valid a few minutes. */
export interface PairingResponse {
  /** Address the phone opens (shown as a QR code). */
  url: string;
  /** The same address as an SVG QR code. */
  qr: string;
  /** The same pairing as 6 digits, typed in the app of a home screen. */
  short: string;
  expiresAt: number;
}

// ---- Where the time goes (ADR-0045) ----

/** The state of an agent as the time log keeps it: no content, only where it stands. */
export type TimeState =
  | 'travaille'
  | 'attend-personne'
  | 'attend-terminal'
  | 'rouge'
  | 'prete'
  | 'repos'
  | 'veille'
  | 'fusionnee'
  | 'fin';

/** A task of an agent, from its first state to its merge (or the removal of the agent). */
export interface TimeTask {
  agentId: string;
  name?: string;
  start: number;
  end?: number;
  workMs: number;
  waitPersonMs: number;
  waitTerminalMs: number;
  redMs: number;
  /** From « ready to merge » to the merge. */
  readyToMergeMs?: number;
  merged: boolean;
}

/** The three figures of a day for the project. */
export interface TimeDay {
  /** Local day, `2026-11-18`. */
  day: string;
  /** Time the agents were on their tasks (working, waiting, red, ready), summed. */
  activeMs: number;
  waitPersonMs: number;
  /** Share of the active time spent waiting for the person, from 0 to 1. */
  waitShare: number;
  /** Median delay between « ready to merge » and the merge, for the tasks merged that day. */
  medianReadyToMergeMs?: number;
  merged: number;
}

/** A wait going on: an answer, or a branch ready to merge. */
export interface TimeWait {
  agentId: string;
  name?: string;
  state: 'attend-personne' | 'prete';
  since: number;
}

export interface TimeReport {
  /** The last days with activity, the oldest first. */
  days: TimeDay[];
  /** The oldest first. */
  waits: TimeWait[];
  /** The most recent first (100 at most). */
  tasks: TimeTask[];
}

/** What the file explorer looks at (ADR-0047): the base branch, or an agent's worktree. */
export interface ExplorerEntry {
  name: string;
  /** Path from the repository's root, with `/`. */
  path: string;
  kind: 'dossier' | 'fichier';
  /** Bytes, for a file. */
  size?: number;
  /** Agent's worktree: the file (or a file under the folder) differs from the base branch. */
  changed?: boolean;
}

export interface ExplorerTree {
  /** Undefined for the base branch. */
  agent?: string;
  /** Folder listed, `''` for the root. */
  dir: string;
  entries: ExplorerEntry[];
}

export interface ExplorerFile {
  path: string;
  size: number;
  /** Absent when the file is binary or over 1 Mo: its name and size are enough. */
  content?: string;
  binary?: boolean;
  tooBig?: boolean;
  /** The base branch is never written from the editor (ADR-0002). */
  readOnly: boolean;
  changed: boolean;
}

export interface ExplorerHit {
  path: string;
  /** Content search: line number (from 1) and the line. */
  line?: number;
  text?: string;
}

export interface ExplorerSearch {
  hits: ExplorerHit[];
  /** More hits than returned. */
  truncated: boolean;
}

/** The colors of a post-it on the whiteboard of ideas (ADR-0059). */
export const NOTE_COLORS = ['jaune', 'rose', 'bleu', 'vert'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

/** A post-it of the whiteboard: placed freely, maybe in an idea. */
export interface IdeaNote {
  id: string;
  text: string;
  /** Place on the board, in pixels from its top left corner. */
  x: number;
  y: number;
  color: NoteColor;
  /** The idea it belongs to. */
  idea?: string;
  at: number;
  /** Who put it: the person (none) or the directeur. */
  author?: 'directeur';
  /** Put away with the old ideas (ADR-0064): kept, off the board. */
  archivedAt?: number;
}

/** The parts of the study of an idea, each written by its agent (ADR-0059). */
export const STUDY_PARTS = ['chef', 'finances', 'competences', 'innovation', 'critique'] as const;
export type StudyPart = (typeof STUDY_PARTS)[number];
/** The role that writes each part, in the Direction tab. */
export const STUDY_ROLES: Record<StudyPart, string> = {
  chef: 'chef-etudes',
  finances: 'directeur-financier',
  competences: 'responsable-competences',
  innovation: 'innovateur-idees',
  critique: 'critique-idees',
};

/** The study of an idea: the parts asked, and those written. */
export interface IdeaStudy {
  askedAt: number;
  parts: StudyPart[];
  /** The teams the study advises, chosen from at the launch (ADR-0079). */
  teams?: string[];
  written: Partial<Record<StudyPart, { text: string; by: string; at: number }>>;
}

/** An idea: post-its gathered, then studied and decided on (ADR-0059). */
export interface WhiteboardIdea {
  id: string;
  title: string;
  /**
   * `etude`: its study is being written; `etudiee`: every part asked is written; then the
   * person's decision (ADR-0059, part 3).
   */
  status: 'brouillon' | 'etude' | 'etudiee' | 'plus-tard' | 'refusee' | 'poc' | 'lancee';
  at: number;
  study?: IdeaStudy;
  /** Choices of the project to come, found again when it is launched (ADR-0077). */
  plan?: IdeaPlan;
  /** The person's decision, and the project it opened for a POC or a launch. */
  decision?: { at: number; project?: { id: string; name: string; path: string } };
  /**
   * Among the old ideas (ADR-0064): put away when the person starts from a new board, or when
   * it is launched or refused. Kept with its study, brought back when she wants.
   */
  archivedAt?: number;
}

/** What the person decides about an idea (ADR-0059, part 3). */
export interface IdeaDecisionRequest {
  choix: 'plus-tard' | 'refuser' | 'poc' | 'lancer';
  /** Name of the folder of the new project, for a POC or a launch. */
  nom?: string;
  /** Where to create it; Polyagent's projects folder by default. */
  dossier?: string;
  /** `vide` (a README) or `web` (a React + Vite app to start from). */
  modele?: 'vide' | 'web';
}

export interface IdeaBoard {
  notes: IdeaNote[];
  ideas: WhiteboardIdea[];
}
