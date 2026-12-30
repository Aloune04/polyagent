import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { estimateDuration, type DurationSample } from '@multi-ide/shared';
import { DurationLog } from '../src/durations.js';

const MIN = 60_000;
const sample = (role: string, difficulty: 1 | 2 | 3 | 4, minutes: number): DurationSample => ({
  role,
  difficulty,
  ms: minutes * MIN,
  at: 1,
});

describe('estimating how long a task takes', () => {
  it('takes the median of the tasks of the same role and difficulty', () => {
    const samples = [
      sample('dev-front', 2, 10),
      sample('dev-front', 2, 30),
      sample('dev-front', 2, 20),
      sample('dev-front', 4, 90),
    ];
    expect(estimateDuration(samples, 'dev-front', 2)).toEqual({
      ms: 20 * MIN,
      samples: 3,
      basis: 'rôle et difficulté',
    });
    // An even count: the middle of the two.
    expect(estimateDuration(samples.slice(0, 2), 'dev-front', 2)?.ms).toBe(20 * MIN);
  });

  it('falls back to the same difficulty, then the same role, and never guesses from one task', () => {
    const samples = [sample('dev-back', 3, 12), sample('dev-back', 3, 18), sample('dpo', 1, 4)];
    expect(estimateDuration(samples, 'dev-front', 3)).toMatchObject({
      samples: 2,
      basis: 'difficulté',
    });
    expect(estimateDuration(samples, 'dev-back', 1)).toMatchObject({ samples: 2, basis: 'rôle' });
    // One sample of its own kind is too few, and nothing else matches.
    expect(estimateDuration(samples, 'dpo', 1)).toBeUndefined();
    expect(estimateDuration([], 'dev-front', 2)).toBeUndefined();
    expect(estimateDuration(samples)).toBeUndefined();
  });
});

describe('the log of task durations', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'durees-'));
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('keeps tasks on disk, and ignores those too short to be one', async () => {
    const file = path.join(dir, 'durees.json');
    const log = new DurationLog(file);
    expect(await log.add('dev-front', 2, 5_000)).toBe(false);
    expect(await log.add('dev-front', 2, 10 * MIN)).toBe(true);
    expect(await log.add('dev-front', 2, 20 * MIN)).toBe(true);
    expect(log.estimate('dev-front', 2)?.ms).toBe(15 * MIN);

    // Read again after a restart.
    const again = new DurationLog(file);
    await again.load();
    expect(again.list()).toHaveLength(2);
    expect(again.estimate('dev-front', 2)).toMatchObject({ samples: 2 });
  });

  it('starts empty when the file is missing or damaged', async () => {
    const file = path.join(dir, 'durees.json');
    await fs.writeFile(file, '{ pas du json');
    const log = new DurationLog(file);
    await log.load();
    expect(log.list()).toEqual([]);
  });
});
