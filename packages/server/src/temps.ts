import fs from 'node:fs/promises';
import path from 'node:path';
import type { TimeDay, TimeReport, TimeState, TimeTask, TimeWait } from '@multi-ide/shared';

/**
 * Where the time goes (ADR-0045): every change of state of every agent, with its time, in
 * `temps.jsonl` of the project's state folder. Only states, never content (no question, no code).
 * The figures are worked out from it when asked.
 */

/** One line of the log: an agent, its new state, when. */
export interface TimeEvent {
  /** Agent id. */
  a: string;
  /** Its name, to show the waits. */
  n?: string;
  s: TimeState;
  t: number;
}

/** Time spent working on the task (waiting and resting excluded). */
const ACTIVE: ReadonlySet<TimeState> = new Set([
  'travaille',
  'attend-personne',
  'attend-terminal',
  'rouge',
  'prete',
]);

export class TimeLog {
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly file: string) {}

  static fileIn(statePath: string): string {
    return path.join(statePath, 'temps.jsonl');
  }

  /** Appends a change of state, one write at a time. */
  note(event: TimeEvent): Promise<void> {
    const line = `${JSON.stringify(event)}\n`;
    this.writing = this.writing
      .catch(() => {})
      .then(async () => {
        await fs.mkdir(path.dirname(this.file), { recursive: true });
        await fs.appendFile(this.file, line);
      });
    return this.writing;
  }

  /** The changes written so far; a damaged line is skipped. */
  async events(): Promise<TimeEvent[]> {
    await this.writing.catch(() => {});
    const text = await fs.readFile(this.file, 'utf8').catch(() => '');
    const events: TimeEvent[] = [];
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try {
        const e = JSON.parse(line) as TimeEvent;
        if (typeof e.a === 'string' && typeof e.s === 'string' && Number.isFinite(e.t)) {
          events.push(e);
        }
      } catch {
        // a line cut by a stop of the server
      }
    }
    return events.sort((x, y) => x.t - y.t);
  }

  async report(now = Date.now(), days = 14): Promise<TimeReport> {
    return timeReport(await this.events(), now, days);
  }
}

/** Local day of a time, `2026-11-18`. */
export function dayOf(t: number): string {
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Start of the next local day after `t`. */
function nextDay(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

function median(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * The figures of ADR-0045 from the log: per task, its time at work, waiting for the person or a
 * terminal, in red, and from « ready to merge » to the merge; per day, the share of the active
 * time spent waiting for the person, the median delay before a merge and the tasks merged; the
 * waits going on, the oldest first. A task ends when its branch is merged (or its agent removed).
 */
export function timeReport(events: TimeEvent[], now = Date.now(), days = 14): TimeReport {
  const byAgent = new Map<string, TimeEvent[]>();
  for (const e of events) byAgent.set(e.a, [...(byAgent.get(e.a) ?? []), e]);

  const tasks: TimeTask[] = [];
  const waits: TimeWait[] = [];
  const perDay = new Map<string, { active: number; person: number; merged: number[] }>();
  const day = (key: string) => {
    let d = perDay.get(key);
    if (!d) perDay.set(key, (d = { active: 0, person: 0, merged: [] }));
    return d;
  };

  for (const [agent, list] of byAgent) {
    let task: TimeTask | undefined;
    let readySince: number | undefined;
    list.forEach((e, i) => {
      const end = i + 1 < list.length ? list[i + 1].t : e.s === 'fin' ? e.t : now;
      if (e.s === 'fusionnee' || e.s === 'fin') {
        if (task) {
          task.end = e.t;
          task.merged = e.s === 'fusionnee';
          if (task.merged && readySince !== undefined) {
            task.readyToMergeMs = e.t - readySince;
            day(dayOf(e.t)).merged.push(task.readyToMergeMs);
          } else if (task.merged) {
            day(dayOf(e.t)).merged.push(0);
          }
          tasks.push(task);
        }
        task = undefined;
        readySince = undefined;
        return;
      }
      task ??= {
        agentId: agent,
        name: e.n,
        start: e.t,
        workMs: 0,
        waitPersonMs: 0,
        waitTerminalMs: 0,
        redMs: 0,
        merged: false,
      };
      if (e.n) task.name = e.n;
      const ms = Math.max(0, end - e.t);
      if (e.s === 'travaille') task.workMs += ms;
      if (e.s === 'attend-personne') task.waitPersonMs += ms;
      if (e.s === 'attend-terminal') task.waitTerminalMs += ms;
      if (e.s === 'rouge') task.redMs += ms;
      if (e.s === 'prete') readySince ??= e.t;
      else if (e.s !== 'repos' && e.s !== 'veille') readySince = undefined;
      if (ACTIVE.has(e.s)) {
        // Split at midnight: each day gets its own part.
        for (let from = e.t; from < end; from = nextDay(from)) {
          const to = Math.min(end, nextDay(from));
          const d = day(dayOf(from));
          d.active += to - from;
          if (e.s === 'attend-personne') d.person += to - from;
        }
      }
      if (i === list.length - 1 && (e.s === 'attend-personne' || e.s === 'prete')) {
        waits.push({ agentId: agent, name: task.name, state: e.s, since: readySince ?? e.t });
      }
    });
    if (task) tasks.push(task);
  }

  const first = nextDay(now) - days * 24 * 3_600_000;
  const daysOut: TimeDay[] = [...perDay.entries()]
    .filter(([key]) => key >= dayOf(first))
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, d]) => ({
      day: key,
      activeMs: d.active,
      waitPersonMs: d.person,
      waitShare: d.active > 0 ? Math.round((d.person / d.active) * 100) / 100 : 0,
      medianReadyToMergeMs: median(d.merged),
      merged: d.merged.length,
    }));
  return {
    days: daysOut,
    waits: waits.sort((a, b) => a.since - b.since),
    tasks: tasks.sort((a, b) => b.start - a.start).slice(0, 100),
  };
}
