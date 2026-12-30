import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import { createProxyServer } from 'http-proxy-3';
import {
  API_PREFIX,
  type EngineRequest,
  type MyAiRequest,
  LIVE_PREFIX,
  PREVIEW_PREFIX,
  PROJECT_COOKIE,
  PROJECT_HEADER,
  LANGUAGE_HEADER,
  REPLAY_PREFIX,
  WS_EVENTS_PATH,
  WS_TERMINAL_PATH,
  type AgentInfo,
  type BoardState,
  type JiraSettingsRequest,
  type JiraTestResponse,
  type ClientMessage,
  type CloneProjectRequest,
  type CommitRequest,
  type CreateAgentRequest,
  type CreateTerminalRequest,
  type TerminalInfo,
  type EventMessage,
  type AnnounceMessage,
  type FeedbackRequest,
  type GitHubTokenRequest,
  type OpenLegiTokenRequest,
  type ProviderRequest,
  type TerminalLimitRequest,
  type QuotaPauseRequest,
  type GuideRequest,
  type MessageRequest,
  type QuestionRequest,
  type AcceptDefaultsRequest,
  type SheetProposal,
  type ModelsRequest,
  type ResetRequest,
  type NewProjectRequest,
  type GuidedProjectRequest,
  type InstallationRequest,
  type OpenProjectRequest,
  type ReprendreRequest,
  type RemoteRequest,
  type IdeaDecisionRequest,
  type ProjectSetupRequest,
  type TeamsRequest,
  type VoiceRequest,
  type VoiceSettingsRequest,
  type PlanRequest,
  type ProjectState,
  type ProjectSummary,
  type ServerMessage,
} from '@multi-ide/shared';
import { GuideDocs } from './guide.js';
import { HttpError, type Orchestrator } from './agents.js';
import { isEngineId } from './moteurs.js';
import type { HookInput } from './activity.js';
import { BoardError } from './board.js';
import { IdeaError } from './ideas.js';
import { ExplorerError } from './fichiers.js';
import { JiraClient, JiraError } from './jira.js';
import type { ProjectHost } from './host.js';
import { refusal } from './origin.js';
import { handleNetwork, pairedDevice, type NetworkOptions } from './network.js';
import { THIS_PC, type PushService } from './push.js';
import { isLocal, type Devices } from './devices.js';
import { serveStatic } from './static.js';
import { VoiceAssistant } from './voice.js';
import { fromEnglish } from './voice-english.js';
import { Speech } from './speech.js';
import type { SpeechEngine } from './voix.js';
import { LISTEN_LIMIT_BYTES, listenPrompt, type Transcriber } from './ecoute.js';
import { TerminalLimitError, TerminalManager, UnknownShellError } from './terminals.js';

export interface App {
  server: http.Server;
  terminals: TerminalManager;
  close: () => Promise<void>;
}

export interface AppOptions {
  terminals?: TerminalManager;
  /** One fixed project (tests). */
  orchestrator?: Orchestrator;
  /** The project chosen in the settings, which can change while the server runs. */
  host?: ProjectHost;
  /** The voice of the stack (Piper), when a voice service is given: the page reads aloud with it. */
  voix?: SpeechEngine;
  /** Whisper of the stack's voice service, when one is given (ADR-0070). */
  ecoute?: Transcriber;
  /**
   * The page, built once (`vite build`), served by this server: the compiled mode of
   * `pnpm demarrer`, without the development server of the page.
   */
  clientDir?: string;
  /** Where the server runs: the page shows a different background in a container. */
  environnement?: 'local' | 'docker';
  /** AI of the agents of a banc d'essai, instead of their role's (tests). */
  benchCommand?: string;
  /** Polyagent's repository, whose documentation the guide of the Aide page reads. */
  docsDir?: string;
  /** The address the server listens on (`HOST`): the only name, with localhost, it answers. */
  listenHost?: string;
  /**
   * Addresses of the machine on the network, the names it answers when it listens everywhere
   * (`pnpm demarrer --reseau`, ADR-0034).
   */
  networkNames?: string[];
  /**
   * The devices paired to use Polyagent over the network. Without it, only this machine is
   * served.
   */
  devices?: Devices;
  /** Push notifications (ADR-0053); without it, none. */
  push?: PushService;
  /** Tailscale on this PC and `tailscale serve` (ADR-0053); the real commands by default. */
  tailscale?: NetworkOptions['tailscale'];
  serve?: NetworkOptions['serve'];
}

interface Context {
  terminals: TerminalManager;
  orchestrator?: Orchestrator;
  voice?: VoiceAssistant;
  /** Which voice reads aloud (the settings' choice, else the stack's, else the browser's). */
  speech: Speech;
  host?: ProjectHost;
  /** The project each plain terminal was opened in (its tab). */
  owners: Map<string, string>;
  clientDir?: string;
  environnement?: 'local' | 'docker';
  benchCommand?: string;
  guideDocs?: GuideDocs;
}

/** Builds the HTTP + WebSocket server. Does not start listening. */
export function createApp(options: AppOptions = {}): App {
  const terminals = options.terminals ?? new TerminalManager();
  const { host } = options;
  const speech = new Speech(host?.settings, options.voix, options.ecoute);
  const guideDocs = options.docsDir ? new GuideDocs(options.docsDir) : undefined;
  /**
   * The project a request is for: the one its header or `projet` parameter names (an error
   * when it is no longer open: a chef must never act on another project), else the one of the
   * previews' cookie, else the active one.
   */
  const projectOf = (req: http.IncomingMessage): Orchestrator | undefined => {
    if (!host) return options.orchestrator;
    const named = requestedProject(req);
    if (named) {
      const orchestrator = host.get(named);
      if (!orchestrator) throw new HttpError(404, `Projet fermé ou inconnu : ${named}`);
      return orchestrator;
    }
    const cookie = cookieOf(req, PROJECT_COOKIE);
    return (cookie && host.get(cookie)) || host.active;
  };
  const owners = new Map<string, string>();
  const voices = new WeakMap<Orchestrator, VoiceAssistant>();
  const voiceOf = (orchestrator: Orchestrator) => {
    let voice = voices.get(orchestrator);
    if (!voice) {
      // What the person says goes to the directeur first, when she wants it (ADR-0071).
      voice = new VoiceAssistant(
        orchestrator,
        host && {
          on: () => host.settings.voiceChoice.director,
          send: (text) => host.voiceToDirector(orchestrator, text),
        },
      );
      voices.set(orchestrator, voice);
    }
    return voice;
  };

  // Forwards /live/<agent>/ (pages, modules and the hot-reload socket) to the agent's Vite server.
  const proxy = createProxyServer({ ws: true, xfwd: true });
  proxy.on('error', (_err, _req, res) => {
    if (res && 'writeHead' in res && !res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(livePage('Le serveur d’aperçu ne répond pas.'));
    } else if (res && 'destroy' in res) {
      res.destroy();
    }
  });
  const liveTarget = (req: http.IncomingMessage): string | null | undefined => {
    const url = new URL(req.url ?? '/', 'http://localhost').pathname;
    const match = url.match(new RegExp(`^${LIVE_PREFIX}/([\\w-]+)(/|$)`));
    if (!match) return undefined;
    const orchestrator = projectOf(req);
    if (!orchestrator?.get(match[1])) return undefined;
    const port = orchestrator.livePort(match[1]);
    // A preview stopped with its project in the background starts again when asked for.
    if (!port) orchestrator.wakeLive(match[1]);
    return port ? `http://127.0.0.1:${port}` : null;
  };

  const { devices } = options;
  const network = (list: Devices) => ({
    devices: list,
    listenHost: options.listenHost ?? '127.0.0.1',
    networkNames: options.networkNames ?? [],
    port: () => (server.address() as AddressInfo | null)?.port ?? 0,
    tailscale: options.tailscale,
    serve: options.serve,
  });

  const server = http.createServer((req, res) => {
    const fail = (err: unknown) => {
      const status =
        err instanceof HttpError ||
        err instanceof BoardError ||
        err instanceof JiraError ||
        err instanceof IdeaError ||
        err instanceof ExplorerError
          ? err.status
          : 500;
      sendJson(res, status, { error: err instanceof Error ? err.message : String(err) });
    };
    const refused = refusal(req, options.listenHost, options.networkNames);
    if (refused) return void sendJson(res, 403, { error: refused });
    if (devices) {
      handleNetwork(req, res, network(devices))
        .then((answered) => answered || serve(req, res, fail))
        .catch(fail);
      return;
    }
    if (!isLocal(req)) return void sendJson(res, 401, { error: 'Appareil non appairé' });
    serve(req, res, fail);
  });

  /**
   * Push notifications (ADR-0053): the public key, and the subscription of the device the request
   * comes from (a paired device, or this PC). Answers true when it has answered.
   */
  const notifications = async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (!options.push || !path.startsWith(`${API_PREFIX}/notifications`)) return false;
    const device =
      (devices && pairedDevice(req, devices)?.id) ?? (isLocal(req) ? THIS_PC : undefined);
    if (!device) throw new HttpError(401, 'Appareil non appairé');
    const method = req.method ?? 'GET';
    if (path === `${API_PREFIX}/notifications` && method === 'GET') {
      sendJson(res, 200, {
        publicKey: await options.push.publicKey(),
        subscribed: await options.push.subscribed(device),
      });
      return true;
    }
    if (path === `${API_PREFIX}/notifications/abonnement`) {
      const body = (await readJson(req, 10_000)) as { subscription?: unknown; endpoint?: unknown };
      if (method === 'POST') {
        try {
          await options.push.subscribe(device, body.subscription);
        } catch (err) {
          throw new HttpError(400, (err as Error).message);
        }
      } else if (method === 'DELETE') {
        await options.push.unsubscribe(body.endpoint);
      } else {
        return false;
      }
      sendJson(res, 200, { ok: true });
      return true;
    }
    return false;
  };

  const serve = (
    req: http.IncomingMessage,
    res: http.ServerResponse,
    fail: (err: unknown) => void,
  ) => {
    if (options.push) {
      notifications(req, res)
        .then((answered) => answered || serveRest(req, res, fail))
        .catch(fail);
      return;
    }
    serveRest(req, res, fail);
  };

  const serveRest = (
    req: http.IncomingMessage,
    res: http.ServerResponse,
    fail: (err: unknown) => void,
  ) => {
    try {
      const target = liveTarget(req);
      if (target) return void proxy.web(req, res, { target });
      if (target === null) {
        res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': '1' });
        return void res.end(livePage('Aperçu live en préparation…'));
      }
      const orchestrator = projectOf(req);
      const context = {
        terminals,
        host,
        orchestrator,
        voice: orchestrator && voiceOf(orchestrator),
        speech,
        owners,
        clientDir: options.clientDir,
        environnement: options.environnement,
        benchCommand: options.benchCommand,
        guideDocs,
      };
      handleHttp(context, req, res).catch(fail);
    } catch (err) {
      fail(err);
    }
  };

  const terminalWss = new WebSocketServer({ noServer: true });
  const eventsWss = new WebSocketServer({ noServer: true });

  const snapshot = (orchestrator: Orchestrator): EventMessage => ({
    type: 'snapshot',
    project: orchestrator.project,
    agents: orchestrator.list(),
  });
  /** The project each page follows (`?projet=`); none: the active one, whichever it is. */
  const following = new WeakMap<WebSocket, string>();
  // The host emits the events of every open project, with its id.
  const events = host ?? options.orchestrator;
  if (events) {
    /** Sends to the pages following that project (all of them without `projectId`). */
    const broadcast = (msg: EventMessage, projectId?: string) => {
      const data = JSON.stringify(msg);
      for (const client of eventsWss.clients) {
        if (client.readyState !== client.OPEN) continue;
        const follows = following.get(client) ?? host?.activeId;
        if (projectId === undefined || follows === projectId) client.send(data);
      }
    };
    events.on('project', (project: ProjectState, id?: string) =>
      broadcast({ type: 'project', project }, id),
    );
    events.on('agent', (agent: AgentInfo, id?: string) => broadcast({ type: 'agent', agent }, id));
    events.on('board', (board: BoardState, id?: string) => broadcast({ type: 'board', board }, id));
    events.on('agent-removed', (agentId: string, id?: string) =>
      broadcast({ type: 'agent-removed', id: agentId }, id),
    );
    // What is said aloud concerns the person, whichever project it comes from: to every page.
    events.on('announce', (announce: Omit<AnnounceMessage, 'type' | 'at'>) =>
      broadcast({ type: 'announce', ...announce, at: Date.now() }),
    );
    if (host) {
      host.on('projects', (projects: ProjectSummary[]) =>
        broadcast({ type: 'projects', projects }),
      );
      // Another project became the active one: the pages following it start over from its state.
      host.on('switched', () => {
        const { active } = host;
        if (!active) return;
        const data = JSON.stringify(snapshot(active));
        for (const client of eventsWss.clients) {
          if (client.readyState === client.OPEN && !following.has(client)) client.send(data);
        }
      });
    }
  }

  server.on('upgrade', (req, socket, head) => {
    if (refusal(req, options.listenHost, options.networkNames)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      return void socket.destroy();
    }
    if (!isLocal(req) && !(devices && pairedDevice(req, devices))) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      return void socket.destroy();
    }
    const url = new URL(req.url ?? '/', 'http://localhost');
    let target: string | null | undefined;
    let orchestrator: Orchestrator | undefined;
    try {
      target = liveTarget(req);
      orchestrator = projectOf(req);
    } catch {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      return void socket.destroy();
    }
    if (target) return void proxy.ws(req, socket, head, { target });
    // No project open yet (the welcome screen, ADR-0060): the page learns the list of the open
    // projects, empty, then the state of the first project opened.
    if (url.pathname === WS_EVENTS_PATH && host && !orchestrator && !requestedProject(req)) {
      eventsWss.handleUpgrade(req, socket, head, (ws) => {
        ws.send(JSON.stringify({ type: 'projects', projects: host.projects() }));
      });
      return;
    }
    if (url.pathname === WS_EVENTS_PATH && orchestrator) {
      const named = host && requestedProject(req);
      eventsWss.handleUpgrade(req, socket, head, (ws) => {
        if (named) following.set(ws, named);
        ws.send(JSON.stringify(snapshot(orchestrator)));
        if (host) ws.send(JSON.stringify({ type: 'projects', projects: host.projects() }));
      });
      return;
    }
    const prefix = `${WS_TERMINAL_PATH}/`;
    const id = url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) : '';
    if (!id || !terminals.get(id)) {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }
    terminalWss.handleUpgrade(req, socket, head, (ws) => bindTerminal(terminals, id, ws));
  });

  return {
    server,
    terminals,
    close: async () => {
      await (host ?? options.orchestrator)?.close();
      terminals.killAll();
      for (const wss of [terminalWss, eventsWss]) {
        for (const client of wss.clients) client.terminate();
        wss.close();
      }
      proxy.close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function bindTerminal(terminals: TerminalManager, id: string, ws: WebSocket): void {
  const send = (msg: ServerMessage) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  };

  const detach = terminals.view(
    id,
    (state) => send({ type: 'state', ...state }),
    (data) => send({ type: 'output', data }),
    (code) => send({ type: 'exit', code }),
    (size) => send({ type: 'size', ...size }),
  );
  if (!detach) {
    send({ type: 'error', message: 'Terminal introuvable' });
    ws.close();
    return;
  }

  ws.on('message', (raw) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw.toString()) as ClientMessage;
    } catch {
      return;
    }
    if (msg.type === 'input' && typeof msg.data === 'string') terminals.input(id, msg.data);
    else if (msg.type === 'resize') terminals.resize(id, Number(msg.cols), Number(msg.rows));
  });
  ws.on('close', detach);
}

async function handleHttp(
  {
    terminals,
    orchestrator,
    voice,
    speech,
    host,
    owners,
    clientDir,
    environnement,
    benchCommand,
    guideDocs,
  }: Context,
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  // `/preview/~demo/alice/` is `/preview/alice/` of the project demo (see `requestedProject`).
  const path = url.pathname.replace(NAMED_PROJECT, '/$1/');
  const method = req.method ?? 'GET';
  // The language of the page she uses (ADR-0086); the agents' own requests carry none.
  if (method !== 'GET') await host?.settings.setLanguage(req.headers[LANGUAGE_HEADER]);

  if (method === 'GET' && path === `${API_PREFIX}/health`) {
    return sendJson(res, 200, { ok: true });
  }
  if (method === 'GET' && path === `${API_PREFIX}/environnement`) {
    return sendJson(res, 200, { environnement: environnement ?? 'local' });
  }

  // Terminals
  if (method === 'GET' && path === `${API_PREFIX}/shells`) {
    return sendJson(res, 200, terminals.listShells());
  }
  // With several projects open, a page sees its plain terminals and none of another project.
  const projectId = host && orchestrator && host.idOf(orchestrator);
  if (path === `${API_PREFIX}/terminals`) {
    if (method === 'GET') {
      const agentTerminals = host?.agentTerminals();
      const mine = (t: TerminalInfo) => {
        if (agentTerminals?.has(t.id))
          return orchestrator?.list().some((a) => a.terminalId === t.id);
        const owner = owners.get(t.id);
        return !owner || owner === projectId;
      };
      return sendJson(res, 200, terminals.list().filter(mine));
    }
    if (method === 'POST') {
      const body = (await readJson(req)) as CreateTerminalRequest;
      try {
        // At the limit, an idle agent may go to sleep to give its terminal (ADR-0031).
        if (terminals.limit().active >= terminals.limit().max) await host?.freeTerminal();
        const created = terminals.create(body);
        if (projectId) owners.set(created.id, projectId);
        return sendJson(res, 201, created);
      } catch (err) {
        if (err instanceof TerminalLimitError) return sendJson(res, 429, { error: err.message });
        if (err instanceof UnknownShellError) return sendJson(res, 400, { error: err.message });
        throw err;
      }
    }
  }
  const terminalMatch = path.match(new RegExp(`^${API_PREFIX}/terminals/([\\w-]+)$`));
  if (terminalMatch && method === 'DELETE') {
    owners.delete(terminalMatch[1]);
    return terminals.kill(terminalMatch[1])
      ? sendJson(res, 200, { ok: true })
      : sendJson(res, 404, { error: 'Terminal introuvable' });
  }

  if (host) {
    // Settings: GitHub token and choice of the project
    if (method === 'GET' && path === `${API_PREFIX}/settings`) {
      return sendJson(res, 200, host.info());
    }
    if (method === 'PUT' && path === `${API_PREFIX}/settings/installation`) {
      await host.settings.finishInstallation((await readJson(req)) as InstallationRequest);
      return sendJson(res, 200, host.info());
    }
    if (method === 'PUT' && path === `${API_PREFIX}/settings/github`) {
      const body = (await readJson(req)) as GitHubTokenRequest;
      await host.settings.setGitHubToken(String(body.token ?? ''));
      return sendJson(res, 200, host.info());
    }
    // The guide of the Aide page (ADR-0028): its agent, and Polyagent's documentation it reads.
    if (method === 'POST' && path === `${API_PREFIX}/guide`) {
      const body = (await readJson(req)) as GuideRequest;
      return sendJson(res, 200, await host.guide(body.command || undefined));
    }
    if (method === 'GET' && path.startsWith(`${API_PREFIX}/guide/`) && guideDocs) {
      const what = path.slice(`${API_PREFIX}/guide/`.length);
      if (what === 'docs') return sendJson(res, 200, await guideDocs.list());
      if (what === 'doc') {
        const text = await guideDocs.read(url.searchParams.get('chemin') ?? '');
        return sendJson(res, 200, { text });
      }
      if (what === 'recherche') {
        return sendJson(res, 200, await guideDocs.search(url.searchParams.get('q') ?? ''));
      }
    }
    if (method === 'PUT' && path === `${API_PREFIX}/settings/quota`) {
      const body = (await readJson(req)) as QuotaPauseRequest;
      return sendJson(res, 200, await host.setQuotaPause(body.percent));
    }
    if (method === 'PUT' && path === `${API_PREFIX}/settings/terminaux`) {
      const body = (await readJson(req)) as TerminalLimitRequest;
      return sendJson(res, 200, await host.setMaxTerminals(body.max));
    }
    if (path === `${API_PREFIX}/settings/tarifs`) {
      if (method === 'GET') return sendJson(res, 200, host.settings.modelPrices);
      if (method === 'PUT') {
        const prices = await host.settings.setModelPrices(await readJson(req));
        await host.refreshGrid();
        return sendJson(res, 200, prices);
      }
    }
    if (path === `${API_PREFIX}/settings/difficulte`) {
      if (method === 'GET') return sendJson(res, 200, host.difficultyModels());
      if (method === 'PUT') {
        await host.settings.setDifficultyModels(await readJson(req));
        return sendJson(res, 200, host.difficultyModels());
      }
    }
    // Where the default grid comes from (ADR-0069), for Réglages > IA.
    if (method === 'GET' && path === `${API_PREFIX}/settings/difficulte/origine`) {
      return sendJson(res, 200, host.gridOrigin());
    }
    if (method === 'PUT' && path === `${API_PREFIX}/settings/voix`) {
      const body = (await readJson(req)) as VoiceSettingsRequest;
      if (body.engine === 'piper' && !speech.piper) {
        throw new HttpError(400, 'Pas de service de voix donné à Polyagent (POLYAGENT_VOIX_URL)');
      }
      await host.settings.setVoice(body);
      return sendJson(res, 200, host.info());
    }
    // Jira (ADR-0051): the access, and a test of it.
    if (method === 'PUT' && path === `${API_PREFIX}/settings/jira`) {
      await host.settings.setJira((await readJson(req)) as JiraSettingsRequest);
      return sendJson(res, 200, host.info());
    }
    if (method === 'POST' && path === `${API_PREFIX}/jira/tester`) {
      const { connect } = (await readJson(req)) as { connect?: JiraSettingsRequest };
      const access = connect ? host.settings.jiraCandidate(connect) : host.settings.jiraAccess;
      if (!access) throw new HttpError(400, 'Enregistrez d’abord l’accès à Jira');
      if (connect && !connect.token && access.site !== host.settings.jiraAccess?.site) {
        throw new HttpError(400, 'Donnez un nouveau jeton pour changer de site Jira.');
      }
      const jira = new JiraClient(access);
      try {
        const response: JiraTestResponse = {
          kind: await jira.detect(),
          user: await jira.myself(),
          projects: await jira.projects(),
        };
        if (connect) await host.settings.setJira(access);
        return sendJson(res, 200, response);
      } catch (err) {
        if (err instanceof JiraError)
          throw new HttpError(err.status === 502 ? 502 : 400, err.message);
        throw err;
      }
    }
    // The projects of the Jira site, for the directeur to propose one (ADR-0057).
    if (method === 'GET' && path === `${API_PREFIX}/jira/projets`) {
      const access = host?.settings.jiraAccess;
      if (!access) throw new HttpError(400, 'Pas d’accès à Jira : Réglages > Jira');
      try {
        return sendJson(res, 200, await new JiraClient(access).projects());
      } catch (err) {
        if (err instanceof JiraError)
          throw new HttpError(err.status === 502 ? 502 : 400, err.message);
        throw err;
      }
    }
    // The directeur proposes a cutting of a project's ADRs into cards (ADR-0057, part 4).
    if (method === 'POST' && path === `${API_PREFIX}/direction/decoupage` && host && orchestrator) {
      const body = (await readJson(req)) as {
        agent?: unknown;
        projet?: unknown;
        cartes?: unknown;
        sprint?: unknown;
      };
      return sendJson(
        res,
        200,
        await host.proposeCutting(
          orchestrator,
          String(body.agent ?? ''),
          String(body.projet ?? ''),
          {
            cards: body.cartes,
            sprint: body.sprint,
          },
        ),
      );
    }
    // The directeur's writes to Jira, and the person's answer (ADR-0057).
    if (path === `${API_PREFIX}/jira/ecritures` && host) {
      if (method === 'GET') return sendJson(res, 200, await host.jiraWrites.list());
      if (method === 'POST' && orchestrator) {
        const body = (await readJson(req)) as {
          agent?: unknown;
          write?: unknown;
          projet?: unknown;
        };
        return sendJson(
          res,
          200,
          await host.askJira(
            orchestrator,
            String(body.agent ?? ''),
            body.write,
            body.projet ? String(body.projet) : undefined,
          ),
        );
      }
    }
    const jiraAnswer = path.match(
      new RegExp(`^${API_PREFIX}/jira/ecritures/([\\w-]{1,40})/(ecrire|refuser)$`),
    );
    if (method === 'POST' && jiraAnswer && host) {
      const done = await host.answerJira(jiraAnswer[1], jiraAnswer[2] === 'ecrire');
      return sendJson(res, 200, { done, pending: await host.jiraWrites.list() });
    }
    // The costly models waiting for the person's « oui » (ADR-0069).
    if (method === 'GET' && path === `${API_PREFIX}/modeles/a-valider` && host) {
      return sendJson(res, 200, await host.pendingModels());
    }
    const modelAnswer = path.match(
      new RegExp(`^${API_PREFIX}/modeles/a-valider/([\\w-]{1,40})/(oui|non)$`),
    );
    if (method === 'POST' && modelAnswer && host) {
      const done = await host.answerModel(modelAnswer[1], modelAnswer[2] === 'oui');
      return sendJson(res, 200, { done, pending: await host.pendingModels() });
    }
    if (method === 'PUT' && path === `${API_PREFIX}/settings/openlegi`) {
      const body = (await readJson(req)) as OpenLegiTokenRequest;
      await host.settings.setOpenLegiToken(String(body.token ?? ''));
      return sendJson(res, 200, host.info());
    }
    // The engines of the agents, and those of each role (ADR-0068).
    if (path === `${API_PREFIX}/settings/moteurs`) {
      if (method === 'GET') return sendJson(res, 200, await host.engineSettings());
      if (method === 'PUT') {
        const body = (await readJson(req)) as EngineRequest;
        return sendJson(res, 200, await host.setEngines(body));
      }
    }
    // The AIs this project, or a role in it, may use (ADR-0069, step 3).
    if (path === `${API_PREFIX}/ia-permises` && orchestrator) {
      if (method === 'GET') return sendJson(res, 200, await orchestrator.aiRestriction());
      if (method === 'PUT') {
        return sendJson(res, 200, await orchestrator.setAiRestriction(await readJson(req)));
      }
    }
    // « Mes IA » (ADR-0069): the AIs the person adds, in the order of backup.
    if (path === `${API_PREFIX}/ia`) {
      if (method === 'GET') return sendJson(res, 200, await host.myAis());
      if (method === 'POST') {
        return sendJson(res, 200, await host.addAi((await readJson(req)) as MyAiRequest));
      }
    }
    if (method === 'PUT' && path === `${API_PREFIX}/ia/ordre`) {
      const body = (await readJson(req)) as { ids?: unknown };
      return sendJson(res, 200, await host.orderAis(body.ids));
    }
    const aiMatch = path.match(new RegExp(`^${API_PREFIX}/ia/([a-z0-9-]{1,40})$`));
    if (aiMatch && method === 'PUT') {
      return sendJson(
        res,
        200,
        await host.updateAi(aiMatch[1], (await readJson(req)) as MyAiRequest),
      );
    }
    if (aiMatch && method === 'DELETE') return sendJson(res, 200, await host.removeAi(aiMatch[1]));
    // The models each AI offers on this computer, to choose in lists.
    if (path === `${API_PREFIX}/modeles`) {
      if (method === 'GET') return sendJson(res, 200, await host.models.list());
      if (method === 'POST') return sendJson(res, 200, await host.refreshModels());
    }
    // Providers serving Claude Code in place of Anthropic (ADR-0036).
    const providerMatch = path.match(new RegExp(`^${API_PREFIX}/settings/fournisseurs/([a-z]+)$`));
    if (method === 'PUT' && providerMatch) {
      const body = (await readJson(req)) as ProviderRequest;
      await host.settings.setProvider(providerMatch[1], body);
      return sendJson(res, 200, host.info());
    }
    if (method === 'GET' && path === `${API_PREFIX}/github/repos`) {
      return sendJson(res, 200, await host.settings.githubRepos());
    }
    if (method === 'GET' && path === `${API_PREFIX}/folders`) {
      return sendJson(res, 200, await host.folders(url.searchParams.get('path') ?? undefined));
    }
    if (method === 'POST' && path === `${API_PREFIX}/project/open`) {
      const body = (await readJson(req)) as OpenProjectRequest;
      return sendJson(res, 200, await host.open(body.path || undefined, { keep: body.keep }));
    }
    if (method === 'POST' && path === `${API_PREFIX}/project/clone`) {
      const body = (await readJson(req)) as CloneProjectRequest;
      return sendJson(res, 200, await host.clone(body));
    }
    if (method === 'POST' && path === `${API_PREFIX}/project/new`) {
      const body = (await readJson(req)) as NewProjectRequest;
      return sendJson(res, 200, await host.create(body));
    }
    if (method === 'POST' && path === `${API_PREFIX}/project/guide`) {
      const body = (await readJson(req)) as GuidedProjectRequest;
      return sendJson(res, 201, await host.guidedProject(body));
    }
    if (method === 'POST' && path === `${API_PREFIX}/project/guide/lancer`) {
      const body = (await readJson(req)) as { id?: string };
      return sendJson(res, 201, await host.startGuidedTeam(String(body.id ?? '')));
    }
    // The welcome screen, when Polyagent starts with no project open (ADR-0060).
    if (method === 'GET' && path === `${API_PREFIX}/accueil`) {
      return sendJson(res, 200, host.accueil());
    }
    if (method === 'POST' && path === `${API_PREFIX}/accueil/reprendre`) {
      const body = (await readJson(req)) as ReprendreRequest;
      return sendJson(res, 200, await host.reprendre(body));
    }
    // The open projects: open one beside the others, close one.
    if (path === `${API_PREFIX}/projects`) {
      if (method === 'GET') return sendJson(res, 200, host.projects());
      if (method === 'POST') {
        const body = (await readJson(req)) as OpenProjectRequest;
        await host.add(body.path || undefined);
        return sendJson(res, 200, host.projects());
      }
    }
    const projectMatch = path.match(new RegExp(`^${API_PREFIX}/projects/([\\w.-]+)$`));
    if (projectMatch && method === 'DELETE') {
      const closed = await host.closeProject(projectMatch[1]);
      // Its plain terminals close with it.
      for (const [terminal, owner] of owners) {
        if (owner !== projectMatch[1]) continue;
        owners.delete(terminal);
        terminals.kill(terminal);
      }
      return sendJson(res, 200, closed);
    }
    // The Direction tab, and the reports of the chefs de projet to its directeur.
    if (method === 'POST' && path === `${API_PREFIX}/direction`) {
      return sendJson(res, 200, await host.openDirection());
    }
    // The directeur ready at start (`pnpm demarrer`): created when the Direction tab has none.
    if (method === 'POST' && path === `${API_PREFIX}/direction/directeur`) {
      const body = (await readJson(req)) as GuideRequest;
      return sendJson(res, 200, await host.directeur(body.command || undefined));
    }
    // The directeur starts the chef de projet of a prepared project (ADR-0065).
    if (method === 'POST' && path === `${API_PREFIX}/direction/lancer-chef`) {
      const body = (await readJson(req)) as { projet?: string; consigne?: string };
      return sendJson(res, 201, await host.startChef(String(body.projet ?? ''), body.consigne));
    }
    if (method === 'POST' && path === `${API_PREFIX}/direction/report` && orchestrator) {
      const body = (await readJson(req)) as { agent?: string; text?: string };
      const done = await host.report(
        orchestrator,
        String(body.agent ?? ''),
        String(body.text ?? ''),
      );
      return sendJson(res, 200, { done });
    }
    if (method === 'POST' && path === `${API_PREFIX}/direction/parler` && orchestrator) {
      const body = (await readJson(req)) as { agent?: string; text?: string; reply?: boolean };
      host.speakAs(
        orchestrator,
        String(body.agent ?? ''),
        String(body.text ?? ''),
        body.reply === true,
      );
      return sendJson(res, 200, { done: true });
    }
    // The whiteboard of ideas, before any project (ADR-0059).
    if (host && path.startsWith(`${API_PREFIX}/idees`)) {
      const { ideas } = host;
      if (method === 'GET' && path === `${API_PREFIX}/idees`) {
        return sendJson(res, 200, await ideas.board());
      }
      if (method === 'POST' && path === `${API_PREFIX}/idees/notes`) {
        return sendJson(
          res,
          201,
          await ideas.addNote((await readJson(req)) as Record<string, unknown>),
        );
      }
      if (method === 'POST' && path === `${API_PREFIX}/idees/idees`) {
        return sendJson(
          res,
          201,
          await ideas.addIdea((await readJson(req)) as Record<string, unknown>),
        );
      }
      // A new board (ADR-0064): the ideas on it put away with the old ones, nothing deleted.
      if (method === 'POST' && path === `${API_PREFIX}/idees/ranger`) {
        return sendJson(res, 200, await ideas.archiveAll());
      }
      const restore = path.match(
        new RegExp(`^${API_PREFIX}/idees/idees/([\\w-]{1,40})/ressortir$`),
      );
      if (restore && method === 'POST') {
        return sendJson(res, 200, await ideas.restore(restore[1]));
      }
      const item = path.match(new RegExp(`^${API_PREFIX}/idees/(notes|idees)/([\\w-]{1,40})$`));
      if (item) {
        const [, kind, id] = item;
        if (method === 'PATCH') {
          const body = (await readJson(req)) as Record<string, unknown>;
          return sendJson(
            res,
            200,
            kind === 'notes' ? await ideas.updateNote(id, body) : await ideas.updateIdea(id, body),
          );
        }
        if (method === 'DELETE') {
          await (kind === 'notes' ? ideas.removeNote(id) : ideas.removeIdea(id));
          return sendJson(res, 200, await ideas.board());
        }
        if (method === 'GET' && kind === 'idees') {
          return sendJson(res, 200, await host.ideaSheet(id));
        }
      }
      // The person's decision (ADR-0059, part 3): later, refused, a POC or a launch.
      const decision = path.match(
        new RegExp(`^${API_PREFIX}/idees/idees/([\\w-]{1,40})/decision$`),
      );
      if (decision && method === 'POST') {
        const body = (await readJson(req)) as IdeaDecisionRequest;
        return sendJson(res, 200, await host.decideIdea(decision[1], body));
      }
      // Its study (ADR-0059, part 2): asked by the person, each part written by its agent.
      const study = path.match(
        new RegExp(`^${API_PREFIX}/idees/idees/([\\w-]{1,40})/etude(?:/([a-z]{1,20}))?$`),
      );
      if (study && method === 'POST') {
        const body = (await readJson(req)) as Record<string, unknown>;
        if (!study[2]) {
          return sendJson(
            res,
            200,
            await host.askStudy(study[1], body.innovation === true, body.choix),
          );
        }
        if (!orchestrator) throw new HttpError(400, 'Projet manquant');
        return sendJson(
          res,
          200,
          await host.writeStudy(
            orchestrator,
            String(body.agent ?? ''),
            study[1],
            study[2],
            body.texte,
            body.equipes,
          ),
        );
      }
    }
    // The questions waiting for the person in every project, and their proposals (ADR-0046).
    if (method === 'GET' && path === `${API_PREFIX}/a-valider`) {
      return sendJson(res, 200, host.pendingQuestions());
    }
    if (method === 'POST' && path === `${API_PREFIX}/a-valider/accepter`) {
      const body = (await readJson(req)) as AcceptDefaultsRequest;
      return sendJson(res, 200, await host.acceptDefaults(body.items));
    }
    // The tokens of the agents, the daily budget and the models changed in batch (ADR-0026).
    if (method === 'GET' && path === `${API_PREFIX}/couts`) {
      return sendJson(res, 200, await host.costs());
    }
    if (method === 'PUT' && path === `${API_PREFIX}/couts/budget`) {
      const body = (await readJson(req)) as { parJour?: unknown };
      try {
        await host.budget.set(body.parJour);
      } catch (err) {
        if (err instanceof RangeError) return sendJson(res, 400, { error: err.message });
        throw err;
      }
      return sendJson(res, 200, await host.costs());
    }
    if (method === 'POST' && path === `${API_PREFIX}/couts/modeles`) {
      const body = (await readJson(req)) as ModelsRequest;
      host.proposer(orchestrator, body.agent && String(body.agent));
      return sendJson(res, 200, await host.setModels(body));
    }
    // The versions of Polyagent's role sheets: proposed by the responsable des compétences,
    // applied, refused or rolled back by the person on the Compétences page (ADR-0025).
    if (method === 'GET' && path === `${API_PREFIX}/competences`) {
      return sendJson(res, 200, await host.competences.list());
    }
    if (method === 'POST' && path === `${API_PREFIX}/competences/propositions`) {
      const body = (await readJson(req, 200_000)) as SheetProposal;
      const author = host.proposer(orchestrator, body.agent && String(body.agent));
      return sendJson(res, 200, await host.competences.propose(body, author));
    }
    const sheetMatch = path.match(
      new RegExp(`^${API_PREFIX}/competences/([a-z0-9-]+)(?:/(\\d+))?(?:/(\\w+))?$`),
    );
    if (sheetMatch) {
      const [, role, version, action] = sheetMatch;
      const n = version === undefined ? undefined : Number(version);
      if (method === 'GET' && n !== undefined && !action) {
        return sendJson(res, 200, await host.competences.sheet(role, n));
      }
      if (method === 'POST' && n !== undefined && action === 'appliquer') {
        const body = (await readJson(req)) as { sansEssai?: boolean };
        return sendJson(res, 200, await host.competences.apply(role, n, body.sansEssai === true));
      }
      if (method === 'POST' && n !== undefined && action === 'banc') {
        const body = (await readJson(req)) as { projet?: string; agent?: string };
        host.proposer(orchestrator, body.agent && String(body.agent));
        const runs = await host.bench(role, n, String(body.projet ?? ''), benchCommand);
        return sendJson(res, 200, runs);
      }
      if (method === 'POST' && n !== undefined && action === 'verdict') {
        const body = (await readJson(req)) as {
          verdict?: string;
          details?: string;
          agent?: string;
        };
        const by = host.proposer(orchestrator, body.agent && String(body.agent));
        return sendJson(res, 200, await host.judge(role, n, body, by));
      }
      if (n === undefined && action === 'taches') {
        if (method === 'GET') return sendJson(res, 200, await host.competences.tasks(role));
        if (method === 'PUT') {
          const body = (await readJson(req, 50_000)) as { taches?: unknown; agent?: string };
          host.proposer(orchestrator, body.agent && String(body.agent));
          return sendJson(res, 200, await host.competences.setTasks(role, body.taches));
        }
      }
      if (method === 'POST' && n !== undefined && action === 'refuser') {
        return sendJson(res, 200, await host.competences.refuse(role, n));
      }
      if (method === 'POST' && action === 'revenir') {
        return sendJson(res, 200, await host.competences.revert(role, n));
      }
    }
    const selectMatch = path.match(new RegExp(`^${API_PREFIX}/projects/([\\w.-]+)/activate$`));
    if (selectMatch && method === 'POST') {
      return sendJson(res, 200, await host.select(selectMatch[1]));
    }
  }

  // The voice of the stack: which engine reads aloud, and the sound of a sentence.
  if (method === 'GET' && path === `${API_PREFIX}/voice/status`) {
    // Piper only speaks French: the browser reads the other language.
    const silent = req.headers[LANGUAGE_HEADER] === 'en' && speech.chosen() !== 'openai';
    const engine = silent ? undefined : speech.engine();
    return sendJson(res, 200, {
      speech: engine ? await engine.available() : false,
      engine: speech.chosen(),
      listen: speech.listening(),
    });
  }
  // Whisper (ADR-0070): the page sends the recording, the words come back.
  if (method === 'POST' && path === `${API_PREFIX}/voice/transcribe`) {
    const transcriber = speech.transcriber();
    if (!transcriber) {
      throw new HttpError(501, 'Pas de Whisper choisi : la reconnaissance du navigateur sert');
    }
    const type = String(req.headers['content-type'] ?? '');
    if (!type.startsWith('audio/')) throw new HttpError(415, 'Un enregistrement audio est attendu');
    const audio = await readBytes(req, LISTEN_LIMIT_BYTES);
    const names = orchestrator?.list().map((a) => a.name) ?? [];
    const english = req.headers[LANGUAGE_HEADER] === 'en';
    const text = await transcriber.transcribe(
      audio,
      type,
      english ? names.join(', ') : listenPrompt(names),
      english ? 'en' : 'fr',
    );
    return sendJson(res, 200, { text });
  }
  if (method === 'POST' && path === `${API_PREFIX}/voice/speak`) {
    const engine = speech.engine();
    if (!engine) {
      throw new HttpError(501, 'Pas de voix du serveur choisie : la voix du navigateur sert');
    }
    const body = (await readJson(req)) as { text?: string };
    const wav = await engine.speak(String(body.text ?? ''));
    res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length });
    return void res.end(wav);
  }
  if (orchestrator) {
    // Project and agents
    if (method === 'GET' && path === `${API_PREFIX}/project`) {
      return sendJson(res, 200, orchestrator.project);
    }
    if (method === 'POST' && path === `${API_PREFIX}/project/remote`) {
      const body = (await readJson(req)) as RemoteRequest;
      return sendJson(res, 200, await orchestrator.setRemote(body.url));
    }
    if (method === 'POST' && path === `${API_PREFIX}/project/auto`) {
      const body = (await readJson(req)) as { enabled?: boolean };
      return sendJson(res, 200, orchestrator.setAuto(body.enabled === true));
    }
    // The directeur runs the cards in place alone (ADR-0085).
    if (method === 'POST' && path === `${API_PREFIX}/project/autonomie`) {
      const body = (await readJson(req)) as {
        enabled?: boolean;
        objectif?: { but?: unknown; criteres?: unknown };
        limite?: unknown;
      };
      return sendJson(
        res,
        200,
        await orchestrator.setAutonomy(
          body.enabled === true,
          body.objectif ?? undefined,
          body.limite ?? undefined,
        ),
      );
    }
    // The directeur creates its own cards (ADR-0089): nobody else may.
    if (method === 'POST' && path === `${API_PREFIX}/project/autonomie/cartes`) {
      const body = (await readJson(req)) as { directeur?: unknown; cartes?: unknown };
      const director = host?.get('direction')?.get(String(body.directeur ?? ''));
      if (director?.role?.leads !== 'direction') {
        return sendJson(res, 403, { error: 'Seul le directeur crée des cartes en autonomie' });
      }
      return sendJson(res, 201, await orchestrator.createAutonomyCards(director.id, body.cartes));
    }
    // Continuous integration of the agents' branches (ADR-0044).
    if (method === 'GET' && path === `${API_PREFIX}/project/ci`) {
      return sendJson(res, 200, await orchestrator.ciSettings());
    }
    if (method === 'POST' && path === `${API_PREFIX}/project/ci`) {
      const body = (await readJson(req)) as { enabled?: boolean };
      return sendJson(res, 200, await orchestrator.setCiEnabled(body.enabled === true));
    }
    if (method === 'POST' && path === `${API_PREFIX}/project/pause`) {
      const body = (await readJson(req)) as { paused?: boolean };
      return sendJson(res, 200, orchestrator.setPaused(Boolean(body.paused)));
    }
    if (method === 'POST' && path === `${API_PREFIX}/project/push`) {
      return sendJson(res, 200, await orchestrator.push());
    }
    if (method === 'POST' && path === `${API_PREFIX}/voice` && voice) {
      const body = (await readJson(req)) as VoiceRequest;
      const said = String(body.text ?? '');
      const heard = req.headers[LANGUAGE_HEADER] === 'en' ? fromEnglish(said) : said;
      return sendJson(res, 200, await voice.handle(heard, body.agentId, said));
    }
    if (method === 'GET' && path === `${API_PREFIX}/roles`) {
      // With `?agent=`, only what that chef directs (its MCP tools ask this way).
      const agent = url.searchParams.get('agent') || undefined;
      return sendJson(res, 200, await orchestrator.roles(agent));
    }
    if (method === 'GET' && path === `${API_PREFIX}/tools`) {
      return sendJson(res, 200, await orchestrator.tools());
    }
    if (method === 'GET' && path === `${API_PREFIX}/project/graph`) {
      return sendJson(res, 200, await orchestrator.projectGraph());
    }
    // The scripts that prepare and tidy an agent's worktree (ADR-0049).
    if (path === `${API_PREFIX}/project/preparation`) {
      if (method === 'GET') return sendJson(res, 200, await orchestrator.preparation());
      if (method === 'PUT') {
        return sendJson(res, 200, await orchestrator.setPreparation(await readJson(req)));
      }
    }
    // The ADRs of the project, to cut into cards (ADR-0057, part 4).
    if (method === 'GET' && path === `${API_PREFIX}/project/adr`) {
      return sendJson(res, 200, await orchestrator.projectAdrs());
    }
    // The preparation of a new project with the directeur (ADR-0057).
    if (path === `${API_PREFIX}/project/preparer`) {
      if (method === 'PUT') {
        await orchestrator.prepareProject((await readJson(req)) as ProjectSetupRequest);
      }
      if (method === 'GET' || method === 'PUT') {
        return sendJson(
          res,
          200,
          host ? await host.setup(orchestrator) : await orchestrator.setup(),
        );
      }
    }
    if (method === 'POST' && path === `${API_PREFIX}/project/preparer/directeur`) {
      if (!host) throw new HttpError(404, 'Pas de directeur ici');
      await host.askSetup(orchestrator);
      return sendJson(res, 200, { done: true });
    }
    // The checks the project declares (ADR-0042).
    if (path === `${API_PREFIX}/project/verifications`) {
      if (method === 'GET') return sendJson(res, 200, await orchestrator.verifications());
      if (method === 'PUT') {
        return sendJson(res, 200, await orchestrator.setVerifications(await readJson(req)));
      }
    }
    // The business teams, watched (ADR-0052).
    // Where the time goes (ADR-0045).
    // The file explorer (ADR-0047): the base branch, or an agent's worktree with `agent`.
    const explorerMatch = path.match(
      new RegExp(`^${API_PREFIX}/fichiers/(arbre|contenu|recherche)$`),
    );
    if (explorerMatch?.[1] === 'contenu' && method === 'PUT') {
      const body = (await readJson(req, 2_000_000)) as {
        agent?: string;
        chemin?: string;
        content?: string;
      };
      if (!body.agent) throw new HttpError(403, 'La branche de base est en lecture seule');
      return sendJson(
        res,
        200,
        await orchestrator.explorerSave(body.agent, body.chemin ?? '', body.content as string),
      );
    }
    if (explorerMatch && method === 'GET') {
      const agent = url.searchParams.get('agent') || undefined;
      const asked = url.searchParams.get('chemin') ?? '';
      if (explorerMatch[1] === 'arbre') {
        return sendJson(res, 200, await orchestrator.explorerTree(agent, asked));
      }
      if (explorerMatch[1] === 'contenu') {
        return sendJson(res, 200, await orchestrator.explorerFile(agent, asked));
      }
      const query = url.searchParams.get('q') ?? '';
      const inContent = url.searchParams.get('dans') === 'contenu';
      return sendJson(res, 200, await orchestrator.explorerSearch(agent, query, inContent));
    }
    if (method === 'GET' && path === `${API_PREFIX}/temps`) {
      return sendJson(res, 200, await orchestrator.timeReport());
    }
    if (method === 'GET' && path === `${API_PREFIX}/metier`) {
      return sendJson(res, 200, await orchestrator.metier());
    }
    const decision = path.match(new RegExp(`^${API_PREFIX}/metier/decisions/(D-\\d{1,5})$`, 'i'));
    if (method === 'POST' && decision) {
      const body = (await readJson(req)) as {
        action?: unknown;
        note?: unknown;
        agent?: unknown;
      };
      const by = body.agent === undefined ? undefined : String(body.agent);
      return sendJson(res, 200, await orchestrator.decide(decision[1], body.action, body.note, by));
    }
    // The Jira project the board follows (ADR-0051).
    if (path === `${API_PREFIX}/jira/projet`) {
      if (method === 'GET') return sendJson(res, 200, await orchestrator.jiraLink.state());
      if (method === 'PUT') {
        const body = (await readJson(req)) as Record<string, unknown>;
        return sendJson(res, 200, await orchestrator.jiraLink.set(body));
      }
    }
    if (method === 'POST' && path === `${API_PREFIX}/jira/synchroniser`) {
      await orchestrator.jiraLink.sync();
      return sendJson(res, 200, await orchestrator.jiraLink.state());
    }
    // The agile board (ADR-0050).
    if (path.startsWith(`${API_PREFIX}/tableau`)) {
      const handled = await boardRoute(orchestrator, method, path.slice(API_PREFIX.length), req);
      if (handled !== undefined) return sendJson(res, handled.status, handled.body);
    }
    if (path === `${API_PREFIX}/plan`) {
      if (method === 'PUT') {
        const body = (await readJson(req)) as PlanRequest;
        return sendJson(res, 200, await orchestrator.setPlan(body));
      }
      if (method === 'DELETE') {
        await orchestrator.clearPlan();
        return sendJson(res, 200, { ok: true });
      }
    }
    if (method === 'PUT' && path === `${API_PREFIX}/teams`) {
      const body = (await readJson(req)) as TeamsRequest;
      return sendJson(res, 200, await orchestrator.setTeams(body.selected));
    }
    if (path === `${API_PREFIX}/agents`) {
      if (method === 'GET') return sendJson(res, 200, orchestrator.list());
      if (method === 'POST') {
        const body = (await readJson(req)) as CreateAgentRequest;
        try {
          const created = await orchestrator.create(body, { wait: body.wait !== false });
          return sendJson(res, 201, created);
        } catch (err) {
          if (err instanceof TerminalLimitError) throw new HttpError(429, err.message);
          throw err;
        }
      }
    }
    // The music of the whole project, played again (ADR-0088).
    if (method === 'GET' && path === `${API_PREFIX}/project/partition`) {
      return sendJson(res, 200, await orchestrator.score());
    }
    const historyMatch = path.match(
      new RegExp(`^${API_PREFIX}/agents/([\\w-]+)/history(?:/(\\d+)/(graph|file))?$`),
    );
    if (historyMatch && method === 'GET') {
      const [, id, step, what] = historyMatch;
      if (!step) return sendJson(res, 200, orchestrator.history(id));
      if (what === 'graph') {
        return sendJson(res, 200, await orchestrator.historyGraph(id, Number(step)));
      }
      const file = url.searchParams.get('path') ?? '';
      return sendJson(res, 200, await orchestrator.historyFile(id, Number(step), file));
    }
    const agentMatch = path.match(new RegExp(`^${API_PREFIX}/agents/([\\w-]+)(?:/(\\w+))?$`));
    if (agentMatch) {
      const [, id, action] = agentMatch;
      if (!action && method === 'GET') {
        const agent = orchestrator.get(id);
        return agent
          ? sendJson(res, 200, agent)
          : sendJson(res, 404, { error: 'Agent introuvable' });
      }
      if (!action && method === 'DELETE') {
        await orchestrator.remove(id);
        return sendJson(res, 200, { ok: true });
      }
      if (action === 'diff' && method === 'GET') {
        return sendJson(res, 200, await orchestrator.diff(id));
      }
      if (action === 'graph' && method === 'GET') {
        return sendJson(res, 200, await orchestrator.graph(id));
      }
      if (action === 'file' && method === 'GET') {
        const file = url.searchParams.get('path') ?? '';
        return sendJson(res, 200, await orchestrator.readFile(id, file));
      }
      if (action === 'file' && method === 'PUT') {
        const body = (await readJson(req, 2_000_000)) as { path?: string; content?: string };
        return sendJson(
          res,
          200,
          await orchestrator.writeFile(id, body.path ?? '', body.content as string),
        );
      }
      // A hook of the agent's Claude Code (ADR-0048): an empty answer, as Claude Code expects.
      if (action === 'etat' && method === 'POST') {
        // `PostToolUse` carries the tool's whole output (a file read, a long log).
        orchestrator.hookEvent(id, (await readJson(req, 20_000_000)) as HookInput);
        res.writeHead(204).end();
        return;
      }
      if (action === 'preparation' && method === 'POST') {
        return sendJson(res, 200, await orchestrator.retryPreparation(id));
      }
      if (action === 'lancer' && method === 'POST') {
        return sendJson(res, 200, await orchestrator.launchAnyway(id));
      }
      if (action === 'commit' && method === 'POST') {
        const body = (await readJson(req)) as CommitRequest;
        return sendJson(res, 200, await orchestrator.commit(id, body.message));
      }
      if (action === 'discard' && method === 'POST') {
        return sendJson(res, 200, await orchestrator.discard(id));
      }
      if (action === 'build' && method === 'POST') {
        return sendJson(res, 200, await orchestrator.rebuild(id));
      }
      if (action === 'merge' && method === 'POST') {
        return sendJson(res, 200, await orchestrator.merge(id));
      }
      // Sleep and waking of an agent (ADR-0031).
      if (action === 'veille' && method === 'POST') {
        return sendJson(res, 200, await orchestrator.sleep(id));
      }
      if (action === 'fermer' && method === 'POST') {
        const body = (await readJson(req)) as { by?: string };
        return sendJson(res, 200, await orchestrator.closeFinished(id, body.by));
      }
      if (action === 'reveil' && method === 'POST') {
        return sendJson(res, 200, await orchestrator.wake(id));
      }
      if (action === 'message' && method === 'POST') {
        const body = (await readJson(req)) as MessageRequest;
        return sendJson(
          res,
          200,
          await orchestrator.message(
            id,
            String(body.text ?? ''),
            body.from === undefined ? undefined : String(body.from),
          ),
        );
      }
      // Decided by the directeur alone (ADR-0085): nobody else may.
      if (action === 'decider' && method === 'POST') {
        const body = (await readJson(req)) as Record<string, unknown>;
        const director = host?.get('direction')?.get(String(body.directeur ?? ''));
        if (director?.role?.leads !== 'direction') {
          return sendJson(res, 403, { error: 'Seul le directeur décide en autonomie' });
        }
        return sendJson(res, 200, await orchestrator.decideAlone(id, body));
      }
      if (action === 'question' && method === 'POST') {
        const body = (await readJson(req)) as QuestionRequest;
        return sendJson(
          res,
          200,
          await orchestrator.ask(id, String(body.text ?? ''), {
            defaut: body.defaut,
            raison: body.raison,
          }),
        );
      }
      // The project's memory (ADR-0068): an agent's note, or reading it back.
      if (action === 'memoire' && method === 'POST') {
        const body = (await readJson(req)) as { type?: unknown; titre?: unknown; texte?: unknown };
        return sendJson(res, 200, await orchestrator.noteMemory(id, body));
      }
      if (action === 'memoire' && method === 'GET') {
        return sendJson(
          res,
          200,
          await orchestrator.readMemory(url.searchParams.get('fichier') ?? undefined),
        );
      }
      // A business team records a decision (ADR-0080).
      if (action === 'decision' && method === 'POST') {
        const body = (await readJson(req)) as Record<string, unknown>;
        return sendJson(res, 200, await orchestrator.recordDecision(id, body));
      }
      if (action === 'rapport' && method === 'POST') {
        const body = (await readJson(req)) as QuestionRequest;
        return sendJson(res, 200, await orchestrator.reportToChef(id, String(body.text ?? '')));
      }
      if (action === 'feedback' && method === 'POST') {
        const body = (await readJson(req)) as FeedbackRequest;
        return sendJson(res, 200, await orchestrator.setFeedback(id, Boolean(body.enabled)));
      }
      // Empties its context between two tasks (ADR-0026): from the page, the directeur
      // financier, or a chef for itself and the agents it leads.
      if (action === 'reset' && method === 'POST') {
        const body = (await readJson(req, 20_000)) as ResetRequest & { agent?: string };
        if (body.agent) orchestrator.checkReset(String(body.agent), id);
        return sendJson(
          res,
          202,
          await orchestrator.reset(id, body, body.agent ? String(body.agent) : undefined),
        );
      }
      // Replaces its AI by another one (ADR-0068): from the page, or a chef (`changer_ia`).
      if (action === 'ia' && method === 'POST') {
        const body = (await readJson(req)) as { ia?: unknown; raison?: unknown; agent?: unknown };
        if (!isEngineId(body.ia))
          throw new HttpError(400, 'IA inconnue : claude, codex ou opencode');
        if (body.agent) orchestrator.checkSwitch(String(body.agent), id);
        return sendJson(
          res,
          200,
          await orchestrator.switchEngine(id, body.ia, {
            reason: body.raison ? String(body.raison).slice(0, 200) : undefined,
          }),
        );
      }
      if (action === 'model' && method === 'POST') {
        const body = (await readJson(req)) as { model?: string };
        return sendJson(res, 200, await orchestrator.setModel(id, String(body.model ?? '')));
      }
    }

    // Replay: the build output kept for a step of an agent's history
    const replayMatch = path.match(new RegExp(`^${REPLAY_PREFIX}/([\\w-]+)/(\\d+)(?:/(.*))?$`));
    if (replayMatch && method === 'GET') {
      const [, id, step, rest] = replayMatch;
      if (rest === undefined) {
        res.writeHead(302, { Location: `${url.pathname}/` });
        return void res.end();
      }
      const dir = orchestrator.replayDir(id, Number(step));
      if (dir && (await serveStatic(res, dir, rest))) return;
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return void res.end(livePage('Aucune version valide gardée à cette étape.'));
    }

    // Preview: the last build that succeeded for an agent
    const previewMatch = path.match(new RegExp(`^${PREVIEW_PREFIX}/([\\w-]+)(?:/(.*))?$`));
    if (previewMatch && method === 'GET') {
      const [, id, rest] = previewMatch;
      if (rest === undefined) {
        res.writeHead(302, { Location: `${url.pathname}/` });
        return void res.end();
      }
      const dir = orchestrator.lastGoodDir(id);
      if (dir && (await serveStatic(res, dir, rest))) return;
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return void res.end(
        '<p style="font-family:system-ui;color:#666;padding:16px">Aucune version valide pour le moment.</p>',
      );
    }
  }

  // The page itself in compiled mode: its files, index.html for any other address of the page.
  if (clientDir && method === 'GET' && !path.startsWith(`${API_PREFIX}/`)) {
    const relative = path.slice(1);
    // Built files carry a hash of their content in their name: kept by the browser.
    const cache = relative.startsWith('assets/')
      ? 'public, max-age=31536000, immutable'
      : undefined;
    if (await serveStatic(res, clientDir, relative, cache)) return;
    if (!/\.\w+$/.test(relative) && (await serveStatic(res, clientDir, 'index.html'))) return;
  }

  sendJson(res, 404, { error: 'Not found' });
}

/** The project named in the address of a built version: `/preview/~demo/…`, `/replay/~demo/…`. */
const NAMED_PROJECT = new RegExp(
  `^/(${[PREVIEW_PREFIX, REPLAY_PREFIX].map((p) => p.slice(1)).join('|')})/~([^/]+)/`,
);

/** The project a request names: its header, its `projet` parameter, or its address. */
function requestedProject(req: http.IncomingMessage): string | undefined {
  const header = req.headers[PROJECT_HEADER];
  const value = Array.isArray(header) ? header[0] : header;
  const url = new URL(req.url ?? '/', 'http://localhost');
  const named = value || url.searchParams.get('projet');
  if (named) return named;
  const inAddress = NAMED_PROJECT.exec(url.pathname)?.[2];
  try {
    return inAddress && decodeURIComponent(inAddress);
  } catch {
    return inAddress;
  }
}

function cookieOf(req: http.IncomingMessage, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key !== name) continue;
    try {
      return decodeURIComponent(value.join('='));
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function livePage(message: string): string {
  return `<p style="font-family:system-ui;color:#666;padding:16px">${message}</p>`;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

/** A body as bytes (a recording), refused past the limit. */
async function readBytes(req: http.IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, 'Enregistrement trop long');
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

async function readJson(req: http.IncomingMessage, limit = 64_000): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, 'Corps de requête trop volumineux');
    chunks.push(chunk as Buffer);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'JSON invalide');
  }
}

/**
 * The routes of the agile board (ADR-0050), under `/tableau`. Undefined for a path or method
 * they do not know, which falls through to the other routes (and their 404).
 */
async function boardRoute(
  orchestrator: Orchestrator,
  method: string,
  route: string,
  req: http.IncomingMessage,
): Promise<{ status: number; body: unknown } | undefined> {
  const { board } = orchestrator;
  const body = async () => (await readJson(req)) as Record<string, unknown>;
  if (route === '/tableau' && method === 'GET') return { status: 200, body: await board.state() };
  // A chef de projet changes the board through its tools, which name it (`agent`).
  const asked = async () => {
    const input = await body();
    if (typeof input.agent === 'string') await orchestrator.requireProjectLead(input.agent);
    return input;
  };
  if (route === '/tableau/cartes' && method === 'POST') {
    const input = await asked();
    if (typeof input.agent === 'string') orchestrator.refuseInAutonomy();
    return { status: 201, body: await board.create(input) };
  }
  // The cutting of the ADRs into cards (ADR-0057): proposed by the chef de projet, kept or
  // dropped by the person.
  if (route === '/tableau/decoupage' && method === 'PUT') {
    const input = await body();
    if (typeof input.agent !== 'string') {
      return { status: 400, body: { error: 'Seul un chef propose un découpage' } };
    }
    await orchestrator.requireProjectLead(input.agent);
    return {
      status: 200,
      body: await orchestrator.proposeCutting(
        { cards: input.cartes, sprint: input.sprint },
        'Chef de projet',
      ),
    };
  }
  if (route === '/tableau/decoupage/creer' && method === 'POST') {
    const input = await body();
    const cards = await board.commitDraft(input);
    // With `jira`, the person's choice in the draft: each card becomes a ticket (ADR-0057).
    const jira = input.jira === true ? await orchestrator.jiraLink.createTickets(cards) : undefined;
    return { status: 200, body: { cards, ...(jira ? { jira } : {}) } };
  }
  if (route === '/tableau/decoupage' && method === 'DELETE') {
    await board.dropDraft();
    return { status: 200, body: await board.state() };
  }
  if (route === '/tableau/sprints' && method === 'POST') {
    const input = await body();
    return { status: 201, body: await board.createSprint(input.objectif, input.fin) };
  }
  const sprint = route.match(/^\/tableau\/sprints\/([\w-]+)\/clore$/);
  if (sprint && method === 'POST') return { status: 200, body: await board.closeSprint(sprint[1]) };
  const card = route.match(/^\/tableau\/cartes\/([\w-]+)(?:\/(\w+)(?:\/([\w-]+))?)?$/);
  if (!card) return undefined;
  const [, id, action, criterion] = card;
  if (!action && method === 'PATCH') {
    const input = await asked();
    const rewrites = ['title', 'description'].some((k) => input[k] !== undefined);
    // Criteria may still be given to a card that has none.
    const criteria = input.criteria !== undefined && (await board.card(id))?.criteria.length;
    if (typeof input.agent === 'string' && (rewrites || criteria)) orchestrator.refuseInAutonomy();
    return { status: 200, body: await board.update(id, input) };
  }
  if (!action && method === 'GET') {
    const found = await board.card(id);
    return found
      ? { status: 200, body: found }
      : { status: 404, body: { error: 'Carte introuvable' } };
  }
  if (method !== 'POST') return undefined;
  if (action === 'deplacer') {
    const input = await body();
    return { status: 200, body: await board.move(id, input.colonne, input.rang) };
  }
  if (action === 'criteres' && criterion) {
    const input = await body();
    if (typeof input.coche !== 'boolean') {
      return { status: 400, body: { error: 'coche : true ou false' } };
    }
    return { status: 200, body: await board.check(id, criterion, input.coche) };
  }
  if (action === 'abandonner') return { status: 200, body: await board.abandon(id) };
  if (action === 'demarrer') return { status: 200, body: await orchestrator.startCard(id) };
  // What the card waits to write to Jira (ADR-0051): sent, or dropped.
  if (action === 'jira' && criterion === 'envoyer') {
    await orchestrator.jiraLink.send(id);
    return { status: 200, body: await board.card(id) };
  }
  if (action === 'jira' && criterion === 'ignorer') {
    await orchestrator.jiraLink.ignore(id);
    return { status: 200, body: await board.card(id) };
  }
  return undefined;
}
