<#
  Crea las plantillas Excel vacías a partir de datos\esquema.json.
  Uso:  powershell -ExecutionPolicy Bypass -File generar_plantillas.ps1   (requiere Excel instalado)
#>
$ErrorActionPreference = 'Stop'
$Raiz = Split-Path -Parent $PSScriptRoot
$esq = Get-Content (Join-Path $Raiz 'datos\esquema.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$dir = Join-Path $Raiz 'plantillas'; New-Item -ItemType Directory -Force $dir | Out-Null
$libros = [ordered]@{
  'Plantilla_Cotizacion.xlsx' = @('proyectos','cotizacion_versiones','scope_groups','items','costos_seccion')
  'Plantilla_Materiales.xlsx' = @('materiales_cotizados')
  'Plantilla_Milestones.xlsx' = @('hitos','milestones')
  'Plantilla_Compras.xlsx'    = @('compras','compra_lineas')
  'Plantilla_Facturas.xlsx'   = @('facturas')
  'Plantilla_Familias.xlsx'   = @('familias','reglas_familia','clasificacion')
}
$azul = 0xD27619   # #1976D2 en formato BGR de Excel
$gris = 0xEEEEEE
$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false; $xl.DisplayAlerts = $false
try {
  foreach ($nombre in $libros.Keys) {
    $wb = $xl.Workbooks.Add()
    while ($wb.Worksheets.Count -gt 1) { $wb.Worksheets.Item($wb.Worksheets.Count).Delete() }
    $ins = $wb.Worksheets.Item(1); $ins.Name = 'INSTRUCCIONES'
    $ins.Cells.Item(1,1).Value2 = 'Plantilla de carga · Evaluación de proyectos (ES Metals)'
    $ins.Cells.Item(1,1).Font.Size = 14; $ins.Cells.Item(1,1).Font.Bold = $true
    $ins.Cells.Item(2,1).Value2 = 'Llena cada hoja desde la fila 2. No cambies los nombres de las hojas ni de las columnas. Fechas en formato AAAA-MM-DD. Porcentajes de 0 a 1 (0,25 = 25 %).'
    $f = 4
    foreach ($h in @('Hoja','Columna','Tipo','Obligatorio','Descripción','Ejemplo')) { $c = [array]::IndexOf(@('Hoja','Columna','Tipo','Obligatorio','Descripción','Ejemplo'), $h) + 1; $ins.Cells.Item($f,$c).Value2 = $h }
    $enc = $ins.Range($ins.Cells.Item($f,1), $ins.Cells.Item($f,6)); $enc.Font.Bold = $true; $enc.Font.Color = 0xFFFFFF; $enc.Interior.Color = $azul
    $hojas = $libros[$nombre]
    foreach ($t in $hojas) {
      foreach ($col in $esq.$t) {
        $f++
        $ins.Cells.Item($f,1).Value2 = $t; $ins.Cells.Item($f,2).Value2 = $col.campo; $ins.Cells.Item($f,3).Value2 = $col.tipo
        $ins.Cells.Item($f,4).Value2 = $col.obligatorio; $ins.Cells.Item($f,5).Value2 = $col.descripcion
        $ins.Cells.Item($f,6).NumberFormat = '@'; $ins.Cells.Item($f,6).Value2 = [string]$col.ejemplo
      }
    }
    $ins.Columns.Item(1).ColumnWidth = 22; $ins.Columns.Item(2).ColumnWidth = 22; $ins.Columns.Item(3).ColumnWidth = 10
    $ins.Columns.Item(4).ColumnWidth = 16; $ins.Columns.Item(5).ColumnWidth = 80; $ins.Columns.Item(6).ColumnWidth = 30
    $ins.Columns.Item(5).WrapText = $true
    $prev = $ins
    foreach ($t in $hojas) {
      $ws = $wb.Worksheets.Add([Type]::Missing, $prev); $ws.Name = $t; $prev = $ws
      $cols = @($esq.$t)
      for ($c = 0; $c -lt $cols.Count; $c++) {
        $cel = $ws.Cells.Item(1, $c + 1); $cel.Value2 = $cols[$c].campo
        $ws.Columns.Item($c + 1).ColumnWidth = [math]::Max(14, $cols[$c].campo.Length + 4)
        if ($cols[$c].tipo -eq 'texto' -or $cols[$c].tipo -eq 'fecha') { $ws.Columns.Item($c + 1).NumberFormat = '@' }
        $cel.AddComment([string]$cols[$c].descripcion) | Out-Null
      }
      $enc = $ws.Range($ws.Cells.Item(1,1), $ws.Cells.Item(1,$cols.Count))
      $enc.Font.Bold = $true; $enc.Font.Color = 0xFFFFFF; $enc.Interior.Color = $azul
      $enc.NumberFormat = '@'
      $ws.Activate(); $xl.ActiveWindow.SplitRow = 1; $xl.ActiveWindow.FreezePanes = $true
    }
    $ins.Activate()
    $ruta = Join-Path $dir $nombre
    if (Test-Path $ruta) { Remove-Item $ruta -Force }
    $wb.SaveAs($ruta, 51)
    $wb.Close($false)
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($wb)
    "creado: $nombre ($($hojas -join ', '))"
  }
} finally {
  $xl.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl); [GC]::Collect(); [GC]::WaitForPendingFinalizers()
}
