/**
 * Base de datos para pruebas de integración.
 *
 * Dos modos:
 *  1) Docker (por defecto): levanta un Postgres temporal con Testcontainers y lo borra al final.
 *  2) Postgres local: si defines TEST_DB_NAME (y opcionalmente TEST_DB_HOST, TEST_DB_PORT,
 *     TEST_DB_USER, TEST_DB_PASSWORD), usa esa base. ⚠️ Las tablas se BORRAN y se recrean,
 *     por eso el nombre de la base debe contener "test".
 *
 * IMPORTANTE: hay que llamar startTestDatabase() ANTES de hacer require de cualquier modelo,
 * porque src/config/db.js crea la conexión con las variables DB_* en el momento del require.
 */

async function startTestDatabase() {
  if (process.env.TEST_DB_NAME) {
    const name = process.env.TEST_DB_NAME;
    if (!/test/i.test(name)) {
      throw new Error(
        `TEST_DB_NAME="${name}" no contiene "test". Por seguridad no se usa: las pruebas borran las tablas.`
      );
    }
    setDbEnv({
      host: process.env.TEST_DB_HOST || 'localhost',
      port: process.env.TEST_DB_PORT || '5432',
      name,
      user: process.env.TEST_DB_USER || 'postgres',
      password: process.env.TEST_DB_PASSWORD || 'postgres',
    });
    return { stop: async () => {} };
  }

  // Se carga solo en modo Docker, así el modo local no necesita Docker instalado.
  const { PostgreSqlContainer } = require('@testcontainers/postgresql');
  const container = await new PostgreSqlContainer('postgres:16-alpine')
    .withDatabase('piedra_azul_test')
    .withUsername('test')
    .withPassword('test')
    .start();

  setDbEnv({
    host: container.getHost(),
    port: String(container.getPort()),
    name: container.getDatabase(),
    user: container.getUsername(),
    password: container.getPassword(),
  });

  return { stop: () => container.stop() };
}

function setDbEnv({ host, port, name, user, password }) {
  process.env.DB_HOST = host;
  process.env.DB_PORT = port;
  process.env.DB_NAME = name;
  process.env.DB_USER = user;
  process.env.DB_PASSWORD = password;
}

/** Crea los schemas del proyecto y recrea todas las tablas desde los modelos. */
async function resetSchema(sequelize) {
  for (const schema of ['auth', 'people', 'appointment']) {
    await sequelize.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
  }
  await sequelize.sync({ force: true });
}

module.exports = { startTestDatabase, resetSchema };