// Escribe src/environments/environment.prod.ts con las URLs de producción.
// Se ejecuta en el build de Render (ver render.yaml) con estas variables:
//   API_URL       URL del backend terminada en /api   (ej: https://piedraazul-back.onrender.com/api)
//   KEYCLOAK_URL  URL pública de Keycloak             (ej: https://piedraazul-auth.onrender.com)
// Si no están definidas, el archivo queda como está (sirve para compilar en local o en el CI).
import { writeFileSync } from 'node:fs';

const { API_URL, KEYCLOAK_URL } = process.env;

if (!API_URL || !KEYCLOAK_URL) {
  console.log('[set-env] API_URL o KEYCLOAK_URL no definidas: se deja environment.prod.ts sin cambios');
  process.exit(0);
}

const trim = (url) => url.trim().replace(/\/+$/, '');

const content = `// Generado por scripts/set-env.mjs durante el build de producción. No editar a mano.
export const environment = {
  production: true,
  apiUrl: '${trim(API_URL)}',
  keycloak: {
    url: '${trim(KEYCLOAK_URL)}',
    realm: '${process.env.KEYCLOAK_REALM || 'piedraazul'}',
    clientId: '${process.env.KEYCLOAK_CLIENT_ID || 'piedraazul-front'}',
  },
};
`;

writeFileSync(new URL('../src/environments/environment.prod.ts', import.meta.url), content);

// Commit que se está desplegando (Render lo da en RENDER_GIT_COMMIT). Queda publicado en
// /version.json y el pipeline lo consulta para confirmar que el despliegue nuevo ya está en línea.
const version = process.env.RENDER_GIT_COMMIT || process.env.APP_VERSION || 'local';
writeFileSync(new URL('../public/version.json', import.meta.url), JSON.stringify({ version }) + '\n');
console.log(`[set-env] API ${trim(API_URL)} | Keycloak ${trim(KEYCLOAK_URL)} | versión ${version}`);
