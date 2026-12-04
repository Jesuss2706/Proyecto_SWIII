/**
 * PRUEBA DE COMPONENTE (backend) — Monitoreo.
 *
 * Se levanta la aplicación Express REAL y se prueba por HTTP (supertest):
 *   - health checks: /health, /health/live, /health/ready (200 / 503)
 *   - métricas Prometheus: /metrics
 *   - correlation ID: cabecera X-Request-Id
 *   - panel del Admin: /api/monitoring/overview y /api/monitoring/login-events
 *     (con verificación real del JWT y del rol)
 *
 * Se simula lo que queda afuera del componente: la base de datos (sequelize.query),
 * Keycloak (fetch del .well-known y la consulta de eventos) y sus llaves (jwks-rsa).
 */
jest.mock('jwks-rsa', () => require('../helpers/test-auth').jwksRsaMock);
jest.mock('../../src/config/db', () => {
  const actual = jest.requireActual('../../src/config/db');
  actual.query = jest.fn();
  return actual;
});
jest.mock('../../src/modules/auth/keycloak.admin', () => ({
  ...jest.requireActual('../../src/modules/auth/keycloak.admin'),
  getLoginEvents: jest.fn(),
}));

const request = require('supertest');
const sequelize = require('../../src/config/db');
const keycloakAdmin = require('../../src/modules/auth/keycloak.admin');
const { bearer } = require('../helpers/test-auth');
const app = require('../../src/app');

const admin = () => bearer('Admin', '1000000001');

beforeEach(() => {
  sequelize.query.mockResolvedValue([[{ ok: 1 }]]);
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200 });
});

afterEach(() => {
  delete global.fetch;
});

describe('Health checks', () => {
  it('GET /health se mantiene igual (lo usan Render y el smoke test)', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', version: expect.any(String) });
  });

  it('GET /health/live responde 200 con datos del proceso', async () => {
    const res = await request(app).get('/health/live');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', uptimeSeconds: expect.any(Number) });
  });

  it('GET /health/ready responde 200 cuando BD y Keycloak están arriba', async () => {
    const res = await request(app).get('/health/ready');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.checks.database.status).toBe('up');
    expect(res.body.checks.keycloak.status).toBe('up');
  });

  it('GET /health/ready responde 503 cuando la BD está caída', async () => {
    sequelize.query.mockRejectedValue(new Error('ECONNREFUSED'));
    const res = await request(app).get('/health/ready');
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('error');
    expect(res.body.checks.database).toMatchObject({ status: 'down', error: 'ECONNREFUSED' });
  });

  it('GET /health/ready responde 503 cuando Keycloak no responde', async () => {
    fetch.mockRejectedValue(new Error('fetch failed'));
    const res = await request(app).get('/health/ready');
    expect(res.status).toBe(503);
    expect(res.body.checks.keycloak.status).toBe('down');
  });
});

describe('Métricas Prometheus', () => {
  it('GET /metrics expone contadores de peticiones, latencias y estado de dependencias', async () => {
    await request(app).get('/api/appointments'); // 401: suma en auth_rejections_total
    await request(app).get('/health/ready');

    const res = await request(app).get('/metrics');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/plain/);
    expect(res.text).toMatch(/http_requests_total\{.*status="401"/);
    expect(res.text).toMatch(/http_request_duration_seconds_bucket/);
    expect(res.text).toMatch(/auth_rejections_total\{.*reason="missing_token"/);
    expect(res.text).toMatch(/dependency_up\{.*dependency="database".*\} 1/);
    expect(res.text).toMatch(/process_resident_memory_bytes/);
  });

  it('etiqueta cada petición con la ruta completa (prefijo del router incluido)', async () => {
    keycloakAdmin.getLoginEvents.mockResolvedValue([]);
    await request(app).get('/api/monitoring/login-events?days=1').set(admin());
    const res = await request(app).get('/metrics');
    expect(res.text).toMatch(/route="\/api\/monitoring\/login-events",status="200"/);
  });

  it('las peticiones a rutas inexistentes se agrupan como "unmatched"', async () => {
    await request(app).get('/no-existe/123');
    const res = await request(app).get('/metrics');
    expect(res.text).toMatch(/route="unmatched",status="404"/);
  });
});

describe('Correlation ID (X-Request-Id)', () => {
  it('genera un id por petición y lo devuelve en la respuesta', async () => {
    const res = await request(app).get('/health/live');
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('reutiliza el id que manda el cliente', async () => {
    const res = await request(app).get('/health/live').set('X-Request-Id', 'front-abc-123');
    expect(res.headers['x-request-id']).toBe('front-abc-123');
  });

  it('ignora ids con caracteres raros (evita inyección en los logs)', async () => {
    const res = await request(app).get('/health/live').set('X-Request-Id', 'x y <script>');
    expect(res.headers['x-request-id']).not.toBe('x y <script>');
  });
});

describe('Panel de monitoreo del Admin', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).get('/api/monitoring/overview');
    expect(res.status).toBe(401);
  });

  it.each(['Patient', 'Professional', 'Scheduler'])('el rol %s no puede verlo (403)', async (role) => {
    const res = await request(app).get('/api/monitoring/overview').set(bearer(role, '1000000002'));
    expect(res.status).toBe(403);
  });

  it('GET /api/monitoring/overview devuelve salud, peticiones y rechazos de auth', async () => {
    const res = await request(app).get('/api/monitoring/overview').set(admin());
    expect(res.status).toBe(200);
    expect(res.body.health.status).toBe('ok');
    expect(res.body.http).toEqual(expect.objectContaining({ total: expect.any(Number), '5xx': expect.any(Number) }));
    expect(res.body.authRejections).toEqual(expect.any(Object));
  });

  it('GET /api/monitoring/login-events devuelve los eventos de Keycloak y su resumen', async () => {
    keycloakAdmin.getLoginEvents.mockResolvedValue([
      { time: Date.now(), type: 'LOGIN', userId: 'u1', clientId: 'piedraazul-front', details: { username: '1001' } },
      { time: Date.now(), type: 'LOGIN_ERROR', error: 'invalid_user_credentials', details: { username: '1002' } },
    ]);

    const res = await request(app).get('/api/monitoring/login-events?days=7').set(admin());

    expect(res.status).toBe(200);
    expect(res.body.summary).toMatchObject({ logins: 1, loginErrors: 1, failureRate: 0.5 });
    expect(res.body.events).toHaveLength(2);
    expect(res.body.events[1]).toMatchObject({ type: 'LOGIN_ERROR', username: '1002' });
  });

  it('valida el parámetro days (400)', async () => {
    const res = await request(app).get('/api/monitoring/login-events?days=90').set(admin());
    expect(res.status).toBe(400);
  });
});