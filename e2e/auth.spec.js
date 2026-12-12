import { expect, test } from '@playwright/test';
import { createAccount, errorAlert, newUser, successAlert } from './helpers.js';

test.describe('Registro e inicio de sesión', () => {
  test('una persona nueva se registra desde el formulario', async ({ page }) => {
    const user = newUser('registro');

    await page.goto('/register');
    await page.locator('#firstName').fill(user.firstName);
    await page.locator('#lastName').fill(user.lastName);
    await page.locator('#username').fill(user.username);
    await page.locator('#email').fill(user.email);
    await page.locator('#password').fill(user.password);
    await page.locator('#confirmPassword').fill(user.confirmPassword);
    await page.getByRole('button', { name: 'Crear cuenta' }).click();

    await expect(page).toHaveURL(/\/login\?success=/);
    await expect(
      successAlert(page, 'Cuenta creada. Ya puedes iniciar sesión.')
    ).toBeVisible();
  });

  test('rechaza un nombre de usuario ya registrado', async ({ page }) => {
    const user = newUser('duplicado');
    await createAccount(page.request, user);

    await page.goto('/register');
    await page.locator('#firstName').fill(user.firstName);
    await page.locator('#lastName').fill(user.lastName);
    await page.locator('#username').fill(user.username);
    await page.locator('#email').fill(`otro.${user.email}`);
    await page.locator('#password').fill(user.password);
    await page.locator('#confirmPassword').fill(user.confirmPassword);
    await page.getByRole('button', { name: 'Crear cuenta' }).click();

    await expect(page.getByText('ya está en uso').first()).toBeVisible();
    await expect(page).toHaveURL(/\/register$/);
  });

  test('rechaza una contraseña incorrecta', async ({ page }) => {
    const user = newUser('clave');
    await createAccount(page.request, user);

    await page.goto('/login');
    await page.locator('#identifier').fill(user.username);
    await page.locator('#password').fill('incorrecta123');
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(errorAlert(page)).toContainText(
      'Usuario o contraseña incorrectos.'
    );
  });

  test('inicia sesión con el usuario y con el correo, y cierra sesión', async ({
    page,
  }) => {
    const user = newUser('sesion');
    await createAccount(page.request, user);

    // Con nombre de usuario
    await page.goto('/login');
    await page.locator('#identifier').fill(user.username);
    await page.locator('#password').fill(user.password);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL('/');

    // Con sesión iniciada, /login redirige a la portada
    await page.goto('/login');
    await expect(page).toHaveURL('/');

    // Cerrar sesión
    await page.locator('form[action="/logout"] button').click();
    await expect(
      successAlert(page, 'Sesión cerrada correctamente.')
    ).toBeVisible();

    // Con el correo
    await page.goto('/login');
    await page.locator('#identifier').fill(user.email);
    await page.locator('#password').fill(user.password);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL('/');
  });

  test('las páginas protegidas piden sesión y luego devuelven a la página pedida', async ({
    page,
  }) => {
    const user = newUser('protegida');
    await createAccount(page.request, user);

    await page.goto('/publications/new');
    await expect(page).toHaveURL(/\/login\?next=%2Fpublications%2Fnew/);

    await page.locator('#identifier').fill(user.username);
    await page.locator('#password').fill(user.password);
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page).toHaveURL(/\/publications\/new$/);
    await expect(
      page.getByRole('heading', { name: 'Nueva publicación' })
    ).toBeVisible();
  });
});
