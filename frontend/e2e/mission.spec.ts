import { expect, test, type Page } from '@playwright/test';

/**
 * Scénario « lancement de mission » : depuis le panneau de détail d'un agent
 * 3D, on ouvre le formulaire de mission pré-rempli, on choisit un projet,
 * on saisit une instruction et on lance la mission (POST `/api/missions`).
 * Le panneau affiche ensuite la mission en cours et sa ligne d'arrêt.
 */
const API_PORT = Number(process.env.E2E_API_PORT ?? 8899);

async function resetMock(page: Page) {
  await page.request.post(`http://127.0.0.1:${API_PORT}/__test/reset`);
}

test('lance une mission depuis la scène 3D', async ({ page }) => {
  await resetMock(page);
  await page.goto('/');
  await expect(page.getByText('Connecté au backend')).toBeVisible();

  // 1. Sélection du département depuis la barre latérale : l'agent est choisi.
  await page.getByRole('button', { name: 'Ouvrir le département Développement logiciel' }).click();
  await expect(
    page.getByRole('button', { name: 'Lancer une mission pour REFONTIQ Virtual Office 3D' }),
  ).toBeVisible();

  // 2. Ouverture du formulaire de mission (département pré-sélectionné).
  await page.getByRole('button', { name: 'Lancer une mission pour REFONTIQ Virtual Office 3D' }).click();
  const panel = page.locator('.mission-form');
  await expect(panel).toBeVisible();

  // Le département est pré-rempli avec celui de l'agent sélectionné.
  await expect(panel.locator('select').nth(1)).toHaveValue('Développement logiciel');

  // Le bouton reste désactivé tant que projet et instruction ne sont pas renseignés.
  const launch = panel.getByRole('button', { name: 'Lancer la mission' });
  await expect(launch).toBeDisabled();

  // 3. Choix du projet et saisie de l'instruction.
  await panel.locator('select').nth(0).selectOption('CivicSignal');
  await panel.locator('textarea').fill('Corriger le build de production');
  await expect(launch).toBeEnabled();

  // 4. Lancement : le mock crée la mission et la diffuse par WebSocket ;
  //    le panneau l'affiche dans la liste des missions en cours.
  const creationResponse = page.waitForResponse((response) =>
    response.url().endsWith('/api/missions') && response.request().method() === 'POST',
  );
  await launch.click();
  expect((await creationResponse).ok()).toBeTruthy();

  // L'événement WebSocket est transitoire : le vérifier avant les autres assertions.
  await expect(page.locator('.mission-notice')).toContainText('Mission CivicSignal : en cours');

  // Vérifier le contenu visible plutôt qu'une classe CSS interne au composant.
  await expect(panel.getByText('CivicSignal : Corriger le build de production', { exact: true })).toBeVisible();

  // L'identité de l'avatar est conservée de la fiche jusqu'à la mission créée.
  const missions = await page.request.get(`http://127.0.0.1:${API_PORT}/api/missions`);
  const payload = await missions.json();
  expect(payload.live[0].agentId).toBe('agent-claude-dev');
  await expect(page.getByText('Read', { exact: true })).toBeVisible();
});
