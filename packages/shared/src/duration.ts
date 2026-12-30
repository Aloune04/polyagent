import type { Difficulty } from './protocol.js';

/** How long a task of one role and difficulty kept an agent at work, once it was done. */
export interface DurationSample {
  role?: string;
  difficulty?: Difficulty;
  /** Time at work (the AI working, not waiting for an answer), in milliseconds. */
  ms: number;
  at: number;
}

/** What the tasks of this kind took before, to tell how long the next one should take. */
export interface DurationEstimate {
  /** The median of the samples, in milliseconds. */
  ms: number;
  samples: number;
  /** What the samples have in common with the task: the more, the better the estimate. */
  basis: 'rôle et difficulté' | 'difficulté' | 'rôle';
}

/** Below this, an estimate is not given: one task proves nothing. */
export const MIN_ESTIMATE_SAMPLES = 2;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * The median time of the tasks of the same role and difficulty; when there are too few, of the
 * same difficulty, then of the same role. Undefined without enough measures: no guess.
 */
export function estimateDuration(
  samples: DurationSample[],
  role?: string,
  difficulty?: Difficulty,
): DurationEstimate | undefined {
  const tries: [DurationEstimate['basis'], (s: DurationSample) => boolean, boolean][] = [
    [
      'rôle et difficulté',
      (s) => s.role === role && s.difficulty === difficulty,
      Boolean(role) && difficulty !== undefined,
    ],
    ['difficulté', (s) => s.difficulty === difficulty, difficulty !== undefined],
    ['rôle', (s) => s.role === role, Boolean(role)],
  ];
  for (const [basis, match, usable] of tries) {
    if (!usable) continue;
    const found = samples.filter(match);
    if (found.length >= MIN_ESTIMATE_SAMPLES) {
      return { ms: median(found.map((s) => s.ms)), samples: found.length, basis };
    }
  }
  return undefined;
}
