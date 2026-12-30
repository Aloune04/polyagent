import { expect, test } from '@playwright/test';
import { resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => {
  await resetServer(request);
  await request.put('/api/project/verifications', { data: [] });
});

test('the project declares its checks, never through a shell (ADR-0042)', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByRole('tab', { name: 'Projet' }).click();
  const section = dialog.getByTestId('verifications-settings');
  await expect(section).toBeVisible();

  // The demo app has no test script: nothing proposed (proposals: server tests).
  await expect(section.getByRole('button', { name: 'Reprendre les propositions' })).toHaveCount(0);

  // A command through a shell is refused, with why.
  await section.getByRole('button', { name: 'Ajouter une vérification' }).click();
  const last = section.getByTestId('verification').last();
  await last.getByLabel('Nom').fill('Piège');
  await last.getByLabel('Commande').fill('npm test && rm -rf .');
  await section.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(section.locator('.form-error')).toContainText('shell');

  await last.getByLabel('Commande').fill('npm test');
  await section.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(section.getByRole('status')).toHaveText('Enregistré.');
  const saved = (await (await request.get('/api/project/verifications')).json()) as {
    verifications: { name: string; command: string[] }[];
  };
  expect(saved.verifications.at(-1)).toMatchObject({ name: 'Piège', command: ['npm', 'test'] });
});

test('a criterion of a card is carried by a declared check (ADR-0042)', async ({
  page,
  request,
}) => {
  await request.put('/api/project/verifications', {
    data: [{ name: 'Tests backend', command: 'mvn -B test', files: 'backend/**' }],
  });
  await page.goto('/');
  const panel = page.getByTestId('preview-panel');
  await panel.getByRole('button', { name: 'Tableau' }).click();
  const board = panel.getByTestId('board');
  await board.getByLabel('Titre de la nouvelle carte').fill('Calcul');
  await board.getByLabel('Critères d’acceptation, un par ligne').fill('Le backend calcule juste');
  await board.getByRole('button', { name: 'Ajouter' }).click();
  await board.getByRole('button', { name: 'Calcul' }).click();

  const carry = board.getByLabel('Vérification qui coche ce critère');
  await expect(carry).toHaveValue('');
  await carry.selectOption({ label: 'Cochée par « Tests backend »' });
  await expect(carry).toHaveValue('tests-backend');
  const { cards } = (await (await request.get('/api/tableau')).json()) as {
    cards: { title: string; criteria: { verification?: string }[] }[];
  };
  expect(cards.find((c) => c.title === 'Calcul')?.criteria[0].verification).toBe('tests-backend');
});
