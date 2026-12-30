import { expect, test } from '@playwright/test';
import { resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => {
  await resetServer(request);
  await request.put('/api/teams', { data: { selected: ['dev', 'design', 'marketing'] } });
});

test('roles: the chef de projet button, and a developer of the dev team with its badge', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto('/');

  // No chef yet: the button offers to create one, with Claude Code and Opus.
  await page.getByRole('button', { name: 'Chef de projet', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouvel agent' });
  await expect(dialog.getByLabel('Rôle')).toHaveValue('chef-de-projet');
  await expect(dialog.getByLabel('IA lancée dans le terminal')).toHaveValue('claude');
  await expect(dialog.getByLabel('Modèle')).toHaveValue('opus');
  await expect(dialog.getByLabel('Objectif')).toBeVisible();
  await expect(dialog.getByTestId('role-description')).toContainText('attend votre « oui »');

  // A front developer of the dev team, run here by the fake agent.
  await dialog.getByLabel('Rôle').selectOption('dev-front');
  await expect(dialog.getByLabel('Modèle')).toHaveValue('sonnet');
  await dialog.getByLabel('Nom').fill('Liste');
  await dialog.getByLabel('Tâche').fill('Ajouter une liste de tâches');
  await dialog.getByLabel('IA lancée dans le terminal').selectOption('fake:composant');
  await dialog.getByRole('button', { name: "Créer l'agent" }).click();
  await expect(dialog).toBeHidden();
  const pane = page.locator('[data-agent="liste"]');
  await expect(pane.getByTestId('role-badge')).toHaveText('Développeur front');
  await page.locator('[data-strip-agent="liste"]').hover();
  await expect(page.getByTestId('strip-tip')).toContainText('Développeur front');

  // Once there is a chef, the button goes to it.
  const created = await request.post('/api/agents', {
    data: { name: 'Chef', role: 'chef-de-projet', fake: 'composant' },
  });
  expect(created.ok()).toBe(true);
  const chef = page.locator('[data-agent="chef"]');
  await expect(chef.getByTestId('role-badge')).toHaveText('Chef de projet · équipes');
  await page.mouse.move(0, 0);
  await page.getByRole('button', { name: 'Chef de projet', exact: true }).click();
  await expect(chef).toHaveClass(/pane-flash/);
  await expect(dialog).toBeHidden();
});

test('a chef per team: the teams of the project, the chefs and their agents in the strip', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto('/');

  // The chef de projet calls on the teams checked here.
  await page.getByRole('button', { name: 'Chef de projet', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouvel agent' });
  const picker = dialog.getByTestId('team-picker');
  await expect(picker.getByRole('checkbox')).toHaveCount(5);
  await expect(picker.getByLabel(/Équipe juridique/)).not.toBeChecked();
  await expect(picker).toContainText("Chef d'équipe design, puis designer UX");
  await picker.getByLabel(/Équipe marketing/).uncheck();
  // Each team's chef comes first in its group of roles.
  const groups = await dialog
    .getByLabel('Rôle')
    .evaluate((select) =>
      [...select.querySelectorAll('optgroup')].map((g) => g.querySelector('option')?.value),
    );
  expect(groups).toEqual([
    'chef-dev',
    'chef-design',
    'chef-marketing',
    'chef-juridique',
    'chef-innovation',
  ]);
  await dialog.getByLabel('Objectif').fill('Une page contact');
  await dialog.getByLabel('IA lancée dans le terminal').selectOption('fake:composant');
  await dialog.getByRole('button', { name: "Créer l'agent" }).click();
  await expect(dialog).toBeHidden();
  const roles = await (await request.get('/api/roles')).json();
  expect(roles.selected).toEqual(['dev', 'design']);

  // What its tools do: a chef per team, who creates the agents of its team.
  const create = async (data: Record<string, string>) => {
    const res = await request.post('/api/agents', { data: { fake: 'composant', ...data } });
    expect(res.ok(), await res.text()).toBe(true);
  };
  await create({ name: 'Maquettes', role: 'chef-design', parent: 'chef-de-projet' });
  await create({ name: 'Dev', role: 'chef-dev', parent: 'chef-de-projet' });
  await create({ name: 'Tests', role: 'testeur', parent: 'dev' });
  const refused = await request.post('/api/agents', {
    data: { name: 'Pub', role: 'chef-marketing', parent: 'chef-de-projet', fake: 'composant' },
  });
  expect(refused.status()).toBe(403);

  // The strip: the chef de projet, then each team with its chef first.
  const strip = page.getByTestId('agent-strip');
  await expect(strip.locator('.strip-team')).toHaveText(['design', 'dev']);
  await expect(strip.locator('[data-strip-agent]')).toHaveCount(4);
  const order = await strip
    .locator('[data-strip-agent]')
    .evaluateAll((items) => items.map((i) => i.getAttribute('data-strip-agent')));
  expect(order).toEqual(['chef-de-projet', 'maquettes', 'dev', 'tests']);
  await expect(page.locator('[data-agent="dev"]').getByTestId('role-badge')).toHaveText(
    "Chef d'équipe dev",
  );

  // The teams can be changed from the chef de projet's badge.
  await page.locator('[data-agent="chef-de-projet"]').getByTestId('role-badge').click();
  const teams = page.getByRole('dialog', { name: 'Équipes du projet' });
  await expect(teams.getByLabel(/Équipe marketing/)).not.toBeChecked();
  await teams.getByLabel(/Équipe marketing/).check();
  await teams.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(teams).toBeHidden();
  expect((await (await request.get('/api/roles')).json()).selected).toEqual([
    'dev',
    'design',
    'marketing',
  ]);
});

test('a chef whose AI is not installed: said in its pane and on the creation card', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  const created = await request.post('/api/agents', {
    data: {
      name: 'Chef',
      role: 'chef-de-projet',
      task: 'Ajouter une page contact',
      command: 'polyagent-ia-introuvable',
      wait: false,
    },
  });
  expect(created.ok()).toBe(true);
  const chef = page.locator('[data-agent="chef"]');
  await expect(chef.getByTestId('start-error')).toContainText(
    'polyagent-ia-introuvable n’a pas démarré',
    { timeout: 30_000 },
  );
  const card = page.getByTestId('creation-progress');
  await expect(card).toContainText('Une IA n’a pas démarré');
  await expect(card).toContainText('l’IA n’a pas démarré : voir son terminal');
});
