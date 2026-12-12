// Constantes compartidas entre la configuración de Playwright y las pruebas.
export const E2E_PORT = Number(process.env.E2E_PORT) || 3399;
export const BASE_URL = `http://127.0.0.1:${E2E_PORT}`;

// Todo lo que crean las pruebas lleva estos prefijos para poder limpiarlo al final.
export const USER_PREFIX = 'e2e';
export const CATEGORY_PREFIX = 'E2E Categoria';
