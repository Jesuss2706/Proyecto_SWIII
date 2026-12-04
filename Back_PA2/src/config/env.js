require('dotenv').config();

module.exports = {
  port: process.env.PORT || 3000,
  db: {
    // En la nube (Neon, Render...) se usa una sola cadena de conexión: DATABASE_URL.
    // En local se siguen usando las variables DB_* de siempre.
    url: process.env.DATABASE_URL,
    // Neon exige SSL. Se activa solo con DB_SSL=true (o si la URL trae sslmode=require).
    ssl:
      process.env.DB_SSL === 'true' || /sslmode=require/i.test(process.env.DATABASE_URL || ''),
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    name: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  },
  // Orígenes permitidos por CORS, separados por coma. Vacío = cualquiera (como antes, para local).
  corsOrigins: (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  // Commit desplegado (Render lo inyecta solo). El pipeline lo usa para verificar el despliegue.
  version: process.env.RENDER_GIT_COMMIT || process.env.APP_VERSION || 'local',
  nodeEnv: process.env.NODE_ENV || 'development',
  // ---- Monitoreo ----
  log: {
    // trace | debug | info | warn | error | fatal | silent (en las pruebas: silent)
    level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  },
  // Si se define, /metrics exige "Authorization: Bearer <METRICS_TOKEN>".
  metricsToken: process.env.METRICS_TOKEN,
  keycloak: {
    url: process.env.KEYCLOAK_URL || 'http://localhost:8080',
    realm: process.env.KEYCLOAK_REALM || 'piedraazul',
    clientId: process.env.KEYCLOAK_CLIENT_ID || 'piedraazul-front',
    // Cliente confidencial del backend (service account) para crear usuarios
    adminClientId: process.env.KEYCLOAK_ADMIN_CLIENT_ID || 'piedraazul-backend',
    adminClientSecret: process.env.KEYCLOAK_ADMIN_CLIENT_SECRET,
  },
};