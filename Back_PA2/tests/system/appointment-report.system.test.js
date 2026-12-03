/**
 * PRUEBA DE SISTEMA — Reporte de citas por mes y profesional.
 *
 * Se prueba el backend COMPLETO como caja negra, solo a través de su API HTTP,
 * igual que lo usa el frontend:
 *
 *   HTTP -> Express (app.js) -> authMiddleware -> requireRole -> rutas -> controladores
 *        -> servicios (citas, reporte, people) -> Sequelize -> PostgreSQL REAL
 *
 * Nada del backend está simulado. Lo único que se reemplaza es el servidor externo de identidad
 * (Keycloak): los tokens se firman con una llave de prueba y el middleware los verifica de verdad
 * (ver tests/helpers/test-auth.js).
 *
 * Diferencia con las otras pruebas:
 *   - Integración: llama a los servicios directamente (sin HTTP, sin auth).
 *   - Componente (API): usa HTTP, pero con el servicio simulado (sin BD).
 *   - Sistema (esta): HTTP + auth + toda la lógica + BD real, todo junto.
 */
const request = require('supertest');
const { startTestDatabase, resetSchema } = require('../helpers/test-db');
const { createProfessional, createPatient } = require('../helpers/factories');

// Keycloak -> llave de prueba (el resto del sistema es real)
jest.mock('jwks-rsa', () => require('../helpers/test-auth').jwksRsaMock);
const { bearer } = require('../helpers/test-auth');

jest.setTimeout(120000);

const REPORT = '/api/appointments/reports/monthly-by-professional';
const YEARS = '/api/appointments/reports/years';

let db;
let sequelize;
let app;
let dateUtils;
let logSpy;

// Datos sembrados
let laura;
let carlos;
let valentina;
let juan;

// Personas que usan el sistema (cada una con su token)
const MEDICO_CED = 1001001001;
let asMedico;
let asAdmin;
let asAgendador;
let asValentina;
let asJuan;

// Fecha futura (el paciente solo puede cancelar con 2+ días de anticipación)
let dateApp;
let year;
let month;

beforeAll(async () => {
  db = await startTestDatabase();

  sequelize = require('../../src/config/db');
  app = require('../../src/app');
  dateUtils = require('../../src/modules/appointment/date-utils');
  const { User } = require('../../src/modules/auth');
  const Professional = require('../../src/modules/people/professional.model');
  const Patient = require('../../src/modules/people/patient.model');
  const models = { User, Professional, Patient };

  await resetSchema(sequelize);

  laura = await createProfessional(models, {
    name: 'Laura',
    lastName: 'Gómez',
    speciality: 'Neural_Therapy',
    arrivalTime: '08:00:00',
    departureTime: '12:00:00',
    attentionInterval: 30,
  });
  carlos = await createProfessional(models, {
    name: 'Carlos',
    lastName: 'Muñoz',
    speciality: 'Physiotherapy',
    type: 'Therapist',
  });
  valentina = await createPatient(models, { idPatient: 1000000001, name: 'Valentina' });
  juan = await createPatient(models, { idPatient: 1000000002, name: 'Juan' });

  asMedico = bearer('Professional', MEDICO_CED);
  asAdmin = bearer('Admin', 1);
  asAgendador = bearer('Scheduler', 2);
  asValentina = bearer('Patient', valentina.idPatient);
  asJuan = bearer('Patient', juan.idPatient);

  // Un día hábil dentro de 10+ días
  dateApp = dateUtils.addDays(dateUtils.todayStr(), 10);
  while (dateUtils.isWeekend(dateApp)) dateApp = dateUtils.addDays(dateApp, 1);
  year = Number(dateApp.slice(0, 4));
  month = Number(dateApp.slice(5, 7)) - 1;

  // morgan imprime cada petición; se silencia para que la salida de Jest quede limpia.
  logSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
});

afterAll(async () => {
  if (logSpy) logSpy.mockRestore();
  if (sequelize) await sequelize.close();
  if (db) await db.stop();
});

const rowOf = (report, codProf) => report.professionals.find((p) => p.codProf === codProf);

describe('Sistema: backend completo (HTTP + auth + servicios + PostgreSQL)', () => {
  // Este flujo va en orden: cada paso usa lo que dejó el anterior en la BD.
  describe('Flujo completo: del agendamiento del paciente al reporte del médico', () => {
    let citaValentina;

    it('1. al inicio el médico ve el reporte del año sin citas', async () => {
      const res = await request(app).get(`${REPORT}?year=${year}`).set(asMedico);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ year, total: 0, professionals: [] });
      expect(res.body.totalsByMonth).toEqual(Array(12).fill(0));
    });

    it('2. la paciente consulta los horarios libres de la médica', async () => {
      const res = await request(app)
        .get('/api/appointments/generated')
        .query({ codProf: laura.codProf, date: dateApp })
        .set(asValentina);

      expect(res.status).toBe(200);
      expect(res.body.map((s) => s.timeApp)).toContain('09:00');
    });

    it('3. la paciente agenda una cita por la API (201)', async () => {
      const res = await request(app)
        .post('/api/appointments')
        .set(asValentina)
        .send({ codProf: laura.codProf, codPatient: valentina.codPatient, dateApp, timeApp: '09:00' });

      expect(res.status).toBe(201);
      expect(res.headers.location).toBe(`/api/appointments/${res.body.codApp}`);
      expect(res.body).toMatchObject({ codProf: laura.codProf, dateApp, statusApp: 'Scheduled' });
      citaValentina = res.body;
    });

    it('4. el horario agendado ya no aparece como libre', async () => {
      const res = await request(app)
        .get('/api/appointments/generated')
        .query({ codProf: laura.codProf, date: dateApp })
        .set(asJuan);

      expect(res.body.map((s) => s.timeApp)).not.toContain('09:00');
    });

    it('5. un agendador agenda otra cita para otro paciente', async () => {
      const res = await request(app)
        .post('/api/appointments')
        .set(asAgendador)
        .send({ codProf: laura.codProf, codPatient: juan.codPatient, dateApp, timeApp: '10:00' });

      expect(res.status).toBe(201);
    });

    it('6. el médico ve las 2 citas contadas en el mes y con el nombre de la médica', async () => {
      const res = await request(app).get(`${REPORT}?year=${year}`).set(asMedico);

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(2);
      expect(res.body.totalsByMonth[month]).toBe(2);

      const lauraRow = rowOf(res.body, laura.codProf);
      expect(lauraRow).toMatchObject({ name: 'Laura Gómez', specialityProf: 'Neural_Therapy', total: 2 });
      expect(lauraRow.counts[month]).toBe(2);
      expect(rowOf(res.body, carlos.codProf)).toBeUndefined();
    });

    it('7. la paciente cancela su cita por la API (204)', async () => {
      const res = await request(app)
        .delete(`/api/appointments/${citaValentina.codApp}`)
        .set(asValentina)
        .send({ reason: 'Tengo un viaje de trabajo' });

      expect(res.status).toBe(204);
    });

    it('8. el reporte ya no cuenta la cita cancelada, salvo que se pida incluirla', async () => {
      const sinCanceladas = await request(app).get(`${REPORT}?year=${year}`).set(asMedico);
      expect(sinCanceladas.body.total).toBe(1);
      expect(rowOf(sinCanceladas.body, laura.codProf).counts[month]).toBe(1);

      const conCanceladas = await request(app)
        .get(`${REPORT}?year=${year}&includeCancelled=true`)
        .set(asMedico);
      expect(conCanceladas.body.includeCancelled).toBe(true);
      expect(conCanceladas.body.total).toBe(2);
    });

    it('9. el selector de años incluye el año de las citas', async () => {
      const res = await request(app).get(YEARS).set(asMedico);

      expect(res.status).toBe(200);
      expect(res.body).toContain(year);
      expect(res.body).toContain(new Date().getFullYear());
    });

    it('10. el reporte de otro año no mezcla estas citas', async () => {
      const res = await request(app).get(`${REPORT}?year=${year - 5}`).set(asAdmin);

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(0);
    });
  });

  describe('Seguridad y validación sobre el sistema real', () => {
    it('un paciente no puede ver el reporte (403)', async () => {
      const res = await request(app).get(`${REPORT}?year=${year}`).set(asValentina);
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: 'No tienes permisos para esta acción' });
    });

    it('un agendador no puede ver el reporte (403)', async () => {
      expect((await request(app).get(`${REPORT}?year=${year}`).set(asAgendador)).status).toBe(403);
    });

    it('sin sesión no se puede ver el reporte ni agendar (401)', async () => {
      expect((await request(app).get(`${REPORT}?year=${year}`)).status).toBe(401);
      expect(
        (
          await request(app)
            .post('/api/appointments')
            .send({ codProf: laura.codProf, codPatient: juan.codPatient, dateApp, timeApp: '11:00' })
        ).status
      ).toBe(401);
    });

    it('un año inválido responde 400 con un mensaje claro', async () => {
      const res = await request(app).get(`${REPORT}?year=abc`).set(asMedico);
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/año/i);
    });

    it('una paciente no puede agendar a nombre de otra persona (403) y no se guarda nada', async () => {
      const antes = (await request(app).get(`${REPORT}?year=${year}&includeCancelled=true`).set(asMedico)).body.total;

      const res = await request(app)
        .post('/api/appointments')
        .set(asValentina)
        .send({ codProf: laura.codProf, codPatient: juan.codPatient, dateApp, timeApp: '11:30' });

      expect(res.status).toBe(403);
      const despues = (await request(app).get(`${REPORT}?year=${year}&includeCancelled=true`).set(asMedico)).body
        .total;
      expect(despues).toBe(antes);
    });

    it('agendar sin los datos obligatorios responde 400', async () => {
      const res = await request(app).post('/api/appointments').set(asAgendador).send({ codProf: laura.codProf });
      expect(res.status).toBe(400);
    });
  });
});