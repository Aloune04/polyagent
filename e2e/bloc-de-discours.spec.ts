import path from 'node:path';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { resetServer, waitForProject } from './helpers';

/** A fake AI that draws the whole screen, as Codex does. */
const FULL_SCREEN = `node "${path
  .resolve(import.meta.dirname, '../packages/server/fake-agents/plein-ecran.mjs')
  .replaceAll('\\', '/')}"`;

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

async function open(page: Page, request: APIRequestContext, name = 'Alice') {
  await request.post('/api/agents', { data: { name, command: FULL_SCREEN, wait: false } });
  await page.goto('/');
  const pane = page.getByTestId('agent-pane').filter({ hasText: name });
  // Out of sight (a phone), the terminal draws nothing.
  await pane.locator('.xterm').scrollIntoViewIfNeeded();
  await expect(pane.locator('.xterm-rows')).toContainText('pied ', { timeout: 40_000 });
  // The card of the creations leaves by itself, later.
  const card = page.getByTestId('creation-progress');
  if (await card.isVisible()) await card.getByRole('button').first().click();
  return pane;
}

/** The lines of the terminal that have text, as the person sees them. */
const lines = (pane: Locator) =>
  pane
    .locator('.xterm-rows > div')
    .evaluateAll((rows) =>
      rows.map((r) => (r.textContent ?? '').replaceAll('\u00a0', ' ').trimEnd()),
    );
const count = async (pane: Locator, pattern: RegExp) =>
  (await lines(pane)).filter((l) => pattern.test(l)).length;

test('two pages on the same terminal: one input line only, at the bottom', async ({
  page,
  request,
  browser,
  isMobile,
}) => {
  test.skip(isMobile, 'a large page and a small one');
  await page.setViewportSize({ width: 1500, height: 950 });
  const pane = await open(page, request);
  const other = await browser.newPage({ viewport: { width: 1400, height: 520 } });
  await other.goto(page.url());
  const small = other.getByTestId('agent-pane');
  await expect(small.locator('.xterm-rows')).toContainText('pied ');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/captures/terminal-deux-pages.png' });
  for (const seen of [pane, small]) {
    await expect.poll(() => count(seen, /^› /)).toBeLessThanOrEqual(1);
    await expect.poll(() => count(seen, /^pied /)).toBe(1);
    expect((await lines(seen)).at(-1)).toMatch(/^pied /);
  }
  // The large page takes its size back when the person writes there again.
  const rows = async () => (await lines(pane)).length;
  const before = await rows();
  // The mouse may have rested on it since the page opened: zoomed, a terminal keeps the size it
  // has until the mouse leaves (ADR-0082).
  await page.mouse.move(0, 0);
  await expect(page.locator('.pane-zoomed')).toHaveCount(0);
  await pane.locator('.xterm').click();
  await expect.poll(rows).toBeGreaterThan(before);
  await expect.poll(async () => (await lines(pane)).at(-1)).toMatch(/^pied /);
  await expect.poll(() => count(small, /^pied /)).toBe(1);
  await other.close();
});

test('the message box: the mouse is enough, the text is in one place, Enter sends it', async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'no hover on touch screens');
  const pane = await open(page, request);
  const box = pane.getByRole('textbox', { name: 'Bloc de discours' });
  await pane.locator('.pane-header').hover();
  await expect(box).toBeFocused({ timeout: 2500 });

  await page.keyboard.type('bonjour');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('deuxième ligne');
  await expect(box).toHaveValue('bonjour\ndeuxième ligne');
  await page.screenshot({ path: 'test-results/captures/bloc-de-discours.png' });
  // Nowhere else while writing.
  expect((await lines(pane)).join('\n')).not.toContain('bonjour');

  // The draft outlives the page.
  await page.reload();
  await expect(box).toHaveValue('bonjour\ndeuxième ligne');
  // A click on the terminal lands in the box.
  await pane.locator('.xterm').click();
  await expect(box).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(box).toHaveValue('');
  await expect(pane.locator('.xterm-rows')).toContainText('reçu : bonjour / deuxième ligne');

  // Ctrl+C stops the AI and leaves the draft.
  await page.keyboard.type('à garder');
  await page.keyboard.press('Control+c');
  await expect(pane.locator('.xterm-rows')).toContainText('interrompu');
  await expect(box).toHaveValue('à garder');
});

test('the wheel scrolls the conversation of an AI on the whole screen, after a reload too', async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'no wheel on touch screens');
  const pane = await open(page, request);
  const screen = pane.locator('.xterm-rows');
  for (const reloaded of [false, true]) {
    if (reloaded) await page.reload();
    await expect(screen).toContainText('ligne 60');
    await pane.locator('.xterm').hover();
    await expect
      .poll(async () => {
        await page.mouse.wheel(0, -200);
        return count(pane, /^ligne 1$/);
      })
      .toBe(1);
    await expect
      .poll(async () => {
        await page.mouse.wheel(0, 200);
        return count(pane, /^ligne 60$/);
      })
      .toBe(1);
  }
});

test('a menu of the AI: keys go straight to it, a text is never sent as its answer', async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'a keyboard with arrows');
  const pane = await open(page, request);
  const screen = pane.locator('.xterm-rows');
  const box = pane.getByRole('textbox', { name: 'Bloc de discours' });
  const choosing = pane.getByTestId('message-box');
  await pane.locator('.xterm').click();
  await page.keyboard.type('menu');
  await page.keyboard.press('Enter');
  await expect(choosing).toHaveAttribute('data-choosing', 'true');
  await page.waitForTimeout(1000);
  await page.keyboard.press('ArrowDown');
  await expect(screen).toContainText('❯ 2. No');
  await page.keyboard.press('Enter');
  await expect(screen).toContainText('choix : 2');
  await expect(choosing).toHaveAttribute('data-choosing', 'false');

  // The menu comes up while a text is being written.
  await page.keyboard.type('menu');
  await page.keyboard.press('Enter');
  await page.keyboard.type('non merci');
  await expect(screen).toContainText('1. Yes');
  const text = await box.inputValue();
  if (text) {
    await page.keyboard.press('Enter');
    await expect(screen).toContainText('❯ 1. Yes');
    await expect(pane.getByTestId('message-box-note')).toContainText('n’est pas envoyé');
    await page.screenshot({ path: 'test-results/captures/bloc-choix.png' });
    await pane.getByRole('button', { name: 'Répondre au choix' }).click();
  }
  expect(await count(pane, /^choix : /)).toBe(1);
  await page.waitForTimeout(1000);
  await page.keyboard.press('1');
  await expect(screen).toContainText('choix : 1');
  await expect(box).toHaveValue(text);
});

test('on a phone, in English: a touch opens the message box, the button sends', async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(!isMobile, 'the phone');
  await page.addInitScript(() => localStorage.setItem('polyagent:langue', 'en'));
  const pane = await open(page, request);
  const box = pane.getByRole('textbox', { name: 'Message box' });
  await pane.locator('.xterm').tap();
  await expect(box).toBeFocused();
  await box.pressSequentially('hello');
  await pane.getByTestId('message-box').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/captures/bloc-telephone.png' });
  await pane.getByRole('button', { name: 'Send', exact: true }).tap();
  await expect(pane.locator('.xterm-rows')).toContainText('reçu : hello');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
});

test('a command of the AI: selected with the mouse, copied whole, pasted in the box', async ({
  page,
  request,
  context,
  isMobile,
}) => {
  test.skip(isMobile, 'the mouse of a PC');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const pane = await open(page, request);
  const box = pane.getByLabel('Bloc de discours');
  await pane.locator('.xterm').click();
  await page.keyboard.type('commande');
  await page.keyboard.press('Enter');
  const rows = pane.locator('.xterm-rows > div');
  await expect(rows.filter({ hasText: 'Voilà.' })).toBeVisible();
  const first = (await rows.filter({ hasText: 'docker run' }).boundingBox())!;
  const last = (await rows.filter({ hasText: ' image' }).last().boundingBox())!;
  // The command is on several lines, and the AI asked for the mouse: no key is needed.
  expect(last.y).toBeGreaterThan(first.y);
  await page.mouse.move(first.x + 3, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(last.x + 200, last.y + last.height / 2, { steps: 5 });
  await page.mouse.move(last.x + last.width - 5, last.y + last.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(pane.getByTestId('pane-copied')).toBeVisible();
  await page.screenshot({ path: 'test-results/captures/copier-terminal.png' });
  const command = `docker run ${Array.from({ length: 30 }, (_, i) => `--option-${i + 1}`).join(' ')} image`;
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  expect(await clipboard()).toBe(command);
  // The selection stays while the mouse moves on.
  await page.mouse.move(first.x + 60, first.y - 20, { steps: 4 });
  await expect(pane.locator('.xterm-selection > div').first()).toBeAttached();
  await page.keyboard.press('Control+v');
  await expect(box).toHaveValue(command);

  // Pasted on the terminal itself: in the box too, at one place only.
  await box.fill('');
  await pane.locator('.xterm-helper-textarea').evaluate((field) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', 'git status');
    field.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  });
  await expect(box).toHaveValue('git status');
  expect(await count(pane, /^› git status/)).toBe(0);
});
