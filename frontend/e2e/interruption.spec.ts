import { expect, test, type Page } from '@playwright/test';

/**
 * Scénario « interruption » : une mission en cours (celle du seed du mock)
 * est arrêtée depuis le panneau de missions (POST `/api/missions/{id}/stop`).
 * La mission sort de la liste des missions en cours et un événement
 * `mission` (statut `interrompue`) est diffusé.
 */
const API_PORT = Number(process.env.E2E_API_PORT ?? 8899);

async function resetMock(page: Page) {
  await page.request.post(`http://127.0.0.1:${API_PORT}/__test/reset`);
}

test('interrompt une mission en cours', async ({ page }) => {
  await resetMock(page);
  await page.goto('/');
  await expect(page.getByText('Connecté au backend')).toBeVisible();

  // Ouvre le panneau de missions via le bouton de bascule (1 mission en cours).
  const toggle = page.getByRole('button', { name: /Missions \(\d+\)/ });
  await expect(toggle).toBeVisible();
  await toggle.click();

  const form = page.locator('.mission-form');
  await expect(form).toBeVisible();

  // La mission live du mock est affichée avec son bouton d'arrêt.
  const row = form.locator(
    '.mission-row',
    { hasText: 'REFONTIQ Virtual Office 3D : Mettre à jour le CHANGELOG' },
  );
  await expect(row).toBeVisible();
  const stop = row.getByRole('button', { name: 'Arrêter' });

  // Arrêt de la mission (POST /api/missions/{id}/stop).
  await stop.click();

  // La mission quitte la liste des missions en cours.
  await expect(row).toHaveCount(0);

  // Notification de l'événement `mission` (statut interrompue).
  await expect(
    page.locator('.mission-notice', { hasText: 'Mission REFONTIQ Virtual Office 3D : interrompue' }),
  ).toBeVisible();
});
