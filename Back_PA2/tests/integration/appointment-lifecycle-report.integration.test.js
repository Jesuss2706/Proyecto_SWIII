/**
 * PRUEBA DE INTEGRACIÓN — Agendar y cancelar citas se refleja en el reporte.
 *
 * Integra varias funcionalidades reales entre sí, sin mocks:
 *   appointment.service (create / cancel)  ->  people (paciente y médico)  ->  PostgreSQL
 *   appointment-report.service             ->  lee lo que quedó guardado
 *
 * Responde a la pregunta: "lo que agenda o cancela un paciente, ¿termina bien contado en el
 * reporte del médico?". Además comprueba las reglas de negocio de agendar y cancelar contra la BD.
 */
const { startTestDatabase, resetSchema } = require('../helpers/test-db');
const { createProfessional, createPatient } = require('../helpers/factories');

// Ver la explicación en appointment-report.integration.test.js
jest.mock('jwks-rsa', () => () => ({ getSigningKey: jest.fn() }));

jest.setTimeout(120000);

let db;
let sequelize;
let models;
let Appointment;
let appointmentService;
let reportService;
let dateUtils;

// Datos sembrados
let laura;
let carlos;
let inactiveProf;
let valentina; // paciente 1
let juan; // paciente 2

// Fechas futuras (el paciente solo puede cancelar con 2+ días de anticipación).
let in10Days;
let in20Days;
let year;

const PATIENT_TOKEN = (patient) => ({ role: 'Patient', sub: String(patient.idPatient) });
const STAFF = { role: 'Scheduler', sub: '999' };

beforeAll(async () => {
  db = await startTestDatabase();

  sequelize = require('../../src/config/db');
  const { User } = require('../../src/modules/auth');
  const Professional = require('../../src/modules/people/professional.model');
  const Patient = require('../../src/modules/people/patient.model');
  Appointment = require('../../src/modules/appointment/appointment.model');
  appointmentService = require('../../src/modules/appointment/appointment.service');
  reportService = require('../../src/modules/appointment/appointment-report.service');
  dateUtils = require('../../src/modules/appointment/date-utils');
  models = { User, Professional, Patient };

  await resetSchema(sequelize);

  laura = await createProfessional(models, { name: 'Laura', lastName: 'Gómez', speciality: 'Neural_Therapy' });
  carlos = await createProfessional(models, {
    name: 'Carlos',
    lastName: 'Muñoz',
    speciality: 'Physiotherapy',
    type: 'Therapist',
  });
  inactiveProf = await createProfessional(models, { name: 'Pedro', lastName: 'Ruiz', status: 'Inactive' });
  valentina = await createPatient(models, { idPatient: 1000000001, name: 'Valentina' });
  juan = await createPatient(models, { idPatient: 1000000002, name: 'Juan' });

  in10Days = dateUtils.addDays(dateUtils.todayStr(), 10);
  in20Days = dateUtils.addDays(dateUtils.todayStr(), 20);
  year = Number(in10Days.slice(0, 4));
});

afterAll(async () => {
  if (sequelize) await sequelize.close();
  if (db) await db.stop();
});

beforeEach(async () => {
  // Cada prueba arranca sin citas (los médicos y pacientes se conservan).
  await Appointment.destroy({ where: {}, truncate: true, restartIdentity: true });
});

const countFor = (report, codProf) => report.professionals.find((p) => p.codProf === codProf)?.total ?? 0;

describe('Integración: agendar y cancelar citas se refleja en el reporte', () => {
  it('las citas agendadas por pacientes aparecen en el reporte del año y del mes correctos', async () => {
    const cita1 = await appointmentService.create(
      { codProf: laura.codProf, codPatient: valentina.codPatient, dateApp: in10Days, timeApp: '09:00' },
      PATIENT_TOKEN(valentina)
    );
    await appointmentService.create(
      { codProf: laura.codProf, codPatient: juan.codPatient, dateApp: in10Days, timeApp: '09:30' },
      STAFF // un agendador también puede agendar
    );

    // Quedó guardada de verdad en la BD
    const saved = await Appointment.findByPk(cita1.codApp);
    expect(saved.statusApp).toBe('Scheduled');
    expect(saved.dateApp).toBe(in10Days);

    const report = await reportService.monthlyByProfessional(year);
    const month = Number(in10Days.slice(5, 7)) - 1;
    const lauraRow = report.professionals.find((p) => p.codProf === laura.codProf);

    expect(report.total).toBe(2);
    expect(lauraRow.name).toBe('Laura Gómez');
    expect(lauraRow.counts[month]).toBe(2);
    expect(countFor(report, carlos.codProf)).toBe(0);
  });

  it('al cancelar una cita deja de contar en el reporte (salvo que se incluyan canceladas)', async () => {
    const cita = await appointmentService.create(
      { codProf: carlos.codProf, codPatient: valentina.codPatient, dateApp: in20Days, timeApp: '10:00' },
      PATIENT_TOKEN(valentina)
    );
    const reportYear = Number(in20Days.slice(0, 4));
    expect(countFor(await reportService.monthlyByProfessional(reportYear), carlos.codProf)).toBe(1);

    const ok = await appointmentService.cancel(cita.codApp, PATIENT_TOKEN(valentina), 'Tengo un viaje de trabajo');
    expect(ok).toBe(true);

    // La cancelación quedó guardada con su motivo y fecha
    const saved = await Appointment.findByPk(cita.codApp);
    expect(saved.statusApp).toBe('Cancelled');
    expect(saved.cancelReason).toBe('Tengo un viaje de trabajo');
    expect(saved.cancelledAt).toBeInstanceOf(Date);

    expect(countFor(await reportService.monthlyByProfessional(reportYear), carlos.codProf)).toBe(0);
    const withCancelled = await reportService.monthlyByProfessional(reportYear, { includeCancelled: true });
    expect(countFor(withCancelled, carlos.codProf)).toBe(1);
  });

  it('un paciente con una cita pendiente no puede agendar otra hasta cancelarla', async () => {
    const cita = await appointmentService.create(
      { codProf: laura.codProf, codPatient: juan.codPatient, dateApp: in10Days, timeApp: '11:00' },
      PATIENT_TOKEN(juan)
    );

    await expect(
      appointmentService.create(
        { codProf: carlos.codProf, codPatient: juan.codPatient, dateApp: in20Days, timeApp: '08:00' },
        PATIENT_TOKEN(juan)
      )
    ).rejects.toThrow('ya tiene una cita agendada');

    await appointmentService.cancel(cita.codApp, PATIENT_TOKEN(juan), 'Ya no necesito la cita');

    // Después de cancelar sí puede volver a agendar
    await expect(
      appointmentService.create(
        { codProf: carlos.codProf, codPatient: juan.codPatient, dateApp: in20Days, timeApp: '08:00' },
        PATIENT_TOKEN(juan)
      )
    ).resolves.toMatchObject({ statusApp: 'Scheduled' });

    expect(await Appointment.count({ where: { codPatient: juan.codPatient } })).toBe(2);
  });

  it('no deja agendar con un médico desactivado ni para un paciente que no existe', async () => {
    await expect(
      appointmentService.create(
        { codProf: inactiveProf.codProf, codPatient: valentina.codPatient, dateApp: in10Days, timeApp: '09:00' },
        STAFF
      )
    ).rejects.toThrow(`No existe el profesional con código: ${inactiveProf.codProf}`);

    await expect(
      appointmentService.create({ codProf: laura.codProf, codPatient: 9999, dateApp: in10Days, timeApp: '09:00' }, STAFF)
    ).rejects.toThrow('No existe el paciente con código: 9999');

    expect(await Appointment.count()).toBe(0);
    expect((await reportService.monthlyByProfessional(year)).total).toBe(0);
  });

  it('un paciente no puede agendar ni cancelar citas de otra persona', async () => {
    await expect(
      appointmentService.create(
        { codProf: laura.codProf, codPatient: juan.codPatient, dateApp: in10Days, timeApp: '09:00' },
        PATIENT_TOKEN(valentina) // Valentina intenta agendar a nombre de Juan
      )
    ).rejects.toThrow('Solo puedes agendar citas para tu propia cédula.');

    const citaDeJuan = await appointmentService.create(
      { codProf: laura.codProf, codPatient: juan.codPatient, dateApp: in10Days, timeApp: '09:00' },
      PATIENT_TOKEN(juan)
    );
    await expect(
      appointmentService.cancel(citaDeJuan.codApp, PATIENT_TOKEN(valentina), 'Intento cancelar la de otro')
    ).rejects.toThrow('Solo puedes cancelar tus propias citas.');

    // La cita de Juan sigue intacta y sigue contando en el reporte
    expect((await Appointment.findByPk(citaDeJuan.codApp)).statusApp).toBe('Scheduled');
    expect(countFor(await reportService.monthlyByProfessional(year), laura.codProf)).toBe(1);
  });
});