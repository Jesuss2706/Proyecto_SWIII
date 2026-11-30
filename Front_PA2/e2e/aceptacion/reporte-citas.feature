# language: es
#
# PRUEBA DE ACEPTACIÓN — Criterios de aceptación de la historia de usuario, escritos en Gherkin.
# Este archivo ES la prueba: Playwright ejecuta cada escenario en un navegador real
# (los pasos están implementados en steps/reporte-citas.steps.ts).
#
# Para el año se puede escribir un número (2015) o "en curso" / "anterior",
# así los escenarios siguen siendo válidos sin importar el año en que se ejecuten.

@HU-reporte-citas
Característica: Reporte gráfico de cantidad de citas por mes y médico
  Como médico o terapista
  Quiero generar un reporte gráfico de la cantidad de citas por mes y por médico
  Para analizar la cantidad de citas, eligiendo el año que quiero procesar

  Antecedentes:
    Dado que en el sistema hay citas registradas así:
      | año      | médico       | especialidad   | mes   | citas |
      | en curso | Laura Gómez  | Neural_Therapy | enero | 2     |
      | en curso | Laura Gómez  | Neural_Therapy | marzo | 4     |
      | en curso | Carlos Muñoz | Physiotherapy  | enero | 1     |
      | en curso | Carlos Muñoz | Physiotherapy  | marzo | 2     |
      | anterior | Ana Paz      | Chiropractor   | julio | 5     |

  @CA-01
  Escenario: CA-01 El médico accede al reporte desde el menú y ve el año en curso
    Dado que inicié sesión como "médico"
    Cuando entro a "Reportes" desde el menú
    Entonces veo el reporte del año "en curso"
    Y el total de citas del año es 9
    Y el mes con más citas es "Marzo"

  @CA-02
  Escenario: CA-02 El reporte muestra gráficamente la cantidad de citas por mes y por médico
    Dado que inicié sesión como "médico"
    Cuando entro a "Reportes" desde el menú
    Entonces la leyenda del gráfico muestra a los médicos "Carlos Muñoz, Laura Gómez"
    Y el gráfico tiene 4 barras
    Y la tabla del reporte muestra estas cantidades:
      | médico       | mes   | citas |
      | Laura Gómez  | enero | 2     |
      | Laura Gómez  | marzo | 4     |
      | Carlos Muñoz | enero | 1     |
      | Carlos Muñoz | marzo | 2     |
      | Carlos Muñoz | julio | 0     |

  @CA-03
  Escenario: CA-03 El médico elige un año específico y el reporte se procesa para ese año
    Dado que inicié sesión como "médico"
    Y entré a "Reportes" desde el menú
    Cuando elijo el año "anterior"
    Entonces veo el reporte del año "anterior"
    Y el total de citas del año es 5
    Y la tabla del reporte muestra estas cantidades:
      | médico  | mes   | citas |
      | Ana Paz | julio | 5     |
    Y en el reporte no aparece "Laura Gómez"

  @CA-04
  Escenario: CA-04 Si el año elegido no tiene citas, el sistema lo informa
    Dado que inicié sesión como "médico"
    Y entré a "Reportes" desde el menú
    Cuando elijo el año "2015"
    Entonces veo el mensaje "No hay citas registradas en 2015."
    Y no se dibuja el gráfico

  @CA-05
  Escenario: CA-05 Por defecto no se cuentan las citas canceladas, pero se pueden incluir
    Dado que inicié sesión como "médico"
    Y entré a "Reportes" desde el menú
    Entonces el reporte indica "Sin contar citas canceladas"
    Cuando marco la opción "Incluir citas canceladas"
    Entonces el reporte indica "Incluye citas canceladas"

  @CA-06
  Esquema del escenario: CA-06 Solo médicos, terapistas y administradores pueden ver el reporte (<rol>)
    Dado que inicié sesión como "<rol>"
    Entonces <ve_opcion> la opción "Reportes" en el menú
    Cuando abro la dirección "/reportes/citas"
    Entonces <resultado>

    Ejemplos:
      | rol           | ve_opcion | resultado                                  |
      | médico        | veo       | veo el reporte del año "en curso"          |
      | terapista     | veo       | veo el reporte del año "en curso"          |
      | administrador | veo       | veo el reporte del año "en curso"          |
      | paciente      | no veo    | la aplicación me lleva a la página de inicio |
      | agendador     | no veo    | la aplicación me lleva a la página de inicio |

  @CA-07
  Escenario: CA-07 Sin sesión, el sistema pide ingresar y luego muestra el reporte
    Dado que no he iniciado sesión
    Cuando abro la dirección "/reportes/citas"
    Entonces la aplicación me pide iniciar sesión
    Cuando inicio sesión como "médico" en el formulario
    Entonces veo el reporte del año "en curso"
