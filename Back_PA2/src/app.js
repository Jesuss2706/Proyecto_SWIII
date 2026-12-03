const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const auth = require('./modules/auth');
const people = require('./modules/people');
const appointment = require('./modules/appointment');

const { authMiddleware } = require('./shared/middlewares/auth.middleware');
const errorMiddleware = require('./shared/middlewares/error.middleware');

const env = require('./config/env');
const app = express();

app.use(helmet());
// En producción CORS_ORIGINS limita quién puede llamar la API (la URL del front).
app.use(cors(env.corsOrigins?.length ? { origin: env.corsOrigins } : undefined));
app.use(express.json());
app.use(morgan('dev'));

// Rutas públicas
app.use('/api/public/auth', auth.publicRoutes);
app.use('/api/public/people', people.publicRoutes);

// Rutas protegidas: todo lo que esté detrás de authMiddleware
// requiere un access token válido emitido por Keycloak.
app.use('/api/auth', authMiddleware, auth.routes);
app.use('/api/people', authMiddleware, people.routes);
app.use('/api/appointments', authMiddleware, appointment.routes);

// Usado por Render (health check) y por el pipeline (smoke test tras desplegar).
app.get('/health', (req, res) => res.json({ status: 'ok', version: env.version }));

app.use(errorMiddleware);

module.exports = app;
