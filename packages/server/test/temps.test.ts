import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AgentInfo } from '@multi-ide/shared';
import { Orchestrator, timeState } from '../src/agents.js';
import { dayOf, TimeLog, timeReport, type TimeEvent } from '../src/temps.js';
import { TerminalManager } from '../src/terminals.js';
import { WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));
const MIN = 60_000;
/** 18 November 2026 at `h:m`, local time. */
const at = (h: number, m = 0, day = 18) => new Date(2026, 10, day, h, m).getTime();

describe('where the time goes (ADR-0045)', () => {
  it('works out each task, the figures of each day and the waits going on', () => {
    const events: TimeEvent[] = [
      { a: 'a', n: 'Alice', s: 'travaille', t: at(10) },
      { a: 'a', s: 'attend-personne', t: at(10, 30) },
      { a: 'a', s: 'travaille', t: at(11) },
      { a: 'a', s: 'prete', t: at(11, 20) },
      { a: 'a', s: 'veille', t: at(11, 50) },
      { a: 'a', s: 'fusionnee', t: at(12, 20) },
      // Bob works across midnight, then waits for an answer.
      { a: 'b', n: 'Bob', s: 'travaille', t: at(23, 0, 18) },
      { a: 'b', s: 'attend-personne', t: at(1, 0, 19) },
    ];
    const report = timeReport(events, at(2, 0, 19));

    const alice = report.tasks.find((t) => t.agentId === 'a')!;
    expect(alice).toMatchObject({
      name: 'Alice',
      workMs: 50 * MIN,
      waitPersonMs: 30 * MIN,
      // Asleep while ready: still waiting for the merge.
      readyToMergeMs: 60 * MIN,
      merged: true,
      end: at(12, 20),
    });

    const [d18, d19] = report.days;
    expect(d18.day).toBe('2026-11-18');
    // Alice 10:00-11:50 (asleep after), Bob 23:00-24:00.
    expect(d18.activeMs).toBe(110 * MIN + 60 * MIN);
    expect(d18.waitPersonMs).toBe(30 * MIN);
    expect(d18.waitShare).toBe(0.18);
    expect(d18).toMatchObject({ merged: 1, medianReadyToMergeMs: 60 * MIN });
    expect(d19).toMatchObject({
      day: '2026-11-19',
      activeMs: 120 * MIN,
      waitPersonMs: 60 * MIN,
      waitShare: 0.5,
      merged: 0,
    });
    expect(d19.medianReadyToMergeMs).toBeUndefined();

    expect(report.waits).toEqual([
      { agentId: 'b', name: 'Bob', state: 'attend-personne', since: at(1, 0, 19) },
    ]);
    expect(report.tasks.find((t) => t.agentId === 'b')).toMatchObject({ merged: false });
    expect(dayOf(at(0, 0, 19))).toBe('2026-11-19');
  });

  it('keeps the oldest wait first, a ready branch counted from when it became ready', () => {
    const report = timeReport(
      [
        { a: 'a', s: 'prete', t: at(9) },
        { a: 'a', s: 'repos', t: at(9, 10) },
        { a: 'b', s: 'attend-personne', t: at(10) },
        { a: 'c', s: 'prete', t: at(8) },
        { a: 'c', s: 'veille', t: at(8, 30) },
        { a: 'c', s: 'prete', t: at(9, 30) },
      ],
      at(11),
    );
    expect(report.waits.map((w) => [w.agentId, w.since])).toEqual([
      ['c', at(8)],
      ['b', at(10)],
    ]);
  });

  it('tells the state of an agent from what Polyagent knows', () => {
    const base = {
      commitsAhead: 0,
      changedFiles: [],
      merge: { inProgress: false, conflicts: [] },
      activity: { state: 'idle' },
      build: { status: 'success', run: 1, errors: [], output: '', stale: false },
    } as unknown as AgentInfo;
    const info = (over: object) => ({ ...base, ...over }) as AgentInfo;
    expect(timeState(base)).toBe('repos');
    expect(timeState(info({ activity: { state: 'working' } }))).toBe('travaille');
    expect(timeState(info({ activity: { state: 'waiting' } }))).toBe('attend-personne');
    expect(timeState(info({ sleep: 'attente' }))).toBe('attend-terminal');
    expect(timeState(info({ sleep: 'veille' }))).toBe('veille');
    expect(timeState(info({ build: { ...base.build, status: 'failed', errors: ['x'] } }))).toBe(
      'rouge',
    );
    expect(timeState(info({ commitsAhead: 1 }))).toBe('prete');
    expect(timeState(info({ commitsAhead: 1 }), true)).toBe('repos');
    expect(timeState(info({ merge: { inProgress: false, conflicts: [], lastMergedAt: 1 } }))).toBe(
      'fusionnee',
    );
  });

  describe('in a project', () => {
    let root: string;
    let terminals: TerminalManager;
    let orchestrator: Orchestrator;

    beforeEach(async () => {
      root = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-temps-'));
    });

    afterEach(async () => {
      await orchestrator?.close();
      terminals?.killAll();
      await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    });

    it('writes the states of an agent, without content, up to its merge', async () => {
      terminals = new TerminalManager({ shell: 'bash' });
      const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
      orchestrator = new Orchestrator(workspace, terminals, {
        buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
        watch: false,
      });
      await orchestrator.init();
      const a = await orchestrator.create({ name: 'Alice', task: 'Titre secret' });
      const file = path.join(a.worktreePath, 'src/App.tsx');
      await fs.writeFile(
        file,
        (await fs.readFile(file, 'utf8')).replace('Projet de démo', 'Titre par Alice'),
      );
      await orchestrator.rebuild(a.id);
      await orchestrator.commit(a.id);
      // Its terminal at rest, the branch is ready: then the person merges.
      const ready = Date.now() + 10_000;
      while (
        !orchestrator.get(a.id)?.attention?.reason.includes('branche prête') &&
        Date.now() < ready
      ) {
        await new Promise((r) => setTimeout(r, 50));
      }
      await orchestrator.merge(a.id);

      const end = Date.now() + 5000;
      let report = await orchestrator.timeReport();
      while (!report.tasks.some((t) => t.merged) && Date.now() < end) {
        await new Promise((r) => setTimeout(r, 50));
        report = await orchestrator.timeReport();
      }
      expect(report.tasks[0]).toMatchObject({ agentId: a.id, name: 'Alice', merged: true });
      expect(report.days.at(-1)?.merged).toBe(1);

      const log = await fs.readFile(TimeLog.fileIn(workspace.statePath), 'utf8');
      const states = log
        .trim()
        .split('\n')
        .map((l) => (JSON.parse(l) as TimeEvent).s);
      expect(states).toContain('prete');
      expect(states.at(-1)).toBe('fusionnee');
      // Only states: neither the task nor the code.
      expect(log).not.toContain('Titre');
    }, 30_000);
  });
});
