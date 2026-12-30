import { expect, test } from '@playwright/test';
import { resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('in the Direction tab the directeur stays top left, alone while the others rest', async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'one column on a phone');
  await page.setViewportSize({ width: 1400, height: 900 });
  await request.post('/api/direction');
  await request.post('/api/direction/directeur', { data: { command: 'bash' } });
  const created: string[] = [];
  for (const name of ['Nono', 'Rydouche']) {
    const res = await request.post('/api/agents?projet=direction', {
      headers: { 'x-polyagent-projet': 'direction' },
      data: { name, command: 'bash', wait: false },
    });
    created.push(((await res.json()) as { id: string }).id);
  }

  await page.goto('/');
  await page.getByTestId('project-tabs').getByText('Direction').click();
  const grid = page.locator('.grid-direction');
  const directeur = grid.locator('[data-testid="agent-pane"][data-leads="direction"]');
  await expect(directeur).toBeVisible();
  // At rest, the others have no terminal on screen; the strip above still lists them.
  for (const name of ['Nono', 'Rydouche']) {
    await expect(grid.locator('[data-testid="agent-pane"]', { hasText: name })).toHaveCount(0);
    await expect(page.getByTestId('agent-strip')).toContainText(name);
  }
  const box = (await directeur.boundingBox())!;
  const gridBox = (await grid.boundingBox())!;
  expect(box.x - gridBox.x).toBeLessThan(20);
  expect(box.y - gridBox.y).toBeLessThan(20);
  await page.screenshot({ path: 'test-results/captures/direction-grille.png' });

  for (const id of created) await request.delete(`/api/agents/${id}?projet=direction`);
});
