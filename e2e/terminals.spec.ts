import { expect, test } from '@playwright/test';
import { NO_AI, resetServer, typeInto } from './helpers';

test.beforeEach(async ({ request }) => resetServer(request));

test('opens three independent terminals', async ({ page }, testInfo) => {
  await page.goto('/');
  const add = page.getByRole('button', { name: '+ Terminal' });
  for (let i = 0; i < 3; i++) await add.click();
  const panes = page.getByTestId('terminal-pane');
  await expect(panes).toHaveCount(3);
  for (const pane of await panes.all()) {
    await expect(pane).toHaveAttribute('data-status', 'connected');
  }

  await typeInto(panes.nth(1), 'echo only-in-$((1+1))');
  await expect(panes.nth(1).locator('.xterm-rows')).toContainText('only-in-2');
  await expect(panes.nth(0).locator('.xterm-rows')).not.toContainText('only-in-2');
  await expect(panes.nth(2).locator('.xterm-rows')).not.toContainText('only-in-2');

  // The terminal written in is framed in color; the others are not.
  const framed = (i: number) =>
    panes.nth(i).evaluate((e) => getComputedStyle(e).boxShadow !== 'none');
  expect(await framed(1)).toBe(true);
  expect(await framed(0)).toBe(false);
  await panes.nth(2).locator('.xterm').click();
  expect(await framed(2)).toBe(true);
  expect(await framed(1)).toBe(false);

  await page.screenshot({ path: testInfo.outputPath('three-terminals.png') });
});

test('closes terminals', async ({ page }) => {
  await page.goto('/');
  const add = page.getByRole('button', { name: '+ Terminal' });
  await add.click();
  await add.click();
  const panes = page.getByTestId('terminal-pane');
  await expect(panes).toHaveCount(2);
  await panes
    .first()
    .getByRole('button', { name: /^Fermer/ })
    .click();
  await expect(panes).toHaveCount(1);
});

test('shows the exited status when the shell ends', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Terminal' }).click();
  const pane = page.getByTestId('terminal-pane').first();
  await expect(pane).toHaveAttribute('data-status', 'connected');
  await typeInto(pane, 'exit');
  await expect(pane).toHaveAttribute('data-status', 'exited');
});

test('enlarges a terminal while the mouse rests on it, ready to write', async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'no hover on touch screens');
  await page.goto('/');
  const add = page.getByRole('button', { name: '+ Terminal' });
  for (let i = 0; i < 3; i++) await add.click();
  const pane = page.getByTestId('terminal-pane').nth(1);
  await expect(pane).toHaveAttribute('data-status', 'connected');
  const before = (await pane.boundingBox())!;
  const size = async () => {
    const list = (await (await request.get('/api/terminals')).json()) as {
      cols: number;
      rows: number;
    }[];
    return list.map(({ cols, rows }) => `${cols}x${rows}`).join(' ');
  };
  // Each terminal added makes the others smaller: read once they no longer change.
  let sizes = '';
  await expect
    .poll(
      async () => {
        const last = sizes;
        sizes = await size();
        return sizes === last && !sizes.includes('80x24');
      },
      { intervals: [500] },
    )
    .toBe(true);

  await pane.locator('.pane-header').hover();
  await expect(pane).toHaveAttribute('data-zoomed', 'true');
  const after = (await pane.boundingBox())!;
  expect(after.width).toBeGreaterThan(before.width * 1.3);
  // Larger letters, but the same columns and rows: the AI has nothing to redraw (ADR-0082).
  expect(await size()).toBe(sizes);
  // The keyboard goes there without a click.
  await page.keyboard.type('echo zoom-$((1+1))');
  await page.keyboard.press('Enter');
  await expect(pane.locator('.xterm-rows')).toContainText('zoom-2');

  await page.mouse.move(2, 2);
  await expect(pane).toHaveAttribute('data-zoomed', 'false');
  await page.waitForTimeout(300);
  expect(await size()).toBe(sizes);

  // The setting turns it off.
  await page.getByRole('button', { name: 'Zoom au survol' }).click();
  await pane.locator('.pane-header').hover();
  await page.waitForTimeout(800);
  await expect(pane).toHaveAttribute('data-zoomed', 'false');
  await page.getByRole('button', { name: 'Zoom au survol' }).click();
});

test('puts a terminal on the whole page and back', async ({ page, isMobile }, testInfo) => {
  await page.goto('/');
  const add = page.getByRole('button', { name: '+ Terminal' });
  for (let i = 0; i < 3; i++) await add.click();
  const pane = page.getByTestId('terminal-pane').nth(1);
  await expect(pane).toHaveAttribute('data-status', 'connected');
  const before = (await pane.boundingBox())!;
  const viewport = page.viewportSize()!;

  await pane.getByRole('button', { name: /en plein écran$/ }).click();
  await expect(pane).toHaveAttribute('data-full', 'true');
  const full = (await pane.boundingBox())!;
  expect(full.width).toBeGreaterThan(viewport.width - 40);
  expect(full.height).toBeGreaterThan(before.height);
  // Still a live terminal on the whole page, ready to write without a click; a phone waits for a
  // touch, its keyboard would cover the terminal.
  if (isMobile) await pane.locator('.xterm').click();
  await page.keyboard.type('echo plein-$((1+1))');
  await page.keyboard.press('Enter');
  await expect(pane.locator('.xterm-rows')).toContainText('plein-2');
  await page.screenshot({ path: testInfo.outputPath('terminal-plein-ecran.png') });

  await pane.getByRole('button', { name: /dans la grille$/ }).click();
  await expect(pane).toHaveAttribute('data-full', 'false');
});

test('no key bar on a PC: its keyboard has them all', async ({ page, request }, testInfo) => {
  // The mobile project is a phone, with the bar (telephone.spec.ts checks it there).
  test.skip(testInfo.project.name === 'mobile', 'un téléphone a la barre de touches');
  await request.post('/api/terminals', { data: {} });
  await page.goto('/');
  await expect(page.getByTestId('terminal-pane')).toHaveAttribute('data-status', 'connected');
  await expect(page.getByTestId('key-bar')).toHaveCount(0);
});

test('in full screen, the cross brings the pane back to the grid, never deletes the agent', async ({
  page,
  request,
}) => {
  await request.post('/api/agents', { data: { name: 'Alice', command: NO_AI, wait: false } });
  await page.goto('/');
  const pane = page.getByTestId('agent-pane').first();
  await expect(pane).toBeVisible({ timeout: 30_000 });
  const close = pane.getByTestId('pane-close');
  await expect(close).toHaveAttribute('aria-label', 'Supprimer Alice');
  await pane.getByTestId('pane-full').click();
  await expect(pane.getByTestId('agent-terminal')).toHaveAttribute('data-full', 'true');
  await expect(close).toHaveAttribute('aria-label', 'Quitter le plein écran');
  await expect(close).toBeInViewport();
  await close.click();
  await expect(pane.getByTestId('agent-terminal')).toHaveAttribute('data-full', 'false');
  // Still there, nothing asked about deleting it.
  await expect(page.getByTestId('agent-pane')).toHaveCount(1);
  await expect(close).toHaveAttribute('aria-label', 'Supprimer Alice');
});

test('the mouse on a terminal never takes the keyboard from a text begun elsewhere', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'no hover on touch screens');
  await page.goto('/');
  await page.getByRole('button', { name: '+ Terminal' }).click();
  const pane = page.getByTestId('terminal-pane').first();
  await expect(pane).toHaveAttribute('data-status', 'connected');
  await page.evaluate(() => {
    const field = document.createElement('input');
    field.id = 'essai';
    document.body.append(field);
    field.focus();
  });
  await page.keyboard.type('en cours');
  await pane.locator('.pane-header').hover();
  await page.waitForTimeout(4000);
  await expect(page.locator('#essai')).toBeFocused();

  // Nothing in the field, nobody typing any more: the terminal takes the keyboard.
  await page.locator('#essai').fill('');
  await page.mouse.move(2, 2);
  await page.waitForTimeout(3100);
  await pane.locator('.pane-header').hover();
  await expect(pane.locator('.xterm-helper-textarea')).toBeFocused();
});
