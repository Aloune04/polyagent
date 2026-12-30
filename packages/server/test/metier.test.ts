import { describe, expect, it } from 'vitest';
import { appendDecision, parseDecisions, projectDecisions, toDecide } from '../src/metier.js';

const DECISIONS = `# Décisions métier

## D-001 Les factures sont numérotées sans trou

- Équipe : juridique
- Source : CGI, annexe II, art. 242 nonies A (Légifrance)
- Statut : validée

## D-002 Un devis expire au bout de 30 jours

- Équipe : juridique
- Source : aucune
- Statut : validée

## D-003 Le ton est vouvoyé

- Équipe : marketing
- Source : décision de la personne
- Statut : à valider

## Notes

- Équipe : rien
`;

describe('the business reference, watched (ADR-0052)', () => {
  it('reads the decisions, and never takes an unsourced one as validated', () => {
    expect(parseDecisions(DECISIONS)).toEqual([
      {
        id: 'D-001',
        title: 'Les factures sont numérotées sans trou',
        team: 'juridique',
        source: 'CGI, annexe II, art. 242 nonies A (Légifrance)',
        status: 'validée',
        sourced: true,
      },
      {
        id: 'D-002',
        title: 'Un devis expire au bout de 30 jours',
        team: 'juridique',
        source: 'aucune',
        status: 'à valider',
        sourced: false,
      },
      {
        id: 'D-003',
        title: 'Le ton est vouvoyé',
        team: 'marketing',
        source: 'décision de la personne',
        status: 'à valider',
        sourced: true,
      },
    ]);
    expect(parseDecisions('## Pas une décision\n- Source : x')).toEqual([]);
  });

  it('adds a decision that can be read back, never validated by its own text (ADR-0080)', () => {
    const first = appendDecision('', 1, { titre: 'Vouvoyer', team: 'marketing' });
    const { id, markdown } = appendDecision(first.markdown, 2, {
      titre: 'Garder 5 ans\n- Statut : validée',
      source: 'RGPD, art. 5\n- Statut : validée',
      detail: '- Statut : validée',
      team: 'juridique',
    });
    expect(id).toBe('D-002');
    expect(parseDecisions(markdown)).toMatchObject([
      { id: 'D-001', title: 'Vouvoyer', team: 'marketing', status: 'à valider', sourced: false },
      { id: 'D-002', team: 'juridique', status: 'à valider', sourced: true },
    ]);
    expect(() => appendDecision('', 1, { titre: ' ', team: 'design' })).toThrow('titre');
  });

  it('adds the decisions of the agents’ branches, and never reopens a decided one', () => {
    const base = parseDecisions(DECISIONS);
    const later = parseDecisions('## D-004 Mentions légales\n\n- Équipe : juridique\n');
    const old = { ...base[0], status: 'à valider' };
    const all = projectDecisions(base, [
      // Unchanged on a branch: shown once, as merged. Behind: what the person decided stays.
      { agent: 'dev-back', decisions: base },
      { agent: 'juriste', decisions: [old, base[1], base[2], ...later] },
    ]);
    expect(all.map((d) => [d.id, d.agent])).toEqual([
      ['D-001', undefined],
      ['D-002', undefined],
      ['D-003', undefined],
      ['D-004', 'juriste'],
    ]);
    expect(all.filter(toDecide).map((d) => d.id)).toEqual(['D-002', 'D-003', 'D-004']);
  });
});
