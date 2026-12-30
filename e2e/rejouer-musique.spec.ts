import { expect, test } from '@playwright/test';
import { resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('the music of the project is played again, paused and stopped (ADR-0088)', async ({
  page,
}) => {
  let score: unknown = { players: [], steps: [] };
  await page.route('**/api/project/partition', (route) => route.fulfill({ json: score }));
  await page.addInitScript(() => {
    const w = window as unknown as { notes: number };
    w.notes = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (at?: number) {
      w.notes++;
      start.call(this, at);
    };
  });
  const notes = () => page.evaluate(() => (window as unknown as { notes: number }).notes);
  await page.goto('/');
  const button = page.getByTestId('replay-music-button');
  const panel = page.getByTestId('music-replay');

  // Nothing done yet: it says so, and plays nothing.
  await button.click();
  await expect(panel).toContainText('Rien à rejouer');
  await panel.getByRole('button', { name: 'Fermer' }).click();
  await expect(panel).toBeHidden();
  expect(await notes()).toBe(0);

  score = {
    players: [{ name: 'front', role: 'Développeur' }, { name: 'back' }],
    steps: [
      { at: 1_790_000_000_000, who: 0, lines: ['const carte = lireCarte(plats);'], green: true },
      { at: 1_790_000_100_000, who: 1, lines: ['export function lireCarte() {}'], green: false },
    ],
  };
  // The live music is on: it stays chosen, and comes back afterwards.
  const live = page.getByTestId('music-button');
  await live.click();
  // With the keyboard.
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('music-replay-players')).toContainText(
    'front (Développeur) : piano',
  );
  await expect(panel.getByRole('progressbar')).toBeVisible();
  await expect.poll(notes).toBeGreaterThan(5);
  await panel.getByRole('slider', { name: 'Volume' }).fill('70');

  await panel.getByRole('button', { name: 'Pause' }).click();
  const paused = await notes();
  await page.waitForTimeout(3500);
  expect(await notes()).toBe(paused);
  await panel.getByRole('button', { name: 'Reprendre' }).click();
  await expect.poll(notes).toBeGreaterThan(paused);

  await panel.getByRole('button', { name: 'Arrêter' }).click();
  await expect(panel).toBeHidden();
  await expect(button).toBeFocused();
  await expect(live).toHaveAttribute('aria-pressed', 'true');
  await live.click();
  await page.getByRole('button', { name: 'Couper la musique', exact: true }).click();
  await expect(live).toHaveAttribute('aria-pressed', 'false');
});
