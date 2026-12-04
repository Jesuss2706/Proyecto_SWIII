# Proyecto_SWIII
proyecto de ingenieria de software para hospital piedra azul

## CI/CD y despliegue
Pruebas automáticas y despliegue continuo con GitHub Actions + Render + Neon. Ver [DESPLIEGUE.md](DESPLIEGUE.md).


## Monitoreo
Health checks (`/health/live`, `/health/ready`), métricas Prometheus (`/metrics`), logs estructurados con correlation ID, monitoreo del login centralizado (Keycloak) y panel del Admin en `/admin/monitoreo`. Ver [MONITOREO.md](MONITOREO.md).