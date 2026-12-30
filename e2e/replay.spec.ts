import { expect, test } from '@playwright/test';
import { createAgent, resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('the history replays the schema and the preview step by step', async ({ page }) => {
  await page.goto('/');
  await createAgent(page, 'Compteur', 'Compteur', 'fake:erreur');
  const agent = page.locator('[data-agent="compteur"]');
  // Fails first, gets the errors back, then fixes the build.
  await expect(agent.getByTestId('feedback')).toBeVisible({ timeout: 30_000 });
  await expect(agent.getByTestId('build-status')).toHaveAttribute('data-build', 'success', {
    timeout: 30_000,
  });

  const panel = page.getByTestId('preview-panel');
  await panel.getByRole('button', { name: 'Historique' }).click();
  await expect(panel.locator('[data-testid="timeline-step"][data-kind="feedback"]')).toHaveCount(1);
  const frame = panel.frameLocator('iframe');
  const counter = panel.locator(
    '[data-testid="schema-node"][data-file="src/components/Counter.tsx"]',
  );

  // Latest step: the counter is built and shown.
  await expect(frame.getByRole('button', { name: 'Clics : 0' })).toBeVisible();
  await expect(counter).toHaveAttribute('data-status', 'done');

  // Back to the failing build: error node, file as it was, last valid preview.
  await panel.locator('[data-testid="timeline-step"][data-status="failed"]').first().click();
  await expect(panel.getByTestId('timeline-label')).toContainText('Erreur de build');
  await expect(counter).toHaveAttribute('data-status', 'error');
  await expect(panel.getByTestId('replay-status')).toContainText('le build échoue');
  await expect(frame.getByRole('heading', { name: 'Projet de démo' })).toBeVisible();
  await expect(frame.getByRole('button', { name: /Clics/ })).toHaveCount(0);
  await counter.click();
  // A narrow window wraps the line: spaces may come in between.
  await expect(panel.getByTestId('file-view')).toContainText(/useState<number>\s*\('zéro'\)/);

  // First step: the counter does not exist yet.
  await panel.getByRole('button', { name: 'Première étape' }).click();
  await expect(panel.getByTestId('timeline-label')).toContainText('Étape 1/');
  await expect(counter).toHaveCount(0);

  // Leaving the history goes back to the live view.
  await panel.getByRole('button', { name: 'Historique' }).click();
  await expect(panel.getByTestId('timeline')).toHaveCount(0);
  await expect(frame.getByRole('button', { name: 'Clics : 0' })).toBeVisible();
});
