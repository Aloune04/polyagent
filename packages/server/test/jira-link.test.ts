import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Board } from '../src/board.js';
import type { JiraClient, JiraIssue } from '../src/jira.js';
import { criteriaSection, JiraLink, priorityOf, ticketOf } from '../src/jira-link.js';

let tmp: string;
let board: Board;
let issues: JiraIssue[];
let reads: { project: string; fields: string[] }[];

const issue = (key: string, over: Partial<JiraIssue> = {}): JiraIssue => ({
  key,
  title: `Ticket ${key}`,
  description: '',
  status: 'To Do',
  category: 'new',
  labels: [],
  url: `https://acme.atlassian.net/browse/${key}`,
  extra: {},
  ...over,
});

/** A Jira client answering from `issues`, keeping what was read. */
const fakeClient = () =>
  ({
    issues: async (project: string, fields: string[] = []) => {
      reads.push({ project, fields });
      return issues;
    },
  }) as unknown as JiraClient;

const access = () => ({ site: 'https://acme.atlassian.net', user: 'a@b.fr', token: 't' });

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-jira-'));
  board = new Board(Board.fileIn(tmp));
  issues = [];
  reads = [];
});

afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('a project following a Jira project (ADR-0051)', () => {
  it('brings the tickets onto the board, in the column of their status category', async () => {
    const link = new JiraLink(JiraLink.fileIn(tmp), board, access, fakeClient);
    expect(await link.state()).toMatchObject({
      columns: { new: 'backlog', indeterminate: 'doing', done: 'done' },
      access: true,
    });
    issues = [
      issue('WEB-1', {
        title: 'Page contact',
        priority: 'High',
        description: 'Le formulaire.\n\n## Critères d’acceptation\n\n- Il envoie\n- Il confirme',
      }),
      issue('WEB-2', { status: 'In Progress', category: 'indeterminate' }),
      issue('WEB-3', { status: 'Done', category: 'done' }),
    ];
    await link.set({ project: 'web' });
    const last = await link.sync();
    expect(last).toMatchObject({ created: 3, updated: 0 });
    expect(reads.at(-1)).toEqual({ project: 'WEB', fields: [] });
    const { cards } = await board.state();
    const card = (key: string) => cards.find((c) => c.jira?.key === key)!;
    expect(card('WEB-1')).toMatchObject({
      title: 'Page contact',
      column: 'backlog',
      priority: 'haute',
      criteria: [
        { text: 'Il envoie', checked: false },
        { text: 'Il confirme', checked: false },
      ],
      jira: { key: 'WEB-1', status: 'To Do', category: 'new' },
    });
    expect(card('WEB-2').column).toBe('doing');
    // Done in Jira: done here, whatever the rule of the board's own work.
    expect(card('WEB-3').column).toBe('done');
  });

  it('keeps what Polyagent did until the status changes in Jira, and the checks of the criteria', async () => {
    const link = new JiraLink(JiraLink.fileIn(tmp), board, access, fakeClient);
    issues = [issue('WEB-1', { description: '## Acceptance criteria\n- A\n- B' })];
    await link.set({ project: 'WEB', columns: { new: 'todo' } });
    await link.sync();
    const id = (await board.state()).cards[0].id;
    expect((await board.card(id))?.column).toBe('todo');
    await board.move(id, 'review');
    await board.check(id, 'k1', true);

    // Same status in Jira, a criterion added: the card stays in review, A stays checked.
    issues = [issue('WEB-1', { description: '## Acceptance criteria\n- A\n- B\n- C' })];
    expect(await link.sync()).toMatchObject({ created: 0, updated: 1 });
    expect(await board.card(id)).toMatchObject({
      column: 'validation',
      criteria: [
        { text: 'A', checked: true },
        { text: 'B', checked: false },
        { text: 'C', checked: false },
      ],
    });
    // Done in Jira: it moves.
    issues = [issue('WEB-1', { category: 'done', status: 'Done' })];
    await link.sync();
    expect((await board.card(id))?.column).toBe('done');
    // An abandoned card does not come back.
    await board.abandon(id);
    await link.sync();
    expect((await board.state()).cards).toEqual([]);
  });

  it('reads the criteria from a custom field when one is chosen', async () => {
    const link = new JiraLink(JiraLink.fileIn(tmp), board, access, fakeClient);
    issues = [issue('WEB-1', { extra: { customfield_10042: '- Un\n- Deux' } })];
    await link.set({ project: 'WEB', criteriaField: 'customfield_10042' });
    await link.sync();
    expect(reads.at(-1)?.fields).toEqual(['customfield_10042']);
    expect((await board.state()).cards[0].criteria.map((c) => c.text)).toEqual(['Un', 'Deux']);
  });

  it('says why a reading failed, and refuses what is not a project key or a column', async () => {
    const failing = () =>
      ({
        issues: async () => {
          throw new Error('Jira refuse l’accès');
        },
      }) as unknown as JiraClient;
    const link = new JiraLink(JiraLink.fileIn(tmp), board, access, failing);
    await link.set({ project: 'WEB' });
    expect(await link.sync()).toMatchObject({ error: 'Jira refuse l’accès' });
    await expect(link.set({ project: 'WEB" OR 1=1' })).rejects.toThrow('Clé de projet');
    await expect(link.set({ columns: { done: 'ailleurs' } })).rejects.toThrow('Colonne inconnue');
    const noAccess = new JiraLink(JiraLink.fileIn(tmp), board, () => undefined, fakeClient);
    expect(await noAccess.sync()).toMatchObject({ error: /Pas d’accès/ });
    link.stop();
  });

  it('maps priorities and finds the criteria part of a description', () => {
    expect(['Highest', 'Haute', 'Medium', 'Low', undefined].map(priorityOf)).toEqual([
      'haute',
      'haute',
      'normale',
      'basse',
      'normale',
    ]);
    expect(
      criteriaSection('Intro\n\n**Critères d’acceptation**\n1. Un\n2. Deux\n## Notes\n- x'),
    ).toEqual(['Un', 'Deux']);
    expect(criteriaSection('Rien ici')).toEqual([]);
    expect(ticketOf(issue('A-1'), 'customfield_1').criteria).toEqual([]);
  });
});

describe('what Polyagent writes to Jira (ADR-0051)', () => {
  let transitions: { key: string; category: string }[];
  let comments: { key: string; text: string }[];
  const writer = () =>
    ({
      issues: async () => issues,
      transitionTo: async (key: string, category: string) => {
        transitions.push({ key, category });
        return category !== 'impossible';
      },
      comment: async (key: string, text: string) => {
        comments.push({ key, text });
      },
    }) as unknown as JiraClient;

  beforeEach(() => {
    transitions = [];
    comments = [];
  });

  it('proposes the transition of a moved card, and sends it only when the person says so', async () => {
    const link = new JiraLink(JiraLink.fileIn(tmp), board, access, writer);
    issues = [issue('WEB-1')];
    await link.set({ project: 'WEB' });
    await link.sync();
    const id = (await board.state()).cards[0].id;
    await board.move(id, 'doing');
    await link.review(await board.state());
    expect((await board.card(id))?.jira?.pending).toEqual({ category: 'indeterminate' });
    expect(transitions).toEqual([]);

    await link.send(id);
    expect(transitions).toEqual([{ key: 'WEB-1', category: 'indeterminate' }]);
    expect((await board.card(id))?.jira).toMatchObject({ category: 'indeterminate' });
    expect((await board.card(id))?.jira?.pending).toBeUndefined();
    await expect(link.send(id)).rejects.toThrow('Rien à écrire');

    // Ignored: Jira stays as it is, and it is not proposed again for that column.
    await board.move(id, 'todo');
    await link.review(await board.state());
    await link.ignore(id);
    await link.review(await board.state());
    expect((await board.card(id))?.jira?.pending).toBeUndefined();
    expect(transitions).toHaveLength(1);
  });

  it('writes at once with autoWrite, and adds the end comment of a card done in Polyagent', async () => {
    const link = new JiraLink(JiraLink.fileIn(tmp), board, access, writer);
    issues = [issue('WEB-1', { description: '## Critères d’acceptation\n- Il envoie' })];
    await link.set({ project: 'WEB', autoWrite: true });
    expect((await link.state()).autoWrite).toBe(true);
    await link.sync();
    const id = (await board.state()).cards[0].id;
    await board.markMerged(id);
    await board.check(id, 'k1', true);
    await board.move(id, 'done');
    await link.review(await board.state());
    expect(transitions).toEqual([{ key: 'WEB-1', category: 'done' }]);
    expect(comments).toHaveLength(1);
    expect(comments[0].text).toContain('Terminé dans Polyagent');
    expect(comments[0].text).toContain('- Il envoie');
    expect((await board.card(id))?.jira).toMatchObject({ category: 'done', commented: true });
    // Nothing more to write.
    await link.review(await board.state());
    expect(comments).toHaveLength(1);
  });
});

describe('cards of a cutting made into Jira tickets (ADR-0057)', () => {
  it('ties each card to its new ticket, so the import adds no second card', async () => {
    const saved: { project: string; title?: string; criteria?: string[] }[] = [];
    let refuse = false;
    const client = () =>
      ({
        issues: async () => issues,
        saveIssue: async (input: { project: string; title?: string; criteria?: string[] }) => {
          if (refuse) throw new Error('Jira a répondu 400 : champ requis');
          saved.push(input);
          return `WEB-${saved.length}`;
        },
      }) as unknown as JiraClient;
    const link = new JiraLink(JiraLink.fileIn(tmp), board, access, client);
    const draft = await board.setDraft({
      cards: [
        { title: 'Connexion', criteria: ['Le lien expire'], inSprint: true },
        { title: 'FAQ' },
        { title: 'Charte' },
      ],
      sprint: { goal: 'Se connecter', days: 7 },
    });
    const cards = await board.commitDraft({ cards: draft.cards.map((c) => ({ id: c.id })) });
    // Not followed yet: refused, the cards stay as they are.
    await expect(link.createTickets(cards)).rejects.toThrow('ne suit pas de projet Jira');
    await link.set({ project: 'WEB' });

    refuse = false;
    const result = await link.createTickets(cards.slice(0, 2));
    expect(result).toEqual({ created: ['WEB-1', 'WEB-2'] });
    expect(saved[0]).toMatchObject({
      project: 'WEB',
      title: 'Connexion',
      criteria: ['Le lien expire'],
    });
    const linked = await board.card(cards[0].id);
    expect(linked).toMatchObject({
      column: 'todo',
      jira: { key: 'WEB-1', url: 'https://acme.atlassian.net/browse/WEB-1', category: 'new' },
    });
    // The import finds them by their key: no second card, the column kept.
    issues = [
      issue('WEB-1', {
        title: 'Connexion',
        description: 'Critères d’acceptation :\n\n- Le lien expire',
      }),
      issue('WEB-2', { title: 'FAQ' }),
    ];
    await link.sync();
    const state = await board.state();
    expect(state.cards).toHaveLength(3);
    expect(state.cards.find((c) => c.id === cards[0].id)?.column).toBe('todo');

    // Jira refuses: the error said, the card left without a ticket.
    refuse = true;
    expect(await link.createTickets([cards[2]])).toEqual({
      created: [],
      error: 'Jira a répondu 400 : champ requis',
    });
    expect((await board.card(cards[2].id))?.jira).toBeUndefined();
  });
});
