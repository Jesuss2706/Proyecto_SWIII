import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HeroComponent } from '../../shared/hero/hero.component';
import { AppointmentService } from '../../core/services/appointment.service';
import { MonthlyAppointmentsReport, MonthlyReportProfessional, SPECIALITY_LABELS } from '../../core/models';

type ChartMode = 'grouped' | 'stacked';

/** Una barra (o segmento) ya posicionada dentro del SVG. */
interface BarShape {
  key: string;
  d: string;
  color: string;
}

const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const MONTHS_LONG = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

/** Paleta categórica fija (orden validado para daltonismo). El color sigue al profesional, no a su posición. */
const SERIES_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const OTHER_COLOR = '#8a8f94';

// Geometría del SVG (coordenadas del viewBox).
const W = 960;
const H = 360;
const M = { top: 16, right: 12, bottom: 34, left: 44 };
const PLOT_W = W - M.left - M.right;
const PLOT_H = H - M.top - M.bottom;
const GROUP_W = PLOT_W / 12;
const GAP = 2;

/** Rectángulo con solo las esquinas superiores redondeadas (anclado a la base). */
function topRoundedRect(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0 || w <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return (
    `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} ` +
    `H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`
  );
}

/** Máximo "bonito" del eje y su paso (1, 2, 5 × 10^k), siempre enteros. */
function niceScale(max: number, targetTicks = 5): { max: number; step: number } {
  if (max <= 0) return { max: 5, step: 1 };
  const raw = max / targetTicks;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow);
  return { max: Math.ceil(max / step) * step, step };
}

@Component({
  selector: 'app-reporte-citas',
  imports: [FormsModule, HeroComponent],
  templateUrl: './reporte-citas.component.html',
  styleUrl: './reporte-citas.component.css',
})
export class ReporteCitasComponent {
  private appointments = inject(AppointmentService);

  protected readonly monthsShort = MONTHS_SHORT;
  protected readonly monthsLong = MONTHS_LONG;
  protected readonly specialityLabels = SPECIALITY_LABELS;
  protected readonly viewBox = `0 0 ${W} ${H}`;
  protected readonly plot = { left: M.left, right: W - M.right, top: M.top, bottom: M.top + PLOT_H };

  // ---- Filtros ----
  protected readonly years = signal<number[]>([new Date().getFullYear()]);
  protected readonly year = signal<number>(new Date().getFullYear());
  protected readonly includeCancelled = signal(false);
  protected readonly mode = signal<ChartMode>('grouped');
  /** Profesionales ocultos desde la leyenda. */
  protected readonly hidden = signal<ReadonlySet<number>>(new Set());

  // ---- Estado ----
  protected readonly report = signal<MonthlyAppointmentsReport | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Mes bajo el puntero (0..11) para el tooltip. */
  protected readonly hoverMonth = signal<number | null>(null);

  /** Todas las series con su color fijo (asignado por orden alfabético en el reporte). */
  protected readonly series = computed(() =>
    (this.report()?.professionals ?? []).map((p, i) => ({
      ...p,
      color: SERIES_COLORS[i] ?? OTHER_COLOR,
    })),
  );

  protected readonly visibleSeries = computed(() => {
    const hidden = this.hidden();
    return this.series().filter((s) => !hidden.has(s.codProf));
  });

  /** Totales por mes de lo que se ve (respeta los profesionales ocultos). */
  protected readonly visibleTotalsByMonth = computed(() =>
    MONTHS_SHORT.map((_, m) => this.visibleSeries().reduce((sum, s) => sum + s.counts[m], 0)),
  );

  protected readonly visibleTotal = computed(() => this.visibleTotalsByMonth().reduce((a, b) => a + b, 0));

  protected readonly metrics = computed(() => {
    const totals = this.visibleTotalsByMonth();
    const total = this.visibleTotal();
    const peak = Math.max(...totals);
    const peakMonth = total > 0 ? totals.indexOf(peak) : -1;
    const top = [...this.visibleSeries()].sort((a, b) => b.total - a.total)[0] ?? null;
    return {
      total,
      average: total / 12,
      peakMonth,
      peakCount: peak,
      topName: top && top.total > 0 ? top.name : null,
      topCount: top?.total ?? 0,
    };
  });

  /** Escala del eje Y según el modo. */
  private readonly scale = computed(() => {
    const visible = this.visibleSeries();
    const max =
      this.mode() === 'stacked'
        ? Math.max(0, ...this.visibleTotalsByMonth())
        : Math.max(0, ...visible.flatMap((s) => s.counts));
    return niceScale(max);
  });

  protected readonly yTicks = computed(() => {
    const { max, step } = this.scale();
    const ticks: { value: number; y: number }[] = [];
    for (let v = 0; v <= max; v += step) ticks.push({ value: v, y: this.y(v) });
    return ticks;
  });

  protected readonly monthCenters = MONTHS_SHORT.map((_, m) => M.left + GROUP_W * m + GROUP_W / 2);
  protected readonly monthColumns = MONTHS_SHORT.map((_, m) => ({ x: M.left + GROUP_W * m, w: GROUP_W }));

  protected readonly bars = computed<BarShape[]>(() => {
    const visible = this.visibleSeries();
    if (visible.length === 0) return [];
    const shapes: BarShape[] = [];

    if (this.mode() === 'grouped') {
      const n = visible.length;
      const barW = Math.min(26, (GROUP_W * 0.8 - GAP * (n - 1)) / n);
      const groupInner = barW * n + GAP * (n - 1);
      for (let m = 0; m < 12; m++) {
        const start = M.left + GROUP_W * m + (GROUP_W - groupInner) / 2;
        visible.forEach((s, i) => {
          const v = s.counts[m];
          if (v <= 0) return;
          const y = this.y(v);
          shapes.push({
            key: `${s.codProf}-${m}`,
            d: topRoundedRect(start + i * (barW + GAP), y, barW, this.y(0) - y, 4),
            color: s.color,
          });
        });
      }
    } else {
      const barW = Math.min(36, GROUP_W * 0.55);
      for (let m = 0; m < 12; m++) {
        const x = M.left + GROUP_W * m + (GROUP_W - barW) / 2;
        const withData = visible.filter((s) => s.counts[m] > 0);
        let acc = 0;
        withData.forEach((s, i) => {
          const bottom = this.y(acc);
          acc += s.counts[m];
          const top = this.y(acc);
          const isLast = i === withData.length - 1;
          // 2px de separación entre segmentos; solo el de arriba lleva esquinas redondeadas.
          const h = Math.max(0, bottom - top - (i > 0 ? GAP : 0));
          shapes.push({
            key: `${s.codProf}-${m}`,
            d: topRoundedRect(x, top, barW, h, isLast ? 4 : 0),
            color: s.color,
          });
        });
      }
    }
    return shapes;
  });

  /** Datos del tooltip para el mes bajo el puntero. */
  protected readonly tooltip = computed(() => {
    const m = this.hoverMonth();
    if (m == null) return null;
    const rows = this.visibleSeries()
      .map((s) => ({ name: s.name, color: s.color, value: s.counts[m] }))
      .sort((a, b) => b.value - a.value);
    const leftPct = (this.monthCenters[m] / W) * 100;
    return { month: MONTHS_LONG[m], total: this.visibleTotalsByMonth()[m], rows, leftPct, alignRight: m >= 8 };
  });

  constructor() {
    this.appointments.reportYears().subscribe({
      next: (years) => {
        if (years?.length) this.years.set(years);
      },
      error: () => {
        /* Si falla, se queda con el año actual. */
      },
    });
    this.load();
  }

  load() {
    this.loading.set(true);
    this.error.set(null);
    this.hoverMonth.set(null);
    this.appointments.monthlyReport(this.year(), this.includeCancelled()).subscribe({
      next: (report) => {
        this.report.set(report);
        this.hidden.set(new Set());
        this.loading.set(false);
      },
      error: (err) => {
        this.report.set(null);
        this.loading.set(false);
        this.error.set(
          err?.status === 403
            ? 'No tienes permisos para ver este reporte.'
            : (err?.error?.error ?? 'No fue posible generar el reporte. Intenta de nuevo.'),
        );
      },
    });
  }

  onYearChange(year: number) {
    this.year.set(Number(year));
    this.load();
  }

  onIncludeCancelledChange(value: boolean) {
    this.includeCancelled.set(value);
    this.load();
  }

  toggleSeries(codProf: number) {
    this.hidden.update((prev) => {
      const next = new Set(prev);
      if (next.has(codProf)) next.delete(codProf);
      else next.add(codProf);
      return next;
    });
  }

  showAll() {
    this.hidden.set(new Set());
  }

  isHidden(codProf: number) {
    return this.hidden().has(codProf);
  }

  isPeak(s: MonthlyReportProfessional, m: number) {
    return s.counts[m] > 0 && s.counts[m] === Math.max(...s.counts);
  }

  private y(value: number): number {
    return M.top + PLOT_H - (value / this.scale().max) * PLOT_H;
  }
}
