import { expect, test } from '@playwright/test';

/**
 * Scénario « reconnexion » : la rupture du flux WebSocket fait passer
 * l'application en « Déconnecté », puis la reconnexion automatique
 * (retry de 3 s de l'app) restaure le « Connecté au backend ».
 *
 * La rupture est provoquée depuis le mock : POST `/__test/drop-ws` coupe
 * toutes les connexions WebSocket côté serveur.
 */
const API_PORT = Number(process.env.E2E_API_PORT ?? 8899);

test('reconnecte au flux d\'événements après une rupture', async ({ page }) => {
  await page.goto('/');

  // Connexion initiale établie.
  await expect(page.getByText('Connecté au backend')).toBeVisible();

  // Rupture du flux WebSocket (mock).
  await page.request.post(`http://127.0.0.1:${API_PORT}/__test/drop-ws`);
  await expect(page.getByText('Déconnecté')).toBeVisible();

  // Reconnexion automatique de l'application : le statut revient à « Connecté ».
  // La reconnexion peut inclure le délai du serveur CI et le délai de retry.
  // On attend l'état réellement affiché, avec une marge pour les runners lents.
  await expect(page.getByText('Connecté au backend')).toBeVisible({ timeout: 45_000 });
});
