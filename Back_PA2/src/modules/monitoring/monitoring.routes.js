const { Router } = require('express');
const controller = require('./monitoring.controller');
const { requireRole } = require('../../shared/middlewares/auth.middleware');

// Públicas (sin token): las consultan Render, el pipeline y el monitor de uptime.
const publicRoutes = Router();
publicRoutes.get('/health/live', controller.live);
publicRoutes.get('/health/ready', controller.ready);
publicRoutes.get('/metrics', controller.metrics);

// Protegidas: van detrás de authMiddleware y solo el Admin las ve.
const routes = Router();
routes.use(requireRole('Admin'));
routes.get('/overview', controller.overview);
routes.get('/login-events', controller.loginEvents);

module.exports = { publicRoutes, routes };