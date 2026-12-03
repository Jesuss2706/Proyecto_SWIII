/**
 * PRUEBA DE INTEGRACIÓN — Reporte de citas por mes y profesional.
 *
 * A diferencia de la unitaria (que simula la BD y el módulo people), aquí todo es real:
 *   appointment-report.service  ->  Sequelize  ->  PostgreSQL
 *                               ->  people.facade (profesional + usuario de auth, con JOIN entre schemas)
 *
 * Así se comprueba lo que un mock no puede: que la consulta filtra bien por año y estado,
 * que Postgres devuelve las fechas en el formato que espera el servicio y que los nombres
 * de los médicos salen del JOIN real con auth.users.
 */
const { startTestDatabase, resetSchema } = require('../helpers/test-db');

// Los index.js de los módulos cargan sus rutas, y con ellas el middleware de Keycloak (jwks-rsa),
// que Jest no puede cargar (es ESM). Aquí no se usa autenticación, así que se reemplaza por un
// cliente vacío. Todo lo que SÍ se prueba (servicio, BD, people) es real.
jest.mock('jwks-rsa', () => () => ({ getSigningKey: jest.fn() }));

jest.setTimeout(120000); // la primera vez Docker puede tardar descargando la imagen

let db;
let sequelize;
let Appointment;
let User;
let Professional;
let reportService;

// Datos sembrados (se llenan en beforeAll)
const prof = {};

beforeAll(async () => {
  db = await startTestDatabase();

  // Los require van DESPUÉS de configurar la BD (ver tests/helpers/test-db.js).
  sequelize = require('../../src/config/db');
  ({ User } = require('../../src/modules/auth'));
  Appointment = require('../../src/modules/appointment/appointment.model');
  Professional = require('../../src/modules/people/professional.model');
  reportService = require('../../src/modules/appointment/appointment-report.service');

  await resetSchema(sequelize);
  await seed();
});

afterAll(async () => {
  if (sequelize) await sequelize.close();
  if (db) await db.stop();
});

async function createProfessional({ ced, name, lastName, speciality, type, status = 'Active' }) {
  const user = await User.create({
    cedUser: ced,
    nameUser: name,
    lastNameUser: lastName,
    roleUser: 'Professional',
  });
  return Professional.create({
    codUser: user.codUser,
    genProf: 'F',
    typeProf: type,
    specialityProf: speciality,
    statusProf: status,
    arrivalTime: '08:00:00',
    departureTime: '17:00:00',
    attentionInterval: 30,
  });
}

function appointment(codProf, dateApp, statusApp = 'Scheduled') {
  return { codProf, codPatient: 1, dateApp, timeApp: '09:00:00', statusApp };
}

async function seed() {
  const laura = await createProfessional({
    ced: 1001,
    name: 'Laura',
    lastName: 'Gómez',
    speciality: 'Neural_Therapy',
    type: 'Doctor',
  });
  const carlos = await createProfessional({
    ced: 1002,
    name: 'Carlos',
    lastName: 'Muñoz',
    speciality: 'Physiotherapy',
    type: 'Therapist',
  });
  // Un médico ya desactivado: sus citas del año igual deben contar en el reporte.
  const ana = await createProfessional({
    ced: 1003,
    name: 'Ana',
    lastName: 'Paz',
    speciality: 'Chiropractor',
    type: 'Doctor',
    status: 'Inactive',
  });
  Object.assign(prof, { laura: laura.codProf, carlos: carlos.codProf, ana: ana.codProf });

  await Appointment.bulkCreate([
    // ----- 2026 -----
    appointment(laura.codProf, '2026-01-01'), // borde: primer día del año
    appointment(laura.codProf, '2026-01-15', 'Completed'),
    appointment(laura.codProf, '2026-03-10'),
    appointment(laura.codProf, '2026-03-11', 'Cancelled'), // no cuenta por defecto
    appointment(carlos.codProf, '2026-03-20'),
    appointment(carlos.codProf, '2026-12-31'), // borde: último día del año
    appointment(ana.codProf, '2026-06-05', 'Completed'),
    // ----- otros años: nunca deben aparecer en 2026 -----
    appointment(laura.codProf, '2025-12-31'),
    appointment(carlos.codProf, '2027-01-01'),
    appointment(carlos.codProf, '2024-07-07'),
  ]);
}

const byName = (report, name) => report.professionals.find((p) => p.name === name);

describe('Integración: reporte de citas por mes y profesional (servicio + Sequelize + PostgreSQL)', () => {
  it('cuenta las citas por mes y médico usando los datos reales de la BD', async () => {
    const report = await reportService.monthlyByProfessional(2026);

    expect(report.year).toBe(2026);
    // 7 citas de 2026, menos 1 cancelada = 6
    expect(report.total).toBe(6);
    expect(report.totalsByMonth).toEqual([2, 0, 2, 0, 0, 1, 0, 0, 0, 0, 0, 1]);

    const laura = byName(report, 'Laura Gómez');
    expect(laura.codProf).toBe(prof.laura);
    expect(laura.specialityProf).toBe('Neural_Therapy');
    expect(laura.counts).toEqual([2, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(laura.total).toBe(3);

    const carlos = byName(report, 'Carlos Muñoz');
    expect(carlos.counts[2]).toBe(1); // marzo
    expect(carlos.counts[11]).toBe(1); // diciembre
    expect(carlos.total).toBe(2);
  });

  it('respeta los bordes del año: 31/12 del año anterior y 01/01 del siguiente no entran', async () => {
    const report = await reportService.monthlyByProfessional(2026);

    // Laura tiene una cita el 2025-12-31 y Carlos el 2027-01-01: ninguna debe sumar.
    expect(byName(report, 'Laura Gómez').counts[0]).toBe(2); // solo 01/01 y 15/01 de 2026
    expect(byName(report, 'Carlos Muñoz').counts[0]).toBe(0);
  });

  it('incluye a médicos desactivados que tuvieron citas ese año, ordenados por nombre', async () => {
    const report = await reportService.monthlyByProfessional(2026);

    expect(report.professionals.map((p) => p.name)).toEqual(['Ana Paz', 'Carlos Muñoz', 'Laura Gómez']);
    expect(byName(report, 'Ana Paz').counts[5]).toBe(1); // junio
  });

  it('incluye las canceladas solo cuando se pide', async () => {
    const report = await reportService.monthlyByProfessional(2026, { includeCancelled: true });

    expect(report.includeCancelled).toBe(true);
    expect(report.total).toBe(7);
    expect(byName(report, 'Laura Gómez').counts[2]).toBe(2); // 10/03 + 11/03 (cancelada)
  });

  it('genera el reporte de otro año con solo las citas de ese año', async () => {
    const report = await reportService.monthlyByProfessional(2025);

    expect(report.total).toBe(1);
    expect(report.professionals).toHaveLength(1);
    expect(report.professionals[0].name).toBe('Laura Gómez');
    expect(report.professionals[0].counts[11]).toBe(1);
  });

  it('devuelve un reporte vacío para un año sin citas', async () => {
    const report = await reportService.monthlyByProfessional(2010);

    expect(report.total).toBe(0);
    expect(report.professionals).toEqual([]);
    expect(report.totalsByMonth).toEqual(Array(12).fill(0));
  });

  it('calcula los años disponibles a partir de la cita más antigua y la más reciente', async () => {
    const years = await reportService.availableYears();
    const current = new Date().getFullYear();

    // Citas guardadas: de 2024 a 2027 (y siempre incluye el año actual).
    const last = Math.max(2027, current);
    const first = Math.min(2024, current);
    expect(years[0]).toBe(last);
    expect(years[years.length - 1]).toBe(first);
    expect(years).toContain(2025);
    expect(years).toHaveLength(last - first + 1);
  });
});