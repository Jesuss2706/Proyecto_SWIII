const app = require('./app');
const sequelize = require('./config/db');
const env = require('./config/env');
const { applySchemaUpdates } = require('./config/schema-updates');

async function start() {
  try {
    await sequelize.authenticate();
    console.log('Conexión a la base de datos establecida');

    // Los modelos viven en los esquemas auth, people y appointment. En una base nueva
    // (por ejemplo la de Neon en la nube) hay que crearlos antes del sync.
    for (const schema of ['auth', 'people', 'appointment']) {
      await sequelize.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
    }

    // sync solo crea las tablas que faltan; los cambios de columnas van en schema-updates.js
    await sequelize.sync();
    await applySchemaUpdates();

    app.listen(env.port, () => {
      console.log(`Back_PA2 corriendo en el puerto ${env.port} (versión ${env.version})`);
    });
  } catch (err) {
    console.error('No se pudo iniciar la aplicación:', err);
    process.exit(1);
  }
}

start();