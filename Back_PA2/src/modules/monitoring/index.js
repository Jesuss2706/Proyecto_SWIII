// Módulo de monitoreo: health checks, métricas Prometheus y panel del Admin
// (estado del sistema + actividad del login centralizado en Keycloak).
// Las métricas en sí viven en src/shared/metrics.js porque las alimentan varios
// middlewares compartidos (peticiones HTTP, autenticación).
const { publicRoutes, routes } = require('./monitoring.routes');

module.exports = { publicRoutes, routes };