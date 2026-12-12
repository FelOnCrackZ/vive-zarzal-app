import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import { sequelize } from '../src/libraries/DBConnection.js';
import { Role, User } from '../src/db/models/index.js';
import { hashPassword } from '../src/utils/auth.js';
import { resetRateLimits } from '../src/middlewares/rateLimit.js';
import './helpers/csrfFetch.js';

const suffix = Date.now().toString().slice(-9);
const PASSWORD = 'ClaveCorrecta123';
const WRONG_PASSWORD = 'ClaveIncorrecta456';
const LIMIT_MESSAGE = 'Demasiados intentos';

const ENV_KEYS = [
  'RATE_LIMIT_ENABLED',
  'RATE_LIMIT_WINDOW_MINUTES',
  'RATE_LIMIT_IP_MAX',
  'RATE_LIMIT_ACCOUNT_MAX',
];
const savedEnv = {};

let server;
let baseUrl;
let user;

// Cambia los límites para la prueba en curso y borra los contadores.
const configure = ({ enabled = true, window = 15, ip = 100, account = 3 } = {}) => {
  process.env.RATE_LIMIT_ENABLED = String(enabled);
  process.env.RATE_LIMIT_WINDOW_MINUTES = String(window);
  process.env.RATE_LIMIT_IP_MAX = String(ip);
  process.env.RATE_LIMIT_ACCOUNT_MAX = String(account);
  resetRateLimits();
};

const post = (route, data = {}) =>
  fetch(`${baseUrl}${route}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(data).toString(),
    redirect: 'manual',
  });

const login = (identifier, password = WRONG_PASSWORD) =>
  post('/login', { identifier, password });

// Registro inválido a propósito (faltan campos): responde 400 y no crea nada.
const register = (email) => post('/register', { email, username: 'x' });

const statuses = async (calls) => {
  const result = [];
  for (const call of calls) {
    result.push((await call()).status);
  }
  return result;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

before(async () => {
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
  }

  await sequelize.authenticate();

  const member = await Role.findOne({ where: { slug: 'member' } });
  assert.ok(
    member,
    'Faltan datos. Ejecuta "npm run migrations:run" y "npm run seeds:run".'
  );

  user = await User.create({
    firstName: 'Limite',
    lastName: 'Prueba',
    username: `limite_${suffix}`,
    email: `limite_${suffix}@example.com`,
    password: await hashPassword(PASSWORD),
  });
  await user.addRole(member);

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
  resetRateLimits();

  await User.destroy({ where: { id: user.id } });

  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
  await sequelize.close();
});

test('límite de intentos en login y registro', async (t) => {
  await t.test('login: bloquea la cuenta tras demasiados intentos fallidos', async () => {
    configure({ account: 3 });

    // Mayúsculas y minúsculas cuentan como la misma cuenta.
    const result = await statuses([
      () => login(user.email),
      () => login(user.email.toUpperCase()),
      () => login(user.email),
    ]);
    assert.deepEqual(result, [401, 401, 401]);

    const blocked = await login(user.email);
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
    assert.match(await blocked.text(), new RegExp(LIMIT_MESSAGE));

    // Mientras dure el bloqueo ni la contraseña correcta entra.
    const withCorrect = await login(user.email, PASSWORD);
    assert.equal(withCorrect.status, 429);
    assert.doesNotMatch(withCorrect.headers.get('set-cookie') || '', /authentication=/);
  });

  await t.test('login: responde igual si la cuenta existe o no', async () => {
    configure({ account: 2 });

    const unknown = `nadie_${suffix}@example.com`;

    for (const identifier of [user.email, unknown]) {
      assert.deepEqual(
        await statuses([() => login(identifier), () => login(identifier)]),
        [401, 401]
      );
    }

    const known = await login(user.email);
    const missing = await login(unknown);

    assert.equal(known.status, 429);
    assert.equal(missing.status, 429);
    assert.equal(known.headers.has('retry-after'), missing.headers.has('retry-after'));
    assert.match(await known.text(), new RegExp(LIMIT_MESSAGE));
    assert.match(await missing.text(), new RegExp(LIMIT_MESSAGE));
  });

  await t.test('login: limita por IP aunque cambie la cuenta', async () => {
    configure({ ip: 4, account: 50 });

    const result = await statuses(
      [1, 2, 3, 4].map((n) => () => login(`otro${n}_${suffix}@example.com`))
    );
    assert.deepEqual(result, [401, 401, 401, 401]);

    const blocked = await login(`otro5_${suffix}@example.com`);
    assert.equal(blocked.status, 429);
    assert.match(await blocked.text(), new RegExp(LIMIT_MESSAGE));
  });

  await t.test('login: un inicio de sesión correcto reinicia el contador de la cuenta', async () => {
    configure({ account: 3 });

    assert.deepEqual(
      await statuses([() => login(user.email), () => login(user.email)]),
      [401, 401]
    );

    const success = await login(user.email, PASSWORD);
    assert.equal(success.status, 302);
    assert.match(success.headers.get('set-cookie') || '', /authentication=/);

    // El contador empezó de cero: otra vez caben 3 intentos fallidos.
    assert.deepEqual(
      await statuses([
        () => login(user.email),
        () => login(user.email),
        () => login(user.email),
      ]),
      [401, 401, 401]
    );
    assert.equal((await login(user.email)).status, 429);
  });

  await t.test('login: el bloqueo termina cuando pasa la ventana', async () => {
    // 0.01 minutos = 600 ms. Se usa una cuenta que no existe para que cada
    // intento sea rápido: con una cuenta real, bcrypt tarda cientos de ms y la
    // ventana se vencería antes de terminar los intentos.
    configure({ account: 2, window: 0.01 });

    const unknown = `ventana_${suffix}@example.com`;

    assert.deepEqual(
      await statuses([() => login(unknown), () => login(unknown)]),
      [401, 401]
    );
    assert.equal((await login(unknown)).status, 429);

    await sleep(900);

    assert.equal((await login(unknown)).status, 401);
  });

  await t.test('registro: bloquea tras demasiados intentos con el mismo correo', async () => {
    configure({ account: 3 });

    const email = `registro_${suffix}@example.com`;

    assert.deepEqual(
      await statuses([() => register(email), () => register(email), () => register(email)]),
      [400, 400, 400]
    );

    const blocked = await register(email);
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
    assert.match(await blocked.text(), new RegExp(LIMIT_MESSAGE));

    assert.equal(await User.count({ where: { email } }), 0);
  });

  await t.test('registro: limita por IP aunque cambie el correo', async () => {
    configure({ ip: 3, account: 50 });

    const result = await statuses(
      [1, 2, 3].map((n) => () => register(`reg${n}_${suffix}@example.com`))
    );
    assert.deepEqual(result, [400, 400, 400]);

    assert.equal((await register(`reg4_${suffix}@example.com`)).status, 429);
  });

  await t.test('login y registro llevan contadores separados', async () => {
    configure({ ip: 2, account: 50 });

    assert.deepEqual(
      await statuses([
        () => login(`uno_${suffix}@example.com`),
        () => login(`dos_${suffix}@example.com`),
      ]),
      [401, 401]
    );
    assert.equal((await login(`tres_${suffix}@example.com`)).status, 429);

    assert.equal((await register(`aparte_${suffix}@example.com`)).status, 400);
  });

  await t.test('se puede desactivar con RATE_LIMIT_ENABLED=false', async () => {
    configure({ enabled: false, ip: 1, account: 1 });

    assert.deepEqual(
      await statuses([() => login(user.email), () => login(user.email), () => login(user.email)]),
      [401, 401, 401]
    );
  });
});
