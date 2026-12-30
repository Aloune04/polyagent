import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  finishedAgents,
  stepAttention,
  stepStatus,
  type AgentInfo,
  type PlanStep,
  type ProjectState,
} from '@multi-ide/shared';
import { Orchestrator, agentAttention } from '../src/agents.js';
import { createApp, type App } from '../src/app.js';
import { TerminalManager } from '../src/terminals.js';
import { WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));
const FAKE_AI = fileURLToPath(new URL('./fixtures-ai.mjs', import.meta.url));
const MCP = fileURLToPath(new URL('../mcp/polyagent-mcp.mjs', import.meta.url));
const ai = `node "${FAKE_AI}"`;

let root: string;
let terminals: TerminalManager;
let orchestrator: Orchestrator;
let app: App | undefined;
let servers: ChildProcessWithoutNullStreams[] = [];

async function start() {
  terminals = new TerminalManager({ shell: 'bash' });
  const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
  orchestrator = new Orchestrator(workspace, terminals, {
    buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
    watch: false,
    quietMs: 300,
    readyTimeoutMs: 15_000,
  });
  await orchestrator.init();
  expect(orchestrator.project.status).toBe('ready');
}

async function stop() {
  await orchestrator?.close();
  terminals?.killAll();
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-'));
});

afterEach(async () => {
  for (const server of servers) server.kill();
  servers = [];
  await app?.close();
  app = undefined;
  await stop();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('the validated plan', () => {
  it('checks the plan, keeps it, shares it and gives each agent its step', async () => {
    await start();
    await expect(orchestrator.setPlan({ objective: ' ', steps: [] })).rejects.toThrow(
      'Il faut l’objectif du plan',
    );
    await expect(
      orchestrator.setPlan({ objective: 'x', steps: [{ title: 'a', dependsOn: ['zz'] }] }),
    ).rejects.toThrow('L’étape e1 dépend d’étapes inconnues : zz');
    await expect(
      orchestrator.setPlan({ objective: 'x', steps: [{ title: 'a', team: 'cuisine' }] }),
    ).rejects.toThrow('Équipe inconnue à l’étape e1 : cuisine');
    await expect(
      orchestrator.setPlan({ objective: 'x', steps: [{ title: 'a', files: ['../secret'] }] }),
    ).rejects.toThrow('Fichier refusé');
    await expect(
      orchestrator.setPlan({
        objective: 'x',
        steps: [
          { id: 'a', title: 'a' },
          { id: 'a', title: 'b' },
        ],
      }),
    ).rejects.toThrow('Deux étapes ont l’identifiant a');

    const sent: ProjectState[] = [];
    orchestrator.on('project', (p: ProjectState) => sent.push(p));
    const plan = await orchestrator.setPlan({
      objective: 'Page contact',
      steps: [
        {
          id: 'maquette',
          title: 'Maquette du formulaire',
          team: 'Équipe design',
          files: ['./src/Contact.tsx'],
        },
        {
          title: 'Page contact',
          team: 'dev',
          dependsOn: ['maquette'],
          files: ['src/Contact.tsx', 'src/api.ts'],
        },
      ],
    });
    expect(plan.steps).toEqual([
      {
        id: 'maquette',
        title: 'Maquette du formulaire',
        team: 'design',
        dependsOn: [],
        files: ['src/Contact.tsx'],
      },
      {
        id: 'e2',
        title: 'Page contact',
        team: 'dev',
        dependsOn: ['maquette'],
        files: ['src/Contact.tsx', 'src/api.ts'],
      },
    ]);
    expect(sent.at(-1)?.plan?.objective).toBe('Page contact');

    // The plan comes back after a restart.
    await stop();
    await start();
    expect(orchestrator.project.plan).toEqual(plan);

    // A chef works on a step; the agents it creates take it.
    await expect(orchestrator.create({ name: 'X', step: 'zz', fake: 'composant' })).rejects.toThrow(
      'Étape inconnue : zz. Étapes du plan : maquette, e2.',
    );
    const chef = await orchestrator.create({
      name: 'Dev',
      role: 'chef-dev',
      command: ai,
      step: 'e2',
    });
    const front = await orchestrator.create({
      name: 'Front',
      role: 'dev-front',
      command: ai,
      parent: chef.id,
    });
    expect(front.step).toBe('e2');
    const brief = await fs.readFile(path.join(chef.worktreePath, '.polyagent/agent.md'), 'utf8');
    expect(brief).toContain('Étape du plan : `e2`, Page contact.');
    expect(brief).toContain('paramètre `etape`');

    // The overview: base files, files an agent adds, files the plan announces.
    await fs.writeFile(
      path.join(front.worktreePath, 'src/Contact.tsx'),
      "import './styles.css';\nexport function Contact() {\n  return null;\n}\n",
    );
    const graph = await orchestrator.projectGraph();
    const node = (id: string) => graph.nodes.find((n) => n.id === id);
    expect(node('src/App.tsx')).toMatchObject({ status: 'done', agents: [] });
    expect(node('src/Contact.tsx')).toMatchObject({
      status: 'in-progress',
      changed: true,
      agents: ['front'],
      steps: ['maquette', 'e2'],
    });
    expect(node('src/api.ts')).toMatchObject({ status: 'todo', planned: true, steps: ['e2'] });
    expect(graph.edges).toContainEqual({
      from: 'src/Contact.tsx',
      to: 'src/styles.css',
      planned: false,
    });

    // Removing the plan.
    await orchestrator.clearPlan();
    expect(orchestrator.project.plan).toBeUndefined();
    expect((await orchestrator.projectGraph()).nodes.some((n) => n.id === 'src/api.ts')).toBe(
      false,
    );
  }, 30_000);

  it('reads where a step stands from its agents', () => {
    const step: PlanStep = { id: 'e1', title: 'Page', dependsOn: [], files: [] };
    const chef = agent({ id: 'chef', role: { id: 'chef-dev', name: 'Chef', leads: 'team' } });
    const dev = (patch: Partial<AgentInfo> = {}) => agent({ id: 'dev', ...patch });
    expect(stepStatus(step, [])).toBe('todo');
    expect(stepStatus(step, [agent({ step: 'e2' })])).toBe('todo');
    expect(stepStatus(step, [chef])).toBe('in-progress');
    expect(stepStatus(step, [chef, dev()])).toBe('in-progress');
    expect(
      stepStatus(step, [chef, dev({ activity: { state: 'waiting', since: 0, question: 'Ok ?' } })]),
    ).toBe('waiting');
    expect(stepStatus(step, [chef, dev({ build: build('failed') })])).toBe('error');
    expect(stepStatus(step, [chef, dev({ commitsAhead: 2 })])).toBe('ready');
    expect(stepStatus(step, [chef, dev({ commitsAhead: 2, changedFiles: ['src/a.ts'] })])).toBe(
      'in-progress',
    );
    expect(
      stepStatus(step, [
        chef,
        dev({ merge: { inProgress: false, conflicts: [], lastMergedAt: 1 } }),
      ]),
    ).toBe('done');
  });
});

describe('publier_plan, the tool of the chef de projet', () => {
  it('publishes the plan, then the chefs are created on their step', async () => {
    await start();
    app = createApp({ terminals, orchestrator });
    await new Promise<void>((r) => app!.server.listen(0, '127.0.0.1', r));
    const { port } = app.server.address() as { port: number };
    const chef = await orchestrator.create({ name: 'Chef', role: 'chef-de-projet', command: ai });
    const { tool } = startMcp(port, chef.id);

    const published = await tool('publier_plan', {
      objectif: 'Page contact',
      etapes: [
        { id: 'e1', titre: 'Maquette', equipe: 'design' },
        {
          id: 'e2',
          titre: 'Page et tests',
          equipe: 'dev',
          depend_de: ['e1'],
          fichiers: ['src/Contact.tsx'],
        },
      ],
    });
    expect(published.isError).toBe(false);
    expect(published.text).toContain('Plan publié (2 étapes)');
    expect(orchestrator.project.plan).toMatchObject({ objective: 'Page contact', author: chef.id });

    const created = await tool('creer_agent', {
      role: 'chef-dev',
      nom: 'Dev',
      tache: 'page contact',
      etape: 'e2',
    });
    expect(created.isError).toBe(false);
    expect(orchestrator.get('dev')?.step).toBe('e2');
    const listed = (await tool('agents')).text;
    expect(listed).toContain('Plan : Page contact');
    expect(listed).toContain('- e1 : Maquette (design) · aucun agent');
    expect(listed).toContain('- e2 : Page et tests (dev, après e1) · Dev');
    expect(listed).toContain('étape e2');

    // A chef d'équipe under the chef de projet does not replace its plan.
    const lead = startMcp(port, 'dev');
    expect(
      await lead.tool('publier_plan', { objectif: 'Autre', etapes: [{ titre: 'x' }] }),
    ).toMatchObject({ isError: true, text: 'Seul le chef de projet publie le plan du projet' });
  }, 30_000);
});

function startMcp(port: number, self: string) {
  const server = spawn(process.execPath, [MCP], {
    env: { ...process.env, POLYAGENT_URL: `http://127.0.0.1:${port}`, POLYAGENT_AGENT: self },
  });
  servers.push(server);
  const replies = new Map<number, (value: unknown) => void>();
  readline.createInterface({ input: server.stdout }).on('line', (line) => {
    const message = JSON.parse(line) as { id: number };
    replies.get(message.id)?.(message);
  });
  let next = 0;
  const tool = (name: string, args: Record<string, unknown> = {}) =>
    new Promise<{ text: string; isError: boolean }>((resolve) => {
      const id = ++next;
      replies.set(id, (message) => {
        const { result } = message as {
          result: { content: { text: string }[]; isError?: boolean };
        };
        resolve({ text: result.content[0].text, isError: Boolean(result.isError) });
      });
      server.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } })}\n`,
      );
    });
  return { tool };
}

describe('what an agent waits for', () => {
  const team = { id: 'chef-dev', name: 'Chef', leads: 'team' } as AgentInfo['role'];
  const lead = agent({ id: 'lead', name: 'ChefDev', role: team });
  const waiting = { activity: { state: 'waiting', since: 0, last: 'Do you want to proceed?' } };
  const ready = { commitsAhead: 1 };

  it('is the person for an answer, a branch to merge or a build given up', () => {
    expect(agentAttention(agent(waiting as Partial<AgentInfo>))).toEqual({
      kind: 'person',
      reason: 'attend une réponse : Do you want to proceed?',
    });
    expect(
      agentAttention(
        agent({
          ask: { id: 'q', text: 'Quelle adresse ?', since: 0, delivered: true, reminded: false },
        }),
      )?.reason,
    ).toBe('attend une réponse : Quelle adresse ?');
    expect(agentAttention(agent(ready))).toMatchObject({ kind: 'person' });
    expect(agentAttention(agent(ready))?.reason).toMatch(/fusion/);
    expect(
      agentAttention(agent({ feedback: { enabled: true, attempts: 3, total: 3, gaveUp: true } })),
    ).toMatchObject({ kind: 'person', reason: expect.stringContaining('erreurs de build') });
  });

  it('goes on alone while the AI works, and a member waits for its chef d’équipe first', () => {
    const working = { activity: { state: 'working', since: 0 } } as Partial<AgentInfo>;
    expect(agentAttention(agent(working))).toEqual({ kind: 'alone', reason: 'travaille' });
    expect(agentAttention(agent({ ...working, ...ready }))).toMatchObject({ kind: 'alone' });
    const member = agent({ ...(waiting as Partial<AgentInfo>), parent: 'lead' });
    expect(agentAttention(member, lead)).toEqual({
      kind: 'alone',
      reason: 'attend ChefDev, son chef d’équipe',
    });
    // A chef d'équipe passes it up: the person in the end.
    expect(
      agentAttention({ ...lead, ...(waiting as Partial<AgentInfo>) }, undefined),
    ).toMatchObject({ kind: 'person' });
  });

  it('is nothing for an agent at rest, with uncommitted files, or a build still red', () => {
    expect(agentAttention(agent({}))).toBeUndefined();
    expect(agentAttention(agent({ ...ready, changedFiles: ['src/App.tsx'] }))).toBeUndefined();
    expect(agentAttention(agent({ ...ready, build: build('failed') }))).toBeUndefined();
  });

  it('gives a step the person as soon as one of its agents waits for her', () => {
    const step = { id: 'e1', title: 'Étape', dependsOn: [], files: [] } as PlanStep;
    const alone = agent({ id: 'a', attention: { kind: 'alone', reason: 'travaille' } });
    const person = agent({ id: 'b', attention: { kind: 'person', reason: 'attend une réponse' } });
    expect(stepAttention(step, [alone])).toMatchObject({ kind: 'alone' });
    expect(stepAttention(step, [alone, person])).toMatchObject({ kind: 'person' });
    expect(stepAttention(step, [agent({ id: 'c' })])).toBeUndefined();
    expect(stepAttention(step, [])).toBeUndefined();
    expect(stepAttention(step, [{ ...person, step: 'autre' }])).toBeUndefined();
  });
});

describe('finished agents', () => {
  const merged = { merge: { inProgress: false, conflicts: [], lastMergedAt: 1 } };

  it('keeps the writers that merged everything and are at rest', () => {
    const done = agent({ id: 'done', ...merged });
    const other = [
      agent({ id: 'never-merged' }),
      agent({ id: 'commit-left', ...merged, commitsAhead: 1 }),
      agent({ id: 'file-left', ...merged, changedFiles: ['src/App.tsx'] }),
      agent({ id: 'working', ...merged, activity: { state: 'working', since: 0 } }),
      agent({ id: 'waiting', ...merged, activity: { state: 'waiting', since: 0 } }),
      agent({
        id: 'asking',
        ...merged,
        ask: { id: 'q', text: 'Quel titre ?', since: 0, delivered: true, reminded: false },
      }),
      agent({ id: 'merging', ...merged, merge: { ...merged.merge, inProgress: true } }),
    ];
    expect(finishedAgents([done, ...other]).map((a) => a.id)).toEqual(['done']);
  });

  it('never closes a chef nor the directeur', () => {
    const role = { id: 'chef-de-projet', name: 'Chef', leads: 'project' } as AgentInfo['role'];
    expect(finishedAgents([agent({ ...merged, role })])).toEqual([]);
  });
});

function build(status: AgentInfo['build']['status']): AgentInfo['build'] {
  return { status, run: 1, errors: [], output: '', stale: false };
}

function agent(patch: Partial<AgentInfo>): AgentInfo {
  return {
    id: 'a',
    name: 'A',
    task: '',
    branch: 'agent/a',
    worktreePath: '/tmp/a',
    createdAt: 0,
    build: build('success'),
    changedFiles: [],
    commitsAhead: 0,
    commitsBehind: 0,
    live: { status: 'stopped', url: '' },
    feedback: { enabled: false, attempts: 0, total: 0, gaveUp: false },
    merge: { inProgress: false, conflicts: [] },
    historyLength: 0,
    activity: { state: 'idle', since: 0 },
    step: 'e1',
    ...patch,
  };
}

describe('a plan made for a card of the agile board (ADR-0050)', () => {
  it('ties the agents of its steps to the card, which moves forward with them', async () => {
    await start();
    const card = await orchestrator.board.create({ title: 'Page contact', column: 'todo' });
    await expect(
      orchestrator.setPlan({ objective: 'x', steps: [{ title: 'a' }], card: 'inconnue' }),
    ).rejects.toThrow('Carte introuvable');
    const plan = await orchestrator.setPlan({
      objective: 'Page contact',
      card: card.id,
      steps: [{ id: 'e1', title: 'Composant de la page' }],
    });
    expect(plan.card).toBe(card.id);

    const agent = await orchestrator.create({ name: 'Dev', step: 'e1', fake: 'composant' });
    expect((await orchestrator.board.card(card.id))?.agents).toEqual([agent.id]);
    // Its agent works: the card is in progress, never further than review on its own.
    const column = async () => (await orchestrator.board.card(card.id))?.column;
    const end = Date.now() + 30_000;
    while (!['doing', 'validation'].includes((await column()) ?? '') && Date.now() < end) {
      await new Promise((r) => setTimeout(r, 200));
    }
    expect(['doing', 'validation']).toContain(await column());
  }, 60_000);
});
