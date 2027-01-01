import { expect, test, type Page } from '@playwright/test';

/**
 * Scénario « observation » : l'application charge l'environnement réel du
 * backend (ici le mock), affiche le tableau de bord, et la sélection d'un
 * département ouvre le panneau de détail de l'agent correspondant.
 */
const API_PORT = Number(process.env.E2E_API_PORT ?? 8899);

async function resetMock(page: Page) {
  await page.request.post(`http://127.0.0.1:${API_PORT}/__test/reset`);
}

test.describe('Observation de l\'environnement', () => {
  test.beforeEach(async ({ page }) => {
    await resetMock(page);
  });

  test('affiche la connexion et le tableau de bord initial', async ({ page }) => {
    await page.goto('/');

    // Connexion au backend (WebSocket ouvert par l'app après le chargement).
    await expect(page.getByText('Connecté au backend')).toBeVisible();

    // 2 agents découverts + 1 agent créé depuis la session observée.
    await expect(
      page.locator('.office-metric', { has: page.getByText('Agents', { exact: true }) }).locator('strong'),
    ).toHaveText('3');

    // La session « busy » se traduit par un agent actif.
    await expect(
      page.locator('.office-metric', { has: page.getByText('En activité', { exact: true }) }).locator('strong'),
    ).toHaveText('1');

    // La mission live du mock (statut `en_cours`) compte comme mission active.
    await expect(
      page.locator('.office-metric', { has: page.getByText('Missions actives', { exact: true }) }).locator('strong'),
    ).toHaveText('1');
  });

  test('sélectionner un département ouvre le panneau de détail de l\'agent', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Connecté au backend')).toBeVisible();

    // Le bouton de département n'ouvre le panneau de détail que si un agent
    // est affecté au département (ici « Développement logiciel » en a 2).
    await page.getByRole('button', { name: 'Ouvrir le département Développement logiciel' }).click();

    // Panneau de détail : nom d'affichage de l'agent et bouton de lancement de mission.
    await expect(page.locator('.office-detail-panel').getByRole('heading', { name: 'REFONTIQ Virtual Office 3D' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Lancer une mission pour REFONTIQ Virtual Office 3D' }),
    ).toBeVisible();
  });
});
