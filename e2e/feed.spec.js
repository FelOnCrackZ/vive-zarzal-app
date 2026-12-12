import { expect, test } from '@playwright/test';
import { createPublication, newUser, signUpAndLogin } from './helpers.js';

test.describe('Portada y búsqueda', () => {
  test('la portada carga para una visita sin sesión', async ({ page }) => {
    await page.goto('/');

    await expect(
      page.getByRole('heading', { level: 1, name: /Cocina, comparte y descubre sabores/ })
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Crear una cuenta' })).toBeVisible();
    await expect(page.locator('.category-chip').first()).toBeVisible();
  });

  test('busca una publicación por su título y limpia la búsqueda', async ({
    page,
  }) => {
    await signUpAndLogin(page, newUser('busca'));

    // Palabra única para que el resultado sea exactamente esta publicación.
    const unique = `Zarzaleño${Date.now()}`;
    const publication = await createPublication(page, {
      title: `Sancocho ${unique}`,
    });

    await page.goto('/');
    await page.locator('input[name="q"]').fill(unique);
    await page.getByRole('button', { name: 'Buscar' }).click();

    await expect(page).toHaveURL(/[?&]q=/);
    await expect(
      page.getByRole('heading', { name: new RegExp(`Resultados para "${unique}"`) })
    ).toBeVisible();
    await expect(page.getByText(publication.title).first()).toBeVisible();

    await page.getByRole('link', { name: 'Limpiar' }).click();
    await expect(
      page.getByRole('heading', { name: 'Publicaciones recientes' })
    ).toBeVisible();
  });

  test('avisa cuando la búsqueda no tiene resultados', async ({ page }) => {
    await page.goto('/');
    await page.locator('input[name="q"]').fill('zzz-no-existe-e2e-987654');
    await page.getByRole('button', { name: 'Buscar' }).click();

    await expect(
      page.getByText('No encontramos publicaciones que coincidan')
    ).toBeVisible();
  });

  test('una categoría lista sus publicaciones', async ({ page }) => {
    await page.goto('/');
    await page.locator('.category-chip').first().click();

    await expect(page).toHaveURL(/\/categories\/[a-z0-9-]+/);
    await expect(page.locator('.alert-error')).toHaveCount(0);
  });
});
