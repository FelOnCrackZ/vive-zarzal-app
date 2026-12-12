import { expect, test } from '@playwright/test';
import {
  createPublication,
  successAlert,
  loginViaApi,
  newSession,
  newUser,
  createAccount,
} from './helpers.js';

// Dos personas con sesiones separadas: la autora publica y la lectora interactúa.
test.describe.serial('Interacciones sobre una publicación', () => {
  let author;
  let reader;
  let publication;
  let detailUrl;

  test.beforeAll(async ({ browser }) => {
    const authorUser = newUser('autora');
    const readerUser = newUser('lectora');

    author = await newSession(browser);
    reader = await newSession(browser);

    await createAccount(author.page.request, authorUser);
    await createAccount(reader.page.request, readerUser);
    await loginViaApi(author.page, authorUser);
    await loginViaApi(reader.page, readerUser);

    publication = await createPublication(author.page, {
      title: `Receta para interactuar ${Date.now()}`,
    });
    detailUrl = `/publications/${publication.id}`;
  });

  test.afterAll(async () => {
    await author?.context.close();
    await reader?.context.close();
  });

  test('quien lee puede dar y quitar me gusta', async () => {
    const { page } = reader;
    await page.goto(detailUrl);

    const likeButton = page.locator('form[action$="/like"] button');
    await expect(likeButton).toContainText('Me gusta');
    await expect(likeButton).toContainText('(0)');

    await likeButton.click();
    await expect(likeButton).toContainText('Te gusta');
    await expect(likeButton).toContainText('(1)');

    await likeButton.click();
    await expect(likeButton).toContainText('Me gusta');
    await expect(likeButton).toContainText('(0)');
  });

  test('guarda y quita la publicación de favoritos', async () => {
    const { page } = reader;
    await page.goto(detailUrl);

    const favoriteButton = page.locator('form[action$="/favorite"] button');
    await favoriteButton.click();
    await expect(favoriteButton).toContainText('Guardada');

    await page.goto('/favorites');
    await expect(page.getByText(publication.title).first()).toBeVisible();

    await page.goto(detailUrl);
    await favoriteButton.click();
    await expect(favoriteButton).toContainText('Guardar');
    await expect(favoriteButton).not.toContainText('Guardada');
  });

  test('califica la publicación y puede cambiar la nota', async () => {
    const { page } = reader;
    await page.goto(detailUrl);

    await page.locator('#score').selectOption('4');
    await page.locator('form[action$="/rating"] button').click();

    await expect(successAlert(page, 'Calificación guardada.')).toBeVisible();
    await expect(page.locator('.rating-summary')).toContainText('4');
    await expect(page.locator('.rating-summary')).toContainText('1 calificaciones');

    await page.locator('#score').selectOption('2');
    await page.locator('form[action$="/rating"] button').click();

    await expect(page.locator('.rating-summary')).toContainText('2');
    // Sigue siendo una sola calificación por persona.
    await expect(page.locator('.rating-summary')).toContainText('1 calificaciones');
  });

  test('comenta, edita y elimina su comentario', async () => {
    const { page } = reader;
    await page.goto(detailUrl);

    await page.locator('.comment-form textarea').fill('¡Se ve deliciosa!');
    await page.getByRole('button', { name: 'Comentar' }).click();

    await expect(successAlert(page, 'Comentario publicado.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Comentarios (1)' })).toBeVisible();
    await expect(page.locator('article.comment textarea')).toHaveValue(
      '¡Se ve deliciosa!'
    );

    // La autora ve el comentario, pero no puede editarlo.
    await author.page.goto(detailUrl);
    await expect(author.page.locator('.comment-content')).toHaveText(
      '¡Se ve deliciosa!'
    );
    await expect(author.page.locator('.comment-edit-form')).toHaveCount(0);

    // Edición
    await page.locator('.comment-edit-form textarea').fill('La probé y estaba mejor.');
    await page.locator('.comment-edit-form button[type="submit"]').click();
    await expect(successAlert(page, 'Comentario actualizado.')).toBeVisible();
    await expect(page.locator('.comment-edit-form textarea')).toHaveValue(
      'La probé y estaba mejor.'
    );

    // Eliminación
    page.once('dialog', (dialog) => dialog.accept());
    await page
      .locator('article.comment form[action$="/delete"] button')
      .click();
    await expect(successAlert(page, 'Comentario eliminado.')).toBeVisible();
    await expect(page.locator('article.comment')).toHaveCount(0);
    await expect(
      page.getByText('Todavía no hay comentarios.')
    ).toBeVisible();
  });

  test('quien lee no ve las acciones de la autora', async () => {
    await reader.page.goto(detailUrl);
    await expect(reader.page.locator('.owner-actions')).toHaveCount(0);

    await author.page.goto(detailUrl);
    await expect(author.page.locator('.owner-actions')).toBeVisible();
  });

  test('una visita sin sesión solo puede leer', async ({ browser }) => {
    const visitor = await newSession(browser);

    try {
      await visitor.page.goto(detailUrl);

      await expect(
        visitor.page.getByRole('heading', { level: 1, name: publication.title })
      ).toBeVisible();
      await expect(visitor.page.locator('form[action$="/like"]')).toHaveCount(0);
      await expect(visitor.page.locator('.comment-form')).toHaveCount(0);
      await expect(
        visitor.page.getByRole('link', { name: 'Inicia sesión' })
      ).toBeVisible();
    } finally {
      await visitor.context.close();
    }
  });
});
