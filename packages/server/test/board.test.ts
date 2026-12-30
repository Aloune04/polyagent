import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AgentInfo, BoardState } from '@multi-ide/shared';
import { stageOf } from '../src/agents.js';
import { Board } from '../src/board.js';

let tmp: string;
let file: string;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-tableau-'));
  file = Board.fileIn(tmp);
});

afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('agile board (ADR-0050)', () => {
  it('creates cards in the backlog, keeps them in order, and tells each change', async () => {
    const seen: BoardState[] = [];
    const board = new Board(file, (s) => seen.push(s));
    const a = await board.create({ title: '  Page contact ', criteria: ['Le formulaire envoie'] });
    expect(a).toMatchObject({
      title: 'Page contact',
      column: 'backlog',
      priority: 'normale',
      rank: 0,
      criteria: [{ id: 'k1', text: 'Le formulaire envoie', checked: false }],
    });
    const b = await board.create({ title: 'Mentions légales', column: 'todo', priority: 'haute' });
    await board.create({ title: 'FAQ' });
    expect((await board.state()).cards.map((c) => c.title)).toEqual([
      'Page contact',
      'FAQ',
      'Mentions légales',
    ]);
    expect(seen).toHaveLength(3);
    // Kept on disk.
    const again = new Board(file);
    expect((await again.card(b.id))?.column).toBe('todo');

    await expect(board.create({ title: '' })).rejects.toThrow('Titre manquant');
    await expect(board.create({ title: 'X', column: 'done' })).rejects.toThrow(
      /Backlog ou À faire/,
    );
    await expect(board.create({ title: 'X', priority: 'urgente' })).rejects.toThrow('Priorité');
    expect((await board.state()).cards).toHaveLength(3);
  });

  it('moves a card to a place in a column, never to done before its merge and its criteria', async () => {
    const board = new Board(file);
    const a = await board.create({ title: 'A', column: 'todo' });
    const b = await board.create({ title: 'B', column: 'todo' });
    const c = await board.create({ title: 'C', criteria: ['Un client mineur ne commande pas'] });
    await board.move(c.id, 'todo', 0);
    expect((await board.state()).cards.map((x) => x.title)).toEqual(['C', 'A', 'B']);

    await board.move(c.id, 'review');
    await expect(board.move(c.id, 'done')).rejects.toThrow(/après la fusion/);
    await board.markMerged(c.id);
    await expect(board.move(c.id, 'done')).rejects.toThrow(/1 critère/);
    await board.check(c.id, 'k1', true);
    expect((await board.move(c.id, 'done')).column).toBe('done');
    // Unchecked again: no longer done.
    expect((await board.check(c.id, 'k1', false)).column).toBe('validation');

    await expect(board.move(a.id, 'ailleurs')).rejects.toThrow('Colonne inconnue');
    await expect(board.move('inconnue', 'todo')).rejects.toThrow('Carte introuvable');
    expect((await board.card(b.id))?.rank).toBe(1);
  });

  it('keeps the checks of the criteria whose text stays, and abandons a card with its history', async () => {
    const board = new Board(file);
    const card = await board.create({ title: 'Devis', criteria: ['Total TTC juste', 'PDF'] });
    await board.check(card.id, 'k2', true);
    const changed = await board.update(card.id, {
      criteria: ['PDF', { text: 'Numéro sans trou' }],
      description: 'Devis en PDF',
      difficulty: 3,
    });
    expect(changed.criteria).toEqual([
      { id: 'k2', text: 'PDF', checked: true },
      { id: 'k3', text: 'Numéro sans trou', checked: false },
    ]);
    expect(changed).toMatchObject({ description: 'Devis en PDF', difficulty: 3 });
    await expect(board.update(card.id, { difficulty: 7 })).rejects.toThrow('Difficulté');

    await board.abandon(card.id);
    expect((await board.state()).cards).toEqual([]);
    expect((await board.card(card.id))?.title).toBe('Devis');
    await expect(board.move(card.id, 'todo')).rejects.toThrow('Carte introuvable');
  });

  it('runs optional sprints, whose unfinished cards leave when it closes', async () => {
    const board = new Board(file);
    const sprint = await board.createSprint('Livrer le devis', '2026-11-28');
    await expect(board.createSprint('X', '28/11')).rejects.toThrow('AAAA-MM-JJ');
    const a = await board.create({ title: 'A', column: 'todo', sprint: sprint.id });
    await expect(board.create({ title: 'B', sprint: 'inconnu' })).rejects.toThrow('Sprint');
    await board.closeSprint(sprint.id);
    expect((await board.card(a.id))?.sprint).toBeUndefined();
    await expect(board.closeSprint(sprint.id)).rejects.toThrow('déjà clos');
    await expect(board.update(a.id, { sprint: sprint.id })).rejects.toThrow('clos');
  });

  it('ties agents to a card and moves it forward on its own, never back nor to done', async () => {
    const board = new Board(file);
    const card = await board.create({ title: 'Devis' });
    await board.attachAgent(card.id, 'dev-back');
    await board.attachAgent(card.id, 'dev-back');
    expect((await board.card(card.id))?.agents).toEqual(['dev-back']);
    await board.advance(card.id, 'doing');
    expect((await board.card(card.id))?.column).toBe('doing');
    await board.advance(card.id, 'todo');
    expect((await board.card(card.id))?.column).toBe('doing');
    await board.advance(card.id, 'validation');
    expect((await board.card(card.id))?.column).toBe('validation');
  });

  it('applies changes one at a time', async () => {
    const board = new Board(file);
    await Promise.all(Array.from({ length: 10 }, (_, i) => board.create({ title: `T${i}` })));
    const ranks = (await board.state()).cards.map((c) => c.rank).sort((x, y) => x - y);
    expect(ranks).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(JSON.parse(await fs.readFile(file, 'utf8')).cards).toHaveLength(10);
  });
});

describe('criteria carried by a declared check (ADR-0042)', () => {
  it('checks them when the check passes on an agent of the card, unchecks when it fails', async () => {
    const board = new Board(file);
    const card = await board.create({
      title: 'Calcul',
      criteria: [{ text: 'Les tests Java passent', verification: 'tests-java' }, 'Joli'],
    });
    expect(card.criteria[0]).toMatchObject({ verification: 'tests-java', checked: false });
    expect(card.criteria[1].verification).toBeUndefined();

    // An agent of another card: nothing moves.
    await board.verificationResult('a2', 'tests-java', true);
    expect((await board.card(card.id))?.criteria[0].checked).toBe(false);

    await board.attachAgent(card.id, 'a1');
    await board.verificationResult('a1', 'tests-java', true);
    expect((await board.card(card.id))?.criteria.map((c) => c.checked)).toEqual([true, false]);

    // Done, then red again: unchecked, back to review.
    await board.check(card.id, 'k2', true);
    await board.markMerged(card.id);
    await board.move(card.id, 'done');
    await board.verificationResult('a1', 'tests-java', false);
    const after = await board.card(card.id);
    expect(after?.criteria[0].checked).toBe(false);
    expect(after?.column).toBe('validation');
  });

  it('keeps the check of a criterion edited as plain text, removes it on null', async () => {
    const board = new Board(file);
    const card = await board.create({
      title: 'Calcul',
      criteria: [{ text: 'Les tests Java passent', verification: 'tests-java' }],
    });
    const kept = await board.update(card.id, { criteria: ['Les tests Java passent', 'Autre'] });
    expect(kept.criteria[0].verification).toBe('tests-java');
    const removed = await board.update(card.id, {
      criteria: [{ text: 'Les tests Java passent', verification: null }],
    });
    expect(removed.criteria[0].verification).toBeUndefined();
    await expect(
      board.update(card.id, { criteria: [{ text: 'X', verification: 'rm -rf' }] }),
    ).rejects.toThrow('Vérification invalide');
  });
});

describe('the cutting of the ADRs into cards, and a first sprint (ADR-0057)', () => {
  const proposed = {
    author: 'Directeur',
    cards: [
      {
        title: 'Se connecter',
        description: 'Par lien magique.',
        criteria: ['Le lien expire en 15 min'],
        team: 'dev',
        difficulty: 2,
        adr: '0003-supabase-backend.md',
        inSprint: true,
      },
      { title: 'Charte graphique', team: 'design', difficulty: 1, inSprint: true },
      { title: 'Mode hors ligne', difficulty: 4 },
    ],
    sprint: { goal: 'Une lectrice se connecte', days: 10 },
  };

  it('shows a draft, then creates the cards kept, the sprint ones in À faire', async () => {
    const seen: BoardState[] = [];
    const board = new Board(file, (s) => seen.push(s));
    const draft = await board.setDraft(proposed, (d) => (d === 2 ? 3_600_000 : undefined));
    expect(draft.cards.map((c) => [c.title, c.inSprint, c.estimateMs])).toEqual([
      ['Se connecter', true, 3_600_000],
      ['Charte graphique', true, undefined],
      ['Mode hors ligne', false, undefined],
    ]);
    // The page sees it with the board, and nothing is on the board yet.
    expect(seen.at(-1)?.draft?.author).toBe('Directeur');
    expect(seen.at(-1)?.cards).toEqual([]);

    // The person drops the charte, renames one, and takes the hors-ligne card out of the sprint.
    const [login, , offline] = draft.cards;
    const created = await board.commitDraft(
      {
        cards: [
          { id: login.id, title: 'Connexion par lien' },
          { id: offline.id, inSprint: false },
        ],
      },
      new Date('2026-11-20T10:00:00Z'),
    );
    expect(created.map((c) => [c.title, c.column, c.team, c.difficulty])).toEqual([
      ['Connexion par lien', 'todo', 'dev', 2],
      ['Mode hors ligne', 'backlog', undefined, 4],
    ]);
    expect(created[0].description).toBe('Par lien magique.\n\nADR : 0003-supabase-backend.md');
    expect(created[0].criteria).toMatchObject([{ text: 'Le lien expire en 15 min' }]);
    const state = await board.state();
    expect(state.draft).toBeUndefined();
    expect(state.sprints).toEqual([
      { id: expect.any(String), goal: 'Une lectrice se connecte', ends: '2026-11-30' },
    ]);
    expect(created[0].sprint).toBe(state.sprints[0].id);
    expect(created[1].sprint).toBeUndefined();
    // Kept on disk, without the draft.
    expect((await new Board(file).state()).cards).toHaveLength(2);
  });

  it('refuses a second sprint, checks the draft, and drops it on request', async () => {
    const board = new Board(file);
    await expect(board.setDraft({ cards: [] })).rejects.toThrow('au moins une carte');
    await expect(
      board.setDraft({ cards: [{ title: 'X' }], sprint: { goal: 'G', days: 45 } }),
    ).rejects.toThrow('de 1 à 30 jours');
    await expect(board.setDraft({ cards: [{ title: 'X', difficulty: 9 }] })).rejects.toThrow();
    await board.createSprint('Déjà là');
    const draft = await board.setDraft(proposed);
    await expect(
      board.commitDraft({ cards: draft.cards.map((c) => ({ id: c.id })) }),
    ).rejects.toThrow('Un sprint est déjà en cours');
    // Without the sprint, the cards go to the backlog.
    const created = await board.commitDraft({
      cards: draft.cards.map((c) => ({ id: c.id, inSprint: false })),
    });
    expect(created.every((c) => c.column === 'backlog' && !c.sprint)).toBe(true);
    await board.setDraft(proposed);
    await board.dropDraft();
    expect((await board.state()).draft).toBeUndefined();
    await expect(board.commitDraft({ cards: [] })).rejects.toThrow('Pas de découpage');
  });
});

describe('the columns of the work: tests, review, validation (ADR-0058)', () => {
  it('moves forward stage by stage, back to « En cours » with a count, never back before the tests', async () => {
    const board = new Board(file);
    const card = await board.create({ title: 'Connexion', column: 'todo' });
    await board.sendBack(card.id);
    expect((await board.card(card.id))?.returns).toBeUndefined();
    for (const to of ['doing', 'tests', 'relecture', 'validation'] as const) {
      await board.advance(card.id, to);
      expect((await board.card(card.id))?.column).toBe(to);
    }
    await board.advance(card.id, 'tests');
    expect((await board.card(card.id))?.column).toBe('validation');
    await board.sendBack(card.id);
    await board.advance(card.id, 'relecture');
    await board.sendBack(card.id);
    expect(await board.card(card.id)).toMatchObject({ column: 'doing', returns: 2 });
  });

  it('takes « En revue » of an older board as « À valider »', async () => {
    await fs.writeFile(
      file,
      JSON.stringify({
        cards: [
          {
            id: 'c1',
            title: 'Ancienne',
            column: 'review',
            criteria: [],
            agents: [],
            rank: 0,
            priority: 'normale',
            createdAt: 1,
            updatedAt: 1,
          },
        ],
        sprints: [],
      }),
    );
    const board = new Board(file);
    expect((await board.card('c1'))?.column).toBe('validation');
    expect((await board.move('c1', 'review')).column).toBe('validation');
  });

  it('reads the stage of each agent from its role', () => {
    const agent = (id: string, team?: string, leads?: 'team') =>
      ({
        role: {
          id,
          name: id,
          ...(team ? { team: { id: team, name: team } } : {}),
          ...(leads ? { leads } : {}),
        },
      }) as unknown as AgentInfo;
    expect(stageOf(agent('dev-front', 'dev'))).toBe('doing');
    expect(stageOf(agent('testeur', 'dev'))).toBe('tests');
    expect(stageOf(agent('relecteur', 'dev'))).toBe('relecture');
    expect(stageOf(agent('securite', 'dev'))).toBe('relecture');
    expect(stageOf(agent('dpo', 'juridique'))).toBe('relecture');
    expect(stageOf(agent('chef-juridique', 'juridique', 'team'))).toBe('doing');
  });
});
