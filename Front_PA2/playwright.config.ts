import { defineConfig, devices } from '@playwright/test';

/**
 * Pruebas end-to-end (E2E) con Playwright.
 *
 * Playwright abre un navegador real y usa la aplicación Angular como lo haría una persona.
 * Antes de las pruebas levanta el front con "npm start" (o reutiliza el que ya tengas corriendo
 * en http://localhost:4200).
 *
 * Keycloak y el backend se simulan dentro de cada prueba (ver e2e/support/mock-backend.ts),
 * así que NO hace falta tener levantados Keycloak, el backend ni la base de datos.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  retries: process.env['CI'] ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],

  use: {
    baseURL: 'http://localhost:4200',
    locale: 'es-CO',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },

  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],

  webServer: {
    command: 'npm start',
    url: 'http://localhost:4200',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
