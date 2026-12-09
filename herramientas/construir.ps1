<#
  Arma archivos HTML autocontenidos (se abren con doble clic, sin servidor) uniendo las piezas de app\ y datos\.
  Uso:  powershell -ExecutionPolicy Bypass -File construir.ps1
#>
$ErrorActionPreference = 'Stop'
$Raiz = Split-Path -Parent $PSScriptRoot
$utf8 = New-Object Text.UTF8Encoding($false)
function Leer($rel) { [IO.File]::ReadAllText((Join-Path $Raiz $rel), [Text.Encoding]::UTF8) }
function Script($rel) { "<script>`n" + (Leer $rel) + "`n</script>" }
$esquema = "<script>`nwindow.ESQUEMA = " + (Leer 'datos\esquema.json') + ";`n</script>"

# Aplicación: una sola página que se abre con doble clic
$scripts = $esquema + "`n" + ((@('datos\datos-ejemplo.js','app\motor.js','app\cronograma.js','app\carga.js','app\adaptador.js','app\ui.js') | ForEach-Object { Script $_ }) -join "`n")
$app = (Leer 'app\plantilla.html').Replace('/*ESTILOS*/', (Leer 'app\estilos.css')).Replace('<!--SCRIPTS-->', $scripts)
[IO.File]::WriteAllText((Join-Path $Raiz 'Evaluacion.html'), $app, $utf8)
'creado: Evaluacion.html'

# Página de pruebas del motor y de la carga
$pruebas = @"
<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Pruebas del motor</title>
<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>
<style>body{font:14px Roboto,Segoe UI,sans-serif;margin:24px;color:#222}table{border-collapse:collapse;margin:8px 0 18px}td,th{border-bottom:1px solid #ddd;padding:5px 9px;text-align:left}th{background:#eee;font-size:12px}
tr.ok td:first-child{color:#2e7d32;font-weight:700}tr.mal{background:#fdecea}tr.mal td:first-child{color:#c62828;font-weight:700}tr.tot{font-weight:700;background:#f5f5f5}</style></head>
<body><div id="salida">Cargando…</div>
$esquema
$(Script 'datos\datos-ejemplo.js')
$(Script 'app\motor.js')
$(Script 'app\carga.js')
$(Script 'app\cronograma.js')
$(Script 'app\pruebas-motor.js')
$(Script 'app\pruebas-cronograma.js')
</body></html>
"@
New-Item -ItemType Directory -Force (Join-Path $Raiz 'pruebas') | Out-Null
[IO.File]::WriteAllText((Join-Path $Raiz 'pruebas\pruebas-motor.html'), $pruebas, $utf8)
'creado: pruebas\pruebas-motor.html'
