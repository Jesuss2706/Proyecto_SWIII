import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, PercentPipe } from '@angular/common';
import { HeroComponent } from '../../shared/hero/hero.component';
import { MonitoringService } from '../../core/services/monitoring.service';
import { LoginEvent, LoginEventsReport, MonitoringOverview } from '../../core/models';

/** Cada cuánto se refresca el estado del sistema (ms). */
export const REFRESH_MS = 30_000;

const EVENT_LABELS: Record<string, string> = {
  LOGIN: 'Inicio de sesión',
  LOGIN_ERROR: 'Login fallido',
  LOGOUT: 'Cierre de sesión',
  LOGOUT_ERROR: 'Error al cerrar sesión',
  REGISTER: 'Registro',
  REGISTER_ERROR: 'Registro fallido',
  CODE_TO_TOKEN_ERROR: 'Error al emitir token',
  REFRESH_TOKEN_ERROR: 'Error al renovar sesión',
};

const REJECTION_LABELS: Record<string, string> = {
  missing_token: 'Sin token',
  invalid_token: 'Token inválido',
  expired_token: 'Token vencido',
  wrong_client: 'Token de otra aplicación',
  no_role: 'Usuario sin rol',
  forbidden_role: 'Rol sin permiso',
};

const DEPENDENCY_LABELS: Record<string, string> = {
  database: 'Base de datos (PostgreSQL)',
  keycloak: 'Keycloak (login centralizado)',
};

@Component({
  selector: 'app-admin-monitoreo',
  imports: [HeroComponent, DatePipe, DecimalPipe, PercentPipe],
  templateUrl: './admin-monitoreo.component.html',
  styleUrl: './admin-monitoreo.component.css',
})
export class AdminMonitoreoComponent {
  private monitoring = inject(MonitoringService);

  // ---- Estado del sistema ----
  protected readonly overview = signal<MonitoringOverview | null>(null);
  protected readonly overviewError = signal<string | null>(null);
  protected readonly lastUpdate = signal<Date | null>(null);

  // ---- Login centralizado ----
  protected readonly days = signal(7);
  protected readonly onlyErrors = signal(false);
  protected readonly report = signal<LoginEventsReport | null>(null);
  protected readonly eventsLoading = signal(true);
  protected readonly eventsError = signal<string | null>(null);

  protected readonly dependencies = computed(() =>
    Object.entries(this.overview()?.health.checks ?? {}).map(([name, check]) => ({
      name,
      label: DEPENDENCY_LABELS[name] ?? name,
      ...check,
    })),
  );

  protected readonly rejections = computed(() =>
    Object.entries(this.overview()?.authRejections ?? {})
      .map(([reason, count]) => ({ reason, label: REJECTION_LABELS[reason] ?? reason, count }))
      .sort((a, b) => b.count - a.count),
  );

  protected readonly totalRejections = computed(() =>
    this.rejections().reduce((sum, r) => sum + r.count, 0),
  );

  protected readonly visibleEvents = computed(() => {
    const events = this.report()?.events ?? [];
    return this.onlyErrors() ? events.filter((e) => this.isError(e)) : events;
  });

  /** Barra más alta del gráfico por día = 100 %. */
  protected readonly maxPerDay = computed(() =>
    Math.max(1, ...(this.report()?.summary.byDay ?? []).map((d) => d.logins + d.errors)),
  );

  constructor() {
    this.refreshOverview();
    this.loadEvents();

    const timer = setInterval(() => this.refreshOverview(), REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  refreshOverview() {
    this.monitoring.overview().subscribe({
      next: (res) => {
        this.overview.set(res);
        this.overviewError.set(null);
        this.lastUpdate.set(new Date());
      },
      error: (err) => {
        this.overviewError.set(err?.error?.error ?? 'No fue posible consultar el estado del backend.');
        this.lastUpdate.set(new Date());
      },
    });
  }

  setDays(days: number) {
    this.days.set(days);
    this.loadEvents();
  }

  loadEvents() {
    this.eventsLoading.set(true);
    this.eventsError.set(null);
    this.monitoring.loginEvents(this.days()).subscribe({
      next: (res) => {
        this.report.set(res);
        this.eventsLoading.set(false);
      },
      error: (err) => {
        this.report.set(null);
        this.eventsError.set(err?.error?.error ?? 'No fue posible consultar los eventos de login.');
        this.eventsLoading.set(false);
      },
    });
  }

  protected eventLabel(type: string): string {
    return EVENT_LABELS[type] ?? type;
  }

  protected isError(e: LoginEvent): boolean {
    return e.type.endsWith('_ERROR');
  }

  protected uptime(seconds: number): string {
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (d) return `${d} d ${h} h`;
    if (h) return `${h} h ${m} min`;
    return `${m} min`;
  }

  protected barHeight(value: number): number {
    return Math.round((value / this.maxPerDay()) * 100);
  }
}
