jest.mock('../../../config/db', () => ({ query: jest.fn() }));
jest.mock('../../../config/env', () => ({
  version: 'abc123',
  keycloak: { url: 'http://kc', realm: 'piedraazul' },
}));

const sequelize = require('../../../config/db');
const { register } = require('../../../shared/metrics');
const health = require('../health.service');

const okFetch = () => Promise.resolve({ ok: true, status: 200 });

async function dependencyGauge(name) {
  const { values } = await register.getSingleMetric('dependency_up').get();
  return values.find((v) => v.labels.dependency === name)?.value;
}

describe('health.service', () => {
  beforeEach(() => {
    global.fetch = jest.fn(okFetch);
    sequelize.query.mockResolvedValue([[{ '?column?': 1 }]]);
  });

  describe('liveness', () => {
    it('responde ok con versión, uptime y memoria sin tocar dependencias', () => {
      const res = health.liveness();

      expect(res).toMatchObject({ status: 'ok', version: 'abc123' });
      expect(res.uptimeSeconds).toEqual(expect.any(Number));
      expect(res.memoryMb.rss).toBeGreaterThan(0);
      expect(sequelize.query).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe('readiness', () => {
    it('ok cuando la BD y Keycloak responden', async () => {
      const res = await health.readiness();

      expect(res.status).toBe('ok');
      expect(res.checks.database).toMatchObject({ status: 'up', latencyMs: expect.any(Number) });
      expect(res.checks.keycloak).toMatchObject({ status: 'up' });
      expect(sequelize.query).toHaveBeenCalledWith('SELECT 1');
      expect(fetch).toHaveBeenCalledWith('http://kc/realms/piedraazul/.well-known/openid-configuration');
      expect(await dependencyGauge('database')).toBe(1);
    });

    it('error cuando la BD no responde, con el detalle del fallo', async () => {
      sequelize.query.mockRejectedValue(new Error('connection refused'));

      const res = await health.readiness();

      expect(res.status).toBe('error');
      expect(res.checks.database).toMatchObject({ status: 'down', error: 'connection refused' });
      expect(res.checks.keycloak.status).toBe('up');
      expect(await dependencyGauge('database')).toBe(0);
    });

    it('error cuando Keycloak responde con un código de error', async () => {
      fetch.mockResolvedValue({ ok: false, status: 503 });

      const res = await health.readiness();

      expect(res.status).toBe('error');
      expect(res.checks.keycloak).toMatchObject({ status: 'down', error: 'Keycloak respondió 503' });
    });

    it('marca la dependencia como caída si no responde dentro del timeout', async () => {
      jest.useFakeTimers();
      sequelize.query.mockReturnValue(new Promise(() => {})); // nunca responde

      const pending = health.readiness();
      await jest.advanceTimersByTimeAsync(health.CHECK_TIMEOUT_MS + 10);
      const res = await pending;
      jest.useRealTimers();

      expect(res.checks.database).toMatchObject({ status: 'down', error: expect.stringMatching(/Timeout/) });
    });
  });
});