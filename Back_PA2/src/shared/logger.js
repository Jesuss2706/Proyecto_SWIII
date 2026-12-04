/**
 * Logger estructurado de la aplicación (pino).
 *
 * Cada línea de log es un JSON con: nivel, hora, servicio, versión desplegada y,
 * cuando viene de una petición HTTP, su requestId. Así los logs se pueden filtrar
 * y buscar en vez de leer texto suelto. En Render se ven en la pestaña "Logs".
 *
 * Datos sensibles: tokens, contraseñas y cookies se reemplazan por "[REDACTED]"
 * antes de escribir el log.
 */
const pino = require('pino');
const env = require('../config/env');

const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'password',
  '*.password',
  'client_secret',
  '*.client_secret',
  'token',
  '*.token',
];

const logger = pino({
  // En las pruebas config/env puede venir simulado: sin nivel, no se escribe nada.
  level: env.log?.level ?? 'silent',
  base: { service: 'piedraazul-back', version: env.version, env: env.nodeEnv },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
  formatters: { level: (label) => ({ level: label }) },
});

module.exports = logger;
module.exports.REDACT_PATHS = REDACT_PATHS;