import { expect, test } from '@playwright/test';
import { NO_AI, resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('« À valider » lists the questions with their proposal, accepted after a summary (ADR-0046)', async ({
  page,
  request,
}) => {
  const created = (await (
    await request.post('/api/agents', { data: { name: 'Testeur', command: NO_AI, wait: false } })
  ).json()) as { id: string };
  const asked = await request.post(`/api/agents/${created.id}/question`, {
    data: { text: 'Quel port : 4000 ou 5000 ?', defaut: '4000', raison: 'Le README le donne.' },
  });
  expect(((await asked.json()) as { defaut?: string }).defaut).toBe('4000');

  await page.goto('/');
  const button = page.getByTestId('pending-button');
  await expect(button).toHaveText('À valider (1)');
  await button.click();
  const dialog = page.getByTestId('pending-dialog');
  const item = dialog.getByTestId('pending-item');
  await expect(item).toContainText('Quel port : 4000 ou 5000 ?');
  await expect(item).toContainText('Proposé : « 4000 »');
  await expect(item).toContainText('Le README le donne.');

  // Several at once: a summary first, nothing sent before the confirmation.
  await item.getByLabel('Choisir la proposition de Testeur').check();
  await dialog.getByRole('button', { name: 'Accepter la sélection (1)' }).click();
  const summary = dialog.getByTestId('pending-summary');
  await expect(summary).toContainText('Testeur');
  await expect(summary).toContainText('« 4000 »');
  await summary.getByRole('button', { name: 'Confirmer 1 réponse' }).click();
  // The agent has no AI in its terminal here: the answer is refused, and said.
  await expect(dialog.getByRole('status')).toContainText('Pas envoyée');
});
