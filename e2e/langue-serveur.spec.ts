import { expect, test } from '@playwright/test';

// What the server says reaches an English page in English (ADR-0086).
test.use({ locale: 'en-GB' });

test('the roles, the errors and the voice of the server are in English', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('autonomy-button').click();
  await page.getByTestId('autonomy-toggle').click();
  await expect(
    page.getByText('A director is needed: create it in the Direction tab'),
  ).toBeVisible();
  // The refusal is told in the window, which stays open (ADR-0089).
  await page.keyboard.press('Escape');

  const said = await page.evaluate(async () => {
    const res = await fetch('/api/voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-polyagent-langue': 'en' },
      body: JSON.stringify({ text: 'Merge agent nine' }),
    });
    return (await res.json()) as { reply: string };
  });
  // The server itself still speaks French: the page translates.
  expect(said.reply).toMatch(/aucun agent|pas d’agent 9/);

  await page.getByRole('button', { name: '+ New agent' }).click();
  await expect(page.getByRole('dialog')).toContainText('Dev team');
  await expect(page.getByRole('dialog')).toContainText('Tester');
  await page.screenshot({ path: test.info().outputPath('new-agent.png') });
});
