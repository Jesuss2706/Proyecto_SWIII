/**
 * PRUEBA DE COMPONENTE (backend) — API del reporte de citas.
 *
 * Se levanta la aplicación Express REAL (app.js) y se le hacen peticiones HTTP con supertest.
 * El componente bajo prueba es la capa web del módulo de citas:
 *   HTTP -> authMiddleware (verificación real del JWT) -> requireRole -> rutas -> controlador -> JSON / errores
 *
 * Lo que queda AFUERA del componente se simula:
 *   - El servicio del reporte (la BD ya se probó en las pruebas de integración).
 *   - Keycloak: en vez de descargar sus llaves públicas, se usa un par de llaves RSA generado aquí.
 *     Los tokens se firman con la llave privada de prueba y el middleware los verifica de verdad
 *     (firma, issuer, cliente y roles).
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// ---- si ocurre un error inesperado responde 500 sin romper el servidorLlaves de prueba que reemplazan a las de Keycloak ----
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const PUBLIC_PEM = publicKey.export({ type: 'spki', format: 'pem' });

// Los nombres de variables que se usan dentro de jest.mock deben empezar por "mock".
const mockPublicPem = PUBLIC_PEM;
jest.mock('jwks-rsa', () => () => ({
  getSigningKey: (kid, cb) => cb(null, { getPublicKey: () => mockPublicPem }),
}));

// ---- El servicio del reporte se simula: aquí solo importa la capa HTTP ----
jest.mock('../../src/modules/appointment/appointment-report.service', () => ({
  monthlyByProfessional: jest.fn(),
  availableYears: jest.fn(),
}));

const env = require('../../src/config/env');
const reportService = require('../../src/modules/appointment/appointment-report.service');
const { BadRequestError } = require('../../src/shared/errors');
const app = require('../../src/app');

const ISSUER = `${env.keycloak.url}/realms/${env.keycloak.realm}`;
const REPORT_URL = '/api/appointments/reports/monthly-by-professional';
const YEARS_URL = '/api/appointments/reports/years';

/** Firma un token con la misma forma que los de Keycloak. */
function token(role, overrides = {}) {
  return jwt.sign(
    {
      preferred_username: '1000000001',
      azp: env.keycloak.clientId,
      realm_access: { roles: role ? [role] : [] },
      ...overrides,
    },
    privateKey,
    { algorithm: 'RS256', issuer: ISSUER, keyid: 'test-key', expiresIn: '5m' }
  );
}

const auth = (role, overrides) => ({ Authorization: `Bearer ${token(role, overrides)}` });

const sampleReport = {
  year: 2025,
  includeCancelled: false,
  total: 3,
  totalsByMonth: [2, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  professionals: [
    {
      codProf: 1,
      name: 'Laura Gómez',
      specialityProf: 'Neural_Therapy',
      typeProf: 'Doctor',
      counts: [2, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      total: 3,
    },
  ],
};

// morgan imprime cada petición; se silencia para que la salida de Jest quede limpia.
let logSpy;
beforeAll(() => {
  logSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
});
afterAll(() => logSpy.mockRestore());

beforeEach(() => {
  reportService.monthlyByProfessional.mockResolvedValue(sampleReport);
  reportService.availableYears.mockResolvedValue([2026, 2025]);
});

describe('Componente: API del reporte de citas (Express + auth + rutas + controlador)', () => {
  describe(`GET ${REPORT_URL}`, () => {
    it('un médico recibe 200 con el reporte en JSON', async () => {
      const res = await request(app).get(`${REPORT_URL}?year=2025`).set(auth('Professional'));

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/application\/json/);
      expect(res.body).toEqual(sampleReport);
      expect(reportService.monthlyByProfessional).toHaveBeenCalledWith('2025', { includeCancelled: false });
    });

    it('un administrador también puede verlo', async () => {
      const res = await request(app).get(`${REPORT_URL}?year=2025`).set(auth('Admin'));
      expect(res.status).toBe(200);
    });

    it('si no se envía el año usa el año actual', async () => {
      await request(app).get(REPORT_URL).set(auth('Professional')).expect(200);

      expect(reportService.monthlyByProfessional).toHaveBeenCalledWith(new Date().getFullYear(), {
        includeCancelled: false,
      });
    });

    it('pasa includeCancelled=true al servicio solo cuando se pide explícitamente', async () => {
      await request(app).get(`${REPORT_URL}?year=2025&includeCancelled=true`).set(auth('Professional')).expect(200);
      expect(reportService.monthlyByProfessional).toHaveBeenLastCalledWith('2025', { includeCancelled: true });

      await request(app).get(`${REPORT_URL}?year=2025&includeCancelled=si`).set(auth('Professional')).expect(200);
      expect(reportService.monthlyByProfessional).toHaveBeenLastCalledWith('2025', { includeCancelled: false });
    });

    it('un paciente recibe 403 y el servicio ni se ejecuta', async () => {
      const res = await request(app).get(`${REPORT_URL}?year=2025`).set(auth('Patient'));

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: 'No tienes permisos para esta acción' });
      expect(reportService.monthlyByProfessional).not.toHaveBeenCalled();
    });

    it('un agendador recibe 403', async () => {
      const res = await request(app).get(`${REPORT_URL}?year=2025`).set(auth('Scheduler'));
      expect(res.status).toBe(403);
    });

    it('sin token recibe 401', async () => {
      const res = await request(app).get(`${REPORT_URL}?year=2025`);

      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: 'Token no proporcionado' });
      expect(reportService.monthlyByProfessional).not.toHaveBeenCalled();
    });

    it('con un token firmado por otra llave (falso) recibe 401', async () => {
      const { privateKey: otherKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
      const fake = jwt.sign(
        { preferred_username: '1', azp: env.keycloak.clientId, realm_access: { roles: ['Professional'] } },
        otherKey,
        { algorithm: 'RS256', issuer: ISSUER, keyid: 'test-key' }
      );

      const res = await request(app).get(REPORT_URL).set('Authorization', `Bearer ${fake}`);
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: 'Token inválido o expirado' });
    });

    it('con un token emitido para otra aplicación recibe 401', async () => {
      const res = await request(app).get(REPORT_URL).set(auth('Professional', { azp: 'otra-app' }));
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: 'Token emitido para otra aplicación' });
    });

    it('si el servicio rechaza el año, responde 400 con el mensaje de error', async () => {
      reportService.monthlyByProfessional.mockRejectedValue(
        new BadRequestError('El año debe ser un número entre 2000 y 2100.')
      );

      const res = await request(app).get(`${REPORT_URL}?year=abc`).set(auth('Professional'));

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: 'El año debe ser un número entre 2000 y 2100.' });
    });

    it('si ocurre un error inesperado responde 500 sin romper el servidor', async () => {
      reportService.monthlyByProfessional.mockRejectedValue(new Error('Falló la BD'));

      const res = await request(app).get(`${REPORT_URL}?year=2025`).set(auth('Professional'));

      expect(res.status).toBe(500);
      // El requestId permite buscar el error en los logs (es el mismo de la cabecera).
      expect(res.body).toEqual({ error: 'Falló la BD', requestId: res.headers['x-request-id'] });
    });
  });

  describe(`GET ${YEARS_URL}`, () => {
    it('un médico recibe la lista de años disponibles', async () => {
      const res = await request(app).get(YEARS_URL).set(auth('Professional'));

      expect(res.status).toBe(200);
      expect(res.body).toEqual([2026, 2025]);
    });

    it('un paciente recibe 403', async () => {
      const res = await request(app).get(YEARS_URL).set(auth('Patient'));
      expect(res.status).toBe(403);
      expect(reportService.availableYears).not.toHaveBeenCalled();
    });
  });

  it('la ruta del reporte no se confunde con GET /api/appointments/:id', async () => {
    // Si las rutas del reporte quedaran después de "/:id", Express tomaría "reports" como un id.
    await request(app).get(YEARS_URL).set(auth('Professional')).expect(200);
    expect(reportService.availableYears).toHaveBeenCalledTimes(1);
  });
});