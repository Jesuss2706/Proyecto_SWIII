import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AdminMonitoreoComponent } from './admin-monitoreo.component';
import { environment } from '../../../environments/environment';
import { LoginEventsReport, MonitoringOverview } from '../../core/models';

const base = `${environment.apiUrl}/monitoring`;

function overview(partial: Partial<MonitoringOverview> = {}): MonitoringOverview {
  return {
    health: {
      status: 'ok',
      version: 'abcdef1234',
      timestamp: '2026-12-03T00:00:00Z',
      checks: {
        database: { status: 'up', latencyMs: 4 },
        keycloak: { status: 'up', latencyMs: 30 },
      },
      process: {
        uptimeSeconds: 3700,
        startedAt: '2026-12-03T00:00:00Z',
        memoryMb: { rss: 80, heapUsed: 30, heapTotal: 40 },
        loadAverage: [0, 0, 0],
        node: 'v22.0.0',
      },
    },
    http: { total: 120, '2xx': 100, '3xx': 0, '4xx': 18, '5xx': 2 },
    authRejections: { expired_token: 5, missing_token: 2 },
    ...partial,
  };
}

const report: LoginEventsReport = {
  days: 7,
  from: '2026-11-27',
  summary: {
    logins: 3,
    loginErrors: 2,
    logouts: 1,
    registers: 0,
    uniqueUsers: 2,
    failureRate: 0.4,
    countsByType: { LOGIN: 3, LOGIN_ERROR: 2, LOGOUT: 1 },
    topFailedUsers: [{ username: '1003', count: 2 }],
    byDay: [{ date: '2026-12-02', logins: 3, errors: 2 }],
  },
  events: [
    { time: '2026-12-02T10:00:00Z', type: 'LOGIN', username: '1001', userId: 'u1', clientId: 'piedraazul-front', ipAddress: '1.1.1.1', error: null },
    { time: '2026-12-02T10:01:00Z', type: 'LOGIN_ERROR', username: '1003', userId: null, clientId: 'piedraazul-front', ipAddress: '2.2.2.2', error: 'invalid_user_credentials' },
  ],
};

describe('AdminMonitoreoComponent', () => {
  let fixture: ComponentFixture<AdminMonitoreoComponent>;
  let httpMock: HttpTestingController;
  let el: HTMLElement;

  const q = (testId: string) => el.querySelector(`[data-testid="${testId}"]`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminMonitoreoComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminMonitoreoComponent);
    httpMock = TestBed.inject(HttpTestingController);
    el = fixture.nativeElement;
  });

  afterEach(() => {
    fixture.destroy();
    httpMock.verify();
  });

  function flush(o: MonitoringOverview | null, r: LoginEventsReport | null = report) {
    const ov = httpMock.expectOne(`${base}/overview`);
    o ? ov.flush(o) : ov.flush({ error: 'caído' }, { status: 503, statusText: 'Unavailable' });
    const ev = httpMock.expectOne((req) => req.url === `${base}/login-events`);
    r ? ev.flush(r) : ev.flush({ error: "falta el rol 'view-events'" }, { status: 502, statusText: 'Bad Gateway' });
    fixture.detectChanges();
  }

  it('muestra el sistema operativo con sus dependencias y contadores', () => {
    flush(overview());

    expect(q('global-status')?.textContent).toContain('Operativo');
    expect(q('dep-database')?.textContent).toContain('Arriba');
    expect(q('dep-keycloak')?.textContent).toContain('Keycloak');
    expect(q('errors-5xx')?.textContent?.trim()).toBe('2');
    expect(el.textContent).toContain('Token vencido: 5');
  });

  it('marca el sistema como degradado y la dependencia caída con su error', () => {
    flush(
      overview({
        health: {
          ...overview().health,
          status: 'error',
          checks: { database: { status: 'down', latencyMs: 3000, error: 'Timeout después de 3000 ms' } },
        },
      }),
    );

    expect(q('global-status')?.textContent).toContain('Degradado');
    expect(q('dep-database')?.textContent).toContain('Caída');
    expect(q('dep-database')?.textContent).toContain('Timeout');
  });

  it('avisa cuando el backend no responde', () => {
    flush(null);
    expect(q('backend-down')?.textContent).toContain('El backend no responde');
  });

  it('muestra el resumen y los eventos del login centralizado', () => {
    flush(overview());

    expect(q('logins')?.textContent?.trim()).toBe('3');
    expect(q('login-errors')?.textContent?.trim()).toBe('2');
    expect(q('top-failed')?.textContent).toContain('1003');
    expect(el.querySelectorAll('[data-testid="event-row"]').length).toBe(2);
  });

  it('el filtro "Solo errores" deja solo los eventos fallidos', () => {
    flush(overview());

    (el.querySelector('#only-errors') as HTMLInputElement).click();
    fixture.detectChanges();

    const rows = el.querySelectorAll('[data-testid="event-row"]');
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain('Login fallido');
  });

  it('cambiar el periodo vuelve a pedir los eventos con otros días', () => {
    flush(overview());

    const btn = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes('30 días'))!;
    btn.click();

    const req = httpMock.expectOne((r) => r.url === `${base}/login-events`);
    expect(req.request.params.get('days')).toBe('30');
    req.flush(report);
  });

  it('muestra el mensaje del backend si no se pueden leer los eventos de Keycloak', () => {
    flush(overview(), null);
    expect(q('events-error')?.textContent).toContain('view-events');
  });
});
