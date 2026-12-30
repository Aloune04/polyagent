import { describe, expect, it } from 'vitest';
import { adrOf } from '../src/agents.js';

describe('the ADRs to cut into cards (ADR-0057)', () => {
  it('reads the title and the status, and tells which are still to do', () => {
    const adr = (status: string) =>
      `# 0003. Supabase\n\n- Statut : ${status}\n- Date : 2026-11-01\n`;
    expect(adrOf('0003-supabase.md', adr('acceptée'))).toEqual({
      file: '0003-supabase.md',
      title: '0003. Supabase',
      status: 'acceptée',
      todo: true,
    });
    // Partly done is still to do; done, replaced, refused or only proposed are not.
    expect(adrOf('a.md', adr('acceptée (parties 3 et 5 faites)')).todo).toBe(true);
    expect(adrOf('a.md', adr('acceptée, faite')).todo).toBe(false);
    expect(adrOf('a.md', adr('remplacée par 0009')).todo).toBe(false);
    expect(adrOf('a.md', adr('refusée')).todo).toBe(false);
    expect(adrOf('a.md', adr('proposée')).todo).toBe(false);
    // Other ways of writing it: English, bold, a heading.
    expect(adrOf('a.md', '# A\n\n**Status:** Accepted\n').todo).toBe(true);
    expect(adrOf('a.md', '# A\n\n## Statut\n\nAcceptée\n')).toMatchObject({
      status: 'Acceptée',
      todo: true,
    });
    expect(adrOf('b.md', 'Pas de titre')).toEqual({
      file: 'b.md',
      title: 'b.md',
      status: 'inconnu',
      todo: false,
    });
  });
});
