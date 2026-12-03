/**
 * PRUEBA DE COMPONENTE — Pantalla "Citas por mes y profesional".
 *
 * Se renderiza el componente real de Angular (plantilla + lógica + estilos) en un DOM de prueba,
 * pero AISLADO del resto del sistema: el AppointmentService se reemplaza por un doble que
 * devuelve datos fijos. Así se verifica lo que ve y hace el usuario en esta pantalla
 * (cifras, gráfico, tabla, filtros) sin backend, sin Keycloak y sin base de datos.
 */
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ReporteCitasComponent } from './reporte-citas.component';
import { AppointmentService } from '../../core/services/appointment.service';
import { MonthlyAppointmentsReport } from '../../core/models';

const CURRENT_YEAR = new Date().getFullYear();

function buildReport(year: number): MonthlyAppointmentsReport {
  return {
    year,
    includeCancelled: false,
    total: 9,
    totalsByMonth: [3, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 2],
    professionals: [
      {
        codProf: 1,
        name: 'Carlos Muñoz',
        specialityProf: 'Physiotherapy',
        typeProf: 'Therapist',
        counts: [1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        total: 2,
      },
      {
        codProf: 2,
        name: 'Laura Gómez',
        specialityProf: 'Neural_Therapy',
        typeProf: 'Doctor',
        counts: [2, 0, 3, 0, 0, 0, 0, 0, 0, 0, 0, 2],
        total: 7,
      },
    ],
  };
}

function emptyReport(year: number): MonthlyAppointmentsReport {
  return { year, includeCancelled: false, total: 0, totalsByMonth: Array(12).fill(0), professionals: [] };
}

describe('ReporteCitasComponent (prueba de componente)', () => {
  let fixture: ComponentFixture<ReporteCitasComponent>;
  let el: HTMLElement;
  let api: {
    monthlyReport: ReturnType<typeof vi.fn>;
    reportYears: ReturnType<typeof vi.fn>;
  };

  /** Crea el componente y espera a que pinte. */
  async function render() {
    fixture = TestBed.createComponent(ReporteCitasComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function refresh() {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const text = (selector: string) => el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const all = (selector: string) => Array.from(el.querySelectorAll(selector));

  beforeEach(async () => {
    api = {
      monthlyReport: vi.fn((year: number) => of(buildReport(year))),
      reportYears: vi.fn(() => of([CURRENT_YEAR, CURRENT_YEAR - 1, 2010])),
    };

    await TestBed.configureTestingModule({
      imports: [ReporteCitasComponent],
      providers: [{ provide: AppointmentService, useValue: api }],
    }).compileComponents();
  });

  it('al abrir la pantalla pide el reporte del año actual y llena el selector de años', async () => {
    await render();

    expect(api.reportYears).toHaveBeenCalledTimes(1);
    expect(api.monthlyReport).toHaveBeenCalledWith(CURRENT_YEAR, false);

    const options = all('#r-year option').map((o) => o.textContent?.trim());
    expect(options).toEqual([String(CURRENT_YEAR), String(CURRENT_YEAR - 1), '2010']);
  });

  it('muestra las cifras clave: total, promedio, mes pico y médico con más citas', async () => {
    await render();

    const metrics = all('.pa-metric').map((m) => m.textContent?.replace(/\s+/g, ' ').trim());
    expect(metrics[0]).toContain('9');
    expect(metrics[0]).toContain(`Citas en ${CURRENT_YEAR}`);
    expect(metrics[1]).toContain('0.8'); // 9 / 12
    expect(metrics[2]).toContain('Marzo');
    expect(metrics[2]).toContain('(4)');
    expect(metrics[3]).toContain('Laura Gómez');
    expect(metrics[3]).toContain('(7)');
  });

  it('dibuja una barra por cada mes con citas de cada médico y una entrada de leyenda por médico', async () => {
    await render();

    // Valores > 0: Carlos (ene, mar) + Laura (ene, mar, dic) = 5 barras
    expect(all('.pa-chart-svg path')).toHaveLength(5);
    expect(all('.pa-chart-svg text').some((t) => t.textContent?.trim() === 'Ene')).toBe(true);

    const legend = all('.pa-legend-item').map((b) => b.textContent?.replace(/\s+/g, ' ').trim());
    expect(legend).toEqual(['Carlos Muñoz 2', 'Laura Gómez 7']);
  });

  it('llena la tabla con una fila por médico y la fila de totales', async () => {
    await render();

    const rows = all('.pa-report-table tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[1].textContent).toContain('Laura Gómez');
    expect(rows[1].textContent).toContain('Terapia neural');

    const lauraCells = Array.from(rows[1].querySelectorAll('td')).map((td) => td.textContent?.trim());
    expect(lauraCells).toEqual(['2', '0', '3', '0', '0', '0', '0', '0', '0', '0', '0', '2', '7']);

    const totals = all('.pa-report-table tfoot td').map((td) => td.textContent?.trim());
    expect(totals[0]).toBe('3');
    expect(totals[2]).toBe('4');
    expect(totals[12]).toBe('9');

    // El mes con más citas de Laura (marzo) va resaltado.
    expect(rows[1].querySelectorAll('td')[2].classList).toContain('is-peak');
  });

  it('al elegir otro año pide y muestra el reporte de ese año', async () => {
    await render();

    const select = el.querySelector<HTMLSelectElement>('#r-year')!;
    select.selectedIndex = 1; // año anterior
    select.dispatchEvent(new Event('change'));
    await refresh();

    expect(api.monthlyReport).toHaveBeenLastCalledWith(CURRENT_YEAR - 1, false);
    expect(text('.pa-table-title')).toContain(String(CURRENT_YEAR - 1));
  });

  it('muestra un mensaje cuando el año elegido no tiene citas (y no dibuja el gráfico)', async () => {
    api.monthlyReport.mockImplementation((year: number) =>
      of(year === 2010 ? emptyReport(2010) : buildReport(year))
    );
    await render();

    const select = el.querySelector<HTMLSelectElement>('#r-year')!;
    select.selectedIndex = 2; // 2010
    select.dispatchEvent(new Event('change'));
    await refresh();

    expect(el.textContent).toContain('No hay citas registradas en 2010.');
    expect(el.querySelector('.pa-chart-svg')).toBeNull();
    expect(el.querySelector('.pa-report-table')).toBeNull();
  });

  it('al marcar "Incluir citas canceladas" vuelve a pedir el reporte incluyéndolas', async () => {
    await render();

    const checkbox = el.querySelector<HTMLInputElement>('#r-cancelled')!;
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change'));
    await refresh();

    expect(api.monthlyReport).toHaveBeenLastCalledWith(CURRENT_YEAR, true);
  });

  it('al hacer clic en un médico de la leyenda lo oculta del gráfico, la tabla y los totales', async () => {
    await render();

    const laura = all('.pa-legend-item')[1] as HTMLButtonElement;
    laura.click();
    await refresh();

    expect(laura.classList).toContain('is-off');
    expect(all('.pa-report-table tbody tr')).toHaveLength(1);
    expect(all('.pa-chart-svg path')).toHaveLength(2); // solo las de Carlos
    expect(all('.pa-report-table tfoot td').at(-1)?.textContent?.trim()).toBe('2');

    // "Mostrar todos" lo devuelve.
    (el.querySelector('.btn-link') as HTMLButtonElement).click();
    await refresh();
    expect(all('.pa-report-table tbody tr')).toHaveLength(2);
  });

  it('cambia entre barras agrupadas y apiladas', async () => {
    await render();

    const [grouped, stacked] = all('.pa-seg-btn') as HTMLButtonElement[];
    expect(grouped.getAttribute('aria-pressed')).toBe('true');

    stacked.click();
    await refresh();

    expect(stacked.getAttribute('aria-pressed')).toBe('true');
    expect(all('.pa-chart-svg path')).toHaveLength(5); // mismas barras, ahora apiladas
  });

  it('muestra un mensaje claro si el usuario no tiene permisos', async () => {
    api.monthlyReport.mockReturnValue(throwError(() => ({ status: 403 })));
    await render();

    expect(text('.alert-danger')).toContain('No tienes permisos para ver este reporte.');
    expect(el.querySelector('.pa-chart-svg')).toBeNull();
  });
});
