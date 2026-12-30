import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { ProjectSummary } from '@multi-ide/shared';
import { resetServer, waitForProject } from './helpers';

const FAKE_AI = path
  .resolve(import.meta.dirname, '../packages/server/fake-agents/plein-ecran.mjs')
  .replaceAll('\\', '/');

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

// The page only: what the directeur may do is tested on the server (ADR-0085).
test('the autonomy says what it does, and what is missing', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('autonomy-button').click();
  const dialog = page.getByRole('dialog', { name: 'Autonomie du directeur' });
  await expect(dialog).toContainText('Il te demande toujours avant de fusionner');
  await expect(dialog).toContainText('Aucune décision pour l’instant.');
  // The second level asks for a goal and an end criterion first (ADR-0089).
  await dialog.getByTestId('autonomy-own-cards').check();
  await expect(dialog.getByTestId('autonomy-warning')).toContainText(
    'les jetons partent plus vite',
  );
  await expect(dialog.getByTestId('autonomy-toggle')).toBeDisabled();
  await dialog.getByTestId('autonomy-goal-input').fill('Un site pour le restaurant');
  await dialog.getByTestId('autonomy-ends-input').fill('On peut lire le menu');
  await page.screenshot({ path: test.info().outputPath('autonomie.png') });
  await dialog.getByTestId('autonomy-toggle').click();
  await expect(page.getByText('Il faut un directeur : crée-le')).toBeVisible();
  await expect(page.getByTestId('autonomy-button')).toHaveAttribute('aria-pressed', 'false');
});

test('from the Direction tab: the project first, then Kanban or the whole project (ADR-0096)', async ({
  page,
  request,
}) => {
  await request.post('/api/direction');
  const headers = { 'x-polyagent-projet': 'direction' };
  const removeAll = async () => {
    const agents = (await (await request.get('/api/agents', { headers })).json()) as {
      id: string;
    }[];
    for (const a of agents) await request.delete(`/api/agents/${a.id}`, { headers });
  };
  await expect
    .poll(async () => (await (await request.get('/api/project', { headers })).json()).status)
    .toBe('ready');
  await removeAll();
  // A scripted directeur, no real AI: it takes the reports, which would stay for the next tests.
  await request.post('/api/direction/directeur', { data: { command: `node ${FAKE_AI}` } });
  await page.goto('/');
  await page.getByTestId('project-tabs').getByText('Direction').click();
  await page.getByTestId('direction-autonomy-button').click();
  const dialog = page.getByRole('dialog', { name: 'Autonomie du directeur' });
  const projects = dialog.getByRole('radiogroup', { name: 'Projet' }).getByRole('radio');
  // The Direction itself is not a project to run.
  await expect(projects).toHaveCount(1);
  await expect(projects.first()).toContainText('À la main');
  await projects.first().click();
  await expect(dialog.getByRole('radio', { name: /^Kanban/ })).toBeChecked();
  await dialog.getByRole('radio', { name: /^Projet complet/ }).check();
  await expect(dialog.getByTestId('autonomy-toggle')).toBeDisabled();
  await dialog.getByTestId('autonomy-goal-input').fill('Un site pour le restaurant');
  await dialog.getByTestId('autonomy-ends-input').fill('On peut lire le menu');
  // The list stays readable above the long form.
  await expect(projects.first()).toBeInViewport({ ratio: 1 });
  // A limit of the person's own (ADR-0097), with a decimal comma.
  await dialog.getByTestId('autonomy-limit').selectOption('libre');
  await expect(dialog.getByTestId('autonomy-toggle')).toBeDisabled();
  await dialog.getByTestId('autonomy-free-value').fill('2,5');
  await page.screenshot({ path: test.info().outputPath('autonomie-direction.png') });
  // Asked for the project, not for the Direction tab: that one would be refused otherwise.
  const asked = page.waitForRequest('**/api/project/autonomie');
  await dialog.getByTestId('autonomy-toggle').click();
  expect((await asked).headers()['x-polyagent-projet']).not.toBe('direction');
  await expect(projects.first()).toContainText('En autonomie');
  await expect(dialog.getByTestId('autonomy-goal')).toContainText('Un site pour le restaurant');
  await expect(dialog.getByTestId('autonomy-limit-on')).toHaveText(
    'Limite : 2,5 millions de jetons',
  );
  await expect(page.getByTestId('direction-autonomy-button')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.screenshot({ path: test.info().outputPath('autonomie-en-cours.png') });
  // Taken back from here too.
  await dialog.getByRole('button', { name: 'Reprendre la main' }).click();
  await expect(projects.first()).toContainText('À la main');

  await expect
    .poll(
      async () =>
        ((await (await request.get('/api/projects')).json()) as ProjectSummary[]).find(
          (p) => p.direction,
        )?.reports,
      { timeout: 30_000 },
    )
    .toBeUndefined();
  await removeAll();
});
