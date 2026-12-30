import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { simpleGit } from 'simple-git';
import type { AgentInfo, DifficultyModels } from '@multi-ide/shared';
import { Orchestrator, isFinished } from '../src/agents.js';
import type { BuildRunner } from '../src/build.js';
import { TerminalManager } from '../src/terminals.js';
import { WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));
const FAKE_TESTS = fileURLToPath(new URL('./fixtures-tests.mjs', import.meta.url));
const FAKE_CHECK = fileURLToPath(new URL('./fixtures-check.mjs', import.meta.url));

let root: string;
let terminals: TerminalManager;
let orchestrator: Orchestrator;
let workspace: WorkspaceManager;

async function start(
  maxFeedback?: number,
  difficultyModels?: DifficultyModels,
  testCommand?: { cmd: string; args: string[] },
) {
  terminals = new TerminalManager({ shell: 'bash' });
  workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
  orchestrator = new Orchestrator(workspace, terminals, {
    buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
    watch: false,
    feedbackDelayMs: 100,
    maxFeedback,
    testCommand,
    difficultyModels: difficultyModels && (() => difficultyModels),
  });
  await orchestrator.init();
  expect(orchestrator.project.status).toBe('ready');
}

const appFile = (agent: AgentInfo) => path.join(agent.worktreePath, 'src/App.tsx');
const mainApp = () => fs.readFile(path.join(workspace.projectPath, 'src/App.tsx'), 'utf8');

/** Edits App.tsx in the agent worktree, builds and commits. */
async function editAndCommit(agent: AgentInfo, edit: (app: string) => string) {
  const app = await fs.readFile(appFile(agent), 'utf8');
  await fs.writeFile(appFile(agent), edit(app));
  await orchestrator.rebuild(agent.id);
  return orchestrator.commit(agent.id);
}

/** Polls until the condition holds (terminal output and timers are asynchronous). */
async function until(check: () => boolean | Promise<boolean>, timeout = 5000) {
  const end = Date.now() + timeout;
  while (!(await check())) {
    if (Date.now() > end) throw new Error('Délai dépassé');
    await new Promise((r) => setTimeout(r, 50));
  }
}

function output(agent: AgentInfo): () => string {
  let text = '';
  terminals.attach(
    agent.terminalId!,
    (data) => (text += data),
    () => {},
  );
  return () => text;
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-'));
});

afterEach(async () => {
  await orchestrator?.close();
  terminals?.killAll();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('merge into main (phase 6)', () => {
  it('merges an agent branch and shows the others as behind', async () => {
    await start();
    const a = await orchestrator.create({ name: 'Alice' });
    const b = await orchestrator.create({ name: 'Bob' });
    await editAndCommit(a, (app) => app.replace('Projet de démo', 'Titre par Alice'));

    const before = orchestrator.project.baseCommits;
    const { agent, project } = await orchestrator.merge(a.id);
    expect(await mainApp()).toContain('Titre par Alice');
    expect(agent.commitsAhead).toBe(0);
    expect(project.baseCommits).toBe(before + 1);
    expect(orchestrator.get(b.id)?.commitsBehind).toBe(1);
  });

  it('does not build a finished agent again after a restart', async () => {
    await start();
    const a = await orchestrator.create({ name: 'Alice' });
    await orchestrator.create({ name: 'Bob' });
    await editAndCommit(a, (app) => app.replace('Projet de démo', 'Titre par Alice'));
    await orchestrator.merge(a.id);
    expect(isFinished(orchestrator.get(a.id)!)).toBe(true);

    await orchestrator.close();
    terminals.killAll();
    await start();
    // Bob has something left to check, so it builds; Alice merged everything, so it does not.
    const bob = orchestrator.list().find((x) => x.name === 'Bob')!;
    await until(() => (orchestrator.get(bob.id)?.build.run ?? 0) >= 1);
    // A restarted terminal first prints its prompt: the agent is at rest again a moment later.
    await until(() => orchestrator.get(a.id)?.activity.state === 'idle');
    const alice = orchestrator.get(a.id)!;
    expect(alice.merge.lastMergedAt).toBeGreaterThan(0);
    expect(isFinished(alice)).toBe(true);
    expect(alice.build.run).toBe(0);
  });

  it('closes an agent only once its work is merged', async () => {
    await start();
    const a = await orchestrator.create({ name: 'Alice' });
    await editAndCommit(a, (app) => app.replace('Projet de démo', 'Titre par Alice'));
    // Committed, not merged: closing it would lose its work.
    await expect(orchestrator.closeFinished(a.id)).rejects.toThrow(/n'est pas fini/);
    expect(orchestrator.get(a.id)).toBeDefined();

    await orchestrator.merge(a.id);
    // The terminal of a new agent shows its prompt first: it is at rest a moment later.
    await until(() => orchestrator.get(a.id)?.activity.state === 'idle');
    expect(await orchestrator.closeFinished(a.id)).toEqual({ closed: 'Alice' });
    expect(orchestrator.get(a.id)).toBeUndefined();
    expect(await workspace.agentBranches()).not.toContain(a.id);
  });

  it('knows an agent is finished only when it merged and nothing is left', () => {
    const base = {
      merge: { inProgress: false, conflicts: [], lastMergedAt: 1 },
      commitsAhead: 0,
      changedFiles: [],
    } as unknown as AgentInfo;
    expect(isFinished(base)).toBe(true);
    expect(isFinished({ ...base, merge: { inProgress: false, conflicts: [] } })).toBe(false);
    expect(isFinished({ ...base, commitsAhead: 1 })).toBe(false);
    expect(isFinished({ ...base, changedFiles: ['src/App.tsx'] })).toBe(false);
  });

  it('refuses to merge uncommitted work or an empty branch', async () => {
    await start();
    const a = await orchestrator.create({ name: 'Alice' });
    await expect(orchestrator.merge(a.id)).rejects.toThrow(/Rien à fusionner/);
    await fs.writeFile(appFile(a), 'export const x = 1;\n');
    await expect(orchestrator.merge(a.id)).rejects.toThrow(/Commitez/);
  });

  it('leaves conflicts to resolve, then merges both changes', async () => {
    await start();
    const a = await orchestrator.create({ name: 'Alice' });
    const b = await orchestrator.create({ name: 'Bob' });
    await editAndCommit(a, (app) => app.replace('Projet de démo', 'Titre par Alice'));
    await editAndCommit(b, (app) =>
      app.replace('Projet de démo', 'Titre par Bob').replace('Les agents', 'Bob et les agents'),
    );
    await orchestrator.merge(a.id);

    await expect(orchestrator.merge(b.id)).rejects.toThrow(/Conflit avec main dans : src\/App.tsx/);
    const conflicted = orchestrator.get(b.id)!;
    expect(conflicted.merge).toMatchObject({ inProgress: true, conflicts: ['src/App.tsx'] });
    expect(await mainApp()).not.toContain('Bob');
    // Conflict markers break the build, so nothing can be committed or merged yet.
    await expect(orchestrator.commit(b.id)).rejects.toThrow(/Conflits à résoudre/);

    // Resolve: keep Alice's title and Bob's text.
    const content = await fs.readFile(appFile(b), 'utf8');
    const resolved = content.replace(
      /<<<<<<< HEAD\n.*\n(.*)\n=======\n(.*)\n.*\n>>>>>>> main\n/,
      '$2\n$1\n',
    );
    expect(resolved).not.toContain('<<<<<<<');
    await fs.writeFile(appFile(b), resolved);

    await orchestrator.merge(b.id);
    const main = await mainApp();
    expect(main).toContain('Titre par Alice');
    expect(main).toContain('Bob et les agents');
    expect(orchestrator.get(b.id)?.merge.inProgress).toBe(false);
    // Bob's commit and the merge commit.
    expect(orchestrator.get(a.id)?.commitsBehind).toBe(2);
  }, 30_000);
});

describe('editing files from the IDE', () => {
  it('saves inside the worktree only', async () => {
    await start();
    const a = await orchestrator.create({ name: 'Alice' });
    const saved = await orchestrator.writeFile(a.id, 'src/New.ts', 'export const x = 1;\n');
    expect(saved).toMatchObject({ path: 'src/New.ts', changed: true });
    expect(orchestrator.get(a.id)?.build.stale).toBe(true);
    for (const bad of ['../escape.ts', '.git/config', '.GIT/config', 'node_modules/x.js', '']) {
      await expect(orchestrator.writeFile(a.id, bad, 'x')).rejects.toThrow(/Chemin refusé/);
    }
  });
});

describe('push (phase 6)', () => {
  it('pushes main to the remote and counts unpushed commits', async () => {
    await start();
    const remote = path.join(root, 'remote.git');
    await simpleGit().init(['--bare', remote]);
    await expect(orchestrator.push()).rejects.toThrow(/Aucun dépôt distant/);
    await expect(orchestrator.setRemote('--upload-pack=touch /tmp/x')).rejects.toThrow(/invalide/);

    let project = await orchestrator.setRemote(remote);
    expect(project.remoteUrl).toBe(remote);
    expect(project.unpushed).toBeUndefined();
    project = await orchestrator.push();
    expect(project.push.status).toBe('success');
    expect(project.unpushed).toBe(0);

    const a = await orchestrator.create({ name: 'Alice' });
    await editAndCommit(a, (app) => app.replace('Projet de démo', 'Titre par Alice'));
    expect((await orchestrator.merge(a.id)).project.unpushed).toBe(1);
    project = await orchestrator.push();
    expect(project.unpushed).toBe(0);
    const log = await simpleGit(remote).raw(['log', '--oneline', 'main']);
    expect(log).toContain('Alice');
  });

  it('never shows credentials of the remote url', async () => {
    await start();
    const project = await orchestrator.setRemote('https://user:secret@example.invalid/p.git');
    expect(project.remoteUrl).toBe('https://example.invalid/p.git');
    await expect(orchestrator.push()).rejects.toThrow(/Le push a échoué/);
    expect(JSON.stringify(orchestrator.project)).not.toContain('secret');
  });
});

describe('automatic feedback (phase 6)', () => {
  it('types build errors into the running agent once per failure', async () => {
    await start();
    // `cat` stands in for an agent CLI: it runs in the foreground and echoes what it reads.
    const a = await orchestrator.create({ name: 'Alice', command: 'cat' });
    const text = output(a);
    await until(() => terminals.isBusy(a.terminalId!));

    await fs.writeFile(appFile(a), 'ERREUR\n');
    await orchestrator.rebuild(a.id);
    await until(() => text().includes('[Multi-IDE] Le build échoue'));
    // Counted once the line is sent (its Enter follows the text).
    await until(() => orchestrator.get(a.id)?.feedback.total === 1);
    expect(orchestrator.get(a.id)?.feedback).toMatchObject({ total: 1, attempts: 1 });

    // Same errors again: not sent twice.
    await orchestrator.rebuild(a.id);
    await new Promise((r) => setTimeout(r, 300));
    expect(orchestrator.get(a.id)?.feedback.total).toBe(1);

    // A successful build resets the streak.
    await fs.writeFile(appFile(a), 'export const ok = 1;\n');
    await orchestrator.rebuild(a.id);
    expect(orchestrator.get(a.id)?.feedback.attempts).toBe(0);
  });

  it('goes up one model per exhausted attempt, then gives up at the strongest', async () => {
    await start(1);
    const a = await orchestrator.create({ name: 'Alice', command: 'cat' });
    await orchestrator.setModel(a.id, 'haiku');
    const text = output(a);
    await until(() => terminals.isBusy(a.terminalId!));

    // The very same errors every time: they are not sent twice, but a build that stays red once
    // the attempts are used up still goes up one model.
    const fail = async () => {
      await fs.writeFile(appFile(a), 'ERREUR\n');
      await orchestrator.rebuild(a.id);
    };

    await fail();
    await until(() => orchestrator.get(a.id)?.feedback.total === 1);
    expect(orchestrator.get(a.id)?.model).toBe('haiku');

    await fail();
    await until(() => orchestrator.get(a.id)?.model === 'sonnet');
    await until(() => orchestrator.get(a.id)?.feedback.total === 2);
    // Fresh attempts for the stronger model.
    expect(orchestrator.get(a.id)?.feedback).toMatchObject({ attempts: 1, gaveUp: false });
    expect(orchestrator.get(a.id)?.command).toContain('--model sonnet');
    expect(orchestrator.get(a.id)?.feedback).toMatchObject({
      escalations: 1,
      lastEscalation: { from: 'haiku', to: 'sonnet' },
    });

    await fail();
    await until(() => orchestrator.get(a.id)?.model === 'opus');
    await until(() => orchestrator.get(a.id)?.feedback.total === 3);

    // Nothing above opus: the auto-correction stops.
    await fail();
    await until(() => orchestrator.get(a.id)?.feedback.gaveUp === true);
    expect(orchestrator.get(a.id)).toMatchObject({ model: 'opus' });
    expect(orchestrator.get(a.id)?.feedback).toMatchObject({
      escalations: 2,
      lastEscalation: { from: 'sonnet', to: 'opus' },
    });
    expect(orchestrator.get(a.id)?.feedback.total).toBe(3);
    expect(text()).toContain('[Multi-IDE] Le build échoue');
  }, 30_000);

  it('waits for the agent to try again before going up a model', async () => {
    await start(1);
    const a = await orchestrator.create({ name: 'Alice', command: 'cat' });
    await orchestrator.setModel(a.id, 'haiku');
    await until(() => terminals.isBusy(a.terminalId!));

    await fs.writeFile(appFile(a), 'ERREUR\n');
    await orchestrator.rebuild(a.id);
    await until(() => orchestrator.get(a.id)?.feedback.total === 1);

    // The same failed build reported again, no build since the message: nothing happens.
    const inner = orchestrator as unknown as {
      sendBuildFeedback(agent: unknown): Promise<void>;
      agents: Map<string, unknown>;
    };
    const agent = inner.agents.get(a.id);
    await inner.sendBuildFeedback(agent);
    await inner.sendBuildFeedback(agent);
    expect(orchestrator.get(a.id)).toMatchObject({
      model: 'haiku',
      feedback: { attempts: 1, total: 1, gaveUp: false },
    });

    // The agent builds again and it is still red: now the model goes up.
    await orchestrator.rebuild(a.id);
    await until(() => orchestrator.get(a.id)?.model === 'sonnet');
  }, 30_000);

  it('climbs the ladder made of the models of the settings', async () => {
    await start(1, { 1: 'kimi-k3', 2: 'kimi-k3', 3: 'opus', 4: 'opus' });
    const a = await orchestrator.create({ name: 'Alice', command: 'cat' });
    await orchestrator.setModel(a.id, 'kimi-k3');
    await until(() => terminals.isBusy(a.terminalId!));

    await fs.writeFile(appFile(a), 'ERREUR\n');
    await orchestrator.rebuild(a.id);
    await until(() => orchestrator.get(a.id)?.feedback.total === 1);
    expect(orchestrator.get(a.id)?.model).toBe('kimi-k3');

    // `sonnet` is not in this ladder: kimi-k3 goes straight to opus.
    await orchestrator.rebuild(a.id);
    await until(() => orchestrator.get(a.id)?.model === 'opus');
    await until(() => orchestrator.get(a.id)?.feedback.total === 2);
  }, 30_000);

  it('treats red tests like a red build: errors sent, then a stronger model', async () => {
    await start(1, undefined, { cmd: process.execPath, args: [FAKE_TESTS] });
    const a = await orchestrator.create({ name: 'Alice', command: 'cat' });
    await orchestrator.setModel(a.id, 'haiku');
    const text = output(a);
    await until(() => terminals.isBusy(a.terminalId!));

    // The build passes, the tests do not: the preview is fine but the agent hears about it.
    await fs.writeFile(appFile(a), 'TESTROUGE\n');
    await orchestrator.rebuild(a.id);
    expect(orchestrator.get(a.id)?.build).toMatchObject({
      status: 'success',
      tests: { status: 'failed' },
    });
    await until(() => text().includes('[Multi-IDE] Les tests échouent'));
    await until(() => orchestrator.get(a.id)?.feedback.total === 1);

    // Still red tests after a new build: the model goes up.
    await orchestrator.rebuild(a.id);
    await until(() => orchestrator.get(a.id)?.model === 'sonnet');
    await until(() => orchestrator.get(a.id)?.feedback.total === 2);

    // Green tests end the streak.
    await fs.writeFile(appFile(a), 'export const ok = 1;\n');
    await orchestrator.rebuild(a.id);
    expect(orchestrator.get(a.id)?.feedback).toMatchObject({ attempts: 0, gaveUp: false });
  }, 30_000);

  it('treats a red declared check like red tests (ADR-0042)', async () => {
    await start(1);
    await orchestrator.setVerifications([
      { name: 'Tests backend', command: [process.execPath, FAKE_CHECK], files: 'backend/**' },
    ]);
    const a = await orchestrator.create({ name: 'Alice', command: 'cat' });
    await orchestrator.setModel(a.id, 'haiku');
    const text = output(a);
    await until(() => terminals.isBusy(a.terminalId!));
    const runner = (
      orchestrator as unknown as { agents: Map<string, { build: BuildRunner }> }
    ).agents.get(a.id)!.build;

    await fs.mkdir(path.join(a.worktreePath, 'backend'), { recursive: true });
    await fs.writeFile(path.join(a.worktreePath, 'backend/check.txt'), 'ROUGE');
    await runner.check(['backend/check.txt']);
    expect(orchestrator.get(a.id)?.build.checks?.[0]).toMatchObject({ status: 'failed' });
    await until(() => text().includes('La vérification « Tests backend » échoue'));
    await until(() => text().includes('CalculTest.addition'));
    await until(() => orchestrator.get(a.id)?.feedback.total === 1);

    // Still red at the next run of the check: the model goes up, as for a build.
    await runner.check(['backend/check.txt']);
    await until(() => orchestrator.get(a.id)?.model === 'sonnet');
    await until(() => orchestrator.get(a.id)?.feedback.total === 2);

    // Green ends the streak.
    await fs.writeFile(path.join(a.worktreePath, 'backend/check.txt'), 'ok');
    await runner.check(['backend/check.txt']);
    await until(() => orchestrator.get(a.id)?.feedback.attempts === 0);
    expect(orchestrator.get(a.id)?.build.checks?.[0]?.status).toBe('passed');
  }, 30_000);

  it('checks the criteria a declared check carries on the card of the agent (ADR-0042)', async () => {
    await start();
    await orchestrator.setVerifications([
      { name: 'Tests backend', command: [process.execPath, FAKE_CHECK], files: 'backend/**' },
    ]);
    const a = await orchestrator.create({ name: 'Alice' });
    const card = await orchestrator.board.create({
      title: 'Calcul',
      criteria: [{ text: 'Le backend calcule juste', verification: 'tests-backend' }],
    });
    await orchestrator.board.attachAgent(card.id, a.id);
    const runner = (
      orchestrator as unknown as { agents: Map<string, { build: BuildRunner }> }
    ).agents.get(a.id)!.build;
    const criterion = async () => (await orchestrator.board.card(card.id))?.criteria[0].checked;

    await fs.mkdir(path.join(a.worktreePath, 'backend'), { recursive: true });
    await fs.writeFile(path.join(a.worktreePath, 'backend/check.txt'), 'ok');
    await runner.check(['backend/check.txt']);
    await until(async () => (await criterion()) === true);

    await fs.writeFile(path.join(a.worktreePath, 'backend/check.txt'), 'ROUGE');
    await runner.check(['backend/check.txt']);
    await until(async () => (await criterion()) === false);
  }, 30_000);

  it('types the errors without terminal colors, which the AI would read as keys', async () => {
    await start();
    const a = await orchestrator.create({ name: 'Alice', command: 'cat' });
    const text = output(a);
    await until(() => terminals.isBusy(a.terminalId!));

    await fs.writeFile(appFile(a), 'COULEUR\n');
    await orchestrator.rebuild(a.id);
    await until(() => text().includes('COULEUR volontaire'));
    expect(orchestrator.get(a.id)?.build.errors.join('\n')).not.toContain('\x1b');
    expect(text()).not.toContain('[91m');
  });

  it('never types /model, which would save the model as the default of the person', async () => {
    await start(1);
    const a = await orchestrator.create({ name: 'Alice', command: 'cat' });
    const text = output(a);
    await until(() => terminals.isBusy(a.terminalId!));

    // Not a Claude Code: nothing to restart, the model is taken at the next start.
    const changed = await orchestrator.setModel(a.id, 'sonnet');
    expect(changed.live).toBe(false);
    expect(changed.info).toMatchObject({ model: 'sonnet', command: 'cat --model sonnet' });
    await new Promise((r) => setTimeout(r, 400));
    expect(text()).not.toContain('/model');
  }, 30_000);

  it('does not escalate an agent whose model is out of the ladder', async () => {
    await start(1);
    const a = await orchestrator.create({ name: 'Alice', command: 'cat' });
    await orchestrator.setModel(a.id, 'gpt-5.1-codex');
    await until(() => terminals.isBusy(a.terminalId!));

    await fs.writeFile(appFile(a), 'ERREUR\n');
    await orchestrator.rebuild(a.id);
    await until(() => orchestrator.get(a.id)?.feedback.total === 1);
    await orchestrator.rebuild(a.id);
    await until(() => orchestrator.get(a.id)?.feedback.gaveUp === true);
    expect(orchestrator.get(a.id)?.model).toBe('gpt-5.1-codex');
  }, 30_000);

  it('never types into a bare shell or when turned off', async () => {
    await start();
    const shell = await orchestrator.create({ name: 'Shell' });
    expect(shell.feedback.enabled).toBe(false);
    await orchestrator.setFeedback(shell.id, true);
    await fs.writeFile(appFile(shell), 'ERREUR\n');
    await orchestrator.rebuild(shell.id);
    await new Promise((r) => setTimeout(r, 300));
    expect(orchestrator.get(shell.id)?.feedback.total).toBe(0);

    const off = await orchestrator.create({ name: 'Off', command: 'cat' });
    await orchestrator.setFeedback(off.id, false);
    await fs.writeFile(appFile(off), 'ERREUR\n');
    await orchestrator.rebuild(off.id);
    await new Promise((r) => setTimeout(r, 300));
    expect(orchestrator.get(off.id)?.feedback.total).toBe(0);
  });
});

describe('feedback while the dependencies install again (ADR-0049)', () => {
  it('sends no build error during the install, and builds again after it', async () => {
    let installs = 0;
    let release: () => void = () => {};
    terminals = new TerminalManager({ shell: 'bash' });
    workspace = new WorkspaceManager({
      root,
      template: TEMPLATE,
      installer: async (appPath) => {
        installs += 1;
        if (installs > 1) await new Promise<void>((resolve) => (release = resolve));
        await fs.mkdir(path.join(appPath, 'node_modules'), { recursive: true });
      },
    });
    orchestrator = new Orchestrator(workspace, terminals, {
      buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
      watch: false,
      feedbackDelayMs: 100,
    });
    await orchestrator.init();
    const lock = path.join(workspace.appPath, 'package-lock.json');
    await fs.writeFile(lock, '{"lockfileVersion":3}');
    await orchestrator.followDependencies();

    const a = await orchestrator.create({ name: 'Alice', command: 'cat' });
    await until(() => terminals.isBusy(a.terminalId!));
    await fs.writeFile(lock, '{"lockfileVersion":3,"packages":{"x":{}}}');
    const installing = orchestrator.followDependencies();
    await fs.writeFile(appFile(a), 'ERREUR\n');
    await orchestrator.rebuild(a.id);
    await new Promise((r) => setTimeout(r, 400));
    expect(orchestrator.get(a.id)?.feedback.total).toBe(0);

    release();
    await installing;
    expect(installs).toBe(2);
    // The red build runs again once the dependencies are back, and its errors go now.
    await until(() => orchestrator.get(a.id)?.feedback.total === 1, 10_000);
  });
});
