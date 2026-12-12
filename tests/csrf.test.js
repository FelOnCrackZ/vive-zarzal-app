import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import app from '../src/app.js';
import { sequelize } from '../src/libraries/DBConnection.js';
import { Op } from 'sequelize';
import { Category, Publication, Role, User } from '../src/db/models/index.js';
import { csrfTokenFor, isValidToken } from '../src/utils/csrf.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.join(__dirname, '../src/public/uploads');

const suffix = Date.now().toString().slice(-9);
let accountCount = 0;

// Cada prueba usa su propia cuenta para no chocar con usuarios ya creados.
const newAccount = () => {
  accountCount += 1;
  const name = `csrf${suffix}n${accountCount}`;

  return {
    firstName: 'Carla',
    lastName: 'Csrf',
    username: name,
    email: `${name}@example.com`,
    password: 'password123',
  };
};

let server;
let baseUrl;
let category;

// Cliente mínimo con jar de cookies: guarda lo que el servidor entrega
// (cookie csrf y de sesión) como lo haría un navegador.
const createBrowser = () => {
  const jar = new Map();

  const send = async (route, options = {}) => {
    const headers = new Headers(options.headers || {});

    if (jar.size) {
      headers.set(
        'cookie',
        [...jar].map(([name, value]) => `${name}=${value}`).join('; ')
      );
    }

    const response = await fetch(`${baseUrl}${route}`, {
      ...options,
      headers,
      redirect: 'manual',
    });

    (response.headers.getSetCookie?.() || []).forEach((item) => {
      const [pair] = item.split(';');
      const index = pair.indexOf('=');
      jar.set(pair.slice(0, index), pair.slice(index + 1));
    });

    return response;
  };

  return {
    jar,
    send,
    get: (route) => send(route),
    post: (route, data = {}, headers = {}) =>
      send(route, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          ...headers,
        },
        body: new URLSearchParams(data).toString(),
      }),
  };
};

const tokenFrom = (html) => html.match(/name="_csrf" value="([a-f0-9]+)"/)?.[1];
const countForms = (html) => (html.match(/<form\b/g) || []).length;
// Todo formulario lleva el campo oculto; los multipart además llevan el token
// en la URL de envío (se comprueba en su propia prueba).
const countTokens = (html) =>
  (html.match(/name="_csrf" value="[a-f0-9]{64}"/g) || []).length;

// Abre la página como lo haría una persona y devuelve su token.
const openPage = async (browser, route) => {
  const response = await browser.get(route);
  const html = await response.text();

  assert.equal(response.status, 200, route);

  return { html, token: tokenFrom(html) };
};

const registerAndLogin = async (browser) => {
  const account = newAccount();
  const register = await openPage(browser, '/register');
  const created = await browser.post('/register', {
    ...account,
    confirmPassword: account.password,
    _csrf: register.token,
  });
  assert.equal(created.status, 302);

  const login = await openPage(browser, '/login');
  const logged = await browser.post('/login', {
    identifier: account.username,
    password: account.password,
    _csrf: login.token,
  });
  assert.equal(logged.status, 302);
};

before(async () => {
  await sequelize.authenticate();

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  category = await Category.findOne({ order: [['id', 'ASC']] });
  assert.ok(category, 'No hay categorías. Ejecuta "npm run seeds:run".');
});

after(async () => {
  await User.destroy({
    where: { username: { [Op.like]: `csrf${suffix}n%` } },
  });
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
  await sequelize.close();
});

test('token CSRF: generación y verificación', async (t) => {
  await t.test('el token es estable para una cookie y distinto entre cookies', () => {
    const a = 'cookie-de-prueba-aaaaaaaaaaaaaaaa';
    const b = 'cookie-de-prueba-bbbbbbbbbbbbbbbb';

    assert.equal(csrfTokenFor(a), csrfTokenFor(a));
    assert.notEqual(csrfTokenFor(a), csrfTokenFor(b));
    assert.equal(csrfTokenFor(a).length, 64);
  });

  await t.test('solo valida el token que corresponde a la cookie', () => {
    const a = 'cookie-de-prueba-aaaaaaaaaaaaaaaa';
    const b = 'cookie-de-prueba-bbbbbbbbbbbbbbbb';

    assert.ok(isValidToken(a, csrfTokenFor(a)));
    assert.ok(!isValidToken(a, csrfTokenFor(b)));
    assert.ok(!isValidToken(a, ''));
    assert.ok(!isValidToken(a, undefined));
    assert.ok(!isValidToken(a, `${csrfTokenFor(a)}0`));
    assert.ok(!isValidToken('corta', csrfTokenFor('corta')));
  });
});

test('CSRF: la cookie y los formularios', async (t) => {
  await t.test('la primera visita recibe una cookie csrf httpOnly y sameSite=lax', async () => {
    const response = await fetch(`${baseUrl}/login`);
    const cookie = (response.headers.getSetCookie?.() || []).find((item) =>
      item.startsWith('csrf=')
    );

    assert.ok(cookie, 'no llegó la cookie csrf');
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
  });

  await t.test('el token del formulario corresponde a la cookie del navegador', async () => {
    const browser = createBrowser();
    const { token } = await openPage(browser, '/login');

    assert.ok(isValidToken(browser.jar.get('csrf'), token));
  });

  await t.test('cada visita a la misma sesión reutiliza la cookie', async () => {
    const browser = createBrowser();
    await openPage(browser, '/login');
    const first = browser.jar.get('csrf');
    await openPage(browser, '/register');

    assert.equal(browser.jar.get('csrf'), first);
  });

  await t.test('todos los formularios de las páginas llevan el token', async () => {
    const browser = createBrowser();
    await registerAndLogin(browser);

    const checkPages = async (browser, routes) => {
      for (const route of routes) {
        const response = await browser.get(route);
        const html = await response.text();

        assert.equal(response.status, 200, route);
        assert.equal(
          countTokens(html),
          countForms(html),
          `formularios sin token en ${route}`
        );
      }
    };

    // Visitante: formularios de ingreso, registro y el de salir no aparece.
    await checkPages(createBrowser(), ['/', '/login', '/register']);

    // Persona con sesión.
    const author = await User.findOne({
      where: { username: { [Op.like]: `csrf${suffix}n%` } },
      order: [['id', 'DESC']],
    });
    const publication = await Publication.create({
      userId: author.id,
      categoryId: category.id,
      type: 'dish',
      title: `Plato csrf ${suffix}`,
      description: 'Una descripción suficientemente larga.',
    });

    await checkPages(browser, [
      '/',
      '/favorites',
      '/publications/new',
      `/publications/${publication.id}`,
      `/publications/${publication.id}/edit`,
      '/profile/edit',
      '/profile/addresses',
      '/profile/addresses/new',
      '/profile/documents',
    ]);

    const home = await (await browser.get('/')).text();
    assert.ok(countForms(home) >= 1, 'el encabezado debe tener el formulario de salir');

    // Administración: se asciende a admin a la misma persona.
    await author.addRole(await Role.findOne({ where: { slug: 'admin' } }));

    await checkPages(browser, [
      '/admin/categories',
      '/admin/tags',
      '/admin/reports',
      '/admin/users',
      '/admin/documents',
      '/admin/metrics',
    ]);
  });
});

test('CSRF: las peticiones sin token válido se rechazan con 403', async (t) => {
  await t.test('POST sin cookie ni token', async () => {
    const response = await fetch(`${baseUrl}/logout`, { method: 'POST' });
    assert.equal(response.status, 403);
  });

  await t.test('POST con cookie pero sin token', async () => {
    const browser = createBrowser();
    await openPage(browser, '/login');

    const response = await browser.post('/login', {
      identifier: 'x',
      password: 'y',
    });
    assert.equal(response.status, 403);
  });

  await t.test('POST con token pero sin cookie', async () => {
    const browser = createBrowser();
    const { token } = await openPage(browser, '/login');

    const response = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ identifier: 'x', password: 'y', _csrf: token }),
    });
    assert.equal(response.status, 403);
  });

  await t.test('POST con el token de otro navegador', async () => {
    const other = createBrowser();
    const { token } = await openPage(other, '/login');
    const browser = createBrowser();
    await openPage(browser, '/login');

    const response = await browser.post('/login', {
      identifier: 'x',
      password: 'y',
      _csrf: token,
    });
    assert.equal(response.status, 403);
  });

  await t.test('POST con el token alterado', async () => {
    const browser = createBrowser();
    const { token } = await openPage(browser, '/login');
    const forged = `${token.slice(0, -1)}${token.endsWith('0') ? '1' : '0'}`;

    const response = await browser.post('/login', {
      identifier: 'x',
      password: 'y',
      _csrf: forged,
    });
    assert.equal(response.status, 403);
  });

  await t.test('la respuesta 403 es una página de error entendible', async () => {
    const response = await fetch(`${baseUrl}/logout`, {
      method: 'POST',
      headers: { accept: 'text/html' },
    });
    const html = await response.text();

    assert.equal(response.status, 403);
    assert.ok(html.includes('Recarga la página'));
  });

  await t.test('una acción de sesión (me gusta) sin token no se ejecuta', async () => {
    const browser = createBrowser();
    await registerAndLogin(browser);
    const publication = await Publication.findOne({
      where: { title: `Plato csrf ${suffix}` },
    });

    const rejected = await browser.post(`/publications/${publication.id}/like`);
    assert.equal(rejected.status, 403);

    const { token } = await openPage(browser, `/publications/${publication.id}`);
    const accepted = await browser.post(`/publications/${publication.id}/like`, {
      _csrf: token,
    });
    assert.equal(accepted.status, 302);
  });
});

test('CSRF: formas válidas de enviar el token', async (t) => {
  await t.test('campo _csrf del formulario (registro, ingreso y salida)', async () => {
    const browser = createBrowser();
    await registerAndLogin(browser);

    const { token } = await openPage(browser, '/');
    const response = await browser.post('/logout', { _csrf: token });

    assert.equal(response.status, 302);
  });

  await t.test('encabezado x-csrf-token', async () => {
    const browser = createBrowser();
    const { token } = await openPage(browser, '/login');

    const response = await browser.post(
      '/login',
      { identifier: 'no-existe', password: 'incorrecta' },
      { 'x-csrf-token': token }
    );

    // Pasó la verificación CSRF: la respuesta es la del login fallido, no 403.
    assert.notEqual(response.status, 403);
  });

  await t.test('las peticiones GET no necesitan token', async () => {
    const response = await fetch(`${baseUrl}/login`);
    assert.equal(response.status, 200);
  });
});

test('CSRF: formularios multipart', async (t) => {
  const publicationFields = (title) => ({
    type: 'dish',
    title,
    description: 'Una descripción suficientemente larga para pasar.',
    categoryId: String(category.id),
  });

  const multipart = (title) => {
    const body = new FormData();
    Object.entries(publicationFields(title)).forEach(([key, value]) =>
      body.set(key, value)
    );
    return body;
  };

  await t.test('el formulario de publicar lleva el token en la URL de envío', async () => {
    const browser = createBrowser();
    await registerAndLogin(browser);
    const { html } = await openPage(browser, '/publications/new');

    assert.match(html, /action="\/publications\?_csrf=[a-f0-9]{64}"/);
  });

  await t.test('sin token se rechaza antes de procesar el archivo', async () => {
    const browser = createBrowser();
    await registerAndLogin(browser);
    const before = fs.readdirSync(UPLOADS_DIR).length;

    const body = multipart(`Multipart sin token ${suffix}`);
    body.set('image', new Blob([Buffer.from('no-es-una-imagen')], { type: 'image/png' }), 'x.png');

    const response = await browser.send('/publications', { method: 'POST', body });

    assert.equal(response.status, 403);
    assert.equal(fs.readdirSync(UPLOADS_DIR).length, before);
    assert.equal(
      await Publication.count({ where: { title: `Multipart sin token ${suffix}` } }),
      0
    );
  });

  await t.test('con el token de la URL crea la publicación', async () => {
    const browser = createBrowser();
    await registerAndLogin(browser);
    const { html } = await openPage(browser, '/publications/new');
    const action = html.match(/action="(\/publications\?_csrf=[a-f0-9]{64})"/)[1];

    const response = await browser.send(action, {
      method: 'POST',
      body: multipart(`Multipart con token ${suffix}`),
    });

    assert.equal(response.status, 302);
    assert.equal(
      await Publication.count({ where: { title: `Multipart con token ${suffix}` } }),
      1
    );
  });
  await t.test('acepta el campo _csrf dentro del cuerpo, como lo envía el navegador', async () => {
    const browser = createBrowser();
    await registerAndLogin(browser);
    const { html, token } = await openPage(browser, '/publications/new');
    const action = html.match(/action="(\/publications\?_csrf=[a-f0-9]{64})"/)[1];

    const body = multipart(`Multipart con campo ${suffix}`);
    body.set('_csrf', token);

    const response = await browser.send(action, { method: 'POST', body });

    assert.equal(response.status, 302);
    assert.equal(
      await Publication.count({ where: { title: `Multipart con campo ${suffix}` } }),
      1
    );
  });
});
