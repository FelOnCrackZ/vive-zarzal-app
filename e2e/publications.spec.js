import { expect, test } from '@playwright/test';
import {
  createPublication,
  newUser,
  signUpAndLogin,
  successAlert,
} from './helpers.js';

test.describe('Publicaciones', () => {
  test.beforeEach(async ({ page }) => {
    await signUpAndLogin(page, newUser('autor'));
  });

  test('publica un plato y aparece en la portada', async ({ page }) => {
    const publication = await createPublication(page, {
      title: `Sancocho e2e ${Date.now()}`,
    });

    await expect(successAlert(page, 'Publicación creada.')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: publication.title })
    ).toBeVisible();
    await expect(page.locator('.badge-type')).toHaveText('Plato');
    await expect(page.getByText(publication.description)).toBeVisible();

    await page.goto('/');
    await expect(page.getByText(publication.title).first()).toBeVisible();
  });

  test('publica una receta con ingredientes y preparación', async ({ page }) => {
    await page.goto('/publications/new');

    // Los campos de receta solo aparecen al elegir el tipo "Receta".
    await expect(page.locator('#recipe-fields')).toBeHidden();
    await page.locator('#type').selectOption('recipe');
    await expect(page.locator('#recipe-fields')).toBeVisible();

    const publication = await createPublication(page, {
      type: 'recipe',
      title: `Arroz con coco e2e ${Date.now()}`,
    });

    await expect(page.locator('.badge-type')).toHaveText('Receta');
    await expect(page.getByRole('heading', { name: 'Ingredientes' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Preparación' })).toBeVisible();
    await expect(page.locator('.recipe-column').first()).toContainText('2 huevos');
    await expect(page.locator('.recipe-column').nth(1)).toContainText(
      'Mezclar todo y cocinar a fuego lento.'
    );
    expect(publication.id).toBeGreaterThan(0);
  });

  test('publica con etiquetas y las muestra en el detalle', async ({ page }) => {
    const publication = await createPublication(page, {
      title: `Plato con etiquetas e2e ${Date.now()}`,
      tagIndexes: [0, 1],
    });

    const tags = page.locator('.detail-tags a.badge-tag');
    await expect(tags).toHaveCount(2);

    // Cada etiqueta lleva a su página y ahí aparece la publicación.
    await tags.first().click();
    await expect(page).toHaveURL(/\/tags\/[a-z0-9-]+/);
    await expect(page.getByText(publication.title).first()).toBeVisible();
  });

  test('edita las etiquetas de una publicación', async ({ page }) => {
    const publication = await createPublication(page, { tagIndexes: [0, 1] });

    await page
      .locator('.owner-actions')
      .getByRole('link', { name: 'Editar' })
      .click();
    await expect(page).toHaveURL(`/publications/${publication.id}/edit`);

    // Deja marcada una sola etiqueta.
    await page.locator('#tagIds').selectOption([{ index: 1 }]);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();

    await expect(successAlert(page, 'Publicación actualizada.')).toBeVisible();
    await expect(page.locator('.detail-tags a.badge-tag')).toHaveCount(1);
  });

  test('el formulario muestra el error si falta la categoría', async ({ page }) => {
    await page.goto('/publications/new');
    await page.locator('#title').fill('Sin categoría');
    await page.locator('#description').fill('Una descripción lo bastante larga.');
    await page.locator('form.card-form button[type="submit"]').click();

    // El navegador bloquea el envío: el campo obligatorio queda sin valor.
    await expect(page).toHaveURL(/\/publications\/new$/);
    await expect(page.locator('#categoryId')).toHaveValue('');
  });

  test('edita una publicación propia', async ({ page }) => {
    const publication = await createPublication(page);
    const newTitle = `${publication.title} (editado)`;

    await page
      .locator('.owner-actions')
      .getByRole('link', { name: 'Editar' })
      .click();
    await expect(page).toHaveURL(`/publications/${publication.id}/edit`);

    await page.locator('#title').fill(newTitle);
    await page.locator('#description').fill('Descripción actualizada por la prueba.');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();

    await expect(successAlert(page, 'Publicación actualizada.')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: newTitle })
    ).toBeVisible();
    await expect(
      page.getByText('Descripción actualizada por la prueba.')
    ).toBeVisible();
  });

  test('elimina una publicación propia', async ({ page }) => {
    const publication = await createPublication(page);

    page.once('dialog', (dialog) => dialog.accept());
    await page
      .locator('.owner-actions')
      .getByRole('button', { name: 'Eliminar' })
      .click();

    await expect(page).toHaveURL(/\/\?success=/);
    await expect(successAlert(page, 'Publicación eliminada.')).toBeVisible();

    const response = await page.goto(`/publications/${publication.id}`);
    expect(response.status()).toBe(404);
  });

  test('si se cancela la confirmación, la publicación se conserva', async ({
    page,
  }) => {
    const publication = await createPublication(page);

    page.once('dialog', (dialog) => dialog.dismiss());
    await page
      .locator('.owner-actions')
      .getByRole('button', { name: 'Eliminar' })
      .click();

    await expect(page).toHaveURL(
      new RegExp(`/publications/${publication.id}(\\?.*)?$`)
    );
    await expect(
      page.getByRole('heading', { level: 1, name: publication.title })
    ).toBeVisible();
  });
});
