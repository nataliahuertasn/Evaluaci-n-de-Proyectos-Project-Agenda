<#
  Crea "Ejemplo_formulas_tarjetas.xlsx": un proyecto pequeño (ficticio) con todas las fórmulas de las tarjetas.
  Requiere Excel. Uso: powershell -ExecutionPolicy Bypass -File crear_excel_formulas.ps1
#>
$ErrorActionPreference = 'Stop'
$Raiz = Split-Path -Parent $PSScriptRoot
$destino = Join-Path $Raiz 'Ejemplo_formulas_tarjetas.xlsx'
function OA($s) { ([datetime]$s).ToOADate() }

$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false; $xl.DisplayAlerts = $false; $xl.ScreenUpdating = $false
try {
  $wb = $xl.Workbooks.Add()
  while ($wb.Worksheets.Count -gt 1) { $wb.Worksheets.Item($wb.Worksheets.Count).Delete() }
  $nombres = 'LEEME','Datos','Avance','Compras','Facturas','Tarjetas','Familias'
  $H = @{}; $H['LEEME'] = $wb.Worksheets.Item(1); $H['LEEME'].Name = 'LEEME'; $prev = $H['LEEME']
  foreach ($n in $nombres[1..6]) { $ws = $wb.Worksheets.Add([Type]::Missing, $prev); $ws.Name = $n; $H[$n] = $ws; $prev = $ws }
  foreach ($ws in $H.Values) { $ws.Cells.Font.Name = 'Arial'; $ws.Cells.Font.Size = [double]10 }

  # Estilos
  $AMARILLO = [double]0x99FFFF; $AZUL_TXT = [double]0xC00000; $VERDE_TXT = [double]0x008000; $ENC = [double]0xF7EBDD
  function F($ws, $a, $f) { $ws.Range($a).Formula = $f }
  function V($ws, $a, $v) { if ($v -is [int] -or $v -is [long] -or $v -is [double] -or $v -is [decimal]) { $ws.Range($a).Value2 = [double]$v } else { $ws.Range($a).Value2 = [string]$v } }
  function Entrada($ws, $a) { $r = $ws.Range($a); $r.Interior.Color = $AMARILLO; $r.Font.Color = $AZUL_TXT }
  function Enlace($ws, $a) { $ws.Range($a).Font.Color = $VERDE_TXT }
  function Encabezado($ws, $a) { $r = $ws.Range($a); $r.Font.Bold = $true; $r.Interior.Color = $ENC; $r.WrapText = $true; $r.VerticalAlignment = [double]-4108 }
  function Titulo($ws, $t, $sub) { V $ws 'A1' $t; $ws.Range('A1').Font.Size = [double]14; $ws.Range('A1').Font.Bold = $true; if ($sub) { V $ws 'A2' $sub; $ws.Range('A2').Font.Italic = $true; $ws.Range('A2').Font.Color = [double]0x555555 } }
  # Las fechas se dan en formato estándar; los números en el formato local de Colombia (punto de miles, coma decimal)
  function Formato($ws, $a, $fmt) { if ($fmt -match '[dmy]') { $ws.Range($a).NumberFormat = $fmt } else { $ws.Range($a).NumberFormatLocal = $fmt.Replace(',', '§').Replace('.', ',').Replace('§', '.') } }
  $PESOS = '#,##0'; $DOL = '#,##0'; $PCT = '0.0%'; $IDX = '0.00'; $FEC = 'dd/mm/yyyy'

  # ================= Datos =================
  $d = $H['Datos']
  Titulo $d 'Datos del proyecto de ejemplo (ficticio)' 'Las celdas amarillas son datos: puedes cambiarlas y todo el libro se recalcula.'
  V $d 'A3' 'Parámetros'; Encabezado $d 'A3:B3'
  $par = @(@('Tasa de cambio de la cotización (pesos por dólar)', 3700), @('Tasa de cambio de referencia (se usa en facturas sin tasa)', 3950), @('Fecha de corte (hoy)', (OA '2026-11-10')), @('Límite verde: desde este valor el semáforo es verde', 0.95), @('Límite rojo: por debajo de este valor el semáforo es rojo', 0.85))
  for ($i = 0; $i -lt 5; $i++) { V $d "A$(4+$i)" $par[$i][0]; V $d "B$(4+$i)" $par[$i][1] }
  Entrada $d 'B4:B8'; Formato $d 'B4:B5' '#,##0'; Formato $d 'B6' $FEC; Formato $d 'B7:B8' $IDX
  $wb.Names.Add('TasaCotizacion', '=Datos!$B$4') | Out-Null
  $wb.Names.Add('TasaReferencia', '=Datos!$B$5') | Out-Null
  $wb.Names.Add('FechaCorte', '=Datos!$B$6') | Out-Null
  $wb.Names.Add('LimiteVerde', '=Datos!$B$7') | Out-Null
  $wb.Names.Add('LimiteRojo', '=Datos!$B$8') | Out-Null

  V $d 'A10' 'Hitos y su peso (deben sumar 100 %)'; Encabezado $d 'A10:B10'
  V $d 'A11' 'Hito'; V $d 'B11' 'Peso'; Encabezado $d 'A11:B11'
  $hitos = @(@('Kick off', 0), @('SD/CP', 0.25), @('Material procurement', 0.05), @('Fabrication drawings', 0.25), @('Production', 0.30), @('Installation drawings', 0.10), @('Shipping', 0.05))
  for ($i = 0; $i -lt 7; $i++) { V $d "A$(12+$i)" $hitos[$i][0]; V $d "B$(12+$i)" $hitos[$i][1] }
  Entrada $d 'B12:B18'; Formato $d 'B12:B19' '0%'
  V $d 'A19' 'Total'; F $d 'B19' '=SUM(B12:B18)'; $d.Range('A19:B19').Font.Bold = $true

  V $d 'A21' 'Scopes: precio de venta y presupuesto por sección'; Encabezado $d 'A21:H21'
  $cab = 'Scope', 'Precio de venta (dólares)', 'Materiales (pesos)', 'Fabricación (pesos)', 'Transporte (pesos)', 'Presupuesto total (pesos)', 'Fecha de inicio planeada', 'Familia del material cotizado'
  for ($j = 0; $j -lt 8; $j++) { $d.Cells.Item(22, $j + 1).Value2 = $cab[$j] }; Encabezado $d 'A22:H22'
  $SC = @(
    @('1. Fins piscina', 100000, 150000000, 100000000, 30000000, '2025-07-01', 'Perfilería'),
    @('2. Louver mecánico', 80000, 120000000, 85000000, 20000000, '2025-07-01', 'Perfilería'),
    @('3. Cielo E|Skin entrada', 150000, 260000000, 130000000, 40000000, '2025-07-01', 'Láminas'),
    @('4. Cielos E|Skin niveles', 120000, 200000000, 110000000, 30000000, '2025-08-01', 'Láminas'),
    @('5. Wood slats', 30000, 50000000, 28000000, 7000000, '2025-07-01', 'Perfilería'))
  for ($i = 0; $i -lt 5; $i++) {
    $r = 23 + $i; $s = $SC[$i]
    V $d "A$r" $s[0]; V $d "B$r" $s[1]; V $d "C$r" $s[2]; V $d "D$r" $s[3]; V $d "E$r" $s[4]
    F $d "F$r" "=SUM(C${r}:E${r})"; V $d "G$r" (OA $s[5]); V $d "H$r" $s[6]
  }
  Entrada $d 'A23:E27'; Entrada $d 'G23:H27'
  V $d 'A28' 'Total'; foreach ($c in 'B','C','D','E','F') { F $d "${c}28" "=SUM(${c}23:${c}27)" }; $d.Range('A28:H28').Font.Bold = $true
  Formato $d 'B23:B28' $DOL; Formato $d 'C23:F28' $PESOS; Formato $d 'G23:G27' $FEC
  $d.Columns.Item(1).ColumnWidth = [double]52; foreach ($c in 2..8) { $d.Columns.Item($c).ColumnWidth = [double]18 }

  # ================= Avance =================
  $a = $H['Avance']; $L = 'B','C','D','E','F','G','H','I','J'
  Titulo $a 'Avance real y avance planeado' 'Parte 1: porcentaje completado de cada hito (datos). Parte 2: fechas planeadas (datos). Parte 3: avance planeado (calculado). Parte 4: un ejemplo explicado paso a paso.'
  V $a 'A3' 'Parte 1. Porcentaje completado de cada hito'; $a.Range('A3').Font.Bold = $true
  V $a 'A4' 'Scope'; for ($k = 0; $k -lt 7; $k++) { F $a "$($L[$k])4" "=Datos!A$(12+$k)" }; V $a 'I4' 'Avance real'; Encabezado $a 'A4:I4'
  V $a 'A5' 'Peso del hito'; for ($k = 0; $k -lt 7; $k++) { F $a "$($L[$k])5" "=Datos!B$(12+$k)" }; F $a 'I5' '=SUM(B5:H5)'; Enlace $a 'B5:H5'; $a.Range('A5:I5').Font.Italic = $true
  $PC = @(@(1,1,1,1,0.8,0.5,0.4), @(1,1,1,1,0.5,0,0), @(1,1,1,0.9,0.4,0,0), @(1,1,0.8,0.6,0.1,0,0), @(1,1,1,1,1,1,0.6))
  for ($i = 0; $i -lt 5; $i++) {
    $r = 6 + $i; F $a "A$r" "=Datos!A$(23+$i)"; Enlace $a "A$r"
    for ($k = 0; $k -lt 7; $k++) { V $a "$($L[$k])$r" $PC[$i][$k] }
    F $a "I$r" "=SUMPRODUCT(`$B`$5:`$H`$5,B${r}:H${r})"
  }
  Entrada $a 'B6:H10'; Formato $a 'B5:I10' '0%'; $a.Range('I6:I10').Font.Bold = $true
  V $a 'A11' 'Avance real = suma de (peso del hito × porcentaje completado). Ejemplo fila 6: 0%×100% + 25%×100% + 5%×100% + 25%×100% + 30%×80% + 10%×50% + 5%×40% = 86%.'
  $a.Range('A11').Font.Italic = $true

  V $a 'A12' 'Parte 2. Fecha planeada para terminar cada hito'; $a.Range('A12').Font.Bold = $true
  V $a 'A13' 'Scope'; V $a 'B13' 'Inicio del scope'; for ($k = 0; $k -lt 7; $k++) { F $a "$($L[$k+1])13" "=Datos!A$(12+$k)" }; Encabezado $a 'A13:I13'
  $FP = @(
    @('2025-07-01','2025-09-15','2025-11-01','2026-01-15','2026-06-30','2026-09-30','2026-10-31'),
    @('2025-07-01','2025-10-15','2025-12-01','2026-03-01','2026-09-30','2026-11-30','2026-12-15'),
    @('2025-07-01','2025-10-01','2025-12-15','2026-12-01','2027-03-31','2027-04-15','2027-05-15'),
    @('2025-08-01','2025-11-01','2026-02-01','2026-06-01','2026-11-30','2027-01-15','2027-02-15'),
    @('2025-07-01','2025-09-01','2025-10-15','2025-12-15','2026-05-01','2026-07-01','2026-08-15'))
  for ($i = 0; $i -lt 5; $i++) {
    $r = 14 + $i; F $a "A$r" "=Datos!A$(23+$i)"; F $a "B$r" "=Datos!G$(23+$i)"; Enlace $a "A${r}:B${r}"
    for ($k = 0; $k -lt 7; $k++) { V $a "$($L[$k+1])$r" (OA $FP[$i][$k]) }
  }
  Entrada $a 'C14:I18'; Formato $a 'B14:I18' $FEC

  V $a 'A20' 'Parte 3. Avance planeado a la fecha de corte'; $a.Range('A20').Font.Bold = $true
  V $a 'A21' 'Scope'; for ($k = 0; $k -lt 7; $k++) { F $a "$($L[$k])21" "=Datos!A$(12+$k)" }; V $a 'I21' 'Avance planeado'; Encabezado $a 'A21:I21'
  for ($i = 0; $i -lt 5; $i++) {
    $r = 22 + $i; $src = 14 + $i; F $a "A$r" "=Datos!A$(23+$i)"; Enlace $a "A$r"
    for ($k = 0; $k -lt 7; $k++) {
      $ini = "$($L[$k])$src"; $fin = "$($L[$k+1])$src"; $col = $L[$k]
      F $a "$col$r" "=$col`$5*IF(FechaCorte>=$fin,1,IF(FechaCorte<=$ini,0,(FechaCorte-$ini)/($fin-$ini)))"
    }
    F $a "I$r" "=SUM(B${r}:H${r})"
  }
  Formato $a 'B22:I26' '0.0%'; $a.Range('I22:I26').Font.Bold = $true
  V $a 'A27' 'Cada hito se reparte de forma pareja entre la fecha en que termina el hito anterior y su propia fecha planeada. Si su fecha ya pasó cuenta completo; si todavía no empieza cuenta cero.'
  $a.Range('A27').Font.Italic = $true

  V $a 'A29' 'Parte 4. Ejemplo paso a paso: scope "2. Louver mecánico", hito "Installation drawings"'; $a.Range('A29').Font.Bold = $true
  $ej = @(
    @('Empieza cuando termina el hito anterior (Production)', '=G15', $FEC),
    @('Fecha planeada para terminarlo', '=H15', $FEC),
    @('Fecha de corte (hoy)', '=FechaCorte', $FEC),
    @('Días que dura el hito', '=B31-B30', '0'),
    @('Días transcurridos hasta hoy (entre 0 y la duración)', '=MIN(MAX(B32-B30,0),B33)', '0'),
    @('Parte del hito que debería estar hecha', '=B34/B33', '0.0%'),
    @('Peso del hito', '=G5', '0%'),
    @('Aporte al avance planeado (parte hecha × peso)', '=B35*B36', '0.0%'),
    @('Comprobación: es el mismo valor de la Parte 3', '=G23', '0.0%'))
  for ($i = 0; $i -lt $ej.Count; $i++) { $r = 30 + $i; V $a "A$r" $ej[$i][0]; F $a "B$r" $ej[$i][1]; Formato $a "B$r" $ej[$i][2] }
  $a.Range('A37:B37').Font.Bold = $true
  $a.Columns.Item(1).ColumnWidth = [double]52; foreach ($c in 2..9) { $a.Columns.Item($c).ColumnWidth = [double]15 }

  # ================= Compras =================
  $c = $H['Compras']
  Titulo $c 'Compras (costo real)' 'Todas en pesos. "Global" = compra para todo el proyecto, sin scope. La tabla de abajo reparte las globales entre los scopes (prorrateo).'
  $cab = 'Fecha', 'Descripción', 'Scope', 'Familia', 'Sección de costo', 'Valor (pesos)', '¿Es de algo que se compra? (Materiales o Transporte)'
  for ($j = 0; $j -lt 7; $j++) { $c.Cells.Item(3, $j + 1).Value2 = $cab[$j] }; Encabezado $c 'A3:G3'
  $CO = @(
    @('2025-09-10','Aluminio para todo el proyecto','Global','Perfilería',60000000),
    @('2026-02-05','Transporte terrestre general','Global','Logística',10000000),
    @('2025-12-01','Perfiles de aluminio para fins','1. Fins piscina','Perfilería',150000000),
    @('2026-05-10','Servicio de pintura de fins','1. Fins piscina','Pintura',84500000),
    @('2026-01-20','Perfiles para louver','2. Louver mecánico','Perfilería',95000000),
    @('2026-07-15','Pintura de louver','2. Louver mecánico','Pintura',44200000),
    @('2026-02-10','Paneles E|Skin','3. Cielo E|Skin entrada','Láminas',230000000),
    @('2026-08-20','Sublimado de paneles E|Skin','3. Cielo E|Skin entrada','Pintura',102300000),
    @('2026-04-05','Paneles E|Skin para niveles','4. Cielos E|Skin niveles','Láminas',120000000),
    @('2026-09-01','Pintura de cielos','4. Cielos E|Skin niveles','Pintura',39700000),
    @('2025-11-15','Perfiles para wood slats','5. Wood slats','Perfilería',55000000),
    @('2026-06-10','Transporte de wood slats','5. Wood slats','Logística',24600000))
  for ($i = 0; $i -lt 12; $i++) {
    $r = 4 + $i; $x = $CO[$i]
    V $c "A$r" (OA $x[0]); V $c "B$r" $x[1]; V $c "C$r" $x[2]; V $c "D$r" $x[3]; V $c "F$r" $x[4]
    F $c "E$r" "=VLOOKUP(D$r,`$J`$4:`$K`$7,2,FALSE)"
    F $c "G$r" "=IF(OR(E$r=""Materiales"",E$r=""Transporte""),""Sí"",""No"")"
  }
  Entrada $c 'A4:D15'; Entrada $c 'F4:F15'; Formato $c 'A4:A15' $FEC; Formato $c 'F4:F16' $PESOS
  V $c 'E16' 'Total'; F $c 'F16' '=SUM(F4:F15)'; $c.Range('E16:F16').Font.Bold = $true
  V $c 'J3' 'Familia'; V $c 'K3' 'Sección de costo'; Encabezado $c 'J3:K3'
  $FA = @(@('Perfilería','Materiales'), @('Láminas','Materiales'), @('Pintura','Fabricación'), @('Logística','Transporte'))
  for ($i = 0; $i -lt 4; $i++) { V $c "J$(4+$i)" $FA[$i][0]; V $c "K$(4+$i)" $FA[$i][1] }; Entrada $c 'J4:K7'

  V $c 'A18' 'Costo real por scope, con las compras globales repartidas según el presupuesto de materiales de cada scope'; $c.Range('A18').Font.Bold = $true
  $cab = 'Scope', 'Presupuesto de materiales (pesos)', 'Participación en materiales', 'Compras directas del scope', 'Compras globales repartidas', 'Costo real total', 'Compras directas de lo que se compra', 'Globales de lo que se compra, repartidas', 'Costo real de lo que se compra'
  for ($j = 0; $j -lt 9; $j++) { $c.Cells.Item(19, $j + 1).Value2 = $cab[$j] }; Encabezado $c 'A19:I19'
  for ($i = 0; $i -lt 5; $i++) {
    $r = 20 + $i
    F $c "A$r" "=Datos!A$(23+$i)"; F $c "B$r" "=Datos!C$(23+$i)"; Enlace $c "A${r}:B${r}"
    F $c "C$r" "=B$r/`$B`$25"
    F $c "D$r" "=SUMIFS(`$F`$4:`$F`$15,`$C`$4:`$C`$15,A$r)"
    F $c "E$r" "=C$r*SUMIFS(`$F`$4:`$F`$15,`$C`$4:`$C`$15,""Global"")"
    F $c "F$r" "=D$r+E$r"
    F $c "G$r" "=SUMIFS(`$F`$4:`$F`$15,`$C`$4:`$C`$15,A$r,`$G`$4:`$G`$15,""Sí"")"
    F $c "H$r" "=C$r*SUMIFS(`$F`$4:`$F`$15,`$C`$4:`$C`$15,""Global"",`$G`$4:`$G`$15,""Sí"")"
    F $c "I$r" "=G$r+H$r"
  }
  V $c 'A25' 'Total'; foreach ($col in 'B','C','D','E','F','G','H','I') { F $c "${col}25" "=SUM(${col}20:${col}24)" }; $c.Range('A25:I25').Font.Bold = $true
  Formato $c 'B20:B25' $PESOS; Formato $c 'C20:C25' '0.0%'; Formato $c 'D20:I25' $PESOS
  V $c 'A26' 'Ejemplo: el scope 3 tiene 260 de 780 millones de materiales (33,3 %), así que recibe 33,3 % de los 70 millones de compras globales: 23,3 millones.'; $c.Range('A26').Font.Italic = $true
  $c.Columns.Item(1).ColumnWidth = [double]30; $c.Columns.Item(2).ColumnWidth = [double]34; foreach ($x in 3..11) { $c.Columns.Item($x).ColumnWidth = [double]18 }

  # ================= Facturas =================
  $f = $H['Facturas']
  Titulo $f 'Facturas (ingreso) y ganancia o pérdida por el dólar' 'Si la tasa de cambio está vacía se usa la de referencia y se marca como estimada. Las proformas no cuentan.'
  $cab = 'Factura', 'Fecha', 'Scope', 'Concepto', 'Valor (dólares)', 'Tasa de cambio de la factura', '¿Cuenta como facturado?', 'Tasa usada', '¿Tasa estimada?', 'Valor en pesos', 'Ganancia o pérdida por el dólar (pesos)'
  for ($j = 0; $j -lt 11; $j++) { $f.Cells.Item(3, $j + 1).Value2 = $cab[$j] }; Encabezado $f 'A3:K3'
  $FC = @(
    @('F-1','2025-10-20','3. Cielo E|Skin entrada','SERVICE',45000,3150),
    @('F-2','2025-12-15','1. Fins piscina','GOOD',38000,3320),
    @('F-3','2026-02-20','2. Louver mecánico','GOOD',30000,3480),
    @('F-4','2026-04-22','4. Cielos E|Skin niveles','SERVICE',22000,3560),
    @('F-5','2026-06-18','5. Wood slats','GOOD',26000,$null),
    @('F-6','2026-09-29','1. Fins piscina','proforma',30,3770))
  for ($i = 0; $i -lt 6; $i++) {
    $r = 4 + $i; $x = $FC[$i]
    V $f "A$r" $x[0]; V $f "B$r" (OA $x[1]); V $f "C$r" $x[2]; V $f "D$r" $x[3]; V $f "E$r" $x[4]; if ($x[5]) { V $f "F$r" $x[5] }
    F $f "G$r" "=IF(D$r=""proforma"",""No"",""Sí"")"
    F $f "H$r" "=IF(F$r="""",TasaReferencia,F$r)"
    F $f "I$r" "=IF(F$r="""",""Sí"",""No"")"
    F $f "J$r" "=IF(G$r=""Sí"",E$r*H$r,0)"
    F $f "K$r" "=IF(G$r=""Sí"",E$r*(H$r-TasaCotizacion),0)"
  }
  Entrada $f 'A4:F9'; Formato $f 'B4:B9' $FEC; Formato $f 'E4:E9' $DOL; Formato $f 'F4:F9' '#,##0'; Formato $f 'H4:H9' '#,##0'; Formato $f 'J4:K9' $PESOS
  V $f 'A10' 'Ejemplo F-1: 45.000 dólares × (3.150 − 3.700) = −24.750.000 pesos. Se facturó con el dólar más barato que en la cotización, así que se perdió plata.'; $f.Range('A10').Font.Italic = $true

  V $f 'A12' 'Resumen por scope'; $f.Range('A12').Font.Bold = $true
  $cab = 'Scope', 'Facturado (dólares, sin proformas)', 'Ganancia o pérdida por el dólar, facturas con tasa', 'Ganancia o pérdida por el dólar, estimada'
  for ($j = 0; $j -lt 4; $j++) { $f.Cells.Item(13, $j + 1).Value2 = $cab[$j] }; Encabezado $f 'A13:D13'
  for ($i = 0; $i -lt 5; $i++) {
    $r = 14 + $i
    F $f "A$r" "=Datos!A$(23+$i)"; Enlace $f "A$r"
    F $f "B$r" "=SUMIFS(`$E`$4:`$E`$9,`$C`$4:`$C`$9,A$r,`$G`$4:`$G`$9,""Sí"")"
    F $f "C$r" "=SUMIFS(`$K`$4:`$K`$9,`$C`$4:`$C`$9,A$r,`$I`$4:`$I`$9,""No"")"
    F $f "D$r" "=SUMIFS(`$K`$4:`$K`$9,`$C`$4:`$C`$9,A$r,`$I`$4:`$I`$9,""Sí"")"
  }
  V $f 'A19' 'Total'; foreach ($col in 'B','C','D') { F $f "${col}19" "=SUM(${col}14:${col}18)" }; $f.Range('A19:D19').Font.Bold = $true
  Formato $f 'B14:B19' $DOL; Formato $f 'C14:D19' $PESOS
  $f.Columns.Item(1).ColumnWidth = [double]26; $f.Columns.Item(3).ColumnWidth = [double]26; foreach ($x in 2,4,5,6,7,8,9,10,11) { $f.Columns.Item($x).ColumnWidth = [double]18 }

  # ================= Tarjetas =================
  $t = $H['Tarjetas']; $S = 'B','C','D','E','F'
  Titulo $t 'Cómo se calcula cada tarjeta' 'Haz clic en cualquier número para ver su fórmula. Columnas B a F: un scope cada una. Columna G: total del proyecto.'
  V $t 'A4' 'Indicador'; for ($i = 0; $i -lt 5; $i++) { F $t "$($S[$i])4" "=Datos!A$(23+$i)" }; V $t 'G4' 'Total del proyecto'; V $t 'H4' 'Cómo se calcula'; V $t 'I4' 'Dónde aparece en el dashboard'
  Encabezado $t 'A4:I4'
  # nombre, fórmula por scope ({0}=columna del scope, {1}=índice 0-4), fórmula total, formato, explicación, tarjeta
  $FIL = @(
    @('Presupuesto total (pesos)', '=Datos!F{2}', '=SUM(B5:F5)', $PESOS, 'Suma de las tres secciones de costo del scope en la hoja Datos.', 'Tarjeta "Costo al terminar", texto "Presupuesto"'),
    @('Avance real', '=Avance!I{3}', '=G8/G5', '0.0%', 'Por scope: suma de (peso del hito × porcentaje completado), hoja Avance. Proyecto: valor ganado total dividido entre presupuesto total, así un scope grande pesa más.', 'Tarjeta "Avance"'),
    @('Avance planeado', '=Avance!I{4}', '=G9/G5', '0.0%', 'Lo que debería llevar hecho hoy según las fechas planeadas (hoja Avance, parte 3). Proyecto: valor planeado total dividido entre presupuesto total.', 'Tarjeta "Avance", texto "Planeado"'),
    @('Valor ganado (pesos)', '={0}6*{0}5', '=SUM(B8:F8)', $PESOS, 'Avance real × presupuesto total. Es lo que vale, a precios de la cotización, el trabajo ya hecho. No es plata gastada ni cobrada.', 'Se usa en el índice de rendimiento del costo y en la curva S'),
    @('Valor planeado (pesos)', '={0}7*{0}5', '=SUM(B9:F9)', $PESOS, 'Avance planeado × presupuesto total. Lo que debería valer hoy el trabajo hecho si todo fuera según el plan.', 'Curva S, línea gris'),
    @('Costo real (pesos)', '=Compras!F{5}', '=SUM(B10:F10)', $PESOS, 'Compras del scope más su parte de las compras globales (hoja Compras). El total del proyecto es la suma de todas las compras.', 'Tarjeta "Gastado" y curva S, línea naranja'),
    @('Índice de rendimiento del costo', '=IF({0}10>0,{0}8/{0}10,"Sin dato")', '=G8/G10', $IDX, 'Valor ganado ÷ costo real. 1,00 = se gasta lo presupuestado. 0,90 = cada peso gastado rinde 90 centavos de trabajo.', 'Tarjeta "CPI (costo)"'),
    @('Semáforo del costo', '=IF(ISNUMBER({0}11),IF({0}11>=LimiteVerde,"Verde",IF({0}11>=LimiteRojo,"Amarillo","Rojo")),"Sin dato")', '=IF(G11>=LimiteVerde,"Verde",IF(G11>=LimiteRojo,"Amarillo","Rojo"))', '@', 'Verde si el índice es igual o mayor al límite verde (0,95). Rojo si es menor al límite rojo (0,85). Amarillo en el medio.', 'Color de la tarjeta "CPI (costo)" y del listado'),
    @('Índice de rendimiento del plazo', '=IF({0}9>0,{0}8/{0}9,"Sin dato")', '=G8/G9', $IDX, 'Valor ganado ÷ valor planeado. 1,00 = al día. Por debajo de 1 = atrasado.', 'Tarjeta "SPI (plazo)"'),
    @('Semáforo del plazo', '=IF(ISNUMBER({0}13),IF({0}13>=LimiteVerde,"Verde",IF({0}13>=LimiteRojo,"Amarillo","Rojo")),"Sin dato")', '=IF(G13>=LimiteVerde,"Verde",IF(G13>=LimiteRojo,"Amarillo","Rojo"))', '@', 'Mismos límites que el semáforo del costo.', 'Color de la tarjeta "SPI (plazo)"'),
    @('Costo estimado al terminar (pesos)', '=IF(ISNUMBER({0}11),{0}5/{0}11,{0}5)', '=G5/G11', $PESOS, 'Presupuesto total ÷ índice de rendimiento del costo. Si cada peso rinde 90 centavos, el proyecto costará el presupuesto ÷ 0,90.', 'Tarjeta "Costo al terminar (EAC)"'),
    @('Precio de venta (dólares)', '=Datos!B{2}', '=SUM(B16:F16)', $DOL, 'Precio de venta del scope en la hoja Datos.', 'Pestaña Ingresos y TRM, tarjeta "Precio del proyecto"'),
    @('Precio de venta (pesos)', '={0}16*TasaCotizacion', '=SUM(B17:F17)', $PESOS, 'Precio en dólares × tasa de cambio de la cotización.', 'Base de los márgenes'),
    @('Margen cotizado (pesos)', '={0}17-{0}5', '=G17-G5', $PESOS, 'Precio de venta en pesos − presupuesto total.', 'Tarjeta "Margen proyectado", texto "Cotizado"'),
    @('Margen cotizado (%)', '={0}18/{0}17', '=G18/G17', $PCT, 'Margen cotizado ÷ precio de venta en pesos.', 'Tarjeta "Margen proyectado", texto "Cotizado"'),
    @('Ganancia o pérdida por el dólar, facturas con tasa (pesos)', '=Facturas!C{6}', '=SUM(B20:F20)', $PESOS, 'Suma de dólares facturados × (tasa de la factura − tasa de la cotización), hoja Facturas.', 'Tarjeta "Efecto TRM"'),
    @('Ganancia o pérdida por el dólar, estimada (pesos)', '=Facturas!D{6}', '=SUM(B21:F21)', $PESOS, 'Igual, pero para facturas sin tasa, usando la tasa de referencia.', 'Tarjeta "Efecto TRM", texto "estimado"'),
    @('Margen proyectado (pesos)', '={0}17-{0}15+{0}20+{0}21', '=G17-G15+G20+G21', $PESOS, 'Precio de venta en pesos − costo estimado al terminar + ganancia o pérdida por el dólar.', 'Tarjeta "Margen proyectado"'),
    @('Margen proyectado (%)', '={0}22/({0}17+{0}20+{0}21)', '=G22/(G17+G20+G21)', $PCT, 'Margen proyectado ÷ (precio en pesos + ganancia o pérdida por el dólar).', 'Tarjeta "Margen proyectado"'),
    @('Facturado (dólares)', '=Facturas!B{6}', '=SUM(B24:F24)', $DOL, 'Suma de las facturas del scope, sin proformas.', 'Pestaña Ingresos y TRM, tarjeta "Facturado"'),
    @('Porcentaje facturado', '={0}24/{0}16', '=G24/G16', $PCT, 'Facturado ÷ precio de venta, ambos en dólares.', 'Resumen, "Facturado vs. avance"'),
    @('Porcentaje gastado', '={0}10/{0}5', '=G10/G5', $PCT, 'Costo real ÷ presupuesto total.', 'Resumen, "Facturado vs. avance", barra "Gastado"'),
    @('Valor ganado de lo que se compra (pesos)', '={0}6*(Datos!C{2}+Datos!E{2})', '=SUM(B27:F27)', $PESOS, 'Avance real × presupuesto de las secciones que se pagan con compras (Materiales y Transporte). La fabricación propia queda por fuera porque su mano de obra todavía no se registra.', 'Tarjeta "CPI (costo)", texto "CPI de compras"'),
    @('Costo real de lo que se compra (pesos)', '=Compras!I{5}', '=SUM(B28:F28)', $PESOS, 'Compras de familias de Materiales y Transporte, más su parte de las globales (hoja Compras).', 'Tarjeta "CPI (costo)", texto "CPI de compras"'),
    @('Índice de rendimiento del costo de compras', '=IF({0}28>0,{0}27/{0}28,"Sin dato")', '=G27/G28', $IDX, 'Valor ganado de lo que se compra ÷ costo real de lo que se compra.', 'Tarjeta "CPI (costo)", texto "CPI de compras"'))
  for ($n = 0; $n -lt $FIL.Count; $n++) {
    $r = 5 + $n; $x = $FIL[$n]
    V $t "A$r" $x[0]
    for ($i = 0; $i -lt 5; $i++) { F $t "$($S[$i])$r" ($x[1] -f $S[$i], $i, (23 + $i), (6 + $i), (22 + $i), (20 + $i), (14 + $i)) }
    F $t "G$r" $x[2]; V $t "H$r" $x[4]; V $t "I$r" $x[5]
    if ($x[3] -ne '@') { Formato $t "B${r}:G${r}" $x[3] }
  }
  $t.Range('G5:G29').Font.Bold = $true; $t.Range('G5:G29').Interior.Color = [double]0xEFEFEF
  $t.Range('H5:I29').WrapText = $true; $t.Range('A5:I29').VerticalAlignment = [double]-4160
  foreach ($row in 12, 14) {
    $rg = $t.Range("B${row}:G${row}")
    foreach ($p in @(@('Verde', 0xCEEFC6, 0x006100), @('Amarillo', 0x9CEBFF, 0x005A9C), @('Rojo', 0xCEC7FF, 0x06009C))) {
      $fc = $rg.FormatConditions.Add(1, 3, "=""$($p[0])"""); $fc.Interior.Color = [double]$p[1]; $fc.Font.Color = [double]$p[2]
    }
  }
  $t.Columns.Item(1).ColumnWidth = [double]40; foreach ($x in 2..7) { $t.Columns.Item($x).ColumnWidth = [double]17 }; $t.Columns.Item(8).ColumnWidth = [double]60; $t.Columns.Item(9).ColumnWidth = [double]30
  $t.Activate(); $xl.ActiveWindow.SplitRow = [double]4; $xl.ActiveWindow.SplitColumn = [double]1; $xl.ActiveWindow.FreezePanes = $true

  # ================= Familias =================
  $g = $H['Familias']
  Titulo $g 'Presupuestado vs. comprado por familia' 'Perfilería y Láminas se cotizan como material. Pintura y Logística no aparecen como material: se comparan contra su sección de costo.'
  $cab = 'Familia', 'Se compara contra', 'Presupuestado (pesos)', 'Comprado (pesos)', 'Diferencia (pesos)', 'Porcentaje consumido'
  for ($j = 0; $j -lt 6; $j++) { $g.Cells.Item(3, $j + 1).Value2 = $cab[$j] }; Encabezado $g 'A3:F3'
  $FM = @(
    @('Perfilería', 'Materiales cotizados de la familia', '=SUMIFS(Datos!$C$23:$C$27,Datos!$H$23:$H$27,A4)'),
    @('Láminas', 'Materiales cotizados de la familia', '=SUMIFS(Datos!$C$23:$C$27,Datos!$H$23:$H$27,A5)'),
    @('Pintura', 'Toda la sección Fabricación', '=Datos!$D$28'),
    @('Logística', 'Toda la sección Transporte', '=Datos!$E$28'))
  for ($i = 0; $i -lt 4; $i++) {
    $r = 4 + $i; $x = $FM[$i]
    V $g "A$r" $x[0]; V $g "B$r" $x[1]; F $g "C$r" $x[2]
    F $g "D$r" "=SUMIFS(Compras!`$F`$4:`$F`$15,Compras!`$D`$4:`$D`$15,A$r)"
    F $g "E$r" "=C$r-D$r"; F $g "F$r" "=IF(C$r>0,D$r/C$r,""—"")"
  }
  Formato $g 'C4:E7' $PESOS; Formato $g 'F4:F7' '0%'
  V $g 'A9' 'Presupuestado: suma del material cotizado de esa familia (hoja Datos). Comprado: suma de las compras de esa familia (hoja Compras), sin repartir. Porcentaje consumido = comprado ÷ presupuestado.'; $g.Range('A9').Font.Italic = $true
  $g.Columns.Item(1).ColumnWidth = [double]16; $g.Columns.Item(2).ColumnWidth = [double]36; foreach ($x in 3..6) { $g.Columns.Item($x).ColumnWidth = [double]20 }

  # ================= LEEME =================
  $l = $H['LEEME']
  Titulo $l 'Ejemplo de fórmulas del dashboard de evaluación de proyectos' 'Proyecto ficticio y pequeño: 5 scopes, 3 secciones de costo, 12 compras y 6 facturas.'
  $txt = @(
    'Cómo usarlo',
    '1. Las celdas amarillas con letra azul son datos. Cámbialas y mira cómo se mueven los resultados.',
    '2. Las celdas con letra negra son fórmulas. Haz clic en una para ver cómo se calcula en la barra de fórmulas.',
    '3. Las celdas con letra verde traen el valor de otra hoja.',
    '4. Algunos datos tienen nombre para que las fórmulas se lean mejor: TasaCotizacion, TasaReferencia, FechaCorte, LimiteVerde y LimiteRojo.',
    '',
    'Recorrido sugerido',
    'Datos: precio, presupuesto por sección, pesos de los hitos y parámetros.',
    'Avance: avance real con los porcentajes de los hitos, y avance planeado con las fechas planeadas. Incluye un ejemplo paso a paso.',
    'Compras: costo real por scope y reparto de las compras globales.',
    'Facturas: lo facturado y la ganancia o pérdida por el dólar en cada factura.',
    'Tarjetas: cada indicador del dashboard, scope por scope y total del proyecto, con su explicación.',
    'Familias: presupuestado contra comprado por familia de material.',
    '',
    'Prueba rápida',
    'En la hoja Datos cambia la tasa de cambio de la cotización de 3.700 a 3.300 y mira la fila "Ganancia o pérdida por el dólar" en la hoja Tarjetas: las facturas pasan de perder a ganar.')
  for ($i = 0; $i -lt $txt.Count; $i++) { V $l "A$(4+$i)" $txt[$i] }
  foreach ($r in 4, 10, 18) { $l.Range("A$r").Font.Bold = $true }
  $l.Columns.Item(1).ColumnWidth = [double]120
  V $l 'A21' 'Ejemplo de dato'; Entrada $l 'A21'
  V $l 'A22' 'Ejemplo de fórmula'
  V $l 'A23' 'Ejemplo de valor traído de otra hoja'; Enlace $l 'A23'

  $xl.ScreenUpdating = $true
  $xl.CalculateFull()

  # ---- Verificación: errores en cualquier hoja y valores clave ----
  $errores = @()
  foreach ($n in $nombres) { $ws = $H[$n]; foreach ($cel in $ws.UsedRange.Cells) { if ($cel.HasFormula -and ([string]$cel.Text).StartsWith('#')) { $errores += "$n!$($cel.Address(0,0)) $($cel.Text)" } } }
  "errores: " + ($(if ($errores.Count) { $errores -join '; ' } else { 'ninguno' }))
  "formulas: " + (($nombres | ForEach-Object { $ws = $H[$_]; @($ws.UsedRange.Cells | Where-Object { $_.HasFormula }).Count } | Measure-Object -Sum).Sum)
  "pesos hitos: " + $d.Range('B19').Text
  "avance real scopes: " + (($S | ForEach-Object { $t.Range("${_}6").Text }) -join ' | ') + ' · proyecto ' + $t.Range('G6').Text
  "avance planeado: " + (($S | ForEach-Object { $t.Range("${_}7").Text }) -join ' | ') + ' · proyecto ' + $t.Range('G7').Text
  "ejemplo louver installation drawings: " + $a.Range('B37').Text + ' = ' + $a.Range('B38').Text
  "indice costo: " + (($S | ForEach-Object { $t.Range("${_}11").Text + ' ' + $t.Range("${_}12").Text }) -join ' | ') + ' · proyecto ' + $t.Range('G11').Text + ' ' + $t.Range('G12').Text
  "indice plazo: " + (($S | ForEach-Object { $t.Range("${_}13").Text }) -join ' | ') + ' · proyecto ' + $t.Range('G13').Text
  "formato fechas: " + $d.Range('B6').Text + ' · ' + $c.Range('A4').Text
  "costo al terminar proyecto: " + $t.Range('G15').Text + ' · presupuesto ' + $t.Range('G5').Text + ' · costo real ' + $t.Range('G10').Text + ' (compras ' + $c.Range('F16').Text + ')'
  "margen cotizado " + $t.Range('G19').Text + ' -> proyectado ' + $t.Range('G23').Text
  "dolar: " + $t.Range('G20').Text + ' estimado ' + $t.Range('G21').Text + ' · facturado ' + $t.Range('G24').Text + ' (' + $t.Range('G25').Text + ')'
  "indice compras: " + $t.Range('G29').Text
  "familias: " + ((4..7 | ForEach-Object { $g.Range("A$_").Text + ' ' + $g.Range("F$_").Text }) -join ' | ')

  $H['LEEME'].Activate()
  if (Test-Path $destino) { Remove-Item $destino -Force }
  $wb.SaveAs($destino, 51); $wb.Close($false)
  "guardado: $destino"
} finally {
  $xl.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl); [GC]::Collect(); [GC]::WaitForPendingFinalizers()
}
