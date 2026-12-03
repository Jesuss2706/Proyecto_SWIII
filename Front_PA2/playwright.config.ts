import { defineConfig, devices } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';

/**
 * Pruebas en navegador real con Playwright. Hay dos proyectos:
 *
 *  - e2e         e2e/*.spec.ts               flujos técnicos de punta a punta escritos en TypeScript.
 *  - aceptacion  e2e/aceptacion/*.feature    criterios de aceptación de la historia de usuario en
 *                                            Gherkin (Dado / Cuando / Entonces). playwright-bdd
 *                                            convierte cada escenario en una prueba de Playwright.
 *
 * Antes de las pruebas se levanta el front con "npm start" (o se reutiliza el que ya esté
 * corriendo en http://localhost:4200). Keycloak y el backend se simulan dentro de cada prueba
 * (ver e2e/support/mock-backend.ts): NO hace falta levantar Keycloak, el backend ni la BD.
 */

const aceptacionDir = defineBddConfig({
  features: 'e2e/aceptacion/*.feature',
  steps: 'e2e/aceptacion/steps/*.ts',
  outputDir: '.features-gen',
  language: 'es',
});

export default defineConfig({
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  retries: process.env['CI'] ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],

  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:4200',
    locale: 'es-CO',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { slowMo: process.env['SLOWMO'] ? Number(process.env['SLOWMO']) : 0 },
  },

  projects: [
    { name: 'e2e', testDir: './e2e', testIgnore: '**/aceptacion/**' },
    { name: 'aceptacion', testDir: aceptacionDir },
  ],

  webServer: {
    command: 'npm start',
    url: 'http://localhost:4200',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
