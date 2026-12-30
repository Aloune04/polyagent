import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

/**
 * The command of an agent made without AI: a plain shell. Leaving the command out starts the first
 * AI of « Mes IA », a real one on a PC that has it, with real tokens.
 */
export const NO_AI = '';

/**
 * Removes every agent, terminal, plan and board card so each test starts from a clean server, with only
 * the active project open.
 */
export async function resetServer(request: APIRequestContext) {
  const projects = (await (await request.get('/api/projects')).json()) as {
    id: string;
    active: boolean;
  }[];
  // A test may leave the Direction tab in front: the next one works in the demo project.
  const front = projects.find((p) => p.active);
  const other = projects.find((p) => p.id !== 'direction');
  if (front?.id === 'direction' && other) {
    await request.post(`/api/projects/${other.id}/activate`);
    front.active = false;
    other.active = true;
  }
  for (const p of projects) if (!p.active) await request.delete(`/api/projects/${p.id}`);
  const agents = (await (await request.get('/api/agents')).json()) as { id: string }[];
  for (const a of agents) await request.delete(`/api/agents/${a.id}`);
  const terminals = (await (await request.get('/api/terminals')).json()) as { id: string }[];
  for (const t of terminals) await request.delete(`/api/terminals/${t.id}`);
  await request.delete('/api/plan');
  // The agile board (ADR-0050): its cards are abandoned, its sprint closed.
  const board = (await (await request.get('/api/tableau')).json()) as {
    cards: { id: string }[];
    sprints: { id: string; closedAt?: number }[];
  };
  for (const c of board.cards) await request.post(`/api/tableau/cartes/${c.id}/abandonner`);
  // The cutting proposed as a draft (ADR-0057), if any.
  await request.delete('/api/tableau/decoupage');
  for (const s of board.sprints.filter((x) => !x.closedAt)) {
    await request.post(`/api/tableau/sprints/${s.id}/clore`);
  }
}

/** Waits until the demo project is created and its dependencies are installed. */
export async function waitForProject(request: APIRequestContext) {
  await expect
    .poll(
      async () => ((await (await request.get('/api/project')).json()) as { status: string }).status,
      {
        timeout: 150_000,
        intervals: [1000],
      },
    )
    .toBe('ready');
}

export async function typeInto(pane: Locator, text: string) {
  await pane.locator('.xterm').click();
  await pane.page().keyboard.type(text);
  await pane.page().keyboard.press('Enter');
}

export async function createAgent(
  page: Page,
  name: string,
  task: string,
  scenario: string,
  options: { command?: string } = {},
) {
  await page.getByRole('button', { name: '+ Nouvel agent' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouvel agent' });
  await dialog.getByLabel('Nom').fill(name);
  await dialog.getByLabel('Tâche').fill(task);
  await dialog.getByLabel('IA lancée dans le terminal').selectOption(scenario);
  if (options.command) await dialog.getByLabel('Commande', { exact: true }).fill(options.command);
  await dialog.getByRole('button', { name: "Créer l'agent" }).click();
  await expect(dialog).toBeHidden();
  return page.locator(`[data-testid="agent-pane"]`, { hasText: name });
}
