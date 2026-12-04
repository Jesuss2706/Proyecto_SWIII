/**
 * Log de cada petición HTTP (reemplaza a morgan) con un requestId (correlation ID).
 *
 * - Si el cliente manda X-Request-Id se reutiliza; si no, se genera un UUID.
 * - El id se devuelve en la cabecera X-Request-Id de la respuesta, así un error que
 *   ve el usuario se puede buscar en los logs.
 * - req.log queda disponible en controladores y middlewares: todo lo que se registre
 *   con él lleva el mismo requestId.
 * - Nivel según la respuesta: 5xx -> error, 4xx -> warn, resto -> info.
 * - /health/* y /metrics no se registran: los consultan Render y el monitor de uptime
 *   cada pocos segundos y solo llenarían los logs de ruido.
 */
const { randomUUID } = require('crypto');
const pinoHttp = require('pino-http');
const logger = require('../logger');

const QUIET_PATHS = /^\/(health(\/.*)?|metrics)$/;
const VALID_ID = /^[\w.-]{1,100}$/;

function genReqId(req, res) {
  const incoming = req.headers['x-request-id'];
  const id = typeof incoming === 'string' && VALID_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', id);
  return id;
}

const requestLogger = pinoHttp({
  logger,
  genReqId,
  autoLogging: { ignore: (req) => QUIET_PATHS.test(req.url.split('?')[0]) },
  customLogLevel: (req, res, err) => {
    if (err || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
  customSuccessMessage: (req, res, time) =>
    `${req.method} ${req.originalUrl || req.url} ${res.statusCode} ${Math.round(time)}ms`,
  customErrorMessage: (req, res) => `${req.method} ${req.originalUrl || req.url} ${res.statusCode}`,
  // Solo lo necesario de la petición/respuesta (sin cuerpo ni cabeceras completas).
  serializers: {
    req: (req) => ({ id: req.id, method: req.method, url: req.url, ip: req.remoteAddress }),
    res: (res) => ({ statusCode: res.statusCode }),
  },
  customProps: (req) => (req.user ? { user: { sub: req.user.sub, role: req.user.role } } : {}),
});

module.exports = requestLogger;
module.exports.genReqId = genReqId;