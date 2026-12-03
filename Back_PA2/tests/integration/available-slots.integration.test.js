/**
 * PRUEBA DE INTEGRACIÓN — Horarios disponibles para agendar.
 *
 * Integra, sin mocks:
 *   appointment.service.generateAvailableSlots  ->  slot-generator
 *                                               ->  people (horario del médico en la BD)
 *                                               ->  citas ya guardadas en PostgreSQL
 *
 * Lo que un unitario no puede garantizar: que la hora que devuelve Postgres para una cita
 * ("09:00:00") coincida con la del horario generado ("09:00"), que el filtro por fecha y estado
 * de la consulta sea correcto y que el horario configurado del médico se lea bien de la BD.
 */
const { startTestDatabase, resetSchema } = require('../helpers/test-db');
const { createProfessional, createPatient } = require('../helpers/factories');

// Ver la explicación en appointment-report.integration.test.js
jest.mock('jwks-rsa', () => () => ({ getSigningKey: jest.fn() }));

jest.setTimeout(120000);

// Fecha fija y lejana: un martes, para no depender de "hoy" (ni de la hora actual).
const DATE = '2030-03-05'; // TUESDAY
const OTHER_DATE = '2030-03-06'; // WEDNESDAY

let db;
let sequelize;
let models;
let Appointment;
let appointmentService;

let laura; // 08:00–10:00 cada 30 min -> 4 horarios
let carlos; // 08:00–09:00 cada 20 min -> 3 horarios
let sofia; // no atiende los martes
let inactiveProf;
let patient;

const STAFF = { role: 'Scheduler', sub: '999' };
const times = (slots) => slots.map((s) => s.timeApp);

beforeAll(async () => {
  db = await startTestDatabase();

  sequelize = require('../../src/config/db');
  const { User } = require('../../src/modules/auth');
  const Professional = require('../../src/modules/people/professional.model');
  const Patient = require('../../src/modules/people/patient.model');
  Appointment = require('../../src/modules/appointment/appointment.model');
  appointmentService = require('../../src/modules/appointment/appointment.service');
  models = { User, Professional, Patient };

  await resetSchema(sequelize);

  laura = await createProfessional(models, {
    name: 'Laura',
    lastName: 'Gómez',
    speciality: 'Neural_Therapy',
    arrivalTime: '08:00:00',
    departureTime: '10:00:00',
    attentionInterval: 30,
  });
  carlos = await createProfessional(models, {
    name: 'Carlos',
    lastName: 'Muñoz',
    speciality: 'Physiotherapy',
    type: 'Therapist',
    arrivalTime: '08:00:00',
    departureTime: '09:00:00',
    attentionInterval: 20,
  });
  sofia = await createProfessional(models, {
    name: 'Sofía',
    lastName: 'Rojas',
    speciality: 'Physiotherapy',
    type: 'Therapist',
    arrivalTime: '08:00:00',
    departureTime: '09:00:00',
    attentionInterval: 30,
    unavailableDays: 'MONDAY, TUESDAY',
  });
  inactiveProf = await createProfessional(models, {
    name: 'Pedro',
    lastName: 'Ruiz',
    speciality: 'Physiotherapy',
    status: 'Inactive',
    arrivalTime: '08:00:00',
    departureTime: '09:00:00',
  });
  patient = await createPatient(models, { idPatient: 1000000003 });
});

afterAll(async () => {
  if (sequelize) await sequelize.close();
  if (db) await db.stop();
});

beforeEach(async () => {
  await Appointment.destroy({ where: {}, truncate: true, restartIdentity: true });
});

describe('Integración: horarios disponibles (generador + horario del médico + citas en PostgreSQL)', () => {
  it('genera los horarios según la jornada e intervalo guardados para el médico', async () => {
    const slots = await appointmentService.generateAvailableSlots(laura.codProf, DATE);

    expect(times(slots)).toEqual(['08:00', '08:30', '09:00', '09:30']);
    expect(slots[0]).toMatchObject({
      dateApp: DATE,
      codProf: laura.codProf,
      professionalName: 'Laura Gómez',
      specialityProf: 'Neural_Therapy',
    });

    // Con intervalo de 20 min el último horario es 08:40 (08:40 + 20 = 09:00, la salida)
    expect(times(await appointmentService.generateAvailableSlots(carlos.codProf, DATE))).toEqual([
      '08:00',
      '08:20',
      '08:40',
    ]);
  });

  it('un horario ya agendado deja de aparecer como disponible', async () => {
    await appointmentService.create(
      { codProf: laura.codProf, codPatient: patient.codPatient, dateApp: DATE, timeApp: '09:00' },
      STAFF
    );

    // Postgres guarda "09:00:00"; el generador debe reconocerlo como el horario "09:00".
    const slots = await appointmentService.generateAvailableSlots(laura.codProf, DATE);
    expect(times(slots)).toEqual(['08:00', '08:30', '09:30']);
  });

  it('al cancelar la cita, el horario vuelve a quedar disponible', async () => {
    const cita = await appointmentService.create(
      { codProf: laura.codProf, codPatient: patient.codPatient, dateApp: DATE, timeApp: '08:30' },
      STAFF
    );
    expect(times(await appointmentService.generateAvailableSlots(laura.codProf, DATE))).not.toContain('08:30');

    await appointmentService.cancel(cita.codApp, STAFF);

    expect(times(await appointmentService.generateAvailableSlots(laura.codProf, DATE))).toContain('08:30');
  });

  it('una cita ocupa solo el horario de ese médico y de esa fecha', async () => {
    await appointmentService.create(
      { codProf: laura.codProf, codPatient: patient.codPatient, dateApp: DATE, timeApp: '08:00' },
      STAFF
    );

    // Carlos sigue libre a las 08:00 el mismo día
    expect(times(await appointmentService.generateAvailableSlots(carlos.codProf, DATE))).toContain('08:00');
    // Y Laura sigue libre a las 08:00 al día siguiente
    expect(times(await appointmentService.generateAvailableSlots(laura.codProf, OTHER_DATE))).toContain('08:00');
  });

  it('no ofrece horarios en los días que el médico no atiende', async () => {
    expect(await appointmentService.generateAvailableSlots(sofia.codProf, DATE)).toEqual([]); // martes
    expect(times(await appointmentService.generateAvailableSlots(sofia.codProf, OTHER_DATE))).toEqual([
      '08:00',
      '08:30',
    ]); // miércoles
  });

  it('por especialidad solo trae médicos activos de esa especialidad que atienden ese día', async () => {
    const slots = await appointmentService.generateAvailableSlots(null, DATE, 'Physiotherapy');

    // Sofía no atiende los martes y Pedro está inactivo: solo quedan los horarios de Carlos.
    const profs = [...new Set(slots.map((s) => s.codProf))];
    expect(profs).toEqual([carlos.codProf]);
    expect(slots.every((s) => s.specialityProf === 'Physiotherapy')).toBe(true);
    expect(slots.some((s) => s.codProf === inactiveProf.codProf)).toBe(false);
  });

  it('un médico desactivado no tiene horarios disponibles', async () => {
    expect(await appointmentService.generateAvailableSlots(inactiveProf.codProf, DATE)).toEqual([]);
  });
});