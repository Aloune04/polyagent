import { expect, test } from '@playwright/test';
import { resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

const background = (page: import('@playwright/test').Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('a theme is chosen in the settings, kept, and « Système » follows the device', async ({
  page,
}) => {
  // Dark by default, even on a device set to light (ADR-0093).
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.getByTestId('settings-button')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
  await page.emulateMedia({ colorScheme: 'dark' });
  const dark = await background(page);

  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByRole('tab', { name: 'Apparence' }).click();
  await dialog.getByRole('radio', { name: 'Clair' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'clair');
  expect(await background(page)).not.toBe(dark);

  // Kept by this browser.
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'clair');

  // « Système » follows the device, light or dark.
  await page.getByTestId('settings-button').click();
  await dialog.getByRole('tab', { name: 'Apparence' }).click();
  await dialog.getByRole('radio', { name: 'Système' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'clair');

  await dialog.getByRole('radio', { name: 'Coloré' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'colore');
  expect(await background(page)).toBe('rgb(251, 247, 255)');

  await dialog.getByRole('radio', { name: 'Contraste élevé' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'contraste');
  expect(await background(page)).toBe('rgb(0, 0, 0)');
});
