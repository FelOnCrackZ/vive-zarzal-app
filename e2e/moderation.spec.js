// Reportes y panel de administración. Estas pantallas existen en la rama actual;
// si alguna se retira del proyecto, esta es la única spec que habría que ajustar.
import { expect, test } from '@playwright/test';
import { CATEGORY_PREFIX } from './env.js';
import { findReportByReporter, findReportByPublication, grantRole, reloadReport } from './db.js';
import {
  createAccount,
  createPublication,
  errorAlert,
  loginViaApi,
  newSession,
  newUser,
  successAlert,
} from './helpers.js';

// Abre el desplegable "Reportar ..." de esa publicación o comentario y envía el reporte.
async function submitReport(page, action, { reason, details }) {
  const box = page.locator('details.report-box', {
    has: page.locator(`form[action="${action}"]`),
  });
  await box.locator('summary').click();

  const form = box.locator('form');
  await form.locator('select[name="reason"]').selectOption(reason);

  if (details) {
    await form.locator('textarea[name="details"]').fill(details);
  }

  await form.getByRole('button', { name: 'Enviar reporte' }).click();
}

test.describe.serial('Reportes de contenido y moderación', () => {
  let author;
  let reporter;
  let moderator;
  let reporterUser;
  let publicationA;
  let publicationB;

  test.beforeAll(async ({ browser }) => {
    const authorUser = newUser('autor');
    reporterUser = newUser('reporta');
    const moderatorUser = newUser('modera');

    author = await newSession(browser);
    reporter = await newSession(browser);
    moderator = await newSession(browser);

    for (const [session, user] of [
      [author, authorUser],
      [reporter, reporterUser],
      [moderator, moderatorUser],
    ]) {
      await createAccount(session.page.request, user);
      await loginViaApi(session.page, user);
    }

    await grantRole(moderatorUser.username, 'moderator');

    publicationA = await createPublication(author.page, {
      title: `Contenido a ocultar ${Date.now()}`,
    });
    publicationB = await createPublication(author.page, {
      title: `Contenido a descartar ${Date.now()}`,
    });
  });

  test.afterAll(async () => {
    await author?.context.close();
    await reporter?.context.close();
    await moderator?.context.close();
  });

  test('quien publica no puede reportar su propia publicación', async () => {
    await author.page.goto(`/publications/${publicationA.id}`);
    await expect(
      author.page.locator(`form[action="/publications/${publicationA.id}/report"]`)
    ).toHaveCount(0);
  });

  test('un miembro reporta una publicación y no puede repetir el reporte', async () => {
    const { page } = reporter;

    await page.goto(`/publications/${publicationA.id}`);
    await submitReport(page, `/publications/${publicationA.id}/report`, {
      reason: 'spam',
      details: 'Es publicidad.',
    });
    await expect(
      successAlert(page, 'Reporte enviado. Gracias por avisarnos.')
    ).toBeVisible();

    await submitReport(page, `/publications/${publicationA.id}/report`, {
      reason: 'spam',
    });
    await expect(errorAlert(page)).toContainText(
      'Ya reportaste este contenido.'
    );
  });

  test('un miembro sin permisos no entra al panel de reportes', async () => {
    const response = await reporter.page.goto('/admin/reports');
    expect(response.status()).toBe(403);
    await expect(
      reporter.page.getByText('No tienes permiso para acceder a esta sección.')
    ).toBeVisible();
  });

  test('el moderador aprueba el reporte y la publicación se oculta', async () => {
    const { page } = moderator;
    const report = await findReportByReporter(reporterUser.username);
    expect(report.status).toBe('pending');

    const list = await page.goto('/admin/reports');
    expect(list.status()).toBe(200);

    await page.goto(`/admin/reports/${report.id}`);
    await page.locator('form[action$="/approve"] button[type="submit"]').click();

    await expect(successAlert(page, 'Reporte aprobado y contenido ocultado.')).toBeVisible();
    expect((await reloadReport(report.id)).status).toBe('approved');

    // Ya no se ve para el resto de la comunidad.
    const hidden = await reporter.page.goto(`/publications/${publicationA.id}`);
    expect(hidden.status()).toBe(404);

    await reporter.page.goto('/');
    await expect(reporter.page.getByText(publicationA.title)).toHaveCount(0);
  });

  test('el moderador descarta un reporte y la publicación sigue visible', async () => {
    const { page } = moderator;

    await reporter.page.goto(`/publications/${publicationB.id}`);
    await submitReport(reporter.page, `/publications/${publicationB.id}/report`, {
      reason: 'other',
      details: 'Solo probando.',
    });
    await expect(
      successAlert(reporter.page, 'Reporte enviado. Gracias por avisarnos.')
    ).toBeVisible();

    const report = await findReportByPublication(publicationB.id);

    await page.goto(`/admin/reports/${report.id}`);
    await page.locator('form[action$="/dismiss"] button[type="submit"]').click();

    await expect(successAlert(page, 'Reporte descartado.')).toBeVisible();
    expect((await reloadReport(report.id)).status).toBe('dismissed');

    const visible = await reporter.page.goto(`/publications/${publicationB.id}`);
    expect(visible.status()).toBe(200);
  });
});

test.describe('Panel de administración', () => {
  test('la persona administradora crea una categoría y aparece al publicar', async ({
    page,
  }) => {
    const admin = newUser('admin');
    await createAccount(page.request, admin);
    await grantRole(admin.username, 'admin');
    await loginViaApi(page, admin);

    const categoryName = `${CATEGORY_PREFIX} ${Date.now().toString().slice(-8)}`;

    await page.goto('/admin/categories');
    await page.locator('#new-name').fill(categoryName);
    await page.locator('form.admin-create button[type="submit"]').click();

    await expect(page.getByText(/creada\./)).toBeVisible();
    await expect(page.getByText(categoryName).first()).toBeVisible();

    // La categoría nueva ya se puede elegir en el formulario de publicaciones.
    await page.goto('/publications/new');
    await expect(
      page.locator('#categoryId option', { hasText: categoryName })
    ).toHaveCount(1);

    // Rechaza un duplicado.
    await page.goto('/admin/categories');
    await page.locator('#new-name').fill(categoryName);
    await page.locator('form.admin-create button[type="submit"]').click();
    await expect(page).toHaveURL(/error=/);
  });

  test('un miembro no puede administrar categorías', async ({ page }) => {
    const member = newUser('miembro');
    await createAccount(page.request, member);
    await loginViaApi(page, member);

    const response = await page.goto('/admin/categories');
    expect(response.status()).toBe(403);
  });
});
