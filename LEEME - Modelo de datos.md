# Módulo EVALUATION · Fase 1 · Paso 1: modelo de datos

## Qué hay en esta carpeta

| Carpeta / archivo | Para qué sirve |
|---|---|
| `plantillas/` | 6 plantillas Excel vacías para cargar datos. Cada una trae una hoja INSTRUCCIONES con la explicación de cada columna. |
| `datos/json/` | Datos de ejemplo, un archivo por tabla. Es el formato que usarán los desarrolladores. |
| `datos/csv/` | Los mismos datos para abrir en Excel (separador `;`, decimales con coma). |
| `datos/datos-ejemplo.js` | Los mismos datos, listos para que el dashboard los lea sin servidor. |
| `datos/esquema.json` | La definición de todas las tablas y columnas. Las plantillas se generan a partir de aquí. |
| `herramientas/` | Scripts que regeneran los datos de ejemplo y las plantillas. |

## Cómo se relacionan las tablas

```
proyectos ─┬─ cotizacion_versiones ── items ─┬─ costos_seccion
           │   (solo la Aprobada es base)    └─ materiales_cotizados ── familia
           ├─ scope_groups ─┬─ items (un grupo agrupa uno o varios ítems)
           │                ├─ milestones ── hitos (pesos)
           │                └─ change_orders (vacía en la fase 1)
           ├─ compras ── compra_lineas ── familia
           │   (scope opcional: hoy viene en las notas)
           ├─ facturas ── items
           └─ snapshots, time_report, stock, balance_to_bill, avance_fisico (previstas, vacías)

familias ── reglas_familia (palabras clave) y clasificacion (tabla maestra manual)
config: pesos, umbrales del semáforo y TRM de referencia
```

## Reglas que ya quedan en los datos

- **Costos en COP contra COP.** La TRM solo afecta el ingreso.
- **Línea base congelada.** Solo cuenta la versión de cotización en estado Aprobada.
- **Scope de las compras.** El campo `scope_group_id` viene vacío, como en Project Agenda. El dashboard lo sugerirá leyendo "Scope: …" en las notas y comparándolo con `alias_notas` de cada scope group.
- **TRM de las compras.** Se toma del campo `trm`. Si la compra fue en USD y no la trae, se marca con alerta y se puede usar la TRM de referencia de `config`, mostrada como estimada.
- **Parcial de materiales.** Si hay peso: peso × cantidad × costo. Si no: cantidad × costo. Es la fórmula que usa la cotización.
- **Familias.** Se asignan por tabla maestra (manual). Si no hay entrada, se sugiere por palabra clave. Una regla nunca pisa una asignación manual.
- **Proformas.** No cuentan como facturado.
- **Change orders.** No se usan en la fase 1. La tabla existe para agregarlos después, ligados a un scope group.

## Qué es real y qué es ficticio

Todo registro trae la columna `ficticio` (SI / NO).

- **Real, tomado de las capturas:**
  - Proyecto 492 y los 9 ítems con sus costos, márgenes y precios.
  - Materiales de los ítems 1 y 4.
  - Las compras 17544, 17489, 17482, 17470 y 14585 (de la 14585 la fecha es ficticia).
  - Las 9 facturas 9509 a 10108, con valores reales y TRM ficticia.
- **Ficticio:**
  - El desglose por sección de costo y los materiales de los ítems 2, 3, 5 a 9.
  - Los milestones y sus fechas.
  - Las demás compras y 5 facturas anteriores.
  - Todo el proyecto nacional 7810 "Edificio Altavista 93".

## Casos de prueba incluidos

- **Semáforo CPI con prorrateo de compras globales:**
  - Verde: Pool deck fins 0,97, Louver 1,05, Wood slats 0,99, Louvers fachada 1,00 y Cielo E|Skin lobby 0,96.
  - Amarillo: E|Skin ceilings 0,90 y Fins y trims 0,90.
  - Rojo: Condo entry 0,78.
- **SPI:** Louver queda atrasado (rojo) y Condo entry adelantado.
- **Facturado:** USD 350.318 de USD 647.891 (54 %). La factura 9757 es proforma y no cuenta.
- **Alertas que deben salir:**
  - El ítem 9 no tiene scope group.
  - 13 compras no traen "Scope:" en las notas.
  - Una compra en USD no trae TRM.
  - La factura 10024 no tiene TRM.
  - Varios materiales no caen en ninguna regla: ALUMINUM PLATE AA6005, ESM-154 CLIPS, BUDGET, SILICONE y TOR AUTOP.
  - Los milestones de E|Skin ceilings llevan más de 7 días sin actualizar.

## Pasos 2 y 3: cálculos e interfaz

- **Abrir la maqueta:** doble clic en `Evaluacion.html`. Necesita internet para cargar Vuetify, los íconos y las gráficas.
- **Pruebas de los cálculos:** doble clic en `pruebas/pruebas-motor.html`.
- **Piezas del código** (en `app/`):

| Archivo | Qué hace |
|---|---|
| `motor.js` | Todos los cálculos. No toca la pantalla. |
| `adaptador.js` | Única entrada de datos. En la fase 2 se cambia por la API de Project Agenda. |
| `ui.js` y `estilos.css` | La pantalla. |
| `plantilla.html` | La página base. |

- **Archivos generados:** `Evaluacion.html` y la página de pruebas se arman con `herramientas\construir.ps1`. No se editan a mano.
- **CPI de compras:** mientras no haya Time Report, compara el valor ganado de las secciones que se compran (materials, packing y transportation) contra las compras de esas familias. Las secciones se eligen en Configuración.
- **Prorrateo:** las compras globales se reparten entre scopes según su presupuesto de materiales. Está encendido por defecto y se apaga con un interruptor.

## Paso 4: carga desde Excel, tabla maestra y fotos semanales

- **Carga de datos** (ícono de base de datos en la barra lateral, o botón en el listado):
  1. Descarga las plantillas desde ahí o desde la carpeta `plantillas`.
  2. Arrastra uno o varios Excel a la vez.
  3. Revisa el resultado de la validación e importa las filas válidas.
- **Qué valida:**
  - Columnas obligatorias y datos vacíos.
  - Números en formato colombiano (`3.185,01`).
  - Fechas `AAAA-MM-DD`, `DD/MM/AAAA` o fecha de Excel.
  - Valores permitidos, sin importar mayúsculas: tipo, estado, moneda, sección, concepto.
  - IDs repetidos y referencias que no existen (por ejemplo, una compra de un proyecto que no está cargado).
- **Avisos que no bloquean:**
  - Pesos de hitos que no suman 100 %.
  - Secciones que no suman el costo del ítem.
  - Parciales distintos a peso × cantidad × costo.
  - Facturas en USD sin TRM.
- **Cómo se mezcla con lo que ya hay:**
  - Los proyectos del archivo reemplazan sus propios datos y los demás no se tocan.
  - Hitos, familias, reglas y clasificación se reemplazan completos.
  - La opción "Quitar los datos de ejemplo" deja solo lo importado.
- **Tabla maestra de familias** (Configuración):
  - "Exportar a Excel" entrega las familias, las reglas, las asignaciones manuales y una hoja `revision` con la familia de cada material y quién la asignó. Ese archivo sirve para entregar a los desarrolladores.
  - "Importar desde Excel" la reemplaza completa.
- **Fotos semanales:**
  - Al abrir el módulo, se guarda una foto por proyecto si en esa semana todavía no hay.
  - También se puede tomar a mano y exportar a Excel (RESUMEN → Tendencia de CPI y SPI).
  - Con menos de 2 fotos, la tendencia se reconstruye con las fechas de milestones y compras.
- **Dónde se guarda:** todo queda en el navegador donde se usa (datos importados, asignaciones, configuración y fotos). Otra persona u otro navegador no lo ve. En la fase 2 lo guardará Project Agenda.

## Cómo regenerar

```
powershell -ExecutionPolicy Bypass -File herramientas\generar_datos.ps1
powershell -ExecutionPolicy Bypass -File herramientas\generar_plantillas.ps1   (requiere Excel)
```

## Fase 1b: cronograma, línea base y Valor Ganado

El cronograma es ahora el punto de partida de la evaluación. Dentro de EVALUATION hay cinco secciones nuevas o reorganizadas:

| Sección | Para qué sirve |
|---|---|
| Resumen | Los mismos indicadores de antes. Si el proyecto tiene línea base, avance, índices, costo al terminar y margen proyectado salen del cronograma; si no, de los milestones (y se avisa). |
| Cronograma | Diagrama de Gantt con scopes, paquetes de trabajo y actividades. Vista por días, semanas o meses; expandir y contraer. |
| Seguimiento | Reportes de avance por paquete: fecha, avance físico, costo del periodo, costo acumulado, observaciones y evidencias. Guarda el historial. |
| Indicadores de Valor Ganado | Valor planeado, valor ganado, costo real, índices de costo y plazo, variaciones, costo al terminar, costo por terminar y variación al terminar, por proyecto, scope y paquete. Se puede comparar contra cualquier versión de la línea base y a cualquier cierre de mes. |
| Control de cambios | Propuesta de cambio, comparación entre lo original y lo propuesto, motivo, aprobación o rechazo, y el historial de versiones. |

**Cómo se crea:** desde la cotización ganada. Cada scope group se vuelve un scope, y cada sección de costo de sus ítems un paquete de trabajo con ese valor. Las fechas se sugieren con los milestones y las actividades de materiales salen de los materiales cotizados. Todo se puede editar mientras está en borrador.

**Línea base:** al aprobarla quedan congelados presupuesto, fechas, duraciones y estructura (versión 1). Después de eso nada se edita directo: se abre una propuesta, el sistema detecta qué cambió, se envía con motivo y, si se aprueba, se guarda como versión nueva. Las versiones anteriores no se tocan nunca.

**Cálculos (archivo `app/cronograma.js`, pruebas en `pruebas/pruebas-motor.html`):**
- Valor planeado del paquete = presupuesto × días transcurridos ÷ duración planeada (sin pasar de 100 %).
- Valor ganado = presupuesto × avance físico del último reporte.
- Costo real = costo acumulado del último reporte.
- Índice de costo = valor ganado ÷ costo real; índice de plazo = valor ganado ÷ valor planeado.
- Variación del costo = valor ganado − costo real; variación del plazo = valor ganado − valor planeado.
- Costo al terminar = presupuesto ÷ índice de costo; costo por terminar = costo al terminar − costo real; variación al terminar = presupuesto − costo al terminar.

**Dónde se guarda en la maqueta:** en el navegador (`pa_eval_cronograma`). El proyecto Pendry (492) trae un ejemplo con reportes mensuales, un cambio aprobado (versión 2) y una solicitud pendiente. Altavista (7810) empieza sin cronograma para probar el flujo completo. En la fase 2 todo esto lo guarda Project Agenda.

**Pendiente para la fase 2:** usuarios y permisos reales (en la maqueta el rol se elige con un botón), adjuntar evidencias de verdad (hoy solo se guarda el nombre del archivo), y traer de la cotización las líneas de cada sección (ingeniería, procesos de fabricación, instalación) como actividades.

### Scopes y costo de los paquetes

- **Scope de la cotización:** se elige un scope de la cotización ganada y trae su presupuesto, que queda fijo. En el Gantt se ve cuánto falta por asignar o cuánto se excede.
- **Scope propio:** se crea desde cero. Al crearlo se pregunta si se quieren traer costos de algún scope de la cotización.
- **Costo de cada paquete**, de tres formas:
  - **Marcar de la cotización:** lista de costos del scope (cada material cotizado por separado y las demás secciones completas). Un costo marcado en un paquete aparece como "ya asignado" en los demás, para no contarlo dos veces.
  - **Porcentaje del scope:** porcentaje del presupuesto del scope en la cotización.
  - **Valor:** se escribe la cifra.
- Al aprobar la línea base se avisa si a un scope le falta o le sobra presupuesto, y se bloquea si un costo quedó marcado en dos paquetes.

## Rediseño del Schedule al estilo Microsoft Project (reemplaza "Scopes y costo de los paquetes")

El cronograma ya no copia la estructura de la cotización. El Project Manager arma su propia planificación y usa la cotización solo como fuente del presupuesto.

- **Tabla editable + Gantt**, como Microsoft Project: número de fila, nombre, duración, inicio, fin, predecesoras, presupuesto y responsable, todo editable en la misma fila. El divisor entre la tabla y el Gantt se arrastra.
- **Fases y actividades:** una fase agrupa las actividades sangradas debajo de ella y suma sus fechas y presupuesto. Duración 0 = hito.
- **Predecesoras** (fin a comienzo): se escriben con números de fila, por ejemplo `2, 4+5` (5 días después). Si una actividad tiene predecesoras, su inicio se calcula solo; si no, se escribe. Las fechas nunca las sugiere el sistema.
- **Panel Cotización** (derecha): presupuesto total, scopes y sus conceptos, cada uno con su barra de asignado. Con una actividad seleccionada se le puede asignar:
  - un porcentaje de un scope (rápido: 100, 50, 30, 25, 10 % o el que se escriba),
  - conceptos específicos (casillas),
  - un porcentaje del presupuesto total, o un valor fijo, que toman de lo que está por asignar.
  Una actividad puede sumar varias fuentes. Lo que ya está asignado al 100 % no se puede volver a usar; si se pide más de lo disponible, se asigna solo lo que queda y se avisa.
- **Trazabilidad:** cada actividad guarda de dónde sale su presupuesto. Se ve en el panel al seleccionarla y al pasar el mouse por su presupuesto.
- **Línea base, reportes, Valor Ganado y control de cambios** funcionan igual, ahora por actividad; las fases agrupan los indicadores.
- **Datos:** se guardan en el navegador con la clave `pa_eval_cronograma_v2`. Los cronogramas armados con la estructura anterior no se migran.

### Presupuesto por paquete y reparto entre actividades

- La estructura es **paquete → actividades** (el paquete agrupa las actividades sangradas debajo de él).
- **Al paquete** se le asigna presupuesto desde el panel Cotización: scopes completos o en porcentaje, conceptos específicos, porcentaje del total o valor fijo.
- **Cada actividad del paquete** recibe una parte: se escribe en su celda de presupuesto un porcentaje (`30 %`) o un valor (`15.000.000`). En el panel hay atajos: 50, 40, 30, 25, 20, 10 %, "Lo que falta" y "Repartir en partes iguales".
- Tarjetas arriba: *Asignado a paquetes*, *Por asignar* (de la cotización) y *Por repartir en actividades*.
- Una actividad sin paquete puede recibir presupuesto directo de la cotización.
- No deja aprobar la línea base si las actividades de un paquete suman más que el paquete; avisa si falta por repartir.
