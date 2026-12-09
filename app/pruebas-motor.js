/* Pruebas del motor de cálculo. Compara contra valores calculados aparte a partir de los datos crudos
   o tomados de las capturas de Project Agenda. */
(function () {
  const D = window.DATOS_EJEMPLO, M = window.Motor;
  const res = [];
  const ok = (nombre, cond, detalle) => res.push({ nombre, ok: !!cond, detalle: detalle ?? '' });
  const cerca = (a, b, tol) => a != null && b != null && Math.abs(a - b) <= tol;
  const fmt = (v, d = 0) => v == null ? '—' : Number(v).toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d });

  const ctx = M.crearContexto(D);
  const r = M.evaluarProyecto(ctx, '492', { prorrateo: true });
  const rSin = M.evaluarProyecto(ctx, '492', { prorrateo: false });
  const n = M.evaluarProyecto(ctx, '7810', { prorrateo: true });

  /* 1. Cotización 3261.01 (valores de la captura de QUOTES) */
  const mat = id => D.materiales_cotizados.filter(m => m.item_id === id).reduce((a, m) => a + m.parcial_cop, 0);
  const matSec = id => (D.costos_seccion.find(s => s.item_id === id && s.seccion === 'materials') || {}).costo_cop;
  ok('Materiales ítem 1 = suma de sus líneas cotizadas', mat('492-I1') === matSec('492-I1'), fmt(mat('492-I1')));
  const it492 = D.items.filter(i => i.proyecto_id === '492');
  ok('La cotización 3261.01 tiene 6 ítems y cada uno es un scope group', it492.length === 6 && it492.every(i => i.scope_group_id), it492.length + ' ítems');
  const malas = D.items.filter(it => D.costos_seccion.filter(s => s.item_id === it.id).reduce((a, s) => a + s.costo_cop, 0) !== it.costo_cop);
  ok('Las secciones de cada ítem suman su costo', malas.length === 0, malas.map(x => x.id).join(', ') || '13 de 13');
  const bac492 = D.items.filter(i => i.proyecto_id === '492').reduce((a, i) => a + i.costo_cop, 0);
  ok('BAC del proyecto = suma de costos de los ítems', r.total.bac === bac492, fmt(bac492) + ' COP');
  ok('Precio de los 6 ítems = USD 177.232,15', cerca(r.total.precio, 177232.15, 0.01), fmt(r.total.precio, 2));

  /* 2. Avance (milestones) */
  const esperado = { '492-SG1': .955, '492-SG2': .70, '492-SG3': .645, '492-SG4': .75, '492-SG5': .985, '492-SG6': .47 };
  for (const [id, v] of Object.entries(esperado)) { const s = r.scopes.find(x => x.id === id); ok(`Avance ${s.nombre} = ${fmt(v * 100, 1)} %`, cerca(s.avance, v, 1e-9), fmt(s.avance * 100, 1) + ' %'); }
  ok('Avance planeado entre 0 y 100 % en todos los scopes', r.scopes.every(s => s.avancePlan >= 0 && s.avancePlan <= 1), r.scopes.map(s => fmt(s.avancePlan * 100, 0) + ' %').join(' · '));

  /* 3. Valor ganado, CPI, SPI, EAC (con prorrateo, como se diseñaron los datos) */
  const cpiObj = { '492-SG1': .97, '492-SG2': .95, '492-SG3': .80, '492-SG4': 1.04, '492-SG5': .99, '492-SG6': .90 };
  for (const [id, v] of Object.entries(cpiObj)) { const s = r.scopes.find(x => x.id === id); ok(`CPI ${s.nombre} ≈ ${fmt(v, 2)} (${s.semCPI})`, cerca(s.cpi, v, 0.012), fmt(s.cpi, 3)); }
  const cpiN = { '7810-SGA': 1.00, '7810-SGB': .90, '7810-SGC': .96 };
  for (const [id, v] of Object.entries(cpiN)) { const s = n.scopes.find(x => x.id === id); ok(`CPI ${s.nombre} ≈ ${fmt(v, 2)} (${s.semCPI})`, cerca(s.cpi, v, 0.006), fmt(s.cpi, 3)); }
  const sg3 = r.scopes.find(x => x.id === '492-SG3');
  ok('Semáforo Outdoor kitchens = rojo', sg3.semCPI === 'rojo');
  ok('Semáforo Canopies at outdoor relaxation = amarillo', r.scopes.find(x => x.id === '492-SG6').semCPI === 'amarillo');
  ok('SPI Outdoor kitchens en rojo (atrasado)', sg3.semSPI === 'rojo', fmt(sg3.spi, 2));
  ok('SPI Canopy ballroom en verde', r.scopes.find(x => x.id === '492-SG5').semSPI === 'verde', fmt(r.scopes.find(x => x.id === '492-SG5').spi, 2));
  ok('EAC = BAC / CPI', cerca(sg3.eac, sg3.bac / sg3.cpi, 1), fmt(sg3.eac) + ' COP');
  ok('EV = avance × BAC', cerca(sg3.ev, 0.645 * sg3.bac, 1));

  /* 4. Compras globales y prorrateo */
  ok('El AC del proyecto es igual con y sin prorrateo', cerca(r.total.ac, rSin.total.ac, 1), fmt(r.total.ac) + ' COP');
  ok('El CPI del proyecto es igual con y sin prorrateo', cerca(r.total.cpi, rSin.total.cpi, 1e-9), fmt(r.total.cpi, 3));
  const prorrSum = r.scopes.reduce((a, s) => a + (s.parteGlobal || 0), 0);
  ok('El prorrateo reparte exactamente las compras globales', cerca(prorrSum, r.total.global, 1), fmt(r.total.global) + ' COP');
  ok('Sin prorrateo, los scopes se ven mejor de lo que están (CPI mayor)', rSin.scopes.filter(s => s.cpi != null).every(s => s.cpi >= r.scopes.find(x => x.id === s.id).cpi), 'ej. Outdoor kitchens ' + fmt(rSin.scopes.find(x => x.id === '492-SG3').cpi, 2) + ' vs ' + fmt(sg3.cpi, 2));
  const c17489 = r.compras.find(c => c.id === '17489');
  ok('Compra 17489 = 5.128.793 COP (captura)', c17489.total === 5128793, fmt(c17489.total));
  ok('Compra 17489: scope leído de las notas = Outdoor kitchens', c17489.scope.id === '492-SG3' && c17489.scope.origen === 'sugerida', c17489.scope.texto);
  const imp = r.compras.find(c => /TRM \$ 3\.185,01/.test(c.notas || ''));
  ok('TRM leída de las notas "TRM $ 3.185,01" = 3185,01', imp && imp.trmInfo.valor === 3185.01 && imp.trmInfo.origen === 'notas', imp && fmt(imp.trmInfo.valor, 2));
  const sinScope = [...r.compras, ...n.compras].filter(c => !c.scope.id).length;
  ok('Compras sin scope en los dos proyectos = 13', sinScope === 13, sinScope);

  /* 5. Ingresos y TRM */
  const fac = D.facturas.filter(f => f.proyecto_id === '492' && f.concepto !== 'proforma');
  const facUSD = fac.reduce((a, f) => a + f.total, 0);
  ok('Facturado sin proformas = USD 88.000,00', cerca(r.total.facturado, 88000, 0.01) && cerca(facUSD, 88000, 0.01), fmt(r.total.facturado, 2));
  ok('% facturado = 49,7 %', cerca(r.total.pctFacturado, 88000 / 177232.15, 0.0005), fmt(r.total.pctFacturado * 100, 1) + ' %');
  ok('La proforma 9757 no cuenta', !r.facturas.find(f => f.id === '9757').valida);
  const efecto = fac.filter(f => f.trm).reduce((a, f) => a + f.total * (f.trm - 3700), 0);
  ok('Efecto cambiario = Σ USD × (TRM factura − 3.700)', cerca(r.total.efecto, efecto, 1), fmt(r.total.efecto) + ' COP');
  ok('Factura 10024 sin TRM: efecto estimado con TRM de referencia 3.950', cerca(r.total.efectoEstimado, 5000 * 250, 1), fmt(r.total.efectoEstimado) + ' COP');
  ok('Margen proyectado = operativo + efecto cambiario', cerca(r.total.margenProy, r.total.margenOper + r.total.efecto + r.total.efectoEstimado, 1));
  const mCot = (177232.15 * 3700 - bac492) / (177232.15 * 3700);
  ok('Margen cotizado del proyecto (COP)', cerca(r.total.margenCotPct, mCot, 1e-9), fmt(r.total.margenCotPct * 100, 2) + ' %');
  ok('Proyecto nacional: sin efecto cambiario', n.total.efecto === 0 && n.total.efectoEstimado === 0 && !n.usd);

  /* 6. Familias */
  const fam = (codigo, texto) => M.familiaDe(ctx, codigo, texto).id;
  ok('"ESKIN PLANK…" → Láminas', fam(null, 'ESKIN PLANK 1220x2440x8mm') === 'laminas');
  ok('"Servicio sublimado ESM-416" → Pintura (antes que Servicios)', fam(null, 'Servicio sublimado ESM-416') === 'pintura');
  ok('"ALUMINUM TUBE AA6061" → Perfilería', fam(null, 'ALUMINUM TUBE AA6061 T6') === 'perfileria');
  ok('"EXPO 233 - AGENCIAMIENTO…" → Logística', fam(null, 'EXPO 233 - AGENCIAMIENTO ADUANERO USA') === 'logistica');
  ok('Código 30054410 → Otros por tabla maestra (manual)', M.familiaDe(ctx, '30054410', 'SILICONA DOWSIL 795 NEGRA').origen === 'manual');
  ok('"TOR AUTOP…" queda sin clasificar', fam('30105239', 'TOR AUTOP PH PLAN 1/4-20X2-13/16 S-SC B') === null);
  const ctx2 = M.crearContexto(D, { asignacionesFamilia: { 'codigo:30105239': 'tornilleria' } });
  ok('Asignación manual en pantalla gana sobre las reglas', M.familiaDe(ctx2, '30105239', 'TOR AUTOP').id === 'tornilleria');
  const famTot = r.familias.lista.reduce((a, f) => a + f.comprado, 0);
  ok('Lo comprado por familia suma el AC del proyecto', cerca(famTot, r.total.ac, 1), fmt(famTot));
  const famPres = r.familias.lista.reduce((a, f) => a + f.presupuesto, 0);
  ok('Lo presupuestado por familia suma la sección Materials', cerca(famPres, r.total.secciones.materials, 1), fmt(famPres));

  /* 7. Alertas y calidad */
  const al = Object.fromEntries(r.alertas.map(a => [a.tipo, a.cantidad]));
  ok('Alerta: ningún ítem sin scope group', !al.items_sin_scope);
  ok('Alerta: 1 factura sin TRM', al.facturas_sin_trm === 1);
  ok('Alerta: 1 compra en USD sin TRM', al.compras_sin_trm === 1);
  ok('Alerta: 2 scopes con milestones desactualizados (Removal y Canopies)', al.milestones_desactualizados === 2);
  ok('Alerta: hay materiales sin familia', al.sin_familia > 0, al.sin_familia + ' líneas');
  ok('Índice de calidad entre 0 y 1', r.calidad.indice > 0 && r.calidad.indice < 1, fmt(r.calidad.indice * 100, 0) + ' %');

  /* 8. Curva S y fotos */
  const cs = M.curvaS(ctx, r), ult = cs.filter(x => x.ev != null).at(-1);
  ok('Curva S: el último EV coincide con el EV actual', cerca(ult.ev, r.total.ev, 1));
  ok('Curva S: el último AC coincide con el AC actual', cerca(ult.ac, r.total.ac, 1));
  ok('Curva S: el PV nunca baja', cs.every((x, i) => i === 0 || x.pv >= cs[i - 1].pv - 1));
  ok('Foto semanal: una fila por scope más el total', M.foto(ctx, r).length === 7);

  /* 9. Carga desde Excel (requiere SheetJS) */
  if (typeof XLSX !== 'undefined' && window.Carga && window.ESQUEMA) {
    const C = window.Carga, Q = window.ESQUEMA;
    const viaje = (datos, tablas) => { const wb = C.libro(datos, tablas, Q, true); const bin = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }); return { libro: XLSX.read(bin), archivo: 'prueba.xlsx' }; };
    const todas = Object.keys(Q);
    const l = C.leerLibros([viaje(D, todas)], Q);
    const v = C.validar(l.tablas, D, Q, { quitarEjemplo: true });
    ok('Excel ida y vuelta de todas las tablas: 0 errores', v.totalErrores === 0, v.totalErrores + ' errores · ' + v.totalValidas + ' filas');
    const nuevo = C.aplicar({ hitos: D.hitos, familias: D.familias, reglas_familia: D.reglas_familia, clasificacion: D.clasificacion, config: D.config }, v, { quitarEjemplo: true });
    const r2 = M.evaluarProyecto(M.crearContexto(nuevo), '492', { prorrateo: true });
    ok('Después de importar, Pendry da el mismo CPI, AC y facturado', cerca(r2.total.cpi, r.total.cpi, 1e-9) && cerca(r2.total.ac, r.total.ac, 1) && cerca(r2.total.facturado, r.total.facturado, 0.01), fmt(r2.total.cpi, 3));
    ok('Formato colombiano: "3.185,01" → 3185,01', C.convertir('3.185,01', 'número').v === 3185.01);
    ok('Fecha "10/11/2026" → 2026-11-10', C.convertir('10/11/2026', 'fecha').v === '2026-11-10');
    ok('Fecha de Excel 46336 → 2026-11-10', C.convertir(46336, 'fecha').v === '2026-11-10');
    ok('Fecha y hora de Excel 46336,75 (6 p. m.) sigue siendo 2026-11-10', C.convertir(46336.75, 'fecha').v === '2026-11-10');
    { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['fecha'], [new Date(2026, 9, 15)]], { cellDates: true }), 'h'); const lw = XLSX.read(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })); const v = XLSX.utils.sheet_to_json(lw.Sheets.h, { raw: true })[0].fecha; ok('Una fecha escrita en Excel (15/10/2026) llega como 2026-10-15', C.convertir(v, 'fecha').v === '2026-10-15', String(v)); }
    ok('"si" → verdadero y "NO" → falso', C.convertir('si', 'sí/no').v === true && C.convertir('NO', 'sí/no').v === false);
    const malas = { compras: [
      { _fila: 2, id: 'X1', proyecto_id: '492', tipo: 'materiales', estado: 'Closed', fecha_solicitud: '2026-01-01', moneda_original: 'COP' },
      { _fila: 3, id: 'X2', proyecto_id: '999', tipo: 'material', estado: 'Closed', fecha_solicitud: '2026-01-01', moneda_original: 'COP' },
      { _fila: 4, id: 'X3', proyecto_id: '492', tipo: 'material', estado: 'Closed', fecha_solicitud: 'mañana', moneda_original: 'COP' },
      { _fila: 5, id: 'X4', proyecto_id: '492', tipo: 'material', estado: 'closed', fecha_solicitud: '2026-01-01', moneda_original: 'cop' },
      { _fila: 6, id: 'X4', proyecto_id: '492', tipo: 'material', estado: 'Closed', fecha_solicitud: '2026-01-01', moneda_original: 'COP' }] };
    const vm = C.validar(malas, D, Q);
    const msgs = vm.tablas.compras.errores.map(e => e.fila + ':' + e.campo);
    ok('Detecta tipo inválido, proyecto inexistente, fecha mala e id repetido', ['2:tipo', '3:proyecto_id', '4:fecha_solicitud', '6:id'].every(m => msgs.includes(m)), msgs.join(' · '));
    ok('Acepta mayúsculas distintas ("closed", "cop") y las corrige', vm.tablas.compras.filas.some(f => f.id === 'X4' && f.estado === 'Closed' && f.moneda_original === 'COP'));
    const solo = C.validar({ compras: [{ _fila: 2, id: 'N1', proyecto_id: '492', tipo: 'material', estado: 'Closed', fecha_solicitud: '2026-10-01', moneda_original: 'COP' }] }, D, Q);
    const mezcla = C.aplicar(D, solo);
    ok('Un archivo de compras de Pendry reemplaza solo las compras de Pendry', mezcla.compras.filter(c => c.proyecto_id === '492').length === 1 && mezcla.compras.filter(c => c.proyecto_id === '7810').length === D.compras.filter(c => c.proyecto_id === '7810').length);
    ok('Hoja con nombre desconocido se ignora con aviso', C.leerLibros([{ libro: { SheetNames: ['Hoja1'], Sheets: { Hoja1: XLSX.utils.aoa_to_sheet([['a'], [1]]) } }, archivo: 'x.xlsx' }], Q).avisos.length === 1);
  } else ok('Pruebas de carga desde Excel', false, 'No cargó SheetJS (revisa internet)');
  const cpiC = r.scopes.find(x => x.id === '492-SG1'); ok('CPI de compras = avance × (materials + packing + transportation) ÷ compras de esas familias', cerca(cpiC.cpiCompras, cpiC.avance * (cpiC.secciones.materials + cpiC.secciones.packing + cpiC.secciones.transportation) / cpiC.acCompras, 1e-9), fmt(cpiC.cpiCompras, 2));
  ok('Prorrateo encendido por defecto', M.evaluarProyecto(ctx, '492').prorrateo === true);
  ok('Números en formato colombiano: "3.185,01" → 3185,01', M.aNumero('3.185,01') === 3185.01 && M.aNumero('3.700', true) === 3700 && M.aNumero('0.95') === 0.95);

  /* ---------- salida ---------- */
  const filas = res.map(x => `<tr class="${x.ok ? 'ok' : 'mal'}"><td>${x.ok ? '✓' : '✗'}</td><td>${x.nombre}</td><td>${x.detalle}</td></tr>`).join('');
  const resumen = (rr, rs) => rr.scopes.map(s => { const q = rs.scopes.find(x => x.id === s.id); return `<tr><td>${s.nombre}</td><td>${fmt(s.bac / 1e6, 1)}</td><td>${s.avance == null ? '—' : fmt(s.avance * 100, 1) + ' %'}</td><td>${s.avancePlan == null ? '—' : fmt(s.avancePlan * 100, 1) + ' %'}</td><td>${s.ev == null ? '—' : fmt(s.ev / 1e6, 1)}</td><td>${fmt(s.ac / 1e6, 1)}</td><td>${fmt(s.cpi, 2)} ${s.semCPI}</td><td>${fmt(q.cpi, 2)}</td><td>${fmt(s.cpiCompras, 2)} ${s.semCPICompras}</td><td>${fmt(s.spi, 2)} ${s.semSPI}</td><td>${fmt(s.eac / 1e6, 1)}</td><td>${fmt(s.margenCotPct * 100, 1)} %</td><td>${fmt(s.margenProyPct * 100, 1)} %</td><td>${s.pctFacturado == null ? '—' : fmt(s.pctFacturado * 100, 0) + ' %'}</td></tr>`; }).join('')
    + `<tr class="tot"><td>Total proyecto (incluye compras globales)</td><td>${fmt(rr.total.bac / 1e6, 1)}</td><td>${fmt(rr.total.avance * 100, 1)} %</td><td>${fmt(rr.total.avancePlan * 100, 1)} %</td><td>${fmt(rr.total.ev / 1e6, 1)}</td><td>${fmt(rr.total.ac / 1e6, 1)}</td><td>${fmt(rr.total.cpi, 2)} ${rr.total.semCPI}</td><td>${fmt(rs.total.cpi, 2)}</td><td>${fmt(rr.total.cpiCompras, 2)} ${rr.total.semCPICompras}</td><td>${fmt(rr.total.spi, 2)} ${rr.total.semSPI}</td><td>${fmt(rr.total.eac / 1e6, 1)}</td><td>${fmt(rr.total.margenCotPct * 100, 1)} %</td><td>${fmt(rr.total.margenProyPct * 100, 1)} %</td><td>${fmt(rr.total.pctFacturado * 100, 0)} %</td></tr>`;
  const cab = '<tr><th>Scope</th><th>BAC (M COP)</th><th>Avance</th><th>Plan</th><th>EV</th><th>AC</th><th>CPI con prorrateo</th><th>CPI sin prorrateo</th><th>CPI de compras</th><th>SPI</th><th>EAC</th><th>Margen cotizado</th><th>Margen proyectado</th><th>% facturado</th></tr>';
  const fallas = res.filter(x => !x.ok).length;
  document.getElementById('salida').innerHTML = `<h1>Pruebas del motor: ${res.length - fallas} de ${res.length} correctas</h1>
   <table>${filas}</table>
   <h2>Pendry Group 1 (492) · cotización 3261.01</h2><table>${cab}${resumen(r, rSin)}</table>
   <p>Efecto cambiario: ${fmt(r.total.efecto)} COP real + ${fmt(r.total.efectoEstimado)} COP estimado. Margen operativo proyectado ${fmt(r.total.margenOper / 1e6, 1)} M COP. Calidad del dato ${fmt(r.calidad.indice * 100, 0)} %.</p>
   <h2>Edificio Altavista 93 (7810, nacional)</h2><table>${cab}${resumen(n, M.evaluarProyecto(ctx, '7810', { prorrateo: false }))}</table>
   <h2>Familias 492 (M COP)</h2><table><tr><th>Familia</th><th>Presupuesto</th><th>Comprado</th><th>% consumido</th><th>Presupuesto de su sección</th></tr>${r.familias.lista.map(f => `<tr><td>${f.nombre}</td><td>${fmt(f.presupuesto / 1e6, 1)}</td><td>${fmt(f.comprado / 1e6, 1)}</td><td>${f.pctConsumido == null ? '—' : fmt(f.pctConsumido * 100, 0) + ' %'}</td><td>${f.seccionPresupuesto == null ? '' : fmt(f.seccionPresupuesto / 1e6, 1) + ' (' + f.seccion + ')'}</td></tr>`).join('')}</table>
   <h2>Alertas 492</h2><ul>${r.alertas.map(a => `<li>${a.mensaje} → ${a.destino}</li>`).join('')}</ul>`;
})();
