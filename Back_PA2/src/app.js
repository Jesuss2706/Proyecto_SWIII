const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const auth = require('./modules/auth');
const people = require('./modules/people');
const appointment = require('./modules/appointment');
const monitoring = require('./modules/monitoring');

const { authMiddleware } = require('./shared/middlewares/auth.middleware');
const errorMiddleware = require('./shared/middlewares/error.middleware');
const requestLogger = require('./shared/middlewares/request-logger.middleware');
const { metricsMiddleware } = require('./shared/metrics');

const env = require('./config/env');
const app = express();

// Render (y cualquier proxy) pone la IP real del cliente en X-Forwarded-For.
app.set('trust proxy', 1);

// Monitoreo: log estructurado con requestId + métricas de cada petición.
app.use(requestLogger);
app.use(metricsMiddleware);

app.use(helmet());
// En producción CORS_ORIGINS limita quién puede llamar la API (la URL del front).
app.use(cors(env.corsOrigins?.length ? { origin: env.corsOrigins } : undefined));
app.use(express.json());

// Rutas públicas
app.use('/api/public/auth', auth.publicRoutes);
app.use('/api/public/people', people.publicRoutes);

// Rutas protegidas: todo lo que esté detrás de authMiddleware
// requiere un access token válido emitido por Keycloak.
app.use('/api/auth', authMiddleware, auth.routes);
app.use('/api/people', authMiddleware, people.routes);
app.use('/api/appointments', authMiddleware, appointment.routes);
app.use('/api/monitoring', authMiddleware, monitoring.routes);

// Health checks y métricas (públicos):
//   /health        -> compatibilidad: lo usan Render (healthCheckPath) y el smoke test
//   /health/live   -> liveness: el proceso está vivo
//   /health/ready  -> readiness: BD y Keycloak responden (503 si no)
//   /metrics       -> métricas en formato Prometheus
app.get('/health', (req, res) => res.json({ status: 'ok', version: env.version }));
app.use(monitoring.publicRoutes);

app.use(errorMiddleware);

module.exports = app;