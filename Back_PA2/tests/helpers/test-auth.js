/**
 * Autenticación de prueba: reemplaza a Keycloak sin tocar el código de la aplicación.
 *
 * El middleware real (src/shared/middlewares/auth.middleware.js) descarga la llave pública de
 * Keycloak con jwks-rsa y verifica la firma del token. Aquí se genera un par de llaves RSA:
 *   - con la PRIVADA se firman tokens con la misma forma que los de Keycloak;
 *   - la PÚBLICA se le entrega al middleware en lugar de la de Keycloak (mock de jwks-rsa).
 * Así la verificación del token (firma, issuer, cliente y roles) corre de verdad.
 *
 * Uso en una prueba:
 *   jest.mock('jwks-rsa', () => require('../helpers/test-auth').jwksRsaMock);
 *   const { bearer } = require('../helpers/test-auth');
 *   request(app).get('/api/...').set(bearer('Professional', '1001001001'));
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const PUBLIC_PEM = publicKey.export({ type: 'spki', format: 'pem' });

// src/config/env se carga recién al firmar (no al importar este archivo): ese módulo lee las
// variables DB_* una sola vez, y en las pruebas con BD primero hay que configurarlas
// (startTestDatabase) antes de que cualquier archivo lo cargue.
const keycloak = () => require('../../src/config/env').keycloak;

/** Reemplazo de jwks-rsa: siempre entrega la llave pública de prueba. */
const jwksRsaMock = () => ({
  getSigningKey: (kid, cb) => cb(null, { getPublicKey: () => PUBLIC_PEM }),
});

/**
 * Firma un access token como los de Keycloak.
 * @param role   rol de la aplicación (Professional, Admin, Scheduler, Patient)
 * @param cedula cédula del usuario (en Keycloak es el username -> req.user.sub)
 */
function signToken(role, cedula, overrides = {}) {
  return jwt.sign(
    {
      preferred_username: String(cedula),
      azp: keycloak().clientId,
      realm_access: { roles: [role] },
      ...overrides,
    },
    privateKey,
    { algorithm: 'RS256', issuer: `${keycloak().url}/realms/${keycloak().realm}`, keyid: 'test-key', expiresIn: '5m' }
  );
}

/** Cabecera Authorization lista para supertest. */
function bearer(role, cedula, overrides) {
  return { Authorization: `Bearer ${signToken(role, cedula, overrides)}` };
}

module.exports = { jwksRsaMock, signToken, bearer };