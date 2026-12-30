import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  Difficulty,
  DifficultyModels,
  EngineId,
  EngineRequest,
  GitHubRepo,
  ModelPrices,
  GitHubSettings,
  JiraSettings,
  JiraSettingsRequest,
  MyAiRequest,
  OpenLegiSettings,
  ProviderRequest,
  ProviderSettings,
} from '@multi-ide/shared';
import {
  OPENAI_VOICES,
  TRACKING,
  type InstallationRequest,
  type Tracking,
  type ListenEngineId,
  type VoiceEngineId,
  type VoiceSettingsRequest,
} from '@multi-ide/shared';
import { HttpError } from './agents.js';
import { DEFAULT_MODEL_PRICES } from './couts.js';
import { normalizeSite, type JiraAccess } from './jira.js';
import {
  PROVIDERS,
  findProvider,
  providerEnv,
  providerReady,
  providerSettings,
  type ProviderEntry,
  type StoredProvider,
} from './providers.js';
import type { SecretStore } from './secrets.js';
import { kindInfo, newAiId, type StoredAi } from './mes-ia.js';
import { isEngineId, QUOTA_PAUSE } from './moteurs.js';

interface StoredSettings {
  firstRun?: boolean;
  folder?: string;
  tracking?: Tracking;
  githubToken?: string;
  githubLogin?: string;
  /** Who reads aloud (ADR 0039); none: the voice of the stack when there is one. */
  voiceEngine?: 'navigateur' | 'piper' | 'openai';
  /** Who listens (ADR-0070); none: the browser's recognition. */
  listenEngine?: ListenEngineId;
  /** `false`: the voice runs the fixed commands only, not the directeur (ADR-0071). */
  voiceDirector?: boolean;
  /** API key of the person's OpenAI account, for its speech voices. */
  openaiKey?: string;
  openaiVoice?: string;
  /** Token of OpenLegi's MCP servers (Légifrance, EUR-Lex…), for the legal team. */
  openlegiToken?: string;
  /** The language the person reads (ADR-0086); French when absent. */
  language?: 'en';
  /** Access to Jira (ADR-0051): site, e-mail or user name, token. */
  jiraSite?: string;
  jiraUser?: string;
  jiraToken?: string;
  /** Project opened at start; none for the demo project. */
  project?: string;
  recent?: string[];
  /** Projects open in tabs when Polyagent stopped, the Direction tab included: reopened at start. */
  open?: string[];
  /** Terminals active at once, agents included, all tabs together. */
  maxTerminals?: number;
  quotaPause?: number;
  /** Providers serving Claude Code in place of Anthropic (ADR-0036): key, model, roles. */
  providers?: Record<string, StoredProvider>;
  /** « Mes IA » in the order of backup (ADR-0069); absent: never set, filled from what exists. */
  ais?: StoredAi[];
  /** Engines of each role, preferred first (ADR-0068): Claude Code, Codex. */
  engines?: Record<string, EngineId[]>;
  /** Model of each task difficulty, over `DEFAULT_DIFFICULTY_MODELS`. */
  difficultyModels?: Partial<Record<string, string>>;
  /** Price per million input tokens of each model, over `DEFAULT_MODEL_PRICES`. */
  modelPrices?: ModelPrices;
}

/** Models per difficulty until the settings say otherwise (names change: always editable). */
export const DEFAULT_DIFFICULTY_MODELS: DifficultyModels = {
  1: 'haiku',
  2: 'sonnet',
  3: 'sonnet',
  4: 'opus',
};

/** Bounds of the terminal limit: each agent also runs its AI, which takes memory. */
export const TERMINAL_LIMIT = { min: 1, max: 64 };

const RECENT_LIMIT = 8;
/** OpenLegi's MCP servers, one per source: `<base>/legifrance/mcp`… */
export const OPENLEGI_URL = 'https://mcp.openlegi.fr';
/** GitHub tokens (ghp_…, github_pat_…) and the like: printable, no spaces. */
const TOKEN = /^[\x21-\x7e]{8,255}$/;
/** Model names of a provider (`kimi-k3[1m]`, `qwen3-coder:30b`): no spaces, no quotes. */
const PROVIDER_MODEL = /^[A-Za-z0-9][\w.:/@[\]-]{0,99}$/;
/** Role ids, as in the roles' file names. */
const ROLE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * Settings of this Polyagent install, in one JSON file next to the workspaces (never in a
 * repository): the GitHub token, the project to open at start and the recent projects. The
 * file is only readable by its owner; the token never leaves it except as an HTTP header for
 * git and the GitHub API.
 */
export class Settings {
  private data: StoredSettings = {};
  private writing: Promise<void> = Promise.resolve();
  /** Names of the secrets put in the keychain, to remove the ones that are gone. */
  private kept = new Set<string>();

  constructor(
    readonly file: string,
    private readonly options: {
      githubApi?: string;
      openlegiUrl?: string;
      /** The system's keychain (ADR-0055); without it, the secrets stay in the file. */
      secrets?: SecretStore;
    } = {},
  ) {}

  async load(): Promise<void> {
    try {
      this.data = JSON.parse(await fs.readFile(this.file, 'utf8')) as StoredSettings;
    } catch (err) {
      this.data = (err as NodeJS.ErrnoException).code === 'ENOENT' ? { firstRun: true } : {};
    }
    const store = this.keychain();
    if (!store) return;
    // Secrets still in the file (saved before ADR-0055) move to the keychain on the next save.
    const inFile = Object.values(secretsOf(this.data)).some((v) => v !== undefined);
    for (const name of [...BASE_SECRETS, ...providerSecretNames(this.data)]) {
      if (secretsOf(this.data)[name] !== undefined) continue;
      const saved = store.get(name);
      if (saved) setSecret(this.data, name, saved);
    }
    if (inFile) await this.save();
    else this.kept = new Set(Object.keys(secretsOf(this.data)));
  }

  /** The keychain when it answers here. */
  private keychain(): SecretStore | undefined {
    const store = this.options.secrets;
    return store?.available() ? store : undefined;
  }

  get project(): string | undefined {
    return this.data.project || undefined;
  }

  get firstRun(): boolean {
    return this.data.firstRun === true;
  }

  get folder(): string | undefined {
    return this.data.folder;
  }

  get tracking(): Tracking {
    return this.data.tracking ?? 'kanban';
  }

  async finishInstallation(input: InstallationRequest): Promise<void> {
    const folder = String(input.folder ?? '').trim();
    if (folder && (!path.isAbsolute(folder) || folder.includes('\0'))) {
      throw new HttpError(400, 'Indiquez le chemin complet du dossier des projets.');
    }
    if (input.tracking !== undefined && !TRACKING.includes(input.tracking)) {
      throw new HttpError(400, 'Mode de suivi inconnu.');
    }
    if (input.tracking === 'jira' && !this.jiraAccess) {
      throw new HttpError(400, 'Connectez Jira ou choisissez un autre mode de suivi.');
    }
    if (input.folder !== undefined) this.data.folder = folder || undefined;
    if (input.tracking) this.data.tracking = input.tracking;
    if (typeof input.voiceDirector === 'boolean') this.data.voiceDirector = input.voiceDirector;
    this.data.firstRun = false;
    await this.save();
  }

  get recent(): string[] {
    return this.data.recent ?? [];
  }

  get open(): string[] {
    return this.data.open ?? [];
  }

  get maxTerminals(): number | undefined {
    return this.data.maxTerminals;
  }

  async setMaxTerminals(raw: unknown): Promise<number> {
    const max = Number(raw);
    if (!Number.isInteger(max) || max < TERMINAL_LIMIT.min || max > TERMINAL_LIMIT.max) {
      throw new HttpError(
        400,
        `Nombre de terminaux entre ${TERMINAL_LIMIT.min} et ${TERMINAL_LIMIT.max}`,
      );
    }
    this.data.maxTerminals = max;
    await this.save();
    return max;
  }

  get quotaPause(): number {
    return this.data.quotaPause ?? QUOTA_PAUSE.default;
  }

  async setQuotaPause(raw: unknown): Promise<number> {
    const percent = Number(raw);
    if (!Number.isInteger(percent) || percent < QUOTA_PAUSE.min || percent > QUOTA_PAUSE.max) {
      throw new HttpError(400, `Seuil entre ${QUOTA_PAUSE.min} et ${QUOTA_PAUSE.max} %`);
    }
    this.data.quotaPause = percent;
    await this.save();
    return percent;
  }

  /** Model of each difficulty level: the saved ones over the defaults. */
  get difficultyModels(): DifficultyModels {
    return this.difficultyModelsOver(DEFAULT_DIFFICULTY_MODELS);
  }

  /** The levels the person chose herself, 1 to 4. */
  get savedDifficultyLevels(): Difficulty[] {
    return Object.keys(this.data.difficultyModels ?? {})
      .map(Number)
      .filter((l): l is Difficulty => l >= 1 && l <= 4);
  }

  /** The levels the person chose, over a default grid (the one drawn from « Mes IA »). */
  difficultyModelsOver(base: DifficultyModels): DifficultyModels {
    return { ...base, ...this.data.difficultyModels };
  }

  /** Changes the model of some levels (an empty name goes back to the default). */
  async setDifficultyModels(raw: unknown): Promise<DifficultyModels> {
    if (!raw || typeof raw !== 'object') throw new HttpError(400, 'Table de modèles invalide');
    const saved = { ...this.data.difficultyModels };
    for (const [level, value] of Object.entries(raw)) {
      if (!/^[1-4]$/.test(level))
        throw new HttpError(400, `Niveau de difficulté inconnu : ${level}`);
      const model = String(value ?? '').trim();
      if (model && !PROVIDER_MODEL.test(model)) {
        throw new HttpError(400, `Nom de modèle invalide : ${model}`);
      }
      if (model) saved[level] = model;
      else delete saved[level];
    }
    this.data.difficultyModels = saved;
    await this.save();
    return this.difficultyModels;
  }

  /** Dollars per million input tokens of each model: the saved ones over the defaults. */
  get modelPrices(): ModelPrices {
    return { ...DEFAULT_MODEL_PRICES, ...this.data.modelPrices };
  }

  /** Changes some prices (an empty price goes back to the default, or removes a new model). */
  async setModelPrices(raw: unknown): Promise<ModelPrices> {
    if (!raw || typeof raw !== 'object') throw new HttpError(400, 'Table de tarifs invalide');
    const saved = { ...this.data.modelPrices };
    for (const [name, value] of Object.entries(raw)) {
      if (!PROVIDER_MODEL.test(name)) throw new HttpError(400, `Nom de modèle invalide : ${name}`);
      if (value === null || value === '') {
        delete saved[name];
        continue;
      }
      const price = Number(value);
      if (!Number.isFinite(price) || price < 0 || price > 10_000) {
        throw new HttpError(400, `Tarif invalide pour ${name} : de 0 à 10 000 $ par million`);
      }
      saved[name] = price;
    }
    this.data.modelPrices = saved;
    await this.save();
    return this.modelPrices;
  }

  /** Remembers the projects open in tabs, to reopen them at the next start. */
  async setOpen(projects: string[]): Promise<void> {
    if (JSON.stringify(projects) === JSON.stringify(this.open)) return;
    this.data.open = projects;
    await this.save();
  }

  /** The saved GitHub token, for git and the GitHub API only. */
  get githubToken(): string | undefined {
    return this.data.githubToken || undefined;
  }

  github(): GitHubSettings {
    const token = this.githubToken;
    return {
      token: Boolean(token),
      hint: token ? `…${token.slice(-4)}` : undefined,
      login: token ? this.data.githubLogin : undefined,
      env: Boolean(process.env.MULTI_IDE_GIT_TOKEN),
    };
  }

  /**
   * Saves the GitHub token after GitHub accepted it (an empty token removes it). When GitHub
   * cannot be reached the token is kept anyway, without an account name.
   */
  async setGitHubToken(raw: string): Promise<GitHubSettings> {
    const token = String(raw ?? '').trim();
    if (!token) {
      delete this.data.githubToken;
      delete this.data.githubLogin;
      await this.save();
      return this.github();
    }
    if (!TOKEN.test(token)) {
      throw new HttpError(400, 'Jeton invalide : collez le jeton tel que GitHub l’a affiché');
    }
    const login = await this.githubUser(token);
    this.data.githubToken = token;
    this.data.githubLogin = login;
    await this.save();
    return this.github();
  }

  /** The OpenLegi token: the saved one, else OPENLEGI_TOKEN. */
  get openlegiToken(): string | undefined {
    return this.data.openlegiToken || process.env.OPENLEGI_TOKEN || undefined;
  }

  get openlegiUrl(): string {
    return this.options.openlegiUrl ?? OPENLEGI_URL;
  }

  /** The choice of voice, as saved. */
  get voiceChoice(): {
    engine?: VoiceEngineId;
    listen?: ListenEngineId;
    director: boolean;
    openaiKey?: string;
    openaiVoice?: string;
  } {
    return {
      engine: this.data.voiceEngine,
      listen: this.data.listenEngine,
      director: this.data.voiceDirector !== false,
      openaiKey: this.data.openaiKey || undefined,
      openaiVoice: this.data.openaiVoice,
    };
  }

  /**
   * Changes the voice: the engine, the OpenAI key (empty removes it) and its voice. Choosing
   * OpenAI needs a key; removing the key while it is chosen puts the browser's voice back.
   */
  /** The language the person reads, from the last page she used. */
  get english(): boolean {
    return this.data.language === 'en';
  }

  async setLanguage(language: unknown): Promise<void> {
    if ((language !== 'fr' && language !== 'en') || this.english === (language === 'en')) return;
    this.data = { ...this.data, language: language === 'en' ? 'en' : undefined };
    await this.save();
  }

  async setVoice(request: VoiceSettingsRequest): Promise<void> {
    const next = { ...this.data };
    if (request.openaiKey !== undefined) {
      const key = String(request.openaiKey).trim();
      if (key && !TOKEN.test(key)) {
        throw new HttpError(400, 'Clé invalide : collez la clé telle qu’OpenAI l’a affichée');
      }
      next.openaiKey = key || undefined;
      if (!key && next.voiceEngine === 'openai') next.voiceEngine = undefined;
      if (!key && next.listenEngine === 'openai') next.listenEngine = undefined;
    }
    if (request.openaiVoice !== undefined) {
      const voice = String(request.openaiVoice).trim();
      if (voice && !(OPENAI_VOICES as readonly string[]).includes(voice)) {
        throw new HttpError(400, `Voix OpenAI inconnue : ${voice}`);
      }
      next.openaiVoice = voice || undefined;
    }
    if (request.engine !== undefined) {
      if (!['navigateur', 'piper', 'openai'].includes(request.engine)) {
        throw new HttpError(400, `Moteur de voix inconnu : ${request.engine}`);
      }
      if (request.engine === 'openai' && !next.openaiKey) {
        throw new HttpError(400, 'Enregistre d’abord la clé de ton compte API OpenAI');
      }
      next.voiceEngine = request.engine;
    }
    if (request.listen !== undefined) {
      if (!['navigateur', 'local', 'openai'].includes(request.listen)) {
        throw new HttpError(400, `Écoute inconnue : ${request.listen}`);
      }
      if (request.listen === 'openai' && !next.openaiKey) {
        throw new HttpError(400, 'Enregistre d’abord la clé de ton compte API OpenAI');
      }
      next.listenEngine = request.listen;
    }
    if (request.director !== undefined) {
      // On by default: only « off » is saved.
      next.voiceDirector = request.director === false ? false : undefined;
    }
    this.data = next;
    await this.save();
  }

  jira(): JiraSettings {
    const token = this.data.jiraToken;
    return {
      site: this.data.jiraSite,
      user: this.data.jiraUser,
      token: Boolean(token),
      hint: token ? `…${token.slice(-4)}` : undefined,
    };
  }

  /** The access to Jira, token included, for the server's own requests only. */
  get jiraAccess(): JiraAccess | undefined {
    const { jiraSite: site, jiraUser: user, jiraToken: token } = this.data;
    return site && token ? { site, user, token } : undefined;
  }

  /**
   * Saves the access to Jira (ADR-0051). An empty token removes it all; an absent one keeps the
   * saved token (the page never has it).
   */
  async setJira(request: JiraSettingsRequest): Promise<JiraSettings> {
    if (request.token !== undefined && !String(request.token).trim()) {
      delete this.data.jiraSite;
      delete this.data.jiraUser;
      delete this.data.jiraToken;
      await this.save();
      return this.jira();
    }
    const { site, user, token } = this.jiraCandidate(request);
    this.data.jiraSite = site;
    this.data.jiraUser = user;
    this.data.jiraToken = token;
    await this.save();
    return this.jira();
  }

  /** Validate credentials without replacing a working connection during the guided test. */
  jiraCandidate(request: JiraSettingsRequest): JiraAccess {
    let site: string;
    try {
      site = normalizeSite(String(request.site ?? this.data.jiraSite ?? ''));
    } catch (err) {
      throw new HttpError(400, (err as Error).message);
    }
    const user = String(request.user ?? '').trim();
    if (user.length > 200 || /\s/.test(user)) throw new HttpError(400, 'Identifiant Jira invalide');
    const token = request.token === undefined ? this.data.jiraToken : String(request.token).trim();
    if (!token) throw new HttpError(400, 'Il faut le jeton Jira');
    // eslint-disable-next-line no-control-regex
    if (token.length > 500 || /[\x00-\x1f\x7f]/.test(token)) {
      throw new HttpError(400, 'Jeton invalide : collez-le tel que Jira l’a affiché');
    }
    return { site, user: user || undefined, token };
  }

  openlegi(): OpenLegiSettings {
    const token = this.data.openlegiToken;
    return {
      token: Boolean(token),
      hint: token ? `…${token.slice(-4)}` : undefined,
      env: Boolean(process.env.OPENLEGI_TOKEN),
    };
  }

  /**
   * Saves the OpenLegi token after OpenLegi accepted it (an empty token removes it). When
   * OpenLegi cannot be reached the token is kept anyway.
   */
  async setOpenLegiToken(raw: string): Promise<OpenLegiSettings> {
    const token = String(raw ?? '').trim();
    if (!token) {
      delete this.data.openlegiToken;
      await this.save();
      return this.openlegi();
    }
    if (!TOKEN.test(token)) {
      throw new HttpError(400, 'Jeton invalide : collez le jeton tel qu’OpenLegi l’a affiché');
    }
    await this.checkOpenLegi(token);
    this.data.openlegiToken = token;
    await this.save();
    return this.openlegi();
  }

  /** Asks the Légifrance server to start a MCP session: 401 or 403 means a wrong token. */
  private async checkOpenLegi(token: string): Promise<void> {
    let res: Response;
    try {
      res = await fetch(`${this.openlegiUrl}/legifrance/mcp`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-06-18',
            capabilities: {},
            clientInfo: { name: 'polyagent', version: '1' },
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      return;
    }
    await res.body?.cancel().catch(() => {});
    if (res.status === 401 || res.status === 403) {
      throw new HttpError(400, 'OpenLegi refuse ce jeton : il est faux, expiré ou révoqué');
    }
  }

  providers(): ProviderSettings[] {
    return PROVIDERS.map((p) => providerSettings(p, this.data.providers?.[p.id]));
  }

  /** The provider given the role (the first ready one), for its new agents. */
  providerForRole(role: string | undefined): ProviderEntry | undefined {
    if (!role) return undefined;
    return PROVIDERS.find((p) => {
      const stored = this.data.providers?.[p.id];
      return stored?.roles?.includes(role) && providerReady(p, stored);
    });
  }

  /** What is kept of a provider, key included: for « Mes IA » to take it over (ADR-0069). */
  providerStored(id: string): { key?: string; model?: string; url?: string } | undefined {
    const stored = this.data.providers?.[id];
    return stored && { key: stored.key, model: stored.model, url: stored.url };
  }

  /** Whether the provider can serve agents now. */
  providerReady(id: string): boolean {
    const entry = findProvider(id);
    return Boolean(entry && providerReady(entry, this.data.providers?.[id]));
  }

  /** Variables of the terminal of an agent served by the provider; none when it is not ready. */
  providerEnv(id: string): Record<string, string | null> | undefined {
    const entry = findProvider(id);
    const stored = this.data.providers?.[id];
    return entry && providerReady(entry, stored) ? providerEnv(entry, stored) : undefined;
  }

  /**
   * Changes one provider: its key (empty removes it), model, address (Ollama) and the roles it
   * serves. A role belongs to one provider at a time.
   */
  async setProvider(id: string, request: ProviderRequest): Promise<ProviderSettings[]> {
    const entry = findProvider(id);
    if (!entry) throw new HttpError(404, `Fournisseur inconnu : ${id}`);
    const stored: StoredProvider = { ...this.data.providers?.[id] };
    if (request.key !== undefined) {
      const key = String(request.key).trim();
      if (key && !TOKEN.test(key)) {
        throw new HttpError(
          400,
          'Clé invalide : collez la clé telle que le fournisseur l’a affichée',
        );
      }
      stored.key = key || undefined;
    }
    if (request.model !== undefined) {
      const model = String(request.model).trim();
      if (model && !PROVIDER_MODEL.test(model)) {
        throw new HttpError(400, `Nom de modèle invalide : ${model}`);
      }
      stored.model = model || undefined;
    }
    if (request.url !== undefined) {
      if (!entry.urlEditable) throw new HttpError(400, `L’adresse de ${entry.name} est fixe`);
      const url = String(request.url).trim();
      if (url && !isHttpUrl(url)) throw new HttpError(400, `Adresse invalide : ${url}`);
      stored.url = url && url !== entry.url ? url.replace(/\/+$/, '') : undefined;
    }
    const providers = { ...this.data.providers };
    if (request.roles !== undefined) {
      if (!Array.isArray(request.roles) || !request.roles.every((r) => ROLE_ID.test(String(r)))) {
        throw new HttpError(400, 'Rôles invalides');
      }
      const roles = [...new Set(request.roles.map(String))];
      for (const [other, value] of Object.entries(providers)) {
        if (other === id || !value.roles) continue;
        providers[other] = { ...value, roles: value.roles.filter((r) => !roles.includes(r)) };
      }
      stored.roles = roles;
    }
    providers[id] = stored;
    this.data.providers = providers;
    await this.save();
    return this.providers();
  }

  /** Engines of each role, preferred first (ADR-0068). */
  get engines(): Record<string, EngineId[]> {
    return { ...this.data.engines };
  }

  /** « Mes IA » in the order of backup (ADR-0069); keys included, for the server only. */
  get ais(): StoredAi[] {
    return (this.data.ais ?? []).map((ai) => ({ ...ai }));
  }

  /** Whether the list was ever set (or filled from what existed). */
  get aisSet(): boolean {
    return this.data.ais !== undefined;
  }

  /** The AI of the list, with its key. */
  ai(id: string | undefined): StoredAi | undefined {
    const found = this.data.ais?.find((a) => a.id === id);
    return found && { ...found };
  }

  /** Fills the list once from what existed before it (ADR-0069): nothing to type again. */
  async fillAis(ais: StoredAi[]): Promise<void> {
    if (this.data.ais !== undefined) return;
    this.data.ais = ais;
    await this.save();
  }

  /** Adds an AI at the end of the list. */
  async addAi(request: MyAiRequest): Promise<StoredAi> {
    const info = kindInfo(request.kind);
    if (!info) throw new HttpError(400, 'IA inconnue');
    const access = request.access ?? info.access[0];
    if (!info.access.includes(access)) {
      throw new HttpError(400, `${info.name} ne se branche pas par « ${access} »`);
    }
    const ais = this.data.ais ?? [];
    const ai: StoredAi = {
      id: newAiId(
        info.kind,
        ais.map((a) => a.id),
      ),
      kind: info.kind,
      name: info.name,
      access,
    };
    applyAi(ai, request);
    this.data.ais = [...ais, ai];
    await this.save();
    return { ...ai };
  }

  /** Changes an AI: its name, key, address, model, pause. */
  async updateAi(id: string, request: MyAiRequest): Promise<StoredAi> {
    const ai = this.data.ais?.find((a) => a.id === id);
    if (!ai) throw new HttpError(404, 'IA introuvable');
    if (request.access !== undefined) {
      if (!kindInfo(ai.kind)!.access.includes(request.access)) {
        throw new HttpError(400, `Accès impossible : ${request.access}`);
      }
      ai.access = request.access;
      if (ai.access !== 'cle') ai.key = undefined;
    }
    applyAi(ai, request);
    await this.save();
    return { ...ai };
  }

  async removeAi(id: string): Promise<void> {
    if (!this.data.ais?.some((a) => a.id === id)) throw new HttpError(404, 'IA introuvable');
    this.data.ais = this.data.ais.filter((a) => a.id !== id);
    await this.save();
  }

  /** Puts the list in a new order: the order of backup. */
  async orderAis(ids: unknown): Promise<void> {
    const ais = this.data.ais ?? [];
    if (!Array.isArray(ids) || ids.length !== ais.length || !ais.every((a) => ids.includes(a.id))) {
      throw new HttpError(400, 'Ordre invalide : il faut toutes les IA de la liste');
    }
    this.data.ais = ids.map((id) => ais.find((a) => a.id === id)!);
    await this.save();
  }

  /** The engines of a role in order; none: the AI of its sheet. */
  enginesForRole(role: string | undefined): EngineId[] {
    return (role && this.data.engines?.[role]) || [];
  }

  /** Sets the engines of one role, preferred first; an empty list gives back its sheet's AI. */
  async setEngines(request: EngineRequest): Promise<Record<string, EngineId[]>> {
    const role = String(request.role ?? '');
    if (!ROLE_ID.test(role)) throw new HttpError(400, 'Rôle invalide');
    if (!Array.isArray(request.engines) || !request.engines.every(isEngineId)) {
      throw new HttpError(
        400,
        'IA inconnue : Claude Code (claude), Codex (codex) ou OpenCode (opencode)',
      );
    }
    const engines = { ...this.data.engines };
    const list = [...new Set(request.engines)];
    if (list.length > 0) engines[role] = list;
    else delete engines[role];
    this.data.engines = engines;
    await this.save();
    return this.engines;
  }

  /** Repositories the saved token gives access to, most recently updated first. */
  async githubRepos(): Promise<GitHubRepo[]> {
    const token = this.githubToken;
    if (!token) throw new HttpError(409, 'Aucun jeton GitHub enregistré');
    const res = await this.githubFetch('/user/repos?per_page=100&sort=updated', token);
    if (!res.ok) throw new HttpError(502, `GitHub a répondu ${res.status} à la liste des dépôts`);
    const repos = (await res.json()) as {
      full_name: string;
      clone_url: string;
      private: boolean;
      description?: string | null;
      updated_at?: string;
    }[];
    return repos.map((r) => ({
      fullName: r.full_name,
      url: r.clone_url,
      private: r.private,
      description: r.description ?? undefined,
      updatedAt: r.updated_at,
    }));
  }

  /** Remembers the project opened (none for the demo) and puts it first in the recent ones. */
  async setProject(project: string | undefined): Promise<void> {
    this.data.project = project;
    if (project) {
      const others = this.recent.filter((p) => path.resolve(p) !== path.resolve(project));
      this.data.recent = [project, ...others].slice(0, RECENT_LIMIT);
    }
    await this.save();
  }

  private async githubUser(token: string): Promise<string | undefined> {
    let res: Response;
    try {
      res = await this.githubFetch('/user', token);
    } catch {
      return undefined;
    }
    if (res.status === 401) {
      throw new HttpError(400, 'GitHub refuse ce jeton : il est faux, expiré ou révoqué');
    }
    if (!res.ok) return undefined;
    const user = (await res.json().catch(() => ({}))) as { login?: string };
    return user.login;
  }

  private githubFetch(route: string, token: string): Promise<Response> {
    const api = this.options.githubApi ?? 'https://api.github.com';
    return fetch(`${api}${route}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'polyagent',
      },
      signal: AbortSignal.timeout(10_000),
    });
  }

  /** Writes the whole file (owner only), one write at a time. */
  private save(): Promise<void> {
    let data = this.data;
    const store = this.keychain();
    if (store) {
      try {
        const secrets = secretsOf(this.data);
        for (const [name, value] of Object.entries(secrets)) store.set(name, value);
        for (const name of this.kept) if (!(name in secrets)) store.set(name, undefined);
        this.kept = new Set(Object.keys(secrets));
        data = withoutSecrets(this.data);
      } catch (err) {
        // The keychain refused: the secrets stay in the file, readable by its owner only.
        console.error('[réglages] trousseau indisponible :', (err as Error).message);
      }
    }
    const content = `${JSON.stringify(data, null, 2)}\n`;
    this.writing = this.writing
      .catch(() => {})
      .then(async () => {
        await fs.mkdir(path.dirname(this.file), { recursive: true });
        const tmp = `${this.file}.tmp`;
        await fs.writeFile(tmp, content, { mode: 0o600 });
        await fs.rename(tmp, this.file);
      });
    return this.writing;
  }
}

/** The secrets of the settings outside the providers, by keychain name. */
const BASE_SECRETS = ['githubToken', 'openaiKey', 'openlegiToken', 'jiraToken'] as const;

function providerSecretNames(data: StoredSettings): string[] {
  return [
    ...Object.keys(data.providers ?? {}).map((id) => `provider:${id}`),
    ...(data.ais ?? []).map((ai) => `ia:${ai.id}`),
  ];
}

/**
 * The secrets of the settings by keychain name (a provider's key is `provider:<id>`): the ones
 * set, and the ones of a provider without a key (to remove from the keychain).
 */
function secretsOf(data: StoredSettings): Record<string, string | undefined> {
  const secrets: Record<string, string | undefined> = {};
  for (const name of BASE_SECRETS) secrets[name] = data[name] || undefined;
  for (const [id, provider] of Object.entries(data.providers ?? {})) {
    secrets[`provider:${id}`] = provider.key || undefined;
  }
  for (const ai of data.ais ?? []) secrets[`ia:${ai.id}`] = ai.key || undefined;
  return secrets;
}

function setSecret(data: StoredSettings, name: string, value: string): void {
  if (name.startsWith('provider:')) {
    const provider = data.providers?.[name.slice('provider:'.length)];
    if (provider) provider.key = value;
  } else if (name.startsWith('ia:')) {
    const ai = data.ais?.find((a) => a.id === name.slice('ia:'.length));
    if (ai) ai.key = value;
  } else if ((BASE_SECRETS as readonly string[]).includes(name)) {
    data[name as (typeof BASE_SECRETS)[number]] = value;
  }
}

/** The settings as written to the file when the keychain keeps the secrets. */
function withoutSecrets(data: StoredSettings): StoredSettings {
  const copy: StoredSettings = { ...data };
  for (const name of BASE_SECRETS) delete copy[name];
  if (data.providers) {
    copy.providers = Object.fromEntries(
      Object.entries(data.providers).map(([id, provider]) => {
        const rest = { ...provider };
        delete rest.key;
        return [id, rest];
      }),
    );
  }
  if (data.ais) {
    copy.ais = data.ais.map((ai) => {
      const rest = { ...ai };
      delete rest.key;
      return rest;
    });
  }
  return copy;
}

/** Applies the fields of a request to an AI, checked. */
function applyAi(ai: StoredAi, request: MyAiRequest): void {
  const info = kindInfo(ai.kind)!;
  if (request.name !== undefined) {
    const name = String(request.name).trim();
    if (!name || name.length > 60) throw new HttpError(400, 'Nom invalide (1 à 60 caractères)');
    ai.name = name;
  }
  if (request.key !== undefined) {
    const key = String(request.key).trim();
    if (key && ai.access !== 'cle') throw new HttpError(400, `${ai.name} ne prend pas de clé`);
    if (key && !TOKEN.test(key)) {
      throw new HttpError(400, 'Clé invalide : collez-la telle que le site l’a affichée');
    }
    ai.key = key || undefined;
  }
  if (request.url !== undefined) {
    const url = String(request.url).trim();
    if (url && !info.urlEditable) throw new HttpError(400, `L’adresse de ${ai.name} est fixe`);
    if (url && !isHttpUrl(url)) throw new HttpError(400, `Adresse invalide : ${url}`);
    ai.url = url ? url.replace(/\/+$/, '') : undefined;
  }
  if (request.model !== undefined) {
    const model = String(request.model).trim();
    if (model && !PROVIDER_MODEL.test(model)) {
      throw new HttpError(400, `Nom de modèle invalide : ${model}`);
    }
    ai.model = model || undefined;
  }
  if (request.paused !== undefined) ai.paused = Boolean(request.paused) || undefined;
}

function isHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/** True for an https address on github.com, the only host the GitHub token is sent to. */
export function isGitHubUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'github.com';
  } catch {
    return false;
  }
}
