const { Router } = require('express');
const controller = require('./appointment.controller');
const reportController = require('./appointment-report.controller');
const { requireRole } = require('../../shared/middlewares/auth.middleware');

const router = Router();

// Reporte gráfico: cantidad de citas por mes y profesional en un año.
router.get(
  '/reports/monthly-by-professional',
  requireRole('Professional', 'Admin'),
  reportController.monthlyByProfessional
);
router.get('/reports/years', requireRole('Professional', 'Admin'), reportController.availableYears);

// Rutas estáticas o de más de un segmento van antes de '/:id' para que
// Express no interprete, por ejemplo, "generated" como un id.
router.get('/generated/speciality/:speciality', controller.generateBySpeciality);
router.get('/generated', controller.getGeneratedAppointments);
router.get('/first-available/:speciality', controller.findFirstAvailable);
router.get('/professional/speciality/:specialityProf', controller.findBySpecialityProf);
router.get('/professional/:codProf/date/:date', controller.findByCodProfAndDate);
router.get('/professional/:codProf', controller.findByCodProf);
// Historial de un paciente por cédula: solo personal de la clínica.
router.get(
  '/patient/cedula/:idPatient',
  requireRole('Professional', 'Scheduler', 'Admin'),
  controller.findHistoryByPatientCedula
);
router.get('/patient/:codPatient', controller.findByCodPatient);
router.get('/status/:status', controller.findByStatus);
router.get('/date/:date', controller.findByDate);

router.post('/export', controller.exportAppointments);
router.post('/', controller.create);

router.get('/', controller.findAll);
router.get('/:id', controller.findById);

// Cambiar estado o reagendar es tarea del personal. El paciente cancela por DELETE,
// donde se validan la anticipación mínima y el motivo.
router.put('/:id/status', requireRole('Professional', 'Scheduler', 'Admin'), controller.updateStatus);
router.put('/:id', requireRole('Professional', 'Scheduler', 'Admin'), controller.update);
router.delete('/:id', controller.cancel);

module.exports = router;