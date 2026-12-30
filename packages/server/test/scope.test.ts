import { describe, expect, it } from 'vitest';
import { errorFiles, noneChanged, sameFile } from '../src/scope.js';

describe('errorFiles (ADR-0043)', () => {
  it('finds the files named by tsc, Vite and a test runner', () => {
    expect(
      errorFiles([
        'src/App.tsx(12,5): error TS2322: Type string is not assignable to type number.',
        'src/pages/Home.tsx:3:22 - error TS2307: Cannot find module "@rive-app/react-canvas"',
        '[vite]: Rollup failed to resolve import "left-pad" from "src/lib/pad.ts".',
        ' FAIL  src/components/Carte.test.tsx > affiche le total',
      ]),
    ).toEqual([
      'src/App.tsx',
      'src/pages/Home.tsx',
      'src/lib/pad.ts',
      'src/components/Carte.test.tsx',
    ]);
  });

  it('names the same file for two builds run in different folders', () => {
    const agent = errorFiles(['D:\\etat\\agents\\alice\\stage\\src\\App.tsx(1,1): error TS0000']);
    const base = errorFiles(['/data/etat/base-build/stage/src/App.tsx(1,1): error TS0000']);
    expect(agent).toEqual(['src/App.tsx']);
    expect(base).toEqual(agent);
  });

  it('names no file for an error without one, nor for a package', () => {
    expect(errorFiles(['Le build a échoué sans message.', 'error: out of memory'])).toEqual([]);
    expect(errorFiles(['node_modules/vite/dist/node/chunks/dep.js:120 throw new Error'])).toEqual(
      [],
    );
  });
});

describe('noneChanged (ADR-0043)', () => {
  it('is true when the agent changed none of the files in error', () => {
    expect(noneChanged(['src/pages/Home.tsx'], ['src/api/client.ts', 'README.md'])).toBe(true);
  });

  it('is false as soon as one file in error is the agent’s', () => {
    expect(noneChanged(['src/App.tsx', 'src/pages/Home.tsx'], ['src/App.tsx'])).toBe(false);
  });

  it('is false without a file named: nothing can be said, the error stays the agent’s', () => {
    expect(noneChanged([], ['src/App.tsx'])).toBe(false);
  });

  it('takes a path written from higher up as the same file', () => {
    expect(sameFile('frontend/src/App.tsx', 'src/App.tsx')).toBe(true);
    expect(sameFile('src/App.tsx', 'src/MonApp.tsx')).toBe(false);
    expect(noneChanged(['src/App.tsx'], ['frontend/src/App.tsx'])).toBe(false);
  });
});
