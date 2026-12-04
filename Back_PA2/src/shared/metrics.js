/**
 * Métricas en formato Prometheus (GET /metrics).
 *
 * - Métricas por defecto de Node: CPU, memoria, event loop, GC...
 * - http_requests_total{method,route,status}: cuántas peticiones y con qué resultado.
 * - http_request_duration_seconds{method,route,status}: histograma de latencias.
 * - auth_rejections_total{reason}: tokens rechazados (monitoreo del login centralizado).
 * - dependency_up{dependency}: 1/0 según el último health check de cada dependencia.
 *
 * Se usa un registro propio (no el global) para que las pruebas no choquen entre sí.
 */
const client = require('prom-client');

const register = new client.Registry();
register.setDefaultLabels({ service: 'piedraazul-back' });
client.collectDefaultMetrics({ register });

const httpRequests = new client.Counter({
  name: 'http_requests_total',
  help: 'Total de peticiones HTTP atendidas',
  labelNames: ['method', 'route', 'status'],
  registers: [register],
});

const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duración de las peticiones HTTP en segundos',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.01, 0.05, 0.1, 0.3, 0.5, 1, 2, 5],
  registers: [register],
});

const authRejections = new client.Counter({
  name: 'auth_rejections_total',
  help: 'Peticiones rechazadas por el middleware de autenticación (Keycloak)',
  labelNames: ['reason'],
  registers: [register],
});

const dependencyUp = new client.Gauge({
  name: 'dependency_up',
  help: 'Estado de cada dependencia en el último health check (1 = arriba, 0 = caída)',
  labelNames: ['dependency'],
  registers: [register],
});

/**
 * Ruta "plantilla" para no crear una serie por cada id (/api/people/123 -> /api/people/:id).
 * Al terminar la respuesta Express ya restauró req.baseUrl, pero req.route sigue ahí:
 * el prefijo del router se saca de la URL real quitándole tantos segmentos como tenga
 * la ruta plantilla.
 */
function routeLabel(req) {
  const routePath = req.route?.path;
  if (typeof routePath !== 'string') return 'unmatched';

  const urlSegments = (req.originalUrl || req.url).split('?')[0].split('/').filter(Boolean);
  const routeSegments = routePath.split('/').filter(Boolean);
  const base = urlSegments.slice(0, Math.max(0, urlSegments.length - routeSegments.length));
  return `/${[...base, ...routeSegments].join('/')}`;
}

function metricsMiddleware(req, res, next) {
  const end = httpDuration.startTimer();
  res.on('finish', () => {
    const labels = { method: req.method, route: routeLabel(req), status: String(res.statusCode) };
    httpRequests.inc(labels);
    end(labels);
  });
  next();
}

module.exports = { register, metricsMiddleware, authRejections, dependencyUp, routeLabel };