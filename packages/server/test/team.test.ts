import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DifficultyModels, ModelPrices } from '@multi-ide/shared';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  type CostlyModel,
  DEFAULT_SLEEP_MS,
  Orchestrator,
  proposalOf,
  QUESTION_REMINDER_MS,
  SILENT_MEMBER_MS,
} from '../src/agents.js';
import { createApp, type App } from '../src/app.js';
import { DurationLog } from '../src/durations.js';
import { loadRoles, parseRole } from '../src/roles.js';
import { TerminalManager } from '../src/terminals.js';
import { VoiceAssistant } from '../src/voice.js';
import { WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));
const FAKE_AI = fileURLToPath(new URL('./fixtures-ai.mjs', import.meta.url));
const MCP = fileURLToPath(new URL('../mcp/polyagent-mcp.mjs', import.meta.url));

let root: string;
let terminals: TerminalManager;
let workspace: WorkspaceManager;
let orchestrator: Orchestrator;
let app: App | undefined;
let servers: ChildProcessWithoutNullStreams[] = [];

async function start(
  options: {
    apiUrl?: string;
    claudeHome?: string;
    codexHome?: string;
    settleMs?: number;
    openlegi?: () => { token: string; url: string } | undefined;
    difficultyModels?: () => DifficultyModels;
    modelPrices?: () => ModelPrices;
    budgetSpent?: () => Promise<boolean>;
    costlyModel?: (notice: CostlyModel) => Promise<void>;
    feedbackDelayMs?: number;
    durations?: DurationLog;
    autoDelayMs?: number;
  } = {},
) {
  terminals = new TerminalManager({ shell: 'bash' });
  workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
  orchestrator = new Orchestrator(workspace, terminals, {
    buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
    watch: false,
    quietMs: 300,
    readyTimeoutMs: 15_000,
    // Node is there, uv is not: the same answer on every machine.
    hasProgram: async (name) => name === 'npx',
    ...options,
  });
  await orchestrator.init();
  expect(orchestrator.project.status).toBe('ready');
}

/** Everything the agent's terminal has shown so far. */
function output(terminalId: string): string {
  let text = '';
  terminals.attach(
    terminalId,
    (data) => (text += data),
    () => {},
  )?.();
  return text;
}

async function until(check: () => boolean | Promise<boolean>, timeout = 10_000) {
  const end = Date.now() + timeout;
  while (!(await check())) {
    if (Date.now() > end) throw new Error('Délai dépassé');
    await new Promise((r) => setTimeout(r, 50));
  }
}

const ai = (mode = '') => `node "${FAKE_AI}"${mode ? ` ${mode}` : ''}`;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-'));
});

afterEach(async () => {
  for (const server of servers) server.kill();
  servers = [];
  await app?.close();
  app = undefined;
  await orchestrator?.close();
  terminals?.killAll();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('roles and teams', () => {
  it('ships the dev team and the chef de projet, and lets a project replace a role', async () => {
    const project = path.join(root, 'projet');
    const built = await loadRoles(project);
    expect(built.teams.find((t) => t.id === 'dev')?.roles).toEqual([
      'architecte',
      'dev-front',
      'dev-back',
      'testeur',
      'relecteur',
      'securite',
    ]);
    const chef = built.roles.find((r) => r.id === 'chef-de-projet');
    expect(chef).toMatchObject({ name: 'Chef de projet', ai: 'claude', model: 'opus' });
    expect(chef?.tools).toBe('polyagent');
    expect(chef?.instructions).toContain('Je lance ce plan ? (o/n)');
    expect(built.roles.find((r) => r.id === 'relecteur')?.tools).toBeUndefined();
    expect(built.teams.map((t) => t.id)).toEqual([
      'dev',
      'design',
      'marketing',
      'juridique',
      'innovation',
    ]);
    expect(built.teams.find((t) => t.id === 'design')?.roles).toEqual([
      'designer-ux',
      'designer-ui',
      'redacteur-ux',
    ]);
    expect(built.teams.find((t) => t.id === 'marketing')?.roles).toEqual([
      'redacteur-marketing',
      'seo',
      'traducteur',
    ]);
    // Each team has its chef, with the IDE's tools, on Sonnet.
    for (const team of built.teams) {
      const lead = built.roles.find((r) => r.id === team.lead);
      expect(lead, team.id).toMatchObject({ leadOf: team.id, tools: 'polyagent', model: 'sonnet' });
      expect(lead?.instructions, team.id).toContain('Je lance ce plan ? (o/n)');
    }
    expect(built.teams.map((t) => t.lead)).toEqual([
      'chef-dev',
      'chef-design',
      'chef-marketing',
      'chef-juridique',
      'chef-innovation',
    ]);
    // The legal team reads the law through OpenLegi; the innovation team reads the web.
    expect(built.teams.find((t) => t.id === 'juridique')?.roles).toEqual([
      'dpo',
      'juriste-ia',
      'juriste-licences',
      'juriste-marketing',
    ]);
    expect(built.roles.find((r) => r.id === 'dpo')?.mcp).toEqual(['legifrance', 'eurlex']);
    // The business teams write the business reference, the dev team reads it (ADR-0052).
    expect(
      Object.fromEntries(built.teams.filter((t) => t.metier).map((t) => [t.id, t.metier])),
    ).toEqual({ design: 'ecrit', dev: 'lit', juridique: 'ecrit', marketing: 'ecrit' });
    expect(built.roles.find((r) => r.id === 'juriste-ia')?.mcp).toEqual(['eurlex', 'legifrance']);
    expect(built.teams.find((t) => t.id === 'innovation')?.roles).toEqual([
      'veilleur',
      'critique',
      'innovateur',
      'coach-competences',
    ]);
    expect(built.roles.find((r) => r.id === 'coach-competences')?.readsRoles).toBe(true);
    expect(built.roles.find((r) => r.id === 'veilleur')?.readsRoles).toBeUndefined();
    expect(built.roles.find((r) => r.id === 'veilleur')?.allow).toEqual(['WebSearch', 'WebFetch']);
    expect(built.roles.find((r) => r.id === 'critique')?.allow).toBeUndefined();
    expect(chef?.leadOf).toBeUndefined();
    // Every role of every team exists, with its AI and a description.
    for (const id of built.teams.flatMap((t) => t.roles)) {
      const role = built.roles.find((r) => r.id === id);
      expect(role, id).toBeDefined();
      expect(role?.ai, id).toBe('claude');
      expect(role?.description, id).not.toBe('');
    }

    await fs.mkdir(path.join(project, '.polyagent/roles'), { recursive: true });
    await fs.writeFile(
      path.join(project, '.polyagent/roles/dev-front.md'),
      '---\nnom: Dev React\nequipe: dev\nia: codex\n---\nUtilise nos composants maison.\n',
    );
    const own = await loadRoles(project);
    expect(own.roles.find((r) => r.id === 'dev-front')).toMatchObject({
      name: 'Dev React',
      ai: 'codex',
      model: undefined,
      instructions: 'Utilise nos composants maison.',
      source: 'projet',
    });
    expect(own.roles.filter((r) => r.id === 'dev-front')).toHaveLength(1);
  });

  it('reads the relations of the teams, ignoring invalid values', async () => {
    const project = path.join(root, 'relations');
    const shipped = (await loadRoles(project)).teams;
    const rel = (id: string) => shipped.find((t) => t.id === id);
    expect(rel('innovation')).toMatchObject({ when: expect.stringContaining('idées') });
    expect(rel('innovation')?.after).toBeUndefined();
    expect(rel('juridique')?.after).toEqual(['dev', 'marketing']);
    expect(rel('juridique')?.when).toContain('données personnelles');
    expect(rel('design')?.when).toContain('interface');
    expect(rel('dev')?.after).toEqual(['design']);
    expect(rel('marketing')?.after).toEqual(['dev']);
    for (const team of shipped) expect(team.when, team.id).toBeTruthy();

    await fs.mkdir(path.join(project, '.polyagent/equipes'), { recursive: true });
    await fs.writeFile(
      path.join(project, '.polyagent/equipes/dev.json'),
      JSON.stringify({ nom: 'Dev', roles: [], apres: ['design', 3, null], quand: 'toujours' }),
    );
    await fs.writeFile(
      path.join(project, '.polyagent/equipes/vide.json'),
      JSON.stringify({ nom: 'Vide', roles: [], apres: 'design', quand: '' }),
    );
    const own = (await loadRoles(project)).teams;
    expect(own.find((t) => t.id === 'dev')).toMatchObject({
      after: ['design'],
      when: 'toujours',
      source: 'projet',
    });
    const empty = own.find((t) => t.id === 'vide');
    expect(empty?.after).toBeUndefined();
    expect(empty?.when).toBeUndefined();
  });

  it('reads a role file without a header as plain instructions', () => {
    expect(parseRole('libre', 'Fais au mieux.', 'projet')).toMatchObject({
      id: 'libre',
      name: 'libre',
      instructions: 'Fais au mieux.',
    });
  });
});

describe('agents with a role', () => {
  it('picks the model from the task difficulty, unless a model is asked', async () => {
    await start({ difficultyModels: () => ({ 1: 'haiku', 2: 'sonnet', 3: 'opus', 4: 'opus' }) });
    const easy = await orchestrator.create({
      name: 'Coquille',
      role: 'dev-front',
      command: ai(),
      difficulty: 1,
      justification: 'texte à corriger',
    });
    expect(easy).toMatchObject({
      difficulty: 1,
      justification: 'texte à corriger',
      model: 'haiku',
    });
    expect(easy.command).toBe(`${ai()} --model haiku`);
    const asked = await orchestrator.create({
      name: 'Imposé',
      role: 'dev-front',
      command: ai(),
      difficulty: 1,
      model: 'opus',
    });
    expect(asked.model).toBe('opus');
    await expect(
      orchestrator.create({ name: 'Faux', role: 'dev-front', difficulty: 7 as never }),
    ).rejects.toThrow('Difficulté entre 1 et 4');
  }, 30_000);

  it('tells of a model stronger than the grid, and waits for a « oui » before a top one', async () => {
    const notices: CostlyModel[] = [];
    let spent = false;
    await start({
      difficultyModels: () => ({ 1: 'haiku', 2: 'sonnet', 3: 'sonnet', 4: 'opus' }),
      modelPrices: () => ({ haiku: 0.1, sonnet: 2, opus: 4, fable: 8 }),
      budgetSpent: async () => spent,
      costlyModel: async (notice) => void notices.push(notice),
    });
    // Stronger than the grid: taken, and told.
    const strong = await orchestrator.create({
      name: 'Fort',
      role: 'dev-front',
      command: ai(),
      difficulty: 2,
      model: 'opus',
      modelReason: 'module de paiement',
    });
    expect(strong.model).toBe('opus');
    expect(notices[0]).toMatchObject({ model: 'opus', reason: 'module de paiement' });
    expect(notices[0].ask).toBeUndefined();
    // A top model: the grid's model meanwhile, and her « oui » asked.
    const top = await orchestrator.create({
      name: 'Pointe',
      role: 'dev-front',
      command: ai(),
      difficulty: 4,
      model: 'fable',
    });
    expect(top.model).toBe('opus');
    expect(notices[1]).toMatchObject({ model: 'fable', ask: 'pointe' });
    expect(notices[1].agent.id).toBe(top.id);
    // Past the budget, not even the grid's strongest level without her « oui ».
    spent = true;
    const late = await orchestrator.create({
      name: 'Tard',
      role: 'dev-front',
      command: ai(),
      difficulty: 4,
    });
    expect(late.model).toBe('sonnet');
    expect(notices[2]).toMatchObject({ model: 'opus', ask: 'budget' });
    // Her « oui »: the agent takes the model.
    const approved = await orchestrator.approveModel(late.id, 'opus');
    expect(approved.model).toBe('opus');
    expect(approved.command).toContain('--model opus');
  }, 30_000);

  it('hands the AI its role and task once it is ready, in a file kept out of git', async () => {
    await start();
    const agent = await orchestrator.create({
      name: 'Contact',
      role: 'dev-front',
      task: 'ajouter une page contact',
      command: ai(),
    });
    expect(agent.role).toEqual({
      id: 'dev-front',
      name: 'Développeur front',
      team: { id: 'dev', name: 'Équipe dev' },
    });
    // The role brings its model.
    expect(agent.command).toBe(`${ai()} --model sonnet`);

    const file = await fs.readFile(path.join(agent.worktreePath, '.polyagent/agent.md'), 'utf8');
    expect(file).toContain('# Développeur front');
    expect(file).toContain('Garde le build vert');
    expect(file).toContain('ajouter une page contact');
    expect(file).toContain('branche `agent/contact`');

    await until(() =>
      output(agent.terminalId!).includes(
        "reçu : [Polyagent] Tu es Développeur front. Lis d'abord tes consignes dans .polyagent/agent.md, puis fais ta tâche : ajouter une page contact",
      ),
    );
    // The instructions file is never part of the agent's changes.
    expect(orchestrator.get(agent.id)?.changedFiles).toEqual([]);
    expect(await simpleStatus(agent.worktreePath)).toBe('');
    expect(orchestrator.history(agent.id).frames.map((f) => f.label)).toContain(
      'Rôle et tâche donnés : Développeur front',
    );

    // Restored with its role after a restart.
    await orchestrator.close();
    terminals.killAll();
    await start();
    expect(orchestrator.get(agent.id)?.role).toEqual({
      id: 'dev-front',
      name: 'Développeur front',
      team: { id: 'dev', name: 'Équipe dev' },
    });
  });

  it('keeps only OpenLegi services and web tools from a role file', () => {
    const role = parseRole(
      'juriste',
      '---\nnom: Juriste\nmcp: legifrance, inconnu eurlex\nautoriser: WebSearch, Bash(*), Edit\n---\nConsignes',
      'projet',
    );
    expect(role.mcp).toEqual(['legifrance', 'eurlex']);
    expect(role.allow).toEqual(['WebSearch']);
    expect(parseRole('x', '---\nnom: X\n---\n', 'projet')).toMatchObject({
      mcp: undefined,
      allow: undefined,
    });
  });

  it('gives the legal team OpenLegi, with the token of the settings, and the watch the web', async () => {
    let token: string | undefined = 'jeton-openlegi-1234';
    await start({ openlegi: () => (token ? { token, url: 'https://openlegi.test' } : undefined) });
    const dpo = await orchestrator.create({ name: 'DPO', role: 'dpo' });
    const config = path.join(workspace.statePath, 'mcp', 'dpo.json');
    expect(dpo.command).toBe(
      `claude --model opus --mcp-config "${config}" --allowedTools mcp__polyagent mcp__legifrance mcp__eurlex --settings "${path.join(workspace.statePath, 'hooks', 'dpo.json')}"`,
    );
    expect(JSON.parse(await fs.readFile(config, 'utf8')).mcpServers).toMatchObject({
      legifrance: {
        type: 'http',
        url: 'https://openlegi.test/legifrance/mcp',
        headers: { Authorization: 'Bearer jeton-openlegi-1234' },
      },
      eurlex: {
        type: 'http',
        url: 'https://openlegi.test/eurlex/mcp',
        headers: { Authorization: 'Bearer jeton-openlegi-1234' },
      },
    });
    // The file holds the token: owner only, and gone with the agent.
    if (process.platform !== 'win32') expect((await fs.stat(config)).mode & 0o077).toBe(0);
    await orchestrator.remove(dpo.id);
    await expect(fs.access(config)).rejects.toThrow();

    // Without a token: no OpenLegi server, the agent marks its references « à vérifier ».
    // Polyagent's free servers stay: Socket for the licences, Exa for the watch (arXiv needs uv,
    // missing here).
    token = undefined;
    const lawyer = await orchestrator.create({ name: 'Licences', role: 'juriste-licences' });
    expect(lawyer.command).toBe(
      `claude --model sonnet --mcp-config "${path.join(workspace.statePath, 'mcp', 'licences.json')}" --allowedTools mcp__polyagent mcp__socket --settings "${path.join(workspace.statePath, 'hooks', 'licences.json')}"`,
    );
    const watcher = await orchestrator.create({ name: 'Veille', role: 'veilleur' });
    expect(watcher.command).toBe(
      `claude --model sonnet --mcp-config "${path.join(workspace.statePath, 'mcp', 'veille.json')}" --allowedTools mcp__polyagent mcp__exa WebSearch WebFetch --settings "${path.join(workspace.statePath, 'hooks', 'veille.json')}"`,
    );
  }, 30_000);

  it('hands the coach de compétences the roles in use, outside git', async () => {
    await start();
    // A role of the project replaces Polyagent's.
    const own = path.join(workspace.projectPath, '.polyagent', 'roles');
    await fs.mkdir(own, { recursive: true });
    await fs.writeFile(path.join(own, 'testeur.md'), '---\nnom: Testeur maison\n---\nTeste tout.');
    const coach = await orchestrator.create({
      name: 'Coach',
      role: 'coach-competences',
      fake: 'composant',
    });
    const copy = path.join(coach.worktreePath, '.polyagent', 'roles-actuels');
    expect(await fs.readFile(path.join(copy, 'roles', 'testeur.md'), 'utf8')).toContain(
      'Testeur maison',
    );
    expect(await fs.readFile(path.join(copy, 'roles', 'dpo.md'), 'utf8')).toContain('nom: DPO');
    await fs.access(path.join(copy, 'equipes', 'juridique.json'));
    // Not even untracked for git: excluded like .polyagent/agent.md.
    expect(await workspace.changedFiles(coach.worktreePath)).toEqual([]);
  });

  it('restarts each AI after a restart: Claude Code on its conversation, others briefed again', async () => {
    // Stands in for Claude Code: says how it was started, then behaves like the test AI.
    const bin = path.join(root, 'bin');
    await fs.mkdir(bin);
    await fs.writeFile(
      path.join(bin, 'claude'),
      `#!/bin/sh\necho "claude lancé avec : $*"\nexec node "${FAKE_AI}"\n`,
      { mode: 0o755 },
    );
    const home = path.join(root, 'claude-home');
    const PATH = process.env.PATH;
    process.env.PATH = `${bin}${path.delimiter}${PATH}`;
    try {
      await start({ claudeHome: home, settleMs: 500 });
      const repris = await orchestrator.create({
        name: 'Repris',
        role: 'dev-front',
        task: 'page contact',
        command: 'claude',
      });
      const neuf = await orchestrator.create({
        name: 'Neuf',
        role: 'testeur',
        task: 'tester',
        command: ai(),
      });
      await until(() =>
        output(repris.terminalId!).includes('reçu : [Polyagent] Tu es Développeur front'),
      );
      await until(() => output(neuf.terminalId!).includes('reçu : [Polyagent] Tu es Testeur'));
      // Claude Code kept a conversation in the first agent's folder only.
      const folder = path.join(home, 'projects', repris.worktreePath.replace(/[^a-zA-Z0-9]/g, '-'));
      await fs.mkdir(folder, { recursive: true });
      await fs.writeFile(path.join(folder, 'conversation.jsonl'), '{}\n');

      await orchestrator.close();
      terminals.killAll();
      await start({ claudeHome: home, settleMs: 500 });
      const again = orchestrator.get(repris.id)!;
      await until(() =>
        output(again.terminalId!).includes('claude lancé avec : --continue --model sonnet'),
      );
      await until(() =>
        output(orchestrator.get(neuf.id)!.terminalId!).includes(
          "reçu : [Polyagent] Tu es Testeur. Lis d'abord tes consignes dans .polyagent/agent.md, puis fais ta tâche : tester",
        ),
      );
      // The conversation goes on: it is not briefed a second time.
      await new Promise((r) => setTimeout(r, 1500));
      expect(output(again.terminalId!)).not.toContain('reçu : [Polyagent] Tu es');
      await until(() =>
        orchestrator
          .history(repris.id)
          .frames.some((f) => f.label === 'IA relancée sur sa conversation'),
      );
    } finally {
      process.env.PATH = PATH;
    }
  });

  it('tells an agent cut off in the middle of its turn to go on, and gives back its kept messages', async () => {
    const bin = path.join(root, 'bin');
    await fs.mkdir(bin);
    await fs.writeFile(
      path.join(bin, 'claude'),
      `#!/bin/sh\necho "claude lancé avec : $*"\nexec node "${FAKE_AI}"\n`,
      { mode: 0o755 },
    );
    const home = path.join(root, 'claude-home');
    const PATH = process.env.PATH;
    process.env.PATH = `${bin}${path.delimiter}${PATH}`;
    try {
      await start({ claudeHome: home, settleMs: 500 });
      const coupe = await orchestrator.create({
        name: 'Coupé',
        role: 'dev-front',
        task: 'page contact',
        command: 'claude',
      });
      await until(() =>
        output(coupe.terminalId!).includes('reçu : [Polyagent] Tu es Développeur front'),
      );
      // Another terminal can produce output before all worktrees have been attached.
      const autre = await orchestrator.create({ name: 'Autre', command: ai() });
      await until(() => output(autre.terminalId!).includes('IA de test prête'));
      const folder = path.join(home, 'projects', coupe.worktreePath.replace(/[^a-zA-Z0-9]/g, '-'));
      await fs.mkdir(folder, { recursive: true });
      await fs.writeFile(path.join(folder, 'conversation.jsonl'), '{}\n');

      await orchestrator.close();
      terminals.killAll();
      // Polyagent stopped while the agent worked, a message kept for it (a menu on screen).
      await fs.writeFile(
        path.join(workspace.statePath, 'reprise.json'),
        JSON.stringify({
          interrupted: [coupe.id],
          held: { [coupe.id]: ['Corrige le titre'], [autre.id]: ['Relis la page'] },
        }),
      );
      await start({ claudeHome: home, settleMs: 500 });
      const again = orchestrator.get(coupe.id)!;
      await until(
        () =>
          output(again.terminalId!).includes(
            'reçu : [Polyagent] Polyagent a redémarré pendant ton tour, qui a été interrompu.',
          ),
        20_000,
      );
      await until(() => output(again.terminalId!).includes('reçu : Corrige le titre'), 20_000);
      // Its conversation goes on: not briefed again.
      const text = output(again.terminalId!);
      expect(text).toContain('claude lancé avec : --continue');
      expect(text).not.toContain('reçu : [Polyagent] Tu es');
      expect(text.indexOf('reçu : [Polyagent] Polyagent a redémarré')).toBeLessThan(
        text.indexOf('reçu : Corrige le titre'),
      );
      await until(() =>
        output(orchestrator.get(autre.id)!.terminalId!).includes('reçu : Relis la page'),
      );
      // The terminal echoes a line before Git has finished recording it.
      const expected = ['Tour interrompu : reprise demandée', 'Message remis : Corrige le titre'];
      const labels = () => orchestrator.history(coupe.id).frames.map((f) => f.label);
      await expect
        .poll(() => labels().filter((label) => expected.includes(label)), { timeout: 10_000 })
        .toEqual(expected);
    } finally {
      process.env.PATH = PATH;
    }
  }, 40_000);

  it('starts a new conversation when Claude Code no longer finds the last one', async () => {
    // Stands in for Claude Code whose conversation was lost: --continue stops at once.
    const bin = path.join(root, 'bin');
    await fs.mkdir(bin);
    await fs.writeFile(
      path.join(bin, 'claude'),
      `#!/bin/sh\nif [ "$1" = "--continue" ]; then echo "No conversation found to continue"; exit 1; fi\n` +
        `echo "claude lancé avec : $*"\nexec node "${FAKE_AI}"\n`,
      { mode: 0o755 },
    );
    const home = path.join(root, 'claude-home');
    const PATH = process.env.PATH;
    process.env.PATH = `${bin}${path.delimiter}${PATH}`;
    try {
      await start({ claudeHome: home, settleMs: 1000 });
      const perdu = await orchestrator.create({
        name: 'Perdu',
        role: 'dev-front',
        task: 'page contact',
        command: 'claude',
      });
      await until(() =>
        output(perdu.terminalId!).includes('reçu : [Polyagent] Tu es Développeur front'),
      );
      // Polyagent sees a conversation that Claude Code does not find.
      const folder = path.join(home, 'projects', perdu.worktreePath.replace(/[^a-zA-Z0-9]/g, '-'));
      await fs.mkdir(folder, { recursive: true });
      await fs.writeFile(path.join(folder, 'conversation.jsonl'), '{}\n');

      await orchestrator.close();
      terminals.killAll();
      await start({ claudeHome: home, settleMs: 1000 });
      const again = orchestrator.get(perdu.id)!;
      // A new conversation, given its role and task again.
      await until(
        () =>
          output(again.terminalId!).includes(
            "reçu : [Polyagent] Tu es Développeur front. Lis d'abord tes consignes dans .polyagent/agent.md, puis fais ta tâche : page contact",
          ),
        20_000,
      );
      expect(output(again.terminalId!)).toContain('No conversation found to continue');
      const labels = orchestrator.history(perdu.id).frames.map((f) => f.label);
      expect(labels).toContain('Conversation introuvable : IA neuve');
      expect(labels).toContain('IA relancée');
      expect(labels).not.toContain('IA relancée sur sa conversation');
      expect(orchestrator.get(perdu.id)?.startError).toBeUndefined();
    } finally {
      process.env.PATH = PATH;
    }
  }, 30_000);

  it('briefs afresh an agent under Codex that has no session to resume', async () => {
    // Stands in for Codex: like the real one, `resume --last` without a session keeps running,
    // on an empty session. An agent moved from Claude Code to Codex never had one.
    const bin = path.join(root, 'bin');
    await fs.mkdir(bin);
    await fs.writeFile(
      path.join(bin, 'codex'),
      `#!/bin/sh\necho "codex lancé avec : $*"\nexec node "${FAKE_AI}"\n`,
      { mode: 0o755 },
    );
    const home = path.join(root, 'codex-home');
    const PATH = process.env.PATH;
    process.env.PATH = `${bin}${path.delimiter}${PATH}`;
    try {
      await start({ codexHome: home, settleMs: 500 });
      const chef = await orchestrator.create({
        name: 'Basculé',
        role: 'dev-front',
        task: 'page contact',
        command: 'codex',
      });
      await until(() =>
        output(chef.terminalId!).includes('reçu : [Polyagent] Tu es Développeur front'),
      );

      await orchestrator.close();
      terminals.killAll();
      await start({ codexHome: home, settleMs: 500 });
      const again = orchestrator.get(chef.id)!;
      await until(
        () =>
          output(again.terminalId!).includes(
            "reçu : [Polyagent] Tu es Développeur front. Lis d'abord tes consignes dans .polyagent/agent.md, puis fais ta tâche : page contact",
          ),
        20_000,
      );
      expect(output(again.terminalId!)).not.toContain('resume --last');
      const labels = orchestrator.history(chef.id).frames.map((f) => f.label);
      expect(labels).toContain('IA relancée');
      expect(labels).not.toContain('IA relancée sur sa conversation');

      // With a session kept in its folder, Codex resumes it and is not briefed again.
      const day = path.join(home, 'sessions', '2026', '12', '21');
      await fs.mkdir(day, { recursive: true });
      await fs.writeFile(
        path.join(day, 'rollout-x.jsonl'),
        JSON.stringify({ type: 'session_meta', payload: { cwd: chef.worktreePath } }) + '\n',
      );
      await orchestrator.close();
      terminals.killAll();
      await start({ codexHome: home, settleMs: 500 });
      const resumed = orchestrator.get(chef.id)!;
      await until(() => output(resumed.terminalId!).includes('codex lancé avec : resume --last'));
      await new Promise((r) => setTimeout(r, 1500));
      expect(output(resumed.terminalId!)).not.toContain('reçu : [Polyagent] Tu es');
    } finally {
      process.env.PATH = PATH;
    }
  }, 40_000);

  it('refuses an unknown role', async () => {
    await start();
    await expect(orchestrator.create({ role: 'astronaute' })).rejects.toThrow(
      'Rôle inconnu : astronaute',
    );
  });

  it('gives the chef de projet the tools of the IDE through a MCP server', async () => {
    await start({ apiUrl: 'http://127.0.0.1:4999' });
    const chef = await orchestrator.create({ name: 'Chef', role: 'chef-de-projet' });
    const config = path.join(workspace.statePath, 'mcp', 'chef.json');
    expect(chef.command).toBe(
      `claude --model opus --mcp-config "${config}" --allowedTools mcp__polyagent --settings "${path.join(workspace.statePath, 'hooks', 'chef.json')}"`,
    );
    const server = JSON.parse(await fs.readFile(config, 'utf8')).mcpServers.polyagent;
    expect(server).toEqual({
      type: 'stdio',
      command: process.execPath,
      args: [MCP],
      env: { POLYAGENT_URL: 'http://127.0.0.1:4999', POLYAGENT_AGENT: 'chef' },
    });
  });
});

describe('a chef per team', () => {
  it('keeps an optional team out of the project until it is chosen', async () => {
    await start();
    const own = path.join(workspace.projectPath, '.polyagent', 'equipes');
    await fs.mkdir(own, { recursive: true });
    await fs.writeFile(
      path.join(own, 'ops.json'),
      JSON.stringify({
        nom: 'Équipe ops',
        description: 'Livre.',
        defaut: false,
        roles: ['testeur'],
      }),
    );
    const before = await orchestrator.roles();
    expect(before.teams.find((t) => t.id === 'ops')).toMatchObject({ optional: true });
    expect(before.teams.find((t) => t.id === 'dev')?.optional).toBeUndefined();
    // No choice made yet: every team but the optional one.
    expect(before.selected).not.toContain('ops');
    expect(before.selected).toContain('dev');
    // Chosen on purpose: it is in.
    expect((await orchestrator.setTeams(['dev', 'ops'])).selected).toEqual(['dev', 'ops']);
  });

  it('lets a chef d’équipe create its team only, and the chef de projet the chefs of the chosen teams', async () => {
    await start();
    const chef = await orchestrator.create({ name: 'Chef', role: 'chef-de-projet', command: ai() });
    expect(chef.role).toMatchObject({ leads: 'project', team: undefined });

    // The chef de projet goes through the chef of a team.
    await expect(
      orchestrator.create({ role: 'testeur', parent: chef.id, command: ai() }),
    ).rejects.toThrow('Passe par le chef de cette équipe (Équipe dev, rôle chef-dev)');
    // Only the teams chosen for the project.
    await expect(orchestrator.setTeams(['dev', 'inconnue'])).rejects.toThrow(
      'Équipe inconnue : inconnue',
    );
    expect((await orchestrator.setTeams(['dev', 'design'])).selected).toEqual(['dev', 'design']);
    await expect(
      orchestrator.create({ role: 'chef-marketing', parent: chef.id, command: ai() }),
    ).rejects.toThrow('Équipe marketing n’est pas choisie pour ce projet');

    const lead = await orchestrator.create({
      name: 'Dev',
      role: 'chef-dev',
      parent: chef.id,
      task: 'page contact',
      command: ai(),
    });
    expect(lead.role).toEqual({
      id: 'chef-dev',
      name: "Chef d'équipe dev",
      team: { id: 'dev', name: 'Équipe dev' },
      leads: 'team',
    });
    expect(lead.parent).toBe(chef.id);
    const leadFile = await fs.readFile(path.join(lead.worktreePath, '.polyagent/agent.md'), 'utf8');
    expect(leadFile).toContain('## Qui te dirige');
    expect(leadFile).toContain('Chef (Chef de projet), identifiant `chef`');
    expect(leadFile).toContain('`message_agent`');
    // One chef per team.
    await expect(
      orchestrator.create({ role: 'chef-dev', parent: chef.id, command: ai() }),
    ).rejects.toThrow('Équipe dev a déjà son chef : Dev (dev)');

    // The chef d'équipe creates the roles of its team, and no other.
    await expect(
      orchestrator.create({ role: 'designer-ux', parent: lead.id, command: ai() }),
    ).rejects.toThrow('Designer UX n’est pas dans ton équipe');
    const tester = await orchestrator.create({
      name: 'Tests',
      role: 'testeur',
      parent: lead.id,
      command: ai(),
    });
    expect(tester.parent).toBe(lead.id);
    const testerFile = await fs.readFile(
      path.join(tester.worktreePath, '.polyagent/agent.md'),
      'utf8',
    );
    expect(testerFile).toContain("Dev (Chef d'équipe dev) t'a confié cette tâche");
    await expect(
      orchestrator.create({ role: 'testeur', parent: tester.id, command: ai() }),
    ).rejects.toThrow('Tests ne crée pas d’agents');
    await expect(orchestrator.create({ role: 'testeur', parent: 'personne' })).rejects.toThrow(
      'Agent inconnu : personne',
    );

    // What each chef sees of the roles and teams.
    const forLead = await orchestrator.roles(lead.id);
    expect(forLead.teams.map((t) => t.id)).toEqual(['dev']);
    expect(forLead.roles.map((r) => r.id).sort()).toEqual(
      ['architecte', 'dev-back', 'dev-front', 'relecteur', 'securite', 'testeur'].sort(),
    );
    const forChef = await orchestrator.roles(chef.id);
    expect(forChef.teams.map((t) => t.id)).toEqual(['dev', 'design']);
    expect(forChef.roles.map((r) => r.id)).toContain('chef-design');
    expect(forChef.roles.map((r) => r.id)).not.toContain('chef-marketing');
    expect((await orchestrator.roles()).teams).toHaveLength(5);

    // Restored with its team, its chef and the choice of teams.
    await orchestrator.close();
    terminals.killAll();
    await start();
    expect(orchestrator.get(tester.id)).toMatchObject({
      parent: lead.id,
      role: { id: 'testeur', team: { id: 'dev' } },
    });
    expect((await orchestrator.roles()).selected).toEqual(['dev', 'design']);
  });

  it('runs the work card by card once the project has a board (ADR-0058)', async () => {
    await start();
    const chef = await orchestrator.create({ name: 'Chef', role: 'chef-de-projet', command: ai() });
    // A project without cards: nothing changes.
    const lead = await orchestrator.create({
      name: 'Dev',
      role: 'chef-dev',
      parent: chef.id,
      command: ai(),
    });
    const free = await orchestrator.create({ role: 'testeur', parent: lead.id, command: ai() });
    expect(free.parent).toBe(lead.id);

    // With cards, a team member needs one; the chefs do not.
    const login = await orchestrator.board.create({ title: 'Connexion', column: 'todo' });
    const faq = await orchestrator.board.create({ title: 'FAQ' });
    await expect(
      orchestrator.create({ name: 'Sans carte', role: 'testeur', parent: lead.id, command: ai() }),
    ).rejects.toThrow(
      `Rattache cet agent à une carte du tableau (carte : …) : le travail se fait carte par carte. Cartes à faire : ${login.id} « Connexion ».`,
    );
    await expect(
      orchestrator.create({ role: 'testeur', parent: lead.id, card: 'c-inconnue', command: ai() }),
    ).rejects.toThrow('Carte inconnue : c-inconnue');
    const tester = await orchestrator.create({
      name: 'Tests connexion',
      role: 'testeur',
      parent: lead.id,
      card: login.id,
      command: ai(),
    });
    // A chef on a card: its agents take it without saying so.
    await orchestrator.board.attachAgent(faq.id, lead.id);
    const inherited = await orchestrator.create({
      name: 'Tests FAQ',
      role: 'testeur',
      parent: lead.id,
      command: ai(),
    });
    const cards = (await orchestrator.board.state()).cards;
    expect(cards.find((c) => c.id === login.id)?.agents).toEqual([tester.id]);
    expect(cards.find((c) => c.id === faq.id)?.agents).toEqual([lead.id, inherited.id]);
    // The person still creates what she wants from the page.
    expect(
      (await orchestrator.create({ name: 'Libre', role: 'testeur', command: ai() })).name,
    ).toBe('Libre');
  });

  it('lets each chef be called by voice: « dis au chef design : … »', async () => {
    await start();
    const voice = new VoiceAssistant(orchestrator);
    const chef = await orchestrator.create({ name: 'Chef', role: 'chef-de-projet', command: ai() });
    const dev = await orchestrator.create({ name: 'Dev', role: 'chef-dev', command: ai() });
    const design = await orchestrator.create({
      name: 'Maquettes',
      role: 'chef-design',
      command: ai(),
    });
    for (const agent of [chef, dev, design]) {
      await until(() => output(agent.terminalId!).includes('reçu : [Polyagent]'));
    }

    await voice.handle('Dis au chef design : montre-moi les maquettes');
    await until(() => output(design.terminalId!).includes('reçu : montre-moi les maquettes'));
    await voice.handle("Demande au chef de l'équipe dev de lancer les tests");
    await until(() => output(dev.terminalId!).includes('reçu : lancer les tests'));
    // « Le chef » alone is the chef de projet.
    await voice.handle('Dis au chef : où en sont les équipes ?');
    await until(() => output(chef.terminalId!).includes('reçu : où en sont les équipes ?'));
    expect(output(design.terminalId!)).not.toContain('où en sont');
  });
});

describe('messages to an agent', () => {
  it('types a message for the AI, answers a menu by its number, never types into a shell', async () => {
    await start();
    const agent = await orchestrator.create({ name: 'Écho', command: ai() });
    await until(() => output(agent.terminalId!).includes('IA de test prête'));
    await orchestrator.message(agent.id, '  ajoute   un titre ');
    await until(() => output(agent.terminalId!).includes('reçu : ajoute un titre'));

    const menu = await orchestrator.create({ name: 'Menu', command: ai('menu') });
    await until(() => orchestrator.get(menu.id)?.activity.state === 'waiting');
    expect(orchestrator.get(menu.id)?.activity).toMatchObject({
      question: 'Do you want to proceed?',
      menu: true,
    });
    await orchestrator.message(menu.id, 'oui');
    await until(() => output(menu.terminalId!).includes('choix : 1'));

    const shell = await orchestrator.create({ name: 'Shell' });
    await expect(orchestrator.message(shell.id, 'rm -rf /')).rejects.toThrow(
      'Aucune IA ne tourne dans le terminal de Shell',
    );
    await expect(orchestrator.message(agent.id, '   ')).rejects.toThrow('Message vide');
  });

  it('never answers the trust question with a kept message, drawn again or not (ADR-0078)', async () => {
    await start();
    const agent = await orchestrator.create({ name: 'Confiance', command: ai('confiance') });
    const waiting = () => orchestrator.get(agent.id)?.activity.state === 'waiting';
    await until(waiting);
    expect((await orchestrator.message(agent.id, 'fais ton étude')).held).toBeTruthy();
    // The page opens: the terminal changes size, the menu is drawn again.
    for (const cols of [70, 110, 90]) {
      const seen = output(agent.terminalId!).length;
      terminals.resize(agent.terminalId!, cols, 30);
      await until(() => output(agent.terminalId!).length > seen);
      await until(waiting);
    }
    expect(output(agent.terminalId!)).not.toContain('trusted.');
    // Answered while it is drawn again, the choice is still the one asked.
    terminals.resize(agent.terminalId!, 100, 30);
    await until(() => orchestrator.get(agent.id)?.activity.state === 'working');
    await orchestrator.message(agent.id, '2');
    await until(() => output(agent.terminalId!).includes('reçu : fais ton étude'));
  });

  it('keeps the role of an agent on its first question, given before anything else', async () => {
    await start();
    const front = await orchestrator.create({
      name: 'Front',
      role: 'dev-front',
      task: 'fais la page',
      command: ai('confiance'),
    });
    await until(() => orchestrator.get(front.id)?.activity.state === 'waiting');
    // No longer « starting » for two minutes: the next agent can start.
    await until(() => !orchestrator.get(front.id)?.starting);
    await orchestrator.message(front.id, 'puis le menu');
    await until(() => terminals.isBusy(front.terminalId!));
    await orchestrator.message(front.id, '2');
    const text = () => output(front.terminalId!);
    await until(() => text().includes('reçu : puis le menu'));
    expect(text().indexOf('Tu es')).toBeGreaterThan(0);
    expect(text().indexOf('Tu es')).toBeLessThan(text().indexOf('puis le menu'));
  });

  it('says an agent whose folder was refused has stopped, and starts it again', async () => {
    await start();
    const agent = await orchestrator.create({ name: 'Refus', command: ai('confiance') });
    await until(() => orchestrator.get(agent.id)?.activity.state === 'waiting');
    await orchestrator.message(agent.id, '1');
    await until(() => Boolean(orchestrator.get(agent.id)?.startError));
    expect(orchestrator.get(agent.id)).toMatchObject({ activity: { state: 'idle' } });
    await orchestrator.messageStarting(agent.id, 'fais ton étude');
    await until(() => orchestrator.get(agent.id)?.activity.state === 'waiting');
    expect(orchestrator.get(agent.id)?.startError).toBeUndefined();
    const again = orchestrator.get(agent.id)!.terminalId!;
    await until(() => terminals.isBusy(again));
    await orchestrator.message(agent.id, '2');
    await until(() => output(again).includes('reçu : fais ton étude'));
  });

  it('never types a line while the person is typing in the terminal, nor two lines at once', async () => {
    await start();
    const agent = await orchestrator.create({ name: 'Écho', command: ai() });
    await until(() => output(agent.terminalId!).includes('IA de test prête'));
    // The person sends a line: Polyagent waits a moment before typing its own.
    terminals.input(agent.terminalId!, 'ma question\r');
    const sentAt = Date.now();
    await Promise.all([
      orchestrator.message(agent.id, 'premier'),
      orchestrator.message(agent.id, 'second'),
    ]);
    expect(Date.now() - sentAt).toBeGreaterThanOrEqual(2500);
    await until(() => output(agent.terminalId!).includes('reçu : second'));
    const text = output(agent.terminalId!);
    expect(text).toContain('reçu : ma question');
    expect(text).toContain('reçu : premier');
    expect(text.indexOf('reçu : premier')).toBeLessThan(text.indexOf('reçu : second'));
  });

  it('lists the chef de projet first, even when created after the others', async () => {
    await start();
    await orchestrator.create({ name: 'Avant', command: ai() });
    await orchestrator.create({ name: 'Chef', role: 'chef-de-projet', command: ai() });
    await orchestrator.create({ name: 'Après', command: ai() });
    expect(orchestrator.list().map((a) => a.name)).toEqual(['Chef', 'Avant', 'Après']);
  });

  it('brings the agents’ permission requests to the chef de projet, who relays the answer', async () => {
    await start();
    const chef = await orchestrator.create({ name: 'Chef', role: 'chef-de-projet', command: ai() });
    await until(() => output(chef.terminalId!).includes('reçu : [Polyagent] Tu es Chef de projet'));
    const menu = await orchestrator.create({ name: 'Menu', command: ai('menu') });
    await until(() => output(chef.terminalId!).includes('reçu : [Polyagent] Menu demande'));
    const told = output(chef.terminalId!);
    expect(told).toContain(
      '« Do you want to proceed? » [● Installe left-pad. · Bash command · npm install left-pad · Installe une dépendance]',
    );
    expect(told).toContain("Choix : 1. Yes ; 2. Yes, and don't ask again ; 3. No.");
    expect(told).toContain('avec message_agent (agent menu)');
    // Told once, even if the agent redraws its menu.
    await new Promise((r) => setTimeout(r, 800));
    expect(output(chef.terminalId!).split('reçu : [Polyagent] Menu demande').length).toBe(2);
    // The person picks the second choice; the chef relays it.
    await orchestrator.message(menu.id, '2');
    await until(() => output(menu.terminalId!).includes('choix : 2'));
  });

  it('keeps a sentence typed to an agent on a menu, and types it once the menu is answered', async () => {
    await start();
    const menu = await orchestrator.create({ name: 'Menu', command: ai('menu') });
    await until(() => orchestrator.get(menu.id)?.activity.state === 'waiting');

    // A sentence would be swallowed by the menu: kept, and the sender is told.
    const kept = await orchestrator.message(menu.id, 'Plus tard : relis le plan');
    expect(kept.held).toMatch(/attend une réponse à un menu.*remis/);
    expect(output(menu.terminalId!)).not.toContain('Plus tard');

    // The menu is answered: the kept sentence goes in.
    await orchestrator.message(menu.id, '1');
    await until(() => output(menu.terminalId!).includes('Plus tard : relis le plan'));
  }, 30_000);

  it('understands « dis au chef de projet : … » and « réponds oui à … » by voice', async () => {
    await start();
    const voice = new VoiceAssistant(orchestrator);
    const chef = await orchestrator.create({
      name: 'Chef',
      role: 'chef-de-projet',
      command: ai(),
    });
    const front = await orchestrator.create({ name: 'Contact', role: 'dev-front', command: ai() });
    await until(() => output(front.terminalId!).includes('reçu : [Polyagent]'));

    const told = await voice.handle(
      'Dis au chef de projet : crée un agent pour la page « À propos »',
    );
    expect(told).toMatchObject({ intent: 'message', ok: true });
    expect(told.reply).toBe(
      'C’est écrit dans le terminal de Chef : « crée un agent pour la page « À propos ».',
    );
    await until(() =>
      output(chef.terminalId!).includes('reçu : crée un agent pour la page « À propos'),
    );
    // No agent was created by the words of the message.
    expect(orchestrator.list()).toHaveLength(2);

    await voice.handle('Demande au développeur front de lancer les tests');
    await until(() => output(front.terminalId!).includes('reçu : lancer les tests'));
    await voice.handle("Réponds oui à l'agent 2");
    await until(() => output(front.terminalId!).includes('reçu : oui'));
    expect((await voice.handle('Dis au testeur bonjour')).reply).toBe(
      'Je ne trouve pas cet agent. Dis son nom, son rôle ou son numéro.',
    );
  });
});

/** Starts the MCP server of a chef, and how to call it. */
function startMcp(port: number, self: string, extra: Record<string, string> = {}) {
  const server = spawn(process.execPath, [MCP], {
    env: {
      ...process.env,
      POLYAGENT_URL: `http://127.0.0.1:${port}`,
      POLYAGENT_AGENT: self,
      ...extra,
    },
  });
  servers.push(server);
  const replies = new Map<number, (value: unknown) => void>();
  readline.createInterface({ input: server.stdout }).on('line', (line) => {
    const message = JSON.parse(line) as { id: number };
    replies.get(message.id)?.(message);
  });
  let next = 0;
  const call = (method: string, params?: unknown) =>
    new Promise<{ result?: Record<string, unknown>; error?: unknown }>((resolve) => {
      const id = ++next;
      replies.set(id, resolve as (value: unknown) => void);
      server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const { result } = await call('tools/call', { name, arguments: args });
    const content = result!.content as { text: string }[];
    return { text: content[0].text, isError: Boolean(result!.isError) };
  };
  return { server, call, tool };
}

describe('the MCP server of the chefs', () => {
  it('lists the teams and agents, creates an agent and writes to it, without merging', async () => {
    await start();
    app = createApp({ terminals, orchestrator });
    await new Promise<void>((r) => app!.server.listen(0, '127.0.0.1', r));
    const { port } = app.server.address() as { port: number };
    const chef = await orchestrator.create({ name: 'Chef', role: 'chef-de-projet', command: ai() });
    const echo = await orchestrator.create({ name: 'Écho', command: ai() });
    await until(() => output(echo.terminalId!).includes('IA de test prête'));
    await until(() => output(chef.terminalId!).includes('reçu : [Polyagent]'));

    const { server, call, tool } = startMcp(port, chef.id);
    const init = await call('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
    expect(init.result).toMatchObject({ serverInfo: { name: 'polyagent' } });
    server.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`,
    );
    const { result } = await call('tools/list');
    expect((result!.tools as { name: string }[]).map((t) => t.name)).toEqual([
      'equipes',
      'agents',
      'creer_agent',
      'publier_plan',
      'tableau',
      'demarrer_carte',
      'creer_carte',
      'lire_adr',
      'proposer_decoupage',
      'proposer_criteres',
      'message_agent',
      'fermer_agent',
      'nouvelle_tache',
      'vider_mon_contexte',
      'rendre_compte',
      'trancher_decision',
      'changer_ia',
      'poser_question',
      'noter',
      'memoire',
    ]);
    // No directeur here: the report is refused, the chef tells the person.
    expect((await tool('rendre_compte', { texte: 'Étape finie' })).isError).toBe(true);
    // A question to the person is kept on the chef, even without a directeur to tell yet.
    const asked = await tool('poser_question', { texte: 'Quelle adresse e-mail afficher ?' });
    expect(asked.isError).toBe(false);
    expect(orchestrator.get(chef.id)?.ask).toMatchObject({
      text: 'Quelle adresse e-mail afficher ?',
      delivered: false,
    });

    const teams = await tool('equipes');
    expect(teams.text).toContain('Équipe dev (dev)');
    expect(teams.text).toContain("  chef : chef-dev : Chef d'équipe dev.");
    expect(teams.text).toContain('- testeur : Testeur.');
    expect(teams.text).not.toContain('chef-de-projet');

    // The cutting of the ADRs (ADR-0057): a draft above the board, the person keeps it.
    expect((await tool('lire_adr')).text).toContain('Aucune ADR');
    const cut = await tool('proposer_decoupage', {
      cartes: [
        { titre: 'Page contact', criteres: ['Le formulaire envoie'], equipe: 'dev', sprint: true },
        { titre: 'FAQ', difficulte: 1 },
      ],
      sprint: { objectif: 'Contact en ligne', jours: 7 },
    });
    expect(cut.text).toContain('Brouillon de 2 cartes');
    expect(cut.text).toContain('- [sprint] Page contact (dev)');
    expect(cut.text).toContain('Sprint : Contact en ligne, 7 jours, 1 carte(s)');
    const board = await orchestrator.board.state();
    expect(board.draft).toMatchObject({ author: 'Chef de projet' });
    expect(board.cards).toEqual([]);
    await orchestrator.board.dropDraft();
    // The chef takes a card of the backlog: it goes to « À faire » (ADR-0058).
    const faq = await orchestrator.board.create({ title: 'FAQ', criteria: ['Dix questions'] });
    const taken = await tool('demarrer_carte', { carte: faq.id });
    expect(taken.text).toContain(`Carte ${faq.id} prise : FAQ.`);
    expect(taken.text).toContain('- Dix questions');
    expect((await orchestrator.board.card(faq.id))?.column).toBe('todo');
    await orchestrator.board.abandon(faq.id);

    // The chef de projet creates the chef of the team, who creates its agents.
    expect(
      await tool('creer_agent', { role: 'testeur', nom: 'Tests', tache: 'tester' }),
    ).toMatchObject({ isError: true, text: expect.stringContaining('Passe par le chef') });
    const created = await tool('creer_agent', {
      role: 'chef-dev',
      nom: 'Dev',
      tache: 'page contact, testée et relue',
    });
    expect(created.text).toMatch(/^Agent créé : dev \(Dev, Chef d'équipe dev\)/);
    expect(orchestrator.get('dev')).toMatchObject({ parent: chef.id, role: { leads: 'team' } });

    const lead = startMcp(port, 'dev');
    const own = await lead.tool('equipes');
    expect(own.text).toContain('Équipe dev (dev)');
    expect(own.text).not.toContain('Équipe design');
    const tests = await lead.tool('creer_agent', {
      role: 'testeur',
      nom: 'Tests contact',
      tache: 'tester la page contact',
    });
    expect(tests.text).toMatch(/^Agent créé : tests-contact \(Tests contact, Testeur\)/);
    expect(orchestrator.get('tests-contact')).toMatchObject({
      task: 'tester la page contact',
      parent: 'dev',
      role: { id: 'testeur', name: 'Testeur' },
    });
    expect(await lead.tool('creer_agent', { role: 'seo', nom: 'SEO', tache: 'x' })).toMatchObject({
      isError: true,
      text: expect.stringContaining('pas dans ton équipe'),
    });

    // A chef d'équipe sees its team and its chef de projet; the chef de projet sees everyone.
    const mine = await lead.tool('agents');
    expect(mine.text).toContain('- tests-contact (Tests contact, Testeur)');
    expect(mine.text).toContain('tâche : tester la page contact');
    expect(mine.text).toContain('- chef (Chef, Chef de projet)');
    expect(mine.text).not.toContain('Écho');
    expect((await tool('agents')).text).toContain('Écho');

    // A chef d'équipe reports to the chef de projet, who sees who writes.
    await lead.tool('message_agent', { agent: 'chef', texte: 'La page contact est prête.' });
    await until(() =>
      output(chef.terminalId!).includes("reçu : [Chef d'équipe dev] La page contact est prête."),
    );
    expect(await lead.tool('message_agent', { agent: 'Écho', texte: 'x' })).toMatchObject({
      isError: true,
      text: 'Écho n’est pas dans ton équipe : passe par le chef de projet.',
    });
    expect((await tool('message_agent', { agent: 'Écho', texte: 'bonjour' })).text).toBe(
      'Message écrit dans le terminal de Écho.',
    );
    await until(() => output(echo.terminalId!).includes('reçu : bonjour'));
    expect(await tool('message_agent', { agent: 'inconnu', texte: 'x' })).toMatchObject({
      isError: true,
    });
    // No tool merges, pushes or removes.
    expect((await call('tools/call', { name: 'fusionner', arguments: {} })).error).toBeDefined();
  }, 30_000);
});

async function simpleStatus(dir: string): Promise<string> {
  const { simpleGit } = await import('simple-git');
  return (await simpleGit(dir).raw(['status', '--porcelain'])).trim();
}

describe('a question asked on purpose', () => {
  it('goes to the chef d’équipe, shows on the agent and stays until it is answered', async () => {
    await start();
    app = createApp({ terminals, orchestrator });
    await new Promise<void>((r) => app!.server.listen(0, '127.0.0.1', r));
    const { port } = app.server.address() as { port: number };
    const lead = await orchestrator.create({ name: 'ChefDev', role: 'chef-dev', command: ai() });
    await until(() => output(lead.terminalId!).includes('reçu : [Polyagent] Tu es'));
    const tester = await orchestrator.create({
      name: 'Testeur',
      role: 'testeur',
      command: ai(),
      parent: lead.id,
    });
    await until(() => output(tester.terminalId!).includes('reçu : [Polyagent] Tu es'));

    // A member only has this one tool.
    const { server, call, tool } = startMcp(port, tester.id, { POLYAGENT_OUTILS: 'membre' });
    await call('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
    server.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`,
    );
    const { result } = await call('tools/list');
    expect((result!.tools as { name: string }[]).map((t) => t.name)).toEqual([
      'poser_question',
      'rendre_compte_chef',
      'noter',
      'memoire',
    ]);

    const asked = await tool('poser_question', { texte: 'Quel port pour l’API ?' });
    expect(asked.isError).toBe(false);
    expect(asked.text).toContain('enregistrée');
    await until(() => output(lead.terminalId!).includes('te pose une question'));
    const told = output(lead.terminalId!);
    expect(told).toContain('Quel port pour l’API ?');
    expect(told).toContain(`identifiant ${tester.id}`);

    // Shown on the agent, delivered, and kept on disk.
    await until(() => orchestrator.get(tester.id)?.ask?.delivered === true);
    expect(orchestrator.get(tester.id)?.ask).toMatchObject({ text: 'Quel port pour l’API ?' });
    const file = path.join(workspace.statePath, 'questions.json');
    const saved = JSON.parse(await fs.readFile(file, 'utf8')) as {
      questions: { text: string; answeredAt?: number }[];
    };
    expect(saved.questions).toMatchObject([{ text: 'Quel port pour l’API ?' }]);
    expect(saved.questions[0].answeredAt).toBeUndefined();

    // The chef answers: the question is closed.
    await orchestrator.message(tester.id, 'Le port 4000');
    expect(orchestrator.get(tester.id)?.ask).toBeUndefined();
    const closed = JSON.parse(await fs.readFile(file, 'utf8')) as {
      questions: { answeredAt?: number }[];
    };
    expect(closed.questions[0].answeredAt).toBeGreaterThan(0);
  });

  it('is not answered by a report from the team of the one who asked (ADR-0080)', async () => {
    await start();
    const chef = await orchestrator.create({ name: 'Chef', role: 'chef-de-projet', command: ai() });
    const lead = await orchestrator.create({
      name: 'ChefDev',
      role: 'chef-dev',
      command: ai(),
      parent: chef.id,
    });
    await until(() => output(chef.terminalId!).includes('reçu : [Polyagent] Tu es'));
    await orchestrator.ask(chef.id, 'Quel métier vise-t-on ?');
    await orchestrator.message(chef.id, '[Chef d’équipe dev] Fait : e1 prête', lead.id);
    expect(orchestrator.get(chef.id)?.ask?.text).toBe('Quel métier vise-t-on ?');
    await orchestrator.message(chef.id, 'Les secrétaires');
    expect(orchestrator.get(chef.id)?.ask).toBeUndefined();
  });

  it('records the decisions of a business team, and asks the person once by the chef de projet (ADR-0081)', async () => {
    await start();
    app = createApp({ terminals, orchestrator });
    await new Promise<void>((r) => app!.server.listen(0, '127.0.0.1', r));
    const { port } = app.server.address() as { port: number };
    const catalog = await loadRoles(path.join(root, 'projet'));
    const roleOf = (id: string) => catalog.teams.find((t) => t.id === id)!.roles[0];
    const make = async (name: string, team: string) => {
      const lead = await orchestrator.create({
        name: `Chef ${team}`,
        role: `chef-${team}`,
        command: ai(),
      });
      return orchestrator.create({ name, role: roleOf(team), command: ai(), parent: lead.id });
    };
    const jurist = await make('Juriste', 'juridique');
    const designer = await make('Design', 'design');
    const dev = await make('Dev', 'dev');

    const { call, tool } = startMcp(port, jurist.id, {
      POLYAGENT_OUTILS: 'membre',
      POLYAGENT_METIER: 'ecrit',
    });
    await call('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
    const { result } = await call('tools/list');
    expect((result!.tools as { name: string }[]).map((t) => t.name)).toContain(
      'enregistrer_decision',
    );
    expect((await tool('rendre_compte_chef', { texte: 'Avis rendu.' })).text).toContain(
      'aucune décision',
    );
    const done = await tool('enregistrer_decision', { titre: 'Garder 5 ans', source: 'RGPD' });
    expect(done.text).toContain('D-001');

    // Two at the same time never take the same number.
    const both = await Promise.all([
      orchestrator.recordDecision(designer.id, { titre: 'Bleu' }),
      orchestrator.recordDecision(jurist.id, { titre: 'Mentions légales' }),
    ]);
    expect(both.map((d) => d.id)).toEqual(['D-002', 'D-003']);
    await expect(orchestrator.recordDecision(dev.id, { titre: 'X' })).rejects.toThrow('métier');

    // No directeur here: the chef de projet presents them, all together and once.
    const chef = await orchestrator.create({ name: 'CP', role: 'chef-de-projet', command: ai() });
    const seen = () => output(chef.terminalId!).split('Présente-les-lui').length - 1;
    await until(() => orchestrator.list().every((a) => a.activity.state !== 'working'));
    await until(async () => {
      await orchestrator.presentDecisions();
      return seen() > 0;
    });
    expect(output(chef.terminalId!)).toContain('3 règles métier attendent');
    expect(output(chef.terminalId!)).toContain('SANS SOURCE');
    const file = path.join(workspace.statePath, 'decisions-presentees.json');
    await until(async () => (await fs.readFile(file, 'utf8').catch(() => '')).includes('D-003'));
    await until(() => orchestrator.get(chef.id)?.activity.state !== 'working');
    const shown = seen();
    await orchestrator.presentDecisions();
    await new Promise((r) => setTimeout(r, 500));
    expect(seen()).toBe(shown);

    // Its answer comes by the chef de projet, never by the team itself.
    await expect(orchestrator.decide('D-001', 'valider', undefined, jurist.id)).rejects.toThrow(
      'chef de projet',
    );
    const lead = startMcp(port, chef.id);
    await lead.call('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
    const answer = await lead.tool('trancher_decision', { decision: 'D-001', reponse: 'valider' });
    expect(answer.text).toContain('D-001 validée');
    expect((await orchestrator.metier()).decisions[0].status).toBe('validée');
  }, 30_000);

  it('tells the chef d’équipe what a member reports, and keeps it until the chef is free', async () => {
    await start();
    app = createApp({ terminals, orchestrator });
    await new Promise<void>((r) => app!.server.listen(0, '127.0.0.1', r));
    const { port } = app.server.address() as { port: number };
    const lead = await orchestrator.create({ name: 'ChefDev', role: 'chef-dev', command: ai() });
    await until(() => output(lead.terminalId!).includes('reçu : [Polyagent] Tu es'));
    const tester = await orchestrator.create({
      name: 'Testeur',
      role: 'testeur',
      command: ai(),
      parent: lead.id,
    });
    await until(() => output(tester.terminalId!).includes('reçu : [Polyagent] Tu es'));

    const { server, call, tool } = startMcp(port, tester.id, { POLYAGENT_OUTILS: 'membre' });
    await call('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
    server.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}
`,
    );
    const sent = await tool('rendre_compte_chef', {
      texte: 'Verdict : feu vert pour agent/pied, le build passe.',
    });
    expect(sent.isError).toBe(false);
    await until(() => output(lead.terminalId!).includes('te rend compte'));
    const told = output(lead.terminalId!);
    expect(told).toContain('Testeur (Testeur');
    expect(told).toContain('Verdict : feu vert pour agent/pied, le build passe.');

    // A report is not a question: nothing shown on the agent, and the file keeps it closed.
    expect(orchestrator.get(tester.id)?.ask).toBeUndefined();
    const file = path.join(workspace.statePath, 'questions.json');
    const saved = JSON.parse(await fs.readFile(file, 'utf8')) as {
      questions: { kind?: string; answeredAt?: number }[];
    };
    expect(saved.questions).toMatchObject([{ kind: 'rapport' }]);
    expect(saved.questions[0].answeredAt).toBeGreaterThan(0);

    // Kept in its notebook too, for whatever AI takes its task up next (ADR-0068).
    const notebook = await tool('memoire', { fichier: `agents/${tester.id}.md` });
    expect(notebook.text).toContain(
      '**Compte rendu au chef** : Verdict : feu vert pour agent/pied, le build passe.',
    );
    const noted = await tool('noter', {
      type: 'piege',
      titre: 'Port de l’API',
      texte: 'Le port 4000 est pris par Polyagent : prendre 6001.',
    });
    expect(noted.text).toBe('Noté dans la mémoire du projet : pieges/port-de-l-api.md.');
    expect((await tool('memoire', {})).text).toContain('- pieges/port-de-l-api.md : Port de l’API');
    expect((await tool('noter', { type: 'agent', texte: '' })).isError).toBe(true);

    // Empty or too long: refused.
    await expect(orchestrator.reportToChef(tester.id, '  ')).rejects.toThrow('vide');
    await expect(orchestrator.reportToChef(tester.id, 'x'.repeat(1501))).rejects.toThrow(
      'trop long',
    );
  }, 30_000);

  it('keeps the answer an agent proposes, typed only once the person accepts it (ADR-0046)', async () => {
    await start();
    const lead = await orchestrator.create({ name: 'ChefDev', role: 'chef-dev', command: ai() });
    await until(() => output(lead.terminalId!).includes('reçu : [Polyagent] Tu es'));
    const tester = await orchestrator.create({
      name: 'Testeur',
      role: 'testeur',
      command: ai(),
      parent: lead.id,
    });
    await until(() => output(tester.terminalId!).includes('reçu : [Polyagent] Tu es'));
    const asked = await orchestrator.ask(
      tester.id,
      'Quel port pour le serveur de test : 4000 ou 5000 ?',
      {
        defaut: '4000',
        raison: 'Le README le donne.',
      },
    );
    expect(asked.defaut).toBe('4000');
    // Nothing is answered alone: the question waits for the person.
    expect(orchestrator.get(tester.id)?.ask).toMatchObject({
      defaut: '4000',
      raison: 'Le README le donne.',
    });
    expect(output(tester.terminalId!)).not.toContain('Réponse de la personne');

    expect(await orchestrator.acceptDefault(tester.id, asked.id)).toBe('4000');
    await until(() => output(tester.terminalId!).includes('reçu : Réponse de la personne : 4000'));
    expect(orchestrator.get(tester.id)?.ask).toBeUndefined();
    // Answered: a second acceptance is refused.
    await expect(orchestrator.acceptDefault(tester.id, asked.id)).rejects.toThrow(/déjà eu/);

    // What stays the person's never gets a proposal.
    const merge = await orchestrator.ask(tester.id, 'Je fusionne la branche dans main ?', {
      defaut: 'oui',
    });
    expect(merge.defaut).toBeUndefined();
    expect(merge.refusedDefault).toContain('fusion');
    await expect(orchestrator.acceptDefault(tester.id, merge.id)).rejects.toThrow(
      /pas de réponse proposée/,
    );
  });

  it('never proposes an answer about a merge, a push, money, personal data or a removal', () => {
    expect(proposalOf('Quel composant : liste déroulante ou boutons ?', 'boutons')).toEqual({
      defaut: 'boutons',
    });
    // « maintenant » or « dropdown » are not « main » or a removal.
    expect(proposalOf('Je le fais maintenant avec un dropdown ?', 'oui').defaut).toBe('oui');
    for (const question of [
      'Je pousse la branche ?',
      'On fusionne ?',
      'Je supprime le dossier old ?',
      'J’achète le plan Pro ?',
      'Je garde les données personnelles des clients ?',
      'Quel budget pour les tests ?',
    ]) {
      expect(proposalOf(question, 'oui').defaut, question).toBeUndefined();
    }
    expect(proposalOf('Quel nom ?', 'x'.repeat(300)).defaut).toHaveLength(200);
    expect(proposalOf('Quel nom ?', '   ')).toEqual({});
  });

  it('types a delivered question again, once, when nobody answers it', async () => {
    await start();
    const lead = await orchestrator.create({ name: 'ChefDev', role: 'chef-dev', command: ai() });
    await until(() => output(lead.terminalId!).includes('reçu : [Polyagent] Tu es'));
    const tester = await orchestrator.create({
      name: 'Testeur',
      role: 'testeur',
      command: ai(),
      parent: lead.id,
    });
    await until(() => output(tester.terminalId!).includes('reçu : [Polyagent] Tu es'));
    await orchestrator.ask(tester.id, 'Quel port ?');
    await until(() => orchestrator.get(tester.id)?.ask?.delivered === true);

    // Not late yet: nothing is typed.
    await orchestrator.remindQuestions(Date.now());
    expect(output(lead.terminalId!)).not.toContain('RAPPEL');
    expect(orchestrator.get(tester.id)?.ask?.reminded).toBe(false);

    const later = Date.now() + QUESTION_REMINDER_MS + 1000;
    await orchestrator.remindQuestions(later);
    await until(() => output(lead.terminalId!).includes('RAPPEL, toujours sans réponse'));
    expect(orchestrator.get(tester.id)?.ask?.reminded).toBe(true);

    // Only once.
    const before = output(lead.terminalId!).split('RAPPEL').length;
    await orchestrator.remindQuestions(later + QUESTION_REMINDER_MS);
    expect(output(lead.terminalId!).split('RAPPEL').length).toBe(before);
  }, 30_000);

  it('reminds a member that worked, then stayed silent, to report to its chef — once', async () => {
    await start();
    const lead = await orchestrator.create({ name: 'ChefDev', role: 'chef-dev', command: ai() });
    await until(() => output(lead.terminalId!).includes('reçu : [Polyagent] Tu es'));
    const tester = await orchestrator.create({
      name: 'Testeur',
      role: 'testeur',
      command: ai(),
      parent: lead.id,
    });
    await until(() => output(tester.terminalId!).includes('reçu : [Polyagent] Tu es'));
    await until(() => orchestrator.get(tester.id)?.activity.state === 'idle');

    // Idle for a short while only: nothing is typed.
    await orchestrator.remindSilentMembers(Date.now());
    expect(output(tester.terminalId!)).not.toContain('compte rendu');

    const later = Date.now() + SILENT_MEMBER_MS + 1000;
    await orchestrator.remindSilentMembers(later);
    await until(() => output(tester.terminalId!).includes('rendre_compte_chef'));

    // Once.
    const before = output(tester.terminalId!).split('rendre_compte_chef').length;
    await orchestrator.remindSilentMembers(later + SILENT_MEMBER_MS);
    expect(output(tester.terminalId!).split('rendre_compte_chef').length).toBe(before);

    // A chef is never reminded this way.
    expect(output(lead.terminalId!)).not.toContain('rendre_compte_chef (ce que');
  }, 30_000);

  it('reminds a silent member before the idle sleep skips it', () => {
    // Checks run every minute: the latest reminder comes SILENT_MEMBER_MS + 60 s after the stop.
    expect(SILENT_MEMBER_MS + 60_000).toBeLessThan(DEFAULT_SLEEP_MS);
  });

  it('does not remind a member that reported to its chef, or that waits for an answer', async () => {
    await start();
    const lead = await orchestrator.create({ name: 'ChefDev', role: 'chef-dev', command: ai() });
    await until(() => output(lead.terminalId!).includes('reçu : [Polyagent] Tu es'));
    const reporter = await orchestrator.create({
      name: 'Rapporteur',
      role: 'testeur',
      command: ai(),
      parent: lead.id,
    });
    const asker = await orchestrator.create({
      name: 'Questionneur',
      role: 'testeur',
      command: ai(),
      parent: lead.id,
    });
    await until(() => output(reporter.terminalId!).includes('reçu : [Polyagent] Tu es'));
    await until(() => output(asker.terminalId!).includes('reçu : [Polyagent] Tu es'));
    await until(() => orchestrator.get(reporter.id)?.activity.state === 'idle');
    await until(() => orchestrator.get(asker.id)?.activity.state === 'idle');
    await orchestrator.reportToChef(reporter.id, 'Fini : le build passe.');
    await orchestrator.ask(asker.id, 'Quel port ?');

    await orchestrator.remindSilentMembers(Date.now() + SILENT_MEMBER_MS + 1000);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(output(reporter.terminalId!)).not.toContain('rendre_compte_chef (ce que');
    expect(output(asker.terminalId!)).not.toContain('rendre_compte_chef (ce que');
  }, 30_000);

  it('tells the chef de projet, once, when a member sends the same report three times', async () => {
    await start();
    const projet = await orchestrator.create({
      name: 'Chef',
      role: 'chef-de-projet',
      command: ai(),
    });
    const lead = await orchestrator.create({ name: 'ChefDev', role: 'chef-dev', command: ai() });
    const tester = await orchestrator.create({
      name: 'Testeur',
      role: 'testeur',
      command: ai(),
      parent: lead.id,
    });
    for (const agent of [projet, lead, tester]) {
      await until(() => output(agent.terminalId!).includes('reçu : [Polyagent] Tu es'));
      await until(() => orchestrator.get(agent.id)?.activity.state === 'idle');
    }
    // The terminal shows a line twice (typed, then echoed by the AI): count against a mark.
    const warned = () => output(projet.terminalId!).split('fois le même compte rendu').length - 1;

    // The chef d'équipe is told to pass a blocker up, every time.
    await orchestrator.reportToChef(tester.id, 'Bloqué : vite est introuvable.');
    await until(() => output(lead.terminalId!).includes('transmets-le au chef de projet'));

    // Twice is still a report, and another text starts the count again.
    await orchestrator.reportToChef(tester.id, 'Bloqué : vite est introuvable.');
    await orchestrator.reportToChef(tester.id, 'Autre sujet : le build passe.');
    await orchestrator.reportToChef(tester.id, 'Bloqué : vite est introuvable.');
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(warned()).toBe(0);

    // The third identical report in a row warns the chef de projet, with who and what.
    await orchestrator.reportToChef(tester.id, 'Bloqué : vite est introuvable.');
    await orchestrator.reportToChef(tester.id, 'Bloqué : vite est introuvable.');
    await until(() => warned() > 0);
    const told = output(projet.terminalId!);
    expect(told).toContain(`Testeur (Testeur, identifiant ${tester.id})`);
    expect(told).toContain('Bloqué : vite est introuvable.');

    // Told once: a fourth does not warn again.
    const once = warned();
    await orchestrator.reportToChef(tester.id, 'Bloqué : vite est introuvable.');
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(warned()).toBe(once);
  }, 60_000);

  it('refuses an empty question and a question longer than a line can carry', async () => {
    await start();
    const agent = await orchestrator.create({ name: 'Testeur', role: 'testeur', command: ai() });
    await expect(orchestrator.ask(agent.id, '   ')).rejects.toThrow('Question vide');
    await expect(orchestrator.ask(agent.id, 'x'.repeat(1501))).rejects.toThrow('trop longue');
    expect(orchestrator.get(agent.id)?.ask).toBeUndefined();
  });
});

describe('a build error shared by several agents', () => {
  const appFile = (agent: { worktreePath: string }) => path.join(agent.worktreePath, 'src/App.tsx');
  const typed = (id: string) => terminals.isBusy(id);

  it('is told to the chef de projet only, and the agents are left alone', async () => {
    await start({ feedbackDelayMs: 100 });
    // The fake AI runs in the foreground and echoes what it reads, like an AI CLI would.
    const chef = await orchestrator.create({
      name: 'Chef',
      role: 'chef-de-projet',
      command: ai(),
    });
    const a = await orchestrator.create({ name: 'Alice', role: 'dev-front', command: ai() });
    const b = await orchestrator.create({ name: 'Bob', role: 'dev-front', command: ai() });
    await until(() => [chef, a, b].every((x) => typed(x.terminalId!)));
    await until(() =>
      [chef, a, b].every((x) => output(x.terminalId!).includes('IA de test prête')),
    );
    await until(() => orchestrator.get(chef.id)?.activity.state === 'idle');

    // The same failure in both worktrees, as a missing tool in a shared folder would cause.
    await fs.writeFile(appFile(a), 'ERREUR\n');
    await fs.writeFile(appFile(b), 'ERREUR\n');
    await Promise.all([orchestrator.rebuild(a.id), orchestrator.rebuild(b.id)]);
    await until(() => output(chef.terminalId!).includes('de la même façon pour 2 agents'));
    await new Promise((r) => setTimeout(r, 500));
    expect(output(chef.terminalId!)).toMatch(/\((Alice, Bob|Bob, Alice)\)/);
    for (const agent of [a, b]) {
      expect(output(agent.terminalId!)).not.toContain('Le build échoue. Corrige');
      expect(orchestrator.get(agent.id)?.feedback).toMatchObject({ total: 0, attempts: 0 });
    }
    // Told once: the same error again does not repeat it.
    await orchestrator.rebuild(a.id);
    await new Promise((r) => setTimeout(r, 400));
    expect(
      output(chef.terminalId!).split('reçu : [Polyagent] Le build échoue de la même').length,
    ).toBe(2);

    // Bob is fixed: Alice's error is hers alone, she is told as usual.
    await fs.writeFile(appFile(b), 'export const ok = 1;\n');
    await orchestrator.rebuild(b.id);
    await orchestrator.rebuild(a.id);
    await until(() => output(a.terminalId!).includes('Le build échoue. Corrige'));
  }, 30_000);
});

describe('a build error that comes from the base branch (ADR-0043)', () => {
  const appFile = (agent: { worktreePath: string }) => path.join(agent.worktreePath, 'src/App.tsx');
  const typed = (id: string) => terminals.isBusy(id);

  it('is told to the chef de projet, not to the agent that did not change the file', async () => {
    await start({ feedbackDelayMs: 100 });
    // The chef starts from a base branch that builds: were it red too, the two agents would share
    // the error and the chef would be told of that one, not of the base branch's.
    const chef = await orchestrator.create({
      name: 'Chef',
      role: 'chef-de-projet',
      command: ai(),
    });
    // An error is merged into the base branch before the agent starts from it.
    const { simpleGit } = await import('simple-git');
    await fs.writeFile(path.join(workspace.appPath, 'src/App.tsx'), 'ERREUR\n');
    await simpleGit(workspace.projectPath).raw([
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@localhost',
      'commit',
      '-am',
      'Erreur fusionnée',
    ]);
    const a = await orchestrator.create({ name: 'Alice', role: 'dev-front', command: ai() });
    await until(() => [chef, a].every((x) => typed(x.terminalId!)));
    await until(() => [chef, a].every((x) => output(x.terminalId!).includes('IA de test prête')));
    await until(() => orchestrator.get(chef.id)?.activity.state === 'idle');

    // Alice's build fails on a file she did not change, like the base branch's.
    await orchestrator.rebuild(a.id);
    await until(() => output(chef.terminalId!).includes("sur des fichiers qu'il n'a pas modifiés"));
    await new Promise((r) => setTimeout(r, 500));
    expect(output(chef.terminalId!)).toContain('chez Alice');
    expect(output(a.terminalId!)).not.toContain('Le build échoue. Corrige');
    expect(orchestrator.get(a.id)?.feedback).toMatchObject({
      total: 0,
      attempts: 0,
      outOfScope: true,
    });
    expect(orchestrator.get(a.id)?.attention).toMatchObject({ kind: 'person' });

    // Told once: the same error again does not repeat it.
    await orchestrator.rebuild(a.id);
    await new Promise((r) => setTimeout(r, 400));
    expect(output(chef.terminalId!).split('reçu : [Polyagent] Le build échoue chez').length).toBe(
      2,
    );

    // Alice changes the file herself and it still fails: the error is hers, she is told.
    await fs.writeFile(appFile(a), 'ERREUR\n// la mienne\n');
    await orchestrator.rebuild(a.id);
    await until(() => output(a.terminalId!).includes('Le build échoue. Corrige'));
    expect(orchestrator.get(a.id)?.feedback.outOfScope).toBeFalsy();
  }, 30_000);
});

describe('closing a finished agent', () => {
  it('is left to the chefs: the chef de projet for any agent, a chef for its own', async () => {
    await start();
    const chef = await orchestrator.create({ name: 'Chef', role: 'chef-de-projet', command: ai() });
    const dev = await orchestrator.create({ name: 'Dev', role: 'dev-front', command: ai() });
    const other = await orchestrator.create({ name: 'Autre', role: 'dev-front', command: ai() });

    // An agent without chef's tools does not close anyone, nor a chef itself.
    await expect(orchestrator.closeFinished(other.id, dev.id)).rejects.toThrow(/ne ferme pas/);
    await expect(orchestrator.closeFinished(chef.id, chef.id)).rejects.toThrow(/ne ferme pas/);
    // The chef de projet may: the agent is just not finished (nothing merged).
    await expect(orchestrator.closeFinished(dev.id, chef.id)).rejects.toThrow(/n'est pas fini/);
    expect(orchestrator.get(dev.id)).toBeDefined();
  }, 30_000);
});

describe('the estimate of a task', () => {
  it('comes from the tasks of the same kind that agents reported before', async () => {
    const durations = new DurationLog(path.join(root, 'durees.json'), { minMs: 0 });
    await start({ durations });
    const lead = await orchestrator.create({ name: 'ChefDev', role: 'chef-dev', command: ai() });
    const agent = await orchestrator.create({
      name: 'Testeur',
      role: 'testeur',
      command: ai(),
      parent: lead.id,
      difficulty: 2,
    });
    await until(() => output(agent.terminalId!).includes('reçu : [Polyagent] Tu es'));
    await until(() => orchestrator.get(agent.id)?.activity.state === 'idle');
    // Nothing measured yet: no estimate, and none is invented.
    expect(orchestrator.get(agent.id)?.estimate).toBeUndefined();

    const task = async (report: string) => {
      await orchestrator.message(agent.id, 'Teste la page contact');
      await until(() => (orchestrator.get(agent.id)?.workedMs ?? 0) > 0);
      await until(() => orchestrator.get(agent.id)?.activity.state === 'idle');
      await orchestrator.reportToChef(agent.id, report);
    };
    await task('Premier verdict : la page contact passe.');
    expect(durations.list()).toHaveLength(1);
    // The task is over: the next one counts from zero.
    expect(orchestrator.get(agent.id)?.workedMs ?? 0).toBeLessThan(durations.list()[0].ms);
    expect(orchestrator.get(agent.id)?.estimate).toBeUndefined();

    await task('Second verdict : la page contact passe encore.');
    expect(durations.list()).toMatchObject([
      { role: 'testeur', difficulty: 2 },
      { role: 'testeur', difficulty: 2 },
    ]);
    expect(orchestrator.get(agent.id)?.estimate).toMatchObject({
      samples: 2,
      basis: 'rôle et difficulté',
    });
  }, 40_000);
});

describe('what is announced to the person', () => {
  it('says who reports and who asks, the questions as the most important', async () => {
    await start();
    const heard: { text: string; priority: string }[] = [];
    orchestrator.on('announce', (a: { text: string; priority: string }) => heard.push(a));
    const chef = await orchestrator.create({ name: 'Chef', role: 'chef-de-projet', command: ai() });
    const lead = await orchestrator.create({ name: 'ChefDev', role: 'chef-dev', command: ai() });
    const tester = await orchestrator.create({
      name: 'Testeur',
      role: 'testeur',
      command: ai(),
      parent: lead.id,
    });
    await until(() =>
      [chef, lead, tester].every((x) => output(x.terminalId!).includes('IA de test prête')),
    );

    // A member reports to its chef: heard, but it can wait.
    await orchestrator.reportToChef(tester.id, 'Verdict : la page contact passe.');
    expect(heard).toContainEqual({
      text: 'L’agent Testeur a rendu compte de son travail.',
      priority: 'low',
    });

    // A member's question goes to its chef d'équipe first: nothing for the person yet.
    await orchestrator.ask(tester.id, 'Quel port ?');
    expect(heard.filter((a) => a.text.includes('Testeur te pose'))).toEqual([]);

    // The chef de projet asks the person: the project is named, and it is urgent.
    await orchestrator.ask(chef.id, 'Quelle adresse e-mail afficher ?');
    // It names the agent that waits, so the answer can go back to it.
    expect(heard).toContainEqual({
      text: `Le chef de projet de ${orchestrator.project.name} te pose une question.`,
      priority: 'high',
      agent: { id: chef.id, name: 'Chef' },
    });
  }, 40_000);
});

describe('the auto mode', () => {
  const heard: { text: string; priority: string }[] = [];
  const asking = async (command: string, name: string) => {
    const agent = await orchestrator.create({ name, command: ai(`menu ${command}`.trim()) });
    await until(() => output(agent.terminalId!).includes('Do you want to proceed?'));
    return agent;
  };

  it('answers « yes, this once » to a command that only reads or checks, and writes it down', async () => {
    await start({ autoDelayMs: 50 });
    orchestrator.on('announce', (a: { text: string; priority: string }) => heard.push(a));
    expect(orchestrator.setAuto(true).auto).toBeGreaterThan(0);

    const agent = await asking('pnpm test', 'Verif');
    await until(() => output(agent.terminalId!).includes('choix : 1'));
    expect(orchestrator.project.autoLog).toMatchObject([
      { agent: agent.id, name: 'Verif', command: 'pnpm test' },
    ]);
    // Nobody is asked: no request goes up, nothing is announced to the person.
    expect(heard.filter((a) => a.text.includes('attend ta réponse'))).toEqual([]);
    // Written down just after the answer: the history may come a moment later.
    await until(() =>
      orchestrator
        .history(agent.id)
        .frames.some((f) => f.label === 'Validé automatiquement : pnpm test'),
    );
  }, 30_000);

  it('leaves to the person a command that is not on the list, as without the mode', async () => {
    await start({ autoDelayMs: 50 });
    const told: string[] = [];
    orchestrator.on('announce', (a: { text: string }) => told.push(a.text));
    orchestrator.setAuto(true);

    const agent = await asking('', 'Installe');
    await until(() => told.some((t) => t.includes('Installe') && t.includes('attend ta réponse')));
    await new Promise((r) => setTimeout(r, 600));
    expect(output(agent.terminalId!)).not.toContain('choix :');
    expect(orchestrator.project.autoLog ?? []).toEqual([]);
  }, 30_000);

  it('does nothing while it is off, even for a command without risk', async () => {
    await start({ autoDelayMs: 50 });
    const told: string[] = [];
    orchestrator.on('announce', (a: { text: string }) => told.push(a.text));
    expect(orchestrator.project.auto).toBeUndefined();

    const agent = await asking('pnpm test', 'Arrete');
    await until(() => told.some((t) => t.includes('Arrete') && t.includes('attend ta réponse')));
    await new Promise((r) => setTimeout(r, 600));
    expect(output(agent.terminalId!)).not.toContain('choix :');
  }, 30_000);

  it('turns off at once: a menu that comes after is no longer answered', async () => {
    await start({ autoDelayMs: 50 });
    orchestrator.setAuto(true);
    orchestrator.setAuto(false);
    expect(orchestrator.project.auto).toBeUndefined();
    const agent = await asking('git status', 'Statut');
    await new Promise((r) => setTimeout(r, 600));
    expect(output(agent.terminalId!)).not.toContain('choix :');
  }, 30_000);
});
