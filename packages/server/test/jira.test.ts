import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkWrite, JiraWrites } from '../src/jira-writes.js';
import {
  adfToMarkdown,
  JiraClient,
  normalizeSite,
  wikiToMarkdown,
  type AdfNode,
  type JiraAccess,
} from '../src/jira.js';

interface Call {
  method: string;
  url: string;
  auth: string;
  body?: Record<string, unknown>;
}

type Answer = unknown;

/** A fake Jira answering from a table of routes, and keeping the requests it got. */
function fakeJira(kind: 'Cloud' | 'Server', routes: Record<string, Answer>) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const body = init?.body
      ? (JSON.parse(String(init.body)) as Record<string, unknown>)
      : undefined;
    calls.push({
      method,
      url: url.pathname + url.search,
      auth: (init?.headers as Record<string, string>).Authorization,
      body,
    });
    if (url.pathname.endsWith('/rest/api/2/serverInfo')) {
      return Response.json({ deploymentType: kind });
    }
    const path = url.pathname.replace(/^\/jira/, '');
    const answer = routes[`${method} ${path}`];
    if (answer === undefined) return new Response('introuvable', { status: 404 });
    // `null`: a change Jira answers with 204, without a body.
    if (answer === null) return new Response(null, { status: 204 });
    return Response.json(
      typeof answer === 'function' ? (answer as (b: unknown) => unknown)(body) : answer,
    );
  }) as typeof fetch;
  return { calls, fetchImpl };
}

const text = (t: string, marks?: AdfNode['marks']): AdfNode => ({ type: 'text', text: t, marks });
const paragraph = (...content: AdfNode[]): AdfNode => ({ type: 'paragraph', content });

const adfDescription: AdfNode = {
  type: 'doc',
  content: [
    paragraph(text('Formulaire de '), text('contact', [{ type: 'strong' }])),
    { type: 'heading', attrs: { level: 2 }, content: [text('Critères d’acceptation')] },
    {
      type: 'bulletList',
      content: [
        { type: 'listItem', content: [paragraph(text('Le formulaire envoie'))] },
        {
          type: 'listItem',
          content: [
            paragraph(
              text('Voir '),
              text('la doc', [{ type: 'link', attrs: { href: 'https://ex.fr' } }]),
            ),
          ],
        },
      ],
    },
    { type: 'codeBlock', attrs: { language: 'ts' }, content: [text('send()')] },
  ],
};

describe('Jira Cloud and Server behind one client (ADR-0051)', () => {
  it('reads a Jira Cloud with an e-mail and a token, in REST v3, text from ADF', async () => {
    const { calls, fetchImpl } = fakeJira('Cloud', {
      'GET /rest/api/3/myself': { displayName: 'Alex', accountId: 'x' },
      'GET /rest/api/3/project/search': { values: [{ key: 'WEB', name: 'Site web', id: '1' }] },
      'POST /rest/api/3/search/jql': (body: { nextPageToken?: string }) =>
        body.nextPageToken
          ? {
              issues: [
                {
                  key: 'WEB-1',
                  fields: {
                    summary: 'Accueil',
                    status: { name: 'Terminé', statusCategory: { key: 'done' } },
                  },
                },
              ],
            }
          : {
              nextPageToken: 'p2',
              issues: [
                {
                  key: 'WEB-2',
                  fields: {
                    summary: 'Page contact',
                    description: adfDescription,
                    status: { name: 'En cours', statusCategory: { key: 'indeterminate' } },
                    priority: { name: 'High' },
                    labels: ['site'],
                  },
                },
              ],
            },
    });
    const jira = new JiraClient(
      { site: 'https://acme.atlassian.net/', user: 'a@b.fr', token: 'jeton' },
      fetchImpl,
    );
    expect(await jira.detect()).toBe('cloud');
    expect(await jira.myself()).toBe('Alex');
    expect(await jira.projects()).toEqual([{ key: 'WEB', name: 'Site web' }]);
    const issues = await jira.issues('WEB');
    expect(issues.map((i) => [i.key, i.category])).toEqual([
      ['WEB-2', 'indeterminate'],
      ['WEB-1', 'done'],
    ]);
    expect(issues[0]).toMatchObject({
      title: 'Page contact',
      priority: 'High',
      labels: ['site'],
      url: 'https://acme.atlassian.net/browse/WEB-2',
    });
    expect(issues[0].description).toBe(
      [
        'Formulaire de **contact**',
        '',
        '## Critères d’acceptation',
        '',
        '- Le formulaire envoie',
        '- Voir [la doc](https://ex.fr)',
        '',
        '```ts',
        'send()',
        '```',
      ].join('\n'),
    );
    const basic = `Basic ${Buffer.from('a@b.fr:jeton').toString('base64')}`;
    expect(calls.every((c) => c.auth === basic)).toBe(true);
    expect(calls.find((c) => c.url === '/rest/api/3/search/jql')?.body?.jql).toBe(
      'project = "WEB" ORDER BY created DESC',
    );
  });

  it('reads a Jira Server with a personal access token, in REST v2, text from wiki markup', async () => {
    const wiki = [
      'h2. But',
      '*Important* : voir [doc|https://ex.fr]',
      '* un',
      '** deux',
      '{code:bash}',
      'ls -la',
      '{code}',
    ].join('\n');
    const { calls, fetchImpl } = fakeJira('Server', {
      'GET /rest/api/2/myself': { displayName: 'Alex M', name: 'alex' },
      'GET /rest/api/2/project': [{ key: 'OPS', name: 'Exploitation' }],
      'POST /rest/api/2/search': (body: { startAt: number }) => ({
        total: 2,
        issues:
          body.startAt === 0
            ? [
                {
                  key: 'OPS-7',
                  fields: {
                    summary: 'Sauvegardes',
                    description: wiki,
                    status: { name: 'Open', statusCategory: { key: 'new' } },
                  },
                },
              ]
            : [
                {
                  key: 'OPS-6',
                  fields: {
                    summary: 'Supervision',
                    status: { name: 'Done', statusCategory: { key: 'done' } },
                  },
                },
              ],
      }),
    });
    const jira = new JiraClient({ site: 'https://jira.acme.fr/jira', token: 'pat' }, fetchImpl);
    expect(await jira.detect()).toBe('server');
    expect(await jira.myself()).toBe('Alex M');
    expect(await jira.projects()).toEqual([{ key: 'OPS', name: 'Exploitation' }]);
    const issues = await jira.issues('OPS');
    expect(issues.map((i) => i.key)).toEqual(['OPS-7', 'OPS-6']);
    expect(issues[0].description).toBe(
      [
        '## But',
        '**Important** : voir [doc](https://ex.fr)',
        '- un',
        '  - deux',
        '```bash',
        'ls -la',
        '```',
      ].join('\n'),
    );
    expect(issues[0].url).toBe('https://jira.acme.fr/jira/browse/OPS-7');
    expect(calls.every((c) => c.auth === 'Bearer pat')).toBe(true);
  });

  it('says plainly when Jira refuses the access or the address is wrong', async () => {
    const refusing = (async () => new Response('non', { status: 401 })) as typeof fetch;
    const jira = new JiraClient({ site: 'https://x.atlassian.net', token: 't' }, refusing);
    await expect(jira.detect()).rejects.toThrow(/refuse l’accès/);
    await expect(jira.issues('X" OR 1=1')).rejects.toThrow('Clé de projet Jira invalide');
    expect(() => normalizeSite('ftp://x')).toThrow('http ou https');
    expect(() => normalizeSite('pas une adresse')).toThrow('invalide');
  });

  it('turns the common forms of ADF and wiki markup into Markdown', () => {
    expect(
      adfToMarkdown({
        type: 'doc',
        content: [{ type: 'blockquote', content: [paragraph(text('cité'))] }, { type: 'rule' }],
      }),
    ).toBe('> cité\n\n---');
    expect(wikiToMarkdown('bq. cité\n# premier\n# second\n-barré- et _penché_ et {{code}}')).toBe(
      '> cité\n1. premier\n1. second\n~~barré~~ et *penché* et `code`',
    );
  });
});

describe('writing to Jira (ADR-0051)', () => {
  it('moves a ticket by the transition of its workflow, and comments in ADF or wiki markup', async () => {
    const transitions = {
      transitions: [
        { id: '11', to: { statusCategory: { key: 'new' } } },
        { id: '21', to: { statusCategory: { key: 'indeterminate' } } },
      ],
    };
    const cloud = fakeJira('Cloud', {
      'GET /rest/api/3/issue/WEB-1/transitions': transitions,
      'POST /rest/api/3/issue/WEB-1/transitions': {},
      'POST /rest/api/3/issue/WEB-1/comment': {},
    });
    const jira = new JiraClient(
      { site: 'https://acme.atlassian.net', user: 'a@b.fr', token: 't' },
      cloud.fetchImpl,
    );
    expect(await jira.transitionTo('WEB-1', 'indeterminate')).toBe(true);
    expect(await jira.transitionTo('WEB-1', 'done')).toBe(false);
    await jira.comment('WEB-1', 'Fini.\n- A\n- B');
    const posted = cloud.calls.filter((c) => c.method === 'POST').map((c) => c.body);
    expect(posted[0]).toEqual({ transition: { id: '21' } });
    expect(posted[1]).toEqual({
      body: {
        type: 'doc',
        attrs: { version: 1 },
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Fini.' }] },
          {
            type: 'bulletList',
            content: ['A', 'B'].map((t) => ({
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }],
            })),
          },
        ],
      },
    });
    await expect(jira.comment('WEB-1 OR x', 'non')).rejects.toThrow('Clé de ticket Jira invalide');

    const server = fakeJira('Server', { 'POST /rest/api/2/issue/OPS-7/comment': {} });
    await new JiraClient({ site: 'https://jira.acme.fr', token: 'pat' }, server.fetchImpl).comment(
      'OPS-7',
      'Fini.\n- A',
    );
    expect(server.calls.at(-1)?.body).toEqual({ body: 'Fini.\n* A' });
  });
});

describe('the directeur writes to Jira, after a « oui » (ADR-0057)', () => {
  const site = { site: 'https://acme.atlassian.net', user: 'a@b.fr', token: 't' };
  const routes = {
    'GET /rest/api/3/myself': { accountId: 'acc-1', displayName: 'Alex' },
    'POST /rest/api/3/project': { key: 'COC', id: '10' },
    'GET /rest/api/3/project/COC': {
      issueTypes: [
        { id: '1', name: 'Sous-tâche', subtask: true },
        { id: '2', name: 'Tâche' },
        { id: '3', name: 'Story' },
      ],
    },
    'POST /rest/api/3/issue': { key: 'COC-1' },
    'PUT /rest/api/3/issue/COC-1': null,
    'GET /rest/agile/1.0/board': { values: [{ id: 7, type: 'scrum' }] },
    'POST /rest/agile/1.0/sprint': { id: 42, name: 'Sprint 1' },
    'POST /rest/agile/1.0/sprint/42/issue': null,
  };

  it('creates a project, a ticket with its criteria, changes it, and creates a sprint', async () => {
    const fake = fakeJira('Cloud', routes);
    const jira = new JiraClient(site, fake.fetchImpl);
    expect(
      await jira.createProject({ key: 'coc', name: 'Mon projet', template: 'kanban' }),
    ).toEqual({
      key: 'COC',
      name: 'Mon projet',
    });
    expect(fake.calls.find((c) => c.url === '/rest/api/3/project')?.body).toMatchObject({
      key: 'COC',
      leadAccountId: 'acc-1',
      projectTemplateKey: 'com.pyxis.greenhopper.jira:gh-simplified-kanban-classic',
    });
    expect(
      await jira.saveIssue({
        project: 'COC',
        title: 'Se connecter',
        description: 'Par lien magique.',
        criteria: ['Le lien expire en 15 min'],
        priority: 'High',
      }),
    ).toBe('COC-1');
    const created = fake.calls.find((c) => c.url === '/rest/api/3/issue')?.body as {
      fields: Record<string, unknown>;
    };
    // The story type, never a sub-task; the criteria in the description, read back by Polyagent.
    expect(created.fields).toMatchObject({
      summary: 'Se connecter',
      project: { key: 'COC' },
      issuetype: { id: '3' },
      priority: { name: 'High' },
    });
    expect(adfToMarkdown(created.fields.description as AdfNode)).toBe(
      "Par lien magique.\n\nCritères d'acceptation :\n\n- Le lien expire en 15 min",
    );
    // A change answers 204, without a body.
    expect(await jira.saveIssue({ project: 'COC', key: 'COC-1', title: 'Connexion' })).toBe(
      'COC-1',
    );
    expect(fake.calls.at(-1)).toMatchObject({
      method: 'PUT',
      body: { fields: { summary: 'Connexion' } },
    });
    expect(
      await jira.createSprint({
        project: 'COC',
        name: 'Sprint 1',
        goal: 'Se connecter',
        start: '2026-11-23',
        end: '2026-12-04',
        issues: ['COC-1'],
      }),
    ).toEqual({ id: 42, name: 'Sprint 1' });
    expect(fake.calls.find((c) => c.url === '/rest/agile/1.0/sprint')?.body).toEqual({
      name: 'Sprint 1',
      originBoardId: 7,
      goal: 'Se connecter',
      startDate: '2026-11-23T09:00:00.000Z',
      endDate: '2026-12-04T18:00:00.000Z',
    });
    expect(fake.calls.at(-1)?.body).toEqual({ issues: ['COC-1'] });
    // Never a deletion.
    expect(fake.calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  it('refuses a sprint on a Kanban board, and checks every write before keeping it', async () => {
    const fake = fakeJira('Cloud', {
      ...routes,
      'GET /rest/agile/1.0/board': { values: [{ id: 8, type: 'kanban' }] },
    });
    await expect(
      new JiraClient(site, fake.fetchImpl).createSprint({ project: 'COC', name: 'S', issues: [] }),
    ).rejects.toThrow('pas de tableau Scrum');
    expect(() => checkWrite({ kind: 'supprimer', key: 'COC-1' })).toThrow('Écriture inconnue');
    expect(() => checkWrite({ kind: 'projet', key: 'c o', name: 'X' })).toThrow('Clé de projet');
    expect(() => checkWrite({ kind: 'ticket', project: 'COC' })).toThrow('Il manque le titre');
    expect(() => checkWrite({ kind: 'ticket', key: 'COC-1' })).toThrow('Rien à changer');
    expect(() =>
      checkWrite({
        kind: 'sprint',
        project: 'COC',
        name: 'S',
        start: '2026-12-04',
        end: '2026-11-23',
      }),
    ).toThrow('avant son début');
    expect(checkWrite({ kind: 'ticket', key: 'coc-2', priority: 'Low' })).toEqual({
      kind: 'ticket',
      project: 'COC',
      key: 'COC-2',
      priority: 'Low',
    });
  });

  it('keeps each write for the person, writes it on « oui », drops it on « non »', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-jira-'));
    try {
      const fake = fakeJira('Cloud', routes);
      const file = JiraWrites.fileIn(dir);
      const client = (a: JiraAccess) => new JiraClient(a, fake.fetchImpl);
      const writes = new JiraWrites(file, () => site, client);
      const asked = await writes.ask(
        { kind: 'ticket', project: 'COC', title: 'Se connecter' },
        { auto: false, from: 'mon_projet' },
      );
      expect(asked).toMatchObject({
        waiting: {
          summary: 'Créer un ticket dans COC : titre « Se connecter »',
          from: 'mon_projet',
        },
      });
      expect(fake.calls.filter((c) => c.method !== 'GET')).toEqual([]);
      // Kept across a restart.
      const again = new JiraWrites(file, () => site, client);
      const [waiting] = await again.list();
      expect(await again.confirm(waiting.id)).toMatchObject({ done: 'Ticket COC-1 créé' });
      expect(await again.list()).toEqual([]);

      // Automatic writes: at once, except a new Jira project, which always waits.
      const auto = await writes.ask(
        { kind: 'ticket', key: 'COC-1', title: 'Connexion' },
        { auto: true },
      );
      expect(auto).toEqual({ done: 'COC-1 modifié' });
      const project = await writes.ask(
        { kind: 'projet', key: 'NEW', name: 'Nouveau' },
        { auto: true },
      );
      expect('waiting' in project).toBe(true);
      const refused = await writes.refuse((project as { waiting: { id: string } }).waiting.id);
      expect(refused.summary).toBe('Créer le projet Jira NEW « Nouveau » (Scrum)');
      expect(fake.calls.some((c) => c.method === 'POST' && c.url === '/rest/api/3/project')).toBe(
        false,
      );
      await expect(writes.confirm('inconnu')).rejects.toThrow('introuvable');
      // Without an access, nothing is kept.
      const none = new JiraWrites(file, () => undefined);
      await expect(
        none.ask({ kind: 'ticket', project: 'COC', title: 'X' }, { auto: false }),
      ).rejects.toThrow('Pas d’accès');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
