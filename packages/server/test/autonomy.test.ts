import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  AutonomyJournal,
  cardsAdvanced,
  nextWave,
  reservedRequest,
  reservedSubject,
  WAVE_MS,
} from '../src/autonomy.js';

describe('what stays the person’s in autonomy (ADR-0085)', () => {
  it.each([
    'Je fusionne la branche dans main ?',
    'On peut pousser sur GitHub ?',
    'Supprimer l’ancienne table ?',
    'Je mets le site en ligne ?',
    'Déployer sur Vercel ?',
    'Prendre l’abonnement payant ?',
    'Quelle clé API utiliser ?',
    'Quel mot de passe pour la base ?',
    'Garder les données personnelles un an ?',
    'Quelles mentions légales afficher ?',
    'Valides-tu la règle métier D-012 ?',
    'Ajouter une carte pour le blog ?',
  ])('keeps « %s »', (text) => expect(reservedSubject(text)).toBeTruthy());

  it.each([
    'Style A ou style B pour la page ?',
    'Je valide ce plan en trois étapes ?',
    'Quel titre pour la page d’accueil ?',
    'On commence par le menu ou par la carte du restaurant ?',
  ])('lets the directeur decide « %s »', (text) => expect(reservedSubject(text)).toBeUndefined());

  it('allows only the permissions the auto mode would, and no trust of a folder', () => {
    const menu = { menu: true, question: 'Do you want to proceed?', options: ['Yes', 'No'] };
    const details = (command: string) => `Bash command · ${command}`;
    expect(reservedRequest({ ...menu, details: details('pnpm test') })).toBeUndefined();
    expect(reservedRequest({ ...menu, details: details('curl https://x.fr') })).toBeTruthy();
    expect(reservedRequest({ ...menu, details: 'Edit file · src/App.tsx' })).toBeTruthy();
    expect(reservedRequest({ ...menu, cursor: 1, details: details('pnpm test') })).toBeTruthy();
    // A choice between two solutions is not a permission.
    const choice = { menu: true, question: 'Quelle police ?', options: ['Inter', 'Georgia'] };
    expect(reservedRequest(choice)).toBeUndefined();
  });
});

describe('the waves of cards of the directeur (ADR-0089)', () => {
  it('stops at the third wave when no card advanced during the last two', () => {
    const [a, b, c] = [WAVE_MS, 3 * WAVE_MS, 5 * WAVE_MS];
    expect(nextWave([], 0, a)).toBe('new');
    // Cards added one by one are the same wave.
    expect(nextWave([a], 0, a + WAVE_MS - 1)).toBe('same');
    expect(nextWave([a], 0, b)).toBe('new');
    expect(nextWave([a, b], 0, c)).toBe('stuck');
    expect(nextWave([a, b], a + 1, c)).toBe('new');
    expect(nextWave([a, b, c], a + 1, c + WAVE_MS)).toBe('stuck');
  });

  it('counts a card that goes further than ever, not one that comes and goes', () => {
    const furthest = new Map<string, number>();
    const at = (column: 'backlog' | 'todo' | 'doing' | 'tests') =>
      cardsAdvanced(furthest, [{ id: 'c1', column }]);
    expect([at('backlog'), at('todo'), at('doing'), at('tests')]).toEqual([
      false,
      false,
      true,
      true,
    ]);
    expect([at('doing'), at('tests')]).toEqual([false, false]);
  });
});

describe('the journal of the decisions', () => {
  let dir: string;
  beforeEach(async () => (dir = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-autonomie-'))));
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  it('survives a restart and keeps the last hundred', async () => {
    const file = path.join(dir, 'state', 'autonomie.json');
    const journal = new AutonomyJournal(file);
    expect(await journal.load()).toEqual([]);
    for (let i = 0; i < 103; i++) {
      await journal.add({ at: i, agent: 'a', name: 'A', question: '?', answer: 'x', reason: 'y' });
    }
    const after = await new AutonomyJournal(file).load();
    expect(after).toHaveLength(100);
    expect(after[0].at).toBe(3);
  });
});
