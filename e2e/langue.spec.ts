import { expect, test } from '@playwright/test';
import { resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

/** French words that must not be left on an English page. */
const FRENCH = /[éèêàçù]|\b(agents? actifs?|Nouvel|Réglages|Fermer|Annuler|Aide)\b/;

test('the interface is in French or in English, kept by the browser (ADR-0084)', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await page.getByTestId('settings-button').click();
  await page.getByRole('dialog').getByRole('tab', { name: 'Apparence' }).click();
  await page.getByTestId('language-switch').getByRole('radio', { name: 'English' }).click();

  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('button', { name: '+ New agent' })).toBeVisible();
  // The name of the demo project comes from the server (ADR-0086).
  const bar = page.locator('header').first();
  await expect(bar).toContainText('Demo project');
  expect(await bar.innerText()).not.toMatch(FRENCH);
  await page.reload();
  await expect(page.getByRole('button', { name: '+ New agent' })).toBeVisible();

  await page.getByTestId('help-button').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('From an idea to a project');
  await page.screenshot({ path: test.info().outputPath('aide-anglais.png') });
  await page.keyboard.press('Escape');

  await page.getByTestId('settings-button').click();
  await page.getByRole('dialog').getByRole('tab', { name: 'Appearance' }).click();
  await page.getByTestId('language-switch').getByRole('radio', { name: 'Français' }).click();
  await expect(page.getByRole('button', { name: '+ Nouvel agent' })).toBeVisible();
});

test.describe('a browser in English', () => {
  test.use({ locale: 'en-US' });

  test('opens in English before any choice', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('button', { name: '+ New agent' })).toBeVisible();
  });
});
