import { test as base, createBdd } from 'playwright-bdd';
import { BackendMock, E2EUser, MonthlyReport } from '../../support/mock-backend';

/**
 * Estado compartido entre los pasos de UN escenario (cada escenario arranca con uno nuevo).
 */
export class AceptacionContext {
  /** Reportes por año, armados desde la tabla de "Antecedentes". */
  reports: Record<number, MonthlyReport> = {};
  /** Usuario con el que se inició sesión. */
  user: E2EUser | null = null;
  /** Peticiones registradas por el backend simulado. */
  api: BackendMock | null = null;
}

export const test = base.extend<{ ctx: AceptacionContext }>({
  // eslint-disable-next-line no-empty-pattern
  ctx: async ({}, use) => {
    await use(new AceptacionContext());
  },
});

export const { Given, When, Then } = createBdd(test);
