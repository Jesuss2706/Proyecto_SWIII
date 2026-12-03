const { Sequelize } = require('sequelize');
const env = require('./env');

const options = {
  dialect: 'postgres',
  logging: false,
  // Neon (y la mayoría de Postgres en la nube) piden conexión cifrada.
  dialectOptions: env.db.ssl ? { ssl: { require: true, rejectUnauthorized: false } } : {},
};

const sequelize = env.db.url
  ? new Sequelize(env.db.url, options)
  : new Sequelize(env.db.name, env.db.user, env.db.password, {
      ...options,
      host: env.db.host,
      port: env.db.port,
    });

module.exports = sequelize;