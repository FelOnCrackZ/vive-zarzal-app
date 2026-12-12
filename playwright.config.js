import { defineConfig, devices } from '@playwright/test';
import { BASE_URL, E2E_PORT } from './e2e/env.js';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.js',

  // Las pruebas comparten la misma base de datos: se ejecutan una a la vez.
  fullyParallel: false,
  workers: 1,

  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 7_000 },

  reporter: [['list'], ['html', { open: 'never' }]],
  outputDir: 'test-results',

  globalSetup: './e2e/global-setup.js',
  globalTeardown: './e2e/global-teardown.js',

  use: {
    baseURL: BASE_URL,
    locale: 'es-CO',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },

  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],

  // Levanta la aplicación en un puerto propio (3399) para no chocar con
  // `npm run dev`. Usa la misma base de datos del .env.
  webServer: {
    command: 'node src/app.js',
    url: `${BASE_URL}/login`,
    reuseExistingServer: false,
    timeout: 30_000,
    env: { NODE_ENV: 'test', APP_PORT: String(E2E_PORT) },
  },
});
