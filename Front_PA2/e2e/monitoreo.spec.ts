import { Page, expect, test } from '@playwright/test';
import { E2EUser, loginAs, mockBackend } from './support/mock-backend';

/**
 * PRUEBA END-TO-END — Panel de monitoreo del administrador.
 *
 * Un navegador real inicia sesión como Admin, entra a "Monitoreo" desde el menú y verifica
 * que se vea el estado de salud del backend y la actividad del login centralizado (Keycloak).
 * El backend y Keycloak se simulan a nivel de red (ver support/mock-backend.ts).
 */

const API = 'http://localhost:3000/api';

const admin: E2EUser = { cedUser: 1000000001, nameUser: 'Sofía', lastNameUser: 'Admin', roleUser: 'Admin' };
const paciente: E2EUser = { cedUser: 1000000009, nameUser: 'Valentina', lastNameUser: 'Pérez', roleUser: 'Patient' };

const today = new Date();
const daysAgo = (n: number) => {
  const d = new Date(today);
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
};

function overview(dbUp: boolean) {
  return {
    health: {
      status: dbUp ? 'ok' : 'error',
      version: '3f9c2a1b7d',
      timestamp: today.toISOString(),
      checks: {
        database: dbUp
          ? { status: 'up', latencyMs: 12 }
          : { status: 'down', latencyMs: 3001, error: 'Timeout después de 3000 ms' },
        keycloak: { status: 'up', latencyMs: 85 },
      },
      process: {
        uptimeSeconds: 15_840,
        startedAt: today.toISOString(),
        memoryMb: { rss: 96, heapUsed: 41, heapTotal: 58 },
        loadAverage: [0.12, 0.2, 0.18],
        node: 'v22.11.0',
      },
    },
    http: { total: 1284, '2xx': 1190, '3xx': 4, '4xx': 87, '5xx': dbUp ? 3 : 41 },
    authRejections: { expired_token: 34, missing_token: 19, forbidden_role: 6, invalid_token: 2 },
  };
}

const loginEvents = {
  days: 7,
  from: daysAgo(6),
  summary: {
    logins: 42,
    loginErrors: 7,
    logouts: 18,
    registers: 3,
    uniqueUsers: 15,
    failureRate: 0.143,
    countsByType: { LOGIN: 42, LOGIN_ERROR: 7, LOGOUT: 18, REGISTER: 3 },
    topFailedUsers: [
      { username: '1061987654', count: 4 },
      { username: '1002003004', count: 2 },
      { username: '(desconocido)', count: 1 },
    ],
    byDay: [
      { date: daysAgo(6), logins: 4, errors: 0 },
      { date: daysAgo(5), logins: 7, errors: 1 },
      { date: daysAgo(4), logins: 6, errors: 0 },
      { date: daysAgo(3), logins: 9, errors: 4 },
      { date: daysAgo(2), logins: 5, errors: 1 },
      { date: daysAgo(1), logins: 8, errors: 0 },
      { date: daysAgo(0), logins: 3, errors: 1 },
    ],
  },
  events: [
    { time: `${daysAgo(0)}T15:42:10Z`, type: 'LOGIN', username: '1000000001', userId: 'a1', clientId: 'piedraazul-front', ipAddress: '181.49.12.7', error: null },
    { time: `${daysAgo(0)}T15:40:02Z`, type: 'LOGIN_ERROR', username: '1061987654', userId: null, clientId: 'piedraazul-front', ipAddress: '190.85.3.21', error: 'invalid_user_credentials' },
    { time: `${daysAgo(0)}T14:12:55Z`, type: 'LOGOUT', username: '1002003004', userId: 'b2', clientId: 'piedraazul-front', ipAddress: '181.49.12.9', error: null },
    { time: `${daysAgo(1)}T20:03:31Z`, type: 'REGISTER', username: '1009998887', userId: 'c3', clientId: 'piedraazul-front', ipAddress: '186.30.4.2', error: null },
  ],
};

async function mockMonitoring(page: Page, { dbUp = true } = {}) {
  await page.route(`${API}/monitoring/overview`, (route) => route.fulfill({ json: overview(dbUp) }));
  await page.route(`${API}/monitoring/login-events**`, (route) => route.fulfill({ json: loginEvents }));
}

test.describe('Monitoreo (Admin)', () => {
  test('el admin ve la salud del sistema y la actividad del login desde el menú', async ({ page }) => {
    await mockBackend(page, { user: admin });
    await mockMonitoring(page);
    await loginAs(page, admin);

    await page.getByRole('link', { name: 'Monitoreo' }).click();

    await expect(page).toHaveURL(/\/admin\/monitoreo$/);
    await expect(page.getByTestId('global-status')).toContainText('Operativo');
    await expect(page.getByTestId('dep-database')).toContainText('Arriba');
    await expect(page.getByTestId('dep-keycloak')).toContainText('Arriba');
    await expect(page.getByTestId('logins')).toHaveText('42');
    await expect(page.getByTestId('login-errors')).toHaveText('7');
    await expect(page.getByTestId('top-failed')).toContainText('1061987654');
    await expect(page.getByTestId('event-row')).toHaveCount(4);

    await page.getByLabel('Solo errores').check();
    await expect(page.getByTestId('event-row')).toHaveCount(1);
    await expect(page.getByTestId('event-row')).toContainText('Login fallido');
  });

  test('si la base de datos se cae, el panel muestra el sistema degradado', async ({ page }) => {
    await mockBackend(page, { user: admin });
    await mockMonitoring(page, { dbUp: false });
    await loginAs(page, admin);
    await page.getByRole('link', { name: 'Monitoreo' }).click();

    await expect(page.getByTestId('global-status')).toContainText('Degradado');
    await expect(page.getByTestId('dep-database')).toContainText('Caída');
    await expect(page.getByTestId('dep-database')).toContainText('Timeout');
  });

  test('un paciente no ve el menú de monitoreo ni puede entrar por URL', async ({ page }) => {
    await mockBackend(page, { user: paciente });
    await loginAs(page, paciente);

    await expect(page.getByRole('button', { name: /Valentina/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Monitoreo' })).toHaveCount(0);

    await page.goto('/admin/monitoreo');
    await expect(page).not.toHaveURL(/\/admin\/monitoreo$/);
  });
});
