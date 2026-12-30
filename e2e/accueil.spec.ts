import { expect, test } from '@playwright/test';

test('the shortcut and the Polyagent logo return home without restarting the session', async ({
  page,
}) => {
  const mutations: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET' && request.url().includes('/api/accueil/reprendre')) {
      mutations.push(request.url());
    }
  });
  await page.goto('/?accueil');
  const resume = page.getByRole('button', { name: 'Revenir à la session en cours' });
  await expect(resume).toBeEnabled();
  await expect(page.getByText('Rien ne tourne encore.', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Démarrage guidé' })).toBeVisible();
  const logo = page.getByRole('heading', { name: 'Polyagent' }).locator('img');
  await expect(logo).toBeVisible();
  expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await resume.click();
  await expect(page).toHaveURL('/');
  const project = page.getByTestId('project-button');
  await expect(project).not.toHaveText('…');
  const name = await project.innerText();
  await page.getByRole('link', { name: 'Accueil Polyagent' }).click();
  await expect(resume).toBeEnabled();
  await resume.click();
  await expect(project).toHaveText(name);
  expect(mutations).toEqual([]);
});

test('the factory at the bottom moves under the pointer and covers no button (ADR-0093)', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/accueil', async (route) => {
    const response = await route.fetch();
    const recent = Array.from({ length: 8 }, (_, i) => `C:/atelier/projet-${i}`);
    await route.fulfill({ json: { ...(await response.json()), firstRun: false, recent } });
  });
  await page.goto('/?accueil');
  const factory = page.getByTestId('usine');
  const picture = () => factory.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  // The recent projects are folded, as the other ways to start.
  await expect(page.getByRole('button', { name: 'projet-7' })).toBeHidden();
  await page.getByText('Projets récents').click();
  // Under the content, even with a long list of projects.
  const last = await page.getByRole('button', { name: 'projet-7' }).boundingBox();
  const box = await factory.boundingBox();
  if (!last || !box) throw new Error('page incomplète');
  expect(box.y).toBeGreaterThanOrEqual(last.y + last.height);
  expect(await factory.evaluate((c) => c.scrollWidth <= document.body.clientWidth)).toBe(true);

  // With less motion asked, nothing moves alone; the pointer still moves the grains.
  await factory.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const still = await picture();
  await page.waitForTimeout(300);
  expect(await picture()).toBe(still);
  const shown = await factory.boundingBox();
  if (!shown) throw new Error('usine absente');
  await page.mouse.move(shown.x + 300, shown.y + shown.height - 90);
  await page.mouse.move(shown.x + 460, shown.y + shown.height - 60, { steps: 8 });
  await expect.poll(picture).not.toBe(still);
});

test('the factory plays only once asked, and never remembers it (ADR-0094)', async ({ page }) => {
  // Counts the notes played, without listening.
  await page.addInitScript(() => {
    const counter = window as unknown as { notes: number };
    counter.notes = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when) {
      counter.notes++;
      start.call(this, when);
    };
  });
  const notes = () => page.evaluate(() => (window as unknown as { notes: number }).notes);
  await page.goto('/?accueil');
  const button = page.getByRole('button', { name: 'Musique de l’usine' });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await page.waitForTimeout(1500);
  expect(await notes()).toBe(0);

  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(notes).toBeGreaterThan(3);

  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  const after = await notes();
  await page.waitForTimeout(1500);
  expect(await notes()).toBe(after);

  await button.click();
  await page.reload();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
});

test('a new installation finds the demo project under « Ouvrir un projet »', async ({ page }) => {
  // Nothing opened yet: the server then names the demo as its project.
  await page.route('**/api/settings', async (route) => {
    const response = await route.fetch();
    const settings = await response.json();
    await route.fulfill({
      json: {
        ...settings,
        recent: [],
        project: { ...settings.project, demo: true, path: undefined },
      },
    });
  });
  const opened: unknown[] = [];
  await page.route('**/api/project/open', async (route) => {
    opened.push(route.request().postDataJSON());
    await route.abort();
  });
  await page.goto('/?accueil');
  await page.getByTestId('accueil-ouvrir').click();
  await page.getByRole('button', { name: 'Projet de démo' }).click();
  await expect.poll(() => opened.length).toBe(1);
});
