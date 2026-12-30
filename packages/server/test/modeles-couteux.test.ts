import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_MODEL_PRICES } from '../src/couts.js';
import { atTopLevel, costTier, ModelPermissions, topModel } from '../src/modeles-couteux.js';

const GRID = { 1: 'haiku', 2: 'sonnet', 3: 'sonnet', 4: 'opus' } as const;
const PRICES = DEFAULT_MODEL_PRICES;

let tmp: string;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'modeles-couteux-'));
});

afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

describe('costly models (ADR-0069)', () => {
  it('ranks a chosen model against the grid of its difficulty', () => {
    expect(costTier('sonnet', 2, GRID, PRICES)).toBe('grille');
    expect(costTier('haiku', 3, GRID, PRICES)).toBe('grille');
    // Stronger than the grid's model for this difficulty.
    expect(costTier('opus', 2, GRID, PRICES)).toBe('fort');
    expect(costTier('claude-opus-5-5', 1, GRID, PRICES)).toBe('fort');
    // Above the strongest level, by price or by name.
    expect(costTier('fable', 4, GRID, PRICES)).toBe('pointe');
    expect(costTier('claude-fable-5-2', 2, GRID, {})).toBe('pointe');
    // Unknown price: judged by its name only.
    expect(costTier('gpt-5', 1, GRID, PRICES)).toBe('grille');
    // A grid that holds a top model makes it ordinary.
    expect(costTier('fable', 4, { ...GRID, 4: 'fable' }, PRICES)).toBe('grille');
  });

  it('knows the strongest level and the top model above it', () => {
    expect(atTopLevel('opus', GRID, PRICES)).toBe(true);
    expect(atTopLevel('claude-fable-5-2', GRID, PRICES)).toBe(true);
    expect(atTopLevel('sonnet', GRID, PRICES)).toBe(false);
    expect(atTopLevel('claude-opus-5-5', GRID, {})).toBe(true);
    expect(topModel(GRID, PRICES)).toBe('fable');
    expect(topModel({ ...GRID, 4: 'fable' }, PRICES)).toBeUndefined();
  });

  it('keeps the requests until answered, one per agent and model', async () => {
    const store = new ModelPermissions(ModelPermissions.fileIn(tmp));
    const base = {
      project: 'p1',
      projectName: 'Projet',
      agent: 'contact',
      agentName: 'Contact',
      model: 'fable',
      current: 'opus',
      why: 'pointe' as const,
      reason: 'décision d’architecture',
    };
    const first = await store.ask(base);
    const again = await store.ask({ ...base, reason: 'toujours' });
    await store.ask({ ...base, agent: 'autre', agentName: 'Autre' });
    const list = await store.list();
    expect(list).toHaveLength(2);
    expect(list.find((p) => p.agent === 'contact')).toMatchObject({
      id: again.id,
      reason: 'toujours',
    });
    expect(await store.take(first.id)).toBeUndefined();
    expect(await store.take(again.id)).toMatchObject({ model: 'fable' });
    // Kept on disk for the next start.
    const reopened = new ModelPermissions(ModelPermissions.fileIn(tmp));
    expect((await reopened.list()).map((p) => p.agent)).toEqual(['autre']);
  });
});
