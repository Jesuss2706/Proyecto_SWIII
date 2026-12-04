const app = require('./app');
const sequelize = require('./config/db');
const env = require('./config/env');
const logger = require('./shared/logger');
const { applySchemaUpdates } = require('./config/schema-updates');

async function start() {
  try {
    await sequelize.authenticate();
    logger.info('Conexión a la base de datos establecida');

    // Los modelos viven en los esquemas auth, people y appointment. En una base nueva
    // (por ejemplo la de Neon en la nube) hay que crearlos antes del sync.
    for (const schema of ['auth', 'people', 'appointment']) {
      await sequelize.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
    }

    // sync solo crea las tablas que faltan; los cambios de columnas van en schema-updates.js
    await sequelize.sync();
    await applySchemaUpdates();

    app.listen(env.port, () => {
      logger.info({ port: env.port }, `Back_PA2 corriendo en el puerto ${env.port} (versión ${env.version})`);
    });
  } catch (err) {
    logger.fatal({ err }, 'No se pudo iniciar la aplicación');
    logger.flush?.(() => process.exit(1));
    setTimeout(() => process.exit(1), 2000).unref();
  }
}

// Errores que se escapan de cualquier try/catch: quedan en el log antes de caer.
process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Promesa rechazada sin manejar');
});
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Excepción no capturada');
  logger.flush?.(() => process.exit(1));
  setTimeout(() => process.exit(1), 2000).unref();
});

start();