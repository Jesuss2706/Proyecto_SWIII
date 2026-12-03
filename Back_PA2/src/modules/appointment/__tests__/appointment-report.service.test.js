jest.mock('../appointment.model', () => ({
  findAll: jest.fn(),
  min: jest.fn(),
  max: jest.fn(),
}));
jest.mock('../../people', () => ({
  getProfessionalByCod: jest.fn(),
}));

const { Op } = require('sequelize');
const Appointment = require('../appointment.model');
const people = require('../../people');
const reportService = require('../appointment-report.service');
const { BadRequestError } = require('../../../shared/errors');

describe('appointment-report.service', () => {
  describe('monthlyByProfessional', () => {
    beforeEach(() => {
      people.getProfessionalByCod.mockImplementation(async (cod) =>
        ({
          1: { nameProf: 'Zoe', lastNameProf: 'Ruiz', specialityProf: 'Physiotherapy', typeProf: 'Therapist' },
          2: { nameProf: 'Ana', lastNameProf: 'Paz', specialityProf: 'Chiropractor', typeProf: 'Doctor' },
        })[cod] ?? null
      );
    });

    it('cuenta las citas por mes y profesional, ordenado por nombre', async () => {
      Appointment.findAll.mockResolvedValue([
        { codProf: 1, dateApp: '2026-01-10' },
        { codProf: 1, dateApp: '2026-01-20' },
        { codProf: 1, dateApp: '2026-03-05' },
        { codProf: 2, dateApp: '2026-12-31' },
      ]);

      const report = await reportService.monthlyByProfessional('2026');

      expect(report.year).toBe(2026);
      expect(report.total).toBe(4);
      expect(report.totalsByMonth[0]).toBe(2);
      expect(report.totalsByMonth[2]).toBe(1);
      expect(report.totalsByMonth[11]).toBe(1);
      expect(report.professionals.map((p) => p.name)).toEqual(['Ana Paz', 'Zoe Ruiz']);
      expect(report.professionals[1].counts.slice(0, 3)).toEqual([2, 0, 1]);
      expect(report.professionals[1].total).toBe(3);
    });

    it('filtra por el año y excluye canceladas por defecto', async () => {
      Appointment.findAll.mockResolvedValue([]);
      await reportService.monthlyByProfessional(2025);

      const { where } = Appointment.findAll.mock.calls[0][0];
      expect(where.dateApp[Op.between]).toEqual(['2025-01-01', '2025-12-31']);
      expect(where.statusApp).toEqual({ [Op.ne]: 'Cancelled' });
    });

    it('incluye canceladas si se pide', async () => {
      Appointment.findAll.mockResolvedValue([]);
      const report = await reportService.monthlyByProfessional(2025, { includeCancelled: true });

      expect(Appointment.findAll.mock.calls[0][0].where.statusApp).toBeUndefined();
      expect(report.includeCancelled).toBe(true);
      expect(report.professionals).toEqual([]);
      expect(report.totalsByMonth).toEqual(Array(12).fill(0));
    });

    it('usa un nombre genérico si el profesional ya no existe', async () => {
      Appointment.findAll.mockResolvedValue([{ codProf: 99, dateApp: '2026-05-01' }]);
      const report = await reportService.monthlyByProfessional(2026);
      expect(report.professionals[0].name).toBe('Profesional #99');
    });

    it.each(['abc', '1999', '2101', '2026.5'])('rechaza el año inválido %s', async (year) => {
      await expect(reportService.monthlyByProfessional(year)).rejects.toThrow(BadRequestError);
    });
  });

  describe('availableYears', () => {
    it('devuelve el rango de años con citas, del más reciente al más antiguo', async () => {
      const current = new Date().getFullYear();
      Appointment.min.mockResolvedValue(`${current - 2}-04-01`);
      Appointment.max.mockResolvedValue(`${current}-02-01`);

      expect(await reportService.availableYears()).toEqual([current, current - 1, current - 2]);
    });

    it('sin citas devuelve solo el año actual', async () => {
      Appointment.min.mockResolvedValue(null);
      Appointment.max.mockResolvedValue(null);
      expect(await reportService.availableYears()).toEqual([new Date().getFullYear()]);
    });
  });
});