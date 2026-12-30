import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { simpleGit } from 'simple-git';
import type { AgentInfo } from '@multi-ide/shared';
import { Orchestrator, readyToMerge } from '../src/agents.js';
import { gitHubReader, gitHubRepo, readCiEnabled, type CiReading } from '../src/ci.js';
import { TerminalManager } from '../src/terminals.js';
import { WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));

/** A fake GitHub answering the two routes of a commit's checks. */
function fakeGitHub(runs: unknown[], statuses: unknown[] = [], status = 200) {
  const asked: { url: string; auth?: string }[] = [];
  const fetchImpl = (async (url: string, init?: { headers?: Record<string, string> }) => {
    asked.push({ url, auth: init?.headers?.Authorization });
    const body = url.includes('/check-runs') ? { check_runs: runs } : { statuses };
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { fetchImpl, asked };
}

describe('reading the continuous integration of a commit (ADR-0044)', () => {
  it('finds the GitHub repository of a remote, nothing for another host', () => {
    expect(gitHubRepo('https://github.com/Aloune04/polyagent.git')).toBe('Aloune04/polyagent');
    expect(gitHubRepo('https://x-access-token:abc@github.com/a/b')).toBe('a/b');
    expect(gitHubRepo('git@github.com:a/b.git')).toBe('a/b');
    expect(gitHubRepo('https://gitlab.com/a/b.git')).toBeUndefined();
    expect(gitHubRepo('/tmp/remote.git')).toBeUndefined();
    expect(gitHubRepo(undefined)).toBeUndefined();
  });

  it('says pending while a check runs, failure with the failed ones, success when all pass', async () => {
    const running = fakeGitHub([
      { name: 'build', status: 'completed', conclusion: 'success' },
      { name: 'tests', status: 'in_progress', conclusion: null },
    ]);
    const read = gitHubReader(() => 'jeton', running.fetchImpl, 'https://api.test');
    expect(await read('a/b', 'abc')).toEqual({ status: 'pending', failed: [], total: 2 });
    expect(running.asked[0]).toEqual({
      url: 'https://api.test/repos/a/b/commits/abc/check-runs?per_page=100',
      auth: 'Bearer jeton',
    });

    const red = fakeGitHub(
      [
        { name: 'build', status: 'completed', conclusion: 'success' },
        { name: 'tests', status: 'completed', conclusion: 'failure', html_url: 'https://g/1' },
      ],
      [{ context: 'ci/legacy', state: 'error', target_url: null }],
    );
    expect(await gitHubReader(() => undefined, red.fetchImpl)('a/b', 'abc')).toEqual({
      status: 'failure',
      failed: [{ name: 'tests', url: 'https://g/1' }, { name: 'ci/legacy' }],
      total: 3,
    });

    const green = fakeGitHub([{ name: 'build', status: 'completed', conclusion: 'skipped' }]);
    expect((await gitHubReader(() => undefined, green.fetchImpl)('a/b', 'abc')).status).toBe(
      'success',
    );
    const none = fakeGitHub([]);
    expect((await gitHubReader(() => undefined, none.fetchImpl)('a/b', 'abc')).status).toBe('none');
  });

  it('tells which rights the token lacks', async () => {
    const refused = fakeGitHub([], [], 403);
    await expect(gitHubReader(() => 'x', refused.fetchImpl)('a/b', 'abc')).rejects.toThrow(
      /Checks/,
    );
  });
});

describe('the branches of the agents in continuous integration (ADR-0044)', () => {
  let root: string;
  let terminals: TerminalManager;
  let orchestrator: Orchestrator;
  let readings: CiReading[];
  let asked: string[];

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-ci-'));
    readings = [];
    asked = [];
  });

  afterEach(async () => {
    await orchestrator?.close();
    terminals?.killAll();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  async function start() {
    terminals = new TerminalManager({ shell: 'bash' });
    const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
    orchestrator = new Orchestrator(workspace, terminals, {
      buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
      watch: false,
      ciPollMs: 30,
      feedbackDelayMs: 50,
      maxFeedback: 1,
      ciRepo: (url) => (url ? 'moi/projet' : undefined),
      ciReader: async (repo, sha) => {
        asked.push(`${repo}@${sha}`);
        return readings.shift() ?? { status: 'pending', failed: [], total: 1 };
      },
    });
    await orchestrator.init();
    return workspace;
  }

  async function until(check: () => boolean | Promise<boolean>, timeout = 8000) {
    const end = Date.now() + timeout;
    while (!(await check())) {
      if (Date.now() > end) throw new Error('Délai dépassé');
      await new Promise((r) => setTimeout(r, 30));
    }
  }

  async function commitWork(agent: AgentInfo, title: string) {
    const file = path.join(agent.worktreePath, 'src/App.tsx');
    await fs.writeFile(
      file,
      (await fs.readFile(file, 'utf8')).replace(/Projet de démo|Titre 1/, title),
    );
    await orchestrator.rebuild(agent.id);
    return orchestrator.commit(agent.id);
  }

  it('pushes the branch of an agent that is done, then reads its checks until they end', async () => {
    const workspace = await start();
    const remote = path.join(root, 'remote.git');
    await simpleGit().init(['--bare', remote]);
    await orchestrator.setRemote(remote);
    const a = await orchestrator.create({ name: 'Alice' });

    // Off by default: nothing leaves.
    await commitWork(a, 'Titre 1');
    await new Promise((r) => setTimeout(r, 200));
    expect(orchestrator.get(a.id)?.ci).toBeUndefined();
    expect(await readCiEnabled(workspace.statePath)).toBe(false);

    readings.push(
      { status: 'none', failed: [], total: 0 },
      { status: 'pending', failed: [], total: 2 },
      { status: 'failure', failed: [{ name: 'tests', url: 'https://g/1' }], total: 2 },
    );
    expect((await orchestrator.setCiEnabled(true)).ci).toBe(true);
    expect(await readCiEnabled(workspace.statePath)).toBe(true);
    await until(() => orchestrator.get(a.id)?.ci?.status === 'failure');
    const sha = (await simpleGit(a.worktreePath).revparse(['HEAD'])).trim();
    expect(orchestrator.get(a.id)?.ci).toMatchObject({
      sha,
      failed: [{ name: 'tests', url: 'https://g/1' }],
    });
    expect(asked).toEqual([`moi/projet@${sha}`, `moi/projet@${sha}`, `moi/projet@${sha}`]);
    // The agent's branch is on the remote, the base branch is not.
    const branches = await simpleGit(remote).raw(['branch', '--list']);
    expect(branches).toContain(a.branch);
    expect(branches).not.toContain('main');

    // A new commit is pushed and read again; green ends the readings.
    readings.push({ status: 'success', failed: [], total: 2 });
    await commitWork(a, 'Titre 2');
    await until(() => orchestrator.get(a.id)?.ci?.status === 'success');
    expect(orchestrator.get(a.id)?.ci?.sha).not.toBe(sha);
    const count = asked.length;
    await new Promise((r) => setTimeout(r, 200));
    expect(asked).toHaveLength(count);
  }, 30_000);

  it('says when the commit never gets a check', async () => {
    await start();
    const remote = path.join(root, 'remote.git');
    await simpleGit().init(['--bare', remote]);
    await orchestrator.setRemote(remote);
    await orchestrator.setCiEnabled(true);
    for (let i = 0; i < 5; i++) readings.push({ status: 'none', failed: [], total: 0 });
    const a = await orchestrator.create({ name: 'Alice' });
    await commitWork(a, 'Titre');
    await until(() => orchestrator.get(a.id)?.ci?.status === 'none');
    expect(orchestrator.get(a.id)?.ci?.message).toContain('flux d’intégration continue');
  }, 30_000);
  it('sends a red CI to the agent, and holds « ready to merge » until it is green', async () => {
    await start();
    const remote = path.join(root, 'remote.git');
    await simpleGit().init(['--bare', remote]);
    await orchestrator.setRemote(remote);
    await orchestrator.setCiEnabled(true);
    readings.push({
      status: 'failure',
      failed: [{ name: 'tests-integration', url: 'https://github.com/moi/projet/runs/7' }],
      total: 1,
    });
    const a = await orchestrator.create({ name: 'Alice', command: 'cat' });
    let text = '';
    terminals.attach(
      a.terminalId!,
      (data) => (text += data),
      () => {},
    );
    await until(() => terminals.isBusy(a.terminalId!));
    await commitWork(a, 'Titre 1');
    await until(() => orchestrator.get(a.id)?.ci?.status === 'failure');
    await until(() => text.includes('intégration continue échoue sur ta branche'));
    expect(text).toContain('https://github.com/moi/projet/runs/7');
    await until(() => orchestrator.get(a.id)?.feedback.total === 1);
    // Committed and built, but its CI is red: not ready to merge.
    expect(orchestrator.get(a.id)?.attention?.reason ?? '').not.toContain('branche prête');

    // The agent fixes it: a new push, green, the streak ends and the branch is ready.
    readings.push({ status: 'success', failed: [], total: 1 });
    await commitWork(a, 'Titre 2');
    await until(() => orchestrator.get(a.id)?.ci?.status === 'success');
    expect(orchestrator.get(a.id)?.ci?.run).toBe(2);
    await until(() => orchestrator.get(a.id)?.feedback.attempts === 0);
    await until(() => orchestrator.get(a.id)?.attention?.reason.includes('branche prête') === true);
  }, 30_000);
});

describe('a branch ready to merge (ADR-0044)', () => {
  const info = (over: Partial<AgentInfo>): AgentInfo =>
    ({
      commitsAhead: 1,
      changedFiles: [],
      build: { status: 'success', run: 1, errors: [], output: '', stale: false },
      ...over,
    }) as AgentInfo;

  it('needs a green CI only when the project asks for it, and never a red light check', () => {
    expect(readyToMerge(info({}))).toBe(true);
    expect(readyToMerge(info({}), true)).toBe(false);
    const ci = { sha: 'abc', run: 1, failed: [], total: 1, at: 0 };
    expect(readyToMerge(info({ ci: { ...ci, status: 'pending' } }), true)).toBe(false);
    expect(readyToMerge(info({ ci: { ...ci, status: 'success' } }), true)).toBe(true);
    // A project without any CI is not held back by the setting.
    expect(readyToMerge(info({ ci: { ...ci, status: 'none' } }), true)).toBe(true);
    const red = { id: 't', name: 'T', status: 'failed' as const, run: 1, errors: [], output: '' };
    expect(
      readyToMerge(
        info({
          build: { status: 'success', run: 1, errors: [], output: '', stale: false, checks: [red] },
        }),
      ),
    ).toBe(false);
  });
});
