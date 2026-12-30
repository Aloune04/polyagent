import { expect, test } from '@playwright/test';
import { createAgent, resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('a file edited in the Monaco editor is saved into the agent branch and built', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await createAgent(page, 'Main', 'Édition à la main', 'shell');
  const agent = page.locator('[data-agent="main"]');
  await expect(agent.getByTestId('build-status')).toHaveAttribute('data-build', 'success', {
    timeout: 30_000,
  });

  const panel = page.getByTestId('preview-panel');
  await panel.locator('[data-testid="schema-node"][data-file="src/App.tsx"]').click();
  const fileView = panel.getByTestId('file-view');
  const editor = fileView.locator('.monaco-editor');
  await expect(editor).toContainText('Projet de démo');
  await expect(fileView.getByRole('button', { name: 'Enregistré' })).toBeDisabled();

  // Type a change at the end of the file, then save with Ctrl+S.
  // On a line: a click below the last line does not give the editor the focus.
  await editor.locator('.view-line').first().click();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText('// modifié dans l’IDE');
  await expect(fileView.getByRole('button', { name: 'Enregistrer' })).toBeEnabled();
  await page.keyboard.press('Control+S');
  await expect(fileView.getByRole('button', { name: 'Enregistré' })).toBeDisabled();

  const saved = (await (await request.get('/api/agents/main/file?path=src/App.tsx')).json()) as {
    content: string;
  };
  expect(saved.content).toContain('// modifié dans l’IDE');
  await expect(agent.getByRole('button', { name: /Diff et commit/ })).toContainText('1');
  await expect(agent.getByTestId('build-status')).toHaveAttribute('data-build', 'success', {
    timeout: 30_000,
  });
});
