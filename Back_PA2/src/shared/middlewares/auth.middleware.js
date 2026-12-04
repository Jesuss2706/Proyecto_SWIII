const jwt = require('jsonwebtoken');
const jwksClient = require('jwks-rsa');
const env = require('../../config/env');
const { UnauthorizedError, ForbiddenError } = require('../errors');
const baseLogger = require('../logger');
const { authRejections } = require('../metrics');

const ISSUER = `${env.keycloak.url}/realms/${env.keycloak.realm}`;

// Descarga (y cachea) las llaves públicas de Keycloak para validar la firma del token.
const client = jwksClient({
  jwksUri: `${ISSUER}/protocol/openid-connect/certs`,
  cache: true,
  rateLimit: true,
});

function getKey(header, callback) {
  client.getSigningKey(header.kid, (err, key) => {
    if (err) return callback(err);
    callback(null, key.getPublicKey());
  });
}

function verifyToken(token) {
  return new Promise((resolve, reject) => {
    jwt.verify(token, getKey, { algorithms: ['RS256'], issuer: ISSUER }, (err, payload) =>
      err ? reject(err) : resolve(payload)
    );
  });
}

// Roles de la aplicación (deben existir como Realm roles en Keycloak con este nombre exacto).
const APP_ROLES = ['Admin', 'Professional', 'Scheduler', 'Patient'];

/**
 * Evento de seguridad: cada acceso rechazado queda en los logs (con requestId, IP y
 * motivo) y suma en la métrica auth_rejections_total{reason}. Así se monitorea el
 * login centralizado desde el lado del backend: tokens vencidos, falsificados,
 * emitidos para otra app o usuarios sin rol.
 */
function reject(req, next, reason, error, extra = {}) {
  authRejections.inc({ reason });
  const log = req.log || baseLogger;
  log.warn(
    { event: 'auth_rejected', reason, ip: req.ip, method: req.method, url: req.originalUrl, ...extra },
    `Acceso rechazado: ${reason}`
  );
  return next(error);
}

async function authMiddleware(req, res, next) {
  const header = req.headers.authorization;

  if (!header || !header.startsWith('Bearer ')) {
    return reject(req, next, 'missing_token', new UnauthorizedError('Token no proporcionado'));
  }

  let payload;
  try {
    payload = await verifyToken(header.split(' ')[1]);
  } catch (err) {
    const reason = err.name === 'TokenExpiredError' ? 'expired_token' : 'invalid_token';
    return reject(req, next, reason, new UnauthorizedError('Token inválido o expirado'), {
      detail: err.message,
    });
  }

  // El token debe haber sido emitido para el cliente de ESTA aplicación.
  if (payload.azp !== env.keycloak.clientId) {
    return reject(req, next, 'wrong_client', new UnauthorizedError('Token emitido para otra aplicación'), {
      azp: payload.azp,
      username: payload.preferred_username,
    });
  }

  const realmRoles = payload.realm_access?.roles ?? [];
  const role = APP_ROLES.find((r) => realmRoles.includes(r));
  if (!role) {
    return reject(
      req,
      next,
      'no_role',
      new ForbiddenError('Tu usuario no tiene un rol asignado en el sistema'),
      { username: payload.preferred_username }
    );
  }

  // Mismo contrato que antes: req.user.sub = cédula, req.user.role = rol.
  // Así appointment.service y requireRole siguen funcionando sin cambios.
  req.user = {
    sub: payload.preferred_username, // la cédula es el username en Keycloak
    role,
    keycloakId: payload.sub,
    firstName: payload.given_name,
    lastName: payload.family_name,
    email: payload.email,
  };
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return reject(req, next, 'forbidden_role', new ForbiddenError('No tienes permisos para esta acción'), {
        username: req.user?.sub,
        role: req.user?.role,
        required: roles,
      });
    }
    next();
  };
}

module.exports = { authMiddleware, requireRole };