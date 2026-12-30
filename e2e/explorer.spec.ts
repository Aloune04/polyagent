import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { NO_AI, resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('Ctrl+P opens the files: base branch read only, Markdown laid out (ADR-0047)', async ({
  page,
  request,
}) => {
  const created = (await (
    await request.post('/api/agents', { data: { name: 'Doc', command: NO_AI, wait: false } })
  ).json()) as { id: string; worktreePath: string };
  // A note of the agent, not committed: shown in its worktree, with a link to another file.
  fs.mkdirSync(path.join(created.worktreePath, 'docs'), { recursive: true });
  fs.writeFileSync(
    path.join(created.worktreePath, 'docs/NOTE.md'),
    '# Une note\n\nVoir **le** [composant](../src/App.tsx).\n\n- un\n- deux\n',
  );
  fs.writeFileSync(path.join(created.worktreePath, '.env'), 'API_KEY=secret\n');

  await page.goto('/');
  await expect(page.getByTestId('toggle-explorer')).toBeVisible();
  await page.keyboard.press('Control+p');
  const explorer = page.getByTestId('file-explorer');
  await expect(explorer).toBeVisible();
  await expect(explorer.getByTestId('explorer-search')).toBeFocused();

  // The base branch: its tree, read only.
  const tree = explorer.getByTestId('explorer-tree');
  await expect(tree.getByRole('button', { name: 'src' })).toBeVisible();
  await tree.getByRole('button', { name: 'src' }).click();
  await tree.getByRole('button', { name: 'App.tsx' }).click();
  await expect(explorer.getByTestId('explorer-file-path')).toHaveText('src/App.tsx');
  await expect(explorer.getByText('lecture seule', { exact: true })).toBeVisible();
  await expect(explorer.locator('.monaco-editor')).toBeVisible();

  // The agent's worktree: its note, marked, laid out; never its .env.
  await explorer.getByTestId('explorer-source').selectOption(created.id);
  await explorer.getByTestId('explorer-search').fill('note');
  const results = explorer.getByTestId('explorer-results');
  await results.getByRole('button', { name: 'docs/NOTE.md' }).click();
  const markdown = explorer.getByTestId('explorer-markdown');
  await expect(markdown.getByRole('heading', { name: 'Une note' })).toBeVisible();
  await expect(markdown.locator('li')).toHaveCount(2);
  await expect(explorer.getByText('modifié par l’agent')).toBeVisible();
  await markdown.getByRole('button', { name: 'composant' }).click();
  await expect(explorer.getByTestId('explorer-file-path')).toHaveText('src/App.tsx');
  await explorer.getByTestId('explorer-search').fill('.env');
  await expect(results).toContainText('Aucun résultat.');

  // In the content, with git grep.
  await explorer.getByLabel('contenu').check();
  await explorer.getByTestId('explorer-search').fill('Une note');
  await expect(results.getByRole('button', { name: /docs\/NOTE\.md/ })).toBeVisible();

  await page.getByTestId('toggle-explorer').click();
  await expect(explorer).toBeHidden();
});

test('the files routes refuse a secret and a path out of the repository', async ({ request }) => {
  expect((await request.get('/api/fichiers/contenu?chemin=../package.json')).status()).toBe(400);
  expect((await request.get('/api/fichiers/contenu?chemin=.env')).status()).toBe(404);
  const saved = await request.put('/api/fichiers/contenu', {
    data: { chemin: 'src/App.tsx', content: 'x' },
  });
  expect(saved.status()).toBe(403);
});

test('docks the files on a side as Win + arrow, or opens them in a window', async ({
  page,
  context,
}) => {
  test.skip((page.viewportSize()?.width ?? 0) < 900, 'Sur un téléphone, toujours plein écran');
  await page.goto('/');
  await expect(page.getByTestId('toggle-explorer')).toBeVisible();
  const explorer = page.getByTestId('file-explorer');
  const main = page.locator('main.main');
  const viewport = page.viewportSize()!.width;

  // Ctrl+Alt+→: on the right, the terminals moved aside, not covered.
  await page.keyboard.press('Control+Alt+ArrowRight');
  await expect(explorer).toHaveAttribute('data-place', 'droite');
  const right = (await explorer.boundingBox())!;
  expect(Math.round(right.x + right.width)).toBe(viewport);
  expect((await main.boundingBox())!.x + (await main.boundingBox())!.width).toBeLessThanOrEqual(
    right.x + 1,
  );

  // The edge dragged: wider, kept after a reload.
  const handle = explorer.getByTestId('explorer-resize');
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + 4, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x - 150, box.y + 200, { steps: 5 });
  await page.mouse.up();
  const wider = (await explorer.boundingBox())!.width;
  expect(wider).toBeGreaterThan(right.width + 100);

  // Ctrl+Alt+←: on the left, the terminals after it.
  await page.keyboard.press('Control+Alt+ArrowLeft');
  await expect(explorer).toHaveAttribute('data-place', 'gauche');
  const left = (await explorer.boundingBox())!;
  expect(left.x).toBe(0);
  expect((await main.boundingBox())!.x).toBeGreaterThanOrEqual(left.width - 1);

  // Ctrl+Alt+↑: the whole page; ↓ closes.
  await page.keyboard.press('Control+Alt+ArrowUp');
  await expect(explorer).toHaveAttribute('data-place', 'plein');
  expect(Math.round((await explorer.boundingBox())!.width)).toBe(viewport);
  await page.keyboard.press('Control+Alt+ArrowDown');
  await expect(explorer).toBeHidden();

  // The place and width are kept on this device.
  await page.keyboard.press('Control+Alt+ArrowRight');
  await page.reload();
  await expect(page.getByTestId('toggle-explorer')).toBeVisible();
  await page.keyboard.press('Control+p');
  await expect(explorer).toHaveAttribute('data-place', 'droite');
  expect(Math.abs((await explorer.boundingBox())!.width - wider)).toBeLessThan(2);

  // A window of its own, on the file opened, to place with Win + arrow.
  await explorer.getByTestId('explorer-search').fill('App.tsx');
  await explorer.getByTestId('explorer-results').getByRole('button').first().click();
  const [popup] = await Promise.all([
    context.waitForEvent('page'),
    explorer.getByTestId('explorer-pop-out').click(),
  ]);
  await expect(explorer).toBeHidden();
  const alone = popup.getByTestId('file-explorer');
  await expect(alone).toHaveAttribute('data-place', 'fenetre');
  await expect(alone.getByTestId('explorer-file-path')).toHaveText('src/App.tsx');
  await expect(popup.locator('.topbar')).toHaveCount(0);
  await popup.close();
});
