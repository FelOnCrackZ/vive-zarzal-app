import { config } from '../config/config.js';

const LIMIT_MESSAGE = 'Demasiados intentos. Inténtalo de nuevo en unos minutos.';
const MAX_ENTRIES = 50000;
const SWEEP_INTERVAL_MS = 60 * 1000;

// Un almacén (Map) por limitador. Los contadores viven en memoria: se pierden
// al reiniciar el servidor y no se comparten entre varias instancias.
const stores = new Set();

const sweep = (store, now) => {
  for (const [key, entry] of store) {
    if (entry.resetAt <= now) {
      store.delete(key);
    }
  }
};

setInterval(() => {
  const now = Date.now();
  stores.forEach((store) => sweep(store, now));
}, SWEEP_INTERVAL_MS).unref();

// Evita que el almacén crezca sin control si llegan miles de claves distintas.
const trim = (store, now) => {
  if (store.size <= MAX_ENTRIES) {
    return;
  }

  sweep(store, now);

  while (store.size > MAX_ENTRIES) {
    store.delete(store.keys().next().value);
  }
};

const getEntry = (store, key, windowMs, now) => {
  let entry = store.get(key);

  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowMs };
    store.set(key, entry);
  }

  return entry;
};

const normalize = (value) => {
  if (typeof value !== 'string') {
    return null;
  }

  const clean = value.trim().toLowerCase().slice(0, 254);
  return clean || null;
};

// Limita los intentos por IP y por cuenta dentro de una ventana de tiempo.
// - accountKey(req): valor que identifica la cuenta (usuario o correo).
// - refundOnSuccess: si la petición termina bien, devuelve el intento
//   (el contador de la cuenta se reinicia y el de la IP baja en uno).
// - onLimit(req, res): responde cuando se superó el límite (debe usar 429).
// La respuesta es la misma sin importar si la cuenta existe o qué contador
// se superó, para no dar pistas a quien intenta adivinar datos.
export const createRateLimiter = ({
  accountKey,
  refundOnSuccess = false,
  onLimit,
}) => {
  const store = new Map();
  stores.add(store);

  return (req, res, next) => {
    const settings = config.rateLimit;

    if (!settings.enabled) {
      return next();
    }

    const now = Date.now();
    const { windowMs, ipMax, accountMax } = settings;

    const ipEntry = getEntry(store, `ip:${req.ip || 'unknown'}`, windowMs, now);
    const account = normalize(accountKey(req));
    const accountKeyName = account ? `account:${account}` : null;
    const accountEntry = accountKeyName
      ? getEntry(store, accountKeyName, windowMs, now)
      : null;

    const exceeded = [];

    if (ipEntry.count >= ipMax) {
      exceeded.push(ipEntry);
    }

    if (accountEntry && accountEntry.count >= accountMax) {
      exceeded.push(accountEntry);
    }

    if (exceeded.length > 0) {
      const resetAt = Math.max(...exceeded.map((entry) => entry.resetAt));
      res.set('Retry-After', String(Math.max(1, Math.ceil((resetAt - now) / 1000))));
      return onLimit(req, res);
    }

    ipEntry.count += 1;

    if (accountEntry) {
      accountEntry.count += 1;
    }

    trim(store, now);

    if (refundOnSuccess) {
      res.on('finish', () => {
        if (res.statusCode >= 400) {
          return;
        }

        if (ipEntry.count > 0) {
          ipEntry.count -= 1;
        }

        if (accountKeyName && store.get(accountKeyName) === accountEntry) {
          store.delete(accountKeyName);
        }
      });
    }

    return next();
  };
};

const withoutPasswords = (body) =>
  Object.fromEntries(
    Object.entries(body || {}).filter(([key]) => !/password/i.test(key))
  );

// POST /login: cuenta = usuario o correo. Un inicio de sesión correcto
// reinicia el contador de esa cuenta.
export const loginRateLimit = createRateLimiter({
  accountKey: (req) => req.body?.identifier,
  refundOnSuccess: true,
  onLimit: (req, res) =>
    res.status(429).render('login', {
      title: 'Iniciar sesión',
      error: LIMIT_MESSAGE,
      values: {
        identifier:
          typeof req.body?.identifier === 'string' ? req.body.identifier : '',
      },
      next: typeof req.body?.next === 'string' ? req.body.next : '',
    }),
});

// POST /register: cuenta = correo. Todos los intentos cuentan, sean válidos o no.
export const registerRateLimit = createRateLimiter({
  accountKey: (req) => req.body?.email,
  onLimit: (req, res) =>
    res.status(429).render('register', {
      title: 'Crear cuenta',
      error: LIMIT_MESSAGE,
      values: withoutPasswords(req.body),
    }),
});

// Solo para pruebas: borra todos los contadores.
export const resetRateLimits = () => {
  stores.forEach((store) => store.clear());
};
