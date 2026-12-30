import { expect, test } from '@playwright/test';
import { resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('Réglages > Temps shows where the time goes (ADR-0045)', async ({ page, request }) => {
  const report = (await (await request.get('/api/temps')).json()) as {
    days: unknown[];
    waits: unknown[];
    tasks: unknown[];
  };
  expect(Array.isArray(report.days) && Array.isArray(report.waits)).toBe(true);

  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByRole('tab', { name: 'Temps' }).click();
  const section = dialog.getByTestId('time-settings');
  await expect(section).toContainText('Où part le temps');
  await expect(section).toContainText('En attente');
  await expect(section).toContainText('Par jour');
  if (report.days.length > 0) {
    await expect(section.getByTestId('time-days')).toContainText('Attente de vous');
  }
});
