import { describe, expect, it } from 'vitest';
import { taskOfAgentFile, toolsSectionOf, withToolsSection } from '../src/agents';

const file = [
  '# Chef juridique',
  '',
  'Anciennes consignes.',
  '',
  '## Ta tâche',
  '',
  'Faire X.',
  '',
  '### Passation',
  '',
  'Y.',
  '',
  'Étape du plan : `juridique`, …',
  '',
  '## Qui te dirige',
  '',
  'Le chef de projet.',
  '',
  '## Tes outils',
  '',
  '- **OpenLegi** : le droit.',
  '',
  '## Comment Polyagent travaille',
  '',
  '- …',
  '',
].join('\n');

describe('agent file sections', () => {
  it('reads the task and its handoff, without the plan step nor what follows', () => {
    expect(taskOfAgentFile(file)).toBe('Faire X.\n\n### Passation\n\nY.');
  });

  it('keeps the headings of a handoff in the task', () => {
    const withHandoff = file.replace('Y.', '# Passation\n\n## Fait\n\nZ.\n\n## Reste\n\nW.');
    expect(taskOfAgentFile(withHandoff)).toBe(
      'Faire X.\n\n### Passation\n\n# Passation\n\n## Fait\n\nZ.\n\n## Reste\n\nW.',
    );
  });

  it('reads nothing from a file without a task section', () => {
    expect(taskOfAgentFile('Notes libres.')).toBeUndefined();
  });

  it('puts the tools section back before how Polyagent works', () => {
    const tools = toolsSectionOf(file);
    expect(tools).toBe('\n## Tes outils\n\n- **OpenLegi** : le droit.\n');
    const fresh = '# Chef juridique\n\nNouveau.\n\n## Comment Polyagent travaille\n\n- …\n';
    expect(withToolsSection(fresh, tools)).toBe(
      '# Chef juridique\n\nNouveau.\n\n## Tes outils\n\n- **OpenLegi** : le droit.\n\n## Comment Polyagent travaille\n\n- …\n',
    );
  });

  it('removes a tools section when there was none before', () => {
    const fresh = '# A\n\n## Tes outils\n\n- x\n\n## Comment Polyagent travaille\n\n- …\n';
    expect(withToolsSection(fresh, '')).toBe('# A\n\n## Comment Polyagent travaille\n\n- …\n');
  });
});
