const errorMiddleware = require('../middlewares/error.middleware');
const { NotFoundError, BadRequestError, ForbiddenError } = require('../errors');
const { mockRes, mockReq } = require('./helpers');
const logger = require('../logger');

describe('error.middleware', () => {
  let consoleSpy;
  const next = jest.fn();

  beforeEach(() => {
    consoleSpy = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleSpy.mockRestore();
  });

  it('responde con el statusCode del error y su mensaje en formato { error }', () => {
    const res = mockRes();

    errorMiddleware(new NotFoundError('Cita no encontrada'), mockReq(), res, next);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: 'Cita no encontrada' });
  });

  it.each([
    [new BadRequestError('mal'), 400],
    [new ForbiddenError('prohibido'), 403],
  ])('respeta el código de los errores esperados (%s)', (err, code) => {
    const res = mockRes();

    errorMiddleware(err, mockReq(), res, next);

    expect(res.status).toHaveBeenCalledWith(code);
  });

  it('no registra como error los errores esperados (4xx)', () => {
    errorMiddleware(new BadRequestError('mal'), mockReq(), mockRes(), next);

    expect(consoleSpy).not.toHaveBeenCalled();
  });

  it('usa 500 y registra el error cuando no trae statusCode', () => {
    const res = mockRes();
    const err = new Error('boom');

    errorMiddleware(err, mockReq(), res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'boom' });
    expect(consoleSpy).toHaveBeenCalledWith({ err }, 'Error no controlado');
  });

  it('usa el logger de la petición (req.log) y devuelve el requestId en los 500', () => {
    const res = mockRes();
    const reqLog = { error: jest.fn() };
    const err = new Error('boom');

    errorMiddleware(err, { ...mockReq(), id: 'abc-123', log: reqLog }, res, next);

    expect(reqLog.error).toHaveBeenCalledWith({ err }, 'Error no controlado');
    expect(consoleSpy).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ error: 'boom', requestId: 'abc-123' });
  });

  it('usa un mensaje genérico si el error no trae mensaje', () => {
    const res = mockRes();

    errorMiddleware(new Error(''), mockReq(), res, next);

    expect(res.json).toHaveBeenCalledWith({ error: 'Error interno del servidor' });
  });
});