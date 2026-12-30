import os from 'node:os';
import { devices, expect, test } from '@playwright/test';

// The phone reaches the PC by its address on the network, as on the home Wi-Fi (ADR-0034).
const lan = Object.values(os.networkInterfaces())
  .flat()
  .find((entry) => entry && !entry.internal && entry.family === 'IPv4')?.address;
const SERVER_PORT = 4100;

test.skip(!process.env.E2E_COMPILE || !lan, 'page compilée et adresse réseau nécessaires');

// A proxy set for the machine (HTTPS_PROXY…) would carry the phone's sockets elsewhere: the
// phone of the test, like a real one on the Wi-Fi, talks to the PC directly.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !/proxy/i.test(key)),
) as Record<string, string>;
test.use({ launchOptions: { env } });

test('a phone on the Wi-Fi is paired with the QR code, then removed', async ({
  page,
  browser,
  request,
}) => {
  // Devices left by an earlier run.
  const list = (await (await request.get('/api/appareils')).json()) as {
    devices: { id: string }[];
  };
  for (const d of list.devices) {
    expect((await request.delete(`/api/appareils/${d.id}`)).ok()).toBe(true);
  }
  const phone = await browser.newContext({ ...devices['Pixel 7'] });
  const mobile = await phone.newPage();
  // Not paired: nothing but an explanation.
  await mobile.goto(`http://${lan}:${SERVER_PORT}/`);
  await expect(
    mobile.getByRole('heading', { name: 'Cet appareil n’est pas appairé' }),
  ).toBeVisible();

  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByRole('tab', { name: 'Téléphone' }).click();
  await expect(dialog.getByTestId('devices-settings')).toContainText(
    `http://${lan}:${SERVER_PORT}`,
  );
  await dialog.getByRole('button', { name: 'Ajouter un téléphone' }).click();
  await expect(dialog.getByRole('img', { name: 'QR code d’appairage' })).toBeVisible();
  const url = await dialog.locator('.pairing-url').innerText();
  expect(url).toContain(`http://${lan}:${SERVER_PORT}/appairer?code=`);

  await mobile.goto(url);
  await mobile.getByLabel('Nom de l’appareil').fill('Téléphone de la personne');
  await mobile.getByRole('button', { name: 'Appairer' }).click();
  await expect(mobile.getByRole('button', { name: '+ Nouvel agent' })).toBeVisible();

  // The PC sees it, and the used code is gone.
  await expect(dialog.getByText('Téléphone de la personne')).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByTestId('pairing')).toBeHidden();
  // The phone cannot manage the devices.
  await mobile.getByTestId('settings-button').click();
  const mobileDialog = mobile.getByRole('dialog', { name: 'Réglages' });
  await mobileDialog.getByRole('tab', { name: 'Téléphone' }).click();
  await expect(mobileDialog.getByText('Les appareils se gèrent depuis le PC')).toBeVisible();

  await dialog.getByRole('button', { name: 'Retirer' }).click();
  await expect(dialog.getByText('Téléphone de la personne')).toBeHidden();
  await mobile.reload();
  await expect(
    mobile.getByRole('heading', { name: 'Cet appareil n’est pas appairé' }),
  ).toBeVisible();
  await phone.close();
});
