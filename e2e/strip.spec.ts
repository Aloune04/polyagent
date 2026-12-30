import { expect, test } from '@playwright/test';
import { createAgent, resetServer, typeInto, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('the strip shows every agent, red while its AI waits for an answer', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await expect(page.getByTestId('agent-strip')).toHaveCount(0);

  const pane = await createAgent(page, 'Pied', 'Ajouter un pied de page', 'fake:question');
  const dot = page.getByTestId('agent-strip').locator('[data-strip-agent="pied"]');
  await expect(dot).toBeVisible();

  // The AI asks before a step it should not take alone: the dot turns red, the question shows.
  await expect(dot).toHaveAttribute('data-tone', 'waiting', { timeout: 60_000 });
  await dot.hover();
  const tip = page.getByTestId('strip-tip');
  await expect(tip).toContainText('Attend ta réponse');
  await expect(tip).toContainText('Voulez-vous que j’ajoute aussi un lien vers l’aide ? (o/n)');
  await expect(tip).toContainText('Ajouter un pied de page');
  // The colors explained in the bubble, its own highlighted; no legend left in the bar.
  const legend = tip.getByTestId('strip-legend');
  await expect(legend).toContainText('Erreur ou conflit');
  await expect(legend.locator('li.current')).toHaveText('Attend ta réponse');
  await expect(page.getByTestId('agent-strip').locator('.strip-legend')).toHaveCount(1);

  // The counter of waiting agents leads to it, even when its dot is out of sight.
  const counter = page.getByTestId('strip-waiting');
  await expect(counter).toHaveText('1 attend');
  await page.mouse.move(0, 0);
  await counter.click();
  await expect(page.locator('[data-agent="pied"]')).toHaveClass(/pane-flash/);
  await expect(dot).toHaveClass(/strip-selected/);

  // Answered in its terminal: the AI goes on and the dot leaves red.
  await typeInto(pane, 'o');
  await expect(pane.getByTestId('agent-terminal').locator('.xterm-rows')).toContainText(
    'lien ajouté',
  );
  await expect(dot).not.toHaveAttribute('data-tone', 'waiting');
  await expect(counter).toBeHidden();
  await expect(dot).toHaveAttribute('aria-label', /étape 3 sur 5, Build réussi/, {
    timeout: 30_000,
  });

  // A click on a dot goes to its agent.
  await expect(page.locator('[data-agent="pied"]')).not.toHaveClass(/pane-flash/);
  await dot.click();
  await expect(page.locator('[data-agent="pied"]')).toHaveClass(/pane-flash/);
});

test('the strip puts the agents at work first, with or without teams', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  // « Calme » is created first and stays quiet; « Actif » writes all the time.
  const quiet = `node -e "console.log('pret');setInterval(function(){},1000)"`;
  const busy = `node -e "setInterval(function(){console.log('travail '+Date.now())},300)"`;
  expect(
    (await request.post('/api/agents', { data: { name: 'Calme', command: quiet } })).ok(),
  ).toBe(true);
  expect((await request.post('/api/agents', { data: { name: 'Actif', command: busy } })).ok()).toBe(
    true,
  );
  await page.goto('/');
  const strip = page.getByTestId('agent-strip');
  const order = () =>
    strip
      .locator('[data-strip-agent]')
      .evaluateAll((dots) => dots.map((dot) => dot.getAttribute('data-strip-agent')));
  await expect(strip.locator('[data-strip-agent="actif"]')).toHaveAttribute(
    'data-tone',
    'working',
    {
      timeout: 60_000,
    },
  );
  await expect.poll(order).toEqual(['actif', 'calme']);
});

test('an agent put to sleep frees its terminal, says so, and wakes with its button', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await page.goto('/');
  const pane = await createAgent(page, 'Dormeur', 'Ajouter un pied de page', 'fake:composant');
  const dot = page.getByTestId('agent-strip').locator('[data-strip-agent="dormeur"]');
  await expect(dot).toHaveAttribute('aria-label', /Build réussi/, { timeout: 60_000 });
  // A page opened now lists the agent's terminal with the others.
  await page.reload();
  await expect(pane.getByTestId('agent-terminal').locator('.xterm')).toHaveCount(1);
  const terminalsBefore = ((await (await request.get('/api/terminals')).json()) as unknown[])
    .length;

  expect((await request.post('/api/agents/dormeur/veille')).ok()).toBe(true);
  const asleep = pane.getByTestId('agent-asleep');
  await expect(asleep).toContainText('En veille');
  await expect(pane.getByTestId('agent-terminal').locator('.xterm')).toHaveCount(0);
  // Its closed terminal does not come back as a plain one, in error.
  await expect(page.locator('.xterm')).toHaveCount(0);
  await dot.hover();
  await expect(page.getByTestId('strip-tip')).toContainText('En veille');
  const terminalsAsleep = ((await (await request.get('/api/terminals')).json()) as unknown[])
    .length;
  expect(terminalsAsleep).toBe(terminalsBefore - 1);
  await page.screenshot({ path: 'test-results/veille.png' });

  await page.mouse.move(0, 0);
  await asleep.getByRole('button', { name: 'Réveiller' }).click();
  await expect(asleep).toBeHidden({ timeout: 30_000 });
  await expect(pane.getByTestId('agent-terminal').locator('.xterm')).toHaveCount(1);
});

test('"Tout supprimer" removes every agent of the project after a confirmation', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await page.goto('/');
  const all = page.getByTestId('remove-all-agents');
  await expect(all).toHaveCount(0);

  await createAgent(page, 'Premier', 'Ajouter un pied de page', 'fake:composant');
  await createAgent(page, 'Second', 'Ajouter un pied de page', 'fake:composant');
  await expect(page.getByTestId('agent-strip').locator('[data-strip-agent]')).toHaveCount(2);

  // Declined: nothing is removed.
  const messages: string[] = [];
  page.once('dialog', (dialog) => {
    messages.push(dialog.message());
    void dialog.dismiss();
  });
  await all.click();
  await expect.poll(() => messages.length).toBe(1);
  expect(messages[0]).toContain('Supprimer les 2 agents');
  expect(((await (await request.get('/api/agents')).json()) as unknown[]).length).toBe(2);
  await page.screenshot({ path: 'test-results/tout-supprimer-confirmation.png' });

  // Accepted: every agent goes, and the button with them.
  page.once('dialog', (dialog) => void dialog.accept());
  await all.click();
  await expect(page.getByTestId('agent-pane')).toHaveCount(0, { timeout: 30_000 });
  await expect(all).toHaveCount(0);
  expect(((await (await request.get('/api/agents')).json()) as unknown[]).length).toBe(0);
});
