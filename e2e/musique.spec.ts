import { expect, test } from '@playwright/test';
import { resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('the agents at work play the code they write, until the note is turned off (ADR-0083)', async ({
  page,
}) => {
  const agent = (id: string, state: string) => ({
    id,
    name: id,
    task: 'Coder',
    build: { status: 'idle' },
    activity: { state },
  });
  let projects = [{ id: 'resto', name: 'resto', working: 2 }];
  const read: string[] = [];
  await page.route('**/api/projects', (route) => route.fulfill({ json: projects }));
  await page.addInitScript(() => {
    const w = window as unknown as { notes: number; level: number };
    w.notes = 0;
    // The level the slider gives: the only gain brought to a value other than silence.
    const target = AudioParam.prototype.setTargetAtTime;
    AudioParam.prototype.setTargetAtTime = function (value, at, constant) {
      if (value > 0) w.level = value;
      return target.call(this, value, at, constant);
    };
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (at?: number) {
      w.notes++;
      start.call(this, at);
    };
  });
  await page.goto('/');
  const note = page.getByTestId('music-button');
  await expect(note).toHaveAttribute('aria-pressed', 'false');

  await page.route('**/api/agents', (route) =>
    route.fulfill({
      json: [agent('front', 'working'), agent('back', 'working'), agent('repos', 'idle')],
    }),
  );
  await page.route('**/api/agents/*/diff', (route) => {
    read.push(new URL(route.request().url()).pathname.split('/')[3]);
    return route.fulfill({
      json: { diff: 'diff --git a/a.ts b/a.ts\n+++ b/a.ts\n+const carte = lireCarte(plats);\n' },
    });
  });
  await note.click();
  await expect(note).toHaveAttribute('aria-pressed', 'true');
  await expect(note).toHaveAttribute('data-players', '2');
  // Two agents at work, two instruments; the one at rest does not play.
  await expect(note).toHaveAttribute('title', /front : piano\nback : violoncelle/);
  expect(read).not.toContain('repos');
  const notes = () => page.evaluate(() => (window as unknown as { notes: number }).notes);
  await expect.poll(notes).toBeGreaterThan(5);
  await expect(page.getByTestId('music-panel')).not.toContainText('Aucun agent ne travaille');

  // Nobody at work any more: nobody plays.
  projects = [{ id: 'resto', name: 'resto', working: 0 }];
  await expect(note).toHaveAttribute('data-players', '0', { timeout: 15_000 });

  // The slider of the note: louder, softer, kept after a reload.
  const panel = page.getByTestId('music-panel');
  const slider = panel.getByRole('slider', { name: 'Volume' });
  const level = () => page.evaluate(() => (window as unknown as { level: number }).level);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await note.click();
  await expect(slider).toHaveValue('50');
  // Nobody plays: the panel says why it is silent.
  await expect(panel).toContainText('Aucun agent ne travaille');
  await expect.poll(level).toBeCloseTo(0.15);
  await slider.fill('100');
  await expect.poll(level).toBeGreaterThan(0.4);
  await slider.fill('20');
  await expect.poll(level).toBeLessThan(0.05);
  await expect(note).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(note).toHaveAttribute('aria-pressed', 'true');
  await note.click();
  await expect(slider).toHaveValue('20');

  await panel.getByRole('button', { name: 'Couper la musique' }).click();
  await expect(panel).toBeHidden();
  await expect(note).toHaveAttribute('aria-pressed', 'false');
  const after = await notes();
  await page.waitForTimeout(1500);
  expect(await notes()).toBe(after);
});
