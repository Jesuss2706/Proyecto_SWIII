/**
 * Fábricas de datos para las pruebas de integración: crean filas reales en la BD.
 * Se les pasan los modelos ya cargados (después de startTestDatabase()).
 */

let nextCed = 5000;

/** Crea el usuario de auth (rol Professional) y su perfil profesional. */
async function createProfessional(
  { User, Professional },
  {
    name,
    lastName,
    speciality = 'General',
    type = 'Doctor',
    status = 'Active',
    arrivalTime = '08:00:00',
    departureTime = '17:00:00',
    attentionInterval = 30,
    unavailableDays = null,
  }
) {
  const user = await User.create({
    cedUser: nextCed++,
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
    arrivalTime,
    departureTime,
    attentionInterval,
    unavailableDays,
  });
}

/** Crea un paciente con la cédula indicada. */
async function createPatient({ Patient }, { idPatient, name = 'Paciente', lastName = 'Prueba' }) {
  return Patient.create({
    idPatient,
    namePatient: name,
    lastNamePatient: lastName,
    genderPatient: 'Femenino',
  });
}

module.exports = { createProfessional, createPatient };