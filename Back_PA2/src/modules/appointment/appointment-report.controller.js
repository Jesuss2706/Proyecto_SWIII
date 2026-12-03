const reportService = require('./appointment-report.service');

/**
 * GET /api/appointments/reports/monthly-by-professional?year=2026&includeCancelled=false
 * Si no llega el año, se usa el año actual.
 */
async function monthlyByProfessional(req, res, next) {
  try {
    const year = req.query.year ?? new Date().getFullYear();
    const includeCancelled = String(req.query.includeCancelled).toLowerCase() === 'true';
    res.json(await reportService.monthlyByProfessional(year, { includeCancelled }));
  } catch (err) {
    next(err);
  }
}

/** GET /api/appointments/reports/years */
async function availableYears(req, res, next) {
  try {
    res.json(await reportService.availableYears());
  } catch (err) {
    next(err);
  }
}

module.exports = { monthlyByProfessional, availableYears };