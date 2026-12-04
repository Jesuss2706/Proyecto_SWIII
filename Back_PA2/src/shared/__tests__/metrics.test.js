const { routeLabel } = require('../metrics');

describe('metrics.routeLabel', () => {
  it.each([
    [{ originalUrl: '/api/people/patients/123', route: { path: '/patients/:id' } }, '/api/people/patients/:id'],
    [{ originalUrl: '/api/appointments?day=2026-12-01', route: { path: '/' } }, '/api/appointments'],
    [{ originalUrl: '/health/ready', route: { path: '/health/ready' } }, '/health/ready'],
    [{ originalUrl: '/api/auth/users/cod/7', route: { path: '/users/cod/:codigo' } }, '/api/auth/users/cod/:codigo'],
  ])('%o -> %s', (req, expected) => {
    expect(routeLabel(req)).toBe(expected);
  });

  it('sin ruta (404) devuelve "unmatched"', () => {
    expect(routeLabel({ originalUrl: '/x/1' })).toBe('unmatched');
  });
});