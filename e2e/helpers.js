import { expect } from '@playwright/test';
import { BASE_URL, USER_PREFIX } from './env.js';

export const PASSWORD = 'password123';

let counter = 0;

// Genera una cuenta nueva y única (el nombre de usuario solo admite letras y números).
export function newUser(label = 'user') {
  counter += 1;
  const stamp = `${Date.now().toString().slice(-8)}${counter}${Math.floor(Math.random() * 90 + 10)}`;
  const username = `${USER_PREFIX}${label}${stamp}`;

  return {
    firstName: 'Prueba',
    lastName: label.charAt(0).toUpperCase() + label.slice(1),
    username,
    email: `${username}@example.com`,
    password: PASSWORD,
    confirmPassword: PASSWORD,
  };
}

// Contexto de navegador nuevo y aislado (otra "persona" con su propia sesión).
export async function newSession(browser) {
  const context = await browser.newContext({
    baseURL: BASE_URL,
    locale: 'es-CO',
  });
  const page = await context.newPage();
  return { context, page };
}

// El servidor exige un token CSRF en todo POST. Se obtiene igual que lo haría
// el navegador: se abre una página con formulario (queda guardada la cookie
// "csrf") y se lee el campo oculto _csrf.
async function csrfHeaders(request) {
  const response = await request.get('/login');
  const html = await response.text();
  const match = html.match(/name="_csrf" value="([^"]+)"/);

  if (!match) {
    throw new Error('No se encontró el token CSRF en /login.');
  }

  return { 'x-csrf-token': match[1] };
}

// Preparación rápida: crea la cuenta sin pasar por la pantalla de registro.
export async function createAccount(request, user) {
  const response = await request.post('/register', {
    form: user,
    headers: await csrfHeaders(request),
    maxRedirects: 0,
  });
  expect(response.status(), `registro de ${user.username}`).toBe(302);
}

// Preparación rápida: deja la sesión iniciada en ese navegador sin usar el formulario.
export async function loginViaApi(page, user) {
  const response = await page.request.post('/login', {
    form: { identifier: user.username, password: user.password },
    headers: await csrfHeaders(page.request),
  });
  expect(response.ok(), `inicio de sesión de ${user.username}`).toBeTruthy();
}

export async function signUpAndLogin(page, user) {
  await createAccount(page.request, user);
  await loginViaApi(page, user);
}

// Publica algo usando el formulario real y devuelve los datos y el id.
// tagIndexes: posiciones (desde 0) de las etiquetas a marcar en el selector.
export async function createPublication(page, data = {}) {
  const publication = {
    type: 'dish',
    title: `Plato e2e ${Date.now()}`,
    description: 'Descripción de prueba para el plato.',
    ingredients: '2 huevos\n1 taza de arroz',
    instructions: 'Mezclar todo y cocinar a fuego lento.',
    tagIndexes: [],
    ...data,
  };

  await page.goto('/publications/new');
  await page.locator('#type').selectOption(publication.type);
  await page.locator('#title').fill(publication.title);
  await page.locator('#description').fill(publication.description);

  if (publication.categoryName) {
    await page
      .locator('#categoryId')
      .selectOption({ label: publication.categoryName });
  } else {
    await page.locator('#categoryId').selectOption({ index: 1 });
  }

  if (publication.tagIndexes.length) {
    await page
      .locator('#tagIds')
      .selectOption(publication.tagIndexes.map((index) => ({ index })));
  }

  if (publication.type === 'recipe') {
    await expect(page.locator('#recipe-fields')).toBeVisible();
    await page.locator('#ingredients').fill(publication.ingredients);
    await page.locator('#instructions').fill(publication.instructions);
  }

  await page.locator('form.card-form button[type="submit"]').click();
  await page.waitForURL(/\/publications\/\d+/);

  const id = Number(new URL(page.url()).pathname.split('/').pop());
  return { ...publication, id };
}

// Mensajes que muestra partials/messages.ejs
export const successAlert = (page, message) =>
  page.locator('.alert-success', { hasText: message });
export const errorAlert = (page) => page.locator('.alert-error');
