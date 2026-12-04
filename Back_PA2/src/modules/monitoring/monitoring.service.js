/**
 * Datos para el panel de monitoreo del Admin.
 *
 *  overview()     -> health check completo + contadores HTTP y de autenticación
 *                    desde que arrancó el proceso (salen de las métricas de Prometheus).
 *  loginEvents()  -> actividad del login centralizado (Keycloak): eventos y resumen.
 */
const auth = require('../auth');
const { BadRequestError } = require('../../shared/errors');
const { readiness } = require('./health.service');
const { register } = require('../../shared/metrics');

const MAX_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

// Los días del gráfico se cuentan en hora de Colombia (no en UTC): un login a las 8 p. m.
// cuenta para ese día y no para el siguiente. 'en-CA' da el formato YYYY-MM-DD.
const localDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: process.env.APP_TIMEZONE || 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

async function metricValues(name) {
  const metric = register.getSingleMetric(name);
  if (!metric) return [];
  return (await metric.get()).values;
}

async function overview() {
  const [health, requests, rejections] = await Promise.all([
    readiness(),
    metricValues('http_requests_total'),
    metricValues('auth_rejections_total'),
  ]);

  const byClass = { total: 0, '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
  for (const { value, labels } of requests) {
    byClass.total += value;
    const cls = `${String(labels.status)[0]}xx`;
    if (cls in byClass) byClass[cls] += value;
  }

  const authRejections = Object.fromEntries(rejections.map(({ value, labels }) => [labels.reason, value]));

  return { health, http: byClass, authRejections };
}

function isoDate(d) {
  return d.toISOString().slice(0, 10);
}

/** Resume la lista de eventos de Keycloak para mostrarla en el panel. */
function summarize(events) {
  const counts = {};
  const failedByUser = {};
  const users = new Set();
  const byDay = {};

  for (const e of events) {
    counts[e.type] = (counts[e.type] || 0) + 1;
    const day = localDay.format(new Date(e.time));
    byDay[day] ??= { date: day, logins: 0, errors: 0 };

    if (e.type === 'LOGIN') {
      byDay[day].logins += 1;
      if (e.userId) users.add(e.userId);
    }
    if (e.type.endsWith('_ERROR')) {
      byDay[day].errors += 1;
    }
    if (e.type === 'LOGIN_ERROR') {
      const username = e.details?.username || '(desconocido)';
      failedByUser[username] = (failedByUser[username] || 0) + 1;
    }
  }

  const logins = counts.LOGIN || 0;
  const loginErrors = counts.LOGIN_ERROR || 0;
  const attempts = logins + loginErrors;

  return {
    logins,
    loginErrors,
    logouts: counts.LOGOUT || 0,
    registers: counts.REGISTER || 0,
    uniqueUsers: users.size,
    failureRate: attempts ? Number((loginErrors / attempts).toFixed(3)) : 0,
    countsByType: counts,
    topFailedUsers: Object.entries(failedByUser)
      .map(([username, count]) => ({ username, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    byDay: Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date)),
  };
}

// La tabla del panel muestra solo los más recientes; el resumen usa todos los consultados.
const TABLE_EVENTS = 100;

async function loginEvents({ days = 7, max = 1000 } = {}) {
  const d = Number(days);
  const m = Number(max);
  if (!Number.isInteger(d) || d < 1 || d > MAX_DAYS) {
    throw new BadRequestError(`days debe ser un entero entre 1 y ${MAX_DAYS}`);
  }
  if (!Number.isInteger(m) || m < 1 || m > 1000) {
    throw new BadRequestError('max debe ser un entero entre 1 y 1000');
  }

  // Ventana móvil: las últimas d × 24 horas. Keycloak interpreta dateFrom (YYYY-MM-DD) en la
  // zona horaria de SU servidor, así que se le pide un día de margen y aquí se filtra exacto
  // por hora. Así funciona igual en local (Colombia) y en Render (UTC).
  const cutoff = Date.now() - d * DAY_MS;
  const raw = (await auth.getLoginEvents({ dateFrom: isoDate(new Date(cutoff - DAY_MS)), max: m })).filter(
    (e) => e.time >= cutoff
  );

  // Solo lo que se muestra en el panel (sin ids internos de sesión).
  const events = raw.slice(0, TABLE_EVENTS).map((e) => ({
    time: new Date(e.time).toISOString(),
    type: e.type,
    username: e.details?.username || null,
    userId: e.userId || null,
    clientId: e.clientId || null,
    ipAddress: e.ipAddress || null,
    error: e.error || null,
  }));

  return { days: d, from: new Date(cutoff).toISOString(), summary: summarize(raw), events };
}

module.exports = { overview, loginEvents, summarize };