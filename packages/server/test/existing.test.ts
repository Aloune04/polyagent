import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { simpleGit } from 'simple-git';
import { Orchestrator } from '../src/agents.js';
import { TerminalManager } from '../src/terminals.js';
import { findApp, WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));
// A project build that ignores MULTI_IDE_OUT_DIR and writes to its usual dist folder.
const DIST_BUILD = [
  '-e',
  "const fs=require('fs');fs.mkdirSync('dist',{recursive:true});" +
    "fs.writeFileSync('dist/index.html',fs.readFileSync('src/App.tsx'))",
];

let tmp: string;
let repo: string;
let terminals: TerminalManager;
let orchestrator: Orchestrator;
let workspace: WorkspaceManager;

/** A real project: a backend, the web app in frontend/, its own history. */
async function makeRepo(): Promise<void> {
  repo = path.join(tmp, 'mon_projet');
  await fs.mkdir(path.join(repo, 'backend'), { recursive: true });
  await fs.writeFile(path.join(repo, 'backend', 'pom.xml'), '<project/>\n');
  await fs.writeFile(path.join(repo, 'README.md'), '# Mon projet\n');
  await fs.cp(TEMPLATE, path.join(repo, 'frontend'), { recursive: true });
  const git = simpleGit(repo);
  await git.init(['-b', 'trunk']);
  await git.addConfig('user.name', 'Alex');
  await git.addConfig('user.email', 'alex@example.com');
  await git.add('.');
  await git.commit('Premier commit');
  await git.commit('Deuxième commit', [], { '--allow-empty': null });
}

async function start(buildArgs = [FAKE_BUILD]) {
  terminals = new TerminalManager({ shell: 'bash' });
  workspace = new WorkspaceManager({
    root: path.join(tmp, 'ide'),
    template: TEMPLATE,
    project: repo,
    install: false,
  });
  orchestrator = new Orchestrator(workspace, terminals, {
    buildCommand: { cmd: process.execPath, args: buildArgs },
    watch: false,
    projectName: 'mon_projet',
  });
  await orchestrator.init();
  expect(orchestrator.project.message).toBeUndefined();
  expect(orchestrator.project.status).toBe('ready');
}

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-existing-'));
  await makeRepo();
});

afterEach(async () => {
  await orchestrator?.close();
  terminals?.killAll();
  await fs.rm(tmp, { recursive: true, force: true });
});

describe('working on an existing repository', () => {
  it('uses the repository itself, its branch and its web app folder', async () => {
    await start();
    expect(workspace.projectPath).toBe(repo);
    expect(workspace.appDir).toBe('frontend');
    expect(orchestrator.project).toMatchObject({
      name: 'mon_projet',
      baseBranch: 'trunk',
      baseCommits: 2,
    });

    const agent = await orchestrator.create({ name: 'Alice' });
    expect(orchestrator.get(agent.id)?.build.status).toBe('success');
    // The agent sees the whole repository, backend included.
    await fs.access(path.join(agent.worktreePath, 'backend', 'pom.xml'));

    // Schema and files are those of the web app, with paths relative to it.
    const graph = await orchestrator.graph(agent.id);
    expect(graph.nodes.map((n) => n.id)).toContain('src/App.tsx');
    const app = path.join(agent.worktreePath, 'frontend', 'src', 'App.tsx');
    await fs.writeFile(
      app,
      (await fs.readFile(app, 'utf8')).replace('Projet de démo', 'Mon titre'),
    );
    expect(await orchestrator.readFile(agent.id, 'src/App.tsx')).toMatchObject({
      path: 'src/App.tsx',
      changed: true,
    });
    await expect(orchestrator.readFile(agent.id, '../backend/pom.xml')).rejects.toThrow(
      /Chemin refusé/,
    );
  });

  it('commits as the repository owner and moves the checked-out branch on merge', async () => {
    await start();
    const agent = await orchestrator.create({ name: 'Alice' });
    const app = path.join(agent.worktreePath, 'frontend', 'src', 'App.tsx');
    await fs.writeFile(
      app,
      (await fs.readFile(app, 'utf8')).replace('Projet de démo', 'Mon titre'),
    );
    await orchestrator.rebuild(agent.id);
    await orchestrator.commit(agent.id, 'Nouveau titre');

    const git = simpleGit(repo);
    expect((await git.raw(['log', '-1', '--format=%an <%ae>', 'agent/alice'])).trim()).toBe(
      'Alex <alex@example.com>',
    );

    await orchestrator.merge(agent.id);
    expect(orchestrator.project.baseCommits).toBe(3);
    // trunk is checked out in the repository: its files follow.
    expect(await fs.readFile(path.join(repo, 'frontend', 'src', 'App.tsx'), 'utf8')).toContain(
      'Mon titre',
    );
    expect((await git.status()).isClean()).toBe(true);
    // The replay compares the web app with the base branch.
    const steps = orchestrator.history(agent.id).frames.length;
    const replay = await orchestrator.historyGraph(agent.id, steps - 1);
    expect(replay.nodes.find((n) => n.id === 'src/App.tsx')?.changed).toBe(false);
  });

  it('moves the base branch without touching the files when another branch is checked out', async () => {
    await start();
    const git = simpleGit(repo);
    await git.checkoutLocalBranch('autre');
    const agent = await orchestrator.create({ name: 'Bob' });
    const app = path.join(agent.worktreePath, 'frontend', 'src', 'App.tsx');
    await fs.writeFile(app, (await fs.readFile(app, 'utf8')).replace('Projet de démo', 'Bob'));
    await orchestrator.rebuild(agent.id);
    await orchestrator.commit(agent.id, 'Titre Bob');
    await orchestrator.merge(agent.id);

    expect(await git.show(['trunk:frontend/src/App.tsx'])).toContain('Bob');
    expect(await fs.readFile(path.join(repo, 'frontend', 'src', 'App.tsx'), 'utf8')).not.toContain(
      'Bob',
    );
    expect((await git.branchLocal()).current).toBe('autre');
  });

  it('skips agent branches left by an earlier session', async () => {
    await simpleGit(repo).branch(['agent/alice']);
    await start();
    const agent = await orchestrator.create({ name: 'Alice' });
    expect(agent.branch).toBe('agent/alice-2');
  });

  it('keeps the usual dist folder of a build that ignores MULTI_IDE_OUT_DIR', async () => {
    await start(DIST_BUILD);
    const agent = await orchestrator.create({ name: 'Alice' });
    expect(orchestrator.get(agent.id)?.build.status).toBe('success');
    const page = await fs.readFile(
      path.join(orchestrator.lastGoodDir(agent.id)!, 'index.html'),
      'utf8',
    );
    expect(page).toContain('Projet de démo');
  });

  it('explains a folder that is not a git repository', async () => {
    await fs.rm(path.join(repo, '.git'), { recursive: true, force: true });
    terminals = new TerminalManager({ shell: 'bash' });
    workspace = new WorkspaceManager({
      root: path.join(tmp, 'ide'),
      template: TEMPLATE,
      project: repo,
    });
    orchestrator = new Orchestrator(workspace, terminals, { watch: false });
    await orchestrator.init();
    expect(orchestrator.project.status).toBe('error');
    expect(orchestrator.project.message).toMatch(/n’est pas un dépôt git/);
  });
});

describe('finding the web app of a project', () => {
  it('prefers the project itself, then usual folder names', async () => {
    expect(await findApp(repo)).toBe('frontend');
    expect(await findApp(path.join(repo, 'frontend'))).toBe('');
    await fs.cp(TEMPLATE, path.join(repo, 'admin'), { recursive: true });
    expect(await findApp(repo)).toBe('frontend');
    expect(await findApp(repo, 'admin/')).toBe('admin');
    expect(await findApp(path.join(repo, 'frontend'), './')).toBe('');
  });

  it('refuses a given folder outside the project or without package.json', async () => {
    await expect(findApp(repo, '../ailleurs')).rejects.toThrow(/dans le projet/);
    await expect(findApp(repo, 'backend')).rejects.toThrow(/Aucun package.json/);
  });
});
