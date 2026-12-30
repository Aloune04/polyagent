import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { NO_AI, resetServer, waitForProject } from './helpers';

// Same values as playwright.config.ts (MULTI_IDE_FOLDER, MULTI_IDE_GITHUB_API).
const FOLDER = path.resolve('.workspaces/e2e-projets');
const GITHUB_PORT = 4180;
const TOKEN = 'github_pat_e2e_0123456789_wxyz';

let github: http.Server;

test.beforeAll(async () => {
  // A repository without web app, to open from the settings.
  const repo = path.join(FOLDER, 'notes-e2e');
  fs.rmSync(repo, { recursive: true, force: true });
  // Its agents from a previous run would come back without their worktrees.
  fs.rmSync(path.resolve('.workspaces/e2e/depots/notes-e2e'), { recursive: true, force: true });
  fs.mkdirSync(repo, { recursive: true });
  fs.writeFileSync(path.join(repo, 'README.md'), '# Notes\n');
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo });
  git('init', '-b', 'main');
  git('add', '.');
  git('-c', 'user.name=E2E', '-c', 'user.email=e2e@localhost', 'commit', '-m', 'Notes');

  // A fake GitHub API, also standing for OpenLegi: accepts TOKEN only.
  github = http.createServer((req, res) => {
    const ok = req.headers.authorization === `Bearer ${TOKEN}`;
    res.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json' });
    res.end(ok && req.url === '/user' ? '{"login":"e2e-user"}' : ok ? '[]' : '{}');
  });
  await new Promise<void>((r) => github.listen(GITHUB_PORT, '127.0.0.1', r));
});

test.afterAll(() => github?.close());

test.beforeEach(async ({ request }) => {
  await request.post('/api/project/open', { data: {} });
  await waitForProject(request);
  await resetServer(request);
});

test('the GitHub token is checked, saved and never shown in full', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByRole('tab', { name: 'GitHub' }).click();
  await dialog.getByLabel('Jeton d’accès GitHub').fill('github_pat_faux_jeton_1234');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog.getByText('GitHub refuse ce jeton')).toBeVisible();

  await dialog.getByLabel('Jeton d’accès GitHub').fill(TOKEN);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog.getByTestId('github-status')).toContainText('…wxyz');
  await expect(dialog.getByTestId('github-status')).toContainText('e2e-user');
  expect(await page.content()).not.toContain(TOKEN);

  page.once('dialog', (d) => d.accept());
  await dialog.getByRole('button', { name: 'Supprimer le jeton' }).click();
  await expect(dialog.getByTestId('github-status')).toHaveText('Aucun jeton enregistré.');
});

test('the OpenLegi token of the legal team: checked, saved, shown on its roles', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByRole('tab', { name: 'OpenLegi' }).click();
  await dialog.getByLabel('Jeton OpenLegi').fill('faux-jeton-openlegi');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog.getByText('OpenLegi refuse ce jeton')).toBeVisible();
  await dialog.getByLabel('Jeton OpenLegi').fill(TOKEN);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog.getByTestId('openlegi-status')).toContainText('…wxyz');
  expect(await page.content()).not.toContain(TOKEN);
  await page.keyboard.press('Escape');

  // The DPO reads Légifrance and EUR-Lex.
  await page.getByRole('button', { name: '+ Nouvel agent' }).click();
  const create = page.getByRole('dialog', { name: 'Nouvel agent' });
  await create.getByLabel('Rôle').selectOption('dpo');
  await expect(create.getByTestId('role-openlegi')).toHaveText(
    'Sources OpenLegi : Légifrance, EUR-Lex.',
  );
  await create.getByRole('button', { name: 'Annuler' }).click();

  // Without a token, the dialog says so.
  await page.getByTestId('settings-button').click();
  await dialog.getByRole('tab', { name: 'OpenLegi' }).click();
  page.once('dialog', (d) => d.accept());
  await dialog.getByRole('button', { name: 'Supprimer le jeton' }).click();
  await expect(dialog.getByTestId('openlegi-status')).toHaveText('Aucun jeton enregistré.');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '+ Nouvel agent' }).click();
  await create.getByLabel('Rôle').selectOption('juriste-ia');
  await expect(create.getByTestId('role-openlegi')).toContainText('Aucun jeton OpenLegi');
});

test('opens a repository from the settings, then goes back to the demo', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByLabel('Dossier', { exact: true }).fill(FOLDER);
  await dialog.getByRole('button', { name: 'Aller' }).click();
  await dialog.getByRole('option', { name: /notes-e2e/ }).click();
  await dialog.getByRole('button', { name: 'Ouvrir notes-e2e' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('project-button')).toHaveText('notes-e2e');
  await waitForProject(request);

  // No web app: no build, no preview, the agent still gets its branch.
  const created = await request.post('/api/agents', {
    data: { name: 'Rédacteur', command: NO_AI, wait: false },
  });
  expect(created.ok()).toBe(true);
  const pane = page.locator('[data-testid="agent-pane"]', { hasText: 'Rédacteur' });
  await expect(pane.getByTestId('build-status')).toHaveText('Sans build');
  await expect(page.getByTestId('no-web-app')).toBeVisible();
  await expect(page.getByTestId('creation-progress')).toContainText('Rédacteur');

  page.once('dialog', (d) => d.accept());
  await page.getByTestId('project-button').click();
  await dialog.getByRole('button', { name: 'Projet de démo' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('project-button')).toHaveText('Projet de démo');
  await waitForProject(request);
  await expect(page.locator('[data-testid="agent-pane"]')).toHaveCount(0);
});

test('opens a second project in a tab: each keeps its agents, a tab closes', async ({
  page,
  request,
}) => {
  await page.goto('/');
  const tabs = page.getByTestId('project-tabs');
  await expect(tabs.getByRole('tab')).toHaveText(['Projet de démo']);
  await page.getByTestId('add-project').click();
  const dialog = page.getByRole('dialog', { name: 'Ouvrir un autre projet' });
  await dialog.getByLabel('Dossier', { exact: true }).fill(FOLDER);
  await dialog.getByRole('button', { name: 'Aller' }).click();
  await dialog.getByRole('option', { name: /notes-e2e/ }).click();
  await dialog.getByRole('button', { name: 'Ouvrir notes-e2e' }).click();
  await expect(dialog).toBeHidden();
  await expect(tabs.getByRole('tab')).toHaveText(['Projet de démo', 'notes-e2e']);
  await expect(tabs.getByRole('tab', { name: 'notes-e2e' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByTestId('project-button')).toHaveText('notes-e2e');
  await waitForProject(request);

  // A new project, without teams nor Jira: to prepare (ADR-0057), until set aside.
  const banner = page.getByTestId('setup-banner');
  await expect(banner).toContainText('Projet à préparer');
  await banner.getByTestId('setup-skip').click();
  await expect(banner).toBeHidden();
  const headersSetup = { 'x-polyagent-projet': 'notes-e2e' };
  const setup = await (
    await request.get('/api/project/preparer', { headers: headersSetup })
  ).json();
  expect(setup).toMatchObject({ toPrepare: false, teamsChosen: false });

  // An agent of notes-e2e, created for that project by name (the one of the test before goes).
  const headers = { 'x-polyagent-projet': 'notes-e2e' };
  const before = (await (await request.get('/api/agents', { headers })).json()) as { id: string }[];
  for (const a of before) await request.delete(`/api/agents/${a.id}`, { headers });
  const created = await request.post('/api/agents', {
    data: { name: 'Rédacteur', command: NO_AI, wait: false },
    headers,
  });
  expect(created.ok()).toBe(true);
  const panes = page.locator('[data-testid="agent-pane"]');
  await expect(panes).toHaveText([/Rédacteur/]);
  await page.screenshot({ path: 'test-results/captures/onglets-projets.png' });

  // The demo has none; back in notes-e2e, the agent is still there.
  await tabs.getByRole('tab', { name: 'Projet de démo' }).click();
  await expect(page.getByTestId('project-button')).toHaveText('Projet de démo');
  await expect(panes).toHaveCount(0);
  await tabs.getByRole('tab', { name: 'notes-e2e' }).click();
  await expect(panes).toHaveText([/Rédacteur/]);

  page.once('dialog', (d) => d.accept());
  await tabs.getByRole('button', { name: 'Fermer notes-e2e' }).click();
  await expect(tabs.getByRole('tab')).toHaveText(['Projet de démo']);
  await expect(page.getByTestId('project-button')).toHaveText('Projet de démo');
  await expect(panes).toHaveCount(0);
});

test('the Direction tab: opened first, its directeur takes the place of the chef de projet', async ({
  page,
  request,
}) => {
  // Without the directeur of a previous run, which would come back with its tab.
  await request.post('/api/direction');
  const headers = { 'x-polyagent-projet': 'direction' };
  await expect
    .poll(
      async () =>
        ((await (await request.get('/api/project', { headers })).json()) as { status: string })
          .status,
    )
    .toBe('ready');
  const before = (await (await request.get('/api/agents', { headers })).json()) as { id: string }[];
  for (const a of before) await request.delete(`/api/agents/${a.id}`, { headers });
  await request.delete('/api/projects/direction');

  await page.goto('/');
  const tabs = page.getByTestId('project-tabs');
  await page.getByTestId('open-direction').click();
  await expect(tabs.getByRole('tab')).toHaveText(['Direction', 'Projet de démo']);
  await expect(tabs.getByRole('tab', { name: 'Direction' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByTestId('open-direction')).toBeHidden();
  await expect(page.getByTestId('project-button')).toHaveText('Direction');

  await page.getByRole('button', { name: 'Directeur' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouvel agent' });
  await expect(dialog.getByLabel('Rôle')).toHaveValue('directeur');
  await expect(dialog.getByLabel('Rôle').locator('option')).toHaveText([
    /Aucun/,
    // The study of an idea (ADR-0059) is written in the Direction tab.
    'Chef de projet (études)',
    'Critique (idées)',
    'Directeur financier',
    'Directeur',
    'Guide Polyagent',
    'Innovation (idées)',
    'Responsable des compétences',
  ]);
  await dialog.getByLabel('Nom').fill('Dir');
  await dialog.getByLabel('IA lancée dans le terminal').selectOption('shell');
  await dialog.getByRole('button', { name: "Créer l'agent" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-testid="agent-pane"]')).toHaveText([/Dir/]);
  await page.screenshot({ path: 'test-results/captures/onglet-direction.png' });

  // Beside it, the responsable des compétences.
  await page.getByTestId('competences-button').click();
  await expect(dialog.getByLabel('Rôle')).toHaveValue('responsable-competences');
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await page.getByTestId('costs-button').click();
  await expect(dialog.getByLabel('Rôle')).toHaveValue('directeur-financier');
  await dialog.getByRole('button', { name: 'Annuler' }).click();

  // One line per project says what its chef de projet does; a click leads to the project.
  await expect(page.getByTestId('chefs-row')).toHaveText([
    /Projet de démo\s*pas de chef de projet/,
  ]);
  await page.getByTestId('chefs-row').click();
  await expect(tabs.getByRole('tab', { name: 'Projet de démo' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByTestId('chefs-board')).toBeHidden();

  // The projects have no directeur role.
  await expect(page.getByRole('button', { name: 'Chef de projet' })).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await tabs.getByRole('button', { name: 'Fermer Direction' }).click();
  await expect(tabs.getByRole('tab')).toHaveText(['Projet de démo']);
});

test('the Compétences page: compare a proposed role sheet, apply it, go back', async ({
  page,
  request,
}) => {
  // From the shipped sheet, whatever a previous run left.
  const sheets = async () =>
    (await (await request.get('/api/competences')).json()) as {
      roles: { role: string; active: number }[];
    };
  const active = (await sheets()).roles.find((r) => r.role === 'relecteur')!.active;
  if (active > 0) await request.post('/api/competences/relecteur/0/revenir');
  const shipped = (await (await request.get('/api/competences/relecteur/0')).json()) as {
    text: string;
  };
  const line = `Relis aussi les messages de commit (essai ${Date.now()}).`;
  const proposed = await request.post('/api/competences/propositions', {
    data: {
      role: 'relecteur',
      text: `${shipped.text.trimEnd()}\n\n${line}\n`,
      reason: 'Essai e2e',
    },
  });
  expect(proposed.ok()).toBe(true);
  const { version } = (await proposed.json()) as { version: number };

  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByRole('tab', { name: 'Compétences' }).click();
  const role = dialog.locator('li[data-role="relecteur"]');
  const proposal = role.locator(`li[data-version="${version}"]`);
  await expect(proposal).toHaveAttribute('data-status', 'proposee');
  await expect(proposal).toContainText('Essai e2e');
  await proposal.getByRole('button', { name: 'Comparer' }).click();
  await expect(proposal.getByTestId('sheet-diff')).toContainText(`+${line}`);
  await page.screenshot({ path: 'test-results/captures/competences.png' });

  // Without a banc d'essai, applied only knowingly.
  await expect(proposal.getByTestId('sheet-bench')).toContainText('pas encore lancé');
  await expect(proposal.getByTestId('sheet-apply')).toHaveText('Appliquer sans essai');
  page.once('dialog', (d) => d.accept());
  await proposal.getByTestId('sheet-apply').click();
  await expect(proposal).toHaveAttribute('data-status', 'active');
  await expect(role).toContainText(`version ${version} en usage`);
  await role.getByTestId('sheet-revert').click();
  await expect(proposal).toHaveAttribute('data-status', 'retiree');
  await expect(role).toContainText('fiche d’origine en usage');
});

test('the Coûts page: the tokens of the agents and the daily budget', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByRole('tab', { name: 'Coûts' }).click();
  const costs = dialog.getByTestId('costs-settings');
  await expect(costs.getByTestId('costs-today')).toContainText('Aujourd’hui');
  const budget = costs.getByLabel('Budget du jour (millions de jetons pondérés)');
  await budget.fill('5');
  await costs.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(costs.getByTestId('costs-message')).toHaveText('Budget du jour : 5 M');
  await expect(costs.getByTestId('costs-today')).toContainText('sur 5 M (0 %)');
  await page.screenshot({ path: 'test-results/captures/couts.png' });
  await budget.fill('');
  // The page reads the costs again every 15 s: the field just cleared stays empty.
  await page.waitForResponse((r) => r.url().endsWith('/api/couts') && r.ok(), { timeout: 20_000 });
  await page.waitForTimeout(200);
  await expect(budget).toHaveValue('');
  await costs.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(costs.getByTestId('costs-message')).toHaveText('Plus de budget');
  await expect(costs.getByTestId('costs-today')).toContainText('sans budget');
});

test('a click beside the new agent dialog keeps it and what was typed', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Nouvel agent' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouvel agent' });
  await dialog.getByLabel('Nom').fill('Agent du soir');
  await dialog.getByLabel('Tâche').fill('Ajouter la page Contact');
  await page.mouse.click(5, 890);
  await expect(dialog).toBeVisible();

  // Closed by Échap, the draft comes back; « Annuler » throws it away.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: '+ Nouvel agent' }).click();
  await expect(dialog.getByLabel('Tâche')).toHaveValue('Ajouter la page Contact');
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('button', { name: '+ Nouvel agent' }).click();
  await expect(dialog.getByLabel('Nom')).toHaveValue('');
});

test('the tools of the roles: free MCP servers and the plugins to install', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByRole('tab', { name: 'Outils' }).click();
  const tools = dialog.getByTestId('tools-settings');
  const playwright = tools.locator('[data-tool="playwright"]');
  await expect(playwright).toContainText('Playwright');
  await expect(playwright).toContainText('Développeur front');
  await expect(tools.locator('[data-tool="context7"]')).toContainText('En ligne');
  await expect(tools.locator('[data-plugin="code-review"]')).toContainText(
    'claude plugin install code-review@claude-plugins-official',
  );
});

test('the guide answers in the Aide page, from the Direction tab opened behind', async ({
  page,
  request,
}) => {
  // A stand-in for Claude Code, which the e2e machine does not have: the guide's first words
  // (`#` leaves out the model added to the command).
  const created = await request.post('/api/guide', {
    data: {
      command:
        'echo "Je suis le guide de Polyagent : je lis la documentation et l\'état de vos onglets, et je ne modifie rien. Votre question ?" #',
    },
  });
  expect(created.ok()).toBe(true);
  const { project, agent } = (await created.json()) as { project: string; agent: { id: string } };

  await page.goto('/');
  await page.getByTestId('help-button').click();
  const help = page.getByRole('dialog', { name: 'Aide' });
  await help.getByTestId('guide-button').click();
  const panel = help.getByTestId('guide-panel');
  await expect(panel).toContainText('Guide : posez votre question');
  await expect(panel.locator('.xterm-rows')).toContainText('je ne modifie rien');
  // The tab in front stays the project; the Direction tab is open behind it.
  const tabs = page.getByTestId('project-tabs');
  await expect(tabs.getByRole('tab', { name: 'Direction' })).toHaveAttribute(
    'aria-selected',
    'false',
  );
  await page.screenshot({ path: 'test-results/captures/guide.png' });

  await panel.getByRole('button', { name: 'Masquer le guide' }).click();
  await expect(help.getByTestId('guide-button')).toBeVisible();
  await request.delete(`/api/agents/${agent.id}`, { headers: { 'x-polyagent-projet': project } });
});

test('the grid of models by difficulty, folded under « Avancé » (ADR-0069)', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByRole('tab', { name: 'IA', exact: true }).click();
  // The former screens are gone: IA by role, providers.
  await expect(dialog.getByText('Avancé : imposer une IA à un rôle')).toHaveCount(0);
  await expect(dialog.getByTestId('provider-deepseek')).toHaveCount(0);
  const grid = dialog.getByTestId('difficulty-grid');
  await grid.getByText('Avancé : modèle par difficulté').click();
  try {
    await grid.getByTestId('difficulty-1').selectOption({ label: 'Autre…' });
    await grid.getByLabel('Nom exact').fill('claude-haiku-e2e');
    await grid.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(grid).toContainText('Enregistré.');
    expect((await (await request.get('/api/settings/difficulte')).json())[1]).toBe(
      'claude-haiku-e2e',
    );
  } finally {
    await request.put('/api/settings/difficulte', { data: { 1: '' } });
  }
});

test('« Mes IA »: an AI added with its key, never shown back, then removed (ADR-0069)', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByRole('tab', { name: 'IA', exact: true }).click();
  const mine = dialog.getByTestId('my-ais');
  await mine.getByRole('button', { name: 'Ajouter une IA' }).click();
  const form = mine.getByTestId('my-ai-add');
  await form.getByLabel('IA', { exact: true }).selectOption('deepseek');
  await form.getByLabel('Clé API').fill('sk-deepseek-cle-12345678');
  await form.getByRole('button', { name: 'Ajouter' }).click();
  const row = mine.getByTestId('my-ai-deepseek');
  await expect(row).toContainText('clé …5678');
  // The key never comes back: neither in the page nor from the API.
  await expect(page.locator('body')).not.toContainText('sk-deepseek-cle');
  expect(await (await request.get('/api/ia')).text()).not.toContain('sk-deepseek-cle');
  page.once('dialog', (d) => void d.accept());
  await row.getByRole('button', { name: 'Retirer' }).click();
  await expect(row).toHaveCount(0);
});

test('models are chosen in lists read from the AIs, with « Autre… » for any name', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByRole('tab', { name: 'IA', exact: true }).click();
  const models = dialog.getByTestId('models-list');
  await expect(models).toContainText('Claude Code : 3 modèles');
  await expect(models.getByRole('button', { name: 'Actualiser' })).toBeEnabled();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: '+ Nouvel agent' }).click();
  const create = page.getByRole('dialog', { name: 'Nouvel agent' });
  await create.getByLabel('IA lancée dans le terminal').selectOption('claude');
  const model = create.getByTestId('new-agent-model');
  await model.selectOption('sonnet');
  await expect(model).toHaveValue('sonnet');
  // A name the AI does not announce yet: typed after « Autre… ».
  await model.selectOption({ label: 'Autre…' });
  await create.getByLabel('Nom exact').fill('claude-opus-6');
  await expect(create.getByLabel('Nom exact')).toHaveValue('claude-opus-6');
  await page.keyboard.press('Escape');
});

test.afterEach(async ({ request }) => {
  // Back to the browser's voice, without key: the voice tests that follow expect that.
  await request.put('/api/settings/voix', { data: { openaiKey: '', engine: 'navigateur' } });
});

test('the voice is chosen in the settings: OpenAI needs a key, which is never shown back', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const dialog = page.getByRole('dialog', { name: 'Réglages' });
  await dialog.getByRole('tab', { name: 'Voix' }).click();

  // The browser reads aloud; no voice service and no key: the other two cannot be chosen yet.
  await expect(dialog.getByTestId('voice-engine-navigateur')).toBeChecked();
  await expect(dialog.getByTestId('voice-engine-piper')).toBeDisabled();
  await expect(dialog.getByTestId('voice-engine-openai')).toBeDisabled();
  await expect(dialog.getByTestId('openai-status')).toHaveText('Aucune clé OpenAI enregistrée.');
  // Who listens (ADR-0070): the browser; Whisper needs the voice service or a key.
  await expect(dialog.getByTestId('listen-engine-navigateur')).toBeChecked();
  await expect(dialog.getByTestId('listen-engine-local')).toBeDisabled();
  await expect(dialog.getByTestId('listen-engine-openai')).toBeDisabled();

  await dialog.getByTestId('openai-key').fill('sk-faux-cle-openai-abcd');
  await dialog.getByRole('button', { name: 'Enregistrer la clé' }).click();
  await expect(dialog.getByTestId('openai-status')).toContainText('…abcd');
  await expect(dialog.getByTestId('voice-engine-openai')).toBeEnabled();
  await expect(dialog).not.toContainText('sk-faux-cle-openai-abcd');

  // Chosen, it is the voice of the server that reads aloud; removing the key puts the browser back.
  // The radio follows the server's answer: click, then wait for it to be checked (check() would
  // look at once and find it unchanged).
  await dialog.getByTestId('voice-engine-openai').click();
  await expect(dialog.getByTestId('voice-engine-openai')).toBeChecked();
  await dialog.getByTestId('listen-engine-openai').click();
  await expect(dialog.getByTestId('listen-engine-openai')).toBeChecked();
  expect(await (await request.get('/api/voice/status')).json()).toEqual({
    speech: true,
    engine: 'openai',
    listen: 'openai',
  });
  page.once('dialog', (d) => void d.accept());
  await dialog.getByRole('button', { name: 'Supprimer la clé' }).click();
  await expect(dialog.getByTestId('voice-engine-navigateur')).toBeChecked();
  await expect(dialog.getByTestId('listen-engine-navigateur')).toBeChecked();
  expect(await (await request.get('/api/voice/status')).json()).toEqual({
    speech: false,
    engine: 'navigateur',
    listen: 'navigateur',
  });
});
