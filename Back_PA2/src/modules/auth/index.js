const routes = require('./auth.routes');
const publicRoutes = require('./auth.public.routes');
const User = require('./auth.model');
const { createStaffUser } = require('./auth.service');
const { getLoginEvents } = require('./keycloak.admin');

// Ningún otro módulo debe hacer require() directo de auth.service.js.
// Si necesitan algo de auth (como el modelo User para una asociación de
// Sequelize, una consulta de solo lectura o crear una cuenta de personal),
// se expone aquí explícitamente.
// Al ser un monolito modular sobre una única base de datos, no hace falta
// duplicar estos datos por eventos: una consulta directa siempre trae lo
// más reciente.
// getLoginEvents: lo usa el módulo de monitoreo para ver la actividad del login centralizado.
module.exports = { routes, publicRoutes, User, createStaffUser, getLoginEvents };