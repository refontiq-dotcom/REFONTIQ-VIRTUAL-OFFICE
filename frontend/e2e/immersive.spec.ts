import { expect, test } from '@playwright/test';

test.describe('Mode immersif FPS', () => {
  test('affiche le HUD dès l’activation du mode immersif', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Immersive', exact: true }).click();

    await expect(page.getByText('IMMERSIVE FPS')).toBeVisible();
    await expect(page.getByText('Cliquez dans la scène 3D pour activer le mode FPS.')).toBeVisible();
    await expect(page.getByText('Étage :')).toBeVisible();
    await expect(page.getByText('Hauteur caméra :')).toBeVisible();
  });

  test('change d’étage avec PageUp et PageDown sans verrouillage du pointeur', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Immersive', exact: true }).click();
    await expect(page.getByText('Étage :')).toBeVisible();

    await page.keyboard.press('PageUp');
    await expect(page.getByText('Étage 1', { exact: true })).toBeVisible();

    await page.keyboard.press('PageDown');
    await expect(page.getByText('RDC', { exact: true })).toBeVisible();

    // Les limites du bâtiment sont respectées.
    await page.keyboard.press('PageDown');
    await expect(page.getByText('RDC', { exact: true })).toBeVisible();
  });

  test('masque le HUD en quittant le mode immersif', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Immersive', exact: true }).click();
    await expect(page.getByText('IMMERSIVE FPS')).toBeVisible();

    await page.getByRole('button', { name: 'Isométrique', exact: true }).click();
    await expect(page.getByText('IMMERSIVE FPS')).toHaveCount(0);
  });
});
