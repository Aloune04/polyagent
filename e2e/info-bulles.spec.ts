import { expect, test } from '@playwright/test';
import { resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

for (const [locale, name, close, about] of [
  ['fr-FR', 'Aide', 'Fermer', 'comment l’utiliser'],
  ['en-US', 'Help', 'Close', 'how to use it'],
]) {
  test.describe(`browser in ${locale}`, () => {
    test.use({ locale });

    test('every icon says what it does, in the language of the page (ADR-0090)', async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, 'no hover with a finger');
      await page.goto('/');
      const tip = page.getByTestId('icon-tip');
      const help = page.getByTestId('help-button');
      await help.hover();
      await expect(tip).toBeVisible();
      await expect(tip).toContainText(name);
      await expect(tip).toContainText(about);
      await page.screenshot({ path: test.info().outputPath('info-bulle.png') });
      // Its own tooltip only, and the title comes back afterwards.
      await expect(help).not.toHaveAttribute('title');
      await help.click();
      await expect(tip).toBeHidden();
      await expect(help).toHaveAttribute('title', new RegExp(name));

      // Above a dialog, on a button that had no tooltip at all.
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: close, exact: true }).first().hover();
      await expect(tip).toHaveText(close);
      await page.screenshot({ path: test.info().outputPath('info-bulle-fenetre.png') });
      await page.keyboard.press('Escape');
      await expect(tip).toBeHidden();

      // Every icon of the page has a name to show.
      const mute = await page.locator('button:visible').evaluateAll((all) =>
        all
          .filter((b) => !/[\p{L}\p{N}]/u.test(b.textContent ?? ''))
          .filter((b) => !b.getAttribute('aria-label') && !b.getAttribute('title'))
          .map((b) => b.outerHTML.slice(0, 120)),
      );
      expect(mute).toEqual([]);
    });
  });
}
