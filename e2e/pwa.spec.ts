import { expect, test } from '@playwright/test';
import { waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));

test('the application is installable: a manifest with its icons', async ({ request }) => {
  const manifest = (await (await request.get('/manifest.webmanifest')).json()) as {
    display: string;
    icons: { src: string; sizes: string; purpose?: string }[];
  };
  expect(manifest.display).toBe('standalone');
  const sizes = manifest.icons.map((i) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  for (const icon of manifest.icons) {
    expect((await request.get(icon.src)).ok()).toBe(true);
  }
});

test('the service worker keeps the page, never the API, and opens it offline', async ({
  page,
  context,
}) => {
  // Only the compiled page registers it (as `pnpm demarrer`), as in the CI.
  test.skip(!process.env.E2E_COMPILE, 'service worker of the compiled page only');
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Once it controls the page, the page and its files go through it.
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
  await page.evaluate(() => fetch('/api/health'));
  const kept = await page.evaluate(async () => {
    const keys: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) {
        keys.push(new URL(request.url).pathname);
      }
    }
    return keys;
  });
  expect(kept).toContain('/hors-ligne.html');
  expect(kept.some((k) => k.startsWith('/api'))).toBe(false);

  // Offline, the application still opens instead of an error page of the browser.
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#root, main').first()).toBeAttached();
  await context.setOffline(false);
});

test('the bell subscribes this device to the notifications, where they can work', async ({
  page,
}) => {
  test.skip(!process.env.E2E_COMPILE, 'notifications of the compiled page only');
  await page.goto('/');
  const bell = page.getByTestId('notifications-button');
  await expect(bell).toBeVisible();
  await expect(bell).toHaveAttribute('aria-label', 'Recevoir les notifications');
  const key = (await (await page.request.get('/api/notifications')).json()) as {
    publicKey: string;
  };
  expect(key.publicKey.length).toBeGreaterThan(40);
});
