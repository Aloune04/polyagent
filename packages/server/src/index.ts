import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SERVER_PORT } from '@multi-ide/shared';
import { prepareAgentShell } from './agent-shell.js';
import { createApp } from './app.js';
import { Devices, networkAddresses } from './devices.js';
import { listensOnNetwork } from './network.js';
import { ProjectHost } from './host.js';
import { Settings } from './settings.js';
import { VoiceEngine } from './voix.js';
import { Transcriber } from './ecoute.js';
import { TerminalManager } from './terminals.js';
import { setQuotaThreshold } from './moteurs.js';
import { PushService, WaitWatcher } from './push.js';
import type { AgentInfo } from '@multi-ide/shared';
import { keychain } from './secrets.js';

const repoRoot = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)));
// PORT, else SERVER_PORT (the port the page's proxy aims at): a Polyagent started with only one
// of them must not listen on 4000 while its page looks elsewhere.
const port = Number(process.env.PORT || process.env.SERVER_PORT || DEFAULT_SERVER_PORT);
// Each terminal is a real shell: only listen on loopback unless explicitly overridden.
const host = process.env.HOST ?? '127.0.0.1';
const env = (name: string) => process.env[name]?.trim() || undefined;

// The demo project, the worktrees of the other projects and the settings (GitHub token,
// project chosen in the IDE). Ignored by git.
const dataDir = path.resolve(env('MULTI_IDE_DATA') ?? path.join(repoRoot, '.workspaces'));
const settings = new Settings(path.join(dataDir, 'reglages.json'), {
  githubApi: env('MULTI_IDE_GITHUB_API'),
  openlegiUrl: env('MULTI_IDE_OPENLEGI_URL'),
  // Tokens and keys in the system's keychain (ADR-0055), unless POLYAGENT_TROUSSEAU=non.
  ...(env('POLYAGENT_TROUSSEAU') === 'non' ? {} : { secrets: keychain(dataDir) }),
});
await settings.load();
// The share of a quota past which agents pause cleanly (ADR-0073).
setQuotaThreshold(settings.quotaPause);

// The limit chosen in Réglages > Projet, else MAX_TERMINALS, else 12, all tabs together.
const terminals = new TerminalManager({
  maxTerminals: settings.maxTerminals ?? Number(process.env.MAX_TERMINALS ?? 12),
  // Agents never wait for an SSH passphrase, whatever the person's ~/.bashrc does (ADR-0067).
  agentShell: prepareAgentShell(path.join(dataDir, 'terminal-agents'), {
    userBashrc: env('POLYAGENT_BASHRC_AGENTS') === 'oui',
  }),
});
const voix = VoiceEngine.fromEnv();
const ecoute = Transcriber.local();
const projects = new ProjectHost({
  voix,
  ecoute,
  terminals,
  settings,
  dataDir,
  template: env('MULTI_IDE_TEMPLATE') ?? path.join(repoRoot, 'templates', 'demo-app'),
  // Projects are cloned or created next to Polyagent (e.g. C:/projets).
  folder: path.resolve(env('MULTI_IDE_FOLDER') ?? path.dirname(repoRoot)),
  // An existing repository given at start (MULTI_IDE_PROJECT) wins over the one chosen in the
  // IDE; without either, a copy of the demo template.
  start: {
    project: env('MULTI_IDE_PROJECT'),
    home: env('MULTI_IDE_HOME'),
    app: env('MULTI_IDE_APP'),
    baseBranch: env('MULTI_IDE_BRANCH'),
    remoteUrl: env('MULTI_IDE_REMOTE'),
  },
  live: { firstPort: Number(process.env.LIVE_FIRST_PORT ?? 5300) },
  // Never given to a project's own development server (ADR-0057).
  serverPort: port,
  // An agent idle this long in a tab in the background goes to sleep (ADR-0031); 0: never.
  // No project at start but the one given: the welcome screen chooses (ADR-0060), unless
  // POLYAGENT_ACCUEIL=non, where the last tabs reopen at once (ADR-0027).
  welcome: env('POLYAGENT_ACCUEIL') !== 'non',
  sleepMs: process.env.SLEEP_MS ? Number(process.env.SLEEP_MS) : undefined,
  orchestrator: {
    feedbackDelayMs: process.env.FEEDBACK_DELAY_MS
      ? Number(process.env.FEEDBACK_DELAY_MS)
      : undefined,
    // A project standing still this long shows and is told to the directeur (ADR-0030).
    stallMs: process.env.STALL_MS ? Number(process.env.STALL_MS) : undefined,
    // A command running this long in the terminal of an agent at rest is told to its chef
    // (ADR-0041).
    commandNoticeMs: process.env.COMMAND_NOTICE_MS
      ? Number(process.env.COMMAND_NOTICE_MS)
      : undefined,
    // Successful builds kept per agent for the replay preview; older ones are removed.
    replayKeep: process.env.REPLAY_KEEP ? Number(process.env.REPLAY_KEEP) : undefined,
    // The chefs' tools call this server from its machine.
    apiUrl: `http://${host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host}:${port}`,
  },
});

// Compiled mode (`pnpm demarrer`): the page built once, served here, without Vite.
const clientDir = env('MULTI_IDE_CLIENT_DIR');
if (clientDir && !existsSync(path.join(clientDir, 'index.html'))) {
  console.error(`[server] page introuvable dans ${clientDir} : lancez pnpm build`);
  process.exit(1);
}

// Phones and other computers paired to use Polyagent over the network (ADR-0034).
const devices = new Devices(path.join(dataDir, 'appareils.json'));
await devices.load();

// In a container the browser reaches the server through the Docker gateway, so it is never
// "this machine": it pairs once with a code written in the logs (MULTI_IDE_APPAIRAGE=demarrage).
const pairingAtStart =
  env('MULTI_IDE_APPAIRAGE') === 'demarrage'
    ? devices.startPairing(Date.now(), 60 * 60_000)
    : undefined;

await projects.start();

// Push notifications (ADR-0053): « <agent> vous attend » or « L’IA de <agent> est arrêtée »
// (ADR-0087), once each time, to the subscribed devices that are still paired.
const push = new PushService(PushService.fileIn(dataDir));
const waits = new WaitWatcher((agent, name, project, why) => {
  const query = new URLSearchParams({ agent, ...(project ? { projet: project } : {}) });
  void push
    .notify(
      {
        title: 'Polyagent',
        body: why === 'stopped' ? `L’IA de ${name} est arrêtée` : `${name} vous attend`,
        tag: `${project ?? ''}/${agent}`,
        url: `/?${query}`,
      },
      devices.list().map((d) => d.id),
    )
    .catch((err: unknown) => console.error('[notifications]', err));
});
projects.on('agent', (agent: AgentInfo, project?: string) => waits.agent(agent, project));
projects.on('agent-removed', (agent: string, project?: string) => waits.removed(agent, project));

const app = createApp({
  terminals,
  host: projects,
  clientDir: clientDir && path.resolve(clientDir),
  environnement: pairingAtStart ? 'docker' : 'local',
  voix,
  ecoute,
  docsDir: repoRoot,
  listenHost: host,
  networkNames: networkAddresses(),
  devices,
  push,
});
app.server.listen(port, host, () => {
  console.log(`[server] http://${host}:${port}`);
  // The models of each AI, for the lists of Polyagent's screens: read in the background.
  void projects.models.refresh().catch(() => {});
  if (clientDir) console.log(`[server] page compilée : http://localhost:${port}`);
  if (listensOnNetwork(host)) {
    for (const address of networkAddresses()) {
      console.log(
        `[server] sur le réseau : http://${address.includes(':') ? `[${address}]` : address}:${port}`,
      );
    }
    console.log('[server] appairez un téléphone dans Réglages > Téléphone');
  }
  if (pairingAtStart) {
    const shown = env('MULTI_IDE_PUBLIC_PORT') ?? port;
    console.log(
      `[server] première connexion (valable 1 h, une seule fois) : http://localhost:${shown}/appairer?code=${pairingAtStart.code}`,
    );
  }
  console.log(`[server] données : ${dataDir}`);
  // No project yet: the welcome screen chooses one (ADR-0060).
  if (!projects.active) return console.log('[server] aucun projet ouvert : écran d’accueil');
  console.log(`[server] projet : ${projects.info().project.path ?? 'démo'}`);
  void projects.ready.then(() =>
    console.log(`[server] projet : ${projects.orchestrator.project.status}`),
  );
});

// The daily token budget: the directeur financier is told at 80 % and 100 % (ADR-0026).
setInterval(() => {
  projects.checkBudget().catch((err: unknown) => console.error('[couts] budget :', err));
  projects.checkReports();
}, 60_000).unref();

const shutdown = () => {
  console.log('[server] arrêt, fermeture des terminaux');
  app.close().then(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
