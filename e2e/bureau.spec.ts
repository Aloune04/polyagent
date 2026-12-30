import path from 'node:path';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { NO_AI, resetServer, waitForProject } from './helpers';

const FULL_SCREEN = `node "${path
  .resolve(import.meta.dirname, '../packages/server/fake-agents/plein-ecran.mjs')
  .replaceAll('\\', '/')}"`;

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => {
  await resetServer(request);
  await request.put('/api/teams', { data: { selected: ['dev', 'design', 'marketing'] } });
});

async function team(request: APIRequestContext) {
  for (const data of [
    { name: 'Camille', role: 'chef-de-projet', command: FULL_SCREEN },
    { name: 'Alice', role: 'dev-front', fake: 'composant' },
    { name: 'Karim', role: 'dev-front', fake: 'erreur' },
    { name: 'Zoé', role: 'chef-design', fake: 'question' },
    { name: 'Lina', role: 'dev-front', command: FULL_SCREEN },
    { name: 'Hugo', role: 'redacteur-marketing', command: FULL_SCREEN },
  ]) {
    const created = await request.post('/api/agents', { data: { ...data, wait: false } });
    expect(created.ok(), await created.text()).toBe(true);
  }
}

test('the office: one open space, people who move, a terminal on a click (ADR-0099)', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await team(request);
  await page.goto('/');
  const office = page.getByTestId('office');
  const button = page.getByTestId('toggle-office');
  // By its label, which starts with the name: a colleague may be saying that name.
  const person = (name: string) => office.locator(`.person[aria-label^="${name}"]`);
  await expect(page.getByTestId('agent-pane')).toHaveCount(6, { timeout: 40_000 });
  await expect(office).toHaveCount(0);
  await button.click();

  // Everyone in the same room, the chef de projet dressed as such; no terminal until a click.
  await expect(office.locator('.person')).toHaveCount(6);
  await expect(office.locator('.office-stage')).toHaveCount(1);
  await expect(person('Camille')).toHaveAttribute('data-clothes', 'chef');
  await expect(page.getByTestId('agent-pane')).toHaveCount(0);
  const terminal = page.getByTestId('office-terminal');
  await expect(terminal).toHaveCount(0);

  // The one who asks a question raises a hand; those at rest walk about.
  const zoe = person('Zoé');
  await expect(zoe).toHaveAttribute('data-tone', 'waiting', { timeout: 60_000 });
  await expect(zoe.locator('.person-hand-up')).toBeVisible();
  // Not 1: a browser may measure 0.9999995 for someone entirely in sight.
  await expect(zoe).toBeInViewport({ ratio: 0.99 });
  await expect(office.locator('[data-pose="walk"]').first()).toBeVisible({ timeout: 20_000 });
  const card = page.getByTestId('creation-progress');
  if (await card.isVisible()) await card.getByRole('button').first().click();
  await page.screenshot({ path: 'test-results/captures/bureau-pc.png' });

  // The terminal of the chef on a click: one can write to it.
  await person('Camille').click();
  await expect(terminal.locator('.pane-title')).toHaveText('Camille');
  // Zoé's question reaches the chef first: not both at once in the same terminal.
  await expect(terminal.locator('.xterm-rows')).toContainText('reçu : [Polyagent] Zoé');
  const box = terminal.getByLabel('Bloc de discours');
  await box.fill('on avance');
  await box.press('Enter');
  await expect(terminal.locator('.xterm-rows')).toContainText('reçu : on avance');
  await page.screenshot({ path: 'test-results/captures/bureau-terminal.png' });

  // Someone else on a click; closing the terminal stops nobody.
  await zoe.click();
  await expect(terminal.locator('.pane-title')).toHaveText('Zoé');
  await terminal.getByTestId('pane-close').click();
  await expect(terminal).toHaveCount(0);
  await expect(zoe).toBeVisible();

  // On a phone: one above the other, nothing wider than the screen.
  await page.setViewportSize({ width: 412, height: 839 });
  await page.screenshot({ path: 'test-results/captures/bureau-tel.png' });
  await zoe.click();
  await expect(terminal.getByLabel('Bloc de discours')).toBeInViewport({ ratio: 0.99 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(412);
  await page.setViewportSize({ width: 1440, height: 900 });

  // Kept when the page is loaded again; the same button goes back to the terminals.
  await page.reload();
  await expect(office).toBeVisible();
  await button.click();
  await expect(office).toHaveCount(0);
  await expect(page.getByTestId('agent-pane')).toHaveCount(6);
});

test('in the Direction tab, a click on the directeur in a suit opens the terminal', async ({
  page,
  request,
}) => {
  await request.post('/api/agents', { data: { name: 'Alice', command: NO_AI, wait: false } });
  await request.post('/api/direction');
  await request.post('/api/direction/directeur', { data: { command: FULL_SCREEN } });
  await page.goto('/');
  await page.getByTestId('project-tabs').getByText('Direction').click();
  await page.getByTestId('toggle-office').click();
  await page.locator('.person[data-clothes="directeur"]').click();
  const terminal = page.getByTestId('office-terminal');
  await expect(terminal.locator('.xterm-rows')).toContainText('pied ', { timeout: 40_000 });
  const box = terminal.getByLabel('Bloc de discours');
  await box.fill('où en est-on ?');
  await box.press('Enter');
  await expect(terminal.locator('.xterm-rows')).toContainText('reçu : où en est-on ?');

  // Back from another tab, everyone is in place at once: never drawn at the door, without a place.
  const tabs = page.getByTestId('project-tabs').getByRole('tab');
  await tabs.filter({ hasNotText: 'Direction' }).first().click();
  await expect(page.locator('.person[data-pose]', { hasText: 'Alice' })).toBeVisible();
  await page.evaluate(() => {
    const seen = window as unknown as { misplaced: number };
    seen.misplaced = 0;
    requestAnimationFrame(function look() {
      for (const person of document.querySelectorAll<HTMLElement>('[data-office-agent]')) {
        if (!person.style.getPropertyValue('--x')) seen.misplaced++;
      }
      requestAnimationFrame(look);
    });
  });
  await tabs.filter({ hasText: 'Direction' }).click();
  await expect(page.locator('.person[data-clothes="directeur"][data-pose]')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { misplaced: number }).misplaced)).toBe(0);
});
