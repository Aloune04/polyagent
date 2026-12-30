import { expect, test } from '@playwright/test';
import { resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('continuous integration of the branches is off, and needs a GitHub remote (ADR-0044)', async ({
  page,
  request,
}) => {
  const settings = (await (await request.get('/api/project/ci')).json()) as {
    enabled: boolean;
    remote: boolean;
  };
  expect(settings.enabled).toBe(false);

  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByRole('tab', { name: 'Projet' }).click();
  const section = dialog.getByTestId('ci-settings');
  await expect(section).toContainText('quitte donc ce PC');
  const box = section.getByLabel('Vérifier les branches des agents en intégration continue');
  await expect(box).not.toBeChecked();
  // The demo project has no remote on GitHub: nothing can leave.
  await expect(box).toBeDisabled();
  await expect(section).toContainText(settings.remote ? 'pas sur GitHub' : 'pas de dépôt distant');
});
