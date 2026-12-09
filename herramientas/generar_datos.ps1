<#
  Genera el esquema, los datos de ejemplo (JSON, CSV y JS embebido) del módulo EVALUATION.
  Uso:  powershell -ExecutionPolicy Bypass -File generar_datos.ps1
  Todo lo marcado ficticio = true fue inventado para probar. Lo demás viene de las capturas de Project Agenda.
#>
$ErrorActionPreference = 'Stop'
$inv = [Globalization.CultureInfo]::InvariantCulture
[Threading.Thread]::CurrentThread.CurrentCulture = $inv
$esCO = [Globalization.CultureInfo]::GetCultureInfo('es-CO')
$Raiz = Split-Path -Parent $PSScriptRoot
$R = New-Object Random 492
function Rn([double]$a, [double]$b) { $a + ($b - $a) * $R.NextDouble() }
function Fecha([datetime]$d) { $d.ToString('yyyy-MM-dd') }
$CORTE = [datetime]'2026-11-10'

# ------------------------------------------------------------------ ESQUEMA
# campo | tipo | obligatorio | descripción | ejemplo
$E = [ordered]@{}
$E.proyectos = @(
 'id|texto|Sí|Código del proyecto en Project Agenda (columna Refer.)|492',
 'codigo_sap|texto|Sí|Código SAP del proyecto|55001132',
 'nombre|texto|Sí|Nombre del proyecto|Pendry Group 1',
 'cliente|texto|Sí|Cliente|Componenti',
 'pm|texto|No|Project manager|Alejandra Sepúlveda',
 'oferta|texto|No|Número de oferta (Project Offer)|19899350',
 'tipo|texto|Sí|internacional o nacional|internacional',
 'moneda_venta|texto|Sí|USD o COP|USD',
 'trm_cotizacion|número|Sí si vende en USD|TRM de la cotización aprobada (Sales Exch. Rates)|3700',
 'fecha_inicio|fecha|Sí|Inicio del proyecto (AAAA-MM-DD)|2025-07-01',
 'fecha_fin_plan|fecha|Sí|Fin planeado|2026-12-15',
 'estado|texto|Sí|En ejecución o Cerrado|En ejecución')
$E.cotizacion_versiones = @(
 'id|texto|Sí|Identificador de la versión|492-V3',
 'proyecto_id|texto|Sí|Proyecto al que pertenece|492',
 'version|texto|Sí|Número de la cotización (pestaña QUOTES, columna ID)|3261.01',
 'nombre|texto|No|Nombre de la cotización (pestaña QUOTES, columna Name)|Pendry Group 2',
 'estado|texto|Sí|Aprobada u Obsoleta. Solo la Aprobada es línea base|Aprobada',
 'fecha_aprobacion|fecha|Sí|Fecha en que se aprobó y se congeló|2025-06-12',
 'trm_cotizacion|número|Sí si vende en USD|TRM con la que se armó la venta|3700')
$E.scope_groups = @(
 'id|texto|Sí|Identificador del scope group|492-SG1',
 'proyecto_id|texto|Sí|Proyecto|492',
 'nombre|texto|Sí|Nombre del scope group (pestaña MILESTONES)|Pool deck fins (Lvl 12)',
 'alias_notas|texto|No|Palabras con que aparece en las notas de compras, separadas por coma|pool deck, fins lvl 12')
$E.items = @(
 'id|texto|Sí|Identificador del ítem|492-I1',
 'proyecto_id|texto|Sí|Proyecto|492',
 'version_id|texto|Sí|Versión de cotización|492-V3',
 'numero|número|Sí|Número del ítem en la cotización (#)|1',
 'descripcion|texto|Sí|Descripción del ítem|VERTICAL FINS (WOOD SLATS) AT POOL DECK',
 'categoria|texto|Sí|Fins Facade, Architectural Louver, E|Skin...|Fins Facade',
 'cantidad|número|Sí|Cantidad (QTY)|2609',
 'unidad|texto|Sí|Unidad de la cantidad|ft2',
 'costo_cop|número|Sí|Costo total del ítem en COP|302534089',
 'costo_usd|número|Si vende en USD|Costo en USD como lo muestra la cotización|81765.97',
 'margen|número|Sí|Margen sobre el precio, de 0 a 1|0.2006',
 'precio_venta|número|Sí|Precio de venta en la moneda de venta|102284.05',
 'scope_group_id|texto|No|Scope group al que pertenece. Vacío = pendiente de asignar|492-SG1',
 'ficticio|sí/no|No|SI si el dato es de ejemplo|NO')
$E.costos_seccion = @(
 'item_id|texto|Sí|Ítem|492-I1',
 'seccion|texto|Sí|materials, engineering, fabrication, packing, transportation, installation u other|fabrication',
 'costo_cop|número|Sí|Costo de la sección en COP|90760227',
 'ficticio|sí/no|No|SI si el dato es de ejemplo|SI')
$E.materiales_cotizados = @(
 'seccion|texto|No|Sección del presupuesto del ítem: materials (vacío), engineering, fabrication, packing, transportation, installation u other|materials',
 'id|texto|Sí|Identificador de la línea|492-I1-M1',
 'item_id|texto|Sí|Ítem de la cotización|492-I1',
 'numero|número|Sí|Número de la línea (#)|1',
 'nombre|texto|Sí|Nombre del material tal como se escribió|ALUMINUM TUBE AA6061 T6',
 'peso_unitario|número|No|Peso por unidad (Weight). Vacío si no aplica|32.7',
 'cantidad|número|Sí|Cantidad (Qty)|150',
 'unidad|texto|Sí|kg, qt, gl...|kg',
 'costo_unitario_cop|número|Sí|Costo unitario en COP (Cost)|17200',
 'parcial_cop|número|Sí|Parcial: peso × cantidad × costo, o cantidad × costo si no hay peso|84366000',
 'familia_id|texto|No|Familia asignada. Vacío = se sugiere por reglas|perfileria',
 'ficticio|sí/no|No|SI si el dato es de ejemplo|NO')
$E.change_orders = @(
 'id|texto|Sí|Identificador|492-CO10',
 'proyecto_id|texto|Sí|Proyecto|492',
 'scope_group_id|texto|Sí|Scope group al que suma|492-SG3',
 'numero|texto|Sí|Número del CO|CO#10',
 'descripcion|texto|Sí|Descripción|Unitized system sail',
 'fecha|fecha|No|Fecha de aprobación|2026-03-01',
 'estado|texto|Sí|Aprobado, Pendiente o Negado|Aprobado',
 'costo_cop|número|Sí|Costo que agrega en COP|0',
 'precio_venta|número|Sí|Precio que agrega en la moneda de venta|0')
$E.hitos = @(
 'id|texto|Sí|Identificador del hito|production',
 'nombre|texto|Sí|Nombre como en Project Agenda|Production',
 'peso|número|Sí|Peso de 0 a 1. Todos deben sumar 1|0.30',
 'orden|número|Sí|Orden de las columnas|5')
$E.milestones = @(
 'proyecto_id|texto|Sí|Proyecto|492',
 'scope_group_id|texto|Sí|Scope group|492-SG1',
 'hito_id|texto|Sí|Hito|production',
 'porcentaje|número|Sí|Avance del hito de 0 a 1|0.8',
 'fecha_planeada|fecha|No|Fecha en que se planeó cumplirlo (para el avance planeado)|2026-06-30',
 'fecha_real|fecha|No|Fecha en que se cumplió al 100 %|2026-07-12',
 'actualizado_en|fecha|No|Última actualización del dato|2026-11-07',
 'ficticio|sí/no|No|SI si el dato es de ejemplo|SI')
$E.compras = @(
 'id|texto|Sí|Purchase ID|17489',
 'proyecto_id|texto|Sí|Proyecto|492',
 'tipo|texto|Sí|material, service o comex services|service',
 'estado|texto|Sí|Purchasing, InProgress, InTransit o Closed|Purchasing',
 'fecha_solicitud|fecha|Sí|Req date|2026-11-06',
 'fecha_entrega|fecha|No|Due date|2026-11-22',
 'proveedor|texto|No|Proveedor|Tecnoglass S.A.S.',
 'orden_compra|texto|No|Orden de compra SAP|4501700903',
 'notas|texto|No|Notas tal como están. Aquí suele venir el scope y la TRM|Scope: Condo entry - trims',
 'scope_group_id|texto|No|Scope asignado. Hoy vacío: se sugiere a partir de las notas|',
 'moneda_original|texto|Sí|Moneda en que se negoció: COP o USD|COP',
 'trm|número|No|TRM si la compra fue en USD. Si falta se marca con alerta|3185.01',
 'es_importacion|sí/no|No|Is it an import?|NO',
 'ficticio|sí/no|No|SI si el dato es de ejemplo|NO')
$E.compra_lineas = @(
 'id|texto|Sí|Identificador de la línea|17489-3',
 'compra_id|texto|Sí|Purchase ID|17489',
 'indice|número|Sí|Index|3',
 'codigo|texto|No|Código SAP del material|30105239',
 'item|texto|Sí|Descripción del ítem comprado|Servicio sublimado ESM-416',
 'cantidad|número|Sí|Cantidad|2',
 'unidad|texto|No|Unidad|un',
 'precio_unitario_cop|número|Sí|Precio unitario en COP|133330',
 'subtotal_cop|número|Sí|Subtotal en COP|266660',
 'familia_id|texto|No|Familia asignada. Vacío = se sugiere por reglas|pintura',
 'estado_material|texto|No|comprado, en_stock o consumido|comprado',
 'ficticio|sí/no|No|SI si el dato es de ejemplo|NO')
$E.facturas = @(
 'id|texto|Sí|ID de la factura|10108',
 'proyecto_id|texto|Sí|Proyecto|492',
 'item_id|texto|Sí|Ítem de la cotización facturado|492-I4',
 'concepto|texto|Sí|GOOD, SERVICE o proforma. Las proformas no cuentan|GOOD',
 'estado|texto|Sí|Billed o Closed|Billed',
 'fecha_emision|fecha|Sí|Issue date|2026-10-27',
 'moneda|texto|Sí|USD o COP|USD',
 'total|número|Sí|Total facturado|51907.12',
 'trm|número|Si es USD|TRM de la factura. Si falta se marca con alerta|3882',
 'trm_ficticia|sí/no|No|SI si la TRM es de ejemplo|SI',
 'ficticio|sí/no|No|SI si la factura es de ejemplo|NO')
$E.familias = @(
 'id|texto|Sí|Identificador de la familia|perfileria',
 'nombre|texto|Sí|Nombre visible|Perfilería / extrusiones de aluminio',
 'seccion_referencia|texto|Sí|Sección de costo contra la que se compara si no hay materiales cotizados de esa familia|materials')
$E.reglas_familia = @(
 'id|texto|Sí|Identificador|R01',
 'palabra|texto|Sí|Palabra o código que se busca en la descripción (sin importar mayúsculas)|SHEET',
 'familia_id|texto|Sí|Familia que se sugiere|laminas',
 'prioridad|número|Sí|Se aplica primero la de menor número|10')
$E.clasificacion = @(
 'tipo|texto|Sí|codigo (compras con código SAP) o texto (materiales cotizados escritos a mano)|codigo',
 'clave|texto|Sí|Código SAP o texto normalizado del material|30105239',
 'familia_id|texto|Sí|Familia asignada|tornilleria',
 'origen|texto|Sí|manual o sugerida|manual')
$E.config = @(
 'clave|texto|Sí|Nombre del parámetro|umbral_verde',
 'valor|texto|Sí|Valor|0.95',
 'descripcion|texto|No|Qué controla|CPI y SPI desde este valor son verdes')
$E.snapshots = @(
 'fecha|fecha|Sí|Fecha de la foto semanal|2026-11-09',
 'proyecto_id|texto|Sí|Proyecto|492',
 'scope_group_id|texto|No|Scope group. Vacío = total del proyecto|492-SG1',
 'avance|número|Sí|Avance real de 0 a 1|0.86',
 'avance_planeado|número|No|Avance planeado de 0 a 1|1',
 'ev|número|Sí|Valor ganado COP|260179317',
 'pv|número|No|Valor planeado COP|302534089',
 'ac|número|Sí|Costo real COP|268225069',
 'cpi|número|No|EV / AC|0.97',
 'spi|número|No|EV / PV|0.86',
 'eac|número|No|BAC / CPI|311890814')
$E.time_report = @(
 'proyecto_id|texto|Sí|Proyecto|492',
 'scope_group_id|texto|No|Scope group|492-SG1',
 'fecha|fecha|Sí|Fecha|2026-10-15',
 'area|texto|No|Fabricación, instalación, diseño...|Fabricación',
 'horas|número|Sí|Horas reportadas|8',
 'tarifa_cop|número|Sí|Costo por hora en COP|35000')
$E.stock = @(
 'proyecto_id|texto|Sí|Proyecto|492',
 'codigo|texto|Sí|Código SAP|30096297',
 'item|texto|Sí|Descripción|PERFIL ESM-428 6063T5',
 'cantidad|número|Sí|Cantidad en bodega|67',
 'valor_cop|número|Sí|Valor en COP|33655239',
 'bodega|texto|No|Bodega|ESM2')
$E.balance_to_bill = @(
 'proyecto_id|texto|Sí|Proyecto|492',
 'mes|fecha|Sí|Mes proyectado (primer día del mes)|2026-12-01',
 'monto|número|Sí|Monto que se espera facturar|120000',
 'moneda|texto|Sí|USD o COP|USD')
$E.avance_fisico = @(
 'proyecto_id|texto|Sí|Proyecto|492',
 'scope_group_id|texto|Sí|Scope group|492-SG1',
 'fecha|fecha|Sí|Fecha del reporte|2026-11-07',
 'liberado|número|No|Porcentaje liberado a producción, de 0 a 1|1',
 'fabricado|número|No|Porcentaje fabricado|0.8',
 'despachado|número|No|Porcentaje despachado|0.6',
 'instalado|número|No|Porcentaje instalado|0.3')

# ------------------------------------------------------------------ TABLAS
$T = [ordered]@{}
foreach ($k in $E.Keys) { $T[$k] = New-Object System.Collections.ArrayList }
function Add($tabla, $h) { [void]$T[$tabla].Add([pscustomobject]$h) }

# Catálogos
$hitos = @(@('kickoff','Kick off',0,1),@('sdcp','SD/CP',0.25,2),@('procurement','Material procurement',0.05,3),@('fab_drawings','Fabrication drawings',0.25,4),@('production','Production',0.30,5),@('inst_drawings','Installation drawings',0.10,6),@('shipping','Shipping',0.05,7))
foreach ($h in $hitos) { Add hitos ([ordered]@{id=$h[0];nombre=$h[1];peso=$h[2];orden=$h[3]}) }
$fams = @(@('perfileria','Perfilería / extrusiones de aluminio','materials'),@('laminas','Láminas y paneles','materials'),@('tornilleria','Tornillería y anclajes','materials'),@('pintura','Pintura y acabados','fabrication'),@('consumibles','Consumibles','fabrication'),@('logistica','Logística y comercio exterior','transportation'),@('servicios','Servicios / maquila','fabrication'),@('otros','Otros','materials'))
foreach ($f in $fams) { Add familias ([ordered]@{id=$f[0];nombre=$f[1];seccion_referencia=$f[2]}) }
$reglas = @(@('SUBLIMADO','pintura'),@('PAINT','pintura'),@('PINTURA','pintura'),@('DURANAR','pintura'),@('ANODIZADO','pintura'),@('TRANSPORTE','logistica'),@('AGENCIAMIENTO','logistica'),@('EXPO','logistica'),@('EMBALAJE','logistica'),@('FLETE','logistica'),@('SOLDADURA','consumibles'),@('TOBERA','consumibles'),@('DISCO','consumibles'),@('SHEET','laminas'),@('PLANK','laminas'),@('LAMINA','laminas'),@('PANEL','laminas'),@('TUBE','perfileria'),@('PROFILE','perfileria'),@('PERFIL','perfileria'),@('6063','perfileria'),@('6061','perfileria'),@('BOLT','tornilleria'),@('SCREW','tornilleria'),@('TORNILLO','tornilleria'),@('ANCLAJE','tornilleria'),@('MAQUILA','servicios'),@('SERVICIO','servicios'))
$i = 0; foreach ($g in $reglas) { $i++; Add reglas_familia ([ordered]@{id=('R{0:D2}' -f $i);palabra=$g[0];familia_id=$g[1];prioridad=$i*10}) }
Add clasificacion ([ordered]@{tipo='codigo';clave='30054410';familia_id='otros';origen='manual'})
$cfg = @(@('umbral_verde','0.95','CPI y SPI desde este valor son verdes'),@('umbral_rojo','0.85','CPI y SPI por debajo de este valor son rojos'),@('trm_referencia','3950','TRM estimada para registros sin TRM. Siempre se muestra como estimada'),@('prorrateo_por_defecto','SI','Si las compras globales se reparten entre scopes por defecto'),@('secciones_compras','materials,packing,transportation','Secciones que se pagan con compras: base del CPI de compras'),@('dias_milestones_al_dia','7','Días máximos sin actualizar milestones para considerarlos al día'),@('fecha_corte','2026-11-10','Fecha de corte de los datos de ejemplo'))
foreach ($c in $cfg) { Add config ([ordered]@{clave=$c[0];valor=$c[1];descripcion=$c[2]}) }

$SECC = 'materials','engineering','fabrication','packing','transportation','installation','other'
$PARTES = @{
 'fins'     = @{materials=.38;engineering=.07;fabrication=.30;packing=.04;transportation=.08;installation=.13;other=0}
 'louver'   = @{materials=.45;engineering=.06;fabrication=.28;packing=.04;transportation=.07;installation=.10;other=0}
 'estruct'  = @{materials=.55;engineering=.05;fabrication=.25;packing=.03;transportation=.06;installation=.06;other=0}
 'eskin'    = @{materials=.42;engineering=.06;fabrication=.22;packing=.06;transportation=.10;installation=.14;other=0}
 'nacional' = @{materials=.44;engineering=.05;fabrication=.25;packing=.02;transportation=.03;installation=.21;other=0}
}
# nombre, peso unitario, unidad, costo unitario, participación
$PLANTILLAS = @{
 'fins'    = @(@('ALUMINUM TUBE AA6061 T6 2" x 2" x 1/8" x 6m',7.9,'kg',17200,.62),@('ALUMINUM PLATE AA6005 T5 6-1/8" x 3/16" x 6m',12,'kg',17200,.10),@('SS316 THRU BOLTS 1/4" x 2"',$null,'qt',3500,.12),@('SS SELF-DRILLING SCREW 1/4" x 1"',$null,'qt',1200,.06),@('ALUMINUM SHEET AA5052 H32 1.22X2.44X1/8"',25.6,'kg',16360,.10))
 'louver'  = @(@('LOUVER BLADE PROFILE AA6063 T5 x 6m',9.4,'kg',17800,.58),@('ALUMINUM ANGLE AA6063 2"x2"x1/8" x 6m',5.1,'kg',17200,.17),@('ALUMINUM SHEET AA5052 H32 1.22X2.44X1/8"',25.6,'kg',16360,.10),@('SS316 THRU BOLTS 3/8" x 3"',$null,'qt',6200,.10),@('SILICONE DOWSIL 795',$null,'qt',100000,.05))
 'eskin'   = @(@('ESKIN PLANK 1220x2440x8mm',$null,'qt',900000,.82),@('ESM-154 CLIPS x 6m',2.38,'kg',17200,.10),@('SS SELF-DRILLING SCREW 1/4" x 1"',$null,'qt',1200,.08))
 'nacional'= @(@('PERFIL ALUMINIO 6063 T5 LOUVER BLADE x 6m',9.4,'kg',17800,.55),@('LAMINA ALUMINIO 5052 H32 1220X3000X3MM',25.6,'kg',16360,.20),@('TORNILLO AUTOPERFORANTE INOX 1/4" x 1"',$null,'qt',1300,.10),@('ANCLAJE EXPANSIVO 3/8" x 3"',$null,'qt',7800,.10),@('SELLANTE ESTRUCTURAL',$null,'qt',95000,.05))
}
$REALES = @{}

function Item($p, $ver, $n, $desc, $cat, $qty, $costoCop, $costoUsd, $margen, $precio, $sg, $plant, $ficticio) {
  $id = "$($p)-I$n"
  Add items ([ordered]@{id=$id;proyecto_id=$p;version_id=$ver;numero=$n;descripcion=$desc;categoria=$cat;cantidad=$qty;unidad='ft2';costo_cop=$costoCop;costo_usd=$costoUsd;margen=$margen;precio_venta=$precio;scope_group_id=$sg;ficticio=$ficticio})
  # Materiales
  $lineas = @(); $real = $REALES.ContainsKey($id)
  if ($real) { foreach ($m in $REALES[$id]) { $lineas += ,@($m[0],$m[1],$m[2],$m[3],$m[4]) } }
  elseif ($plant -eq 'estruct') { $v = [math]::Round($costoCop * $PARTES[$plant].materials); $lineas += ,@('BUDGET',$null,1,'gl',$v) }
  else {
    $obj = $costoCop * $PARTES[$plant].materials
    foreach ($m in $PLANTILLAS[$plant]) {
      $val = $obj * $m[4] * (Rn 0.92 1.08)
      if ($m[1]) { $q = [math]::Max(1,[math]::Round($val / ($m[1] * $m[3]))) } else { $q = [math]::Max(1,[math]::Round($val / $m[3])) }
      $lineas += ,@($m[0],$m[1],$q,$m[2],$m[3])
    }
  }
  $k = 0; $mat = 0
  foreach ($l in $lineas) {
    $k++
    if ($l[1]) { $parcial = [math]::Round($l[1] * $l[2] * $l[4]) } else { $parcial = [math]::Round($l[2] * $l[4]) }
    $mat += $parcial
    Add materiales_cotizados ([ordered]@{id="$id-M$k";item_id=$id;numero=$k;nombre=$l[0];peso_unitario=$l[1];cantidad=$l[2];unidad=$l[3];costo_unitario_cop=$l[4];parcial_cop=$parcial;familia_id=$null;ficticio=(-not $real)})
  }
  # Secciones: materiales = suma de líneas; el resto se reparte en proporción
  $resto = $costoCop - $mat; $sh = $PARTES[$plant]; $otras = $SECC | Where-Object { $_ -ne 'materials' -and $sh[$_] -gt 0 }
  $tot = ($otras | ForEach-Object { $sh[$_] } | Measure-Object -Sum).Sum
  Add costos_seccion ([ordered]@{item_id=$id;seccion='materials';costo_cop=$mat;ficticio=(-not $real)})
  $acum = 0; $j = 0
  foreach ($s in $otras) { $j++; if ($j -eq $otras.Count) { $v = $resto - $acum } else { $v = [math]::Round($resto * $sh[$s] / $tot) }; $acum += $v; Add costos_seccion ([ordered]@{item_id=$id;seccion=$s;costo_cop=$v;ficticio=$true}) }
}

function Milestones($p, $sg, [double[]]$c, [string[]]$plan, $upd, [datetime]$fin) {
  for ($k = 0; $k -lt 7; $k++) {
    $fr = $null
    if ($c[$k] -ge 1) { $d = ([datetime]$plan[$k]).AddDays([int](Rn -10 35)); if ($d -gt $CORTE) { $d = $CORTE.AddDays(-3) }; $fr = Fecha $d }
    Add milestones ([ordered]@{proyecto_id=$p;scope_group_id=$sg;hito_id=$hitos[$k][0];porcentaje=$c[$k];fecha_planeada=$plan[$k];fecha_real=$fr;actualizado_en=$upd;ficticio=$true})
  }
}

# ------------------------------------------------------------------ PROYECTO 492 (internacional)
$TRM = 3700
Add proyectos ([ordered]@{id='492';codigo_sap='55001132';nombre='Pendry Group 1';cliente='Componenti';pm='Alejandra Sepúlveda';oferta='19899350';tipo='internacional';moneda_venta='USD';trm_cotizacion=$TRM;fecha_inicio='2025-07-01';fecha_fin_plan='2027-05-31';estado='En ejecución'})
Add cotizacion_versiones ([ordered]@{id='492-V1';proyecto_id='492';version='3261.01';nombre='Pendry Group 2';estado='Aprobada';fecha_aprobacion='2025-06-12';trm_cotizacion=$TRM})
$SG492 = @(
 @{id='492-SG1';nombre='CEILING OF HOTEL BAR TRELLIS - POOL BAR - (Lvl 12)';alias='hotel bar trellis, pool bar, ceiling';c=@(1,1,1,1,1,.8,.5);plan=@('2025-07-01','2025-09-01','2025-10-15','2025-12-15','2026-04-15','2026-07-15','2026-09-30');upd='2026-11-07';cpi=.97},
 @{id='492-SG2';nombre='REMOVAL OF FINS BEHIND SIGNAGE';alias='removal, signage';c=@(1,1,1,1,.5,0,0);plan=@('2025-07-01','2025-08-01','2025-10-01','2026-01-15','2026-09-30','2026-12-15','2027-02-01');upd='2026-10-20';cpi=.95},
 @{id='492-SG3';nombre='OUTDOOR KITCHENS/TRELLIS OVER GAME AREA (Lvl 38)';alias='outdoor kitchens, trellis game area, game area';c=@(1,1,1,.9,.4,0,0);plan=@('2025-07-01','2025-10-01','2025-12-15','2026-06-01','2026-12-15','2027-02-15','2027-04-15');upd='2026-11-09';cpi=.80},
 @{id='492-SG4';nombre='CABANAS (Lvl 38)';alias='cabanas, cabana';c=@(1,1,1,1,.6,.2,0);plan=@('2025-08-01','2025-10-15','2025-12-01','2026-03-01','2026-09-30','2026-12-15','2027-02-15');upd='2026-11-06';cpi=1.04},
 @{id='492-SG5';nombre='CANOPY ON STORE FRONT AT BALLROOM (Lvl 12)';alias='canopy store front, ballroom';c=@(1,1,1,1,1,1,.7);plan=@('2025-07-01','2025-09-01','2025-10-15','2025-12-15','2026-05-01','2026-07-01','2026-08-15');upd='2026-11-05';cpi=.99},
 @{id='492-SG6';nombre='CANOPIES AT OUTDOOR RELAXATION (Lvl 14)';alias='canopies relaxation, outdoor relaxation, lvl 14';c=@(1,1,.8,.6,.1,0,0);plan=@('2025-08-01','2025-11-01','2026-02-01','2026-06-01','2026-11-30','2027-01-15','2027-03-15');upd='2026-10-20';cpi=.90}
)
foreach ($s in $SG492) { Add scope_groups ([ordered]@{id=$s.id;proyecto_id='492';nombre=$s.nombre;alias_notas=$s.alias}) }
$IT492 = @(
 @(1,'CEILING OF HOTEL BAR TRELLIS - POOL BAR - (Lvl 12)','Trellis',533,11290.50,.3658,17802.02,'492-SG1','fins'),
 @(2,'REMOVAL OF FINS BEHIND SIGNAGE','Removal',65064,3985.69,.2534,5338.16,'492-SG2','estruct'),
 @(3,'OUTDOOR KITCHENS/TRELLIS OVER GAME AREA (Lvl 38)','Trellis',948,49831.74,.3815,80570.00,'492-SG3','fins'),
 @(4,'CABANAS (Lvl 38)','Cabanas',288,19924.13,.2674,27197.99,'492-SG4','fins'),
 @(5,'CANOPY ON STORE FRONT AT BALLROOM (Lvl 12)','Canopy',48,10999.51,.1623,13131.00,'492-SG5','louver'),
 @(6,'CANOPIES AT OUTDOOR RELAXATION (Lvl 14)','Canopy',158,25893.48,.2199,33192.98,'492-SG6','louver')
)
foreach ($a in $IT492) { Item '492' '492-V1' $a[0] $a[1] $a[2] $a[3] ([math]::Round($a[4]*$TRM)) $a[4] $a[5] $a[6] $a[7] $a[8] $false }
foreach ($s in $SG492) { Milestones '492' $s.id $s.c $s.plan $s.upd ([datetime]'2026-12-15') }

# ------------------------------------------------------------------ PROYECTO W67 (cronograma de Microsoft Project para simular; su cotización ficticia se agrega al final)
Add proyectos ([ordered]@{id='W67';codigo_sap='(pendiente)';nombre='Residence Washington 67';cliente='Cliente residencial (ficticio)';pm='Project Manager (ficticio)';oferta='';tipo='internacional';moneda_venta='USD';trm_cotizacion=3700;fecha_inicio='2026-06-09';fecha_fin_plan='2027-05-06';estado='En ejecución'})

# ------------------------------------------------------------------ PROYECTO 7810 (nacional, ficticio)
Add proyectos ([ordered]@{id='7810';codigo_sap='55001990';nombre='Edificio Altavista 93 (ficticio)';cliente='Constructora Andina S.A.S. (ficticio)';pm='Laura Méndez (ficticio)';oferta='19900777';tipo='nacional';moneda_venta='COP';trm_cotizacion=$null;fecha_inicio='2026-02-01';fecha_fin_plan='2027-03-31';estado='En ejecución'})
Add cotizacion_versiones ([ordered]@{id='7810-V2';proyecto_id='7810';version='V2';estado='Aprobada';fecha_aprobacion='2026-01-20';trm_cotizacion=$null})
$SG7810 = @(
 @{id='7810-SGA';nombre='Louvers fachada oriental';alias='louvers, fachada oriental';c=@(1,1,1,1,.4,0,0);plan=@('2026-02-01','2026-03-15','2026-04-15','2026-08-01','2027-03-15','2027-03-25','2027-03-31');upd='2026-11-06';cpi=1.00},
 @{id='7810-SGB';nombre='Fins de acceso y trims';alias='fins, trims, acceso';c=@(1,1,.6,.4,0,0,0);plan=@('2026-02-01','2026-03-31','2026-05-15','2026-07-31','2027-01-31','2027-02-28','2027-03-15');upd='2026-11-04';cpi=.90},
 @{id='7810-SGC';nombre='Cielo E|Skin lobby';alias='eskin, lobby, cielo';c=@(1,1,.6,.2,0,0,0);plan=@('2026-03-01','2026-06-30','2026-09-30','2027-02-28','2027-03-15','2027-03-25','2027-03-31');upd='2026-11-08';cpi=.96}
)
foreach ($s in $SG7810) { Add scope_groups ([ordered]@{id=$s.id;proyecto_id='7810';nombre=$s.nombre;alias_notas=$s.alias}) }
$IT7810 = @(
 @(1,'LOUVERS FACHADA ORIENTAL','Architectural Louver',5200,820000000,.28,'7810-SGA','nacional'),
 @(2,'FINS VERTICALES ACCESO','Fins Facade',1800,310000000,.25,'7810-SGB','fins'),
 @(3,'CIELO E|SKIN LOBBY','E|Skin',2100,260000000,.30,'7810-SGC','eskin'),
 @(4,'TRIMS Y REMATES','Fins Facade',900,60000000,.22,'7810-SGB','nacional')
)
foreach ($a in $IT7810) { $precio = [math]::Round($a[4] / (1 - $a[5])); Item '7810' '7810-V2' $a[0] $a[1] $a[2] $a[3] $a[4] $null $a[5] $precio $a[6] $a[7] $true }
foreach ($s in $SG7810) { Milestones '7810' $s.id $s.c $s.plan $s.upd ([datetime]'2027-03-31') }

# ------------------------------------------------------------------ COMPRAS
$pesos = @{}; foreach ($h in $hitos) { $pesos[$h[0]] = $h[2] }
function Bac($sg) { ($T.items | Where-Object { $_.scope_group_id -eq $sg } | Measure-Object costo_cop -Sum).Sum }
function MatBac($sg) { $ids = @($T.items | Where-Object { $_.scope_group_id -eq $sg } | ForEach-Object id); ($T.costos_seccion | Where-Object { $ids -contains $_.item_id -and $_.seccion -eq 'materials' } | Measure-Object costo_cop -Sum).Sum }
function Avance($s) { $a = 0; for ($k = 0; $k -lt 7; $k++) { $a += $s.c[$k] * $hitos[$k][2] }; $a }

$sigId = 15000
function Compra($p, $id, $tipo, [datetime]$fecha, $prov, $notas, $lineas, $moneda, $trm, $imp, $ficticio, $estado) {
  if (-not $id) { $script:sigId += 7; $id = [string]$script:sigId }
  if (-not $estado) { if (($CORTE - $fecha).TotalDays -gt 60) { $estado = 'Closed' } else { $estado = @('Purchasing','InProgress','InTransit')[$R.Next(3)] } }
  Add compras ([ordered]@{id=$id;proyecto_id=$p;tipo=$tipo;estado=$estado;fecha_solicitud=(Fecha $fecha);fecha_entrega=(Fecha $fecha.AddDays(16));proveedor=$prov;orden_compra=('45017{0:D5}' -f $R.Next(99999));notas=$notas;scope_group_id=$null;moneda_original=$moneda;trm=$trm;es_importacion=$imp;ficticio=$ficticio})
  $k = 0
  foreach ($l in $lineas) {
    $k++; $q = $l[4]; $pu = $l[3]
    if ($q -eq $null) { $q = [math]::Max(1, [math]::Round($l[5] / $pu, $(if ($l[2] -eq 'kg') { 1 } else { 0 }))) }
    $sub = [math]::Round($q * $pu)
    $est = 'comprado'; if ($l.Count -gt 6) { $est = $l[6] }
    Add compra_lineas ([ordered]@{id="$id-$k";compra_id=$id;indice=$k;codigo=$l[0];item=$l[1];cantidad=$q;unidad=$l[2];precio_unitario_cop=$pu;subtotal_cop=$sub;familia_id=$null;estado_material=$est;ficticio=$ficticio})
  }
}
# Catálogo de compra: código, texto, unidad, precio unitario
$CAT = @{
 perf  = @('30101188','ALUMINUM TUBE AA6061 T6 2X2X1/8 6M','kg',17200)
 perf2 = @('30096297','PERFIL ESM-428 6063T5 X6350 MF','kg',17600)
 lam   = @('30080478','LAMINA AA 5052 H32 1220X3000X3MM','kg',16360)
 plank = @('30121540','ESKIN PLANK ONTARIO OAK 1220X2440X8MM','un',900000)
 clips = @('30121577','CLIP ESM-154 ALUMINIO X 6M','kg',17200)
 tor   = @('30105239','TOR AUTOP PH PLAN 1/4-20X2-13/16 S-SC B','un',4146)
 anc   = @('30071122','PERNO ANCLAJE EXPANSIVO 3/8X3 SS304','un',7800)
 sil   = @('30054410','SILICONA DOWSIL 795 NEGRA','un',100000)
 disco = @('30040021','DISCO DE CORTE 12IN ALUMINIO','un',185000)
}
function L($k, $valor, $est) { $c = $CAT[$k]; if ($est) { ,@($c[0],$c[1],$c[2],$c[3],$null,$valor,$est) } else { ,@($c[0],$c[1],$c[2],$c[3],$null,$valor) } }
function Serv($texto, $valor) { ,@('', $texto, 'un', [math]::Round($valor), 1, $valor) }

function ComprasProyecto($p, $sgs, $ini, $real, [double]$fracGlobal, $globales, $tipoProy) {
  $sgs = @($sgs | Where-Object { (Bac $_.id) -gt 0 })
  $ev = @{}; $acObj = @{}; $mb = @{}; $totAC = 0
  foreach ($s in $sgs) { $ev[$s.id] = (Avance $s) * (Bac $s.id); $acObj[$s.id] = $ev[$s.id] / $s.cpi; $mb[$s.id] = MatBac $s.id; $totAC += $acObj[$s.id] }
  $mbTot = ($mb.Values | Measure-Object -Sum).Sum
  $Gtot = $totAC * $fracGlobal
  # Compras globales: primero las reales, el resto se completa con aluminio global
  $fijo = ($globales | ForEach-Object { $_.valor } | Measure-Object -Sum).Sum
  foreach ($g in $globales) { & $g.crear }
  $alum = $Gtot - $fijo
  $d0 = [datetime]$ini
  Compra $p $null 'material' $d0.AddDays(75) 'Extrusiones del Norte S.A.S. (ficticio)' 'Aluminio para todo el proyecto' @((L 'perf2' ($alum*.45) 'en_stock'),(L 'perf' ($alum*.15))) 'COP' $null $false $true $null
  Compra $p $null 'material' $d0.AddDays(140) 'Metales del Caribe S.A.S. (ficticio)' ($(if ($tipoProy -eq 'internacional') { 'Importación lámina - TRM $ 3.185,01' } else { 'Lámina general del proyecto' })) @(,(L 'lam' ($alum*.25))) ($(if ($tipoProy -eq 'internacional') { 'USD' } else { 'COP' })) ($(if ($tipoProy -eq 'internacional') { $null } else { $null })) ($tipoProy -eq 'internacional') $true $null
  Compra $p $null 'material' $d0.AddDays(200) 'Sumatec S.A.S. (ficticio)' '' @(,(L 'tor' ($alum*.07))) 'COP' $null $false $true $null
  Compra $p $null 'material' $d0.AddDays(230) 'Selladores Industriales Ltda. (ficticio)' ($(if ($tipoProy -eq 'internacional') { 'Compra en USD' } else { '' })) @(,(L 'sil' ($alum*.08))) ($(if ($tipoProy -eq 'internacional') { 'USD' } else { 'COP' })) $null ($tipoProy -eq 'internacional') $true $null
  # Compras directas por scope: costo objetivo − su parte de las globales
  $resumen = @()
  foreach ($s in $sgs) {
    $parte = $Gtot * $mb[$s.id] / $mbTot; $D = $acObj[$s.id] - $parte
    $eskin = $s.nombre -match 'Skin'
    $nota = 'Scope: ' + ($s.alias -split ',')[0].Trim()
    $span = ($CORTE - $d0).TotalDays
    $fA = $d0.AddDays($span * (Rn .25 .45)); $fB = $d0.AddDays($span * (Rn .45 .7)); $fC = $d0.AddDays($span * (Rn .6 .9)); $fD = $d0.AddDays($span * (Rn .75 .98))
    $realSub = 0; if ($real -and $s.id -eq '492-SG3') { $realSub = 5128793 }
    if ($eskin) { $mat = @((L 'plank' ($D*.30)),(L 'clips' ($D*.06)),(L 'anc' ($D*.04))) } else { $mat = @((L 'perf' ($D*.26)),(L 'lam' ($D*.08)),(L 'anc' ($D*.06))) }
    Compra $p $null 'material' $fA $(if ($eskin) { 'Panelería Arquitectónica S.A.S. (ficticio)' } else { 'Extrusiones del Norte S.A.S. (ficticio)' }) $nota $mat 'COP' $null $false $true $null
    $sub = $D * .12 - $realSub
    if ($tipoProy -eq 'nacional') { $txt = 'SERVICIO PINTURA DURANAR' } else { $txt = 'SERVICIO SUBLIMADO ESM-' + (400 + $R.Next(40)) }
    Compra $p $null 'service' $fB 'Recubrimientos del Caribe S.A.S. (ficticio)' ($nota + ' servicio de acabado') @(,(Serv $txt $sub)) 'COP' $null $false $true $null
    Compra $p $null 'service' $fC 'Montajes y Maquilas S.A.S. (ficticio)' ($nota + ' instalación y maquila') @(,(Serv 'SERVICIO DE INSTALACION Y MAQUILA' ($D*.33))) 'COP' $null $false $true $null
    $log = $D * $(if ($eskin) { .13 } else { .10 })
    if ($tipoProy -eq 'internacional') { Compra $p $null 'comex services' $fC 'Logística Portuaria S.A.S. (ficticio)' $nota @(,(Serv ('EXPO ' + (150 + $R.Next(80)) + ' - TRANSPORTE TERRESTRE USA') $log)) 'COP' $null $false $true $null }
    else { Compra $p $null 'service' $fC 'Transportes Andinos S.A.S. (ficticio)' $nota @(,(Serv 'FLETE TRANSPORTE NACIONAL A OBRA' $log)) 'COP' $null $false $true $null }
    $rest = $D - $D*.40 - $sub - $realSub - $log - $D*.33
    Compra $p $null 'material' $fD 'Ferretería Técnica Caribe (ficticio)' $nota @((L 'disco' ($rest*.4)),(L 'anc' ($rest*.6))) 'COP' $null $false $true $null
    $resumen += [pscustomobject]@{scope=$s.id;BAC=[math]::Round((Bac $s.id)/1e6,1);avance=[math]::Round((Avance $s),3);EV=[math]::Round($ev[$s.id]/1e6,1);AC_obj=[math]::Round($acObj[$s.id]/1e6,1);global_prorr=[math]::Round($parte/1e6,1);directo=[math]::Round($D/1e6,1);cpi_obj=$s.cpi}
  }
  $resumen
}

# Compras reales del 492 (sin scope en el campo; 17489 lo trae en las notas)
$glob492 = @(
 @{valor=496064; crear={ Compra '492' '17544' 'comex services' ([datetime]'2026-11-09') 'Agencia de aduanas (dato real)' '002180625-001 - IMPERIAL' @(,@('','EXPO 233 - AGENCIAMIENTO ADUANERO USA','un',496064,1,496064)) 'COP' $null $false $false 'InProgress' }},
 @{valor=3564949; crear={ Compra '492' '17482' 'comex services' ([datetime]'2026-11-06') 'Transportadora (dato real)' '26251 - CLEVER' @(,@('','EXPO 196 - TRANSPORTE TERRESTRE USA','un',3564949,1,3564949)) 'COP' $null $false $false 'Purchasing' }},
 @{valor=3323827; crear={ Compra '492' '17470' 'comex services' ([datetime]'2026-11-06') 'Transportadora (dato real)' '26283 - CLEVER' @(,@('','EXPO 222 - TRANSPORTE TERRESTRE USA','un',3323827,1,3323827)) 'COP' $null $false $false 'Purchasing' }},
 @{valor=1740365; crear={ Compra '492' '14585' 'material' ([datetime]'2026-03-12') 'Ferretería Técnica Caribe (fecha ficticia)' '' @(,@('','INSUMOS PARA SOLDADURA','un',1740365,1,1740365)) 'COP' $null $false $false 'Closed' }}
)
$res492 = ComprasProyecto '492' $SG492 '2025-07-01' $true 0.15 $glob492 'internacional'
Compra '492' '17489' 'service' ([datetime]'2026-11-06') 'Tecnoglass S.A.S.' "Scope: Outdoor kitchens - trims`nservicio sublimado" @(@('','Servicio sublimado ESM-420','un',66604,28,0),@('','Servicio sublimado ESM-422','un',66604.91,45,0),@('','Servicio sublimado ESM-416','un',133330,2,0)) 'COP' $null $false $false 'Purchasing'
$glob7810 = @(@{valor=4800000; crear={ Compra '7810' $null 'material' ([datetime]'2026-04-20') 'Ferretería Técnica Caribe (ficticio)' '' @(,@('','INSUMOS PARA SOLDADURA Y TOBERAS','un',4800000,1,4800000)) 'COP' $null $false $true 'Closed' }})
$res7810 = ComprasProyecto '7810' $SG7810 '2026-02-01' $false 0.12 $glob7810 'nacional'

# ------------------------------------------------------------------ FACTURAS
# id, item, concepto, estado, fecha, total, trm, trm ficticia, factura ficticia
$F492 = @(
 @('F-0001','492-I3','GOOD','Closed','2025-10-20',18000,3150,$true,$true),
 @('F-0002','492-I1','GOOD','Closed','2025-12-15',6000,3320,$true,$true),
 @('F-0003','492-I4','SERVICE','Closed','2026-02-20',9000,3480,$true,$true),
 @('F-0004','492-I6','GOOD','Closed','2026-04-22',8000,3560,$true,$true),
 @('F-0005','492-I5','GOOD','Closed','2026-06-18',4500,3640,$true,$true),
 @('9509','492-I3','SERVICE','Closed','2026-09-14',12000,3755,$true,$true),
 @('9757','492-I1','proforma','Closed','2026-09-29',30.00,3770,$true,$true),
 @('10023','492-I4','SERVICE','Billed','2026-10-16',6500,3846,$true,$true),
 @('10024','492-I6','SERVICE','Billed','2026-10-29',5000,$null,$false,$true),
 @('10035','492-I1','SERVICE','Billed','2026-10-16',4000,3851,$true,$true),
 @('10108','492-I3','GOOD','Billed','2026-10-27',15000,3882,$true,$true)
)
foreach ($f in $F492) { Add facturas ([ordered]@{id=$f[0];proyecto_id='492';item_id=$f[1];concepto=$f[2];estado=$f[3];fecha_emision=$f[4];moneda='USD';total=$f[5];trm=$f[6];trm_ficticia=$f[7];ficticio=$f[8]}) }
$F7810 = @(@('FN-101','7810-I1','GOOD','Closed','2026-05-15',280000000),@('FN-102','7810-I1','SERVICE','Billed','2026-09-30',190000000),@('FN-103','7810-I2','GOOD','Billed','2026-08-20',95000000),@('FN-104','7810-I3','GOOD','Billed','2026-10-15',60000000),@('FN-105','7810-I3','proforma','Closed','2026-07-01',1000000))
foreach ($f in $F7810) { Add facturas ([ordered]@{id=$f[0];proyecto_id='7810';item_id=$f[1];concepto=$f[2];estado=$f[3];fecha_emision=$f[4];moneda='COP';total=$f[5];trm=$null;trm_ficticia=$false;ficticio=$true}) }

# ------------------------------------------------------------------ COTIZACIÓN FICTICIA DE W67 (al final para no cambiar los datos aleatorios de los otros proyectos)
Add cotizacion_versiones ([ordered]@{id='W67-V1';proyecto_id='W67';version='3307.01';nombre='Residence Washington 67 (ficticia)';estado='Aprobada';fecha_aprobacion='2026-05-28';trm_cotizacion=3700})
# Un ítem por cada scope del cronograma de Project (así el presupuesto llega directo a cada scope)
$PARTES['w_ing'] = @{materials=0;engineering=.85;fabrication=0;packing=0;transportation=0;installation=0;other=.15}
$PARTES['w_mat'] = @{materials=.90;engineering=0;fabrication=0;packing=0;transportation=0;installation=0;other=.10}
$PARTES['w_fab'] = @{materials=0;engineering=0;fabrication=.85;packing=0;transportation=0;installation=0;other=.15}
$PARTES['w_env'] = @{materials=0;engineering=0;fabrication=0;packing=.30;transportation=.70;installation=0;other=0}
$PLANTILLAS['w_mat'] = $PLANTILLAS['fins']
# número, descripción (igual al scope del cronograma), categoría, cantidad, costo USD, margen, plantilla de costos
$ITW67 = @(
 @(1,'SHOP DRAWINGS & CALCS','Engineering',1,14800,.30,'w_ing'),
 @(2,'MATERIAL PROCUREMENT','Materials',4140,92400,.30,'w_mat'),
 @(3,'FABRICATION DRAWINGS','Engineering',1,6200,.30,'w_ing'),
 @(4,'FABRICATION','Fabrication',4140,61500,.30,'w_fab'),
 @(5,'SHIPPING','Logistics',1,14500,.25,'w_env')
)
foreach ($a in $ITW67) {
  $sg = "W67-SG$($a[0])"
  Add scope_groups ([ordered]@{id=$sg;proyecto_id='W67';nombre=$a[1];alias_notas=$a[1].ToLower()})
  $precio = [math]::Round($a[4] / (1 - $a[5]), 2)
  Item 'W67' 'W67-V1' $a[0] $a[1] $a[2] $a[3] ([math]::Round($a[4]*3700)) $a[4] $a[5] $precio $sg $a[6] $true
}

# ------------------------------------------------------------------ COMPRAS DE EJEMPLO DE W67 (fachadas arquitectónicas, ficticias)
# código, material, unidad, precio unitario COP, cantidad
Compra 'W67' '18001' 'material' ([datetime]'2026-09-15') 'Extrusiones del Norte S.A.S. (ficticio)' 'Perfiles de aluminio 6063 T5 para cielos y fachada' @(@('30096297','PERFIL ESM-428 6063T5 X6350 MF','kg',17600,4200),@('30101188','ALUMINUM TUBE AA6061 T6 2X2X1/8 6M','kg',17200,1800)) 'COP' $null $false $true 'Closed'
Compra 'W67' '18002' 'material' ([datetime]'2026-09-28') 'Vidrios Templados del Caribe (ficticio)' 'Vidrio laminado para barandas de terraza' @(,@('30140011','VIDRIO LAMINADO 6+6 MM INCOLORO','m2',420000,96)) 'COP' $null $false $true 'Closed'
Compra 'W67' '18003' 'material' ([datetime]'2026-10-05') 'Selladores Industriales Ltda. (ficticio)' 'Silicona estructural y cinta para pegado de vidrio' @(@('30054410','SILICONA DOWSIL 795 NEGRA','un',100000,140),@('30054415','CINTA DOBLE FAZ ESTRUCTURAL VHB','rollo',185000,24)) 'COP' $null $false $true 'Closed'
Compra 'W67' '18004' 'material' ([datetime]'2026-10-14') 'Sumatec S.A.S. (ficticio)' 'Tornillería y accesorios de fijación' @(@('30105239','TORNILLO AUTOPERFORANTE INOX 1/4-20 X 2','un',4146,3200),@('30071122','PERNO ANCLAJE EXPANSIVO 3/8X3 SS304','un',7800,900)) 'COP' $null $false $true 'Closed'
Compra 'W67' '18005' 'material' ([datetime]'2026-10-22') 'Aceros Inoxidables de Colombia (ficticio)' 'Acero inoxidable 316 para portones' @(,@('30160020','PLATINA INOX 316 2X1/4 X 6M','kg',38500,620)) 'COP' $null $false $true 'InTransit'
Compra 'W67' '18006' 'material' ([datetime]'2026-11-03') 'Herrajes Arquitectónicos S.A.S. (ficticio)' 'Herrajes para puertas y portones' @(@('30170005','BISAGRA INOX 316 PESADA 5 PULGADAS','un',185000,48),@('30170012','CERRADURA ELECTROMAGNETICA EXTERIOR','un',1450000,4)) 'COP' $null $false $true 'Purchasing'
Compra 'W67' '18007' 'material' ([datetime]'2026-11-06') 'Montajes y Maquilas S.A.S. (ficticio)' 'Materiales de instalación en obra' @(@('30180001','ANCLAJE QUIMICO HIT-RE 500','un',165000,60),@('30040021','DISCO DE CORTE 12IN ALUMINIO','un',185000,12)) 'COP' $null $false $true 'Purchasing'

# ------------------------------------------------------------------ PROYECTO 7288 Copley Place (real, tal como aparece en Project Agenda; para que la PM lo ensaye)
Add proyectos ([ordered]@{id='7288';codigo_sap='55002211';nombre='Copley Place';cliente='Sunrise Erectors';account_manager='Daniel Moseres';pm='Valeria Bolivar';colaboradores='Andrea Asuad';oferta='';tipo='internacional';moneda_venta='USD';trm_cotizacion=3000;precio_contrato=580044;inv=789744;fecha_inicio=$null;fecha_fin_plan=$null;estado='En ejecución'})

# Cotización 7288.07 de Copley Place (filas tal como aparecen en QUOTES de Project Agenda; el desglose interno por secciones es aproximado)
Add cotizacion_versiones ([ordered]@{id='7288-V7';proyecto_id='7288';version='7288.07';nombre='Copley Place';estado='Aprobada';fecha_aprobacion=$null;trm_cotizacion=3000})
# número, descripción, categoría, cantidad (ft2), costo USD, precio de venta USD, plantilla, margen bruto USD y margen (columnas GROSS MARGIN y MARGIN de Project Agenda)
$IT7288 = @(
 @(1,'MT-01 - 2B2 - TO USE THK=3.0 mm PANEL','Materials',9500,180550.37,290113.38,'c_pan',103760.74,.3577),
 @(2,'MT-01 - 2B2 - TO USE THK=3.0 mm PANEL - Tariff','Tariff',9500,78191.11,79754.93,'c_tar',-31.28,-.0004),
 @(3,'MT-01 - 2B2 TO USE NEW EXTRUSION - Subframe','Materials',9500,80443.88,128207.43,'c_pan',45199.40,.3525),
 @(4,'MT-01 - 2B2 TO USE NEW EXTRUSION - Subframe Tariff','Tariff',9500,6913.15,7051.41,'c_tar',-2.77,-.0004),
 @(5,'MT-01 - 2B2 Laser Cut Aluminum Panels (Vertical Easy Lock) - Freight and Crate','Logistics',9500,29746.67,33712.89,'c_env',3291.96,.0976),
 @(6,'MT-01 - TRIMS','Aluminum Facade',905,16618.26,28256.22,'c_pan',11083.92,.3923),
 @(7,'MT-01 - TRIMS - Tariff','Aluminum Facade',905,7616.70,12948.39,'c_tar',5077.80,.3922)
)
# Detalle real de cada ítem (pantallas del presupuesto en Project Agenda): sección, nombre, peso, cantidad, unidad, costo unitario COP, parcial COP
$DET7288 = @{
 1 = @(
  @('materials','ALUMINUM SHEET AA5052 H32 1050x2600x4mm - PANELS',22.19,433,'kg',16137,155048653),
  @('materials','ALUMINUM SHEET AA5052 H32 1220x2440x6.35mm - TYPICAL BRACKET',51.23,16,'kg',16137,13227176),
  @('materials','GALVANIZED A36 STEEL SHEET 1220X2440 THK=6.35 mm - Z BRACKETS',149.55,2,'kg',8500,2542350),
  @('materials','INSUMOS PINTURA 3 COAT AAMA 2605 CUSTOM COLORS FOR PANELES FOR 2 SIDES',$null,1114,'m2',158862,176972268),
  @('materials','INSUMOS PINTURA 2 COAT AAMA 2605 STOCK COLORS FOR BRACKETS',$null,45,'m2',99726,4487670),
  @('fabrication','LASER CUTTING',$null,433,'h',200000,86600000),
  @('fabrication','BENDING',$null,7646,'qt',2000,15292000),
  @('fabrication','PAINTING LABOR (THREE COAT) - MAIN PANELS',$null,1114,'m2',60000,66840000),
  @('fabrication','PAINTING LABOR (TWO COAT) - FOLDED BRACKETS',$null,45,'m2',35000,1575000),
  @('fabrication','PANEL CUTTING (PIEZAS) - STEEL SHEET METAL BRACKETS',$null,89,'qt',10000,890000),
  @('fabrication','PANEL CUTTING (PIEZAS) - ALUMINUM SHEET BRACKETS TO CONCRETE',$null,2272,'qt',8000,18176000));
 2 = @(,@('materials','TARIFF 50%',$null,1,'qt',234573319,234573319));
 3 = @(
  @('materials','NEW TUBE 2"X3"X0.125" + 2" FLANGES - ESM-XXX - L=4300 - MULLION',12.69,282,'kg',23298,83340907),
  @('materials','SS316 HH SDS Ø1/4" x 1"',$null,1732,'qt',800,1385600),
  @('materials','SS316 HH THRU BOLT Ø1/4" X 5"',$null,2272,'qt',3000,6816000),
  @('materials','SIMPSON TITEN-MG HH CSS Ø3/8" X 4"',$null,4722,'qt',4620,21815640),
  @('materials','GTR 12A16 x 51 mm x100 UND',$null,4,'qt',97750,391000),
  @('materials','INSUMOS PINTURA 2 COAT AAMA 2605 STOCK COLORS FOR PROFILES',$null,411,'m2',40590,16682490),
  @('materials','NEW DIE FOR MULLION',$null,1,'qt',19800000,19800000),
  @('engineering','STAMP (Sign & Seal)',$null,1,'qt',11550000,11550000),
  @('engineering','DESIGN (Shopdrawings & fabrication Drawings)',$null,250,'h',50000,12500000),
  @('engineering','PROJECT MANAGEMENT (Coordination)',$null,150,'h',70000,10500000),
  @('engineering','ENGINEERING (Calculations)',$null,75,'h',60000,4500000),
  @('fabrication','EXTRUSION CUTTING - MULLIONS',$null,282,'qt',10000,2820000),
  @('fabrication','PAINTING LABOR (TWO COAT) - PROFILES',$null,411,'m2',35000,14385000),
  @('fabrication','EASYLOCK SLOTTING',$null,4140,'qt',4000,16560000),
  @('fabrication','CONTAINER LOADING',$null,130,'h',15000,1950000),
  @('packing','PACKING MATERIALS',$null,9900,'ft2',1650,16335000));
 4 = @(,@('materials','TARIFF 10%',$null,1,'qt',20739437,20739437));
 5 = @(
  @('packing','WOOD CRATE - L',$null,16,'qt',700000,11200000),
  @('packing','WOOD CRATE - L+',$null,2,'qt',1400000,2800000),
  @('transportation','BAQ - MIA (Contenedor 40ft)',$null,3,'qt',15180000,45540000),
  @('transportation','MIAMI TO BOSTON - FLATBED',$null,3,'qt',9900000,29700000));
 6 = @(
  @('materials','ALUMINUM SHEET AA5052 H32 2440x1220x4mm - PANELS',32.27,23,'kg',16137,11977043),
  @('materials','ALUMINUM SHEET AA5052 H32 2440x1220x6.35mm - J-BRACKET FOR LATERAL TRIMS',51.23,1,'kg',16137,826699),
  @('materials','ALUMINUM ANGLE 3" x 3" x 1/8" - ALU-A-1356 - L=6200 - BRACKET FOR TOP AND BOTTOM TRIMS',7.93,11,'kg',17556,1531410),
  @('materials','SS316 PH SDS #10 x 1"',$null,1200,'qt',800,960000),
  @('materials','INSUMOS PINTURA 3 COAT AAMA 2605 CUSTOM COLORS FOR PANELES FOR 2 SIDES',$null,56,'m2',208395,11670120),
  @('fabrication','PANEL CUTTING',$null,23,'qt',15000,345000),
  @('fabrication','PANEL CUTTING (PIEZAS)',$null,55,'qt',8000,440000),
  @('fabrication','BENDING',$null,114,'qt',2000,228000),
  @('fabrication','PAINTING LABOR (THREE COAT)',$null,56,'m2',70000,3920000),
  @('fabrication','EXTRUSION CUTTING (PIEZAS)',$null,508,'qt',8000,4064000),
  @('fabrication','EXT. PAINTING (AAMA2605 Duranar)',$null,100,'kg',16335,1633500),
  @('fabrication','CONTAINER LOADING',$null,5,'h',15000,75000),
  @('packing','PACKING MATERIALS',$null,600,'ft2',2640,1584000),
  @('packing','WOOD CRATE - L',$null,1,'qt',700000,700000),
  @('transportation','ADDITIONAL TRANSPORT TO MAIN SCOPE',$null,1,'qt',9900000,9900000));
 7 = @(,@('materials','TARIFF 50%',$null,1,'qt',22850108,22850108))
}
foreach ($a in $IT7288) {
  $n = $a[0]; $sg = "7288-SG$n"; $id = "7288-I$n"
  Add scope_groups ([ordered]@{id=$sg;proyecto_id='7288';nombre=$a[1];alias_notas=$a[1].ToLower()})
  $lin = $DET7288[$n]; $costoCop = ($lin | ForEach-Object { $_[6] } | Measure-Object -Sum).Sum
  $uni = 'ft2'; if ($n -ge 6) { $uni = 'ft' }
  Add items ([ordered]@{id=$id;proyecto_id='7288';version_id='7288-V7';numero=$n;descripcion=$a[1];categoria=$a[2];cantidad=$a[3];unidad=$uni;costo_cop=$costoCop;costo_usd=$a[4];margen=$a[8];precio_venta=$a[5];scope_group_id=$sg;ficticio=$false;margen_bruto=$a[7]})
  $k = 0
  foreach ($l in $lin) { $k++; Add materiales_cotizados ([ordered]@{id="$id-M$k";item_id=$id;numero=$k;nombre=$l[1];peso_unitario=$l[2];cantidad=$l[3];unidad=$l[4];costo_unitario_cop=$l[5];parcial_cop=$l[6];familia_id=$null;ficticio=$false;seccion=$l[0]}) }
  foreach ($s in $SECC) { $v = ($lin | Where-Object { $_[0] -eq $s } | ForEach-Object { $_[6] } | Measure-Object -Sum).Sum; if ($v) { Add costos_seccion ([ordered]@{item_id=$id;seccion=$s;costo_cop=$v;ficticio=$false}) } }
}


# ------------------------------------------------------------------ SALIDAS
$dirJ = Join-Path $Raiz 'datos\json'; $dirC = Join-Path $Raiz 'datos\csv'
New-Item -ItemType Directory -Force $dirJ, $dirC | Out-Null
$utf8 = New-Object Text.UTF8Encoding($false); $utf8b = New-Object Text.UTF8Encoding($true)
function AJson($lista) { if ($lista.Count -eq 0) { return '[]' }; $j = ConvertTo-Json -InputObject @($lista) -Depth 5; $j }
function Celda($v) {
  if ($v -eq $null) { return '' }
  if ($v -is [bool]) { if ($v) { return 'SI' } else { return 'NO' } }
  if ($v -is [double] -or $v -is [int] -or $v -is [long] -or $v -is [decimal]) { return ([double]$v).ToString('0.##########', $esCO) }
  $s = [string]$v; if ($s -match '[;"\r\n]') { $s = '"' + $s.Replace('"','""') + '"' }; $s
}
$todo = [ordered]@{}
foreach ($k in $T.Keys) {
  $cols = $E[$k] | ForEach-Object { ($_ -split '\|')[0] }
  [IO.File]::WriteAllText((Join-Path $dirJ "$k.json"), (AJson $T[$k]), $utf8)
  $sb = New-Object Text.StringBuilder; [void]$sb.AppendLine(($cols -join ';'))
  foreach ($fila in $T[$k]) { [void]$sb.AppendLine((($cols | ForEach-Object { Celda $fila.$_ }) -join ";")) }
  [IO.File]::WriteAllText((Join-Path $dirC "$k.csv"), $sb.ToString(), $utf8b)
  $todo[$k] = @($T[$k])
}
$esq = [ordered]@{}; foreach ($k in $E.Keys) { $esq[$k] = @($E[$k] | ForEach-Object { $p = $_ -split '\|'; [ordered]@{campo=$p[0];tipo=$p[1];obligatorio=$p[2];descripcion=$p[3];ejemplo=$p[4]} }) }
[IO.File]::WriteAllText((Join-Path $Raiz 'datos\esquema.json'), (ConvertTo-Json -InputObject $esq -Depth 5), $utf8)
$jsTodo = '{' + (($T.Keys | ForEach-Object { '"' + $_ + '":' + (AJson $T[$_]) }) -join ',') + '}'
[IO.File]::WriteAllText((Join-Path $Raiz 'datos\datos-ejemplo.json'), $jsTodo, $utf8)
[IO.File]::WriteAllText((Join-Path $Raiz 'datos\datos-ejemplo.js'), "/* Datos de ejemplo generados por herramientas/generar_datos.ps1. ficticio = true marca lo inventado. */`nwindow.DATOS_EJEMPLO = $jsTodo;`n", $utf8)

'--- Conteo de registros'
foreach ($k in $T.Keys) { '{0,-22} {1,5}' -f $k, $T[$k].Count }
'--- Verificación 492 (millones COP)'; $res492 | Format-Table -AutoSize | Out-String -Width 200
'--- Verificación 7810 (millones COP)'; $res7810 | Format-Table -AutoSize | Out-String -Width 200
