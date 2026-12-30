import { expect, test } from '@playwright/test';
import { NO_AI, resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('the agile board: a card goes from the backlog to review, never to done before its merge', async ({
  page,
}) => {
  await page.goto('/');
  const panel = page.getByTestId('preview-panel');
  await panel.getByRole('button', { name: 'Tableau' }).click();
  const board = panel.getByTestId('board');
  await expect(board).toBeVisible();

  // A new card, with its acceptance criteria.
  await board.getByLabel('Titre de la nouvelle carte').fill('Page contact');
  await board
    .getByLabel('Critères d’acceptation, un par ligne')
    .fill('Le formulaire envoie\nUn message de confirmation');
  await board.getByRole('button', { name: 'Ajouter' }).click();
  const column = (id: string) => board.locator(`.board-column[data-column="${id}"]`);
  const card = column('backlog').getByTestId('board-card');
  await expect(card).toContainText('Page contact');
  await expect(card).toContainText('✓ 0/2');

  // Moved column by column up to the validation: the work, its tests, its review (ADR-0058).
  await card.getByRole('button', { name: 'Page contact' }).click();
  for (const next of ['À faire', 'En cours', 'Tests', 'Relecture', 'À valider']) {
    await board.getByRole('button', { name: `${next} →` }).click();
  }
  await expect(column('validation').getByTestId('board-card')).toContainText('Page contact');

  // Not to done: its work is not merged.
  await board.getByRole('button', { name: 'Terminé →' }).click();
  await expect(board.getByRole('alert')).toContainText('après la fusion');
  await expect(column('done').getByTestId('board-card')).toHaveCount(0);

  // A criterion checked by the person.
  await board.getByLabel('Le formulaire envoie').check();
  await expect(column('validation').getByTestId('board-card')).toContainText('✓ 1/2');

  // Kept: shown again after a reload.
  await page.reload();
  await panel.getByRole('button', { name: 'Tableau' }).click();
  await expect(column('validation').getByTestId('board-card')).toContainText('Page contact');
});

test('an optional sprint is started and closed', async ({ page }) => {
  await page.goto('/');
  const panel = page.getByTestId('preview-panel');
  await panel.getByRole('button', { name: 'Tableau' }).click();
  const board = panel.getByTestId('board');
  await board.getByRole('button', { name: 'Démarrer un sprint' }).click();
  await board.getByLabel('Objectif du sprint').fill('Livrer le devis');
  await board.getByRole('button', { name: 'Démarrer', exact: true }).click();
  await expect(board.getByTestId('board-sprint')).toContainText('Livrer le devis');
  await board.getByRole('button', { name: 'Clore le sprint' }).click();
  await expect(board).toContainText('Pas de sprint en cours.');
});

test('the cutting of the ADRs: a draft above the board, kept card by card (ADR-0057)', async ({
  page,
  request,
}) => {
  const chef = await request.post('/api/agents', {
    data: { name: 'Chef', role: 'chef-de-projet', command: NO_AI, wait: false },
  });
  expect(chef.ok()).toBe(true);
  const { id } = (await chef.json()) as { id: string };
  const proposed = await request.put('/api/tableau/decoupage', {
    data: {
      agent: id,
      cartes: [
        { title: 'Se connecter', criteria: ['Le lien expire'], team: 'dev', inSprint: true },
        { title: 'Charte graphique', team: 'design', inSprint: true },
        { title: 'Mode hors ligne', difficulty: 4 },
      ],
      sprint: { goal: 'Une lectrice se connecte', days: 10 },
    },
  });
  expect(proposed.ok()).toBe(true);

  await page.goto('/');
  const panel = page.getByTestId('preview-panel');
  await panel.getByRole('button', { name: 'Tableau' }).click();
  const board = panel.getByTestId('board');
  const draft = board.getByTestId('board-draft');
  await expect(draft).toContainText('Découpage proposé par le chef de projet');
  await expect(draft.getByTestId('draft-card')).toHaveCount(3);
  await expect(board.getByTestId('board-card')).toHaveCount(0);
  // No Jira project followed here: no ticket offered (ADR-0057).
  await expect(draft.getByTestId('draft-jira')).toHaveCount(0);

  // The charte is dropped; the person renames the first card.
  const cards = draft.getByTestId('draft-card');
  await cards.nth(1).getByTitle('Garder cette carte').locator('input').uncheck();
  await cards.nth(0).getByLabel('Titre de la carte').fill('Connexion par lien');
  await expect(draft.getByTestId('draft-total')).toContainText('1 carte(s) dans le sprint');
  await page.screenshot({ path: 'test-results/captures/decoupage.png' });
  await draft.getByRole('button', { name: 'Créer les cartes (2)' }).click();

  await expect(draft).toBeHidden();
  const column = (c: string) => board.locator(`.board-column[data-column="${c}"]`);
  await expect(column('todo').getByTestId('board-card')).toContainText('Connexion par lien');
  await expect(column('backlog').getByTestId('board-card')).toContainText('Mode hors ligne');
  await expect(board.getByTestId('board-sprint')).toContainText('Une lectrice se connecte');
  await board.getByRole('button', { name: 'Clore le sprint' }).click();
});
