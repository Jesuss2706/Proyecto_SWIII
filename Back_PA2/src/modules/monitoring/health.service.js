/**
 * Health checks del backend.
 *
 *   liveness  -> ¿el proceso Node está vivo? No toca nada externo.
 *   readiness -> ¿puede atender peticiones? Revisa las dependencias:
 *                  - database: SELECT 1 contra Postgres (Neon en la nube)
 *                  - keycloak: el realm publica su configuración OIDC
 *
 * Cada check tiene un timeout para que /health/ready nunca se quede colgado.
 * Estados: "up" | "down". Global: "ok" si todo está up, "error" si algo está down.
 */
const os = require('os');
const sequelize = require('../../config/db');
const env = require('../../config/env');
const logger = require('../../shared/logger');
const { dependencyUp } = require('../../shared/metrics');

const CHECK_TIMEOUT_MS = 3000;
const startedAt = new Date();

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timeout después de ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function runCheck(name, fn) {
  const start = process.hrtime.bigint();
  try {
    const details = await withTimeout(fn(), CHECK_TIMEOUT_MS);
    const latencyMs = Number(process.hrtime.bigint() - start) / 1e6;
    dependencyUp.set({ dependency: name }, 1);
    return { name, status: 'up', latencyMs: Math.round(latencyMs), ...(details || {}) };
  } catch (err) {
    const latencyMs = Number(process.hrtime.bigint() - start) / 1e6;
    dependencyUp.set({ dependency: name }, 0);
    logger.warn({ dependency: name, err: err.message }, `Health check falló: ${name}`);
    return { name, status: 'down', latencyMs: Math.round(latencyMs), error: err.message };
  }
}

async function checkDatabase() {
  await sequelize.query('SELECT 1');
}

async function checkKeycloak() {
  const { url, realm } = env.keycloak;
  const res = await fetch(`${url}/realms/${realm}/.well-known/openid-configuration`);
  if (!res.ok) throw new Error(`Keycloak respondió ${res.status}`);
}

const CHECKS = { database: checkDatabase, keycloak: checkKeycloak };

function processInfo() {
  const mem = process.memoryUsage();
  return {
    uptimeSeconds: Math.round(process.uptime()),
    startedAt: startedAt.toISOString(),
    memoryMb: {
      rss: Math.round(mem.rss / 1048576),
      heapUsed: Math.round(mem.heapUsed / 1048576),
      heapTotal: Math.round(mem.heapTotal / 1048576),
    },
    loadAverage: os.loadavg().map((n) => Number(n.toFixed(2))),
    node: process.version,
  };
}

function liveness() {
  return { status: 'ok', version: env.version, timestamp: new Date().toISOString(), ...processInfo() };
}

async function readiness() {
  const results = await Promise.all(Object.entries(CHECKS).map(([name, fn]) => runCheck(name, fn)));
  const checks = Object.fromEntries(results.map(({ name, ...rest }) => [name, rest]));
  const allUp = results.every((r) => r.status === 'up');
  return {
    status: allUp ? 'ok' : 'error',
    version: env.version,
    timestamp: new Date().toISOString(),
    checks,
    process: processInfo(),
  };
}

module.exports = { liveness, readiness, CHECK_TIMEOUT_MS };