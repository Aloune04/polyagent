import { expect, test } from '@playwright/test';
import { NO_AI, resetServer, waitForProject } from './helpers';

// An iPhone 13 mini: the width the person uses Polyagent at, over Tailscale.
test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('on a phone, the top bar is one line slid with the finger, and nothing overflows', async ({
  page,
  request,
}) => {
  await request.post('/api/agents', { data: { name: 'Alice', command: NO_AI, wait: false } });
  await page.goto('/');
  await expect(page.getByTestId('toggle-explorer')).toBeAttached();
  const bar = page.locator('.topbar');
  // One line of buttons, not four.
  expect((await bar.boundingBox())!.height).toBeLessThan(60);
  // The buttons out of the screen are reached by sliding the bar, not the page.
  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    bar: document.querySelector('.topbar')!.scrollWidth,
  }));
  expect(widths.page).toBeLessThanOrEqual(375);
  expect(widths.bar).toBeGreaterThan(375);
  await bar.evaluate((e) => (e.scrollLeft = e.scrollWidth));
  await expect(page.getByRole('button', { name: 'Aide' })).toBeInViewport();

  // The Direction tab: its terminal takes most of the screen, no agent card left over it.
  await page.getByTestId('project-tabs').getByText('Direction').click();
  const pane = page.getByTestId('agent-pane').first();
  await expect(pane).toBeVisible({ timeout: 30_000 });
  // Measured again until it holds: the pane may be drawn again while the agent starts.
  await expect.poll(async () => (await pane.boundingBox())?.height ?? 0).toBeGreaterThan(812 * 0.6);
  // The item is drawn again while the agent works: a touch at its place, not on the element.
  // Measured until it has a place: drawn again at that very moment, it has none.
  const first = page.getByTestId('agent-strip').locator('.strip-item').first();
  let item: Awaited<ReturnType<typeof first.boundingBox>> = null;
  await expect.poll(async () => (item = await first.boundingBox())).not.toBeNull();
  await page.touchscreen.tap(item!.x + item!.width / 2, item!.y + item!.height / 2);
  await expect(page.getByTestId('strip-tip')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('on a phone, a bar gives the keys its keyboard lacks: Tab, Maj+Tab, Échap, arrows', async ({
  page,
  request,
}) => {
  // What the page sends to the terminals, kept to be read back.
  await page.addInitScript(() => {
    const sent: string[] = [];
    (window as unknown as { sent: string[] }).sent = sent;
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data) {
      if (typeof data === 'string') sent.push(data);
      return send.call(this, data);
    };
  });
  await request.post('/api/terminals', { data: {} });
  await page.goto('/');
  const pane = page.getByTestId('terminal-pane');
  await expect(pane).toHaveAttribute('data-status', 'connected');
  const bar = pane.getByTestId('key-bar');
  await expect(bar).toBeVisible();
  await page.screenshot({ path: 'test-results/captures/touches-telephone.png' });

  for (const name of [
    'Tab : accepter la proposition',
    'Maj+Tab : changer de mode',
    'Échap : interrompre, annuler',
  ]) {
    await bar.getByRole('button', { name }).tap();
  }
  // The terminal takes the focus, and keeps it: the phone keyboard opens and stays open.
  await expect(pane.locator('.xterm-helper-textarea')).toBeFocused();
  const inputs = await page.evaluate(() =>
    (window as unknown as { sent: string[] }).sent
      .map((m) => JSON.parse(m) as { type: string; data?: string })
      .filter((m) => m.type === 'input')
      .map((m) => m.data),
  );
  // The shell asks xterm for focus reports (ESC [ I, ESC [ O): the first key gives the terminal
  // the focus it did not have yet; the keys after it never take it away.
  const keys = inputs.filter((d) => d !== '\x1b[I' && d !== '\x1b[O');
  expect(keys).toEqual(['\t', '\x1b[Z', '\x1b']);
  expect(inputs.slice(inputs.indexOf('\t') + 1).filter((d) => d === '\x1b[O')).toEqual([]);
});

test('on a phone, a terminal scrolls back with the finger', async ({ page, request }) => {
  await request.post('/api/terminals', { data: {} });
  await page.goto('/');
  const pane = page.getByTestId('terminal-pane');
  await expect(pane).toHaveAttribute('data-status', 'connected');
  await pane.locator('.xterm-helper-textarea').focus();
  // Node prints the lines, whatever the shell (bash on Linux, PowerShell on Windows).
  await page.keyboard.type(`node -e "for(let i=1;i<=200;i++)console.log('ligne-'+i)"\n`);
  const rows = pane.locator('.xterm-rows');
  await expect(rows).toContainText('ligne-200');
  // A drag downwards, as to read what came before.
  await pane.locator('.pane-body').evaluate((element) => {
    const box = element.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const at = (y: number) => new Touch({ identifier: 1, target: element, clientX: x, clientY: y });
    const send = (type: string, y: number) =>
      element.dispatchEvent(
        new TouchEvent(type, {
          touches: type === 'touchend' ? [] : [at(y)],
          changedTouches: [at(y)],
          bubbles: true,
          cancelable: true,
        }),
      );
    send('touchstart', box.top + 20);
    for (let y = box.top + 20; y <= box.bottom - 20; y += 10) send('touchmove', y);
    send('touchend', box.bottom - 20);
  });
  await expect(rows).not.toContainText('ligne-200');
});

test('on a phone, the voice panel becomes a bubble, opens again and grows', async ({ page }) => {
  await page.goto('/');
  const bar = page.locator('.topbar');
  await bar.evaluate((e) => (e.scrollLeft = e.scrollWidth));
  await page.getByRole('button', { name: 'Voix' }).tap();
  const panel = page.getByTestId('voice-panel');
  await expect(panel).toBeVisible();
  // Never wider than the screen.
  expect((await panel.boundingBox())!.width).toBeLessThanOrEqual(375);
  await page.getByTestId('voice-to-bubble').tap();
  await expect(panel).toBeHidden();
  const bubble = page.getByTestId('voice-bubble');
  await expect(bubble).toBeVisible();
  expect((await bubble.boundingBox())!.width).toBeLessThan(80);
  // Kept from one visit to the next.
  await page.reload();
  await bar.evaluate((e) => (e.scrollLeft = e.scrollWidth));
  await page.getByRole('button', { name: 'Voix' }).tap();
  await expect(page.getByTestId('voice-bubble')).toBeVisible();
  await page.getByTestId('voice-bubble').tap();
  await expect(panel).toBeVisible();
  const small = (await panel.boundingBox())!.height;
  await page.getByTestId('voice-grow').tap();
  await expect(panel).toHaveAttribute('data-size', 'grand');
  expect((await panel.boundingBox())!.height).toBeGreaterThan(small);
  await page.screenshot({ path: 'test-results/captures/voix-grande-telephone.png' });
  await page.getByTestId('voice-grow').tap();
  await expect(panel).toHaveAttribute('data-size', 'volet');
});
