const baseLogger = require('../logger');

function errorMiddleware(err, req, res, next) {
  const statusCode = err.statusCode || 500;

  // Los errores inesperados (500) se registran con stack y requestId para poder
  // rastrearlos en los logs. Los 4xx ya quedan en el log de la petición.
  if (statusCode === 500) {
    (req.log || baseLogger).error({ err }, 'Error no controlado');
  }

  res.status(statusCode).json({
    error: err.message || 'Error interno del servidor',
    ...(statusCode === 500 && req.id && { requestId: req.id }),
  });
}

module.exports = errorMiddleware;