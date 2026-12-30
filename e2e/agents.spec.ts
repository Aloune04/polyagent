import path from 'node:path';
import { expect, test } from '@playwright/test';
import { createAgent, resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('an agent builds, shows its diff, commits and updates the preview', async ({ page }) => {
  await page.goto('/');
  const agent = await createAgent(
    page,
    'Agent liste',
    'Ajouter une liste de tâches',
    'fake:composant',
  );
  const status = agent.getByTestId('build-status');

  // The fake agent writes three versions; wait for the final one to build.
  await expect(agent.getByTestId('agent-terminal').locator('.xterm-rows')).toContainText(
    'terminé',
    {
      timeout: 30_000,
    },
  );
  await expect(status).toHaveAttribute('data-build', 'success', { timeout: 30_000 });
  await expect(page.getByTestId('active-count')).toHaveText('1 agent actif');
  await expect(agent.getByText('agent/agent-liste')).toBeVisible();

  await agent.getByRole('button', { name: /Diff et commit/ }).click();
  const diff = page.getByRole('dialog', { name: 'Diff de Agent liste' });
  await expect(diff.getByTestId('diff')).toContainText(
    "+import { TaskList } from './components/TaskList';",
  );
  await diff.getByRole('button', { name: 'Commiter' }).click();
  await expect(diff).toContainText('0 fichier(s) non commité(s), 1 commit(s)');
  await diff.getByRole('button', { name: 'Fermer' }).click();

  await agent.getByRole('button', { name: 'Aperçu' }).click();
  const frame = page.getByTestId('preview-panel').frameLocator('iframe');
  await expect(frame.getByRole('heading', { name: 'Tâches' })).toBeVisible();
  await expect(frame.getByText('Brancher')).toBeVisible();
});

test('the live preview shows the component growing while the agent writes it', async ({ page }) => {
  await page.goto('/');
  test.setTimeout(120_000);
  // A slower fake agent (one write every 6 s) so the steps get their own build.
  const script = path.resolve('packages/server/fake-agents/fake-agent.mjs');
  const agent = await createAgent(page, 'Agent live', 'Liste en direct', 'custom', {
    // The pause as an argument: the terminal may be PowerShell (Windows), not bash.
    command: `node "${script}" composant --pause=6000`,
  });
  const panel = page.getByTestId('preview-panel');
  await expect(panel.getByTestId('live-status')).toHaveAttribute('data-live', 'running', {
    timeout: 30_000,
  });

  // Tag the page: a full reload would lose the tag, hot reload keeps it.
  const frameHandle = await panel.locator('iframe').elementHandle();
  const frame = (await frameHandle!.contentFrame())!;
  // The preview may still reload once while it starts: a reading lost then is read again.
  await expect
    .poll(() =>
      frame.evaluate(() => document.querySelector('h1')?.textContent).catch(() => undefined),
    )
    .toBe('Projet de démo');
  await frame.evaluate(() => ((window as unknown as { tag: string }).tag = 'same-page'));

  const items = panel.frameLocator('iframe').getByRole('listitem');
  // One or two items: on a busy computer, a build may take in two writes at once.
  await expect.poll(() => items.count(), { timeout: 60_000 }).toBeGreaterThan(0);
  expect(await items.count()).toBeLessThan(3);
  // The list is not finished yet: the agent is still writing.
  await expect(agent.getByTestId('agent-terminal').locator('.xterm-rows')).not.toContainText(
    'terminé',
  );
  await expect(items).toHaveCount(3, { timeout: 30_000 });
  expect(await frame.evaluate(() => (window as unknown as { tag?: string }).tag)).toBe('same-page');
});

test('a compile error keeps the last valid preview and blocks the commit', async ({ page }) => {
  await page.goto('/');
  const agent = await createAgent(page, 'Agent compteur', 'Ajouter un compteur', 'fake:erreur');
  const status = agent.getByTestId('build-status');

  await expect(status).toHaveAttribute('data-build', 'failed', { timeout: 30_000 });
  await expect(agent.getByTestId('build-errors')).toContainText('TS2345');

  // While broken: the preview still shows the initial page, and committing is disabled.
  await agent.getByRole('button', { name: 'Aperçu' }).click();
  const panel = page.getByTestId('preview-panel');
  const frame = panel.frameLocator('iframe');
  await expect(panel).toContainText('l’aperçu garde la dernière version valide');
  await expect(frame.getByRole('heading', { name: 'Projet de démo' })).toBeVisible();
  await expect(frame.getByRole('button', { name: /Clics/ })).toHaveCount(0);

  await agent.getByRole('button', { name: /Diff et commit/ }).click();
  const diff = page.getByRole('dialog', { name: 'Diff de Agent compteur' });
  await expect(diff.getByRole('button', { name: 'Commiter' })).toBeDisabled();
  await diff.getByRole('button', { name: 'Fermer' }).click();

  // The agent fixes its code: build succeeds and the preview shows the counter.
  await expect(status).toHaveAttribute('data-build', 'success', { timeout: 30_000 });
  await expect(frame.getByRole('button', { name: 'Clics : 0' })).toBeVisible();
});

test('two agents work side by side on their own branches', async ({ page, request }) => {
  await page.goto('/');
  await createAgent(page, 'Un', 'liste', 'fake:composant');
  await createAgent(page, 'Deux', 'compteur', 'fake:erreur');
  await expect(page.getByTestId('agent-pane')).toHaveCount(2);
  for (const pane of await page.getByTestId('agent-pane').all()) {
    await expect(pane.getByTestId('build-status')).toHaveAttribute('data-build', 'success', {
      timeout: 45_000,
    });
  }
  // A build can succeed before the agent has written all its files: wait for the last ones.
  const changedFiles = async (id: string) => {
    const agents = (await (await request.get('/api/agents')).json()) as {
      id: string;
      changedFiles: string[];
    }[];
    return agents.find((a) => a.id === id)?.changedFiles.sort();
  };
  await expect
    .poll(() => changedFiles('un'), { timeout: 30_000 })
    .toEqual(['architecture.json', 'src/App.tsx', 'src/components/TaskList.tsx']);
  await expect
    .poll(() => changedFiles('deux'), { timeout: 30_000 })
    .toEqual(['architecture.json', 'src/App.tsx', 'src/components/Counter.tsx']);
});
