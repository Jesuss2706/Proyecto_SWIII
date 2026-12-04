#!/usr/bin/env bash
# Prueba de humo del sistema ya desplegado en Render: los 3 servicios responden
# y están conectados entre sí. Los servicios gratis pueden estar dormidos, por eso
# cada consulta se reintenta varias veces.
set -uo pipefail

: "${FRONT_URL:?falta FRONT_URL}" "${BACK_URL:?falta BACK_URL}" "${AUTH_URL:?falta AUTH_URL}"
fail=0

check() { # check <descripción> <comando que debe salir con 0>
  local desc="$1"; shift
  for i in $(seq 1 12); do
    if "$@" >/dev/null 2>&1; then echo "  OK   $desc"; return 0; fi
    sleep 10
  done
  echo "::error::FALLA $desc"; fail=1
}

echo "==> Prueba de humo"
check "Front carga la aplicación Angular" \
  bash -c "curl -fsS --max-time 60 '$FRONT_URL/' | grep -q '<app-root'"
check "Front resuelve rutas internas (rewrite de la SPA)" \
  bash -c "curl -fsS --max-time 60 '$FRONT_URL/agendar' | grep -q '<app-root'"
check "Backend /health responde ok" \
  bash -c "curl -fsS --max-time 60 '$BACK_URL/health' | grep -q '\"status\":\"ok\"'"
check "Backend exige token en rutas protegidas (401)" \
  bash -c "[ \"\$(curl -s -o /dev/null -w '%{http_code}' --max-time 60 '$BACK_URL/api/appointments')\" = 401 ]"
check "Backend /health/ready: base de datos y Keycloak conectados" \
  bash -c "curl -fsS --max-time 60 '$BACK_URL/health/ready' | grep -q '\"status\":\"ok\"'"
check "Backend devuelve X-Request-Id (correlation ID de los logs)" \
  bash -c "curl -s -D - -o /dev/null --max-time 60 '$BACK_URL/health/live' | grep -qi '^x-request-id:'"
check "Backend expone métricas Prometheus" \
  bash -c "curl -fsS --max-time 60 '$BACK_URL/metrics' | grep -q 'http_requests_total'"
check "Keycloak publica el realm piedraazul" \
  bash -c "curl -fsS --max-time 60 '$AUTH_URL/realms/piedraazul/.well-known/openid-configuration' | grep -q '\"issuer\"'"
check "Keycloak permite al front (CORS)" \
  bash -c "curl -s -D - -o /dev/null --max-time 60 -H 'Origin: $FRONT_URL' -d grant_type=password -d client_id=piedraazul-front -d username=x -d password=x '$AUTH_URL/realms/piedraazul/protocol/openid-connect/token' | grep -qi 'access-control-allow-origin: $FRONT_URL'"

exit $fail