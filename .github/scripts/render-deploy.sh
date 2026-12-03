#!/usr/bin/env bash
# Dispara el despliegue de un servicio en Render y espera a que la versión nueva esté en línea.
#
# Uso: render-deploy.sh <nombre>
# Variables:
#   DEPLOY_HOOK       URL secreta del deploy hook del servicio (Render > Settings > Deploy Hook)
#   CHECK_URL         URL pública a consultar para saber si ya está arriba
#   EXPECTED_VERSION  (opcional) commit esperado; CHECK_URL debe devolver JSON con "version"
#   TIMEOUT_SECONDS   (opcional) cuánto esperar como máximo, por defecto 20 minutos
set -euo pipefail

NAME="${1:?falta el nombre del servicio}"
TIMEOUT_SECONDS="${TIMEOUT_SECONDS:-1200}"

if [ -z "${DEPLOY_HOOK:-}" ]; then
  echo "::error::Falta el secret con el deploy hook de '$NAME' (RENDER_DEPLOY_HOOK_...)"
  exit 1
fi
if [ -z "${CHECK_URL:-}" ] || [[ "$CHECK_URL" == /* ]]; then
  echo "::error::Falta la variable con la URL pública de '$NAME' (AUTH_URL / BACK_URL / FRONT_URL)"
  exit 1
fi

echo "==> Disparando despliegue de '$NAME' en Render"
# No se imprime la URL del hook: es secreta
curl -fsS -X POST "$DEPLOY_HOOK" -o /dev/null
echo "    Render aceptó el despliegue. Esperando a que quede en línea (máx. $((TIMEOUT_SECONDS / 60)) min)..."

# Render tarda unos segundos en empezar el build: sin esta pausa, la versión vieja respondería "OK"
sleep 30

start=$(date +%s)
while true; do
  body=$(curl -fsS --max-time 30 "$CHECK_URL" 2>/dev/null || true)
  if [ -n "$body" ]; then
    if [ -z "${EXPECTED_VERSION:-}" ]; then
      echo "    '$NAME' responde en $CHECK_URL"
      break
    fi
    current=$(echo "$body" | sed -n 's/.*"version" *: *"\([^"]*\)".*/\1/p')
    if [ "$current" = "$EXPECTED_VERSION" ]; then
      echo "    '$NAME' en línea con la versión $current"
      break
    fi
    echo "    ...aún responde la versión '${current:-desconocida}', esperando $EXPECTED_VERSION"
  else
    echo "    ...todavía no responde (construyendo o despertando)"
  fi

  if [ $(( $(date +%s) - start )) -ge "$TIMEOUT_SECONDS" ]; then
    echo "::error::'$NAME' no quedó en línea a tiempo. Revisa los logs del servicio en Render."
    exit 1
  fi
  sleep 20
done