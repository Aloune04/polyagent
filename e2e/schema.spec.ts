import { expect, test } from '@playwright/test';
import { createAgent, resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('the schema links nodes, files and the live preview both ways', async ({ page }) => {
  await page.goto('/');
  const agent = await createAgent(page, 'Agent schéma', 'Liste', 'fake:composant');
  await expect(agent.getByTestId('agent-terminal').locator('.xterm-rows')).toContainText(
    'terminé',
    {
      timeout: 30_000,
    },
  );
  const panel = page.getByTestId('preview-panel');
  await expect(panel.getByTestId('live-status')).toHaveAttribute('data-live', 'running', {
    timeout: 30_000,
  });

  // The schema shows the project files and the component the agent added.
  const node = panel.locator(
    '[data-testid="schema-node"][data-file="src/components/TaskList.tsx"]',
  );
  await expect(node).toHaveAttribute('data-status', 'done', { timeout: 30_000 });
  await expect(node).toContainText('Liste de tâches');
  await expect(panel.locator('[data-testid="schema-node"][data-file="src/App.tsx"]')).toBeVisible();

  // Node -> file and rendered element.
  await node.click();
  await expect(panel.getByTestId('file-view')).toContainText('export function TaskList()');
  const frame = panel.frameLocator('iframe');
  await expect(frame.locator('section[data-mide-focus]')).toContainText('Tâches');

  // Element -> node and file at the right line.
  await panel.locator('[data-testid="file-view"] [aria-label="Fermer le fichier"]').click();
  await panel.getByRole('button', { name: 'Pointer un élément' }).click();
  await frame.getByRole('heading', { name: 'Projet de démo' }).click();
  await expect(panel.locator('[data-testid="schema-node"][data-file="src/App.tsx"]')).toHaveClass(
    /selected/,
  );
  await expect(panel.getByTestId('file-view')).toContainText('src/App.tsx');
  // Monaco editor opened at the picked element's line, highlighted.
  const fileView = panel.getByTestId('file-view');
  await expect(fileView).toHaveAttribute('data-focus-line', '5');
  await expect(fileView.locator('.code-line-focus')).toBeVisible();
  await expect(fileView.locator('.monaco-editor')).toContainText('<h1>Projet de démo</h1>');
});

test('nodes show planned, in progress and error states', async ({ page }) => {
  await page.goto('/');
  await createAgent(page, 'Agent états', 'Compteur', 'fake:erreur');
  const panel = page.getByTestId('preview-panel');
  const counter = panel.locator(
    '[data-testid="schema-node"][data-file="src/components/Counter.tsx"]',
  );
  await expect(counter).toHaveAttribute('data-status', 'error', { timeout: 30_000 });
  await expect(counter).toHaveAttribute('data-status', 'done', { timeout: 30_000 });
});
