# Keycloak para la nube (Render). Se construye desde la RAÍZ del repo:
#   docker build -f keycloak/Dockerfile -t piedraazul-keycloak .

# ---- 1) Prepara el realm para producción ----------------------------------------------
# El export del realm (keycloak-export/) no se toca, para que siga sirviendo en local.
# Aquí se crea una copia donde:
#   - el secret del cliente piedraazul-backend sale de la variable KC_BACKEND_CLIENT_SECRET
#   - la URL del front en la nube (FRONT_URL) queda permitida para login y CORS
# Keycloak reemplaza los ${VARIABLE:valor-por-defecto} al importar el realm.
FROM alpine:3.20 AS realm
COPY keycloak-export/piedraazul-realm.json /realm/piedraazul-realm.json
RUN sed -i \
      -e 's#"secret" : "[^"]*"#"secret" : "${KC_BACKEND_CLIENT_SECRET:cambiar-este-secret}"#' \
      -e 's#"redirectUris" : \[ "http://localhost:4200/\*" \]#"redirectUris" : [ "http://localhost:4200/*", "${FRONT_URL:http://localhost:4200}/*" ]#' \
      -e 's#"webOrigins" : \[ "http://localhost:4200" \]#"webOrigins" : [ "http://localhost:4200", "${FRONT_URL:http://localhost:4200}" ]#' \
      /realm/piedraazul-realm.json \
 && grep -q 'KC_BACKEND_CLIENT_SECRET' /realm/piedraazul-realm.json \
 && grep -q 'FRONT_URL' /realm/piedraazul-realm.json

# ---- 2) Build optimizado de Keycloak (arranca más rápido y con menos memoria) ----------
FROM quay.io/keycloak/keycloak:26.0 AS builder
ENV KC_DB=postgres \
    KC_CACHE=local \
    KC_HEALTH_ENABLED=false \
    KC_METRICS_ENABLED=false
RUN /opt/keycloak/bin/kc.sh build

# ---- 3) Imagen final ----------------------------------------------------------------
FROM quay.io/keycloak/keycloak:26.0
COPY --from=builder /opt/keycloak/ /opt/keycloak/
COPY --from=realm /realm/piedraazul-realm.json /opt/keycloak/data/import/piedraazul-realm.json

# Render pone un proxy HTTPS delante: Keycloak escucha HTTP y confía en X-Forwarded-*.
# El plan gratis tiene 512 MB, así que se limita la memoria de Java.
ENV KC_HTTP_ENABLED=true \
    KC_HTTP_PORT=8080 \
    KC_PROXY_HEADERS=xforwarded \
    KC_HOSTNAME_STRICT=false \
    JAVA_OPTS_KC_HEAP="-Xms64m -Xmx256m -XX:MaxMetaspaceSize=192m -XX:TieredStopAtLevel=1"

EXPOSE 8080
# --import-realm crea el realm solo si todavía no existe en la base (no pisa cambios).
ENTRYPOINT ["/opt/keycloak/bin/kc.sh"]
CMD ["start", "--optimized", "--import-realm"]