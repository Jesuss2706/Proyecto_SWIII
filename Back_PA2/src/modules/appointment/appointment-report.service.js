const { Op } = require('sequelize');
const Appointment = require('./appointment.model');
const people = require('../people');
const { BadRequestError } = require('../../shared/errors');

const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

/** Valida y convierte el año recibido (query string) a número. */
function parseYear(value) {
  const year = Number(value);
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) {
    throw new BadRequestError(`El año debe ser un número entre ${MIN_YEAR} y ${MAX_YEAR}.`);
  }
  return year;
}

/** 'YYYY-MM-DD' (o Date) -> { year, monthIndex 0..11 } */
function splitDate(dateApp) {
  const iso = dateApp instanceof Date ? dateApp.toISOString() : String(dateApp);
  return { year: Number(iso.slice(0, 4)), monthIndex: Number(iso.slice(5, 7)) - 1 };
}

/**
 * Reporte de cantidad de citas por mes y por profesional para un año.
 * Por defecto no cuenta las citas canceladas (no se atendieron).
 *
 * Respuesta:
 * {
 *   year, includeCancelled, total,
 *   totalsByMonth: [12 números],
 *   professionals: [{ codProf, name, specialityProf, typeProf, counts: [12], total }]
 * }
 */
async function monthlyByProfessional(yearInput, { includeCancelled = false } = {}) {
  const year = parseYear(yearInput);

  const where = { dateApp: { [Op.between]: [`${year}-01-01`, `${year}-12-31`] } };
  if (!includeCancelled) where.statusApp = { [Op.ne]: 'Cancelled' };

  const rows = await Appointment.findAll({ where, attributes: ['codProf', 'dateApp'], raw: true });

  // codProf -> [12 contadores]
  const countsByProf = new Map();
  const totalsByMonth = Array(12).fill(0);

  for (const row of rows) {
    const { monthIndex } = splitDate(row.dateApp);
    if (monthIndex < 0 || monthIndex > 11) continue;
    if (!countsByProf.has(row.codProf)) countsByProf.set(row.codProf, Array(12).fill(0));
    countsByProf.get(row.codProf)[monthIndex] += 1;
    totalsByMonth[monthIndex] += 1;
  }

  // Sin filtrar por estado: un profesional desactivado igual tuvo citas ese año.
  const professionals = await Promise.all(
    [...countsByProf.entries()].map(async ([codProf, counts]) => {
      const prof = await people.getProfessionalByCod(codProf);
      return {
        codProf: Number(codProf),
        name: prof ? `${prof.nameProf} ${prof.lastNameProf}`.trim() : `Profesional #${codProf}`,
        specialityProf: prof ? prof.specialityProf : null,
        typeProf: prof ? prof.typeProf : null,
        counts,
        total: counts.reduce((a, b) => a + b, 0),
      };
    })
  );

  // Orden estable por nombre: así cada profesional conserva su color en el gráfico.
  professionals.sort((a, b) => a.name.localeCompare(b.name, 'es'));

  return {
    year,
    includeCancelled: Boolean(includeCancelled),
    total: rows.length,
    totalsByMonth,
    professionals,
  };
}

/**
 * Años que se pueden consultar: desde la cita más antigua hasta la más reciente,
 * incluyendo siempre el año actual. Ordenados del más reciente al más antiguo.
 */
async function availableYears() {
  const [min, max] = await Promise.all([Appointment.min('dateApp'), Appointment.max('dateApp')]);
  const current = new Date().getFullYear();

  const first = Math.min(min ? splitDate(min).year : current, current);
  const last = Math.max(max ? splitDate(max).year : current, current);

  const years = [];
  for (let y = last; y >= first; y--) years.push(y);
  return years;
}

module.exports = { monthlyByProfessional, availableYears, parseYear };