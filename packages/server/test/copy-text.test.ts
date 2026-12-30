import { describe, expect, it } from 'vitest';
import { copiedText } from '../../client/src/lib/copyText.js';

const whole = (...lines: string[]) =>
  lines.map((l) => ({ full: l.trimEnd(), text: l, wrapped: false }));

describe('what is copied from the terminal of an AI (ADR-0098)', () => {
  it('puts back together a command cut to fit the window', () => {
    const cut = whole('  docker run --rm --name test', '  --publish 8080:80 nginx       ');
    expect(copiedText(cut, 40, true)).toBe('docker run --rm --name test --publish 8080:80 nginx');
  });

  it('puts back together a word too long for a line, without a space', () => {
    const cut = whole(`  ${'https://exemple.fr/'.padEnd(34, 'a')}`, '  bbbb');
    expect(copiedText(cut, 40, true)).toBe(`${'https://exemple.fr/'.padEnd(34, 'a')}bbbb`);
  });

  it('keeps apart the lines ended on purpose', () => {
    for (const [cols, ...lines] of [
      [40, 'cd projet', 'pnpm install'],
      [40, 'docker run --rm --name essai-long \\', '--publish 8080:80 nginx'],
      [40, '- une première tâche assez longue ici', '- une seconde'],
      [40, '1. une première tâche assez longue ici', '2. une seconde'],
      [40, '│ Nom                │ Valeur        │', '│ a                  │ b             │'],
      [40, 'une phrase qui remplit toute sa ligne', '', 'une autre'],
    ] as [number, ...string[]][]) {
      expect(copiedText(whole(...lines), cols, true)).toBe(lines.join('\n'));
    }
  });

  it('drops the margin of the AI, not the indentation of the code', () => {
    expect(copiedText(whole('  if (a) {', '    b();', '  }'), 80, true)).toBe(
      'if (a) {\n  b();\n}',
    );
    // Begun in the middle of a line: nothing more is taken from it.
    expect(
      copiedText([{ full: '  lance pnpm test', text: 'pnpm test', wrapped: false }], 80, true),
    ).toBe('pnpm test');
  });

  it('leaves a plain shell as it is, but for the lines the terminal continued', () => {
    const lines = [
      { full: 'echo aaaa', text: 'echo aaaa ', wrapped: false },
      { full: 'bbbb', text: 'bbbb', wrapped: true },
      { full: '  fin', text: '  fin', wrapped: false },
    ];
    expect(copiedText(lines, 10, false)).toBe('echo aaaa bbbb\n  fin');
  });
});
