import { expect, test } from '@playwright/test';
import {
  createPublication,
  newSession,
  newUser,
  signUpAndLogin,
  successAlert,
} from './helpers.js';

test.describe('Perfil', () => {
  test('edita su perfil y ve sus publicaciones', async ({ page }) => {
    const user = newUser('perfil');
    await signUpAndLogin(page, user);

    const publication = await createPublication(page, {
      title: `Mi plato de perfil ${Date.now()}`,
    });

    // El enlace con el nombre de la persona, en el header, apunta a su perfil.
    const profileUrl = await page.locator('a.user-link').getAttribute('href');
    expect(profileUrl).toMatch(/^\/users\/\d+$/);

    await page.goto('/profile/edit');

    await page.locator('#firstName').fill('Marcela');
    await page.locator('#bio').fill('Cocino los domingos para toda la familia.');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();

    await expect(page).toHaveURL(new RegExp(`${profileUrl}(\\?.*)?$`));
    await expect(successAlert(page, 'Perfil actualizado.')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: `Marcela ${user.lastName}` })
    ).toBeVisible();
    await expect(
      page.getByText('Cocino los domingos para toda la familia.')
    ).toBeVisible();
    await expect(page.getByText(publication.title).first()).toBeVisible();
    await expect(
      page.locator('.profile-header').getByRole('link', { name: 'Editar perfil' })
    ).toBeVisible();
  });

  test('el perfil de otra persona no ofrece editarlo', async ({ browser, page }) => {
    const owner = newUser('duena');
    await signUpAndLogin(page, owner);
    await page.goto('/');
    const ownerUrl = await page.locator('a.user-link').getAttribute('href');

    const visitor = await newSession(browser);

    try {
      await visitor.page.goto(ownerUrl);
      await expect(
        visitor.page.getByRole('heading', {
          level: 1,
          name: `Prueba ${owner.lastName}`,
        })
      ).toBeVisible();
      await expect(
        visitor.page.getByRole('link', { name: 'Editar perfil' })
      ).toHaveCount(0);
    } finally {
      await visitor.context.close();
    }
  });

  test('editar el perfil exige iniciar sesión', async ({ page }) => {
    await page.goto('/profile/edit');
    await expect(page).toHaveURL(/\/login\?next=%2Fprofile%2Fedit/);
  });
});
