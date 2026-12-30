import { useSyncExternalStore } from 'react';
import type { AnnouncePriority } from '@multi-ide/shared';
import { speak, stopSpeaking } from './speech';

const STORAGE_KEY = 'multi-ide:voice-announce';
/** The same sentence is not said twice within this time (a request that comes back). */
const REPEAT_MS = 10_000;
/** More than this waiting is noise: the least important go. */
const QUEUE_MAX = 6;
const RANK: Record<AnnouncePriority, number> = { high: 0, normal: 1, low: 2 };

interface Announcement {
  text: string;
  priority: AnnouncePriority;
  /** The agent waiting for the person's answer, and its project. */
  agent?: { id: string; name: string };
  project?: string;
  /** The directeur answers what the person said aloud (ADR-0071): heard even when off. */
  conversation?: boolean;
}

/** Who a spoken answer is for. */
export interface AnswerTarget {
  agent: { id: string; name: string };
  project?: string;
}

/** Opens the microphone for the answer, and resolves once it was heard (or not). */
type Answerer = (target: AnswerTarget) => Promise<void>;

// ---- On/off setting: off until the person turns it on, remembered in this browser ----

const listeners = new Set<() => void>();
let enabled = readSetting();

function readSetting(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

export function setAnnouncementsEnabled(value: boolean): void {
  enabled = value;
  try {
    localStorage.setItem(STORAGE_KEY, value ? 'on' : 'off');
  } catch {
    // not persisted
  }
  if (!value) {
    queue.length = 0;
    // An announcement being said is cut short; a reply to a voice command is left alone.
    if (reading) stopSpeaking();
  }
  listeners.forEach((l) => l());
}

// ---- Listening for the answer after a question: also off until she turns it on ----

const LISTEN_KEY = 'multi-ide:voice-listen-after';
let listenAfter = readListenSetting();

function readListenSetting(): boolean {
  try {
    return localStorage.getItem(LISTEN_KEY) === 'on';
  } catch {
    return false;
  }
}

export function setListenAfterAnswers(value: boolean): void {
  listenAfter = value;
  try {
    localStorage.setItem(LISTEN_KEY, value ? 'on' : 'off');
  } catch {
    // not persisted
  }
  listeners.forEach((l) => l());
}

export function useListenAfterAnswers(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => listenAfter,
  );
}

let answerer: Answerer | undefined;

/** The panel that owns the microphone says how an answer is heard. */
export function registerAnswerer(fn: Answerer): () => void {
  answerer = fn;
  return () => {
    if (answerer === fn) answerer = undefined;
  };
}

/** Time left to the room after the voice, so the microphone does not hear its own end. */
const ECHO_MS = 500;

export function useAnnouncementsEnabled(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => enabled,
  );
}

// ---- The queue: one sentence at a time, the questions first ----

const queue: Announcement[] = [];
const recent = new Map<string, number>();
let reading = false;
let held = false;

/** While the person speaks, nothing is announced: it waits for her to finish. */
export function holdAnnouncements(hold: boolean): void {
  held = hold;
  if (!hold) void pump();
}

/** Says an announcement aloud, when the person asked for that. */
export function announce({ text, priority, agent, project, conversation }: Announcement): void {
  if (!enabled && !conversation) return;
  const now = Date.now();
  if ((recent.get(text) ?? 0) > now - REPEAT_MS) return;
  recent.set(text, now);
  queue.push({ text, priority, agent, project, conversation });
  // Most important first, in order of arrival among the equal (the sort is stable).
  queue.sort((a, b) => RANK[a.priority] - RANK[b.priority]);
  while (queue.length > QUEUE_MAX) queue.pop();
  void pump();
}

async function pump(): Promise<void> {
  if (reading) return;
  reading = true;
  try {
    while (!held && queue.length > 0) {
      const next = queue.shift()!;
      // Turned off meanwhile: only the directeur's answers to the person are still said.
      const heard = () => enabled || next.conversation === true;
      if (!heard()) continue;
      await speak(next.text);
      // A question, said aloud: the microphone opens for the answer.
      const listen = listenAfter || next.conversation === true;
      if (listen && heard() && !held && next.priority === 'high' && next.agent && answerer) {
        await new Promise((resolve) => setTimeout(resolve, ECHO_MS));
        if (heard() && !held) await answerer({ agent: next.agent, project: next.project });
      }
    }
  } finally {
    reading = false;
  }
}
