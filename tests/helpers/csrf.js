import { csrfTokenFor } from '../../src/utils/csrf.js';

// El límite de intentos de /login y /register se apaga en las pruebas: casi todas
// usan la misma IP y hacen muchos logins. tests/rateLimit.test.js lo enciende
// con límites pequeños.
process.env.RATE_LIMIT_ENABLED = 'false';

// Valor fijo de la cookie csrf para las pruebas: así todas las peticiones
// llevan una cookie y su token (encabezado x-csrf-token) sin tener que pasar
// primero por una página.
const CSRF_SECRET = 'prueba-csrf-valor-fijo-de-cookie-0123456789';

export const csrfCookie = `csrf=${CSRF_SECRET}`;
export const csrfToken = csrfTokenFor(CSRF_SECRET);

// Une la cookie de sesión (si hay) con la cookie csrf y agrega el token.
export const csrfHeaders = (cookie = '') => ({
  cookie: [cookie, csrfCookie].filter(Boolean).join('; '),
  'x-csrf-token': csrfToken,
});