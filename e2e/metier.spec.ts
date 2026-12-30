import { expect, test } from '@playwright/test';
import { resetServer, waitForProject } from './helpers';

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ request }) => resetServer(request));

test('only the business rules the person validated are shown, by team (ADR-0081)', async ({
  page,
}) => {
  const rule = (id: string, title: string, team: string, status: string) => ({
    id,
    title,
    team,
    status,
    source: 'RGPD, art. 5',
    sourced: true,
  });
  let decisions: object[] = [];
  await page.route('**/api/metier*', (route) => route.fulfill({ json: { decisions } }));
  await page.goto('/');
  const panel = page.getByTestId('preview-panel');
  const view = panel.getByTestId('metier');
  await panel.getByRole('button', { name: 'Métier' }).click();
  await expect(view).toContainText('Aucune règle métier actée');

  decisions = [
    rule('D-001', 'Garder les factures 10 ans', 'juridique', 'validée'),
    rule('D-002', 'Tout en bleu', 'design', 'à valider'),
    rule('D-003', 'Tutoyer', 'marketing', 'refusée'),
  ];
  await panel.getByRole('button', { name: 'Projet', exact: true }).click();
  await panel.getByRole('button', { name: 'Métier' }).click();
  await expect(view.getByTestId('metier-decision')).toHaveCount(1);
  await expect(view.getByRole('region', { name: 'Équipe juridique' })).toContainText(
    'Garder les factures 10 ans',
  );
  await expect(view).toContainText('Source : RGPD, art. 5');
  await expect(view.getByRole('button')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('metier.png') });
});
