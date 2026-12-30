import { describe, expect, it } from 'vitest';
import { cleanRestriction, permittedAis } from '../src/ia-permises.js';

describe('AIs permitted to a project or a role (ADR-0069, step 3)', () => {
  it('restricts nothing by default, the project, a role, or both together', () => {
    expect(permittedAis({ projet: [], roles: {} }, 'dev-front')).toBeUndefined();
    expect([...permittedAis({ projet: ['a', 'b'], roles: {} }, 'dev-front')!]).toEqual(['a', 'b']);
    const roles = { juriste: ['local'] };
    expect([...permittedAis({ projet: [], roles }, 'juriste')!]).toEqual(['local']);
    expect(permittedAis({ projet: [], roles }, 'dev-front')).toBeUndefined();
    // Both: only the AIs in both lists, possibly none.
    const both = { projet: ['a', 'local'], roles: { juriste: ['local', 'b'] } };
    expect([...permittedAis(both, 'juriste')!]).toEqual(['local']);
    expect(permittedAis({ projet: ['a'], roles: { juriste: ['b'] } }, 'juriste')!.size).toBe(0);
  });

  it('keeps only known AIs, without repeats or empty roles', () => {
    expect(
      cleanRestriction(
        {
          projet: ['a', 'a', 'inconnue'],
          roles: { juriste: ['b'], vide: [], 'Mauvais Nom': ['a'] },
        },
        ['a', 'b'],
      ),
    ).toEqual({ projet: ['a'], roles: { juriste: ['b'] } });
    expect(cleanRestriction(null, ['a'])).toEqual({ projet: [], roles: {} });
  });
});
