import { expect, test } from '@playwright/test';
import { E2EUser, MonthlyReport, emptyReport, loginAs, mockBackend } from './support/mock-backend';

/**
 * PRUEBA END-TO-END — Historia de usuario:
 *
 *   "Yo como médico/terapista necesito generar un reporte gráfico de cantidad de citas
 *    por mes y médico para analizar la cantidad de citas. El sistema debe permitir
 *    elegir un año específico para procesar el reporte."
 *
 * Un navegador real recorre la aplicación completa: inicia sesión por el formulario, navega
 * por el menú, usa el selector de año y lee lo que aparece en pantalla. Cada escenario está
 * escrito como criterio de aceptación (Dado / Cuando / Entonces).
 */

const CURRENT_YEAR = new Date().getFullYear();
const PREVIOUS_YEAR = CURRENT_YEAR - 1;
const EMPTY_YEAR = 2015;

const medico: E2EUser = { cedUser: 1001001001, nameUser: 'Laura', lastNameUser: 'Gómez', roleUser: 'Professional' };
const paciente: E2EUser = { cedUser: 1000000009, nameUser: 'Valentina', lastNameUser: 'Pérez', roleUser: 'Patient' };

const m = (values: Partial<Record<number, number>>) => Array.from({ length: 12 }, (_, i) => values[i] ?? 0);

const reporteActual: MonthlyReport = {
  year: CURRENT_YEAR,
  includeCancelled: false,
  total: 12,
  totalsByMonth: m({ 0: 3, 2: 6, 10: 3 }),
  professionals: [
    {
      codProf: 2,
      name: 'Carlos Muñoz',
      specialityProf: 'Physiotherapy',
      typeProf: 'Therapist',
      counts: m({ 0: 1, 2: 2, 10: 1 }),
      total: 4,
    },
    {
      codProf: 1,
      name: 'Laura Gómez',
      specialityProf: 'Neural_Therapy',
      typeProf: 'Doctor',
      counts: m({ 0: 2, 2: 4, 10: 2 }),
      total: 8,
    },
  ],
};

const reporteAnterior: MonthlyReport = {
  year: PREVIOUS_YEAR,
  includeCancelled: false,
  total: 5,
  totalsByMonth: m({ 6: 5 }),
  professionals: [
    {
      codProf: 3,
      name: 'Ana Paz',
      specialityProf: 'Chiropractor',
      typeProf: 'Doctor',
      counts: m({ 6: 5 }),
      total: 5,
    },
  ],
};

test.describe('Reporte gráfico de citas por mes y médico', () => {
  test('el médico genera el reporte del año actual desde el menú', async ({ page }) => {
    const api = await mockBackend(page, {
      user: medico,
      years: [CURRENT_YEAR, PREVIOUS_YEAR, EMPTY_YEAR],
      reports: { [CURRENT_YEAR]: reporteActual, [PREVIOUS_YEAR]: reporteAnterior },
    });

    await test.step('Dado que soy un médico que inició sesión', async () => {
      await loginAs(page, medico);
      await expect(page.getByRole('button', { name: 'Laura Gómez' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Reportes' })).toBeVisible();
    });

    await test.step('Cuando entro a "Reportes" desde el menú', async () => {
      await page.getByRole('link', { name: 'Reportes' }).click();
      await expect(page).toHaveURL(/\/reportes\/citas$/);
    });

    await test.step('Entonces veo el reporte del año actual con su gráfico, cifras y tabla', async () => {
      await expect(page.getByRole('heading', { name: 'Citas por mes y profesional', level: 1 })).toBeVisible();
      await expect(page.getByLabel('Año')).toHaveValue(/.+/);
      await expect(page.locator('#r-year option:checked')).toHaveText(String(CURRENT_YEAR));

      // Cifras clave
      const metrics = page.locator('.pa-metric');
      await expect(metrics.nth(0)).toContainText('12');
      await expect(metrics.nth(0)).toContainText(`Citas en ${CURRENT_YEAR}`);
      await expect(metrics.nth(2)).toContainText('Marzo');
      await expect(metrics.nth(3)).toContainText('Laura Gómez');

      // Gráfico: una barra por cada mes con citas de cada médico (3 + 3)
      const chart = page.getByRole('img', { name: `Gráfico de barras de citas por mes y profesional en ${CURRENT_YEAR}` });
      await expect(chart).toBeVisible();
      await expect(chart.locator('path')).toHaveCount(6);

      // Tabla: una fila por médico y el total del año
      const rows = page.locator('.pa-report-table tbody tr');
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(1)).toContainText('Laura Gómez');
      await expect(page.locator('.pa-report-table tfoot td').last()).toHaveText('12');
    });

    await test.step('Y la app pidió el año actual al backend con el token de la sesión', async () => {
      const request = api.reportRequests[0];
      expect(new URL(request.url()).searchParams.get('year')).toBe(String(CURRENT_YEAR));
      expect(request.headers()['authorization']).toBe('Bearer e2e-access-token');
    });
  });

  test('el médico elige otro año y el reporte se procesa para ese año', async ({ page }) => {
    const api = await mockBackend(page, {
      user: medico,
      years: [CURRENT_YEAR, PREVIOUS_YEAR, EMPTY_YEAR],
      reports: { [CURRENT_YEAR]: reporteActual, [PREVIOUS_YEAR]: reporteAnterior },
    });

    await test.step('Dado que soy un médico viendo el reporte del año actual', async () => {
      await loginAs(page, medico);
      await page.getByRole('link', { name: 'Reportes' }).click();
      await expect(page.locator('.pa-report-table tbody tr')).toHaveCount(2);
    });

    await test.step(`Cuando elijo el año ${PREVIOUS_YEAR}`, async () => {
      await page.getByLabel('Año').selectOption({ label: String(PREVIOUS_YEAR) });
    });

    await test.step(`Entonces el gráfico, las cifras y la tabla muestran solo las citas de ${PREVIOUS_YEAR}`, async () => {
      await expect(page.getByRole('heading', { name: `Citas por mes y profesional · ${PREVIOUS_YEAR}` })).toBeVisible();
      await expect(page.locator('.pa-metric').nth(0)).toContainText(`Citas en ${PREVIOUS_YEAR}`);
      await expect(page.locator('.pa-metric').nth(2)).toContainText('Julio');

      const rows = page.locator('.pa-report-table tbody tr');
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText('Ana Paz');
      await expect(page.locator('.pa-chart-svg path')).toHaveCount(1);
      // Los médicos del año actual ya no aparecen en la leyenda ni en la tabla
      await expect(page.locator('.pa-legend')).not.toContainText('Laura Gómez');
      await expect(page.locator('.pa-report-table')).not.toContainText('Carlos Muñoz');

      expect(api.reportRequests.map((r) => new URL(r.url()).searchParams.get('year'))).toEqual([
        String(CURRENT_YEAR),
        String(PREVIOUS_YEAR),
      ]);
    });
  });

  test('si el año elegido no tiene citas, el médico ve un aviso en lugar del gráfico', async ({ page }) => {
    await mockBackend(page, {
      user: medico,
      years: [CURRENT_YEAR, PREVIOUS_YEAR, EMPTY_YEAR],
      reports: { [CURRENT_YEAR]: reporteActual, [EMPTY_YEAR]: emptyReport(EMPTY_YEAR) },
    });

    await test.step('Dado que soy un médico en la pantalla de reportes', async () => {
      await loginAs(page, medico);
      await page.getByRole('link', { name: 'Reportes' }).click();
      await expect(page.locator('.pa-chart-svg')).toBeVisible();
    });

    await test.step(`Cuando elijo el año ${EMPTY_YEAR}, en el que no hubo citas`, async () => {
      await page.getByLabel('Año').selectOption({ label: String(EMPTY_YEAR) });
    });

    await test.step('Entonces veo que no hay citas registradas y no se dibuja el gráfico', async () => {
      await expect(page.getByText(`No hay citas registradas en ${EMPTY_YEAR}.`)).toBeVisible();
      await expect(page.locator('.pa-metric').nth(0)).toContainText('0');
      await expect(page.locator('.pa-chart-svg')).toHaveCount(0);
      await expect(page.locator('.pa-report-table')).toHaveCount(0);
    });
  });

  test('el médico puede incluir las citas canceladas en el reporte', async ({ page }) => {
    const api = await mockBackend(page, {
      user: medico,
      years: [CURRENT_YEAR],
      reports: { [CURRENT_YEAR]: reporteActual },
    });

    await loginAs(page, medico);
    await page.getByRole('link', { name: 'Reportes' }).click();
    await expect(page.getByText('Sin contar citas canceladas')).toBeVisible();

    await page.getByLabel('Incluir citas canceladas').check();

    await expect(page.getByText('Incluye citas canceladas')).toBeVisible();
    expect(new URL(api.reportRequests.at(-1)!.url()).searchParams.get('includeCancelled')).toBe('true');
  });

  test('un paciente no tiene acceso al reporte', async ({ page }) => {
    const api = await mockBackend(page, { user: paciente });

    await test.step('Dado que soy un paciente que inició sesión', async () => {
      await loginAs(page, paciente);
      // El menú muestra su nombre: la sesión quedó iniciada
      await expect(page.getByRole('button', { name: 'Valentina Pérez' })).toBeVisible();
    });

    await test.step('Entonces no veo la opción "Reportes" en el menú', async () => {
      await expect(page.getByRole('link', { name: 'Reportes' })).toHaveCount(0);
    });

    await test.step('Y si escribo la dirección del reporte, la app me devuelve al inicio sin pedir datos', async () => {
      await page.goto('/reportes/citas');
      await expect(page).toHaveURL(/\/$/);
      expect(api.reportRequests).toHaveLength(0);
    });
  });

  test('sin iniciar sesión, la app pide ingresar y luego lleva al reporte', async ({ page }) => {
    await mockBackend(page, {
      user: medico,
      years: [CURRENT_YEAR],
      reports: { [CURRENT_YEAR]: reporteActual },
    });

    await test.step('Dado que no he iniciado sesión, cuando abro la dirección del reporte', async () => {
      await page.goto('/reportes/citas');
    });

    await test.step('Entonces la app me lleva al formulario de ingreso', async () => {
      await expect(page).toHaveURL(/\/ingresar\?volverA=%2Freportes%2Fcitas/);
    });

    await test.step('Y al ingresar como médico vuelvo directamente al reporte', async () => {
      await page.getByLabel('Número de cédula').fill(String(medico.cedUser));
      await page.getByLabel('Contraseña').fill('Clave123*');
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();

      await expect(page).toHaveURL(/\/reportes\/citas$/);
      await expect(page.locator('.pa-report-table tbody tr')).toHaveCount(2);
    });
  });
});
