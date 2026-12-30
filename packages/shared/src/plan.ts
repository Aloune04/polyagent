// Where each step of the project plan stands, read from the agents working on it.

import type { AgentAttention, AgentInfo, PlanStep, StepStatus } from './protocol.js';

export const STEP_STATUS_LABEL: Record<StepStatus, string> = {
  todo: 'À faire',
  'in-progress': 'En cours',
  waiting: 'Attend une réponse',
  error: 'Erreur',
  ready: 'Prête à fusionner',
  done: 'Terminée',
};

/** The agents of a step: those created for it, chefs included. */
export function stepAgents(step: PlanStep, agents: AgentInfo[]): AgentInfo[] {
  return agents.filter((a) => a.step === step.id);
}

/**
 * À faire until an agent works on the step. Then, in this order: erreur when one has a failed
 * build or a conflict, attend une réponse when one waits for an answer, terminée when every
 * agent that writes code has merged its work and has nothing left, prête à fusionner when each
 * of them has its commits ready with a green build, en cours otherwise. Chefs write no code:
 * they only count for the errors and the questions.
 */
export function stepStatus(step: PlanStep, agents: AgentInfo[]): StepStatus {
  const all = stepAgents(step, agents);
  if (all.length === 0) return 'todo';
  if (all.some((a) => a.merge.conflicts.length > 0 || a.build.status === 'failed')) return 'error';
  if (all.some((a) => a.activity.state === 'waiting')) return 'waiting';
  const writers = all.filter((a) => !a.role?.leads);
  if (writers.length === 0) return 'in-progress';
  const clean = (a: AgentInfo) => a.changedFiles.length === 0 && !a.build.stale;
  if (writers.every((a) => a.merge.lastMergedAt && a.commitsAhead === 0 && clean(a))) {
    return 'done';
  }
  const ready = (a: AgentInfo) =>
    (a.commitsAhead > 0 || a.merge.lastMergedAt !== undefined) &&
    clean(a) &&
    a.build.status === 'success' &&
    a.activity.state !== 'working';
  if (writers.every(ready) && writers.some((a) => a.commitsAhead > 0)) return 'ready';
  return 'in-progress';
}

/**
 * The agents that can be closed: a writer whose branch was merged and has nothing left (no
 * commit, no changed file), at rest, without a question to answer. Chefs and the directeur stay.
 */
export function finishedAgents(agents: AgentInfo[]): AgentInfo[] {
  return agents.filter(
    (a) =>
      !a.role?.leads &&
      Boolean(a.merge.lastMergedAt) &&
      a.commitsAhead === 0 &&
      a.changedFiles.length === 0 &&
      !a.merge.inProgress &&
      a.activity.state === 'idle' &&
      !a.ask,
  );
}

export const ATTENTION_LABEL: Record<AgentAttention['kind'], string> = {
  person: 'À valider par la personne',
  alone: 'Avance seule',
};

/**
 * What a step waits for, from its agents: the person as soon as one of them waits for her (the
 * first reason is given), otherwise it goes on alone while one works. Nothing for a step nobody
 * works on and for a finished one.
 */
export function stepAttention(step: PlanStep, agents: AgentInfo[]): AgentAttention | undefined {
  const found = stepAgents(step, agents).flatMap((a) => (a.attention ? [a.attention] : []));
  return found.find((a) => a.kind === 'person') ?? found.find((a) => a.kind === 'alone');
}
