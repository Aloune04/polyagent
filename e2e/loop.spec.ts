import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator } from '@playwright/test';
import { createAgent, resetServer, waitForProject } from './helpers';

const PROJECT = path.resolve('.workspaces/e2e/project');
const REMOTES = path.resolve('.workspaces/e2e/remotes');
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' });

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ page, request }) => {
  await resetServer(request);
  // Clicks go from one agent to the other: a terminal enlarged on hover would cover the
  // buttons of its neighbour and stay enlarged while the pointer rests on it.
  await page.addInitScript(() => localStorage.setItem('multi-ide:hover-zoom', 'off'));
});

// Merges change the shared project: put main back to its first commit for the other tests.
test.afterEach(async ({ request }) => {
  await resetServer(request);
  const first = git('-C', PROJECT, 'rev-list', '--max-parents=0', 'main').trim();
  git('-C', PROJECT, 'reset', '--hard', first);
  if (git('-C', PROJECT, 'remote').includes('origin')) {
    git('-C', PROJECT, 'remote', 'remove', 'origin');
  }
});

const terminal = (agent: Locator) => agent.getByTestId('agent-terminal').locator('.xterm-rows');

test('build errors are sent back to the agent, which fixes them', async ({ page }) => {
  await page.goto('/');
  const agent = await createAgent(page, 'Agent compteur', 'Compteur', 'fake:erreur');
  await expect(agent.getByTestId('build-status')).toHaveAttribute('data-build', 'failed', {
    timeout: 30_000,
  });
  await expect(terminal(agent)).toContainText('[Multi-IDE] Le build échoue', { timeout: 15_000 });
  await expect(agent.getByTestId('feedback')).toContainText('1 message(s) renvoyé(s)');
  await expect(terminal(agent)).toContainText('erreurs reçues');
  await expect(agent.getByTestId('build-status')).toHaveAttribute('data-build', 'success', {
    timeout: 30_000,
  });
});

test('two agents merge into main, the agent resolves the conflict, then main is pushed', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  // A new address each run: the server still knows the one of a previous run.
  fs.rmSync(REMOTES, { recursive: true, force: true });
  const REMOTE = path.join(REMOTES, `${Date.now()}.git`);
  git('init', '--bare', '-b', 'main', REMOTE);
  page.on('dialog', (dialog) => void dialog.accept());

  await page.goto('/');
  // The remote is set from the repository dialog.
  await page.getByTestId('repo-button').click();
  const repo = page.getByRole('dialog', { name: 'Dépôt distant' });
  await repo.getByLabel('Adresse du dépôt').fill(REMOTE);
  await repo.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByTestId('repo-button')).toHaveAttribute('title', REMOTE);
  await repo.getByRole('button', { name: 'Fermer' }).click();

  await createAgent(page, 'Un', 'Liste', 'fake:composant');
  await createAgent(page, 'Deux', 'Compteur', 'fake:erreur');
  const un = page.locator('[data-agent="un"]');
  const deux = page.locator('[data-agent="deux"]');
  for (const agent of [un, deux]) {
    await expect(terminal(agent)).toContainText('en attente de messages', { timeout: 60_000 });
    await expect(agent.getByTestId('build-status')).toHaveAttribute('data-build', 'success', {
      timeout: 30_000,
    });
  }
  for (const id of ['un', 'deux']) {
    expect((await request.post(`/api/agents/${id}/commit`, { data: {} })).ok()).toBe(true);
  }

  // First merge: fast-forward, the other agent is now one commit behind.
  await un.getByRole('button', { name: 'Fusionner' }).click();
  await expect(deux.getByTestId('git-counts')).toContainText('↓1');
  await expect(un.getByRole('button', { name: 'Fusionner' })).toBeDisabled();

  // Second merge: both agents edited App.tsx at the same place.
  await deux.getByRole('button', { name: 'Fusionner' }).click();
  await expect(deux.getByTestId('merge-conflicts')).toContainText('src/App.tsx');
  await expect(terminal(deux)).toContainText('[Multi-IDE] Conflit de fusion');
  await expect(terminal(deux)).toContainText('conflits résolus', { timeout: 30_000 });
  await expect(deux.getByTestId('merge-resolved')).toBeVisible({ timeout: 15_000 });
  await expect(deux.getByTestId('build-status')).toHaveAttribute('data-build', 'success', {
    timeout: 30_000,
  });

  await deux.getByRole('button', { name: 'Fusionner' }).click();
  await expect(deux.getByTestId('merge-resolved')).toBeHidden({ timeout: 30_000 });
  // The notice leaves with the merge commit, before the build check that lets main move.
  await expect
    .poll(() => git('-C', PROJECT, 'show', 'main:src/App.tsx'), { timeout: 30_000 })
    .toContain('<Counter />');
  const app = git('-C', PROJECT, 'show', 'main:src/App.tsx');
  expect(app).toContain('<TaskList />');
  expect(app).toContain('<Counter />');
  const plan = JSON.parse(git('-C', PROJECT, 'show', 'main:architecture.json')) as {
    nodes: { file: string }[];
  };
  expect(plan.nodes.map((n) => n.file).sort()).toEqual([
    'src/components/Counter.tsx',
    'src/components/TaskList.tsx',
  ]);

  // Push main to the remote.
  await page.getByTestId('repo-button').click();
  await repo.getByRole('button', { name: /^Pousser/ }).click();
  await expect(repo.getByTestId('push-success')).toBeVisible({ timeout: 30_000 });
  await expect(repo.getByRole('button', { name: 'Déjà à jour' })).toBeDisabled();
  expect(git('-C', REMOTE, 'rev-parse', 'main')).toBe(git('-C', PROJECT, 'rev-parse', 'main'));
});
