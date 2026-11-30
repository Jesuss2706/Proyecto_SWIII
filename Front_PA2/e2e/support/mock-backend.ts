import { Page, Request } from '@playwright/test';

/**
 * Simula Keycloak y el backend a nivel de red: el navegador hace las peticiones HTTP reales
 * y Playwright las responde aquí. La aplicación Angular corre completa y sin cambios
 * (login, interceptor, guards, rutas y pantallas).
 */

const API = 'http://localhost:3000/api';
const KEYCLOAK = 'http://localhost:8080/realms/piedraazul/protocol/openid-connect';

export type Role = 'Professional' | 'Admin' | 'Scheduler' | 'Patient';

export interface E2EUser {
  cedUser: number;
  nameUser: string;
  lastNameUser: string;
  roleUser: Role;
}

export interface MonthlyReport {
  year: number;
  includeCancelled: boolean;
  total: number;
  totalsByMonth: number[];
  professionals: {
    codProf: number;
    name: string;
    specialityProf: string | null;
    typeProf: string | null;
    counts: number[];
    total: number;
  }[];
}

interface MockOptions {
  /** Usuario que devuelve GET /auth/me después de iniciar sesión. */
  user: E2EUser;
  /** Años que ofrece el selector. */
  years?: number[];
  /** Reporte que devuelve el backend para cada año (si falta, se responde vacío). */
  reports?: Record<number, MonthlyReport>;
}

export interface BackendMock {
  /** Peticiones que la app le hizo al endpoint del reporte (para verificarlas). */
  reportRequests: Request[];
}

export function emptyReport(year: number): MonthlyReport {
  return { year, includeCancelled: false, total: 0, totalsByMonth: Array(12).fill(0), professionals: [] };
}

export async function mockBackend(page: Page, { user, years = [], reports = {} }: MockOptions): Promise<BackendMock> {
  const reportRequests: Request[] = [];

  // 1) Cualquier otra llamada al backend (portada, listas, etc.) responde vacío.
  //    Se registra primero porque Playwright revisa las rutas de la última a la primera.
  await page.route(`${API}/**`, (route) => route.fulfill({ json: [] }));

  // 2) Keycloak: login con cédula y contraseña -> tokens de prueba.
  await page.route(`${KEYCLOAK}/token`, (route) =>
    route.fulfill({ json: { access_token: 'e2e-access-token', refresh_token: 'e2e-refresh-token', expires_in: 300 } })
  );
  await page.route(`${KEYCLOAK}/logout`, (route) => route.fulfill({ status: 204, body: '' }));

  // 3) Usuario en sesión.
  await page.route(`${API}/auth/me`, (route) =>
    route.fulfill({ json: { codUser: 1, statusUser: 'Active', ...user } })
  );

  // 4) Reporte de citas: el backend real solo deja entrar a médicos y administradores.
  const canSeeReports = user.roleUser === 'Professional' || user.roleUser === 'Admin';

  await page.route(`${API}/appointments/reports/years`, (route) =>
    canSeeReports
      ? route.fulfill({ json: years })
      : route.fulfill({ status: 403, json: { error: 'No tienes permisos para esta acción' } })
  );

  await page.route(`${API}/appointments/reports/monthly-by-professional**`, (route) => {
    reportRequests.push(route.request());
    if (!canSeeReports) {
      return route.fulfill({ status: 403, json: { error: 'No tienes permisos para esta acción' } });
    }
    const url = new URL(route.request().url());
    const year = Number(url.searchParams.get('year'));
    const includeCancelled = url.searchParams.get('includeCancelled') === 'true';
    const report = reports[year] ?? emptyReport(year);
    return route.fulfill({ json: { ...report, includeCancelled } });
  });

  return { reportRequests };
}

/** Inicia sesión por el formulario de la aplicación, como lo haría la persona. */
export async function loginAs(page: Page, user: E2EUser, password = 'Clave123*') {
  await page.goto('/ingresar');
  await page.getByLabel('Número de cédula').fill(String(user.cedUser));
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}
