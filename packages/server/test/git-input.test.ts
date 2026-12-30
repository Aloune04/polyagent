import { describe, expect, it } from 'vitest';
import { gitInput } from '../src/workspace.js';

describe('git given an input', () => {
  it('returns what git printed', async () => {
    expect(await gitInput(process.cwd(), ['hash-object', '--stdin'], 'bonjour')).toMatch(
      /^[0-9a-f]{40}\n?$/,
    );
  });

  it('survives git stopping before it has read its input (EPIPE), and says what went wrong', async () => {
    // « git --version » prints and exits without reading: writing a large input after it left
    // used to raise an unhandled EPIPE, which Vitest reports as a failed run and Node as a crash.
    const input = 'x'.repeat(8_000_000);
    expect(await gitInput(process.cwd(), ['--version'], input)).toMatch(/^git version/);
    // A failing git still rejects with its own message, not with the broken pipe.
    await expect(gitInput(process.cwd(), ['pas-une-commande'], input)).rejects.toThrow(
      /pas-une-commande|not a git command/,
    );
  });
});
