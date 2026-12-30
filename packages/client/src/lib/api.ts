import {
  type AccueilResponse,
  type ReprendreRequest,
  type AcceptDefaultsRequest,
  type AcceptDefaultsResponse,
  type PendingQuestion,
  type TimeReport,
  type CiSettings,
  type GuideResponse,
  type Verification,
  type VerificationsResponse,
  API_PREFIX,
  PROJECT_COOKIE,
  inProject,
  type BoardCard,
  type JiraLinkState,
  type MetierState,
  type JiraTestResponse,
  type BoardColumn,
  type BoardState,
  type DraftCommitRequest,
  type DraftCommitResponse,
  type IdeaBoard,
  type IdeaDecisionRequest,
  type IdeaNote,
  type IdeaPlan,
  type NoteColor,
  type WhiteboardIdea,
  type Sprint,
  PROJECT_HEADER,
  LANGUAGE_HEADER,
  type AgentInfo,
  type CloneProjectRequest,
  type CompetencesResponse,
  type CostsResponse,
  type DevicesResponse,
  type PairingResponse,
  type ModelChange,
  type ModelsRequest,
  type CreateAgentRequest,
  type CreateTerminalRequest,
  type DiffResponse,
  type ExplorerFile,
  type ExplorerSearch,
  type ExplorerTree,
  type FileResponse,
  type FoldersResponse,
  type GitHubRepo,
  type GraphResponse,
  type HistoryResponse,
  type MergeResponse,
  type NewProjectRequest,
  type GuidedProjectRequest,
  type InstallationRequest,
  type RolesResponse,
  type PendingJiraWrite,
  type ModelPermission,
  type DifficultyModels,
  type DifficultyGridOrigin,
  type AiRestriction,
  type AiRestrictionResponse,
  type ProjectScore,
  type ProjectSetup,
  type ProjectSetupRequest,
  type ProjectState,
  type ProjectSummary,
  type EngineId,
  type EngineRequest,
  type EngineSettings,
  type ModelCatalogResponse,
  type MyAiRequest,
  type MyAisResponse,
  type ProviderRequest,
  type SettingsResponse,
  type SheetResponse,
  type SheetVersion,
  type ShellsResponse,
  type TerminalInfo,
  type ToolsResponse,
  type VoiceRequest,
  type VoiceResponse,
  type VoiceSettingsRequest,
  type ListenEngineId,
} from '@multi-ide/shared';
import { language, t } from './i18n';
import { incoming, serverText } from './serverText';

/** The preparation scripts of the project (ADR-0049). */
export interface PreparationResponse {
  setup?: string;
  cleanup?: string;
  /** A setup proposed from what the project holds (`.env` files git ignores, `pom.xml`). */
  proposal: string;
}

/** Fired on the page when the access to Jira is saved or removed: what shows Jira reads again. */
export const JIRA_ACCESS_EVENT = 'polyagent:jira-access';

/** Tells the page that the access to Jira changed. */
export function jiraAccessChanged(): void {
  window.dispatchEvent(new Event(JIRA_ACCESS_EVENT));
}

/** The project of the tab shown: every request names it, so none acts on another project. */
let shownProject: string | undefined;

/**
 * Chooses the project the requests are for. The cookie does the same for the previews, whose
 * pages cannot add a header.
 */
export function showProject(id: string | undefined): void {
  if (id === shownProject) return;
  shownProject = id;
  document.cookie = id
    ? `${PROJECT_COOKIE}=${encodeURIComponent(id)}; path=/; SameSite=Lax`
    : `${PROJECT_COOKIE}=; path=/; max-age=0`;
}

/** The start of an address of the shown project's built versions (preview, replay). */
export const shownProjectAddress = (prefix: string): string => inProject(prefix, shownProject);

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_PREFIX}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(shownProject ? { [PROJECT_HEADER]: shownProject } : {}),
      [LANGUAGE_HEADER]: language,
      ...init?.headers,
    },
  });
  const body = await res.json().catch(() => ({}));
  incoming(body);
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
  return body as T;
}

const post = (body?: unknown): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(body ?? {}),
});

/** What the person asks of the directeur when it creates its own cards (ADR-0089). */
export interface AutonomyTarget {
  but: string;
  criteres: string[];
}

/** Where the person wants the autonomy to stop (ADR-0097). */
export interface AutonomyLimitRequest {
  unite: 'jetons' | 'heures';
  valeur: number;
}

export const api = {
  shells: () => request<ShellsResponse>('/shells'),
  listTerminals: () => request<TerminalInfo[]>('/terminals'),
  createTerminal: (body: CreateTerminalRequest = {}) =>
    request<TerminalInfo>('/terminals', post(body)),
  deleteTerminal: (id: string) => request<{ ok: true }>(`/terminals/${id}`, { method: 'DELETE' }),

  createAgent: (body: CreateAgentRequest) => request<AgentInfo>('/agents', post(body)),
  deleteAgent: (id: string) => request<{ ok: true }>(`/agents/${id}`, { method: 'DELETE' }),
  diff: (id: string) => request<DiffResponse>(`/agents/${id}/diff`),
  /** The open projects and their agents, whatever the tab shown (the music, ADR-0083). */
  openProjects: () => request<ProjectSummary[]>('/projects'),
  agentsOf: (project: string) =>
    request<AgentInfo[]>('/agents', { headers: { [PROJECT_HEADER]: project } }),
  diffOf: (project: string, id: string) =>
    request<DiffResponse>(`/agents/${id}/diff`, { headers: { [PROJECT_HEADER]: project } }),
  /** The steps of the whole project, to play its music again (ADR-0088). */
  projectScore: () => request<ProjectScore>('/project/partition'),
  graph: (id: string) => request<GraphResponse>(`/agents/${id}/graph`),
  projectGraph: () => request<GraphResponse>('/project/graph'),
  /** The scripts that prepare and tidy an agent's worktree, and the proposed setup (ADR-0049). */
  preparation: () => request<PreparationResponse>('/project/preparation'),
  setPreparation: (body: { setup: string; cleanup: string }) =>
    request<{ setup?: string; cleanup?: string }>('/project/preparation', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  /** The checks the project declares, and the proposed ones (ADR-0042). */
  verifications: () => request<VerificationsResponse>('/project/verifications'),
  setVerifications: (list: Verification[]) =>
    request<Verification[]>('/project/verifications', {
      method: 'PUT',
      body: JSON.stringify(list),
    }),
  /** The business decisions of the project (ADR-0052). */
  metier: () => request<MetierState>('/metier'),
  /** The agile board (ADR-0050). */
  board: () => request<BoardState>('/tableau'),
  createCard: (body: { title: string; criteria?: string[]; column?: BoardColumn }) =>
    request<BoardCard>('/tableau/cartes', post(body)),
  updateCard: (id: string, body: Record<string, unknown>) =>
    request<BoardCard>(`/tableau/cartes/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  moveCard: (id: string, colonne: BoardColumn, rang?: number) =>
    request<BoardCard>(`/tableau/cartes/${id}/deplacer`, post({ colonne, rang })),
  checkCriterion: (id: string, criterion: string, coche: boolean) =>
    request<BoardCard>(`/tableau/cartes/${id}/criteres/${criterion}`, post({ coche })),
  /** Gives a card to the chef de projet, who makes its plan (ADR-0050). */
  startCard: (id: string) => request<{ held?: string }>(`/tableau/cartes/${id}/demarrer`, post()),
  abandonCard: (id: string) => request<BoardCard>(`/tableau/cartes/${id}/abandonner`, post()),
  createSprint: (objectif: string, fin?: string) =>
    request<Sprint>('/tableau/sprints', post({ objectif, fin })),
  closeSprint: (id: string) => request<Sprint>(`/tableau/sprints/${id}/clore`, post()),
  /** The cutting of the ADRs proposed as a draft (ADR-0057): kept, or dropped. */
  commitDraft: (body: DraftCommitRequest) =>
    request<DraftCommitResponse>('/tableau/decoupage/creer', post(body)),
  dropDraft: () => request<BoardState>('/tableau/decoupage', { method: 'DELETE' }),
  /** The whiteboard of ideas, before any project (ADR-0059). */
  ideas: () => request<IdeaBoard>('/idees'),
  addIdeaNote: (body: { text: string; x?: number; y?: number; idea?: string }) =>
    request<IdeaNote>('/idees/notes', post(body)),
  updateIdeaNote: (
    id: string,
    body: { text?: string; x?: number; y?: number; color?: NoteColor; idea?: string | null },
  ) =>
    request<IdeaNote>(`/idees/notes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  removeIdeaNote: (id: string) =>
    request<IdeaBoard>(`/idees/notes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  addIdea: (title: string) => request<WhiteboardIdea>('/idees/idees', post({ title })),
  updateIdea: (id: string, title: string) =>
    request<WhiteboardIdea>(`/idees/idees/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    }),
  decideIdea: (id: string, body: IdeaDecisionRequest) =>
    request<WhiteboardIdea>(`/idees/idees/${encodeURIComponent(id)}/decision`, post(body)),
  askStudy: (id: string, innovation: boolean, choix?: IdeaPlan) =>
    request<WhiteboardIdea>(
      `/idees/idees/${encodeURIComponent(id)}/etude`,
      post({ innovation, choix }),
    ),
  archiveIdeas: () => request<IdeaBoard>('/idees/ranger', post({})),
  restoreIdea: (id: string) =>
    request<WhiteboardIdea>(`/idees/idees/${encodeURIComponent(id)}/ressortir`, post({})),
  removeIdea: (id: string) =>
    request<IdeaBoard>(`/idees/idees/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  retryPreparation: (id: string) => request<AgentInfo>(`/agents/${id}/preparation`, post()),
  launchAnyway: (id: string) => request<AgentInfo>(`/agents/${id}/lancer`, post()),
  clearPlan: () => request<{ ok: true }>('/plan', { method: 'DELETE' }),
  /** The file explorer (ADR-0047): the base branch without `agent`, else the agent's worktree. */
  explorerTree: (dir: string, agent?: string) =>
    request<ExplorerTree>(`/fichiers/arbre?${explorerQuery({ chemin: dir, agent })}`),
  explorerFile: (file: string, agent?: string) =>
    request<ExplorerFile>(`/fichiers/contenu?${explorerQuery({ chemin: file, agent })}`),
  explorerSearch: (q: string, inContent: boolean, agent?: string) =>
    request<ExplorerSearch>(
      `/fichiers/recherche?${explorerQuery({ q, agent, dans: inContent ? 'contenu' : 'nom' })}`,
    ),
  explorerSave: (agent: string, file: string, content: string) =>
    request<ExplorerFile>('/fichiers/contenu', {
      method: 'PUT',
      body: JSON.stringify({ agent, chemin: file, content }),
    }),
  file: (id: string, path: string) =>
    request<FileResponse>(`/agents/${id}/file?path=${encodeURIComponent(path)}`),
  commit: (id: string, message?: string) =>
    request<AgentInfo>(`/agents/${id}/commit`, post({ message })),
  discard: (id: string) => request<AgentInfo>(`/agents/${id}/discard`, post()),
  rebuild: (id: string) => request<AgentInfo>(`/agents/${id}/build`, post()),
  history: (id: string) => request<HistoryResponse>(`/agents/${id}/history`),
  historyGraph: (id: string, step: number) =>
    request<GraphResponse>(`/agents/${id}/history/${step}/graph`),
  saveFile: (id: string, path: string, content: string) =>
    request<FileResponse>(`/agents/${id}/file`, {
      method: 'PUT',
      body: JSON.stringify({ path, content }),
    }),
  historyFile: (id: string, step: number, path: string) =>
    request<FileResponse>(`/agents/${id}/history/${step}/file?path=${encodeURIComponent(path)}`),
  merge: (id: string) => request<MergeResponse>(`/agents/${id}/merge`, post()),
  setFeedback: (id: string, enabled: boolean) =>
    request<AgentInfo>(`/agents/${id}/feedback`, post({ enabled })),
  wake: (id: string) => request<AgentInfo>(`/agents/${id}/reveil`, post()),
  message: (id: string, text: string) =>
    request<AgentInfo>(`/agents/${id}/message`, post({ text })),
  /** A message to an agent of another project than the one shown (a spoken answer). */
  messageIn: (project: string, id: string, text: string) =>
    request<AgentInfo>(`/agents/${id}/message`, {
      ...post({ text }),
      headers: { [PROJECT_HEADER]: project },
    }),
  roles: () => request<RolesResponse>('/roles'),
  tools: () => request<ToolsResponse>('/tools'),
  setTeams: (selected: string[]) =>
    request<RolesResponse>('/teams', { method: 'PUT', body: JSON.stringify({ selected }) }),

  setRemote: (url: string) => request<ProjectState>('/project/remote', post({ url })),
  push: () => request<ProjectState>('/project/push', post()),
  setAuto: (enabled: boolean) => request<ProjectState>('/project/auto', post({ enabled })),
  /** The directeur runs the cards in place alone (ADR-0085), or its own for a goal (ADR-0089). */
  setAutonomy: (
    enabled: boolean,
    { objectif, limite }: { objectif?: AutonomyTarget; limite?: AutonomyLimitRequest } = {},
    project = shownProject,
  ) =>
    request<ProjectState>('/project/autonomie', {
      ...post({ enabled, objectif, limite }),
      headers: project ? { [PROJECT_HEADER]: project } : {},
    }),
  projectState: (project: string) =>
    request<ProjectState>('/project', { headers: { [PROJECT_HEADER]: project } }),
  /** Continuous integration of the agents' branches (ADR-0044). */
  ciSettings: () => request<CiSettings>('/project/ci'),
  setCi: (enabled: boolean) => request<ProjectState>('/project/ci', post({ enabled })),
  setPaused: (paused: boolean) => request<ProjectState>('/project/pause', post({ paused })),
  /** The preparation of a new project with the directeur (ADR-0057). */
  setup: () => request<ProjectSetup>('/project/preparer'),
  prepare: (body: ProjectSetupRequest) =>
    request<ProjectSetup>('/project/preparer', { method: 'PUT', body: JSON.stringify(body) }),
  askSetup: () => request<{ done: boolean }>('/project/preparer/directeur', post()),
  /** What the directeur asks to write to Jira, waiting for the person (ADR-0057). */
  jiraWrites: () => request<PendingJiraWrite[]>('/jira/ecritures'),
  answerJiraWrite: (id: string, yes: boolean) =>
    request<{ done: string; pending: PendingJiraWrite[] }>(
      `/jira/ecritures/${encodeURIComponent(id)}/${yes ? 'ecrire' : 'refuser'}`,
      post(),
    ),
  /** The costly models waiting for the person's « oui » (ADR-0069). */
  pendingModels: () => request<ModelPermission[]>('/modeles/a-valider'),
  answerModel: (id: string, yes: boolean) =>
    request<{ done: string; pending: ModelPermission[] }>(
      `/modeles/a-valider/${encodeURIComponent(id)}/${yes ? 'oui' : 'non'}`,
      post(),
    ),
  /** Whether the stack has its own voice (Piper); else the browser's voice reads aloud. */
  voiceStatus: () => request<{ speech: boolean; listen?: ListenEngineId }>('/voice/status'),
  /** The words of a recording, by the Whisper chosen in the settings (ADR-0070). */
  transcribe: (audio: Blob) =>
    request<{ text: string }>('/voice/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': audio.type || 'audio/webm' },
      body: audio,
    }).then((r) => r.text ?? ''),
  /** A sentence as a WAV sound, made by the voice of the stack. */
  speakAudio: async (text: string): Promise<Blob> => {
    const res = await fetch(`${API_PREFIX}/voice/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(
        (body.error && serverText(body.error)) ?? t('voix : {status}', { status: res.status }),
      );
    }
    return res.blob();
  },
  voice: (body: VoiceRequest) => request<VoiceResponse>('/voice', post(body)),

  settings: () => request<SettingsResponse>('/settings'),
  finishInstallation: (body: InstallationRequest) =>
    request<SettingsResponse>('/settings/installation', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  guidedProject: (body: GuidedProjectRequest) =>
    request<{ id: string; warning?: string }>('/project/guide', post(body)),
  setGitHubToken: (token: string) =>
    request<SettingsResponse>('/settings/github', {
      method: 'PUT',
      body: JSON.stringify({ token }),
    }),
  setQuotaPause: (percent: number) =>
    request<SettingsResponse>('/settings/quota', {
      method: 'PUT',
      body: JSON.stringify({ percent }),
    }),
  setMaxTerminals: (max: number) =>
    request<SettingsResponse>('/settings/terminaux', {
      method: 'PUT',
      body: JSON.stringify({ max }),
    }),
  setVoice: (body: VoiceSettingsRequest) =>
    request<SettingsResponse>('/settings/voix', { method: 'PUT', body: JSON.stringify(body) }),
  /** The access to Jira (ADR-0051); an empty token removes it. */
  setJira: (body: { site?: string; user?: string; token?: string }) =>
    request<SettingsResponse>('/settings/jira', { method: 'PUT', body: JSON.stringify(body) }),
  testJira: (connect?: { site: string; user: string; token?: string }) =>
    request<JiraTestResponse>('/jira/tester', post({ connect })),
  /** The Jira project the board follows (ADR-0051). */
  jiraLink: () => request<JiraLinkState>('/jira/projet'),
  setJiraLink: (body: {
    project?: string;
    columns?: Partial<JiraLinkState['columns']>;
    criteriaField?: string;
    autoWrite?: boolean;
  }) => request<JiraLinkState>('/jira/projet', { method: 'PUT', body: JSON.stringify(body) }),
  syncJira: () => request<JiraLinkState>('/jira/synchroniser', post()),
  /** What a card waits to write to Jira: sent, or dropped (ADR-0051). */
  sendToJira: (id: string) => request<BoardCard>(`/tableau/cartes/${id}/jira/envoyer`, post()),
  ignoreForJira: (id: string) => request<BoardCard>(`/tableau/cartes/${id}/jira/ignorer`, post()),
  setOpenLegiToken: (token: string) =>
    request<SettingsResponse>('/settings/openlegi', {
      method: 'PUT',
      body: JSON.stringify({ token }),
    }),
  /** The AIs this project, or a role in it, may use (ADR-0069, step 3). */
  aiRestriction: () => request<AiRestrictionResponse>('/ia-permises'),
  setAiRestriction: (restriction: AiRestriction) =>
    request<AiRestrictionResponse>('/ia-permises', {
      method: 'PUT',
      body: JSON.stringify(restriction),
    }),
  /** The grid of models by difficulty (ADR-0069), under « Avancé ». */
  difficultyModels: () => request<DifficultyModels>('/settings/difficulte'),
  difficultyOrigin: () => request<DifficultyGridOrigin>('/settings/difficulte/origine'),
  setDifficultyModels: (grid: Partial<DifficultyModels>) =>
    request<DifficultyModels>('/settings/difficulte', {
      method: 'PUT',
      body: JSON.stringify(grid),
    }),
  myAis: () => request<MyAisResponse>('/ia'),
  addAi: (body: MyAiRequest) => request<MyAisResponse>('/ia', post(body)),
  updateAi: (id: string, body: MyAiRequest) =>
    request<MyAisResponse>(`/ia/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  removeAi: (id: string) =>
    request<MyAisResponse>(`/ia/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  orderAis: (ids: string[]) =>
    request<MyAisResponse>('/ia/ordre', { method: 'PUT', body: JSON.stringify({ ids }) }),
  models: () => request<ModelCatalogResponse>('/modeles'),
  refreshModels: () => request<ModelCatalogResponse>('/modeles', post()),
  engines: () => request<EngineSettings>('/settings/moteurs'),
  setEngines: (body: EngineRequest) =>
    request<EngineSettings>('/settings/moteurs', { method: 'PUT', body: JSON.stringify(body) }),
  setProvider: (id: string, body: ProviderRequest) =>
    request<SettingsResponse>(`/settings/fournisseurs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  githubRepos: () => request<GitHubRepo[]>('/github/repos'),
  folders: (path?: string) =>
    request<FoldersResponse>(`/folders${path ? `?path=${encodeURIComponent(path)}` : ''}`),
  /** Opens a project in place of the shown one, or in a new tab with `keep`. */
  openProject: (path?: string, keep?: boolean) =>
    request<SettingsResponse>('/project/open', post({ path, keep })),
  cloneProject: (body: CloneProjectRequest) =>
    request<SettingsResponse>('/project/clone', post(body)),
  newProject: (body: NewProjectRequest) => request<SettingsResponse>('/project/new', post(body)),
  /** The welcome screen, with no project open (ADR-0060). */
  accueil: () => request<AccueilResponse>('/accueil'),
  reprendre: (body: ReprendreRequest) =>
    request<SettingsResponse>('/accueil/reprendre', post(body)),
  activateProject: (id: string) =>
    request<ProjectSummary[]>(`/projects/${encodeURIComponent(id)}/activate`, post()),
  /** Opens the Direction tab (its directeur follows every project); the open projects. */
  openDirection: () => request<ProjectSummary[]>('/direction', post()),
  startGuidedTeam: (id: string) =>
    request<{ id: string; warning?: string }>('/project/guide/lancer', post({ id })),
  guide: () => request<GuideResponse>('/guide', post({})),
  closeProject: (id: string) =>
    request<ProjectSummary[]>(`/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  devices: () => request<DevicesResponse>('/appareils'),
  startPairing: () => request<PairingResponse>('/appareils/appairage', post()),
  /** Publishes Polyagent in the person's Tailscale network (ADR-0053). */
  /** Push notifications of this device (ADR-0053). */
  notifications: () => request<{ publicKey: string; subscribed: boolean }>('/notifications'),
  subscribeNotifications: (subscription: PushSubscriptionJSON) =>
    request<{ ok: true }>('/notifications/abonnement', post({ subscription })),
  unsubscribeNotifications: (endpoint: string) =>
    request<{ ok: true }>('/notifications/abonnement', {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
    }),
  publishTailscale: () => request<{ ok: true; url: string }>('/appareils/tailscale', post()),
  removeDevice: (id: string) =>
    request<{ ok: true }>(`/appareils/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  costs: () => request<CostsResponse>('/couts'),
  /** The questions waiting for the person in every project, and their proposals (ADR-0046). */
  pendingQuestions: () => request<PendingQuestion[]>('/a-valider'),
  acceptDefaults: (body: AcceptDefaultsRequest) =>
    request<AcceptDefaultsResponse>('/a-valider/accepter', post(body)),
  /** Where the time goes (ADR-0045). */
  time: () => request<TimeReport>('/temps'),
  setBudget: (perDay: number) =>
    request<CostsResponse>('/couts/budget', {
      method: 'PUT',
      body: JSON.stringify({ parJour: perDay }),
    }),
  /** Prices in dollars per million input tokens; `null` goes back to the default or removes. */
  setPrices: (prices: Record<string, number | null>) =>
    request<Record<string, number>>('/settings/tarifs', {
      method: 'PUT',
      body: JSON.stringify(prices),
    }),
  setModels: (body: ModelsRequest) => request<ModelChange[]>('/couts/modeles', post(body)),
  /** Replaces the AI of an agent by another one, same task and branch (ADR-0068). */
  switchEngine: (id: string, ia: EngineId) =>
    request<AgentInfo>(`/agents/${encodeURIComponent(id)}/ia`, post({ ia })),
  /** Empties the context of an agent of any open project (the Coûts page lists them all). */
  resetAgent: (project: string, id: string) =>
    request<AgentInfo>(`/agents/${encodeURIComponent(id)}/reset`, {
      ...post(),
      headers: { [PROJECT_HEADER]: project },
    }),

  competences: () => request<CompetencesResponse>('/competences'),
  sheet: (role: string, version: number) =>
    request<SheetResponse>(`/competences/${encodeURIComponent(role)}/${version}`),
  applySheet: (role: string, version: number, withoutBench = false) =>
    request<SheetVersion>(
      `/competences/${encodeURIComponent(role)}/${version}/appliquer`,
      post({ sansEssai: withoutBench }),
    ),
  refuseSheet: (role: string, version: number) =>
    request<SheetVersion>(`/competences/${encodeURIComponent(role)}/${version}/refuser`, post()),
  revertSheet: (role: string, version?: number) =>
    request<SheetVersion>(
      `/competences/${encodeURIComponent(role)}${version === undefined ? '' : `/${version}`}/revenir`,
      post(),
    ),
};

function explorerQuery(params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  return query.toString();
}
