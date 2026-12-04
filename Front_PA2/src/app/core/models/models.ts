/* ==========================================================================
   Tipos espejo de los modelos Sequelize del backend (Back_PA2).
   Mantener sincronizado con: auth.model.js, patient.model.js,
   professional.model.js, appointment.model.js
   ========================================================================== */

export type UserRole = 'Professional' | 'Admin' | 'Patient' | 'Scheduler';
export type Status = 'Active' | 'Inactive';
export type ProfType = 'Doctor' | 'Therapist';
export type Speciality = 'Neural_Therapy' | 'Chiropractor' | 'Physiotherapy' | 'General';
export type AppointmentStatus = 'Scheduled' | 'Completed' | 'Cancelled' | 'Rescheduled';

/** Etiquetas en español para mostrar en la interfaz. */
export const SPECIALITY_LABELS: Record<Speciality, string> = {
  Neural_Therapy: 'Terapia neural',
  Chiropractor: 'Quiropraxia',
  Physiotherapy: 'Fisioterapia',
  General: 'Medicina general',
};

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  Scheduled: 'Agendada',
  Completed: 'Atendida',
  Cancelled: 'Cancelada',
  Rescheduled: 'Reagendada',
};

export const WEEKDAYS = [
  { key: 'MONDAY', label: 'Lunes' },
  { key: 'TUESDAY', label: 'Martes' },
  { key: 'WEDNESDAY', label: 'Miércoles' },
  { key: 'THURSDAY', label: 'Jueves' },
  { key: 'FRIDAY', label: 'Viernes' },
  { key: 'SATURDAY', label: 'Sábado' },
  { key: 'SUNDAY', label: 'Domingo' },
];

export interface User {
  codUser: number;
  cedUser: number;
  nameUser: string;
  secondNameUser?: string | null;
  lastNameUser: string;
  secondLastNameUser?: string | null;
  statusUser: Status;
  roleUser: UserRole;
}

export interface LoginRequest {
  cedUser: number;
  password: string;
}

export interface LoginResponse {
  token: string;
  user?: User;
}

export interface RegisterRequest {
  cedUser: number;
  passUser: string;
  email: string;
  nameUser: string;
  secondNameUser?: string;
  lastNameUser: string;
  secondLastNameUser?: string;
}

export interface NewProfessionalRequest {
  cedUser: number;
  passUser: string;
  email: string;
  nameUser: string;
  secondNameUser?: string;
  lastNameUser: string;
  secondLastNameUser?: string;
  genProf: string;
  phoneProf?: string;
  typeProf: ProfType;
  specialityProf: Speciality;
  /** 'HH:mm:ss' */
  arrivalTime: string;
  departureTime: string;
  attentionInterval: number;
  /** 'MONDAY,SUNDAY' — días en los que NO atiende */
  unavailableDays: string;
  imageProf?: string;
}

export interface NewSchedulerRequest {
  cedUser: number;
  passUser: string;
  email: string;
  nameUser: string;
  secondNameUser?: string;
  lastNameUser: string;
  secondLastNameUser?: string;
}
export interface Patient {
  codPatient: number;
  idPatient: number;
  namePatient: string;
  secondNamePatient?: string | null;
  lastNamePatient: string;
  secondLastNamePatient?: string | null;
  phonePatient?: number | null;
  dateBirthPatient?: string | null;
  genderPatient: string;
}

export type PatientRequest = Omit<Patient, 'codPatient'>;

export interface Professional {
  codProf: number;
  codUser: number;
  genProf: string;
  phoneProf?: string | null;
  statusProf: Status;
  typeProf: ProfType;
  specialityProf: Speciality;
  /** 'HH:mm:ss' */
  arrivalTime: string;
  departureTime: string;
  /** minutos entre cita y cita */
  attentionInterval: number;
  /** 'MONDAY,WEDNESDAY' — días en los que NO atiende */
  unavailableDays?: string | null;
  /** URL de la foto del profesional (opcional). */
  imageProf?: string | null;
  /** Datos del usuario (auth) asociado, incluidos directamente por el backend. */
  user?: User;
}

/** Arma "Nombre Segundo Nombre Apellido Segundo Apellido" a partir del User asociado a un profesional. */
export function professionalFullName(p: Professional): string {
  const u = p.user;
  if (!u) return '';
  const name = [u.nameUser, u.secondNameUser].filter(Boolean).join(' ');
  const lastName = [u.lastNameUser, u.secondLastNameUser].filter(Boolean).join(' ');
  return `${name} ${lastName}`.trim();
}

/** Campos de agenda que acepta PUT /people/professionals/:id */
export interface ProfessionalScheduleRequest {
  arrivalTime: string;
  departureTime: string;
  attentionInterval: number;
  unavailableDays: string;
}

/**
 * Profesional "público" — lo que devuelve GET /public/people/professionals
 * (sin autenticación). Ya viene mapeado por el backend: sin datos de auth,
 * sin codUser/statusProf/genProf. Se usa en el Home, sección "Nuestro equipo".
 */
export interface PublicProfessional {
  codProf: number;
  nameProf: string;
  lastNameProf: string;
  specialityProf: Speciality;
  typeProf: ProfType;
  arrivalTime: string;
  departureTime: string;
  attentionInterval: number;
  unavailableDays?: string | null;
  imageProf?: string | null;
}

export interface Appointment {
  codApp: number;
  codProf: number;
  codPatient: number;
  /** 'YYYY-MM-DD' */
  dateApp: string;
  /** 'HH:mm:ss' */
  timeApp: string;
  descApp?: string | null;
  statusApp: AppointmentStatus;
  /** Justificación que dejó quien canceló la cita. */
  cancelReason?: string | null;
  cancelledAt?: string | null;
}

/** Cita del historial de un paciente, con los datos del profesional ya resueltos. */
export interface HistoryAppointment extends Appointment {
  professionalName: string;
  specialityProf: Speciality | null;
  typeProf: ProfType | null;
}

/** GET /appointments/patient/cedula/:idPatient */
export interface PatientHistory {
  patient: Pick<Patient, 'codPatient' | 'idPatient' | 'namePatient' | 'lastNamePatient' | 'phonePatient' | 'genderPatient'>;
  appointments: HistoryAppointment[];
}

export interface AppointmentRequest {
  codProf: number;
  codPatient: number;
  dateApp: string;
  timeApp: string;
  descApp?: string;
}

/** Franja libre devuelta por GET /appointments/generated */
export interface Slot {
  dateApp: string;
  timeApp: string;
  codProf: number;
  professionalName: string;
  typeProf: ProfType;
  specialityProf: Speciality;
}

/**
 * Parámetros globales de agendamiento (requisito 3).
 * El backend todavía no expone un endpoint para esto; se persiste en
 * localStorage hasta que exista /api/settings.
 */
export interface SchedulingSettings {
  /** Cuántas semanas hacia adelante se pueden reservar citas. */
  bookingWindowWeeks: number;
  /** Bloquear fines de semana en el selector de fecha. */
  blockWeekends: boolean;
}


/** Una serie del reporte: un profesional con sus 12 conteos mensuales. */
export interface MonthlyReportProfessional {
  codProf: number;
  name: string;
  specialityProf: Speciality | null;
  typeProf: ProfType | null;
  /** 12 posiciones: enero (0) a diciembre (11). */
  counts: number[];
  total: number;
}

/** GET /appointments/reports/monthly-by-professional?year=YYYY */
export interface MonthlyAppointmentsReport {
  year: number;
  includeCancelled: boolean;
  total: number;
  /** 12 posiciones: total de citas de cada mes. */
  totalsByMonth: number[];
  professionals: MonthlyReportProfessional[];
}


/* ======================================================================
 * Monitoreo (GET /monitoring/overview y /monitoring/login-events)
 * ==================================================================== */

export type DependencyStatus = 'up' | 'down';

export interface DependencyCheck {
  status: DependencyStatus;
  latencyMs: number;
  error?: string;
}

/** Respuesta de /health/ready (también viene dentro de overview.health). */
export interface HealthReport {
  status: 'ok' | 'error';
  version: string;
  timestamp: string;
  checks: Record<string, DependencyCheck>;
  process: {
    uptimeSeconds: number;
    startedAt: string;
    memoryMb: { rss: number; heapUsed: number; heapTotal: number };
    loadAverage: number[];
    node: string;
  };
}

export interface MonitoringOverview {
  health: HealthReport;
  /** Peticiones atendidas desde que arrancó el backend, por clase de código HTTP. */
  http: { total: number; '2xx': number; '3xx': number; '4xx': number; '5xx': number };
  /** Accesos rechazados por el middleware de autenticación, por motivo. */
  authRejections: Record<string, number>;
}

export interface LoginEvent {
  time: string;
  type: string;
  username: string | null;
  userId: string | null;
  clientId: string | null;
  ipAddress: string | null;
  error: string | null;
}

export interface LoginEventsReport {
  days: number;
  from: string;
  summary: {
    logins: number;
    loginErrors: number;
    logouts: number;
    registers: number;
    uniqueUsers: number;
    failureRate: number;
    countsByType: Record<string, number>;
    topFailedUsers: { username: string; count: number }[];
    byDay: { date: string; logins: number; errors: number }[];
  };
  events: LoginEvent[];
}
