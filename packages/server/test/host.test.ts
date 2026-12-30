import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { simpleGit } from 'simple-git';
import { WebSocket } from 'ws';
import type {
  AgentInfo,
  CompetencesResponse,
  CostsResponse,
  EventMessage,
  DirecteurResponse,
  GuideResponse,
  ProjectState,
  ProjectSummary,
  RolesResponse,
  SettingsResponse,
  TerminalInfo,
} from '@multi-ide/shared';
import { createApp, type App } from '../src/app.js';
import { emptyUsage } from '../src/couts.js';
import { answerLine, conversationDir } from './couts.test.js';
import { ProjectHost } from '../src/host.js';
import { Settings, isGitHubUrl } from '../src/settings.js';
import { detectShells, TerminalManager } from '../src/terminals.js';
import { gitAuth } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));
const FAKE_AI = fileURLToPath(new URL('./fixtures-ai.mjs', import.meta.url));
const MCP = fileURLToPath(new URL('../mcp/polyagent-mcp.mjs', import.meta.url));
const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const TOKEN = 'ghp_abcdefghijklmnop1234';

let tmp: string;
let terminals: TerminalManager;
let host: ProjectHost;
let settings: Settings;
let app: App | undefined;
let github: http.Server | undefined;

/** A git repository with one commit, holding the given files. */
async function makeRepo(dir: string, files: Record<string, string>): Promise<string> {
  for (const [file, content] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await fs.writeFile(path.join(dir, file), content);
  }
  const git = simpleGit(dir);
  await git.init(['-b', 'main']);
  await git.addConfig('user.name', 'Alex');
  await git.addConfig('user.email', 'alex@example.com');
  await git.add('.');
  await git.commit('Premier commit');
  return dir;
}

async function webRepo(name: string): Promise<string> {
  const dir = path.join(tmp, 'projets', name);
  await fs.cp(TEMPLATE, dir, { recursive: true });
  return makeRepo(dir, {});
}

/** A fake GitHub API: accepts TOKEN, refuses any other token. */
async function fakeGitHub(): Promise<string> {
  github = http.createServer((req, res) => {
    const ok = req.headers.authorization === `Bearer ${TOKEN}`;
    res.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json' });
    if (!ok) return void res.end('{"message":"Bad credentials"}');
    if (req.url === '/user') return void res.end('{"login":"Aloune04"}');
    res.end(
      JSON.stringify([
        {
          full_name: 'Aloune04/polyagent',
          clone_url: 'https://github.com/Aloune04/polyagent.git',
          private: true,
          description: 'Multi-IDE',
          updated_at: '2026-10-08T20:00:00Z',
        },
      ]),
    );
  });
  await new Promise<void>((r) => github!.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(github.address() as AddressInfo).port}`;
}

async function startHost(
  options: {
    project?: string;
    install?: boolean;
    api?: string;
    stallMs?: number;
    sleepMs?: number;
    freeIdleMs?: number;
    commandNoticeMs?: number;
    welcome?: boolean;
  } = {},
) {
  settings = new Settings(path.join(tmp, 'data', 'reglages.json'), { githubApi: options.api });
  await settings.load();
  const shell =
    process.platform === 'win32' ? detectShells().find((s) => s.id === 'gitbash')?.file : 'bash';
  terminals = new TerminalManager({ shell });
  host = new ProjectHost({
    terminals,
    settings,
    dataDir: path.join(tmp, 'data'),
    template: TEMPLATE,
    folder: path.join(tmp, 'projets'),
    start: options.project ? { project: options.project } : undefined,
    install: options.install ?? false,
    live: { servers: false },
    sleepMs: options.sleepMs,
    freeIdleMs: options.freeIdleMs,
    welcome: options.welcome,
    orchestrator: {
      buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
      watch: false,
      quietMs: 300,
      readyTimeoutMs: 15_000,
      claudeHome: path.join(tmp, 'claude'),
      stallMs: options.stallMs,
      commandNoticeMs: options.commandNoticeMs,
    },
  });
  await host.start();
  await host.ready;
}

async function until(check: () => boolean | Promise<boolean>, timeout = 15_000) {
  const end = Date.now() + timeout;
  while (!(await check())) {
    if (Date.now() > end) throw new Error('Délai dépassé');
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function serve(): Promise<(route: string, init?: RequestInit) => Promise<Response>> {
  app = createApp({ terminals, host, benchCommand: `node "${FAKE_AI}"`, docsDir: REPO });
  await new Promise<void>((r) => app!.server.listen(0, '127.0.0.1', r));
  const { port } = app.server.address() as AddressInfo;
  return (route, init) =>
    fetch(`http://127.0.0.1:${port}/api${route}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
}

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-host-'));
  await fs.mkdir(path.join(tmp, 'projets'), { recursive: true });
});

afterEach(async () => {
  if (app) await app.close();
  else await host?.close();
  app = undefined;
  terminals?.killAll();
  github?.close();
  github = undefined;
  await fs.rm(tmp, { recursive: true, force: true, maxRetries: 3 });
});

describe('the GitHub token of the settings', () => {
  it('is checked by GitHub, kept in a file only its owner reads, never sent back', async () => {
    const api = await fakeGitHub();
    await startHost({ api });
    await expect(settings.setGitHubToken('ghp_mauvais_jeton_123')).rejects.toThrow(
      /GitHub refuse ce jeton/,
    );
    await expect(settings.setGitHubToken('pas un jeton')).rejects.toThrow(/Jeton invalide/);

    const request = await serve();
    const saved = (await (
      await request('/settings/github', { method: 'PUT', body: JSON.stringify({ token: TOKEN }) })
    ).json()) as SettingsResponse;
    expect(saved.github).toMatchObject({ token: true, hint: '…1234', login: 'Aloune04' });
    expect(JSON.stringify(saved)).not.toContain(TOKEN);
    const read = await (await request('/settings')).text();
    expect(read).not.toContain(TOKEN);

    const file = path.join(tmp, 'data', 'reglages.json');
    expect(JSON.parse(await fs.readFile(file, 'utf8'))).toMatchObject({ githubToken: TOKEN });
    if (process.platform !== 'win32') expect((await fs.stat(file)).mode & 0o777).toBe(0o600);

    const repos = (await (await request('/github/repos')).json()) as { fullName: string }[];
    expect(repos).toEqual([expect.objectContaining({ fullName: 'Aloune04/polyagent' })]);

    // Saved again at the next start, and removed with an empty token.
    const again = new Settings(file);
    await again.load();
    expect(again.githubToken).toBe(TOKEN);
    await settings.setGitHubToken('');
    expect(settings.github()).toMatchObject({ token: false, hint: undefined });
  });

  it('keeps an OpenLegi token after OpenLegi accepted it, never sends it back', async () => {
    const seen: { url?: string; auth?: string; method?: string }[] = [];
    const openlegi = http.createServer((req, res) => {
      seen.push({ url: req.url, auth: req.headers.authorization, method: req.method });
      req.resume();
      const ok = req.headers.authorization === 'Bearer bon-jeton-openlegi-9876';
      res.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json' });
      res.end(ok ? '{"jsonrpc":"2.0","id":1,"result":{}}' : '{}');
    });
    await new Promise<void>((r) => openlegi.listen(0, '127.0.0.1', r));
    try {
      const url = `http://127.0.0.1:${(openlegi.address() as AddressInfo).port}`;
      const file = path.join(tmp, 'data', 'reglages.json');
      const own = new Settings(file, { openlegiUrl: url });
      await own.load();
      await expect(own.setOpenLegiToken('mauvais-jeton-openlegi')).rejects.toThrow(
        /OpenLegi refuse ce jeton/,
      );
      expect(await own.setOpenLegiToken('bon-jeton-openlegi-9876')).toEqual({
        token: true,
        hint: '…9876',
        env: false,
      });
      expect(seen.at(-1)).toEqual({
        url: '/legifrance/mcp',
        auth: 'Bearer bon-jeton-openlegi-9876',
        method: 'POST',
      });
      expect(own.openlegiToken).toBe('bon-jeton-openlegi-9876');
      expect(JSON.stringify(own.openlegi())).not.toContain('bon-jeton');
      // OpenLegi out of reach: the token is kept anyway.
      const offline = new Settings(file, { openlegiUrl: 'http://127.0.0.1:1' });
      await offline.load();
      await offline.setOpenLegiToken('autre-jeton-openlegi');
      expect(offline.openlegiToken).toBe('autre-jeton-openlegi');
      await offline.setOpenLegiToken('');
      expect(offline.openlegi().token).toBe(false);
    } finally {
      openlegi.close();
    }
  });

  it('is only sent to github.com, as an HTTP header', () => {
    expect(isGitHubUrl('https://github.com/Aloune04/polyagent.git')).toBe(true);
    expect(isGitHubUrl('https://github.com.evil.example/x.git')).toBe(false);
    expect(isGitHubUrl('https://gitlab.com/moi/projet.git')).toBe(false);
    expect(isGitHubUrl('git@github.com:Aloune04/polyagent.git')).toBe(false);
    const [flag, header] = gitAuth('https://github.com/moi/projet.git', TOKEN);
    expect(flag).toBe('-c');
    expect(header).toMatch(/^http\.extraHeader=Authorization: Basic /);
    expect(header).not.toContain(TOKEN);
    expect(gitAuth('git@github.com:moi/projet.git', TOKEN)).toEqual([]);
  });
});

describe('choosing the project in the IDE', () => {
  it('switches projects: the agents stop and come back with their project', async () => {
    const monProjet = await webRepo('mon_projet');
    await startHost();
    expect(host.info().project).toMatchObject({ demo: true, name: 'Projet de démo' });
    const demoAgent = await host.orchestrator.create({ name: 'Alice' });

    const request = await serve();
    let switched = 0;
    host.on('switched', () => switched++);
    const opened = (await (
      await request('/project/open', { method: 'POST', body: JSON.stringify({ path: monProjet }) })
    ).json()) as SettingsResponse;
    expect(opened.project).toMatchObject({ path: monProjet, name: 'mon_projet', demo: false });
    expect(switched).toBe(1);
    await host.ready;
    expect(host.orchestrator.project).toMatchObject({ status: 'ready', webApp: true });
    // The demo agent's terminal is closed, its worktree stays.
    expect(terminals.get(demoAgent.terminalId!)).toBeUndefined();
    await fs.access(demoAgent.worktreePath);
    expect(host.orchestrator.list()).toEqual([]);
    // Its state lives next to the other projects', not in the repository.
    const projetAgent = await host.orchestrator.create({ name: 'Bob' });
    expect(projetAgent.worktreePath).toBe(
      path.join(tmp, 'data', 'depots', 'mon_projet', 'agents', 'bob'),
    );
    expect(settings.project).toBe(monProjet);
    expect(settings.recent).toEqual([monProjet]);

    await request('/project/open', { method: 'POST', body: JSON.stringify({}) });
    await host.ready;
    expect(host.orchestrator.list().map((a) => a.name)).toEqual(['Alice']);
    expect(settings.project).toBeUndefined();
  });

  it('keeps several projects open, each with its agents, and routes each request to its project', async () => {
    const monProjet = await webRepo('mon_projet');
    await startHost();
    const alice = await host.orchestrator.create({ name: 'Alice' });
    // Right after its start the AI still writes: « working » is counted once it is calm.
    await until(() => host.orchestrator.get(alice.id)?.activity.state === 'idle');
    const request = await serve();
    const seen: string[] = [];
    host.on('agent', (_agent: AgentInfo, id: string) => seen.push(id));

    const added = await request('/projects', {
      method: 'POST',
      body: JSON.stringify({ path: monProjet }),
    });
    expect(added.status).toBe(200);
    await host.ready;
    // The demo project still runs: its agent's terminal is open.
    expect(terminals.get(alice.terminalId!)).toBeDefined();
    const projects = (await (await request('/projects')).json()) as ProjectSummary[];
    expect(projects.map((p) => [p.id, p.active])).toEqual([
      ['demo', false],
      ['mon_projet', true],
    ]);
    expect(projects[0]).toMatchObject({
      name: 'Projet de démo',
      agents: 1,
      waiting: 0,
      working: 0,
    });

    // Without a project named, requests go to the active one; with one, to that one.
    const inProject = (id: string) => ({
      method: 'POST',
      body: JSON.stringify({ name: 'Bob' }),
      headers: { 'Content-Type': 'application/json', 'x-polyagent-projet': id },
    });
    const bob = (await (await request('/agents', inProject('demo'))).json()) as AgentInfo;
    expect(bob.worktreePath).toBe(path.join(tmp, 'data', 'agents', 'bob'));
    const names = async (init?: RequestInit) =>
      ((await (await request('/agents', init)).json()) as AgentInfo[]).map((a) => a.name);
    expect(await names()).toEqual([]);
    expect(await names({ headers: { 'x-polyagent-projet': 'demo' } })).toEqual(['Alice', 'Bob']);
    expect(seen).toContain('demo');
    // A project that is not open is never replaced by another one.
    const closed = await request('/agents', { headers: { 'x-polyagent-projet': 'ferme' } });
    expect(closed.status).toBe(404);
    expect(await closed.json()).toEqual({ error: 'Projet fermé ou inconnu : ferme' });

    // The chefs' tools name their project.
    const chef = await host.get('demo')!.create({ name: 'Chef', role: 'chef-de-projet' });
    const config = JSON.parse(
      await fs.readFile(path.join(tmp, 'data', 'state', 'mcp', `${chef.id}.json`), 'utf8'),
    );
    expect(config.mcpServers.polyagent.env.POLYAGENT_PROJET).toBe('demo');

    // Closing a project stops its agents; the last one stays open.
    const left = (await (
      await request('/projects/demo', { method: 'DELETE' })
    ).json()) as ProjectSummary[];
    expect(left.map((p) => p.id)).toEqual(['mon_projet']);
    expect(terminals.get(alice.terminalId!)).toBeUndefined();
    const last = await request('/projects/mon_projet', { method: 'DELETE' });
    expect(last.status).toBe(409);
  });

  it('sends each page the events of the project it follows, and the list to all', async () => {
    const monProjet = await webRepo('mon_projet');
    await startHost();
    await serve();
    await host.add(monProjet);
    await host.ready;
    const { port } = app!.server.address() as AddressInfo;
    const follow = async (query: string) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/events${query}`);
      const messages: EventMessage[] = [];
      ws.on('message', (data) => messages.push(JSON.parse(data.toString()) as EventMessage));
      await new Promise((resolve) => ws.once('open', resolve));
      await until(() => messages.some((m) => m.type === 'projects'));
      return { ws, messages };
    };
    const demo = await follow('?projet=demo');
    const active = await follow('');
    expect(demo.messages[0]).toMatchObject({
      type: 'snapshot',
      project: { name: 'Projet de démo' },
    });
    expect(active.messages[0]).toMatchObject({
      type: 'snapshot',
      project: { name: 'mon_projet' },
    });

    await host.get('demo')!.create({ name: 'Alice' });
    const agentNames = (m: EventMessage[]) =>
      m.flatMap((e) => (e.type === 'agent' ? [e.agent.name] : []));
    await until(() => agentNames(demo.messages).includes('Alice'));
    // The list shows the new agent to every page; the other page never gets its events.
    await until(() =>
      active.messages.some(
        (m) => m.type === 'projects' && m.projects.find((p) => p.id === 'demo')?.agents === 1,
      ),
    );
    expect(agentNames(active.messages)).toEqual([]);
    demo.ws.close();
    active.ws.close();
  });

  it('gives each tab its terminals, chooses the active tab, opens a project in a new tab', async () => {
    const monProjet = await webRepo('mon_projet');
    await startHost();
    const alice = await host.orchestrator.create({ name: 'Alice' });
    const request = await serve();
    const opened = await request('/project/open', {
      method: 'POST',
      body: JSON.stringify({ path: monProjet, keep: true }),
    });
    expect(((await opened.json()) as SettingsResponse).project.id).toBe('mon_projet');
    await host.ready;
    expect(host.projects().map((p) => p.id)).toEqual(['demo', 'mon_projet']);

    const inProject = (id: string, init: RequestInit = {}) => ({
      ...init,
      headers: { 'Content-Type': 'application/json', 'x-polyagent-projet': id },
    });
    const shell = (await (
      await request('/terminals', inProject('demo', { method: 'POST', body: '{}' }))
    ).json()) as TerminalInfo;
    const ids = async (id: string) =>
      ((await (await request('/terminals', inProject(id))).json()) as TerminalInfo[]).map(
        (t) => t.id,
      );
    // A tab sees its agents' terminals and its plain terminals, none of another tab.
    expect(await ids('demo')).toEqual([alice.terminalId, shell.id]);
    expect(await ids('mon_projet')).toEqual([]);

    const chosen = await request('/projects/demo/activate', { method: 'POST' });
    expect(((await chosen.json()) as ProjectSummary[]).find((p) => p.active)?.id).toBe('demo');
    expect(host.activeId).toBe('demo');
    expect(settings.project).toBeUndefined();
    expect((await request('/projects/ferme/activate', { method: 'POST' })).status).toBe(404);

    // Closing a tab closes its plain terminals too.
    await request('/projects/demo', { method: 'DELETE' });
    expect(terminals.get(shell.id)).toBeUndefined();
  });

  it('gives the score of the project the request names (ADR-0088)', async () => {
    const files = { 'notes.md': '# Notes\n' };
    await startHost({ project: await makeRepo(path.join(tmp, 'projets', 'musique'), files) });
    const request = await serve();
    const res = await request('/project/partition');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      players: [{ name: 'Alex' }],
      steps: [{ at: expect.any(Number), who: 0, lines: [] }],
    });
  });

  it('refuses a folder that is not a repository, and explains why', async () => {
    await startHost();
    const plain = path.join(tmp, 'projets', 'notes');
    await fs.mkdir(plain);
    await expect(host.open(plain)).rejects.toThrow(/n’est pas un dépôt git/);
    await expect(host.open('projets/notes')).rejects.toThrow(/chemin complet/);
    await expect(host.open(path.join(tmp, 'absent'))).rejects.toThrow(/Dossier introuvable/);
    expect(host.info().project.demo).toBe(true);
  });

  it('reopens the project chosen last, unless MULTI_IDE_PROJECT gives another', async () => {
    const monProjet = await webRepo('mon_projet');
    const other = await webRepo('autre');
    await startHost();
    await host.open(monProjet);
    await host.close();
    terminals.killAll();

    await startHost();
    expect(host.info().project.path).toBe(monProjet);
    await host.close();
    terminals.killAll();

    await startHost({ project: other });
    expect(host.info().project).toMatchObject({ path: other, fromEnv: true });
  });

  it('reopens at start every tab open before, the Direction tab included, in the background', async () => {
    const monProjet = await webRepo('mon_projet');
    const other = await webRepo('autre');
    const direction = path.join(tmp, 'data', 'direction');
    await startHost();
    await host.add(monProjet);
    await host.add(other);
    await host.openDirection();
    const id = (folder: string) => host.projects().find((p) => p.path === folder)!.id;
    await host.select(id(monProjet));
    // The demo project has no folder: it is only the one opened when there is nothing else.
    expect(settings.open).toEqual([monProjet, other, direction]);
    await host.closeProject(id(other));
    expect(settings.open).toEqual([monProjet, direction]);
    await host.close();
    terminals.killAll();

    // A folder gone since is left out.
    await settings.setOpen([path.join(tmp, 'projets', 'parti'), direction, monProjet]);
    await startHost();
    expect(host.projects().map((p) => [p.name, p.active])).toEqual([
      ['Direction', false],
      ['mon_projet', true],
    ]);
    expect(settings.open).toEqual([monProjet, direction]);
    await host.close();
    terminals.killAll();

    // A project given at start comes in front, the others beside it.
    await startHost({ project: other });
    expect(host.projects().map((p) => [p.name, p.active])).toEqual([
      ['Direction', false],
      ['autre', true],
      ['mon_projet', false],
    ]);
    expect(settings.open).toEqual([other, monProjet, direction]);
  }, 30_000);

  it('changes the terminal limit of all tabs at once, and keeps it for the next start', async () => {
    await startHost();
    const request = await serve();
    const set = (max: unknown) =>
      request('/settings/terminaux', { method: 'PUT', body: JSON.stringify({ max }) });
    expect(host.info().terminals).toEqual({ active: 0, max: 8 });
    expect((await set(0)).status).toBe(400);
    expect((await set('beaucoup')).status).toBe(400);
    const saved = (await (await set(1)).json()) as SettingsResponse;
    expect(saved.terminals).toEqual({ active: 0, max: 1 });
    expect(settings.maxTerminals).toBe(1);
    terminals.create();
    expect(() => terminals.create()).toThrow(/Limite de 1 terminaux actifs atteinte.*Réglages/);
    await set(2);
    terminals.create();
    expect(host.info().terminals).toEqual({ active: 2, max: 2 });
  });

  it('gives each project its own port, never Polyagent’s, and tells its agents (ADR-0057)', async () => {
    const a = await makeRepo(path.join(tmp, 'projets', 'a'), {
      'vite.config.ts': 'export default { server: { port: 4000 } };\n',
    });
    const b = await makeRepo(path.join(tmp, 'projets', 'b'), { 'README.md': '# B\n' });
    await startHost();
    await host.open(a);
    await host.ready;
    await host.open(b, { keep: true });
    await host.ready;
    const [pa, pb] = ['a', 'b'].map((name) => host.projects().find((p) => p.name === name)!);
    expect(pa.port).toBeGreaterThanOrEqual(6000);
    expect(pa.portConflict).toMatchObject({ port: 4000, file: 'vite.config.ts' });
    expect(pb.port).toBeGreaterThanOrEqual(6000);
    expect(pb.port).not.toBe(pa.port);
    // The agents read it in their instructions.
    const agent = await host.orchestrator.create({ name: 'Front', role: 'dev-front', wait: false });
    const file = await fs.readFile(path.join(agent.worktreePath, '.polyagent/agent.md'), 'utf8');
    expect(file).toContain(`écoute sur le port **${pb.port}**`);
  });

  it('turns an idea into a POC or a project, or keeps it for later (ADR-0059)', async () => {
    await fs.mkdir(path.join(tmp, 'projets'), { recursive: true });
    await startHost();
    const idea = (await host.ideas.addNote({ text: 'Lire à deux', idea: 'Club de lecture !' }))
      .idea!;
    await host.ideas.addNote({ text: 'Un avis par chapitre', idea });
    await host.ideas.askStudy(idea, false);
    await host.ideas.writeStudy(idea, 'critique', { text: 'POC d’abord.', by: 'Critique' });

    expect((await host.decideIdea(idea, { choix: 'plus-tard' })).status).toBe('plus-tard');
    await expect(host.decideIdea(idea, { choix: 'autre' as 'poc' })).rejects.toThrow('Choix');

    // Launched: a repository holding the idea and its study, opened, its chef de projet to come.
    const launched = await host.decideIdea(idea, { choix: 'lancer' }, 'cat');
    expect(launched).toMatchObject({
      status: 'lancee',
      decision: { project: { name: 'club-de-lecture' } },
    });
    const folder = path.join(tmp, 'projets', 'club-de-lecture');
    const doc = await fs.readFile(path.join(folder, 'docs', 'idee.md'), 'utf8');
    expect(doc).toContain('# Club de lecture !');
    expect(doc).toContain('- Un avis par chapitre');
    expect(doc).toContain('## Critique\n\n_Par Critique._\n\nPOC d’abord.');
    // In the first commit, so its agents have it on their branch.
    const { stdout } = await promisify(execFile)('git', ['ls-files', 'docs'], { cwd: folder });
    expect(stdout.trim().split('\n')).toEqual([
      'docs/adr/README.md',
      'docs/idee.md',
      'docs/roadmap.md',
      'docs/runbook.md',
      'docs/spec.md',
      'docs/tutoriel.md',
    ]);
    const project = host.projects().find((p) => p.name === 'club-de-lecture')!;
    // No chef de projet yet: the directeur prepares the project first (ADR-0065). The project
    // opens in the background: the person stays where she decided.
    expect(host.get(project.id)!.list()).toEqual([]);
    expect(host.activeId).not.toBe(project.id);
    // The directeur, created by the launch when there was none (ADR-0062).
    const direction = host.projects().find((p) => p.direction)!;
    expect(
      host
        .get(direction.id)!
        .list()
        .map((a) => a.role?.id),
    ).toContain('directeur');
    // Then it starts the chef, with the task kept at the launch and its own word.
    const chef = await host.startChef(project.id, 'Jira CLUB, équipes dev et design.', 'cat');
    expect(chef).toMatchObject({ role: { id: 'chef-de-projet' } });
    expect(chef.task).toContain("Propose d'abord les premières ADR");
    expect(chef.task).toContain('Le directeur ajoute : Jira CLUB, équipes dev et design.');
    await expect(host.startChef(project.id, undefined, 'cat')).rejects.toThrow(
      'a déjà un chef de projet',
    );
    await expect(host.startChef('direction')).rejects.toThrow('Projet ouvert inconnu');

    // A POC: its own folder, the dev team alone; its chef too waits for the directeur.
    const poc = await host.decideIdea(idea, { choix: 'poc' }, 'cat');
    expect(poc.decision?.project?.name).toBe('club-de-lecture-poc');
    const of = host.get(poc.decision!.project!.id)!;
    expect(await of.setup()).toMatchObject({ selected: ['dev'], toPrepare: false });
    expect(of.list()).toEqual([]);
    const pocChef = await host.startChef(poc.decision!.project!.id, undefined, 'cat');
    expect(pocChef.task).toContain("POC de l'idée « Club de lecture ! »");
  });

  it('offers to prepare a new project, proposing the teams of another (ADR-0057)', async () => {
    const a = await makeRepo(path.join(tmp, 'projets', 'a'), { 'README.md': '# A\n' });
    const b = await makeRepo(path.join(tmp, 'projets', 'b'), { 'README.md': '# B\n' });
    await startHost();
    await host.open(a);
    await host.ready;
    const ofA = host.orchestrator;
    expect(host.projects().find((p) => p.name === 'a')?.toPrepare).toBe(true);
    const setupA = await host.setup(ofA);
    expect(setupA).toMatchObject({ toPrepare: true, teamsChosen: false, jira: { access: false } });
    expect(setupA.teams.map((t) => t.id)).toContain('design');
    expect(setupA.proposed).toBeUndefined();
    await ofA.prepareProject({ teams: ['dev', 'design'] });
    expect(host.projects().find((p) => p.name === 'a')?.toPrepare).toBeUndefined();

    // The next project is proposed the teams of the first.
    await host.open(b, { keep: true });
    await host.ready;
    const ofB = host.orchestrator;
    expect(await host.setup(ofB)).toMatchObject({
      toPrepare: true,
      proposed: { project: 'a', teams: ['dev', 'design'] },
    });
    // Following a Jira project prepares it too; « Ne plus proposer » as well.
    expect(await ofB.prepareProject({ jira: 'coc' })).toMatchObject({
      toPrepare: false,
      jira: { project: 'COC' },
    });
    await ofB.prepareProject({ jira: null });
    expect((await ofB.setup()).toPrepare).toBe(true);
    await ofB.prepareProject({ done: true });
    expect((await ofB.setup()).toPrepare).toBe(false);
    await expect(ofB.prepareProject({ jira: 'pas une clé' })).rejects.toThrow(/invalide/);
  });

  it('keeps apart two repositories of the same name', async () => {
    const a = await webRepo('app');
    const b = await makeRepo(path.join(tmp, 'ailleurs', 'app'), { 'README.md': '# B\n' });
    await startHost();
    await host.open(a);
    await host.ready;
    const first = await host.orchestrator.create({ name: 'Un' });
    await host.open(b);
    await host.ready;
    const second = await host.orchestrator.create({ name: 'Un' });
    expect(path.dirname(path.dirname(second.worktreePath))).not.toBe(
      path.dirname(path.dirname(first.worktreePath)),
    );
  });

  it('lists folders, marking the git repositories', async () => {
    await webRepo('mon_projet');
    await fs.mkdir(path.join(tmp, 'projets', 'photos'));
    await startHost();
    const list = await host.folders();
    expect(list).toMatchObject({ path: path.join(tmp, 'projets'), git: false });
    expect(list.parent).toBe(tmp);
    expect(list.folders).toEqual([
      { name: 'mon_projet', path: path.join(tmp, 'projets', 'mon_projet'), git: true },
      { name: 'photos', path: path.join(tmp, 'projets', 'photos'), git: false },
    ]);
  });
});

describe('the Direction tab', () => {
  /** Everything a terminal has shown so far. */
  const output = (terminalId: string) => {
    let text = '';
    terminals.attach(
      terminalId,
      (data) => (text += data),
      () => {},
    )?.();
    return text;
  };
  const ai = (mode = '') => `node "${FAKE_AI}"${mode ? ` ${mode}` : ''}`;

  /** Polyagent's MCP server as an agent of the Direction tab runs it. */
  const mcpTools = (agent: string, tools: string) => {
    const { port } = app!.server.address() as AddressInfo;
    const mcp = spawn(process.execPath, [MCP], {
      env: {
        ...process.env,
        POLYAGENT_URL: `http://127.0.0.1:${port}`,
        POLYAGENT_AGENT: agent,
        POLYAGENT_PROJET: 'direction',
        POLYAGENT_OUTILS: tools,
      },
    });
    const replies = new Map<number, (value: unknown) => void>();
    readline.createInterface({ input: mcp.stdout }).on('line', (line) => {
      const message = JSON.parse(line) as { id: number };
      replies.get(message.id)?.(message);
    });
    let next = 0;
    const call = (method: string, params?: unknown) =>
      new Promise<{ result: { tools?: { name: string }[]; content?: { text: string }[] } }>(
        (resolve) => {
          const id = ++next;
          replies.set(id, resolve as (value: unknown) => void);
          mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
        },
      );
    const tool = async (name: string, args: Record<string, unknown> = {}) =>
      (await call('tools/call', { name, arguments: args })).result.content![0].text;
    return { mcp, call, tool };
  };

  it('writes to Jira for the directeur only after the person’s « oui » (ADR-0057)', async () => {
    // A fake Jira Cloud: one project, whose new ticket is DEMO-1.
    const writes: string[] = [];
    const jira = http.createServer((req, res) => {
      const route = `${req.method} ${req.url}`;
      if (req.method !== 'GET') writes.push(route);
      const answers: Record<string, unknown> = {
        'GET /rest/api/2/serverInfo': { deploymentType: 'Cloud' },
        'GET /rest/api/3/project/DEMO': { issueTypes: [{ id: '3', name: 'Story' }] },
        'POST /rest/api/3/issue': { key: 'DEMO-1' },
      };
      const answer = answers[route];
      res.writeHead(answer ? 200 : 404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(answer ?? {}));
    });
    await new Promise<void>((r) => jira.listen(0, '127.0.0.1', r));
    try {
      await startHost();
      const request = await serve();
      await request('/direction', { method: 'POST' });
      await host.ready;
      const { port } = jira.address() as AddressInfo;
      await settings.setJira({ site: `http://127.0.0.1:${port}`, user: 'a@b.fr', token: 't' });
      const direction = host.get('direction')!;
      const director = await direction.create({ name: 'Dir', role: 'directeur', command: ai() });
      await until(() =>
        output(director.terminalId!).includes('reçu : [Polyagent] Tu es Directeur'),
      );
      // Only the directeur writes to Jira.
      const menu = await host.get('demo')!.create({ name: 'Menu', command: ai() });
      const refused = await request('/jira/ecritures', {
        method: 'POST',
        body: JSON.stringify({
          agent: menu.id,
          write: { kind: 'ticket', project: 'DEMO', title: 'X' },
        }),
        headers: { 'Content-Type': 'application/json', 'x-polyagent-projet': 'demo' },
      });
      expect(refused.status).toBe(403);

      const { mcp, tool } = mcpTools(director.id, 'direction');
      try {
        expect(
          await tool('jira_ticket', {
            projet_jira: 'DEMO',
            titre: 'Se connecter',
            criteres: ['Le lien expire'],
            projet: 'demo',
          }),
        ).toContain('En attente de la personne : Créer un ticket dans DEMO');
        expect(writes).toEqual([]);
        const [waiting] = (await (await request('/jira/ecritures')).json()) as {
          id: string;
          from?: string;
        }[];
        expect(waiting.from).toBe('Projet de démo');
        const answered = await request(`/jira/ecritures/${waiting.id}/ecrire`, { method: 'POST' });
        expect(await answered.json()).toEqual({ done: 'Ticket DEMO-1 créé', pending: [] });
        expect(writes).toEqual(['POST /rest/api/3/issue']);
        await until(() =>
          output(director.terminalId!).includes('[Polyagent] Jira : la personne a dit oui'),
        );
        // A refusal writes nothing, and the directeur is told too.
        await tool('jira_creer_projet', { cle: 'NEW', nom: 'Nouveau' });
        const [project] = (await (await request('/jira/ecritures')).json()) as { id: string }[];
        await request(`/jira/ecritures/${project.id}/refuser`, { method: 'POST' });
        expect(writes).toEqual(['POST /rest/api/3/issue']);
        await until(() => output(director.terminalId!).includes('la personne a refusé'));
      } finally {
        mcp.kill();
      }
    } finally {
      jira.close();
    }
  });

  it('gives the directeur the requests and reports of every project, and its own tools', async () => {
    await startHost();
    const request = await serve();
    const projects = (await (
      await request('/direction', { method: 'POST' })
    ).json()) as ProjectSummary[];
    await host.ready;
    expect(projects.map((p) => [p.id, p.direction ?? false])).toEqual([
      ['direction', true],
      ['demo', false],
    ]);
    // Never the project that opens with the IDE; only its own roles there, and none elsewhere.
    expect(settings.project).toBeUndefined();
    const roleIds = async (id: string) =>
      (
        (await (
          await request('/roles', { headers: { 'x-polyagent-projet': id } })
        ).json()) as RolesResponse
      ).roles.map((r) => r.id);
    expect(await roleIds('direction')).toEqual([
      'chef-etudes',
      'critique-idees',
      'directeur-financier',
      'directeur',
      'guide-polyagent',
      'innovateur-idees',
      'responsable-competences',
    ]);
    expect(await roleIds('demo')).not.toContain('directeur');
    expect(await roleIds('demo')).not.toContain('guide-polyagent');
    expect(await roleIds('demo')).not.toContain('responsable-competences');

    const direction = host.get('direction')!;
    const director = await direction.create({ name: 'Dir', role: 'directeur', command: ai() });
    await until(() => output(director.terminalId!).includes('reçu : [Polyagent] Tu es Directeur'));
    expect(director.task).toContain('projets');

    // A request of an agent of the demo goes to the directeur, with its project.
    const demo = host.get('demo')!;
    const menu = await demo.create({ name: 'Menu', command: ai('menu') });
    await until(() =>
      output(director.terminalId!).includes('reçu : [Polyagent · Projet de démo] Menu demande'),
    );
    expect(output(director.terminalId!)).toContain('repondre_agent (projet demo, agent menu)');

    // A chef de projet reports; another agent may not.
    const chef = await demo.create({ name: 'Chef', role: 'chef-de-projet', command: ai() });
    const report = (agent: string) =>
      request('/direction/report', {
        method: 'POST',
        body: JSON.stringify({ agent, text: 'Étape 1 finie' }),
        headers: { 'Content-Type': 'application/json', 'x-polyagent-projet': 'demo' },
      });
    // The directeur shows the request to the person, who has not answered yet: the report waits.
    expect(await (await report(chef.id)).json()).toEqual({ done: 'kept' });
    await direction.message(director.id, 'je regarde');
    await until(() =>
      output(director.terminalId!).includes(
        'reçu : [Chef de projet · Projet de démo] Étape 1 finie',
      ),
    );
    expect((await report(menu.id)).status).toBe(403);

    // The directeur's tools: the projects, and the answer passed on to the agent.
    const { mcp, call, tool } = mcpTools(director.id, 'direction');
    try {
      const listed = await call('tools/list');
      expect(listed.result.tools!.map((t) => t.name)).toEqual([
        'projets',
        'preparer_projet',
        'jira_projets',
        'jira_creer_projet',
        'jira_ticket',
        'jira_sprint',
        'lire_adr',
        'proposer_decoupage',
        'idees',
        'ajouter_note',
        'lire_idee',
        'ecrire_etude',
        'sprint',
        'clore_sprint',
        'point_projet',
        'temps',
        'message_chef',
        'lancer_chef',
        'reveiller_agent',
        'fermer_agent',
        'repondre_agent',
        'decider_seul',
        'creer_cartes_autonomie',
        'parler',
        'trancher_decision',
      ]);
      const seen = await tool('projets');
      expect(seen).toContain('Projet de démo (projet demo)');
      expect(seen).toContain('chef de projet : Chef');
      expect(seen).toContain('attend : Menu (menu)');
      expect(seen).not.toContain('Direction');
      // Where the time goes (ADR-0045): the Menu agent waits for an answer.
      const time = await tool('temps', { projet: 'demo' });
      expect(time).toContain('Projet de démo (projet demo)');
      expect(time).toMatch(/En attente : Menu, attend une réponse depuis \d+ min/);
      expect(time).toMatch(/% du temps à attendre la personne/);
      // The preparation of a project (ADR-0057): its state, then the person's choice.
      const setup = await tool('preparer_projet', { projet: 'demo' });
      expect(setup).toContain('Équipes par défaut (pas encore choisies)');
      expect(setup).toContain('- design : ');
      expect(setup).toContain('Jira : pas d’accès enregistré');
      expect(await tool('preparer_projet', { projet: 'demo', equipes: ['dev'] })).toContain(
        'Équipes choisies : ',
      );
      expect(await tool('jira_projets')).toContain('Pas d’accès à Jira');
      // The directeur proposes a cutting of the ADRs of a project, as a draft on its board.
      expect(
        await tool('proposer_decoupage', { projet: 'demo', cartes: [{ titre: 'Accueil' }] }),
      ).toContain('Brouillon de 1 cartes posé sur le tableau de Projet de démo');
      expect((await demo.board.state()).draft).toMatchObject({ author: 'Directeur' });
      await demo.board.dropDraft();
      // The sprints of every project (ADR-0058): in projets, in detail, and their end.
      const sprint = await demo.board.createSprint('Accueil en ligne', '2026-01-02');
      const home = await demo.board.create({ title: 'Accueil', column: 'todo', sprint: sprint.id });
      await demo.board.attachAgent(home.id, menu.id);
      expect(await tool('projets')).toContain(
        'sprint : « Accueil en ligne », 0/1 cartes terminées, fin le 2/1, 1 bloquée(s)',
      );
      const detail = await tool('sprint', { projet: 'demo' });
      expect(detail).toContain('Date de fin dépassée');
      expect(detail).toMatch(
        new RegExp(`- ${home.id} : Accueil · Menu \\(.*\\) · BLOQUÉE : Menu attend une réponse`),
      );
      await demo.checkSprintEnd(new Date('2026-01-03T10:00:00Z'));
      await until(() =>
        output(director.terminalId!).includes(
          '[Polyagent] Sprint arrivé à sa date de fin sur Projet de démo',
        ),
      );
      expect((await demo.board.state()).sprints[0].reviewAskedAt).toBeGreaterThan(0);
      expect(await tool('clore_sprint', { projet: 'demo' })).toBe(
        'Sprint « Accueil en ligne » clos sur Projet de démo. 1 carte(s) non terminée(s) restent dans leur colonne, hors sprint.',
      );
      await demo.board.abandon(home.id);
      // The whiteboard of ideas (ADR-0059): read and added to by the directeur.
      expect(await tool('idees')).toBe('Le tableau blanc des idées est vide.');
      expect(
        await tool('ajouter_note', { texte: 'Club de lecture', idee: 'Lecture partagée' }),
      ).toBe('Post-it posé sur le tableau blanc, dans l’idée « Lecture partagée ».');
      expect(await tool('idees')).toMatch(
        /Idée « Lecture partagée » \(i\w+, 1 post-it\(s\)\)\n {2}- Club de lecture \(de toi\)/,
      );
      // Its study (ADR-0059, part 2): each part written by an agent of the Direction tab.
      const [idea] = (await host.ideas.board()).ideas;
      await host.ideas.askStudy(idea.id, false);
      const sheet = await tool('lire_idee', { idee: idea.id });
      expect(sheet).toContain('Idée « Lecture partagée »');
      expect(sheet).toContain('- Club de lecture');
      expect(sheet).toContain('## Critique (critique)\nPas encore écrite.');
      expect(
        await tool('ecrire_etude', {
          idee: idea.id,
          partie: 'chef',
          texte: 'Deux étapes.',
          equipes: ['design', 'dev', 'inconnue'],
        }),
      ).toBe(
        "Partie « chef » écrite pour l'idée « Lecture partagée ». Reste : finances, competences, critique.",
      );
      for (const partie of ['finances', 'competences', 'critique']) {
        await tool('ecrire_etude', { idee: idea.id, partie, texte: `Partie ${partie}.` });
      }
      expect((await host.ideas.board()).ideas[0].status).toBe('etudiee');
      // The teams it advises, those that exist (ADR-0079).
      expect((await host.ideas.board()).ideas[0].study?.teams?.sort()).toEqual(['design', 'dev']);
      await until(() =>
        output(director.terminalId!).includes(
          "[Polyagent] Étude finie pour l'idée « Lecture partagée »",
        ),
      );
      // Only the agents of the Direction tab write a study.
      const outside = await request(`/idees/idees/${idea.id}/etude/chef`, {
        method: 'POST',
        body: JSON.stringify({ agent: menu.id, texte: 'x' }),
        headers: { 'Content-Type': 'application/json', 'x-polyagent-projet': 'demo' },
      });
      expect(outside.status).toBe(403);
      expect(await tool('repondre_agent', { projet: 'demo', agent: 'Menu', texte: 'oui' })).toBe(
        'Réponse transmise à Menu (Projet de démo).',
      );
      await until(() => output(menu.terminalId!).includes('choix : 1'));
      // The directeur speaks to the person aloud, in its own words; a question opens the microphone.
      const spoken: Record<string, unknown>[] = [];
      host.on('announce', (a: Record<string, unknown>) => spoken.push(a));
      expect(await tool('parler', { texte: 'Alice a fini la page contact.' })).toContain(
        'Dit à voix haute',
      );
      expect(spoken.at(-1)).toMatchObject({
        text: 'Alice a fini la page contact.',
        priority: 'normal',
        project: 'direction',
      });
      expect(spoken.at(-1)).not.toHaveProperty('agent');
      await tool('parler', { texte: 'Je fusionne la branche d’Alice ?', attendre_reponse: true });
      expect(spoken.at(-1)).toMatchObject({
        priority: 'high',
        agent: { id: director.id, name: director.name },
        project: 'direction',
      });
      // Too long to be said, empty, or not from the directeur: refused.
      expect(await tool('parler', { texte: 'a'.repeat(301) })).toContain('Trop long');
      expect(await tool('parler', { texte: '   ' })).toContain('Texte vide');
      expect(() => host.speakAs(demo, chef.id, 'Bonjour', false)).toThrow(/Seul le directeur/);

      await tool('message_chef', { projet: 'Projet de démo', texte: 'priorité au front' });
      await until(() => output(chef.terminalId!).includes('reçu : [Directeur] priorité au front'));
      expect(await tool('message_chef', { projet: 'ailleurs', texte: 'x' })).toContain(
        'Projet introuvable : ailleurs',
      );
    } finally {
      mcp.kill();
    }
  }, 30_000);

  it('sends what the person says aloud to the directeur, whose answer she hears (ADR-0071)', async () => {
    await startHost();
    const request = await serve();
    const inDemo = { 'Content-Type': 'application/json', 'x-polyagent-projet': 'demo' };
    const say = async (text: string) =>
      (await (
        await request('/voice', { method: 'POST', body: JSON.stringify({ text }), headers: inDemo })
      ).json()) as { intent: string; reply: string; silent?: boolean };
    await host.ready;
    // No directeur yet: the fixed commands answer.
    expect((await say('Que penses-tu de ce projet ?')).intent).toBe('unknown');

    await request('/direction', { method: 'POST' });
    await host.ready;
    const direction = host.get('direction')!;
    const director = await direction.create({ name: 'Dir', role: 'directeur', command: ai() });
    await until(() => output(director.terminalId!).includes('reçu : [Polyagent] Tu es Directeur'));
    expect(await say('Que penses-tu de ce projet ?')).toEqual({
      intent: 'director',
      reply: 'Transmis au directeur.',
      ok: true,
      silent: true,
    });
    await until(() => output(director.terminalId!).includes('[Polyagent · Voix]'));
    expect(output(director.terminalId!)).toContain(
      '(elle regarde le projet « Projet de démo ») : « Que penses-tu de ce projet ? »',
    );
    // « Commande : … » runs the fixed command at once.
    expect((await say('Commande : aide')).intent).toBe('help');

    // Its answer, said aloud, is part of the conversation: heard even with announcements off.
    const spoken: Record<string, unknown>[] = [];
    host.on('announce', (a: Record<string, unknown>) => spoken.push(a));
    host.speakAs(direction, director.id, 'Il avance bien.', true);
    expect(spoken.at(-1)).toMatchObject({ text: 'Il avance bien.', conversation: true });

    // Turned off in the settings: the fixed commands again.
    await host.settings.setVoice({ director: false });
    expect((await say('Que penses-tu de ce projet ?')).intent).toBe('unknown');
  }, 30_000);

  it('carries a question from an agent to the directeur and the answer back, end to end', async () => {
    await startHost();
    const request = await serve();
    await request('/direction', { method: 'POST' });
    await host.ready;
    const direction = host.get('direction')!;
    const director = await direction.create({ name: 'Dir', role: 'directeur', command: ai() });
    await until(() => output(director.terminalId!).includes('reçu : [Polyagent] Tu es Directeur'));
    const demo = host.get('demo')!;
    const dev = await demo.create({ name: 'Dev', command: ai() });
    const inDemo = { 'x-polyagent-projet': 'demo' };
    const text = 'Faut-il garder l’ancienne API pour les clients existants ?';

    // The agent asks; the question reaches the directeur, whole, with the way to answer.
    const asked = await request(`/agents/${dev.id}/question`, {
      method: 'POST',
      body: JSON.stringify({ text }),
      headers: inDemo,
    });
    expect(asked.status).toBe(200);
    await until(() => output(director.terminalId!).includes('Dev demande'));
    const told = output(director.terminalId!);
    expect(told).toContain(text);
    expect(told).toContain(`repondre_agent (projet demo, agent ${dev.id})`);
    await until(() => demo.get(dev.id)?.ask?.delivered === true);

    // The directeur has not answered: the question stays open, on screen and on disk.
    const found = (await fs.readdir(tmp, { recursive: true })).filter((f) =>
      f.endsWith('questions.json'),
    );
    expect(found).toHaveLength(1);
    const file = path.join(tmp, found[0]);
    const open = JSON.parse(await fs.readFile(file, 'utf8')) as {
      questions: { text: string; answeredAt?: number }[];
    };
    expect(open.questions).toMatchObject([{ text }]);
    expect(open.questions[0].answeredAt).toBeUndefined();

    // The answer goes down to the agent's terminal and closes the question.
    const { mcp, tool } = mcpTools(director.id, 'direction');
    try {
      await tool('repondre_agent', { projet: 'demo', agent: 'Dev', texte: 'Oui, jusqu’à la v3.' });
    } finally {
      mcp.kill();
    }
    await until(() => output(dev.terminalId!).includes('reçu : Oui, jusqu’à la v3.'));
    expect(demo.get(dev.id)?.ask).toBeUndefined();
    const closed = JSON.parse(await fs.readFile(file, 'utf8')) as {
      questions: { answeredAt?: number }[];
    };
    expect(closed.questions[0].answeredAt).toBeGreaterThan(0);
  }, 30_000);

  it('lets the directeur run the cards in place alone, not what stays the person’s (ADR-0085)', async () => {
    await startHost();
    const request = await serve();
    // The Windows console cuts a long line at 80 columns and writes the last letter again.
    // eslint-disable-next-line no-control-regex
    const said = (id: string) => output(id).replace(/\r\n\x1b\[\d+;\d+H./gu, '');
    await host.ready;
    const demo = host.get('demo')!;
    const inDemo = { 'Content-Type': 'application/json', 'x-polyagent-projet': 'demo' };
    const post = (route: string, body: unknown) =>
      request(route, { method: 'POST', body: JSON.stringify(body), headers: inDemo });
    const turn = (enabled: boolean) => post('/project/autonomie', { enabled });

    // Neither a directeur nor a card: refused, with what is missing.
    expect(await (await turn(true)).json()).toMatchObject({
      error: expect.stringContaining('Il faut un directeur') as string,
    });
    await request('/direction', { method: 'POST' });
    await host.ready;
    const direction = host.get('direction')!;
    const director = await direction.create({ name: 'Dir', role: 'directeur', command: ai() });
    await until(() => said(director.terminalId!).includes('reçu : [Polyagent] Tu es Directeur'));
    expect((await turn(true)).status).toBe(409);
    const card = await demo.board.create({ title: 'Page d’accueil', criteria: ['Un titre'] });

    const dev = await demo.create({ name: 'Dev', command: ai() });
    await until(() => terminals.isBusy(dev.terminalId!));
    await until(() => !demo.get(dev.id)?.starting);
    const { mcp, tool } = mcpTools(director.id, 'direction');
    const decide = (reponse: string) =>
      tool('decider_seul', { projet: 'demo', agent: 'Dev', reponse, raison: 'Plus simple' });
    try {
      expect(await decide('Le style A')).toContain('L’autonomie n’est pas activée');
      expect((await turn(true)).status).toBe(200);
      await until(() => said(director.terminalId!).includes('Autonomie activée'));

      // A question it may decide: the answer goes down, and into the journal.
      await post(`/agents/${dev.id}/question`, { text: 'Style A ou style B ?' });
      await until(() => said(director.terminalId!).includes('Autonomie : décide'));
      // Nobody else decides.
      const other = await post(`/agents/${dev.id}/decider`, {
        directeur: dev.id,
        reponse: 'B',
        raison: 'x',
      });
      expect(other.status).toBe(403);
      expect(await decide('Le style A')).toContain('notée au journal');
      await until(() =>
        said(dev.terminalId!).includes('reçu : [Directeur, en autonomie] Le style A'),
      );
      expect(demo.get(dev.id)?.ask).toBeUndefined();
      expect(demo.project.autonomyLog).toMatchObject([
        { name: 'Dev', question: 'Style A ou style B ?', answer: 'Le style A' },
      ]);

      // What stays the person's is refused by the server, and the question stays open.
      await post(`/agents/${dev.id}/question`, { text: 'Je mets le site en ligne ?' });
      await until(() => said(director.terminalId!).includes('Réservé à la personne'));
      expect(await decide('oui')).toContain('Réservé à la personne (une mise en ligne)');
      expect(demo.get(dev.id)?.ask?.text).toBe('Je mets le site en ligne ?');

      // The cards in place do not change.
      const chef = await demo.create({ name: 'Chef', role: 'chef-de-projet', command: ai() });
      const added = await post('/tableau/cartes', { agent: chef.id, title: 'En plus' });
      expect(added.status).toBe(403);
      const rewritten = await request(`/tableau/cartes/${card.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ agent: chef.id, criteria: ['Autre chose'] }),
        headers: inDemo,
      });
      expect(rewritten.status).toBe(403);

      // Nothing left but the person's validation: it stops, and says why.
      await demo.board.advance(card.id, 'validation');
      await demo.checkAutonomy();
      expect(demo.project.autonomy).toBeUndefined();
      expect(demo.project.autonomyStopped).toContain('toutes les cartes');
      expect(await decide('oui')).toContain('L’autonomie n’est pas activée');
    } finally {
      mcp.kill();
    }
  }, 60_000);

  it('lets the directeur create its own cards for the end criteria of the person (ADR-0089)', async () => {
    await startHost();
    const request = await serve();
    // The Windows console cuts a long line at 80 columns and writes the last letter again.
    // eslint-disable-next-line no-control-regex
    const said = (id: string) => output(id).replace(/\r\n\x1b\[\d+;\d+H./gu, '');
    await request('/direction', { method: 'POST' });
    await host.ready;
    const demo = host.get('demo')!;
    const direction = host.get('direction')!;
    const director = await direction.create({ name: 'Dir', role: 'directeur', command: ai() });
    await until(() => said(director.terminalId!).includes('reçu : [Polyagent] Tu es Directeur'));
    const chef = await demo.create({ name: 'Chef', role: 'chef-de-projet', command: ai() });
    await until(() => said(chef.terminalId!).includes('reçu : [Polyagent]'));
    const inDemo = { 'Content-Type': 'application/json', 'x-polyagent-projet': 'demo' };
    const post = (route: string, body: unknown) =>
      request(route, { method: 'POST', body: JSON.stringify(body), headers: inDemo });
    const turn = (criteres: string[]) =>
      post('/project/autonomie', {
        enabled: true,
        objectif: { but: 'Un site pour le restaurant', criteres },
      });
    const { mcp, tool } = mcpTools(director.id, 'direction');
    const make = (...cartes: Record<string, unknown>[]) =>
      tool('creer_cartes_autonomie', { projet: 'demo', cartes });
    const menu = { titre: 'Page du menu', criteres: ['Les plats sont listés'], critere_de_fin: 1 };
    const titles = async () => (await demo.board.state()).cards.map((c) => c.title);
    try {
      expect(await make(menu)).toContain('ne t’a pas laissé créer');
      // An empty board will do, not a missing end criterion.
      expect((await turn([' '])).status).toBe(400);
      expect((await turn(['Le menu est lisible', 'On peut réserver'])).status).toBe(200);
      await until(() => said(director.terminalId!).includes('avec tes propres cartes'));
      await demo.checkAutonomy();
      expect(demo.project.autonomy).toBeTruthy();
      expect(await tool('point_projet', { projet: 'demo' })).toContain(
        '2. On peut réserver (aucune carte)',
      );

      // Neither an end criterion nor acceptance criteria: refused, all or nothing.
      expect(await make(menu, { ...menu, titre: 'Autre', critere_de_fin: 3 })).toContain(
        'dis à quel critère de fin elle sert',
      );
      expect(await make({ ...menu, criteres: [] })).toContain('il faut des critères d’acceptation');
      // Nobody else creates cards.
      const usurped = await post('/project/autonomie/cartes', { directeur: chef.id, cartes: [] });
      expect(usurped.status).toBe(403);
      const added = await post('/tableau/cartes', { agent: chef.id, title: 'En plus' });
      expect(added.status).toBe(403);
      expect(await titles()).toEqual([]);

      // Created with its mark; what stays the person's is only proposed.
      const made = await make(menu, {
        titre: 'Mettre le site en ligne',
        criteres: ['Il répond'],
        critere_de_fin: 2,
      });
      expect(made).toContain('Cartes créées');
      expect(made).toContain('Réservées à la personne');
      const { cards, draft } = await demo.board.state();
      expect(cards).toMatchObject([
        {
          title: 'Page du menu',
          column: 'todo',
          criteria: [{ checked: false }],
          director: { criterion: 'Le menu est lisible' },
        },
      ]);
      expect(draft?.cards).toMatchObject([
        { title: 'Mettre le site en ligne', director: { criterion: 'On peut réserver' } },
      ]);
      expect(demo.project.autonomyLog?.at(-1)?.answer).toContain('Page du menu');

      // The chef de projet is asked to follow them.
      await tool('message_chef', { projet: 'demo', texte: `Suis la carte ${cards[0].id}` });
      await until(() => said(chef.terminalId!).includes(`Suis la carte ${cards[0].id}`));

      // Ten open cards at most; one the person takes off does not come back.
      const more = (n: number) =>
        Array.from({ length: n }, (_, i) => ({ ...menu, titre: `Plat ${i + 1}` }));
      expect(await make(...more(10))).toContain('10 cartes ouvertes au plus');
      expect(await titles()).toHaveLength(1);
      expect(await make(...more(9))).toContain('Cartes créées');
      const plat = (await demo.board.state()).cards.find((c) => c.title === 'Plat 1')!;
      expect((await post(`/tableau/cartes/${plat.id}/abandonner`, {})).status).toBe(200);
      expect(await make(more(1)[0])).toContain('déjà créée, proposée ou retirée');

      // All waiting for the person, each end criterion with its card: it stops by itself.
      for (const c of (await demo.board.state()).cards) {
        await demo.board.advance(c.id, 'validation');
      }
      await demo.checkAutonomy();
      expect(demo.project.autonomy).toBeUndefined();
      expect(demo.project.autonomyStopped).toContain('chaque critère de fin a sa carte');
      expect(await make(more(1)[0])).toContain('ne t’a pas laissé créer');

      // Two waves without any card that advances: it stops too.
      expect((await turn(['Le menu est lisible'])).status).toBe(409);
      expect((await turn(['Les horaires sont affichés'])).status).toBe(200);
      const day = Date.now();
      const clock = vi.spyOn(Date, 'now');
      try {
        for (const [i, titre] of ['Vague A', 'Vague B'].entries()) {
          clock.mockReturnValue(day + i * 3_600_000);
          expect(await make({ ...menu, titre })).toContain('Cartes créées');
        }
        clock.mockReturnValue(day + 2 * 3_600_000);
        expect(await make({ ...menu, titre: 'Vague C' })).toContain('deux vagues de cartes');
      } finally {
        clock.mockRestore();
      }
      expect(demo.project.autonomy).toBeUndefined();
      expect(await titles()).not.toContain('Vague C');

      // The limit of the person (ADR-0097): hours, then the tokens spent since it is on.
      const limited = (limite: unknown) =>
        post('/project/autonomie', {
          enabled: true,
          objectif: { but: 'Un site', criteres: ['On peut appeler'] },
          limite,
        });
      expect((await limited({ unite: 'jetons', valeur: 0 })).status).toBe(400);
      expect((await limited({ unite: 'cartes', valeur: 3 })).status).toBe(400);
      expect((await limited({ unite: 'heures', valeur: 1 })).status).toBe(200);
      await demo.checkAutonomy();
      expect(demo.project.autonomyLimit).toEqual({ unit: 'heures', value: 1 });
      const later = vi.spyOn(Date, 'now').mockReturnValue(demo.project.autonomy! + 3_600_000);
      try {
        await demo.checkAutonomy();
      } finally {
        later.mockRestore();
      }
      expect(demo.project.autonomyStopped).toBe('limite de durée atteinte');

      let weighted = 900;
      const meter = vi.spyOn(host['meter'], 'usage').mockImplementation(() => {
        const usage = { ...emptyUsage(), weighted };
        return Promise.resolve({ today: usage, total: usage, context: 0, found: true });
      });
      try {
        expect((await limited({ unite: 'jetons', valeur: 500 })).status).toBe(200);
        // What was spent before does not count.
        weighted = 1399;
        await demo.checkAutonomy();
        expect(demo.project.autonomy).toBeTruthy();
        // A removed agent still does.
        await demo.remove(chef.id);
        weighted = 1400;
        await demo.checkAutonomy();
        expect(demo.project.autonomyStopped).toBe('limite de jetons atteinte');
        expect(demo.project.autonomyLimit).toBeUndefined();
      } finally {
        meter.mockRestore();
      }
    } finally {
      mcp.kill();
    }
  }, 90_000);

  it('says on the agent who holds its question up: no directeur, or one that waits for the person', async () => {
    await startHost();
    const request = await serve();
    await host.ready;
    const demo = host.get('demo')!;
    const dev = await demo.create({ name: 'Dev', command: ai() });
    const inDemo = { 'x-polyagent-projet': 'demo' };
    await request(`/agents/${dev.id}/question`, {
      method: 'POST',
      body: JSON.stringify({ text: 'Quel titre pour la page ?' }),
      headers: inDemo,
    });
    await until(() => demo.get(dev.id)?.ask?.held !== undefined);
    expect(demo.get(dev.id)?.ask).toMatchObject({ delivered: false });
    expect(demo.get(dev.id)?.ask?.held).toContain('pas de directeur');

    // A directeur that asks the person something: the question waits for the answer.
    await request('/direction', { method: 'POST' });
    await host.ready;
    const direction = host.get('direction')!;
    const director = await direction.create({
      name: 'Dir',
      role: 'directeur',
      command: ai('menu'),
    });
    await until(() => direction.get(director.id)?.activity.state === 'waiting');
    await demo.relayQuestions();
    expect(demo.get(dev.id)?.ask?.delivered).toBe(false);
    expect(demo.get(dev.id)?.ask?.held).toContain('attend ta réponse');
  }, 30_000);

  it('opens the guide of the Aide page in the Direction tab, read only, once', async () => {
    await startHost();
    const request = await serve();
    const before = host.activeId;
    const open = async () =>
      (await (
        await request('/guide', { method: 'POST', body: JSON.stringify({ command: ai() }) })
      ).json()) as GuideResponse;
    const first = await open();
    expect(first.agent.role?.id).toBe('guide-polyagent');
    // The Direction tab opens in the background: the tab in front stays.
    expect(host.activeId).toBe(before);
    expect(host.projects().find((p) => p.direction)?.id).toBe(first.project);
    expect((await open()).agent.id).toBe(first.agent.id);

    const guide = mcpTools(first.agent.id, 'guide');
    try {
      const listed = await guide.call('tools/list');
      expect(listed.result.tools!.map((t) => t.name)).toEqual([
        'sommaire_doc',
        'chercher_doc',
        'lire_doc',
        'etat',
        'point_projet',
      ]);
      const state = await guide.tool('etat');
      expect(state).toMatch(/Terminaux ouverts : \d+ sur 8/);
      expect(state).toContain('onglet Direction');
      expect(state).toContain('Jeton GitHub : aucun');
      expect(await guide.tool('chercher_doc', { mots: 'limite terminaux' })).toContain(
        'docs/runbook.md',
      );
      expect(
        await guide.tool('lire_doc', { chemin: 'docs/adr/0028-guide-dans-l-aide.md' }),
      ).toContain('guide');
      expect(await guide.tool('lire_doc', { chemin: '../package.json' })).toContain('introuvable');
      expect(await guide.tool('point_projet', { projet: 'direction' })).toContain('Guide');
    } finally {
      guide.mcp.kill();
    }
  }, 30_000);

  it('shows a project standing still, and tells the directeur when its chef did not report', async () => {
    await startHost({ stallMs: 1500 });
    // What the person hears aloud: the standstill, then the chef's report.
    const heard: string[] = [];
    const full: { text: string; project?: string }[] = [];
    host.on('announce', (a: { text: string; project?: string }) => {
      heard.push(a.text);
      full.push(a);
    });
    await host.openDirection();
    await host.ready;
    const direction = host.get('direction')!;
    const director = await direction.create({ name: 'Dir', role: 'directeur', command: ai() });
    await until(() => output(director.terminalId!).includes('reçu : [Polyagent] Tu es Directeur'));
    const demo = host.get('demo')!;
    const chef = await demo.create({
      name: 'Chef',
      role: 'chef-de-projet',
      command: ai('puces'),
    });
    await until(() => output(chef.terminalId!).includes('reçu : [Polyagent] Tu es Chef de projet'));
    const summary = () => host.projects().find((p) => p.id === 'demo')!;

    // Nobody works any more and the chef said nothing: the tab shows it, the directeur is told.
    await until(() =>
      output(director.terminalId!).includes(
        'reçu : [Polyagent] Projet de démo est à l’arrêt : personne n’y travaille depuis 1 min et Chef ne t’a pas rendu compte. Son dernier message : « reçu : [Polyagent] Tu es Chef de projet.',
      ),
    );
    expect(summary().stalledSince).toBeGreaterThan(0);
    // The alert is also kept on disk, with what each agent was doing.
    await until(async () =>
      (await fs.readFile(path.join(tmp, 'data', 'arrets.log'), 'utf8').catch(() => '')).includes(
        '[arrêt] Projet de démo : 1 min sans activité (Chef=idle)',
      ),
    );
    expect(summary().chef).toMatchObject({ id: chef.id, name: 'Chef', state: 'idle' });
    expect(summary().chef?.text).toMatch(/^reçu : \[Polyagent\] Tu es Chef de projet/);
    expect(demo.history(chef.id).frames.map((f) => f.label)).toContain(
      'Arrêt du projet signalé au directeur',
    );
    // The directeur's own tab shows its directeur.
    expect(host.projects().find((p) => p.direction)?.chef?.name).toBe('Dir');

    // The chef works again, then reports before stopping: the stop shows, without a new report.
    await demo.message(chef.id, 'continue');
    await until(() => summary().stalledSince === undefined);
    await host.report(demo, chef.id, 'J’attends les maquettes du design');
    await until(() =>
      output(director.terminalId!).includes(
        'reçu : [Chef de projet · Projet de démo] J’attends les maquettes du design',
      ),
    );
    await until(() => Boolean(summary().stalledSince));
    await new Promise((r) => setTimeout(r, 500));
    expect(
      output(director.terminalId!).split('reçu : [Polyagent] Projet de démo est à l’arrêt').length,
    ).toBe(2);
    expect(heard).toContain('Le projet Projet de démo est à l’arrêt.');
    // The project of an announcement comes with it: an answer goes back to that project.
    expect(full.find((a) => a.text.includes('est à l’arrêt'))?.project).toBe('demo');
    expect(heard).toContain('Le chef de projet de Projet de démo te fait un rapport.');
  }, 30_000);

  it('stays quiet about a standstill the person asked for, and tells again when the pause ends', async () => {
    await startHost({ stallMs: 1500 });
    await host.openDirection();
    await host.ready;
    const direction = host.get('direction')!;
    const director = await direction.create({ name: 'Dir', role: 'directeur', command: ai() });
    await until(() => output(director.terminalId!).includes('reçu : [Polyagent] Tu es Directeur'));
    const demo = host.get('demo')!;
    const chef = await demo.create({
      name: 'Chef',
      role: 'chef-de-projet',
      command: ai('puces'),
    });
    await until(() => output(chef.terminalId!).includes('reçu : [Polyagent] Tu es Chef de projet'));
    const summary = () => host.projects().find((p) => p.id === 'demo')!;
    const alerts = () =>
      output(director.terminalId!).split('reçu : [Polyagent] Projet de démo est à l’arrêt').length -
      1;

    // The person pauses the project before the standstill is noticed: no alert, no sign on the tab.
    // Asked while the chef still works, the pause holds: only work that starts later ends it.
    demo.setPaused(true);
    expect(summary().paused).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 2500));
    expect(summary().stalledSince).toBeUndefined();
    expect(alerts()).toBe(0);

    // The pause ends with nothing moving: the standstill counts again, and is told.
    demo.setPaused(false);
    expect(summary().paused).toBeUndefined();
    await until(() => alerts() === 1);
    expect(summary().stalledSince).toBeGreaterThan(0);

    // Paused again: the sign goes away, and no alert comes back.
    demo.setPaused(true);
    expect(summary().stalledSince).toBeUndefined();
    await new Promise((r) => setTimeout(r, 2500));
    expect(alerts()).toBe(1);

    // An agent works again: the pause is over.
    await demo.message(chef.id, 'continue');
    await until(() => summary().paused === undefined);
  }, 30_000);

  it('lets the person choose who reads aloud, and keeps her OpenAI key private', async () => {
    await startHost();
    const request = await serve();
    const put = (body: unknown) =>
      request('/settings/voix', { method: 'PUT', body: JSON.stringify(body) });
    // No voice service in this run, and no key yet: neither can be chosen.
    expect((await put({ engine: 'piper' })).status).toBe(400);
    expect((await put({ engine: 'openai' })).status).toBe(400);
    expect((await (await request('/voice/status')).json()) as object).toEqual({
      speech: false,
      engine: 'navigateur',
      listen: 'navigateur',
    });

    const saved = await put({
      openaiKey: 'sk-test-abcd1234',
      engine: 'openai',
      openaiVoice: 'nova',
    });
    expect(saved.status).toBe(200);
    const info = (await saved.json()) as { voice: object };
    expect(info.voice).toMatchObject({
      engine: 'openai',
      openai: { key: true, hint: '…1234', voice: 'nova' },
    });
    // The key is never sent back, only its last characters.
    expect(JSON.stringify(info)).not.toContain('sk-test-abcd1234');
    expect(await (await request('/voice/status')).json()).toEqual({
      speech: true,
      engine: 'openai',
      listen: 'navigateur',
    });
    // The settings are read again with the key kept.
    expect(((await (await request('/settings')).json()) as { voice: object }).voice).toMatchObject({
      engine: 'openai',
    });

    // Removing the key puts the browser's voice back.
    await put({ openaiKey: '' });
    expect(await (await request('/voice/status')).json()).toEqual({
      speech: false,
      engine: 'navigateur',
      listen: 'navigateur',
    });
  }, 30_000);

  it('makes the directeur ready at start, and restarts its AI with the Direction tab', async () => {
    await startHost();
    const request = await serve();
    const before = host.activeId;
    const ready = async () =>
      (await (
        await request('/direction/directeur', {
          method: 'POST',
          body: JSON.stringify({ command: ai() }),
        })
      ).json()) as DirecteurResponse;
    const first = await ready();
    expect(first).toMatchObject({ created: true, agent: { role: { id: 'directeur' } } });
    // The Direction tab opens behind the project in front.
    expect(host.activeId).toBe(before);
    await until(() =>
      output(first.agent.terminalId!).includes('reçu : [Polyagent] Tu es Directeur'),
    );
    const again = await ready();
    expect(again).toMatchObject({ created: false, agent: { id: first.agent.id } });

    // Polyagent stops and starts again: the directeur's AI starts again in its terminal.
    await app?.close();
    app = undefined;
    await host.close();
    terminals.killAll();
    await startHost();
    const direction = host.projects().find((p) => p.direction)!;
    expect(direction.active).toBe(false);
    await until(() => Boolean(host.get(direction.id)?.get(first.agent.id)));
    const directeur = host.get(direction.id)!.get(first.agent.id)!;
    await until(() => output(directeur.terminalId!).includes('reçu : [Polyagent] Tu es Directeur'));
    await until(() =>
      host
        .get(direction.id)!
        .history(first.agent.id)
        .frames.some((f) => f.label === 'IA relancée'),
    );
    expect(host.get(direction.id)!.get(first.agent.id)?.startError).toBeUndefined();
  }, 40_000);

  it('lets the responsable des compétences read the coachs and propose sheets the person applies', async () => {
    await startHost();
    const request = await serve();
    await request('/direction', { method: 'POST' });
    await host.ready;
    const direction = host.get('direction')!;
    const responsable = await direction.create({
      name: 'Compétences',
      role: 'responsable-competences',
      command: ai(),
    });
    await until(() =>
      output(responsable.terminalId!).includes(
        'reçu : [Polyagent] Tu es Responsable des compétences',
      ),
    );
    expect(responsable.task).toContain('travail_coachs');
    // It reads the sheets in use, like a coach.
    await fs.access(
      path.join(responsable.worktreePath, '.polyagent/roles-actuels/roles/dev-front.md'),
    );

    // A coach of the demo improved dev-front on its branch.
    const demo = host.get('demo')!;
    const coach = await demo.create({ name: 'Coach', role: 'coach-competences', command: ai() });
    await fs.mkdir(path.join(coach.worktreePath, '.polyagent/roles'), { recursive: true });
    await fs.writeFile(
      path.join(coach.worktreePath, '.polyagent/roles/dev-front.md'),
      '---\nnom: Front\n---\nMesure le ratio WCAG.\n',
    );
    await fs.writeFile(path.join(coach.worktreePath, 'ailleurs.txt'), 'hors des fiches\n');

    const json = async (url: string, init?: RequestInit) => {
      const res = await request(url, {
        ...init,
        headers: { 'Content-Type': 'application/json', 'x-polyagent-projet': 'direction' },
      });
      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    };
    const { mcp, call, tool } = mcpTools(responsable.id, 'competences');
    try {
      const listed = await call('tools/list');
      expect(listed.result.tools!.map((t) => t.name)).toEqual([
        'projets',
        'lire_idee',
        'ecrire_etude',
        'travail_coachs',
        'message_coach',
        'message_chef',
        'fiches',
        'lire_fiche',
        'proposer_fiche',
        'taches_reference',
        'lancer_banc',
        'resultat_banc',
        'noter_banc',
        'rendre_compte',
      ]);
      const work = await tool('travail_coachs');
      expect(work).toContain('Projet de démo (projet demo) : Coach (coach)');
      expect(work).toContain('+Mesure le ratio WCAG.');
      expect(work).not.toContain('ailleurs.txt');
      await tool('message_coach', { projet: 'demo', texte: 'quelle preuve ?' });
      await until(() =>
        output(coach.terminalId!).includes('reçu : [Responsable des compétences] quelle preuve ?'),
      );

      const shipped = await tool('lire_fiche', { role: 'dev-front' });
      expect(shipped).toContain('Version 0 de dev-front, en usage');
      const text = `${shipped.split('\n\n').slice(1).join('\n\n').trimEnd()}\n\nMesure le ratio WCAG.\n`;
      expect(
        await tool('proposer_fiche', { role: 'dev-front', texte: text, raison: 'Vu par Coach' }),
      ).toContain('Version 1 de dev-front proposée');
      expect(await tool('fiches')).toContain(
        "v1 proposée, attend la personne · banc d'essai pas lancé, par Compétences",
      );
      expect(await tool('lire_fiche', { role: 'dev-front', version: 1 })).toContain(
        '+Mesure le ratio WCAG.',
      );

      // Banc d'essai: A with the sheet in use, B with the proposed one, same task, in the demo.
      expect(
        await tool('lancer_banc', { role: 'dev-front', version: 1, projet: 'demo' }),
      ).toContain('Pas de tâche de référence pour dev-front');
      expect(
        await tool('taches_reference', {
          role: 'dev-front',
          taches: [
            { titre: 'Bouton', tache: 'Ajoute un bouton Contact', criteres: 'build vert ; ratio' },
          ],
        }),
      ).toContain('1. Bouton\n   tâche : Ajoute un bouton Contact');
      expect(
        await tool('lancer_banc', { role: 'dev-front', version: 1, projet: 'demo' }),
      ).toContain("Banc d'essai lancé dans Projet de démo");
      const bench = demo.list().filter((a) => a.name.startsWith('Banc dev-front'));
      expect(bench.map((a) => a.name)).toEqual(['Banc dev-front A1', 'Banc dev-front B1']);
      const sheetOf = (agent: AgentInfo) =>
        fs.readFile(path.join(agent.worktreePath, '.polyagent/agent.md'), 'utf8');
      await until(async () => (await sheetOf(bench[1]).catch(() => '')).includes('ratio WCAG'));
      expect(await sheetOf(bench[0])).not.toContain('ratio WCAG');
      expect(await sheetOf(bench[0])).toContain('Ajoute un bouton Contact');
      expect(await tool('fiches')).toContain(
        "v1 proposée, attend la personne · banc d'essai en cours",
      );
      // Without its verdict, the person applies it only knowingly.
      expect((await json('/competences/dev-front/1/appliquer', { method: 'POST' })).status).toBe(
        409,
      );
      await fs.writeFile(path.join(bench[1].worktreePath, 'contact.txt'), 'Contact\n');
      const results = await tool('resultat_banc', { role: 'dev-front', version: 1 });
      expect(results).toContain(`Bouton · A (${bench[0].id})`);
      expect(results).toContain('+Contact');
      expect(
        await tool('noter_banc', {
          role: 'dev-front',
          version: 1,
          verdict: 'egale',
          details: 'Bouton : A et B pareils',
        }),
      ).toContain('Verdict « egale » noté');
      // Their work stays with the version; they leave the project.
      expect(demo.list().some((a) => a.name.startsWith('Banc'))).toBe(false);
      const kept = host.competences.resultsDir('dev-front', 1);
      expect(await fs.readFile(path.join(kept, `${bench[1].id}.diff`), 'utf8')).toContain(
        '+Contact',
      );

      // Only the agents of the Direction tab propose.
      const other = await request('/competences/propositions', {
        method: 'POST',
        body: JSON.stringify({ role: 'dev-front', text, reason: 'r', agent: coach.id }),
        headers: { 'Content-Type': 'application/json', 'x-polyagent-projet': 'demo' },
      });
      expect(other.status).toBe(403);
    } finally {
      mcp.kill();
    }

    // The person applies it: new agents get it; one click brings the shipped sheet back.
    expect(
      (await json('/competences/dev-front/1/appliquer', { method: 'POST' })).body,
    ).toMatchObject({
      status: 'active',
    });
    const front = await demo.create({ name: 'Front', role: 'dev-front', command: ai() });
    const agentFile = () =>
      fs.readFile(path.join(front.worktreePath, '.polyagent/agent.md'), 'utf8');
    expect(await agentFile()).toContain('Mesure le ratio WCAG.');
    expect((await json('/competences/dev-front/revenir', { method: 'POST' })).body).toMatchObject({
      version: 0,
      status: 'active',
    });
    const list = (await json('/competences')).body as unknown as CompetencesResponse;
    expect(list.roles[0]).toMatchObject({ role: 'dev-front', active: 0 });
    const front2 = await demo.create({ name: 'Front2', role: 'dev-front', command: ai() });
    expect(
      await fs.readFile(path.join(front2.worktreePath, '.polyagent/agent.md'), 'utf8'),
    ).not.toContain('Mesure le ratio WCAG.');
  }, 30_000);

  it('tells the directeur the reports kept before the server stopped, once, and forgets them', async () => {
    const file = path.join(tmp, 'data', 'comptes-rendus.json');
    await fs.mkdir(path.dirname(file), { recursive: true });
    const kept = '[Chef de projet · Projet de démo] Étape 0 finie avant l’arrêt';
    await fs.writeFile(file, JSON.stringify({ reports: [kept] }));
    await startHost();
    const request = await serve();
    await request('/direction', { method: 'POST' });
    await host.ready;
    const direction = host.get('direction')!;
    const director = await direction.create({ name: 'Dir', role: 'directeur', command: ai() });
    await until(() => output(director.terminalId!).includes(`reçu : ${kept}`));
    await until(
      async () =>
        (JSON.parse(await fs.readFile(file, 'utf8')) as { reports: string[] }).reports.length === 0,
    );
    expect(output(director.terminalId!).split(`reçu : ${kept}`).length).toBe(2);
  });

  it('keeps a question across a restart and hands it to the directeur once it is there', async () => {
    await startHost();
    let request = await serve();
    const dev = await host.get('demo')!.create({ name: 'Dev', command: ai() });
    const text = 'Quel nom pour la table des clients ?';
    await request(`/agents/${dev.id}/question`, {
      method: 'POST',
      body: JSON.stringify({ text }),
      headers: { 'x-polyagent-projet': 'demo' },
    });
    // Nobody to answer yet: the question waits, not delivered.
    expect(host.get('demo')!.get(dev.id)?.ask).toMatchObject({ text, delivered: false });

    // The server stops, then starts again on the same folders.
    await app!.close();
    app = undefined;
    terminals.killAll();
    await startHost();
    request = await serve();
    await request('/direction', { method: 'POST' });
    await host.ready;
    await until(() => host.get('demo')!.get(dev.id)?.ask?.text === text);
    expect(host.get('demo')!.get(dev.id)?.ask?.delivered).toBe(false);

    const director = await host
      .get('direction')!
      .create({ name: 'Dir', role: 'directeur', command: ai() });
    await until(() => output(director.terminalId!).includes('Dev demande'));
    expect(output(director.terminalId!)).toContain(text);
    await until(() => host.get('demo')!.get(dev.id)?.ask?.delivered === true);
  }, 40_000);

  it('shows on the Direction tab the reports kept too long for the directeur', async () => {
    const file = path.join(tmp, 'data', 'comptes-rendus.json');
    await fs.mkdir(path.dirname(file), { recursive: true });
    const hourAgo = Date.now() - 60 * 60_000;
    await fs.writeFile(
      file,
      JSON.stringify({ reports: ['[Chef de projet · Démo] Étape 1 finie'], times: [hourAgo] }),
    );
    await startHost();
    const request = await serve();
    await request('/direction', { method: 'POST' });
    await host.ready;
    // No directeur there: the report stays, and the tab says it is late.
    const tab = () => host.projects().find((p) => p.direction);
    expect(tab()?.reports).toEqual({ count: 1, since: hourAgo, late: true });
    // Kept for a minute only: not late yet.
    expect(host.projects(hourAgo + 60_000).find((p) => p.direction)?.reports?.late).toBe(false);
  });

  it('keeps counting what a removed agent spent today, once', async () => {
    await startHost();
    const request = await serve();
    const demo = host.get('demo')!;
    const front = await demo.create({ name: 'Front', role: 'dev-front', command: ai() });
    const dir = conversationDir(path.join(tmp, 'claude'), front.worktreePath);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, 'session.jsonl'),
      `${answerLine('m1', new Date().toISOString(), { input: 10, read: 1_000_000, output: 1000 })}
`,
    );
    const costs = (await (await request('/couts')).json()) as CostsResponse;
    expect(costs.today.weighted).toBe(105_010);
    expect(costs.removed).toEqual([]);

    // Removed, Front still counts today, once, under « removed »; the total does not move.
    await demo.remove(front.id);
    const after = (await (await request('/couts')).json()) as CostsResponse;
    expect(after.projects.find((p) => p.id === 'demo')!.agents).toEqual([]);
    expect(after.removed).toMatchObject([
      { name: 'Front', role: 'Développeur front', today: { turns: 1, weighted: 105_010 } },
    ]);
    expect(after.today.weighted).toBe(105_010);
    // Back under the same name, it shares the conversation: counted once, as a living agent.
    const back = await demo.create({ name: 'Front', role: 'dev-front', command: ai() });
    const again = (await (await request('/couts')).json()) as CostsResponse;
    expect(again.removed).toEqual([]);
    expect(
      again.projects.find((p) => p.id === 'demo')!.agents.find((a) => a.id === back.id),
    ).toMatchObject({
      today: { turns: 1, weighted: 105_010 },
    });
    expect(again.today.weighted).toBe(105_010);
  }, 30_000);

  it('serves the files of a built version of its project, without cookie, another tab in front', async () => {
    await startHost();
    await serve();
    const demo = host.get('demo')!;
    const alice = await demo.create({ name: 'Alice' });
    const dir = demo.lastGoodDir(alice.id)!;
    await fs.mkdir(path.join(dir, 'assets'), { recursive: true });
    await fs.writeFile(path.join(dir, 'index.html'), '<script src="./assets/a.js"></script>');
    await fs.writeFile(path.join(dir, 'assets/a.js'), 'ok()');
    await host.openDirection({ select: true });
    expect(host.activeId).toBe('direction');
    const { port } = app!.server.address() as AddressInfo;
    const get = (address: string) => fetch(`http://127.0.0.1:${port}${address}`);
    const page = await get(`/preview/~demo/${alice.id}`);
    expect(page.url).toMatch(new RegExp(`/preview/~demo/${alice.id}/$`));
    expect(page.status).toBe(200);
    // What the sandboxed frame asks for next, from the address of the page only.
    const script = await get(new URL('./assets/a.js', page.url).pathname);
    expect(script.status).toBe(200);
    expect(await script.text()).toBe('ok()');
    expect((await get(`/preview/~ferme/${alice.id}/`)).status).toBe(404);
  }, 60_000);

  it('follows the tokens, changes models in batch, empties a context and reports', async () => {
    await startHost();
    const request = await serve();
    await request('/direction', { method: 'POST' });
    await host.ready;
    const direction = host.get('direction')!;
    const director = await direction.create({ name: 'Dir', role: 'directeur', command: ai() });
    const finance = await direction.create({
      name: 'Finances',
      role: 'directeur-financier',
      command: ai(),
    });
    await until(() =>
      output(finance.terminalId!).includes('reçu : [Polyagent] Tu es Directeur financier'),
    );
    expect(finance.task).toContain('consommation');
    const demo = host.get('demo')!;
    const chef = await demo.create({ name: 'Chef', role: 'chef-de-projet', command: ai() });
    const front = await demo.create({ name: 'Front', role: 'dev-front', command: ai() });
    await until(() => output(front.terminalId!).includes('reçu : [Polyagent] Tu es Développeur'));

    // Front's Claude Code conversation: one answer that reread a long context.
    const dir = conversationDir(path.join(tmp, 'claude'), front.worktreePath);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, 'session.jsonl'),
      `${answerLine('m1', new Date().toISOString(), { input: 10, read: 1_000_000, output: 1000 })}\n`,
    );
    const costs = (await (await request('/couts')).json()) as CostsResponse;
    expect(costs.projects[0]).toMatchObject({ id: 'direction', direction: true });
    const agents = costs.projects.find((p) => p.id === 'demo')!.agents;
    expect(agents.find((a) => a.id === front.id)).toMatchObject({
      measured: true,
      context: 1_000_010,
      today: { turns: 1, weighted: 105_010 },
    });
    expect(agents.find((a) => a.id === chef.id)).toMatchObject({ measured: false, ai: 'node' });
    expect(costs.today.weighted).toBe(105_010);

    // The budget: past it, the directeur financier is told, once a day.
    const put = (parJour: unknown) =>
      request('/couts/budget', { method: 'PUT', body: JSON.stringify({ parJour }) });
    expect((await put(-3)).status).toBe(400);
    expect(((await (await put(0.1)).json()) as CostsResponse).budget).toBe(0.1);
    expect(await host.checkBudget()).toBe(true);
    await until(() =>
      output(finance.terminalId!).includes(
        'reçu : [Polyagent · Coûts] Budget du jour dépassé : 0.1 M sur 0.1 M jetons pondérés. Plus gros : Front (Projet de démo) 0.1 M',
      ),
    );
    expect(await host.checkBudget()).toBe(false);

    const { mcp, call, tool } = mcpTools(finance.id, 'couts');
    try {
      const listed = await call('tools/list');
      expect(listed.result.tools!.map((t) => t.name)).toEqual([
        'projets',
        'lire_idee',
        'ecrire_etude',
        'consommation',
        'changer_modeles',
        'vider_contexte',
        'message_chef',
        'rendre_compte',
      ]);
      const seen = await tool('consommation');
      expect(seen).toContain('sur un budget de 0.1 M');
      expect(seen).toContain(`Front (${front.id}, Développeur front) : sonnet ·`);
      expect(seen).toContain(`Chef (${chef.id}, Chef de projet) : node, non mesuré`);

      expect(
        await tool('changer_modeles', { modele: 'haiku', projet: 'demo', role: 'dev-front' }),
      ).toBe('1 agent(s) passé(s) sur haiku :\n- Front (demo) : au prochain lancement');
      expect(demo.get(front.id)).toMatchObject({ model: 'haiku' });
      expect(demo.get(front.id)!.command).toContain('--model haiku');
      expect(await tool('changer_modeles', { modele: 'a b' })).toContain('Nom de modèle invalide');

      // Front's context emptied for its next task, after its handoff.
      expect(
        await tool('vider_contexte', { projet: 'demo', agent: 'Front', tache: 'Ajoute le pied' }),
      ).toContain('Front écrit sa passation');
      await until(() =>
        output(front.terminalId!).includes('reçu : [Polyagent] Ton contexte va être vidé'),
      );
      await fs.writeFile(
        path.join(front.worktreePath, '.polyagent/passation.md'),
        'Page Contact faite, branche agent/front.\n',
      );
      await until(() => output(front.terminalId!).includes('reçu : /clear'));
      await until(
        () => output(front.terminalId!).split('reçu : [Polyagent] Tu es Développeur').length > 2,
      );
      expect(output(front.terminalId!)).toContain('fais ta tâche : Ajoute le pied');
      const file = await fs.readFile(path.join(front.worktreePath, '.polyagent/agent.md'), 'utf8');
      expect(file).toContain('## Ta tâche\n\nAjoute le pied');
      expect(file).toContain('Page Contact faite, branche agent/front.');
      expect(file).toContain('## Comment Polyagent travaille');
      expect(demo.get(front.id)).toMatchObject({ resets: 1, task: 'Ajoute le pied' });

      // It reports to the directeur.
      expect(await tool('rendre_compte', { texte: 'Front vidé, 1 M économisé' })).toBe(
        'Compte rendu écrit dans le terminal du directeur.',
      );
      await until(() =>
        output(director.terminalId!).includes('reçu : [Directeur financier] Front vidé'),
      );
    } finally {
      mcp.kill();
    }

    // A chef resets its own agents; a member does not reset its chef.
    const reset = (target: string, agent: string) =>
      request(`/agents/${target}/reset`, {
        method: 'POST',
        body: JSON.stringify({ agent }),
        headers: { 'Content-Type': 'application/json', 'x-polyagent-projet': 'demo' },
      });
    expect((await reset(chef.id, front.id)).status).toBe(403);

    // A new task on a step of another team is refused, whoever asks.
    const headers = { 'Content-Type': 'application/json', 'x-polyagent-projet': 'demo' };
    const plan = await request('/plan', {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        objective: 'Page contact',
        agent: chef.id,
        steps: [
          { id: 'maquettes', title: 'Maquettes', team: 'design' },
          { id: 'contact', title: 'Page contact', team: 'dev' },
        ],
      }),
    });
    expect(plan.status).toBe(200);
    const toStep = (step: string) =>
      request(`/agents/${front.id}/reset`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ task: 'Fais les maquettes', step, agent: chef.id }),
      });
    const other = await toStep('maquettes');
    expect(other.status).toBe(409);
    expect(((await other.json()) as { error: string }).error).toContain('équipe design');
    expect((await toStep('inconnue')).status).toBe(400);
    expect(demo.get(front.id)!.step).toBeUndefined();

    // A step of its own team goes through, and the step line of agent.md follows.
    const asked = output(front.terminalId!).split('Ton contexte va être vidé').length;
    expect((await toStep('contact')).status).toBe(202);
    expect(demo.get(front.id)!.step).toBe('contact');
    await until(() => output(front.terminalId!).split('Ton contexte va être vidé').length > asked);
    await fs.writeFile(
      path.join(front.worktreePath, '.polyagent/passation.md'),
      'Maquettes lues.\n',
    );
    const sheet = path.join(front.worktreePath, '.polyagent/agent.md');
    await until(async () =>
      (await fs.readFile(sheet, 'utf8')).includes('Étape du plan : `contact`'),
    );
    const file = await fs.readFile(sheet, 'utf8');
    expect(file).toContain('Fais les maquettes');
    expect(file.match(/Étape du plan/g)).toHaveLength(1);

    // The next task on another card (ADR-0092): the board follows it there.
    const first = await demo.board.create({ title: 'Page contact', column: 'todo' });
    const second = await demo.board.create({ title: 'Pied de page', column: 'todo' });
    await demo.board.attachAgent(first.id, front.id);
    await demo.board.advance(first.id, 'validation');
    const toCard = (card?: string) =>
      request(`/agents/${front.id}/reset`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ task: 'Fais le pied de page', card, agent: chef.id }),
      });
    let answer = await toCard();
    // The reset before may still be ending.
    await until(async () => {
      if ((await answer.clone().text()).includes('se vide déjà')) answer = await toCard();
      return !(await answer.clone().text()).includes('se vide déjà');
    });
    expect(answer.status).toBe(409);
    expect(((await answer.json()) as { error: string }).error).toContain(
      `Cartes à faire : ${second.id} « Pied de page »`,
    );
    expect((await toCard('inconnue')).status).toBe(404);
    const before = output(front.terminalId!).split('Ton contexte va être vidé').length;
    expect((await toCard(second.id)).status).toBe(202);
    await until(() => output(front.terminalId!).split('Ton contexte va être vidé').length > before);
    await fs.writeFile(path.join(front.worktreePath, '.polyagent/passation.md'), 'Page faite.\n');
    await until(async () => (await demo.board.card(second.id))!.agents.includes(front.id));
    expect(demo.get(front.id)!.card).toMatchObject({ id: second.id });
    // Its earlier merge or build does not finish the new card, and the first one stays in place.
    expect((await demo.board.card(second.id))!.column).not.toBe('validation');
    expect((await demo.board.card(first.id))!.column).toBe('validation');
  }, 90_000);
});

describe('saving terminals under the limit (ADR-0031)', () => {
  const AI = `node "${FAKE_AI}"`;
  const output = (terminalId: string) => {
    let text = '';
    terminals.attach(
      terminalId,
      (data) => (text += data),
      () => {},
    )?.();
    return text;
  };
  const awake = (id: string) => {
    const agent = host.orchestrator.get(id);
    return Boolean(agent?.terminalId) && !agent?.sleep && agent?.starting === undefined;
  };

  it('puts the agent idle the longest to sleep for a new one, and wakes it for a message', async () => {
    await startHost({ freeIdleMs: 0 });
    const request = await serve();
    terminals.setMaxTerminals(2);
    const alice = await host.orchestrator.create({ name: 'Alice', command: AI });
    await until(() => awake(alice.id));
    const bob = await host.orchestrator.create({ name: 'Bob', command: AI });
    await until(() => awake(bob.id) && host.orchestrator.get(bob.id)!.activity.state === 'idle');

    // At the limit, a new agent opens anyway: Alice, idle the longest, gives her terminal.
    const chloe = await host.orchestrator.create({ name: 'Chloé', command: AI });
    expect(chloe.terminalId).toBeDefined();
    expect(host.orchestrator.get(alice.id)).toMatchObject({
      sleep: 'veille',
      terminalId: undefined,
    });
    expect(terminals.limit()).toEqual({ active: 2, max: 2 });

    // A message wakes her: her AI starts again and reads it, Bob sleeps in her place.
    await until(() => host.orchestrator.get(chloe.id)!.activity.state === 'idle');
    const sent = await request(`/agents/${alice.id}/message`, {
      method: 'POST',
      body: JSON.stringify({ text: 'Tu es là ?' }),
    });
    expect(sent.status).toBe(200);
    expect(host.orchestrator.get(alice.id)?.sleep).toBeUndefined();
    expect(host.orchestrator.get(bob.id)?.sleep).toBe('veille');
    const terminal = host.orchestrator.get(alice.id)!.terminalId!;
    await until(() => output(terminal).includes('reçu : Tu es là ?'));
    const history = await (await request(`/agents/${alice.id}/history`)).json();
    expect(JSON.stringify(history)).toContain('Mis en veille');
    expect(JSON.stringify(history)).toContain('Réveillé');

    // The button of the pane does the same, without a message.
    expect((await request(`/agents/${bob.id}/reveil`, { method: 'POST' })).status).toBe(200);
    expect(awake(bob.id)).toBe(true);
  });

  it('never puts a chef to sleep: a new agent waits for a terminal, then starts by itself', async () => {
    await startHost({ freeIdleMs: 0 });
    const request = await serve();
    terminals.setMaxTerminals(1);
    const chef = await host.orchestrator.create(
      { name: 'Chef', role: 'chef-de-projet', task: 'Une page contact', command: AI },
      { wait: false },
    );
    await until(() => awake(chef.id));
    const dev = await host.orchestrator.create({ name: 'Dev', command: AI }, { wait: false });
    await until(() => host.orchestrator.get(dev.id)?.sleep === 'attente');
    expect(host.orchestrator.get(chef.id)?.sleep).toBeUndefined();
    const refused = await request(`/agents/${dev.id}/message`, {
      method: 'POST',
      body: JSON.stringify({ text: 'Bonjour' }),
    });
    // Not refused: the message is kept, the sender is told, and it is typed once dev wakes.
    expect(refused.status).toBe(200);
    expect(((await refused.json()) as { held: string }).held).toMatch(
      /attend un terminal libre.*Réglages > Projet.*remis/,
    );

    // A place frees up (here the limit goes up): the agent of the queue starts.
    await request('/settings/terminaux', { method: 'PUT', body: JSON.stringify({ max: 2 }) });
    await until(() => awake(dev.id));
    expect(host.orchestrator.get(dev.id)?.terminalId).toBeDefined();
    await until(() => output(host.orchestrator.get(dev.id)!.terminalId!).includes('Bonjour'));
  });

  it('puts to sleep the idle agents of a tab in the background, not its chef', async () => {
    const monProjet = await webRepo('mon_projet');
    await startHost({ freeIdleMs: 0 });
    const demo = host.orchestrator;
    const chef = await demo.create(
      { name: 'Chef', role: 'chef-de-projet', task: 'Une page contact', command: AI },
      { wait: false },
    );
    const dev = await demo.create({ name: 'Dev', command: AI });
    await until(() => awake(chef.id) && awake(dev.id));
    await host.open(monProjet, { keep: true });
    await host.ready;
    expect(host.activeId).toBe('mon_projet');

    await host.sleepIdle(0);
    expect(demo.get(dev.id)?.sleep).toBe('veille');
    expect(demo.get(chef.id)?.sleep).toBeUndefined();
    expect(terminals.list().map((t) => t.id)).toEqual([demo.get(chef.id)!.terminalId]);
  }, 30_000);

  it('keeps awake an agent whose AI still runs a command, and tells its chef of a long one (ADR-0041)', async () => {
    await startHost({ freeIdleMs: 0, commandNoticeMs: 0 });
    const demo = host.orchestrator;
    const chef = await demo.create(
      { name: 'Chef', role: 'chef-de-projet', task: 'Une page contact', command: AI },
      { wait: false },
    );
    const dev = await demo.create({ name: 'Dev', command: AI });
    await until(() => awake(chef.id) && awake(dev.id));
    await until(() => demo.get(dev.id)!.activity.state === 'idle');
    await until(() => demo.get(chef.id)!.activity.state === 'idle');
    const devTerminal = demo.get(dev.id)!.terminalId!;
    // Dev's AI started its tests and waits for them, without a word in its terminal.
    const running = vi
      .spyOn(terminals, 'commands')
      .mockImplementation(async (id) => (id === devTerminal ? ['java'] : []));

    await host.sleepIdle(0);
    expect(demo.get(dev.id)?.sleep).toBeUndefined();
    expect(demo.get(dev.id)?.terminalId).toBe(devTerminal);
    // Nor does it give its terminal to a new agent at the limit.
    expect(demo.sleepCandidate(0)).toBeUndefined();
    await until(() =>
      output(demo.get(chef.id)!.terminalId!).includes('Dev : une commande tourne depuis'),
    );
    expect(JSON.stringify(await demo.history(dev.id))).toContain('Commande en cours depuis');

    // The command ended: Dev goes to sleep like any agent at rest.
    running.mockResolvedValue([]);
    await host.sleepIdle(0);
    expect(demo.get(dev.id)?.sleep).toBe('veille');
    running.mockRestore();
  }, 30_000);

  it('says so when a forced sleep cuts a command, to the chef and to the agent at its wake (ADR-0041)', async () => {
    await startHost({ freeIdleMs: 0 });
    const request = await serve();
    const demo = host.orchestrator;
    const chef = await demo.create(
      { name: 'Chef', role: 'chef-de-projet', task: 'Une page contact', command: AI },
      { wait: false },
    );
    const dev = await demo.create({ name: 'Dev', command: AI });
    await until(() => awake(chef.id) && awake(dev.id));
    await until(() => demo.get(chef.id)!.activity.state === 'idle');
    const devTerminal = demo.get(dev.id)!.terminalId!;
    const running = vi
      .spyOn(terminals, 'commands')
      .mockImplementation(async (id) => (id === devTerminal ? ['bash.exe', 'bash.exe'] : []));

    expect((await request(`/agents/${dev.id}/veille`, { method: 'POST' })).status).toBe(200);
    running.mockRestore();
    expect(demo.get(dev.id)?.sleep).toBe('veille');
    expect(JSON.stringify(await demo.history(dev.id))).toContain(
      'Commande interrompue par la veille : bash.exe',
    );
    await until(() =>
      output(demo.get(chef.id)!.terminalId!).includes(
        'La mise en veille de Dev a interrompu une commande en cours (bash.exe)',
      ),
    );

    expect((await request(`/agents/${dev.id}/reveil`, { method: 'POST' })).status).toBe(200);
    await until(() =>
      output(demo.get(dev.id)!.terminalId!).includes(
        'reçu : [Polyagent] Commande interrompue par la veille : bash.exe. Relance-la si besoin.',
      ),
    );
  }, 30_000);
});

describe('guided setup and project creation (ADR-0074)', () => {
  it('remembers the installation across restarts, including a skipped setup', async () => {
    await startHost({ welcome: true });
    expect(host.accueil().firstRun).toBe(true);
    await settings.fillAis([]);
    const saved = new Settings(settings.file);
    await saved.load();
    expect(saved.firstRun).toBe(true);
    const request = await serve();
    const finish = (data: object) =>
      request('/settings/installation', { method: 'PUT', body: JSON.stringify(data) });
    expect((await finish({ folder: 'relatif' })).status).toBe(400);
    expect((await finish({ tracking: 'jira' })).status).toBe(400);
    expect((await finish({})).ok).toBe(true);
    await saved.load();
    expect(saved.firstRun).toBe(false);
    const folder = path.join(tmp, 'travail');
    expect((await finish({ folder, tracking: 'libre', voiceDirector: false })).ok).toBe(true);
    await saved.load();
    expect(saved.folder).toBe(folder);
    expect(saved.tracking).toBe('libre');
    expect(host.info().voice.director).toBe(false);
    expect(host.projects()).toEqual([]);
    expect(terminals.list()).toEqual([]);
    const legacy = new Settings(path.join(tmp, 'legacy.json'));
    await fs.writeFile(legacy.file, '{}');
    await legacy.load();
    expect(legacy.firstRun).toBe(false);
  });

  it('validates choices before creating a repository, remembers the brief and starts no agent by default', async () => {
    await startHost({ welcome: true });
    const folder = path.join(tmp, 'atelier');
    await settings.finishInstallation({ folder, tracking: 'kanban' });
    const request = await serve();
    const form = {
      name: 'fleurs',
      template: 'vide',
      teams: ['dev', 'design'],
      tracking: 'libre',
      description: 'Réserver un atelier',
    };
    const create = (patch: object) =>
      request('/project/guide', { method: 'POST', body: JSON.stringify({ ...form, ...patch }) });
    for (const patch of [
      { teams: [] },
      { teams: ['inconnue'] },
      { tracking: 'jira' },
      { tracking: 'autre' },
      { description: ' ' },
    ]) {
      expect((await create(patch)).status).toBe(400);
    }
    await expect(fs.access(path.join(folder, 'fleurs'))).rejects.toThrow();
    const response = await create({});
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: 'fleurs' });
    expect(await host.orchestrator.setup()).toMatchObject({
      selected: form.teams,
      toPrepare: false,
    });
    expect(await host.orchestrator.memory.read('projet.md')).toContain(
      'Pilotage par le tableau : non',
    );
    expect(await simpleGit(path.join(folder, 'fleurs')).show(['HEAD:docs/idee.md'])).toContain(
      form.description,
    );
    // The documentation of every new project, in its first commit (ADR-0075).
    const files = await simpleGit(path.join(folder, 'fleurs')).raw(['ls-files']);
    for (const file of ['CHANGELOG.md', 'spec.md', 'adr/README.md', 'roadmap.md', 'runbook.md'])
      expect(files).toContain(file);
    const kept = path.join(tmp, 'data', 'depots', 'fleurs', 'state', 'lancement.json');
    expect(await fs.readFile(kept, 'utf8')).toContain('La première étape du plan complète');
    expect(terminals.list()).toEqual([]);
    expect((await create({})).status).toBe(409);
  }, 20000);

  it('keeps the original whiteboard notes and study and attaches the idea to the new tab', async () => {
    await startHost({ welcome: true });
    const idea = await host.ideas.addIdea({ title: 'Lecture partagée' });
    await host.ideas.addNote({ idea: idea.id, text: 'Un avis par chapitre' });
    await host.ideas.askStudy(idea.id, false);
    await host.ideas.writeStudy(idea.id, 'critique', { text: 'Tester à deux', by: 'Critique' });
    const result = await host.guidedProject({
      name: 'lecture',
      template: 'vide',
      description: 'Sur tablette',
      ideaId: idea.id,
      tracking: 'kanban',
      teams: ['dev'],
      startChef: false,
    });
    expect(result.warning).toBeUndefined();
    const doc = await fs.readFile(path.join(tmp, 'projets', 'lecture', 'docs', 'idee.md'), 'utf8');
    for (const part of ['Un avis par chapitre', 'Tester à deux', 'Sur tablette'])
      expect(doc).toContain(part);
    expect(await host.ideas.idea(idea.id)).toMatchObject({
      status: 'lancee',
      decision: { project: { id: result.id } },
    });
    expect(await host.orchestrator.memory.read('projet.md')).toContain('Kanban intégré');
    // With a board, its chef proposes several cards at once, the documentation first (ADR-0075).
    const kept = path.join(tmp, 'data', 'depots', 'lecture', 'state', 'lancement.json');
    const { task } = JSON.parse(await fs.readFile(kept, 'utf8')) as { task: string };
    expect(task).toContain('propose avec proposer_decoupage plusieurs cartes et un premier sprint');
    expect(task).toContain('docs/spec.md');
    expect(terminals.list()).toEqual([]);
  }, 20000);

  it('only launches on explicit request, after the team and the chosen AI have been applied', async () => {
    await startHost({ welcome: true });
    const form = {
      name: 'atelier',
      template: 'vide' as const,
      description: 'Créer un atelier',
      teams: ['dev'],
      tracking: 'kanban' as const,
      startChef: true,
      ai: 'claude',
    };
    await settings.fillAis([]);
    await expect(host.guidedProject(form)).rejects.toThrow('IA disponible');
    expect(host.projects()).toEqual([]);
    await settings.addAi({ kind: 'claude', access: 'abonnement' });
    const mine = await host.myAis();
    vi.spyOn(host, 'myAis').mockResolvedValue({
      ...mine,
      ais: mine.ais.map((a) => ({ ...a, ready: true })),
    });
    const start = vi.spyOn(host, 'startChef').mockImplementation(async (id) => {
      const of = host.get(id)!;
      expect((await of.setup()).selected).toEqual(['dev']);
      expect((await of.aiRestriction()).restriction.projet).toEqual(['claude']);
      return { id: 'chef', task: 'Lis docs/idee.md' } as AgentInfo;
    });
    const director = host.directeur.bind(host);
    const ensureDirector = vi
      .spyOn(host, 'directeur')
      .mockImplementation(() => director(`node "${FAKE_AI}"`));
    expect(await host.guidedProject(form)).toEqual({ id: 'atelier' });
    expect(start).toHaveBeenCalledExactlyOnceWith('atelier');
    expect(ensureDirector).toHaveBeenCalledOnce();
    expect(host.activeId).toBe('atelier');
    expect(host.get('direction')!.list()).toMatchObject([{ role: { id: 'directeur' } }]);
  }, 20000);

  it('wakes the existing director when launching later, keeping the project in front', async () => {
    const command = `node "${FAKE_AI}"`;
    await startHost({ welcome: true });
    const output = (terminalId: string) => {
      let text = '';
      terminals.attach(
        terminalId,
        (data) => (text += data),
        () => {},
      )?.();
      return text;
    };
    // The test CLI prints a banner. No Windows process enumeration is needed to detect it.
    vi.spyOn(terminals, 'isBusy').mockImplementation(async (terminalId) =>
      output(terminalId).includes('IA de test'),
    );
    const first = await host.directeur(command);
    const direction = host.get(first.project)!;
    const director = () => direction.get(first.agent.id)!;
    await until(() => Boolean(director().terminalId) && !director().starting);
    await direction.sleep(first.agent.id);
    expect(director().sleep).toBe('veille');
    const { id } = await host.guidedProject({
      name: 'jardin',
      template: 'vide',
      description: 'Dessiner un jardin',
      teams: ['dev'],
      tracking: 'libre',
      startChef: false,
    });
    expect(director().sleep).toBe('veille');
    const start = host.startChef.bind(host);
    vi.spyOn(host, 'startChef').mockImplementation((project) => start(project, undefined, command));
    const request = await serve();
    const launch = () =>
      request('/project/guide/lancer', { method: 'POST', body: JSON.stringify({ id }) });
    expect(await (await launch()).json()).toEqual({ id });
    expect(host.activeId).toBe(id);
    expect(host.get(id)!.list()).toMatchObject([{ role: { id: 'chef-de-projet' } }]);
    expect(direction.list()).toHaveLength(1);
    await until(() => !director().sleep && Boolean(director().terminalId));
    expect(director().terminalId).toBeTruthy();
    await until(() => output(director().terminalId!).includes('Le projet jardin'), 25000);
    expect((await launch()).status).toBe(409);
    expect(terminals.list().filter((t) => !t.exited)).toHaveLength(2);
  }, 45000);

  it('checks Jira before replacing the previous account, then follows the chosen project', async () => {
    await startHost({ welcome: true });
    const request = await serve();
    const jira = http.createServer((req, res) => {
      if (!req.headers.authorization?.includes('bon-jeton')) {
        res.writeHead(401);
        res.end('{}');
        return;
      }
      const body = req.url?.endsWith('/myself')
        ? { displayName: 'Alex' }
        : req.url?.endsWith('/project')
          ? [{ key: 'WEB', name: 'Site' }]
          : { issues: [] };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    });
    await new Promise<void>((r) => jira.listen(0, '127.0.0.1', r));
    try {
      const site = 'http://127.0.0.1:' + (jira.address() as AddressInfo).port;
      const connect = (token: string) =>
        request('/jira/tester', {
          method: 'POST',
          body: JSON.stringify({ connect: { site, token } }),
        });
      const connected = await connect('bon-jeton');
      expect(await connected.json()).toMatchObject({ projects: [{ key: 'WEB' }] });
      expect((await connect('invalide')).ok).toBe(false);
      expect(settings.jiraAccess?.token).toBe('bon-jeton');
      const result = await host.guidedProject({
        name: 'site',
        template: 'vide',
        teams: ['dev'],
        tracking: 'jira',
        jira: 'WEB',
        startChef: false,
        description: 'Site vitrine',
      });
      expect(result.warning).toBeUndefined();
      expect((await host.orchestrator.setup()).jira.project).toBe('WEB');
      expect(await host.orchestrator.memory.read('projet.md')).toContain('Jira WEB');
    } finally {
      jira.close();
    }
  }, 20000);
});

describe('the welcome screen (ADR-0060)', () => {
  const AI = `node "${FAKE_AI}"`;
  const awake = (id: string) => {
    const agent = host.orchestrator.get(id);
    return Boolean(agent?.terminalId) && !agent?.sleep && agent?.starting === undefined;
  };
  const restart = async () => {
    await host.close();
    terminals.killAll();
    await startHost({ welcome: true });
  };

  it('opens nothing at start, then the project chosen, with the agents asked for', async () => {
    const monProjet = await webRepo('mon_projet');
    await startHost();
    await host.open(monProjet);
    await host.ready;
    const chef = await host.orchestrator.create(
      { name: 'Chef', role: 'chef-de-projet', task: 'Une page contact', command: AI },
      { wait: false },
    );
    const dev = await host.orchestrator.create({ name: 'Dev', command: AI });
    await until(() => awake(chef.id) && awake(dev.id));

    // Nothing runs before the person chooses.
    await restart();
    expect(host.projects()).toEqual([]);
    expect(terminals.list()).toEqual([]);
    expect(host.accueil()).toMatchObject({ ouvert: false, session: [monProjet], direction: false });
    await expect(host.reprendre({ relance: 'peut-être' as never })).rejects.toThrow(
      'Relance inconnue',
    );

    // Only the chefs: the others wait asleep, their branch kept.
    await host.reprendre({ relance: 'chefs' });
    await host.ready;
    expect(host.info().project.path).toBe(monProjet);
    await until(() => awake(chef.id));
    expect(host.orchestrator.get(dev.id)?.sleep).toBe('veille');
    expect(terminals.list().map((t) => t.id)).toEqual([host.orchestrator.get(chef.id)!.terminalId]);
    expect(settings.open).toEqual([monProjet]);

    // None: every agent asleep, no terminal.
    await restart();
    await host.reprendre({ projets: [monProjet], relance: 'aucun' });
    await host.ready;
    expect(host.orchestrator.list().map((a) => a.sleep)).toEqual(['veille', 'veille']);
    expect(terminals.list()).toEqual([]);

    // All of them, as before the welcome screen.
    await restart();
    await host.reprendre({ projets: [monProjet], relance: 'tous' });
    await host.ready;
    await until(() => awake(chef.id) && awake(dev.id));
  }, 60_000);

  it('opens the demo project, and a project given at start at once', async () => {
    const monProjet = await webRepo('mon_projet');
    await startHost({ welcome: true });
    expect(host.accueil().session).toEqual([]);
    await host.reprendre({ projets: [''], relance: 'chefs' });
    expect(host.info().project.demo).toBe(true);
    await host.close();
    terminals.killAll();

    await startHost({ welcome: true, project: monProjet });
    expect(host.info().project).toMatchObject({ path: monProjet, fromEnv: true });
  }, 30_000);

  it('opens the Direction tab alone, in front and without any agent created (ADR-0062)', async () => {
    await startHost({ welcome: true });
    await host.reprendre({ direction: true, relance: 'aucun' });
    expect(host.info().project).toMatchObject({ id: 'direction' });
    expect(host.projects().map((p) => p.id)).toEqual(['direction']);
    expect(host.orchestrator.list()).toEqual([]);
  }, 30_000);

  it('starts only the directeur again in the Direction tab, its colleagues asleep (ADR-0063)', async () => {
    await startHost({ welcome: true });
    await host.reprendre({ direction: true, relance: 'aucun' });
    await host.ready;
    const directeur = await host.orchestrator.create(
      { name: 'Directeur', role: 'directeur', command: AI },
      { wait: false },
    );
    const nono = await host.orchestrator.create(
      { name: 'Nono', role: 'directeur-financier', command: AI },
      { wait: false },
    );
    await until(() => awake(directeur.id) && awake(nono.id));

    // Even when every agent is asked to start again.
    await restart();
    await host.reprendre({ direction: true, relance: 'tous' });
    await host.ready;
    await until(() => awake(directeur.id));
    expect(host.orchestrator.get(nono.id)?.sleep).toBe('veille');
    expect(terminals.list().map((t) => t.id)).toEqual([
      host.orchestrator.get(directeur.id)!.terminalId,
    ]);

    // A line written to it wakes it.
    await host.orchestrator.message(nono.id, 'Bonjour');
    await until(() => awake(nono.id));
  }, 30_000);
});

describe('cloning and creating a project', () => {
  it('clones a repository next to the others and opens it', async () => {
    const origin = path.join(tmp, 'origin.git');
    await makeRepo(path.join(tmp, 'source'), { 'README.md': '# Source\n' });
    await simpleGit(tmp).raw(['clone', '--bare', path.join(tmp, 'source'), origin]);
    await startHost();

    await expect(host.clone({ url: 'https://moi:jeton@github.com/moi/x.git' })).rejects.toThrow(
      /Ne mettez pas de jeton/,
    );
    await expect(host.clone({ url: 'pas une adresse' })).rejects.toThrow(/Adresse de dépôt/);

    const cloned = await host.clone({ url: origin });
    const dest = path.join(tmp, 'projets', 'origin');
    expect(cloned.project).toMatchObject({ path: dest, name: 'origin' });
    await host.ready;
    expect(host.orchestrator.project).toMatchObject({ status: 'ready', webApp: false });
    expect(await host.workspace.remoteUrl()).toBe(origin);
    await expect(host.clone({ url: origin })).rejects.toThrow(/existe déjà/);
  });

  it('creates a web project or an empty one, with its first commit and its remote', async () => {
    await startHost();
    const web = await host.create({
      name: 'Mon-site',
      template: 'web',
      remote: 'https://github.com/moi/mon-site.git',
    });
    const dir = path.join(tmp, 'projets', 'Mon-site');
    expect(web.project.path).toBe(dir);
    await host.ready;
    expect(host.orchestrator.project).toMatchObject({ status: 'ready', webApp: true });
    expect(JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf8')).name).toBe(
      'mon-site',
    );
    const git = simpleGit(dir);
    expect((await git.raw(['log', '--format=%s'])).trim()).toBe('Projet initial');
    expect((await git.raw(['remote', 'get-url', 'origin'])).trim()).toBe(
      'https://github.com/moi/mon-site.git',
    );

    await host.create({ name: 'notes', template: 'vide' });
    await host.ready;
    expect((await fs.readdir(path.join(tmp, 'projets', 'notes'))).sort()).toEqual([
      '.git',
      'CHANGELOG.md',
      'README.md',
      'docs',
    ]);
    expect(host.orchestrator.project.webApp).toBe(false);
    await expect(host.create({ name: '../x', template: 'vide' })).rejects.toThrow(
      /Nom de dossier invalide/,
    );
  });

  it('has the directeur ask what a new project is about, offering the Idées page (ADR-0063)', async () => {
    const AI = `node "${FAKE_AI}"`;
    const output = (terminalId: string) => {
      let text = '';
      terminals.attach(
        terminalId,
        (data) => (text += data),
        () => {},
      )?.();
      return text;
    };
    await startHost();
    await host.create({ name: 'vitrine', template: 'vide', keep: true, directeur: true }, {}, AI);
    const direction = host.get('direction')!;
    const directeur = direction.list().find((a) => a.role?.id === 'directeur')!;
    expect(directeur).toBeDefined();
    // Its colleagues are not created: it wakes them only when it needs them.
    expect(direction.list()).toHaveLength(1);
    await until(() =>
      output(direction.get(directeur.id)!.terminalId ?? '').includes('Demande-lui sur quoi'),
    );
    expect(output(direction.get(directeur.id)!.terminalId!)).toContain('page Idées');

    // Created without it (an API call, an idea launched): nobody is told.
    await host.create({ name: 'autre', template: 'vide', keep: true }, {}, AI);
    expect(direction.list()).toHaveLength(1);
  }, 60_000);

  it('starts a new project with the settings of a recent one, never its work (ADR-0061)', async () => {
    await startHost();
    const first = path.join(tmp, 'projets', 'notes');
    await host.create({ name: 'notes', template: 'vide' });
    await host.ready;
    const state = (folder: string) => path.join(tmp, 'data', 'depots', folder, 'state');
    await fs.writeFile(path.join(state('notes'), 'teams.json'), '{"selected":["dev"]}\n');
    await fs.writeFile(path.join(state('notes'), 'integration.json'), '{"enabled":true}\n');

    await expect(
      host.create({ name: 'autre', template: 'vide', reglagesDe: path.join(tmp, 'inconnu') }),
    ).rejects.toThrow(/Projet inconnu/);
    await host.create({ name: 'suite', template: 'vide', reglagesDe: first });
    await host.ready;
    expect(await fs.readFile(path.join(state('suite'), 'teams.json'), 'utf8')).toBe(
      '{"selected":["dev"]}\n',
    );
    expect(await fs.readFile(path.join(state('suite'), 'integration.json'), 'utf8')).toBe(
      '{"enabled":true}\n',
    );
    // No Jira link to copy: none given to the new one. Its repository is its own.
    await expect(fs.access(path.join(state('suite'), 'jira.json'))).rejects.toThrow();
    expect((await fs.readdir(path.join(tmp, 'projets', 'suite'))).sort()).toEqual([
      '.git',
      'CHANGELOG.md',
      'README.md',
      'docs',
    ]);
  });
});

describe('repositories the IDE could not open before', () => {
  it('opens a repository without any commit, without committing what is staged', async () => {
    const dir = path.join(tmp, 'projets', 'vide');
    await fs.mkdir(dir);
    const git = simpleGit(dir);
    await git.init(['-b', 'main']);
    await fs.writeFile(path.join(dir, 'brouillon.txt'), 'à moi\n');
    await git.add('brouillon.txt');
    await startHost();
    await host.open(dir);
    await host.ready;
    expect(host.orchestrator.project).toMatchObject({ status: 'ready', baseCommits: 1 });
    expect((await git.raw(['log', '--format=%s'])).trim()).toBe('Premier commit');
    // Still staged, not committed in the person's name.
    expect((await git.raw(['diff', '--cached', '--name-only'])).trim()).toBe('brouillon.txt');
    const agent = await host.orchestrator.create({ name: 'Zoé' });
    await fs.access(agent.worktreePath);
  });

  it('works on a repository without web app: nothing installed, built or previewed', async () => {
    const dir = await makeRepo(path.join(tmp, 'projets', 'docs'), { 'README.md': '# Docs\n' });
    // With installs on: a web app would get `npm install`, this one must not.
    await startHost({ project: dir, install: true });
    expect(host.orchestrator.project).toMatchObject({ status: 'ready', webApp: false });
    await expect(fs.access(path.join(dir, 'package-lock.json'))).rejects.toThrow();
    const agent = await host.orchestrator.create({ name: 'Rédacteur' });
    expect(host.orchestrator.get(agent.id)?.build).toMatchObject({
      status: 'success',
      skipped: true,
    });
    expect(host.orchestrator.get(agent.id)?.live.status).toBe('stopped');
  });
});

describe('following the creation of agents', () => {
  it('shows an agent being created, then its first build and its AI starting', async () => {
    await startHost();
    const pending: string[][] = [];
    const steps: (AgentInfo['starting'] | 'ready')[] = [];
    host.on('project', (p: ProjectState) => pending.push((p.creating ?? []).map((c) => c.name)));
    host.on('agent', (a: AgentInfo) => {
      const step = a.starting ?? 'ready';
      if (a.name === 'Testeur' && steps.at(-1) !== step) steps.push(step);
    });
    const agent = await host.orchestrator.create(
      { name: 'Testeur', role: 'testeur', command: `node "${FAKE_AI}"` },
      { wait: false },
    );
    expect(pending).toContainEqual(['Testeur']);
    expect(pending.at(-1)).toEqual([]);
    await until(() => host.orchestrator.get(agent.id)?.starting === undefined);
    expect(steps).toEqual(['build', 'ai', 'ready']);
  });

  it('starts the AI of a chef at once, without waiting for the first build', async () => {
    await startHost();
    let buildAtLaunch: string | undefined;
    const steps: (AgentInfo['starting'] | 'ready')[] = [];
    host.on('agent', (a: AgentInfo) => {
      const step = a.starting ?? 'ready';
      if (a.name !== 'Chef' || steps.at(-1) === step) return;
      steps.push(step);
      if (step === 'ai') buildAtLaunch ??= a.build.status;
    });
    const agent = await host.orchestrator.create(
      {
        name: 'Chef',
        role: 'chef-de-projet',
        task: 'Une page contact',
        command: `node "${FAKE_AI}"`,
      },
      { wait: false },
    );
    await until(() => host.orchestrator.get(agent.id)?.starting === undefined);
    expect(steps).toEqual(['ai', 'ready']);
    expect(buildAtLaunch).not.toBe('success');
    expect(host.orchestrator.get(agent.id)?.startError).toBeUndefined();
  });

  it('a chef de projet without objective is asked to read the documentation and propose', async () => {
    await startHost();
    const agent = await host.orchestrator.create(
      { name: 'Chef', role: 'chef-de-projet', fake: 'composant' },
      { wait: false },
    );
    expect(agent.task).toMatch(/^Aucun objectif donné : lis la documentation du projet/);
    const brief = await fs.readFile(
      path.join(agent.worktreePath, '.polyagent', 'agent.md'),
      'utf8',
    );
    expect(brief).toContain('Lis la documentation du projet');
    expect(brief).toContain('## Bien mener ton équipe');
    expect(brief).not.toContain('## Bien faire ton travail');
    expect(brief).toContain('## Ta tâche\n\nAucun objectif donné');
    // Another role without task still waits for its instructions.
    const other = await host.orchestrator.create({
      name: 'Test',
      role: 'testeur',
      fake: 'composant',
    });
    expect(other.task).toBe('');
    const member = await fs.readFile(
      path.join(other.worktreePath, '.polyagent', 'agent.md'),
      'utf8',
    );
    expect(member).toContain('## Bien faire ton travail');
    expect(member).toContain('Avant de dire « Terminé : », vérifie');
  });

  it('says when the AI did not start: the shell does not know it', async () => {
    await startHost();
    const agent = await host.orchestrator.create(
      { name: 'Testeur', role: 'testeur', command: 'polyagent-ia-introuvable' },
      { wait: false },
    );
    await until(() => host.orchestrator.get(agent.id)?.starting === undefined);
    expect(host.orchestrator.get(agent.id)?.startError).toMatch(
      /^polyagent-ia-introuvable n’a pas démarré/,
    );
  });
});

describe('the agile board through the API (ADR-0050)', () => {
  it('creates, moves and abandons cards, and refuses done before the merge', async () => {
    await startHost();
    const api = await serve();
    const created = await api('/tableau/cartes', {
      method: 'POST',
      body: JSON.stringify({ title: 'Page contact', criteria: ['Le formulaire envoie'] }),
    });
    expect(created.status).toBe(201);
    const card = (await created.json()) as { id: string; column: string };
    expect(card.column).toBe('backlog');

    const moved = await api(`/tableau/cartes/${card.id}/deplacer`, {
      method: 'POST',
      body: JSON.stringify({ colonne: 'doing' }),
    });
    expect(((await moved.json()) as { column: string }).column).toBe('doing');
    const done = await api(`/tableau/cartes/${card.id}/deplacer`, {
      method: 'POST',
      body: JSON.stringify({ colonne: 'done' }),
    });
    expect(done.status).toBe(409);
    expect(((await done.json()) as { error: string }).error).toMatch(/après la fusion/);

    const checked = await api(`/tableau/cartes/${card.id}/criteres/k1`, {
      method: 'POST',
      body: JSON.stringify({ coche: true }),
    });
    expect(checked.status).toBe(200);
    expect((await api('/tableau/cartes/inconnue', { method: 'PATCH', body: '{}' })).status).toBe(
      404,
    );
    expect((await api(`/tableau/cartes/${card.id}/abandonner`, { method: 'POST' })).status).toBe(
      200,
    );
    const state = (await (await api('/tableau')).json()) as { cards: unknown[] };
    expect(state.cards).toEqual([]);
  });

  it('starts a card only with a chef de projet, and lets only it change the board', async () => {
    await startHost();
    const api = await serve();
    const created = await api('/tableau/cartes', {
      method: 'POST',
      body: JSON.stringify({ title: 'Devis' }),
    });
    const { id } = (await created.json()) as { id: string };
    const started = await api(`/tableau/cartes/${id}/demarrer`, { method: 'POST' });
    expect(started.status).toBe(409);
    expect(((await started.json()) as { error: string }).error).toMatch(/chef de projet/);
    // An agent named by the tools must exist and lead the project.
    const byAgent = await api('/tableau/cartes', {
      method: 'POST',
      body: JSON.stringify({ title: 'X', agent: 'inconnu' }),
    });
    expect(byAgent.status).toBe(404);
  });
});
