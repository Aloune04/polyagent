import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { simpleGit } from 'simple-git';
import type { AgentInfo, BuildState, RoleInfo } from '@multi-ide/shared';
import { Orchestrator, toolsetEnv } from '../src/agents.js';
import { nearLimit, resetCooledEngines, noteUsage, coolEngine } from '../src/moteurs.js';
import { TerminalManager } from '../src/terminals.js';
import { WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));

let root: string;
let terminals: TerminalManager;
let orchestrator: Orchestrator;

async function start(watch = false) {
  terminals = new TerminalManager({ shell: 'bash' });
  const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
  orchestrator = new Orchestrator(workspace, terminals, {
    buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
    watch,
    debounceMs: 100,
    quietMs: 300,
  });
  await orchestrator.init();
  expect(orchestrator.project.status).toBe('ready');
  return workspace;
}

async function stop() {
  await orchestrator?.close();
  terminals?.killAll();
}

/** Resolves when an agent's build reaches a final status for a run >= minRun. */
function buildDone(id: string, minRun = 1): Promise<BuildState> {
  const current = orchestrator.get(id)?.build;
  if (current && current.run >= minRun && ['success', 'failed'].includes(current.status)) {
    return Promise.resolve(current);
  }
  return new Promise((resolve) => {
    const onAgent = (agent: AgentInfo) => {
      const b = agent.build;
      if (agent.id === id && b.run >= minRun && (b.status === 'success' || b.status === 'failed')) {
        orchestrator.off('agent', onAgent);
        resolve(b);
      }
    };
    orchestrator.on('agent', onAgent);
  });
}

const appFile = (agent: AgentInfo) => path.join(agent.worktreePath, 'src/App.tsx');

/** Polls until the condition holds (terminal output and timers are asynchronous). */
async function until(check: () => boolean | Promise<boolean>, timeout = 5000) {
  const end = Date.now() + timeout;
  while (!(await check())) {
    if (Date.now() > end) throw new Error('Délai dépassé');
    await new Promise((r) => setTimeout(r, 50));
  }
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-'));
});

afterEach(async () => {
  await stop();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('worktrees and git (phase 2)', () => {
  it('lets two agents edit the same file without interfering', async () => {
    const workspace = await start();
    const a = await orchestrator.create({ name: 'Alice', task: 'titre' });
    const b = await orchestrator.create({ name: 'Bob', task: 'texte' });
    await Promise.all([buildDone(a.id), buildDone(b.id)]);

    expect(a.branch).toBe('agent/alice');
    expect(b.branch).toBe('agent/bob');
    expect(a.worktreePath).not.toBe(b.worktreePath);

    const original = await fs.readFile(appFile(a), 'utf8');
    await fs.writeFile(appFile(a), original.replace('Projet de démo', 'Titre par Alice'));
    await fs.writeFile(appFile(b), original.replace('Les agents', 'Texte par Bob, les agents'));

    // Each worktree only sees its own change.
    expect(await fs.readFile(appFile(a), 'utf8')).not.toContain('Bob');
    expect(await fs.readFile(appFile(b), 'utf8')).not.toContain('Alice');

    const diffA = await orchestrator.diff(a.id);
    const diffB = await orchestrator.diff(b.id);
    expect(diffA.files).toEqual(['src/App.tsx']);
    expect(diffA.diff).toContain('+      <h1>Titre par Alice</h1>');
    expect(diffA.diff).not.toContain('Bob');
    expect(diffB.diff).toContain('Texte par Bob');
    expect(diffB.diff).not.toContain('Alice');

    for (const agent of [a, b]) {
      await orchestrator.rebuild(agent.id);
      const committed = await orchestrator.commit(agent.id, `travail de ${agent.name}`);
      expect(committed.commitsAhead).toBe(1);
      expect(committed.changedFiles).toEqual([]);
    }

    // The base branch is untouched and each branch holds its own commit.
    const git = simpleGit(workspace.projectPath);
    expect(await git.show(['main:src/App.tsx'])).toBe(original);
    expect(await git.show(['agent/alice:src/App.tsx'])).toContain('Titre par Alice');
    expect(await git.show(['agent/bob:src/App.tsx'])).toContain('Texte par Bob');
    expect(await git.show(['agent/bob:src/App.tsx'])).not.toContain('Alice');
  });

  it('includes new files in the diff and discards uncommitted changes', async () => {
    await start();
    const a = await orchestrator.create({ name: 'Agent' });
    await buildDone(a.id);
    const newFile = path.join(a.worktreePath, 'src/New.tsx');
    await fs.writeFile(newFile, 'export const x = 1;\n');
    await fs.appendFile(appFile(a), '// modifié\n');

    const diff = await orchestrator.diff(a.id);
    expect(diff.files.sort()).toEqual(['src/App.tsx', 'src/New.tsx']);

    const after = await orchestrator.discard(a.id);
    expect(after.changedFiles).toEqual([]);
    await expect(fs.access(newFile)).rejects.toThrow();
    expect(await fs.readFile(appFile(a), 'utf8')).not.toContain('modifié');
  });

  it('removes the worktree and branch with the agent', async () => {
    const workspace = await start();
    const a = await orchestrator.create({ name: 'Temp' });
    await buildDone(a.id);
    await orchestrator.remove(a.id);
    expect(orchestrator.list()).toHaveLength(0);
    await expect(fs.access(a.worktreePath)).rejects.toThrow();
    const branches = await simpleGit(workspace.projectPath).branchLocal();
    expect(branches.all).toEqual(['main']);
    expect(terminals.list()).toHaveLength(0);
  });

  it('finishes removing an agent whose folder was in use at the next start', async () => {
    const workspace = await start();
    const a = await orchestrator.create({ name: 'Occupe' });
    await buildDone(a.id);
    // Windows: a program still running in the folder makes its removal fail, by git (here a
    // lock) and by Node (EBUSY).
    const git = simpleGit(workspace.projectPath);
    await git.raw(['worktree', 'lock', a.worktreePath]);
    const rm = fs.rm.bind(fs);
    const busy = vi.spyOn(fs, 'rm').mockImplementation(async (target, options) => {
      if (target === a.worktreePath) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
      return rm(target, options);
    });
    await orchestrator.remove(a.id);
    busy.mockRestore();
    expect(orchestrator.list()).toHaveLength(0);
    await expect(fs.access(a.worktreePath)).resolves.toBeUndefined();
    await stop();
    await git.raw(['worktree', 'unlock', a.worktreePath]);

    await start();
    expect(orchestrator.list()).toHaveLength(0);
    await expect(fs.access(a.worktreePath)).rejects.toThrow();
    expect((await git.branchLocal()).all).toEqual(['main']);
  });

  it('tells the page an agent is gone even when its cleanup fails', async () => {
    await start();
    const a = await orchestrator.create({ name: 'Fantome' });
    await buildDone(a.id);
    const removed: string[] = [];
    orchestrator.on('agent-removed', (id: string) => removed.push(id));
    const rm = fs.rm.bind(fs);
    const failing = vi.spyOn(fs, 'rm').mockImplementation(async (target, options) => {
      if (String(target).includes(path.join('builds', a.id))) throw new Error('disque plein');
      return rm(target, options);
    });
    await expect(orchestrator.remove(a.id)).rejects.toThrow('disque plein');
    failing.mockRestore();
    expect(removed).toEqual([a.id]);
    expect(orchestrator.list()).toHaveLength(0);
  });

  it('restores agents after a restart', async () => {
    await start();
    const a = await orchestrator.create({ name: 'Persistant', task: 'survivre' });
    await buildDone(a.id);
    await stop();

    await start();
    const restored = orchestrator.list();
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({ id: a.id, name: 'Persistant', task: 'survivre' });
    expect(restored[0].terminalId).toBeTruthy();
  });

  it('opens the agent terminal inside its worktree', async () => {
    await start();
    const a = await orchestrator.create({ name: 'Shell' });
    await buildDone(a.id);
    const out = await new Promise<string>((resolve) => {
      let buffer = '';
      terminals.attach(
        a.terminalId!,
        (d) => {
          buffer += d;
          if (buffer.includes('PWD=') && buffer.includes(`${a.worktreePath}\r\n`)) resolve(buffer);
        },
        () => {},
      );
      terminals.write(a.terminalId!, 'echo PWD=; pwd\r');
    });
    expect(out).toContain(a.worktreePath);
  });
});

describe('builds and statuses (phase 3)', () => {
  it('keeps the last good build when a build fails', async () => {
    await start(true);
    const a = await orchestrator.create({ name: 'Builder' });
    const first = await buildDone(a.id);
    expect(first.status).toBe('success');
    const lastGood = path.join(root, 'state/builds', a.id, 'last-good/index.html');
    const good = await fs.readFile(lastGood, 'utf8');

    // The watcher picks up the broken file and rebuilds on its own.
    const original = await fs.readFile(appFile(a), 'utf8');
    await fs.writeFile(appFile(a), `${original}\n// ERREUR\n`);
    const failed = await buildDone(a.id, first.run + 1);
    expect(failed.status).toBe('failed');
    expect(failed.errors.join('\n')).toContain('ERREUR volontaire');
    expect(await fs.readFile(lastGood, 'utf8')).toBe(good);

    // Committing broken code is refused.
    await expect(orchestrator.commit(a.id)).rejects.toThrow(/build a échoué/);

    // Fixing it updates the preview.
    await fs.writeFile(appFile(a), `${original}\n// corrigé\n`);
    const fixed = await buildDone(a.id, failed.run + 1);
    expect(fixed.status).toBe('success');
    expect(await fs.readFile(lastGood, 'utf8')).toContain('corrigé');
    const committed = await orchestrator.commit(a.id, 'correction');
    expect(committed.commitsAhead).toBe(1);
  });

  it('builds a consistent copy of the sources even if they change during the build', async () => {
    process.env.FIXTURE_BUILD_DELAY_MS = '400';
    try {
      await start(true);
      const a = await orchestrator.create({ name: 'Rapide' });
      const first = await buildDone(a.id);
      const original = await fs.readFile(appFile(a), 'utf8');
      const lastGood = path.join(root, 'state/builds', a.id, 'last-good/index.html');

      await fs.writeFile(appFile(a), `${original}\n// v1\n`);
      // Wait for the v1 build to start, then edit again before it finishes.
      await new Promise<void>((resolve) => {
        const check = () =>
          orchestrator.get(a.id)?.build.status === 'building' ? resolve() : setTimeout(check, 10);
        check();
      });
      await fs.writeFile(appFile(a), `${original}\n// v2\n`);

      const v1 = await buildDone(a.id, first.run + 1);
      // The v1 build only saw v1, and reports that newer changes are pending.
      expect(v1.status).toBe('success');
      expect(v1.stale).toBe(true);
      const final = await buildDone(a.id, first.run + 2);
      expect(final.status).toBe('success');
      expect(final.stale).toBe(false);
      const content = await fs.readFile(lastGood, 'utf8');
      expect(content).toContain('v2');
      expect(content).not.toContain('v1');
    } finally {
      delete process.env.FIXTURE_BUILD_DELAY_MS;
    }
  });

  it('refuses to commit while a build is pending', async () => {
    await start(true);
    const a = await orchestrator.create({ name: 'Pressé' });
    await buildDone(a.id);
    await fs.appendFile(appFile(a), '// changement\n');
    await new Promise((r) => setTimeout(r, 50));
    await expect(orchestrator.commit(a.id)).rejects.toThrow(/build est en cours/);
  });
});

describe('choice of AI, model and shell', () => {
  it('passes the model to the AI and keeps it after a restart', async () => {
    await start();
    const a = await orchestrator.create({
      name: 'Opus',
      command: 'echo',
      model: 'opus',
      shell: 'sh',
    });
    expect(a).toMatchObject({ command: 'echo --model opus', model: 'opus' });
    await buildDone(a.id);
    await stop();
    await start();
    expect(orchestrator.get(a.id)).toMatchObject({ command: 'echo --model opus', model: 'opus' });
  });

  it('refuses a model that is not a plain name, or an unknown shell', async () => {
    await start();
    for (const model of ['opus; rm -rf ~', '--dangerously-skip-permissions', '$(whoami)']) {
      await expect(orchestrator.create({ command: 'claude', model })).rejects.toThrow(
        /Nom de modèle invalide/,
      );
    }
    await expect(orchestrator.create({ command: 'claude', shell: 'inconnu' })).rejects.toThrow(
      /Terminal inconnu/,
    );
    // A fake agent or a bare shell has no model to take.
    const fake = await orchestrator.create({ fake: 'composant', model: 'opus' });
    expect(fake.model).toBeUndefined();
    expect(fake.command).not.toContain('--model');
    expect(orchestrator.list()).toHaveLength(1);
  });
});

describe('provider of Claude Code (ADR-0036)', () => {
  const providers = {
    forRole: (role?: string) =>
      role === 'testeur' ? { id: 'deepseek' as const, name: 'DeepSeek' } : undefined,
    ready: (id: string) => (id === 'deepseek' ? 'DeepSeek' : undefined),
    env: (id: string) =>
      id === 'deepseek'
        ? { ANTHROPIC_BASE_URL: 'https://fournisseur.test/anthropic', ANTHROPIC_API_KEY: null }
        : undefined,
  };

  async function startWithProviders() {
    terminals = new TerminalManager({ shell: 'bash' });
    const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
    orchestrator = new Orchestrator(workspace, terminals, {
      buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
      debounceMs: 100,
      quietMs: 300,
      providers,
    });
    await orchestrator.init();
  }

  it('opens the terminal of Claude Code with the provider, and keeps it after a restart', async () => {
    const before = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = 'cle-anthropic-du-pc';
    try {
      await startWithProviders();
      // A Claude Code that is not installed: the shell comes back, its variables can be read.
      const a = await orchestrator.create({
        name: 'Eco',
        command: 'claude-absent-du-test',
        provider: 'deepseek',
      });
      expect(a.provider).toEqual({ id: 'deepseek', name: 'DeepSeek' });
      const terminalId = orchestrator.get(a.id)!.terminalId!;
      let output = '';
      terminals.attach(
        terminalId,
        (data) => (output += data),
        () => {},
      );
      // Arithmetic expansion: the marks only show in the output, not in the echoed line.
      terminals.write(
        terminalId,
        'echo "u=$ANTHROPIC_BASE_URL k=${ANTHROPIC_API_KEY:-aucune} $((40+2))"\r',
      );
      // The whole line, not just « 42 »: the prompt of a machine can hold those digits (a host
      // name like ip-10-0-42-7) and the test went on before the echo had run.
      await until(() => output.includes('k=aucune 42'));
      expect(output).toContain('u=https://fournisseur.test/anthropic k=aucune 42');
      await stop();
      await startWithProviders();
      expect(orchestrator.get(a.id)?.provider).toEqual({ id: 'deepseek', name: 'DeepSeek' });
    } finally {
      if (before === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = before;
    }
  });

  it('refuses a provider that is not ready, and gives none to another AI', async () => {
    await startWithProviders();
    await expect(orchestrator.create({ command: 'claude', provider: 'kimi' })).rejects.toThrow(
      /Fournisseur kimi pas prêt/,
    );
    const codex = await orchestrator.create({ command: 'codex', provider: 'deepseek' });
    expect(codex.provider).toBeUndefined();
    const anthropic = await orchestrator.create({
      command: 'claude-absent-du-test',
      provider: 'anthropic',
    });
    expect(anthropic.provider).toBeUndefined();
  });
});

describe('engine of a role (ADR-0068)', () => {
  it('launches Codex with its profile, falls back when not signed in, removes the profile', async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-home-'));
    const engines = vi.fn((): ('codex' | 'claude')[] => ['codex', 'claude']);
    const make = async () => {
      terminals = new TerminalManager({ shell: 'bash' });
      const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
      orchestrator = new Orchestrator(workspace, terminals, {
        buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
        debounceMs: 100,
        quietMs: 300,
        engines,
        codexHome: home,
        hasProgram: async () => true,
      });
      await orchestrator.init();
    };
    try {
      await make();
      // Not signed in: the next engine of the role.
      const claude = await orchestrator.create({ name: 'Sans Codex', wait: false });
      expect(claude.command).toMatch(/^claude\b/);
      await fs.writeFile(path.join(home, 'auth.json'), JSON.stringify({ auth_mode: 'chatgpt' }));
      const a = await orchestrator.create({ name: 'Codeur', wait: false });
      const name = /^codex --profile (polyagent-[0-9a-f]{8}-codeur)$/.exec(a.command ?? '')?.[1];
      expect(name).toBeDefined();
      const profile = await fs.readFile(path.join(home, `${name}.config.toml`), 'utf8');
      expect(profile).toContain('[mcp_servers.polyagent]');
      expect(profile).toContain('POLYAGENT_AGENT = "codeur"');
      expect(profile).toContain('trust_level = "trusted"');
      expect(profile).toContain('codex-notify.mjs');
      // Its tool set, as under Claude Code: an agent without a role only asks questions.
      expect(profile).toContain('POLYAGENT_OUTILS = "membre"');
      await orchestrator.remove(a.id);
      await expect(fs.access(path.join(home, `${name}.config.toml`))).rejects.toThrow();
    } finally {
      await fs.rm(home, { recursive: true, force: true });
    }
  });
});

describe('tool set of an agent, whatever its AI', () => {
  it('gives the chefs their tools, the Direction tab and the members theirs', () => {
    const role = (tools?: RoleInfo['tools']): RoleInfo => ({
      id: 'r',
      name: 'R',
      description: '',
      instructions: '',
      source: 'polyagent',
      tools,
    });
    expect(toolsetEnv(role('polyagent'))).toEqual({});
    expect(toolsetEnv(role('direction'))).toEqual({ POLYAGENT_OUTILS: 'direction' });
    expect(toolsetEnv(role())).toEqual({ POLYAGENT_OUTILS: 'membre' });
    expect(toolsetEnv(role('polyagent'), 'ecrit')).toEqual({ POLYAGENT_METIER: 'ecrit' });
    expect(toolsetEnv(role(), 'lit')).toEqual({ POLYAGENT_OUTILS: 'membre' });
    expect(toolsetEnv(undefined)).toEqual({ POLYAGENT_OUTILS: 'membre' });
  });
});

describe('« Mes IA » for the agents (ADR-0069)', () => {
  it('gives a new agent the first AI of the list, its key by the terminal and a key helper', async () => {
    terminals = new TerminalManager({ shell: 'bash' });
    const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
    orchestrator = new Orchestrator(workspace, terminals, {
      buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
      debounceMs: 100,
      quietMs: 300,
      hasProgram: async () => true,
      myAis: async () => [
        { id: 'pause', name: 'En pause', engine: 'codex', ready: false, subscription: true },
        {
          id: 'claude-2',
          name: 'Claude par clé',
          engine: 'claude',
          ready: true,
          subscription: false,
          key: 'claude',
        },
      ],
      providers: {
        forRole: () => undefined,
        ready: () => undefined,
        env: (id) => (id === 'claude-2' ? { POLYAGENT_ANTHROPIC_KEY: 'cle-de-test' } : undefined),
      },
    });
    await orchestrator.init();
    const a = await orchestrator.create({ name: 'Cle' });
    expect(a.command).toMatch(/^claude\b/);
    expect(a.provider).toEqual({ id: 'claude-2', name: 'Claude par clé' });
    // The key is in no file: the helper reads it from the terminal.
    const hooks = await fs.readFile(path.join(workspace.statePath, 'hooks', 'cle.json'), 'utf8');
    expect(JSON.parse(hooks).apiKeyHelper).toContain('POLYAGENT_ANTHROPIC_KEY');
    expect(hooks).not.toContain('cle-de-test');
    const terminalId = orchestrator.get(a.id)!.terminalId!;
    let output = '';
    terminals.attach(
      terminalId,
      (data) => (output += data),
      () => {},
    );
    terminals.write(terminalId, 'echo "k=$POLYAGENT_ANTHROPIC_KEY $((40+2))"\r');
    await until(() => output.includes('k=cle-de-test 42'));
  });
});

describe('AIs permitted to a project or a role (ADR-0069, step 3)', () => {
  it('never goes outside them, and tells why when none can serve', async () => {
    terminals = new TerminalManager({ shell: 'bash' });
    const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
    orchestrator = new Orchestrator(workspace, terminals, {
      buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
      debounceMs: 100,
      quietMs: 300,
      hasProgram: async () => true,
      myAis: async () => [
        { id: 'codex-1', name: 'Codex', engine: 'codex', ready: true, subscription: true },
        {
          id: 'claude-2',
          name: 'Claude par clé',
          engine: 'claude',
          ready: true,
          subscription: false,
        },
      ],
    });
    await orchestrator.init();
    // Unknown AIs are dropped.
    let state = await orchestrator.setAiRestriction({ projet: ['claude-2', 'inconnue'] });
    expect(state.restriction).toEqual({ projet: ['claude-2'], roles: {} });
    // The permitted AI, even if not first in « Mes IA ».
    const a = await orchestrator.create({ name: 'Permis' });
    expect(a.provider).toEqual({ id: 'claude-2', name: 'Claude par clé' });
    await expect(orchestrator.create({ name: 'Tapé', command: 'codex' })).rejects.toThrow(
      'limité à certaines IA',
    );
    await expect(orchestrator.create({ name: 'Choisi', ia: 'codex-1' })).rejects.toThrow(
      'pas permise',
    );
    // A shell without AI stays possible.
    const shell = await orchestrator.create({ name: 'Shell', command: '' });
    expect(shell.command).toBeUndefined();
    // A role limited to an AI the project does not permit: none, nothing created.
    await orchestrator.setAiRestriction({
      projet: ['claude-2'],
      roles: { 'dev-front': ['codex-1'] },
    });
    await expect(orchestrator.create({ name: 'Front', role: 'dev-front' })).rejects.toThrow(
      'Aucune IA permise',
    );
    expect(orchestrator.list().some((x) => x.name === 'Front')).toBe(false);
    // The agents already outside are shown.
    state = await orchestrator.setAiRestriction({ projet: ['codex-1'] });
    expect(state.outside).toEqual([{ id: a.id, name: 'Permis', ai: 'Claude par clé' }]);
  });
});

describe('OpenCode as an engine (ADR-0068)', () => {
  it('writes its MCP configuration, named by the terminal, and removes it with the agent', async () => {
    terminals = new TerminalManager({ shell: 'bash' });
    const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
    orchestrator = new Orchestrator(workspace, terminals, {
      buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
      debounceMs: 100,
      quietMs: 300,
      engines: () => ['opencode'],
      hasProgram: async () => true,
    });
    await orchestrator.init();
    const a = await orchestrator.create({ name: 'Libre' });
    expect(a.command).toBe('opencode');
    const file = path.join(workspace.statePath, 'opencode', 'libre.json');
    const config = JSON.parse(await fs.readFile(file, 'utf8')) as {
      mcp: { polyagent: { environment: Record<string, string> } };
    };
    expect(config.mcp.polyagent.environment.POLYAGENT_AGENT).toBe('libre');
    const terminalId = orchestrator.get(a.id)!.terminalId!;
    let output = '';
    terminals.attach(
      terminalId,
      (data) => (output += data),
      () => {},
    );
    terminals.write(terminalId, 'echo "cfg=$OPENCODE_CONFIG $((40+2))"\r');
    await until(() => output.includes('libre.json 42'));
    expect(output).toContain(`cfg=${file} 42`);
    await orchestrator.remove(a.id);
    await expect(fs.access(file)).rejects.toThrow();
  });
});

describe('subscription limits with simulated terminals', () => {
  afterEach(() => resetCooledEngines());

  async function subscriptions(startWithCodex = false) {
    const lines: string[] = [];
    let busy = false;
    let feed: (text: string) => void;
    terminals = new TerminalManager();
    let next = 0;
    vi.spyOn(terminals, 'create').mockImplementation(() => ({
      id: String(++next),
      pid: 1,
      title: 'simulation',
      rows: 24,
      cols: 80,
      createdAt: Date.now(),
      exited: false,
    }));
    vi.spyOn(terminals, 'whenReady').mockResolvedValue(true);
    vi.spyOn(terminals, 'attach').mockImplementation((_id, onData) => {
      feed = onData;
      return () => {};
    });
    vi.spyOn(terminals, 'isBusy').mockImplementation(async () => busy);
    vi.spyOn(terminals, 'write').mockImplementation((_id, line) => {
      lines.push(line);
      if (line === '\x03') busy = false;
      if (/^(claude|codex) /.test(line)) {
        busy = true;
        feed('Ready');
      }
    });
    const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
    const home = path.join(root, 'claude-home');
    await fs.mkdir(home);
    await fs.writeFile(
      path.join(home, 'settings.json'),
      JSON.stringify({ statusLine: { type: 'command', command: 'my-bar' } }),
    );
    const choices = [
      { id: 'claude', name: 'Claude', engine: 'claude' as const, ready: true, subscription: true },
      { id: 'key', name: 'Clé', engine: 'codex' as const, ready: true, subscription: false },
      { id: 'codex', name: 'Codex', engine: 'codex' as const, ready: true, subscription: true },
    ];
    orchestrator = new Orchestrator(workspace, terminals, {
      buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
      quietMs: 20,
      limitSettleMs: 30,
      quotaRetryMs: 80,
      readyTimeoutMs: 2000,
      claudeHome: home,
      codexHome: path.join(root, 'codex-home'),
      myAis: async () => choices,
    });
    await orchestrator.init();
    const a = await orchestrator.create({
      name: 'Quota',
      ia: startWithCodex ? 'codex' : undefined,
    });
    await until(() => orchestrator.get(a.id)?.activity.state === 'idle');
    return { a, lines, choices, workspace, output: (s: string) => feed(s) };
  }

  it('moves an idle agent before its next message, exactly once, without an extra Claude turn', async () => {
    const { a, lines, choices, workspace } = await subscriptions();
    const settings = JSON.parse(
      await fs.readFile(path.join(workspace.statePath, 'hooks', a.id + '.json'), 'utf8'),
    );
    expect(settings.statusLine.command).toContain('--forward | ( my-bar )');
    expect(settings.hooks.StopFailure).toBeDefined();
    const file = path.join(a.worktreePath, 'en-cours.txt');
    await fs.writeFile(file, 'en cours');
    orchestrator.hookEvent(a.id, { hook_event_name: 'UserPromptSubmit' });
    orchestrator.hookEvent(a.id, {
      hook_event_name: 'ClaudeUsage',
      window: 'five_hour',
      used_percentage: 90,
      resets_at: Math.floor(Date.now() / 1000) + 600,
    });
    expect(nearLimit('claude')).toBe(true);
    expect(orchestrator.get(a.id)?.activity.state).toBe('working');
    expect(lines).toHaveLength(1);
    // What it does is said while it works, no longer once stopped (ADR-0078).
    orchestrator.hookEvent(a.id, { hook_event_name: 'PreToolUse', tool_name: 'Grep' });
    expect(orchestrator.get(a.id)?.doing).toBe('Cherche dans les fichiers');
    orchestrator.hookEvent(a.id, { hook_event_name: 'Stop' });
    await until(() => orchestrator.get(a.id)?.activity.state === 'idle');
    expect(orchestrator.get(a.id)?.doing).toBeUndefined();
    choices[2].ready = false;
    await orchestrator.message(a.id, 'Sans secours');
    expect(lines).toContain('Sans secours');
    choices[2].ready = true;
    await orchestrator.setAiRestriction({ projet: ['claude'] });
    await orchestrator.message(a.id, 'Claude uniquement');
    expect(lines).toContain('Claude uniquement');
    await orchestrator.setAiRestriction({ projet: [] });
    orchestrator.hookEvent(a.id, { hook_event_name: 'UserPromptSubmit' });
    expect((await orchestrator.message(a.id, 'Reprends les relances')).held).toBeTruthy();
    expect(lines.some((l) => l.includes('Reprends les relances'))).toBe(false);
    orchestrator.hookEvent(a.id, { hook_event_name: 'Stop' });
    await until(() => lines.some((l) => l.includes('Reprends les relances')), 10000);
    expect(lines.filter((l) => l.includes('Reprends les relances'))).toHaveLength(1);
    expect(lines.find((l) => l.includes('Reprends les relances'))).toContain('.polyagent/agent.md');
    expect(lines.filter((l) => l.startsWith('codex '))).toHaveLength(1);
    expect(orchestrator.get(a.id)?.provider?.id).toBe('codex');
    expect(await fs.readFile(file, 'utf8')).toBe('en cours');
    expect(await fs.readFile(path.join(a.worktreePath, '.polyagent/agent.md'), 'utf8')).toContain(
      'en-cours.txt',
    );
    expect((await orchestrator.create({ name: 'Suivant' })).provider?.id).toBe('codex');
  }, 30000);

  it('pauses cleanly near the quota when no other AI is free, then resumes from the handoff', async () => {
    const { a, lines, choices } = await subscriptions();
    choices[1].ready = false;
    choices[2].ready = false;
    const notices: string[] = [];
    orchestrator.on('announce', (e: { text: string }) => notices.push(e.text));
    const end = Math.floor(Date.now() / 1000) + 600;
    noteUsage('claude', 300, 92, end);
    await orchestrator.checkQuotaPause();
    expect(lines.some((l) => l.includes('Le quota de Claude Code a dépassé 90 %'))).toBe(true);
    expect(notices.some((t) => t.includes('se mettent en veille'))).toBe(true);
    // Its turn and its handoff, then half a minute of quiet: it sleeps.
    orchestrator.hookEvent(a.id, { hook_event_name: 'UserPromptSubmit' });
    orchestrator.hookEvent(a.id, { hook_event_name: 'Stop' });
    await until(() => orchestrator.get(a.id)?.activity.state === 'idle');
    await orchestrator.checkQuotaPause(Date.now() + 10_000);
    expect(orchestrator.get(a.id)?.sleep).toBeUndefined();
    await orchestrator.checkQuotaPause(Date.now() + 31_000);
    expect(orchestrator.get(a.id)?.sleep).toBe('veille');
    // A message waits for its wake, never wakes it.
    expect((await orchestrator.message(a.id, 'Après la pause')).held).toContain('en pause');
    expect(orchestrator.get(a.id)?.sleep).toBe('veille');
    await orchestrator.checkQuotaPause(end * 1000 + 61_000);
    await until(() => lines.some((l) => l.includes('Le quota est revenu')), 10000);
    await until(() => lines.some((l) => l.includes('Après la pause')), 10000);
    expect(orchestrator.get(a.id)?.sleep).toBeUndefined();
  }, 30000);

  it('can hand Codex back to Claude and keeps using the last available reserve', async () => {
    const { a, lines } = await subscriptions(true);
    const end = Math.floor(Date.now() / 1000) + 600;
    noteUsage('codex', 300, 91, end);
    noteUsage('claude', 300, 92, end);
    await orchestrator.message(a.id, 'Utilise le solde');
    expect(orchestrator.get(a.id)?.provider?.id).toBe('codex');
    resetCooledEngines();
    noteUsage('codex', 300, 91, end);
    await orchestrator.message(a.id, 'Reviens sur Claude');
    expect(orchestrator.get(a.id)?.provider?.id).toBe('claude');
    expect(lines.filter((l) => l.includes('Reviens sur Claude'))).toHaveLength(1);
  }, 30000);

  it('uses a third configured provider when both subscriptions are exhausted', async () => {
    const { a, lines } = await subscriptions();
    coolEngine('codex', Date.now() + 60000);
    coolEngine('claude', Date.now() + 60000);
    await orchestrator.message(a.id, 'Utilise le dernier fournisseur');
    expect(orchestrator.get(a.id)?.provider?.id).toBe('key');
    expect(orchestrator.get(a.id)?.terminalId).not.toBe(a.terminalId);
    expect(lines.filter((l) => l.includes('Utilise le dernier fournisseur'))).toHaveLength(1);
  }, 30000);

  it('rechecks other providers before the blocked account resets', async () => {
    const { a, lines, choices } = await subscriptions();
    choices[1].ready = false;
    choices[2].ready = false;
    const notices: string[] = [];
    orchestrator.on('announce', (m) => notices.push(m.text));
    orchestrator.hookEvent(a.id, { hook_event_name: 'UserPromptSubmit' });
    orchestrator.hookEvent(a.id, {
      hook_event_name: 'StopFailure',
      error: 'rate_limit',
      last_assistant_message: "You've hit your 5-hour limit · resets 6:40pm (Europe/Paris)",
    });
    await until(() => notices.some((t) => t.includes('aucune autre IA')));
    expect(lines).toHaveLength(1);
    choices[2].ready = true;
    await until(() => lines.some((l) => l.includes('Tu reprends le travail')), 10000);
    expect(orchestrator.get(a.id)?.provider?.id).toBe('codex');
  }, 30000);

  it('handles a fresh StopFailure even without a readable terminal, ignoring generic 429s and past limits', async () => {
    const { a, lines, output, choices } = await subscriptions();
    choices[1].ready = false;
    const refusal = "You've hit your 5-hour limit · resets 6:40pm (Europe/Paris)";
    output(refusal);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(lines).toHaveLength(1);
    orchestrator.hookEvent(a.id, { hook_event_name: 'UserPromptSubmit' });
    orchestrator.hookEvent(a.id, {
      hook_event_name: 'StopFailure',
      error: 'rate_limit',
      last_assistant_message: 'API Error: 429 rate_limit_error',
    });
    expect(orchestrator.get(a.id)?.activity.state).toBe('idle');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(lines).toHaveLength(1);
    orchestrator.hookEvent(a.id, { hook_event_name: 'UserPromptSubmit' });
    orchestrator.hookEvent(a.id, {
      hook_event_name: 'StopFailure',
      error: 'rate_limit',
      last_assistant_message: refusal,
    });
    output('> ');
    await until(() => lines.some((l) => l.includes('Tu reprends le travail')), 10000);
    expect(orchestrator.get(a.id)?.provider?.id).toBe('codex');
    expect(lines.filter((l) => l.startsWith('codex '))).toHaveLength(1);
  }, 30000);
});

describe('switch of AI on a usage limit (ADR-0068)', () => {
  it('hands the task to Codex when Claude Code reaches its limit, nothing lost', async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-home-'));
    const bin = await fs.mkdtemp(path.join(os.tmpdir(), 'fausse-ia-'));
    // A Claude Code that resumes a conversation showing an old limit (seen on a real project:
    // five agents switched at once), then, asked something, says its limit is reached now.
    await fs.writeFile(
      path.join(bin, 'claude'),
      '#!/bin/sh\necho "You\'ve hit your 5-hour limit · resets 5:50pm (Europe/Paris)"\necho "> "\nread line\necho "Je travaille"\nsleep 0.3\necho "Claude usage limit reached. Your limit will reset at 3pm."\nexec sleep 600\n',
      { mode: 0o755 },
    );
    await fs.writeFile(path.join(home, 'auth.json'), JSON.stringify({ auth_mode: 'chatgpt' }));
    const before = process.env.PATH;
    process.env.PATH = `${bin}${path.delimiter}${before}`;
    const { resetCooledEngines, engineCooledUntil } = await import('../src/moteurs.js');
    resetCooledEngines();
    try {
      terminals = new TerminalManager({ shell: 'bash' });
      const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
      orchestrator = new Orchestrator(workspace, terminals, {
        buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
        debounceMs: 100,
        quietMs: 300,
        engines: () => [],
        claudeHome: home,
        codexHome: home,
        hasProgram: async () => true,
        limitSettleMs: 200,
      });
      await orchestrator.init();
      const a = await orchestrator.create({ name: 'Quota', command: 'claude' });
      await fs.writeFile(path.join(a.worktreePath, 'en-cours.txt'), 'pas commité');
      // What the person decided with Claude Code, in the conversation it keeps on the disk.
      const kept = path.join(home, 'projects', a.worktreePath.replace(/[^a-zA-Z0-9]/g, '-'));
      await fs.mkdir(kept, { recursive: true });
      await fs.writeFile(
        path.join(kept, 'c.jsonl'),
        `${JSON.stringify({ type: 'user', message: { content: 'Garde le bouton bleu' } })}\n`,
      );
      // The old limit shown again at start changes nothing.
      await new Promise((resolve) => setTimeout(resolve, 1500));
      expect(orchestrator.get(a.id)?.command).toMatch(/^claude\b/);
      expect(engineCooledUntil('claude')).toBeUndefined();
      await orchestrator.message(a.id, 'Continue la tâche');
      await until(() => /^codex --profile /.test(orchestrator.get(a.id)?.command ?? ''), 30_000);

      // The log comes last, once the agent file and its notebook are written.
      const log = path.join(workspace.statePath, 'bascules.jsonl');
      await until(async () => (await fs.readFile(log, 'utf8').catch(() => '')).includes('codex'));
      expect(engineCooledUntil('claude')).toBeGreaterThan(Date.now());
      const switches = await fs.readFile(log, 'utf8');
      expect(JSON.parse(switches.trim())).toMatchObject({
        agent: a.id,
        from: 'claude',
        to: 'codex',
        limit: true,
      });
      const brief = await fs.readFile(path.join(a.worktreePath, '.polyagent/agent.md'), 'utf8');
      expect(brief).toContain('IA précédente : Claude Code ; remplacée par Codex');
      expect(brief).toContain('en-cours.txt');
      expect(brief).toContain('Les derniers échanges avec l’IA précédente');
      expect(brief).toContain('> Garde le bouton bleu');
      // Nothing erased: the file still there, not committed.
      expect(await fs.readFile(path.join(a.worktreePath, 'en-cours.txt'), 'utf8')).toBe(
        'pas commité',
      );
      const notebook = await orchestrator.readMemory(`agents/${a.id}.md`);
      expect(notebook.text).toContain('**Bascule d’IA** : Claude Code → Codex');
    } finally {
      process.env.PATH = before;
      resetCooledEngines();
      await fs.rm(home, { recursive: true, force: true });
      await fs.rm(bin, { recursive: true, force: true });
    }
  });
});

describe('activity of the AI (frise)', () => {
  it('shows an agent waiting on its question, then working again once answered', async () => {
    await start();
    // The terminal copies the environment when it starts: a short pause between edits.
    process.env.FAKE_AGENT_PAUSE_MS = '200';
    const a = await orchestrator
      .create({ name: 'Curieux', fake: 'question' })
      .finally(() => delete process.env.FAKE_AGENT_PAUSE_MS);
    const waiting = () => orchestrator.get(a.id)?.activity;
    await until(() => waiting()?.state === 'waiting', 20_000);
    expect(waiting()?.question).toMatch(/^Voulez-vous que j’ajoute aussi un lien vers l’aide \?/);

    terminals.write(a.terminalId!, 'o\r');
    const footer = path.join(a.worktreePath, 'src/components/Footer.tsx');
    await until(async () => (await fs.readFile(footer, 'utf8')).includes('Aide'), 20_000);
    await until(() => waiting()?.state === 'idle', 20_000);
    expect(waiting()?.question).toBeUndefined();
  });
});

describe('state of Claude Code by its hooks (ADR-0048)', () => {
  it('launches Claude Code with its hooks, follows those it posts, and removes them with it', async () => {
    await start();
    const a = await orchestrator.create({ name: 'Crochet', command: 'claude', shell: 'sh' });
    const file = a.command?.match(/--settings "([^"]+)"/)?.[1];
    expect(file).toBeTruthy();
    const settings = JSON.parse(await fs.readFile(file!, 'utf8')) as {
      hooks: Record<string, { hooks: { type: string; url: string }[] }[]>;
    };
    expect(settings.hooks.Notification[0].hooks[0]).toMatchObject({ type: 'http' });
    expect(settings.hooks.Notification[0].hooks[0].url).toContain(`/api/agents/${a.id}/etat`);
    // The guards of ADR-0056 go with the hooks.
    const guards = settings as unknown as {
      permissions: { deny: string[]; disableBypassPermissionsMode: string };
    };
    expect(guards.permissions.deny).toContain('Bash(git push:*)');
    expect(guards.permissions.disableBypassPermissionsMode).toBe('disable');

    orchestrator.hookEvent(a.id, {
      hook_event_name: 'Notification',
      notification_type: 'permission_prompt',
      message: 'Claude needs your permission to use Bash',
    });
    expect(orchestrator.get(a.id)?.activity).toMatchObject({
      state: 'waiting',
      question: 'Claude needs your permission to use Bash',
    });
    expect(() => orchestrator.hookEvent('inconnu', {})).toThrow(/introuvable/);
    // An agent that is not Claude Code has no hooks.
    const other = await orchestrator.create({ name: 'Autre', command: 'echo', shell: 'sh' });
    expect(other.command).not.toContain('--settings');

    await orchestrator.remove(a.id);
    await expect(fs.stat(file!)).rejects.toThrow();
  });
});

describe('preparation of the worktree (ADR-0049)', () => {
  it('prepares the worktree before the AI, holds the AI when it fails, and tidies on removal', async () => {
    await start();
    await orchestrator.setPreparation({
      setup: 'echo "$POLYAGENT_AGENT" > prepare.txt; test -f "$POLYAGENT_WORKTREE/permis.txt"',
      cleanup: `echo "$POLYAGENT_AGENT" > "${root}/range.txt"`,
    });
    const a = await orchestrator.create({ name: 'Prepa', command: 'cat', shell: 'sh' });
    await until(() => orchestrator.get(a.id)?.preparation?.status === 'failed', 20_000);
    expect((await fs.readFile(path.join(a.worktreePath, 'prepare.txt'), 'utf8')).trim()).toBe(
      'prepa',
    );

    // Fixed, the preparation goes through and the AI starts (`cat` stands in for an AI: it stays).
    await fs.writeFile(path.join(a.worktreePath, 'permis.txt'), '');
    expect((await orchestrator.retryPreparation(a.id)).preparation).toBeUndefined();
    await expect(orchestrator.launchAnyway(a.id)).rejects.toThrow(/Aucune préparation/);

    // Or the person starts it without.
    const b = await orchestrator.create({ name: 'Sans', command: 'cat', shell: 'sh' });
    await until(() => orchestrator.get(b.id)?.preparation?.status === 'failed', 20_000);
    expect((await orchestrator.launchAnyway(b.id)).preparation).toBeUndefined();

    await orchestrator.remove(a.id);
    expect((await fs.readFile(path.join(root, 'range.txt'), 'utf8')).trim()).toBe('prepa');
  }, 60_000);
});
