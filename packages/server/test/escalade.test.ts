import { describe, expect, it } from 'vitest';
import { escalationLadder, nextModel } from '../src/agents.js';

describe('escalation ladder', () => {
  it('is the model of each difficulty, from the weakest level, without repeats', () => {
    expect(escalationLadder({ 1: 'haiku', 2: 'sonnet', 3: 'sonnet', 4: 'opus' })).toEqual([
      'haiku',
      'sonnet',
      'opus',
    ]);
    expect(escalationLadder({ 1: 'kimi-k3', 2: 'kimi-k3', 3: 'opus', 4: 'opus' })).toEqual([
      'kimi-k3',
      'opus',
    ]);
    // One model everywhere: nowhere to go up.
    expect(escalationLadder({ 1: 'opus', 2: 'opus', 3: 'opus', 4: 'opus' })).toEqual(['opus']);
  });

  it('falls back to haiku, sonnet, opus without settings', () => {
    expect(escalationLadder()).toEqual(['haiku', 'sonnet', 'opus']);
  });

  it('gives the step above, matching full model names', () => {
    const ladder = ['haiku', 'sonnet', 'opus'];
    expect(nextModel('haiku', ladder)).toBe('sonnet');
    expect(nextModel('claude-sonnet-5-5', ladder)).toBe('opus');
    expect(nextModel('opus', ladder)).toBeUndefined();
    expect(nextModel('gpt-5.1-codex', ladder)).toBeUndefined();
    expect(nextModel(undefined, ladder)).toBeUndefined();
  });
});
