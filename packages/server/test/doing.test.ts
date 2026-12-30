import { describe, expect, it } from 'vitest';
import { doingOf } from '../src/doing.js';

const doing = (tool_name: string, tool_input: unknown = {}) => doingOf({ tool_name, tool_input });

describe('what an agent is doing, from its hooks (ADR-0078)', () => {
  it('says it in plain words', () => {
    expect(doing('Read', { file_path: 'C:\\projets\\a\\README.md' })).toBe('Lit README.md');
    expect(doing('WebSearch', { query: 'assistant  virtuel' })).toBe(
      'Cherche sur le web : assistant virtuel',
    );
    expect(doing('WebFetch', { url: 'https://exemple.fr/a?jeton=x' })).toBe('Lit exemple.fr');
    expect(doing('mcp__polyagent__ecrire_etude')).toBe('Écrit sa partie de l’étude');
    expect(doing('Autre')).toBe('Utilise un outil');
  });

  it('never shows a command, nor anything without a tool, and stays short', () => {
    expect(doing('Bash', { command: 'curl -H "Authorization: secret"' })).toBe(
      'Lance une commande',
    );
    expect(doingOf({ hook_event_name: 'PreToolUse' })).toBeUndefined();
    expect(doing('Read', null)).toBe('Lit un fichier');
    expect(doing('WebSearch', { query: 'x'.repeat(500) })!.length).toBe(120);
  });
});
