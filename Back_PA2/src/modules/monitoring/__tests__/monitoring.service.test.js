jest.mock('../../auth', () => ({ getLoginEvents: jest.fn() }));
jest.mock('../health.service', () => ({ readiness: jest.fn() }));

const auth = require('../../auth');
const { readiness } = require('../health.service');
const { register } = require('../../../shared/metrics');
const service = require('../monitoring.service');

const t = (iso) => new Date(iso).getTime();

const sampleEvents = [
  { time: t('2026-12-01T13:00:00Z'), type: 'LOGIN', userId: 'u1', details: { username: '1001' } },
  { time: t('2026-12-01T14:00:00Z'), type: 'LOGIN', userId: 'u1', details: { username: '1001' } },
  { time: t('2026-12-02T09:00:00Z'), type: 'LOGIN', userId: 'u2', details: { username: '1002' } },
  { time: t('2026-12-02T09:05:00Z'), type: 'LOGIN_ERROR', error: 'invalid_user_credentials', details: { username: '1003' } },
  { time: t('2026-12-02T09:06:00Z'), type: 'LOGIN_ERROR', error: 'invalid_user_credentials', details: { username: '1003' } },
  { time: t('2026-12-02T09:07:00Z'), type: 'LOGIN_ERROR', error: 'user_not_found', details: {} },
  { time: t('2026-12-02T10:00:00Z'), type: 'LOGOUT', userId: 'u2' },
  { time: t('2026-12-02T11:00:00Z'), type: 'REGISTER', userId: 'u3', details: { username: '1004' } },
];

describe('monitoring.service', () => {
  describe('summarize', () => {
    it('cuenta logins, fallos, usuarios únicos y la tasa de fallos', () => {
      const s = service.summarize(sampleEvents);

      expect(s).toMatchObject({
        logins: 3,
        loginErrors: 3,
        logouts: 1,
        registers: 1,
        uniqueUsers: 2,
        failureRate: 0.5,
      });
    });

    it('ordena los usuarios con más intentos fallidos', () => {
      expect(service.summarize(sampleEvents).topFailedUsers).toEqual([
        { username: '1003', count: 2 },
        { username: '(desconocido)', count: 1 },
      ]);
    });

    it('agrupa logins y errores por día', () => {
      expect(service.summarize(sampleEvents).byDay).toEqual([
        { date: '2026-12-01', logins: 2, errors: 0 },
        { date: '2026-12-02', logins: 1, errors: 3 },
      ]);
    });

    it('sin eventos devuelve ceros (sin dividir por cero)', () => {
      expect(service.summarize([])).toMatchObject({ logins: 0, loginErrors: 0, failureRate: 0, byDay: [] });
    });
  });

  describe('loginEvents', () => {
    it('consulta Keycloak desde hace N días y devuelve eventos limpios + resumen', async () => {
      auth.getLoginEvents.mockResolvedValue(sampleEvents.slice(3, 4));

      const res = await service.loginEvents({ days: '7', max: '50' });

      const call = auth.getLoginEvents.mock.calls[0][0];
      expect(call.max).toBe(50);
      expect(call.dateFrom).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(res.days).toBe(7);
      expect(res.events).toEqual([
        {
          time: '2026-12-02T09:05:00.000Z',
          type: 'LOGIN_ERROR',
          username: '1003',
          userId: null,
          clientId: null,
          ipAddress: null,
          error: 'invalid_user_credentials',
        },
      ]);
      expect(res.summary.loginErrors).toBe(1);
    });

    it.each([
      [{ days: 0 }],
      [{ days: 31 }],
      [{ days: 'abc' }],
      [{ max: 0 }],
      [{ max: 5000 }],
    ])('rechaza parámetros fuera de rango (%o) con 400', async (params) => {
      await expect(service.loginEvents(params)).rejects.toMatchObject({ statusCode: 400 });
      expect(auth.getLoginEvents).not.toHaveBeenCalled();
    });
  });

  describe('overview', () => {
    it('junta el health check con los contadores de peticiones y rechazos de auth', async () => {
      readiness.mockResolvedValue({ status: 'ok', checks: {} });
      register.getSingleMetric('http_requests_total').inc({ method: 'GET', route: '/x', status: '200' }, 4);
      register.getSingleMetric('http_requests_total').inc({ method: 'GET', route: '/x', status: '404' }, 2);
      register.getSingleMetric('http_requests_total').inc({ method: 'GET', route: '/x', status: '500' });
      register.getSingleMetric('auth_rejections_total').inc({ reason: 'expired_token' }, 3);

      const res = await service.overview();

      expect(res.health.status).toBe('ok');
      expect(res.http).toMatchObject({ total: 7, '2xx': 4, '4xx': 2, '5xx': 1 });
      expect(res.authRejections).toEqual({ expired_token: 3 });
    });
  });
});