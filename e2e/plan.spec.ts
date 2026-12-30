import { expect, test } from '@playwright/test';
import { resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('schema and preview are shown or hidden in one click, and remembered', async ({ page }) => {
  await page.goto('/');
  const panel = page.getByTestId('preview-panel');
  const schema = page.getByTestId('toggle-schema');
  const preview = page.getByTestId('toggle-preview');
  await expect(schema).toHaveAttribute('aria-pressed', 'true');
  await expect(preview).toHaveAttribute('aria-pressed', 'true');

  await schema.click();
  await expect(panel).toHaveAttribute('data-schema', 'false');
  await expect(panel.locator('.schema-area')).toHaveCount(0);
  await expect(panel.locator('.preview-area')).toBeVisible();

  await preview.click();
  await expect(panel).toBeHidden();

  // Remembered in this browser.
  await page.reload();
  await expect(page.getByTestId('preview-panel')).toBeHidden();
  await expect(schema).toHaveAttribute('aria-pressed', 'false');

  await schema.click();
  await expect(panel).toHaveAttribute('data-schema', 'true');
  await expect(panel).toHaveAttribute('data-preview', 'false');
  await expect(panel.locator('.preview-area')).toHaveCount(0);
  await preview.click();
  await expect(panel.locator('.preview-area')).toBeVisible();

  // The × of the panel hides both.
  await panel.getByRole('button', { name: 'Masquer le panneau' }).click();
  await expect(panel).toBeHidden();
  await expect(schema).toHaveAttribute('aria-pressed', 'false');
  await expect(preview).toHaveAttribute('aria-pressed', 'false');
});

test('a validated plan shows in the schema and follows the agents of each step', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto('/');
  const panel = page.getByTestId('preview-panel');
  // Schema hidden: the plan shows it again when it arrives.
  await page.getByTestId('toggle-schema').click();
  await expect(panel.locator('.schema-area')).toHaveCount(0);

  const published = await request.put('/api/plan', {
    data: {
      objective: 'Liste de tâches sur la page d’accueil',
      steps: [
        { id: 'maquette', title: 'Maquette de la liste', team: 'design' },
        {
          id: 'liste',
          title: 'Composant liste de tâches',
          team: 'dev',
          dependsOn: ['maquette'],
          files: ['src/components/TaskList.tsx', 'src/components/TaskItem.tsx'],
        },
        { id: 'textes', title: 'Textes de la page', team: 'marketing', dependsOn: ['liste'] },
      ],
    },
  });
  expect(published.ok()).toBe(true);

  const plan = panel.getByTestId('plan-view');
  await expect(plan).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Plan' })).toHaveAttribute('aria-pressed', 'true');
  await expect(plan).toContainText('Liste de tâches sur la page d’accueil');
  await expect(panel.getByTestId('plan-progress')).toContainText('0/3 étape terminée');
  const step = (id: string) => plan.locator(`[data-testid="plan-step"][data-step="${id}"]`);
  await expect(step('liste')).toHaveAttribute('data-status', 'todo');
  await expect(step('liste')).toContainText('Équipe dev');
  await expect(step('liste')).toContainText('Aucun agent');

  // An agent works on the step: the step follows it.
  const created = await request.post('/api/agents', {
    data: { name: 'Liste', task: 'Liste', fake: 'composant', step: 'liste', wait: false },
  });
  expect(created.ok()).toBe(true);
  await expect(step('liste')).not.toHaveAttribute('data-status', 'todo', { timeout: 30_000 });
  await expect(step('liste').getByRole('button', { name: 'Liste' })).toBeVisible();
  // While its AI works, the step shows it with a turning ring; the steps nobody works on do not.
  await expect(step('liste').getByTestId('plan-step-work')).toBeVisible({ timeout: 30_000 });
  await expect(step('maquette').getByTestId('plan-step-work')).toHaveCount(0);
  // The step says what it waits for: nobody while its agent works, nothing for a step with none.
  await expect(step('liste').getByTestId('plan-step-attention')).toHaveAttribute(
    'data-attention',
    'alone',
  );
  await expect(step('maquette').getByTestId('plan-step-attention')).toHaveCount(0);
  await expect(step('maquette')).toHaveAttribute('data-status', 'todo');

  // Resting the mouse on a step for 3 seconds enlarges it; leaving puts it back.
  await step('maquette').hover();
  await page.waitForTimeout(1200);
  await expect(step('maquette')).not.toHaveClass(/plan-step-zoomed/);
  await expect(step('maquette')).toHaveClass(/plan-step-zoomed/, { timeout: 6000 });
  await page.mouse.move(0, 0);
  await expect(step('maquette')).not.toHaveClass(/plan-step-zoomed/);
  // Redrawn at each agent event, the steps stay on screen.
  await page.waitForTimeout(2000);
  for (const id of ['maquette', 'liste', 'textes']) await expect(step(id)).toBeVisible();

  // The overview: files of the base, the agent's new file with its name, the plan's files.
  await panel.getByRole('button', { name: 'Projet' }).click();
  const overview = panel.getByTestId('project-schema');
  const node = (file: string) =>
    overview.locator(`[data-testid="schema-node"][data-file="${file}"]`);
  await expect(node('src/App.tsx')).toBeVisible();
  await expect(node('src/components/TaskItem.tsx')).toHaveAttribute('data-status', 'todo');
  await expect(node('src/components/TaskList.tsx')).toHaveAttribute('data-agents', 'liste', {
    timeout: 30_000,
  });
  await expect(node('src/components/TaskList.tsx')).toContainText('Liste');

  // Clicking a file an agent changes opens it in that agent's copy.
  await node('src/components/TaskList.tsx').click();
  await expect(panel.getByTestId('file-view')).toContainText('src/components/TaskList.tsx');

  // The choice of view is remembered; the agent's own schema is one click away.
  await page.reload();
  await expect(panel.getByRole('button', { name: 'Projet' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await panel.getByRole('button', { name: 'Agent' }).click();
  await expect(panel.getByTestId('schema')).toBeVisible();
});

test('schema and preview each go full page, back beside the terminals, or into a small square', async ({
  page,
  request,
}) => {
  await request.post('/api/agents', { data: { name: 'Taille', task: 'démo', fake: 'composant' } });
  await page.goto('/');
  const panel = page.getByTestId('preview-panel');
  const schema = page.getByTestId('schema-area');
  const preview = page.getByTestId('preview-area');
  await expect(panel).toHaveAttribute('data-layout', 'docked');

  // Whole page for the schema; Échap brings it back.
  await page.getByRole('button', { name: 'Afficher le schéma en plein écran' }).click();
  await expect(panel).toHaveAttribute('data-layout', 'full');
  await expect(schema).toBeVisible();
  await expect(preview).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveAttribute('data-layout', 'docked');
  await expect(preview).toBeVisible();

  // Only one of them holds the page.
  await page.getByRole('button', { name: 'Afficher le schéma en plein écran' }).click();
  await page.getByRole('button', { name: 'Remettre le schéma à côté des terminaux' }).click();
  await page.getByRole('button', { name: 'Afficher l’aperçu en plein écran' }).click();
  await expect(page.getByTestId('preview-size')).toHaveAttribute('data-size', 'full');
  await expect(schema).toBeHidden();

  // Small squares: the terminals take the whole width, the squares stay live in a corner.
  await page.getByRole('button', { name: 'Réduire l’aperçu' }).click();
  await page.getByRole('button', { name: 'Réduire le schéma' }).click();
  await expect(panel).toHaveAttribute('data-layout', 'floating');
  await expect(page.locator('main')).not.toHaveClass(/with-preview/);
  await expect(schema).toHaveClass(/area-mini/);
  await expect(preview.locator('iframe')).toBeVisible();

  // Remembered in this browser; a click on the square enlarges it.
  await page.reload();
  await expect(page.getByTestId('preview-panel')).toHaveAttribute('data-layout', 'floating');
  await schema.locator('.mini-cover').click();
  await expect(panel).toHaveAttribute('data-layout', 'docked');
  await expect(schema).toHaveClass(/area-normal/);
  await page.getByRole('button', { name: 'Masquer l’aperçu' }).click();
  await expect(page.getByTestId('toggle-preview')).toHaveAttribute('aria-pressed', 'false');
  // Shown again from the top bar, at its normal size.
  await page.getByTestId('toggle-preview').click();
  await expect(preview).toHaveClass(/area-normal/);
});
