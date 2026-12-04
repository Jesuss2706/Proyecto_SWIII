const healthService = require('./health.service');
const monitoringService = require('./monitoring.service');
const { register } = require('../../shared/metrics');
const env = require('../../config/env');

// GET /health/live — el proceso está vivo (no revisa dependencias).
function live(req, res) {
  res.json(healthService.liveness());
}

// GET /health/ready — 200 si BD y Keycloak responden, 503 si alguna está caída.
async function ready(req, res, next) {
  try {
    const result = await healthService.readiness();
    res.status(result.status === 'ok' ? 200 : 503).json(result);
  } catch (err) {
    next(err);
  }
}

// GET /metrics — formato texto de Prometheus. Si METRICS_TOKEN está definido, lo exige.
async function metrics(req, res, next) {
  try {
    if (env.metricsToken && req.headers.authorization !== `Bearer ${env.metricsToken}`) {
      return res.status(401).json({ error: 'Token de métricas inválido' });
    }
    res.set('Content-Type', register.contentType);
    res.send(await register.metrics());
  } catch (err) {
    next(err);
  }
}

// GET /api/monitoring/overview — panel del Admin.
async function overview(req, res, next) {
  try {
    res.json(await monitoringService.overview());
  } catch (err) {
    next(err);
  }
}

// GET /api/monitoring/login-events?days=7&max=200 — actividad del login centralizado.
async function loginEvents(req, res, next) {
  try {
    res.json(await monitoringService.loginEvents(req.query));
  } catch (err) {
    next(err);
  }
}

module.exports = { live, ready, metrics, overview, loginEvents };