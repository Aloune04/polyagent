import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { waitForProject } from './helpers';

/** An empty whiteboard, then the Direction tab open with it. */
async function openWhiteboard(page: Page, request: APIRequestContext) {
  const board = (await (await request.get('/api/idees')).json()) as {
    notes: { id: string }[];
    ideas: { id: string }[];
  };
  for (const n of board.notes) await request.delete(`/api/idees/notes/${n.id}`);
  for (const i of board.ideas) await request.delete(`/api/idees/idees/${i.id}`);
  await request.post('/api/direction');
  await page.goto('/');
  await page.getByTestId('project-tabs').getByText('Direction').click();
  await page.getByTestId('ideas-button').click();
  return page.getByTestId('whiteboard');
}

test.beforeAll(async ({ request }) => waitForProject(request));

test('the whiteboard of ideas: post-its laid, written, gathered and moved (ADR-0059)', async ({
  page,
  request,
}) => {
  const board = await openWhiteboard(page, request);
  await expect(board).toContainText('Pose ici tes idées');

  // A post-it, its text typed over the one given.
  await board.getByTestId('add-note').click();
  const note = board.getByTestId('note');
  await expect(note).toHaveCount(1);
  await expect(note.getByLabel('Texte du post-it')).toBeFocused();
  await page.keyboard.type('Un club de lecture entre amies');
  await board.getByLabel('Nouvelle idée').click();
  await expect
    .poll(
      async () =>
        ((await (await request.get('/api/idees')).json()) as { notes: { text: string }[] }).notes[0]
          ?.text,
    )
    .toBe('Un club de lecture entre amies');

  // An idea, and the post-it put in it.
  await board.getByLabel('Nouvelle idée').fill('Lecture partagée');
  await board.getByRole('button', { name: '+ Idée' }).click();
  await expect(board.getByTestId('idea')).toContainText('Lecture partagée');
  await note.getByLabel('Idée du post-it').selectOption({ label: 'Lecture partagée' });
  await expect(note.locator('.note-handle')).toContainText('Lecture partagée');
  // The idea chosen: its sheet, ready for a study (ADR-0059, part 2).
  const sheet = board.getByTestId('idea-sheet');
  await expect(sheet).toContainText('Brouillon');
  await expect(sheet.getByTestId('ask-study')).toHaveText('Demander une étude');
  // The person's decision (ADR-0059, part 3): kept for later.
  await sheet.getByTestId('idea-decision').getByRole('button', { name: 'Plus tard' }).click();
  await expect(sheet).toContainText('Gardée pour plus tard');

  // Moved by its handle, and kept there.
  const handle = note.locator('.note-handle');
  const before = (await note.boundingBox())!;
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + 20, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 220, grip.y + 140, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(
      async () =>
        ((await (await request.get('/api/idees')).json()) as { notes: { x: number }[] }).notes[0]
          ?.x,
    )
    .toBeGreaterThan(150);
  await page.screenshot({ path: 'test-results/captures/tableau-blanc.png' });

  await page.reload();
  await page.getByTestId('project-tabs').getByText('Direction').click();
  await page.getByTestId('ideas-button').click();
  const kept = page.getByTestId('whiteboard').getByTestId('note');
  await expect(kept.getByLabel('Texte du post-it')).toHaveValue('Un club de lecture entre amies');
  expect((await kept.boundingBox())!.x).toBeGreaterThan(before.x + 150);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test('the whiteboard fits the screen, its ideas above the post-its', async ({
    page,
    request,
  }) => {
    const board = await openWhiteboard(page, request);
    await board.getByTestId('add-note').tap();
    await expect(board.getByTestId('note')).toHaveCount(1);
    await page.screenshot({ path: 'test-results/captures/tableau-blanc-telephone.png' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );
    await board.getByRole('button', { name: 'Fermer le tableau blanc' }).tap();
    await expect(board).toBeHidden();
  });
});

test('the list of ideas is widened by sliding its edge, and stays so', async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'a mouse slides the edge');
  const board = await openWhiteboard(page, request);
  const list = board.getByRole('complementary', { name: 'Idées' });
  const before = (await list.boundingBox())!.width;
  const edge = (await board.getByTestId('ideas-splitter').boundingBox())!;
  await page.mouse.move(edge.x + edge.width / 2, edge.y + 40);
  await page.mouse.down();
  await page.mouse.move(edge.x + 300, edge.y + 40, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await list.boundingBox())!.width).toBeGreaterThan(before + 200);
  const widened = (await list.boundingBox())!.width;

  // Kept by the browser: the page opened again shows it as left.
  const again = await openWhiteboard(page, request);
  await expect
    .poll(
      async () => (await again.getByRole('complementary', { name: 'Idées' }).boundingBox())!.width,
    )
    .toBeCloseTo(widened, 0);
});

test('a new board puts the ideas away with the old ones, brought back when wanted (ADR-0064)', async ({
  page,
  request,
}) => {
  const board = await openWhiteboard(page, request);
  await board.getByLabel('Nouvelle idée').fill('Coach sportif');
  await board.getByRole('button', { name: '+ Idée' }).click();
  await board.getByTestId('add-note').click();
  await expect(board.getByTestId('note')).toHaveCount(1);

  page.once('dialog', (d) => void d.accept());
  await board.getByTestId('archive-ideas').click();
  await expect(board.getByTestId('idea')).toHaveCount(0);
  await expect(board.getByTestId('note')).toHaveCount(0);
  await expect(board).toContainText('Pose ici tes idées');

  const old = board.getByTestId('old-ideas');
  await old.locator('summary').click();
  await old.getByRole('button', { name: /Coach sportif/ }).click();
  await board.getByTestId('restore-idea').click();
  await expect(board.getByTestId('idea')).toContainText('Coach sportif');
  await expect(board.getByTestId('note')).toHaveCount(1);
  await expect(old).toHaveCount(0);
});

test('an idea studied opens on the teams its study advises, the other choices kept (ADR-0079)', async ({
  page,
  request,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const plan = {
    name: 'fleurs',
    folder: 'C:/atelier',
    template: 'web',
    tracking: 'libre',
  };
  const idea = {
    id: 'i1',
    title: 'Une boutique de fleurs',
    status: 'etudiee',
    at: 1,
    plan,
    study: {
      askedAt: 1,
      parts: ['chef'],
      teams: ['dev', 'juridique'],
      written: { chef: { text: 'Ok', by: 'Chef', at: 2 } },
    },
  };
  await page.route('**/api/ia', (route) =>
    route.fulfill({
      json: { ais: [{ id: 'ia', name: 'IA de test', ready: true, access: 'local' }], kinds: [] },
    }),
  );
  await page.route('**/api/idees', (route) =>
    route.fulfill({ json: { notes: [], ideas: [idea] } }),
  );
  const board = await openWhiteboard(page, request);
  await board.getByTestId('idea').getByRole('button').first().click();
  await button('Lancer le projet').click();
  const dialog = page.getByRole('dialog', { name: 'Création guidée' });
  await expect(dialog).toContainText('équipes conseillées par l’étude');
  await expect(dialog.getByRole('checkbox', { name: /Juridique/ })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: /Design/ })).not.toBeChecked();
  await button('Suivant').click();
  await expect(dialog.getByRole('heading', { name: 'Récapitulatif' })).toBeVisible();
  for (const text of ['fleurs', 'C:/atelier', 'Application web', 'Sans tableau', 'Juridique'])
    await expect(dialog).toContainText(text);
  await page.route('**/api/project/guide', (route) => route.fulfill({ json: { id: 'fleurs' } }));
  const created = page.waitForRequest('**/api/project/guide');
  await button('Créer et lancer').click();
  expect((await created).postDataJSON()).toMatchObject({
    ...plan,
    teams: ['dev', 'juridique'],
    ideaId: 'i1',
    startChef: true,
  });
});

test('a study is followed on the whiteboard, its agents answered there (ADR-0078)', async ({
  page,
  request,
}) => {
  const now = Date.now();
  const trust = {
    state: 'waiting',
    since: now,
    question: 'Claude Code demande s’il peut faire confiance à ce dossier',
    options: ['No, exit', 'Yes, I trust this repository'],
    cursor: 0,
    menu: true,
  };
  const agent = (id: string, role: string, name: string, more: object) => ({
    id,
    name,
    task: '',
    branch: `agent/${id}`,
    worktreePath: '',
    createdAt: now,
    build: { status: 'success', run: 1, errors: [], output: '', stale: false },
    changedFiles: [],
    commitsAhead: 0,
    commitsBehind: 0,
    live: { status: 'stopped', url: '' },
    feedback: { enabled: true, attempts: 0, total: 0, gaveUp: false, outOfScope: false },
    merge: { inProgress: false, conflicts: [] },
    historyLength: 0,
    role: { id: role, name },
    ...more,
  });
  // The real events of the Direction tab, with the agents of a study added.
  let push: (agent: object) => void = () => {};
  await page.routeWebSocket('**/ws/events*', (ws) => {
    const server = ws.connectToServer();
    push = (a) => ws.send(JSON.stringify({ type: 'agent', agent: a }));
    server.onMessage((m) => ws.send(m));
  });
  const idea = {
    id: 'i1',
    title: 'Une boutique de fleurs',
    status: 'etude',
    at: now,
    study: {
      askedAt: now,
      parts: ['chef', 'finances', 'competences', 'critique'],
      written: { critique: { text: 'Ok', by: 'Critique', at: now } },
    },
  };
  const board = await openWhiteboard(page, request);
  await page.route('**/api/idees', (route) =>
    route.fulfill({ json: { notes: [], ideas: [idea] } }),
  );
  const sent: unknown[] = [];
  await page.route('**/api/agents/*/message*', (route) => {
    sent.push([
      route
        .request()
        .url()
        .match(/agents\/([^/]+)/)![1],
      route.request().postDataJSON(),
    ]);
    return route.fulfill({ json: {} });
  });
  const chef = agent('etude-chef', 'chef-etudes', 'Chef (études)', { activity: trust });
  const finances = agent('etude-fin', 'directeur-financier', 'Financier', { activity: trust });
  push(chef);
  push(finances);
  push(
    agent('etude-comp', 'responsable-competences', 'Compétences', {
      activity: { state: 'working', since: now },
      doing: 'Lit README.md',
    }),
  );
  const panel = board.getByTestId('study-progress');
  await expect(panel).toContainText('2 agents attendent votre réponse');
  await expect(panel).toContainText('1 partie sur 4');
  await expect(panel).toContainText('Lit README.md');
  await panel.getByRole('button', { name: 'Faire confiance pour les 2 agents' }).click();
  await expect(panel.getByText('Réponse envoyée…')).toHaveCount(2);
  expect(sent.sort()).toEqual([
    ['etude-chef', { text: '2' }],
    ['etude-fin', { text: '2' }],
  ]);
  // A question in its own words is answered here too.
  push({ ...chef, activity: { state: 'waiting', since: now + 1, question: 'Pour quel public ?' } });
  await expect(panel).toContainText('Chef (études) attend votre réponse');
  await panel.getByLabel('Réponse à Chef (études)').fill('Les fleuristes');
  await panel.getByRole('button', { name: 'Répondre' }).click();
  await expect.poll(() => sent.at(-1)).toEqual(['etude-chef', { text: 'Les fleuristes' }]);
  // Asleep after a restart: woken from here.
  push({ ...finances, activity: { state: 'idle', since: now + 2 }, sleep: 'veille' });
  await page.route('**/api/agents/etude-fin/reveil*', (route) => route.fulfill({ json: {} }));
  const woken = page.waitForRequest('**/api/agents/etude-fin/reveil*');
  await panel.getByRole('button', { name: 'Réveiller' }).click();
  await woken;
  // It fits a phone, and gets out of the way.
  await page.setViewportSize({ width: 375, height: 720 });
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await panel.getByRole('button', { name: 'Réduire' }).click();
  await expect(panel.getByTestId('study-agent')).toHaveCount(0);
});
