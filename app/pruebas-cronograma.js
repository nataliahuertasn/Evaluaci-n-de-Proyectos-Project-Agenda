/* Pruebas del cronograma tipo Project: programación, asignación de presupuesto desde la cotización, línea base, cambios y Valor Ganado */
(function () {
  const D = window.DATOS_EJEMPLO, M = window.Motor, C = window.Cronograma;
  const res = [];
  const ok = (nombre, cond, detalle) => res.push({ nombre, ok: !!cond, detalle: detalle ?? '' });
  const cerca = (a, b, tol) => a != null && b != null && Math.abs(a - b) <= tol;
  const fmt = (v, d = 0) => v == null ? '—' : Number(v).toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d });
  const num1 = v => fmt(v, 1);
  const intenta = f => { try { f(); return null; } catch (e) { return e.message; } };
  const ctx = M.crearContexto(D), cfg = ctx.cfg;
  const r492 = M.evaluarProyecto(ctx, '492');

  /* 1. La cotización como fuente */
  const cat = C.catalogo(ctx, '492');
  ok('El total de la cotización es el presupuesto del proyecto', cerca(cat.total, r492.total.bac, 0.5), fmt(cat.total));
  ok('Los conceptos de cada scope suman su presupuesto', cat.scopes.every(s => cerca(s.partidas.reduce((a, p) => a + p.valor, 0), s.presupuesto, 0.5)), cat.scopes.length + ' scopes');
  ok('Cada material cotizado es un concepto aparte', cat.scopes[0].partidas.filter(p => p.clave.startsWith('M:')).length === D.materiales_cotizados.filter(m => m.item_id === '492-I1').length);

  /* 2. Programación tipo Project */
  const T = (k, o) => { const t = C.nuevaTarea(o); t.id = k; return t; };
  const e = { modelo: 2, tareas: [
    T('F', { fase: true, nombre: 'Fase A' }),
    T('A', { nivel: 1, nombre: 'Diseño', inicio: '2026-01-01', duracion: 10, responsable: 'Ana' }),
    T('B', { nivel: 1, nombre: 'Fabricar', duracion: 20, predecesoras: [{ id: 'A', demora: 0 }], responsable: 'Luis' }),
    T('H', { nivel: 1, nombre: 'Entrega', duracion: 0, predecesoras: [{ id: 'B', demora: 2 }], responsable: 'Ana' }),
    T('S', { nombre: 'Suelta', inicio: '2026-02-01', duracion: 5, responsable: 'Eva' })] };
  const prog = C.programar(e);
  ok('Sin predecesoras usa su inicio: 1 de enero + 10 días = fin 10 de enero', prog.get('A').inicio === '2026-01-01' && prog.get('A').fin === '2026-01-10');
  ok('Fin a comienzo: empieza el día siguiente a su predecesora', prog.get('B').inicio === '2026-01-11' && prog.get('B').fin === '2026-01-30');
  ok('Demora de 2 días y duración 0 = hito', prog.get('H').inicio === '2026-02-02' && prog.get('H').fin === '2026-02-02');
  ok('El scope va del primer inicio al último fin de sus actividades', prog.get('F').inicio === '2026-01-01' && prog.get('F').fin === '2026-02-02');
  ok('Una actividad sin sangría no pertenece al scope', C.paquetes(e).find(p => p.id === 'S').scope_nombre === 'Sin scope');
  ok('Predecesoras escritas como en Project: "2, 3+5"', JSON.stringify(C.leerPredecesoras(e, '2, 3+5', 'S')) === JSON.stringify([{ id: 'A', tipo: 'FC', demora: 0 }, { id: 'B', tipo: 'FC', demora: 5 }]) && C.textoPredecesoras(e, [{ id: 'B', demora: 5 }]) === '3FC+5');
  const ciclo = C.copia(e); ciclo.tareas[1].predecesoras = [{ id: 'B', demora: 0 }];
  ok('Detecta predecesoras en círculo', C.programar(ciclo).get('A').ciclo && !C.validar(ciclo).ok);
  const sinFecha = C.copia(e); sinFecha.tareas[1].inicio = null;
  ok('Sin fecha de inicio ni predecesora no deja aprobar (y arrastra a sus sucesoras)', !C.programar(sinFecha).get('B').inicio && C.validar(sinFecha).errores.some(x => x.includes('no tiene fecha de inicio')));

  /* Dependencias como en Microsoft Project */
  const dep = { modelo: 2, tareas: [T('A', { nombre: 'A', inicio: '2026-03-02', duracion: 10 }), T('B', { nombre: 'B', duracion: 5 }), T('H', { nombre: 'Hito', duracion: 0, predecesoras: [{ id: 'A', tipo: 'FC', demora: 0 }] })] };
  const pr = tipo => { dep.tareas[1].predecesoras = C.leerPredecesoras(dep, tipo, 'B'); const g = C.programar(dep).get('B'); return g.inicio + ' → ' + g.fin; };
  ok('Fin a comienzo con 2 días de espera ("1+2")', pr('1+2') === '2026-03-14 → 2026-03-18', pr('1+2'));
  ok('Comienzo a comienzo con 3 días ("1CC+3")', pr('1CC+3') === '2026-03-05 → 2026-03-09', pr('1CC+3'));
  ok('Fin a fin: termina el mismo día que la predecesora ("1FF")', pr('1FF') === '2026-03-07 → 2026-03-11', pr('1FF'));
  ok('Comienzo a fin: termina el día antes de que empiece la predecesora ("1CF")', pr('1CF') === '2026-02-25 → 2026-03-01', pr('1CF'));
  ok('Adelanto de 3 días ("1FC-3") y códigos en inglés ("1SS")', pr('1FC-3') === '2026-03-09 → 2026-03-13' && pr('1SS') === pr('1CC'));
  ok('Un hito al terminar la fila 1 y la siguiente empieza al otro día ("3")', pr('3') === '2026-03-12 → 2026-03-16', pr('3'));
  ok('Se escribe igual que se lee: "1CC+3, 3"', C.textoPredecesoras(dep, C.leerPredecesoras(dep, '1cc+3; 3', 'B')) === '1CC+3, 3');

  /* 3. Presupuesto: el scope lo toma de la cotización y lo reparte entre sus actividades */
  const positivos = cat.scopes.filter(s => s.presupuesto > 0), s1 = positivos[0], s2 = positivos[1], p0 = s2.partidas[0];
  const [tF, tA, tB, tH, tS] = e.tareas;
  tF.asignaciones = [{ tipo: 'scope', ref: s1.id, pct: 30 }];
  tS.asignaciones = [{ tipo: 'scope', ref: s1.id, pct: 70 }, { tipo: 'concepto', ref: p0.clave, pct: 100 }];
  tA.reparto = { tipo: 'pct', valor: 40 }; tB.reparto = { tipo: 'valor', valor: 1000000 };
  C.recalcular(e, cat);
  ok('El scope toma el 30 % de un scope de la cotización', tF.presupuesto === Math.round(s1.presupuesto * 0.3), fmt(tF.presupuesto));
  ok('Una actividad recibe el 40 % de su scope', tA.presupuesto === Math.round(tF.presupuesto * 0.4), fmt(tA.presupuesto));
  ok('Otra actividad recibe un valor fijo del scope; el hito sin reparto queda en 0', tB.presupuesto === 1000000 && tH.presupuesto === 0);
  const rp = C.repartos(e).get('F');
  ok('Por repartir = presupuesto del scope − lo que reciben sus actividades', rp.porDistribuir === tF.presupuesto - tA.presupuesto - 1000000, fmt(rp.porDistribuir));
  ok('Avisa lo que falta por repartir en el scope', C.validar(e).avisos.some(a => a.includes('por repartir')));
  ok('Una actividad suelta (sin scope) suma un scope y un concepto de otro scope', tS.presupuesto === Math.round(s1.presupuesto * 0.7 + p0.valor));
  ok('"30 %" y "15.000.000" se leen como porcentaje y como valor', JSON.stringify(C.leerReparto('30 %')) === '{"tipo":"pct","valor":30}' && JSON.stringify(C.leerReparto('15.000.000')) === '{"tipo":"valor","valor":15000000}');
  tA.reparto = { tipo: 'pct', valor: 120 }; C.recalcular(e, cat);
  ok('No deja aprobar si las actividades suman más que su scope', C.validar(e).errores.some(x => x.includes('más que su presupuesto')));
  tA.reparto = { tipo: 'pct', valor: 40 }; C.recalcular(e, cat);
  let b = C.balance(cat, e);
  ok('El scope repartido 30 % al scope + 70 % a la actividad suelta queda al 100 %, sin excesos', cerca(b.scopes.get(s1.id).pct, 1, 1e-9) && !b.excedidos.length && b.scopes.get(s1.id).disponiblePct === 0);
  ok('El concepto usado al 100 % ya no se puede volver a asignar; a su scope le queda el resto', b.libre(p0.clave) === 0 && cerca(b.scopes.get(s2.id).disponiblePct, (1 - p0.valor / s2.presupuesto) * 100, 1e-6));
  tS.asignaciones.push({ tipo: 'scope', ref: s2.id, pct: 100 }); C.recalcular(e, cat);
  ok('Un porcentaje de un scope toma solo lo que le queda libre: pedir el 100 % con un concepto ya usado es exceso', C.balance(cat, e).excedidos.length > 0);
  tS.asignaciones.pop(); tS.asignaciones.push({ tipo: 'scope', ref: s2.id, pct: 100 - p0.valor / s2.presupuesto * 100 }); C.recalcular(e, cat);
  ok('Lo que le queda al scope se puede asignar completo sin exceso', !C.balance(cat, e).excedidos.length && cerca(C.balance(cat, e).scopes.get(s2.id).pct, 1, 1e-9));
  tS.asignaciones.pop(); C.recalcular(e, cat);
  ok('Asignado desde la cotización = suma de paquetes y actividades sueltas', cerca(b.usado, C.asignadoCotizacion(e), 1));
  ok('Al editar, lo propio no cuenta como ocupado', cerca(C.balance(cat, e, { tarea: 'S' }).scopes.get(s1.id).disponiblePct, 70, 1e-9));
  tF.asignaciones.push({ tipo: 'scope', ref: s1.id, pct: 10 });
  ok('Pasarse del 100 % de un scope se marca como exceso y no deja aprobar', C.balance(cat, e).excedidos.length > 0 && !C.validar(e, cat).ok);
  tF.asignaciones.pop();
  const libreAntes = C.balance(cat, e).disponibleTotalPct;
  tF.asignaciones.push({ tipo: 'valor', valor: cat.total * 0.05 }); C.recalcular(e, cat);
  const bV = C.balance(cat, e);
  ok('Un valor fijo toma de lo que está por asignar, sin tocar lo ya asignado', cerca(bV.disponibleTotalPct, libreAntes - 5, 1e-6) && cerca(bV.scopes.get(s1.id).pct, 1, 1e-9) && !bV.excedidos.length, num1(libreAntes) + ' % → ' + num1(bV.disponibleTotalPct) + ' % libre');
  tF.asignaciones.pop(); tF.asignaciones.push({ tipo: 'total', pct: 99 });
  ok('Un porcentaje del total mayor que lo que queda por asignar se marca como exceso', C.balance(cat, e).excedidos.length > 0);
  tF.asignaciones.pop(); C.recalcular(e, cat);

  /* 4. Valor Ganado sobre un caso pequeño calculado a mano */
  const chico = { modelo: 2, tareas: [T('P1', { nombre: 'Ingeniería', inicio: '2026-01-01', duracion: 10, presupuesto: 100, responsable: 'Ana' }), T('P2', { nombre: 'Fabricación', duracion: 20, predecesoras: [{ id: 'P1', demora: 0 }], presupuesto: 300, responsable: 'Luis' })] };
  const cr = C.nuevo('X', C.copia(chico));
  C.establecerLineaBase(cr, 'PM', '2025-12-20');
  C.agregarReporte(cr, { paquete_id: 'P1', fecha: '2026-01-10', avance: 1, costo_periodo: 120 });
  C.agregarReporte(cr, { paquete_id: 'P2', fecha: '2026-01-20', avance: 0.25, costo_periodo: 60 });
  C.agregarReporte(cr, { paquete_id: 'P2', fecha: '2026-01-15', avance: 0.1, costo_periodo: 30 });
  ok('Un reporte con fecha anterior recalcula los acumulados', C.reportesDe(cr, 'P2').map(x => x.costo_acumulado).join(',') === '30,90');
  const t = C.evaluar(cr, C.vigente(cr).estructura, '2026-01-20', cfg).total;
  ok('Valor planeado = 100 + 300 × 10 ÷ 20 = 250', cerca(t.pv, 250, 1e-9), fmt(t.pv, 2));
  ok('Valor ganado = 100 + 300 × 25 % = 175 · costo real = 210', cerca(t.ev, 175, 1e-9) && t.ac === 210);
  ok('Índices: costo 175 ÷ 210 = 0,83 (rojo) · plazo 175 ÷ 250 = 0,70', cerca(t.cpi, 175 / 210, 1e-9) && t.semCPI === 'rojo' && cerca(t.spi, 0.7, 1e-9));
  ok('Variaciones: costo −35, plazo −75 · costo al terminar 480, por terminar 270, variación al terminar −80', t.cv === -35 && t.sv === -75 && cerca(t.eac, 480, 1e-9) && cerca(t.etc, 270, 1e-9) && cerca(t.vac, -80, 1e-9));

  const crR = C.nuevo('R', C.copia(chico)); C.establecerLineaBase(crR, 'PM', '2025-12-20');
  C.agregarReporte(crR, { paquete_id: 'P1', fecha: '2026-01-05', avance: 0.5, costo_periodo: 1, inicio_real: '2026-01-03' });
  C.agregarReporte(crR, { paquete_id: 'P1', fecha: '2026-01-12', avance: 1, costo_periodo: 1, fin_real: '2026-01-11' });
  const rl = f => JSON.stringify(C.realesEn(crR, 'P1', C.dia(f)));
  ok('Inicio y fin reales: en curso al 5 de enero y terminada al 12', rl('2026-01-05') === '{"inicio":"2026-01-03","fin":null}' && rl('2026-01-12') === '{"inicio":"2026-01-03","fin":"2026-01-11"}', rl('2026-01-12'));
  ok('No acepta un fin real anterior al inicio real', intenta(() => C.agregarReporte(crR, { paquete_id: 'P2', fecha: '2026-01-12', avance: 1, inicio_real: '2026-01-10', fin_real: '2026-01-02' })) !== null);

  /* 5. Control de cambios */
  C.iniciarPropuesta(cr);
  cr.trabajo.tareas[1].duracion = 30;
  ok('Editar la propuesta no cambia la línea base vigente', C.vigente(cr).estructura.tareas[1].duracion === 20);
  const dif = C.diferencias(C.vigente(cr).estructura, cr.trabajo);
  ok('Detecta fin y duración cambiados con lo original y lo propuesto', dif.length === 1 && dif[0].campos.map(c => c.campo).join(',') === 'Fecha de fin,Duración (días)', dif[0].campos.map(c => `${c.campo}: ${c.antes} → ${c.despues}`).join(' · '));
  ok('Pide motivo', intenta(() => C.enviarSolicitud(cr, { solicitante: 'PM', motivo: ' ' })) !== null);
  const sol = C.enviarSolicitud(cr, { solicitante: 'PM', motivo: 'Demora del proveedor' });
  ok('No deja abrir otra propuesta con una pendiente', intenta(() => C.iniciarPropuesta(cr)) !== null);
  C.decidir(cr, sol.id, true, { quien: 'Gerente' });
  ok('Al aprobar se crea la versión 2 y la 1 queda igual', cr.lineas_base.length === 2 && C.version(cr, 1).estructura.tareas[1].duracion === 20 && C.vigente(cr).estructura.tareas[1].duracion === 30);
  C.iniciarPropuesta(cr); cr.trabajo.tareas[0].responsable = 'Otra';
  const s2b = C.enviarSolicitud(cr, { solicitante: 'PM', motivo: 'x' }); C.decidir(cr, s2b.id, false, { quien: 'G', comentario: 'No' });
  ok('Al rechazar no se crea versión', cr.lineas_base.length === 2);

  /* 6. Ejemplo de Pendry y conexión con el resumen */
  /* 6b. Cronograma de Microsoft Project (Residence Washington 67) con calendario laborable */
  const wa = C.cronogramaWashington(ctx, 'W67'), pw = C.programar(wa.trabajo);
  const espW = { W5: ['2026-07-20', '2026-08-21'], W8: ['2026-09-14', '2026-12-11'], W10: ['2026-06-09', '2026-12-11'], W12: ['2027-01-25', '2027-03-05'], W16: ['2027-03-08', '2027-03-11'], W25: ['2027-04-23', '2027-05-06'] };
  ok('Washington 67: las fechas coinciden con Microsoft Project (días laborables)', Object.entries(espW).every(([k, [i, f]]) => pw.get(k).inicio === i && pw.get(k).fin === f), Object.keys(espW).length + ' actividades revisadas');
  ok('Washington 67: la duración de los scopes se cuenta en días laborables (105, 194, 34)', C.duracionSegun(wa.trabajo, pw.get('W4').inicio, pw.get('W4').fin) === 105 && C.duracionSegun(wa.trabajo, pw.get('W9').inicio, pw.get('W9').fin) === 194 && C.duracionSegun(wa.trabajo, pw.get('W15').inicio, pw.get('W15').fin) === 34);

  const ej = C.ejemplo(ctx, '492');
  const eVig = C.vigente(ej).estructura;
  ok('Ejemplo Pendry: un scope por cada ítem de la cotización, con sus actividades', eVig.tareas.filter(x => x.fase).length === cat.scopes.length && C.paquetes(eVig).length === 30, eVig.tareas.filter(x => x.fase).length + ' scopes · ' + C.paquetes(eVig).length + ' actividades');
  const nuevoCr = C.desdeCotizacion(ctx, '492'), fasesN = nuevoCr.trabajo.tareas.filter(x => x.fase);
  ok('Cronograma nuevo: trae los 6 scopes de la cotización con el 100 % de su costo', fasesN.length === 6 && fasesN.every((t, i) => t.nombre === cat.scopes[i].nombre && cerca(t.presupuesto, cat.scopes[i].presupuesto, 0.5)) && !nuevoCr.trabajo.tareas.some(x => !x.fase), fasesN.map(t => t.nombre.slice(0, 18)).join(' · '));
  ok('Ejemplo Pendry: todo el presupuesto aprobado queda en los paquetes y repartido en actividades, sin excesos', cerca(C.asignadoCotizacion(eVig), cat.total, 5) && cerca(C.totales(eVig).presupuesto, cat.total, 15) && !C.balance(cat, eVig).excedidos.length && C.validar(eVig, cat).ok, fmt(C.totales(eVig).presupuesto) + ' de ' + fmt(cat.total));
  ok('Ejemplo Pendry: 2 versiones, 1 solicitud pendiente y reportes', ej.lineas_base.length === 2 && C.pendiente(ej) && ej.reportes.length > 20, ej.reportes.length + ' reportes');
  const evP = C.evaluar(ej, eVig, ctx.corte, cfg), ap = C.aplicarAEvaluacion(r492, evP, ej);
  ok('El resumen toma los índices del cronograma', ap.total.cpi === evP.total.cpi && ap.fuenteEVM === 'cronograma', 'costo ' + fmt(evP.total.cpi, 2) + ' · plazo ' + fmt(evP.total.spi, 2));
  ok('Margen proyectado = precio − costo al terminar + efecto del dólar', cerca(ap.total.margenProy, r492.total.precioCop - evP.total.eac + r492.total.efecto + r492.total.efectoEstimado, 1e-6));
  const cv = C.curva(ej, eVig, cfg, ctx.corte), ult = cv.filter(p => p.ev != null).slice(-1)[0];
  ok('La curva S cierra en la fecha de corte con los mismos valores y termina en el presupuesto', ult.fecha === ctx.corte && cerca(ult.ev, evP.total.ev, 1e-6) && cerca(cv[cv.length - 1].pv, evP.total.bac, 1e-6));

  const fallas = res.filter(x => !x.ok).length;
  const filas = res.map(x => `<tr class="${x.ok ? 'ok' : 'mal'}"><td>${x.ok ? '✓' : '✗'}</td><td>${x.nombre}</td><td>${x.detalle}</td></tr>`).join('');
  const tabla = evP.scopes.map(s => `<tr><td>${s.nombre}</td><td>${fmt(s.bac / 1e6, 1)}</td><td>${fmt(s.pv / 1e6, 1)}</td><td>${fmt(s.ev / 1e6, 1)}</td><td>${fmt(s.ac / 1e6, 1)}</td><td>${fmt(s.cpi, 2)} ${s.semCPI}</td><td>${fmt(s.spi, 2)} ${s.semSPI}</td></tr>`).join('');
  const div = document.createElement('div');
  div.innerHTML = `<h1>Pruebas del cronograma: ${res.length - fallas} de ${res.length} correctas</h1><table>${filas}</table>
    <h2>Pendry con cronograma (millones de pesos, por scope)</h2><table><tr><th>Scope</th><th>Presupuesto</th><th>Valor planeado</th><th>Valor ganado</th><th>Costo real</th><th>Índice de costo</th><th>Índice de plazo</th></tr>${tabla}</table>`;
  document.getElementById('salida').prepend(div);
  window.__PRUEBAS_CRONO = { total: res.length, fallas, res };
})();
