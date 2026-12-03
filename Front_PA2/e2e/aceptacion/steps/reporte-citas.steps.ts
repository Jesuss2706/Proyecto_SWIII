import { expect } from '@playwright/test';
import { DataTable } from 'playwright-bdd';
import { E2EUser, MonthlyReport, emptyReport, loginAs, mockBackend } from '../../support/mock-backend';
import { Given, Then, When } from './fixtures';

/**
 * Implementación de los pasos de reporte-citas.feature.
 * Cada frase del .feature se traduce aquí en acciones y verificaciones sobre el navegador real.
 */

// ---------------------------------------------------------------------------
// Datos de apoyo
// ---------------------------------------------------------------------------

const CURRENT_YEAR = new Date().getFullYear();
const EMPTY_YEAR = 2015;

const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** "en curso" -> año actual, "anterior" -> año pasado, "2015" -> 2015 */
function resolveYear(text: string): number {
  const value = text.trim().toLowerCase();
  if (value === 'en curso') return CURRENT_YEAR;
  if (value === 'anterior') return CURRENT_YEAR - 1;
  const year = Number(value);
  if (!Number.isInteger(year)) throw new Error(`Año no reconocido en el escenario: "${text}"`);
  return year;
}

function monthIndex(name: string): number {
  const index = MONTHS.indexOf(name.trim().toLowerCase());
  if (index < 0) throw new Error(`Mes no reconocido en el escenario: "${name}"`);
  return index;
}

/** Personas que usan el sistema según el rol que menciona el escenario. */
const USERS: Record<string, E2EUser> = {
  médico: { cedUser: 1001001001, nameUser: 'Laura', lastNameUser: 'Gómez', roleUser: 'Professional' },
  terapista: { cedUser: 1001001002, nameUser: 'Carlos', lastNameUser: 'Muñoz', roleUser: 'Professional' },
  administrador: { cedUser: 1001001003, nameUser: 'Admin', lastNameUser: 'Piedra Azul', roleUser: 'Admin' },
  paciente: { cedUser: 1000000009, nameUser: 'Valentina', lastNameUser: 'Pérez', roleUser: 'Patient' },
  agendador: { cedUser: 1001001004, nameUser: 'Sofía', lastNameUser: 'Rojas', roleUser: 'Scheduler' },
};

function userFor(role: string): E2EUser {
  const user = USERS[role.trim().toLowerCase()];
  if (!user) throw new Error(`Rol no reconocido en el escenario: "${role}"`);
  return user;
}

const reportYears = () => [CURRENT_YEAR, CURRENT_YEAR - 1, EMPTY_YEAR];

// ---------------------------------------------------------------------------
// Dado (contexto)
// ---------------------------------------------------------------------------

Given('que en el sistema hay citas registradas así:', async ({ ctx }, table: DataTable) => {
  const reports: Record<number, MonthlyReport> = {};

  for (const row of table.hashes()) {
    const year = resolveYear(row['año']);
    const report = (reports[year] ??= emptyReport(year));

    let prof = report.professionals.find((p) => p.name === row['médico']);
    if (!prof) {
      prof = {
        codProf: report.professionals.length + 1,
        name: row['médico'],
        specialityProf: row['especialidad'],
        typeProf: null,
        counts: Array(12).fill(0),
        total: 0,
      };
      report.professionals.push(prof);
    }

    const m = monthIndex(row['mes']);
    const citas = Number(row['citas']);
    prof.counts[m] += citas;
    prof.total += citas;
    report.totalsByMonth[m] += citas;
    report.total += citas;
  }

  // Igual que el backend: médicos ordenados por nombre.
  for (const report of Object.values(reports)) {
    report.professionals.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }
  ctx.reports = reports;
});

Given('que inicié sesión como {string}', async ({ page, ctx }, role: string) => {
  ctx.user = userFor(role);
  ctx.api = await mockBackend(page, { user: ctx.user, years: reportYears(), reports: ctx.reports });
  await loginAs(page, ctx.user);
  // La sesión quedó iniciada cuando el menú muestra el nombre de la persona.
  await expect(page.getByRole('button', { name: `${ctx.user.nameUser} ${ctx.user.lastNameUser}` })).toBeVisible();
});

Given('que no he iniciado sesión', async ({ page, ctx }) => {
  // El backend queda listo para cuando la persona inicie sesión más adelante.
  ctx.api = await mockBackend(page, { user: USERS['médico'], years: reportYears(), reports: ctx.reports });
});

// ---------------------------------------------------------------------------
// Cuando (acciones)
// ---------------------------------------------------------------------------

async function openReportsFromMenu({ page }: { page: import('@playwright/test').Page }) {
  await page.getByRole('link', { name: 'Reportes', exact: true }).click();
  await expect(page).toHaveURL(/\/reportes\/citas$/);
  await expect(page.locator('#r-year option')).not.toHaveCount(0);
}

When('entro a {string} desde el menú', async ({ page }, _option: string) => openReportsFromMenu({ page }));
Given('entré a {string} desde el menú', async ({ page }, _option: string) => openReportsFromMenu({ page }));

When('elijo el año {string}', async ({ page }, yearText: string) => {
  await page.getByLabel('Año').selectOption({ label: String(resolveYear(yearText)) });
});

When('marco la opción {string}', async ({ page }, label: string) => {
  await page.getByLabel(label).check();
});

When('abro la dirección {string}', async ({ page }, path: string) => {
  await page.goto(path);
});

When('inicio sesión como {string} en el formulario', async ({ page }, role: string) => {
  const user = userFor(role);
  await page.getByLabel('Número de cédula').fill(String(user.cedUser));
  await page.getByLabel('Contraseña').fill('Clave123*');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
});

// ---------------------------------------------------------------------------
// Entonces (resultados esperados)
// ---------------------------------------------------------------------------

Then('veo el reporte del año {string}', async ({ page }, yearText: string) => {
  const year = resolveYear(yearText);
  await expect(page).toHaveURL(/\/reportes\/citas$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Citas por mes y profesional' })).toBeVisible();
  await expect(page.locator('#r-year option:checked')).toHaveText(String(year));
  await expect(page.getByRole('heading', { name: `Citas por mes y profesional · ${year}` })).toBeVisible();
});

Then('el total de citas del año es {int}', async ({ page }, total: number) => {
  await expect(page.locator('.pa-metric-value').nth(0)).toHaveText(String(total));
});

Then('el mes con más citas es {string}', async ({ page }, month: string) => {
  await expect(page.locator('.pa-metric-value').nth(2)).toHaveText(month);
});

Then('la leyenda del gráfico muestra a los médicos {string}', async ({ page }, names: string) => {
  const expected = names.split(',').map((n) => n.trim());
  const items = page.locator('.pa-legend-item');
  await expect(items).toHaveCount(expected.length);
  for (const [i, name] of expected.entries()) {
    await expect(items.nth(i)).toContainText(name);
  }
});

Then('el gráfico tiene {int} barras', async ({ page }, bars: number) => {
  await expect(page.getByRole('img', { name: /Gráfico de barras de citas/ }).locator('path')).toHaveCount(bars);
});

Then('la tabla del reporte muestra estas cantidades:', async ({ page }, table: DataTable) => {
  for (const row of table.hashes()) {
    const tr = page.locator('.pa-report-table tbody tr').filter({ hasText: row['médico'] });
    await expect(tr).toHaveCount(1);
    await expect(tr.locator('td').nth(monthIndex(row['mes']))).toHaveText(row['citas']);
  }
});

Then('en el reporte no aparece {string}', async ({ page }, name: string) => {
  await expect(page.locator('.pa-legend')).not.toContainText(name);
  await expect(page.locator('.pa-report-table')).not.toContainText(name);
});

Then('veo el mensaje {string}', async ({ page }, message: string) => {
  await expect(page.getByText(message)).toBeVisible();
});

Then('no se dibuja el gráfico', async ({ page }) => {
  await expect(page.locator('.pa-chart-svg')).toHaveCount(0);
  await expect(page.locator('.pa-report-table')).toHaveCount(0);
});

Then('el reporte indica {string}', async ({ page }, text: string) => {
  await expect(page.getByText(text, { exact: true })).toBeVisible();
});

Then('veo la opción {string} en el menú', async ({ page }, option: string) => {
  await expect(page.getByRole('link', { name: option, exact: true })).toBeVisible();
});

Then('no veo la opción {string} en el menú', async ({ page }, option: string) => {
  await expect(page.getByRole('link', { name: option, exact: true })).toHaveCount(0);
});

Then('la aplicación me lleva a la página de inicio', async ({ page, ctx }) => {
  await expect(page).toHaveURL(/\/$/);
  // Y nunca llegó a pedir los datos del reporte.
  expect(ctx.api?.reportRequests ?? []).toHaveLength(0);
});

Then('la aplicación me pide iniciar sesión', async ({ page }) => {
  await expect(page).toHaveURL(/\/ingresar\?volverA=%2Freportes%2Fcitas/);
  await expect(page.getByRole('heading', { name: 'Entra a tu cuenta' })).toBeVisible();
});
