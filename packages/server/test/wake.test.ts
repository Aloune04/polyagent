import { describe, expect, it } from 'vitest';
import { afterWakeWord } from '@multi-ide/shared';

describe('wake word « Dis Polyagent »', () => {
  it('returns the command said after the wake word, as the recognizer wrote it', () => {
    expect(afterWakeWord("Dis Polyagent où en est l'agent 1 ?")).toBe("où en est l'agent 1 ?");
    expect(afterWakeWord('Polyagent, fais-moi le point')).toBe('fais-moi le point');
    expect(afterWakeWord('ok poly agent montre-moi le nœud App')).toBe('montre-moi le nœud App');
    expect(afterWakeWord('Hey Polly Agent : fusionne Liste')).toBe('fusionne Liste');
    expect(afterWakeWord('dis Pauli agents crée un agent')).toBe('crée un agent');
    expect(afterWakeWord('Dis Poly-agent statut')).toBe('statut');
  });

  it('tells a wake word alone from no wake word at all', () => {
    expect(afterWakeWord('Dis Polyagent')).toBe('');
    expect(afterWakeWord('dis polyagent.')).toBe('');
    expect(afterWakeWord("Où en est l'agent 1 ?")).toBeUndefined();
    expect(afterWakeWord('il est poli cet agent')).toBeUndefined();
    expect(afterWakeWord('un polygone')).toBeUndefined();
  });
});
