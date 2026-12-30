import { describe, expect, it } from 'vitest';
import type { ModelChoice } from '@multi-ide/shared';
import { DEFAULT_MODEL_PRICES } from '../src/couts.js';
import { defaultGrid, gridOf } from '../src/grille.js';

const choice = (value: string, source: ModelChoice['source']): ModelChoice => ({
  value,
  label: value,
  source,
  group: source,
});

describe('the default grid drawn from « Mes IA » (ADR-0069)', () => {
  it('ranks Claude by its prices, as before', () => {
    expect(gridOf(['opus', 'sonnet', 'haiku'], DEFAULT_MODEL_PRICES)).toEqual({
      1: 'haiku',
      2: 'sonnet',
      3: 'sonnet',
      4: 'opus',
    });
  });

  it('never puts a top model in it, and spreads two or four models', () => {
    expect(gridOf(['haiku', 'opus', 'fable'], DEFAULT_MODEL_PRICES)).toEqual({
      1: 'haiku',
      2: 'haiku',
      3: 'opus',
      4: 'opus',
    });
    expect(gridOf(['a', 'b', 'c', 'd'], { a: 1, b: 2, c: 3, d: 4 })).toEqual({
      1: 'a',
      2: 'b',
      3: 'c',
      4: 'd',
    });
    expect(gridOf([], DEFAULT_MODEL_PRICES)).toBeUndefined();
  });

  it('ranks unpriced models by their family, the first listed of a family kept', () => {
    expect(gridOf(['gpt-5.5', 'gpt-5.5-mini', 'gpt-5-codex', 'gpt-5.5-pro'], {})).toEqual({
      1: 'gpt-5.5-mini',
      2: 'gpt-5.5',
      3: 'gpt-5.5',
      4: 'gpt-5.5-pro',
    });
  });

  it('takes the models of the main AI’s tool only', () => {
    const catalog = [
      choice('opus', 'claude'),
      choice('sonnet', 'claude'),
      choice('haiku', 'claude'),
      choice('gpt-5.5', 'codex'),
      choice('gpt-5.5-mini', 'codex'),
    ];
    expect(defaultGrid('codex', catalog, DEFAULT_MODEL_PRICES)).toEqual({
      1: 'gpt-5.5-mini',
      2: 'gpt-5.5-mini',
      3: 'gpt-5.5',
      4: 'gpt-5.5',
    });
    expect(defaultGrid('claude', catalog, DEFAULT_MODEL_PRICES)?.[4]).toBe('opus');
    expect(defaultGrid('opencode', catalog, DEFAULT_MODEL_PRICES)).toBeUndefined();
  });
});
