import { expect, test } from '@playwright/test';

// The suite normally starts on the demo. Isolate the welcome screen and the install-wide
// settings so the other tests keep their own accounts, tabs and default project folder.
test.use({ viewport: { width: 375, height: 720 }, isMobile: true, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.routeWebSocket('**/ws/events*', () => {});
  await page.route('**/api/accueil', (route) =>
    route.fulfill({
      json: { ouvert: false, firstRun: true, session: [], recent: [], direction: false },
    }),
  );
  const settings = {
    tracking: 'kanban',
    folder: 'C:/projets',
    github: {},
    jira: {},
    voice: { director: true },
  };
  await page.route('**/api/settings', (route) => route.fulfill({ json: settings }));
  await page.route('**/api/settings/installation', (route) => {
    Object.assign(settings, route.request().postDataJSON());
    return route.fulfill({ json: settings });
  });
  await page.route('**/api/ia', (route) =>
    route.fulfill({
      json: { ais: [{ id: 'ia', name: 'IA de test', ready: true, access: 'local' }], kinds: [] },
    }),
  );
  await page.goto('/');
});

test('first installation and project wizard reuse preferences and say before creating that the AIs start', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  // Proposed on a new installation, never opened by itself.
  await expect(button('Démarrage guidé')).toHaveClass('button');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button('Démarrage guidé').tap();
  await expect(page.getByText('Bienvenue dans Polyagent')).toBeVisible();
  await button('Suivant').tap();
  await button('Suivant').tap();
  await page.getByText('Sans tableau', { exact: true }).tap();
  await button('Suivant').tap();
  await page.getByLabel('Dossier des projets').fill('C:/atelier');
  await button('Suivant').tap();
  await button('Terminer').tap();
  await button('Créer un projet').tap();
  await button('Suivant').tap();
  await expect(page.getByRole('alert')).toContainText('idée');
  await page.getByLabel('Que souhaitez-vous créer ?').fill('Une boutique de fleurs');
  await expect(page.getByLabel('Nom du dossier du projet')).toHaveValue('boutique-fleurs');
  await button('Suivant').tap();
  // A study is offered, nothing chosen for the person (ADR-0076).
  await expect(page.getByRole('heading', { name: 'Votre idée est-elle prête ?' })).toBeVisible();
  await expect(button('Suivant')).toBeDisabled();
  await page.getByRole('radio', { name: /Non, continuer/ }).check();
  await button('Suivant').tap();
  await expect(page.getByRole('radio', { name: /Sans tableau/ })).toBeChecked();
  await button('Suivant').tap();
  await expect(page.getByRole('checkbox', { name: /Design/ })).toBeChecked();
  await page.getByRole('checkbox', { name: /Marketing/ }).uncheck();
  await button('Suivant').tap();
  // Ticked by default: the button says so, and unticking it creates the project alone.
  const launch = page.getByRole('checkbox', { name: /Lancer le chef de projet et le directeur/ });
  await expect(launch).toBeChecked();
  await expect(button('Créer et lancer')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('C:/atelier');
  await expect(page.getByRole('dialog')).not.toContainText('Marketing');
  expect(await page.getByRole('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.route('**/api/project/guide', (route) =>
    route.fulfill({ json: { id: 'boutique-fleurs' } }),
  );
  const created = page.waitForRequest('**/api/project/guide');
  await launch.uncheck();
  await button('Créer le projet').tap();
  expect((await created).postDataJSON()).toMatchObject({
    name: 'boutique-fleurs',
    description: 'Une boutique de fleurs',
    tracking: 'libre',
    teams: ['dev', 'design'],
    startChef: false,
    folder: 'C:/atelier',
  });
});

test('setup can be skipped and reopened, and Jira can be selected without leaving the wizard', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Démarrage guidé').tap();
  await button('Configurer plus tard').tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button('Démarrage guidé').tap();
  await expect(page.getByRole('dialog', { name: 'Démarrage guidé' })).toBeVisible();
  await button('Fermer').tap();
  await button('Nouveau projet').tap();
  await page.getByLabel('Que souhaitez-vous créer ?').fill('Atelier');
  await button('Suivant').tap();
  await page.getByRole('radio', { name: /Non, continuer/ }).check();
  await button('Suivant').tap();
  await page.getByRole('radio', { name: /Jira/ }).check();
  await page.getByLabel('Adresse du site Jira').fill('https://jira.example.org');
  await page.getByLabel('Jeton Jira').fill('test-only');
  await page.route('**/api/jira/tester', (route) =>
    route.fulfill({ json: { user: 'Alex', projects: [{ key: 'SITE', name: 'Site web' }] } }),
  );
  await button('Vérifier Jira').tap();
  await expect(button('Suivant')).toBeDisabled();
  await page.getByRole('combobox', { name: 'Projet Jira' }).selectOption('SITE');
  await button('Suivant').tap();
  await button('Précédent').tap();
  await expect(page.getByRole('combobox', { name: 'Projet Jira' })).toHaveValue('SITE');
  await button('Suivant').tap();
  await button('Suivant').tap();
  await expect(page.getByRole('dialog')).toContainText('Jira · SITE');
  await expect(page.getByRole('dialog')).not.toContainText('test-only');
  // Left as proposed, the leads start with the project.
  await page.route('**/api/project/guide', (route) =>
    route.fulfill({ json: { id: 'atelier' }, status: 201 }),
  );
  const created = page.waitForRequest('**/api/project/guide');
  await button('Créer et lancer').tap();
  expect((await created).postDataJSON()).toMatchObject({ jira: 'SITE', startChef: true });
});

test('without an AI ready, the project is created without starting anyone', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.route('**/api/ia', (route) => route.fulfill({ json: { ais: [], kinds: [] } }));
  await page.reload();
  await button('Nouveau projet').tap();
  await page.getByLabel('Que souhaitez-vous créer ?').fill('Atelier');
  await button('Suivant').tap();
  await expect(page.getByRole('dialog')).toContainText('Une étude demande une IA connectée');
  for (let i = 0; i < 3; i++) await button('Suivant').tap();
  await expect(page.getByRole('dialog')).toContainText('Aucun agent ne sera lancé');
  await page.route('**/api/project/guide', (route) => route.fulfill({ json: { id: 'atelier' } }));
  const created = page.waitForRequest('**/api/project/guide');
  await button('Créer le projet').tap();
  expect((await created).postDataJSON()).toMatchObject({ startChef: false });
});

test('an unfinished idea is studied first: put on the whiteboard, no project created', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const sent: { path: string; body: unknown }[] = [];
  const idea = { id: 'i1', title: 'Une boutique de fleurs.', status: 'brouillon', at: 1 };
  const answer = (path: string, json: unknown) =>
    page.route('**/api' + path, (route) => {
      if (route.request().method() === 'POST') {
        sent.push({ path, body: route.request().postDataJSON() });
      }
      return route.fulfill({ json });
    });
  await answer('/idees/idees', idea);
  await answer('/idees/notes', { id: 'n1' });
  await answer('/project/guide', { id: 'non' });
  // The first try fails: the second one must not put the idea on the whiteboard again.
  let tries = 0;
  await page.route('**/api/idees/idees/i1/etude', (route) => {
    tries += 1;
    sent.push({ path: '/etude', body: route.request().postDataJSON() });
    return tries === 1
      ? route.fulfill({ status: 409, json: { error: 'Aucun terminal libre' } })
      : route.fulfill({ json: { ...idea, status: 'etude' } });
  });
  await answer('/direction', [{ id: 'direction', name: 'Direction', direction: true }]);

  await button('Nouveau projet').tap();
  const description = 'Une boutique de fleurs. Je ne sais pas encore pour qui.';
  await page.getByLabel('Que souhaitez-vous créer ?').fill(description);
  await button('Suivant').tap();
  await page.getByRole('radio', { name: /Oui, étudier/ }).check();
  await page.getByRole('checkbox', { name: /améliorations/ }).check();
  // The study comes last: the project's choices first (ADR-0077).
  await button('Suivant').tap();
  await page.getByRole('radio', { name: /Kanban/ }).check();
  await button('Suivant').tap();
  // No team before the study: it says which ones are needed (ADR-0079).
  await expect(page.getByRole('dialog')).toContainText('aucun projet n’est encore créé');
  await expect(page.getByRole('dialog')).toContainText('L’étude dira quelles équipes il faut');
  expect(sent).toEqual([]);
  await button('Lancer l’étude').tap();
  await expect(page.getByRole('alert')).toContainText('Aucun terminal libre');
  await button('Lancer l’étude').tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const choix = {
    name: 'boutique-fleurs-ne-sais-pas',
    folder: 'C:/projets',
    template: 'vide',
    tracking: 'kanban',
  };
  const study = { path: '/etude', body: { innovation: true, choix } };
  expect(sent).toEqual([
    { path: '/idees/idees', body: { title: 'Une boutique de fleurs.' } },
    { path: '/idees/notes', body: { text: description, idea: 'i1' } },
    study,
    study,
    { path: '/direction', body: expect.anything() },
  ]);
});
