/* =====================================================================================
   CRONOGRAMA Y VALOR GANADO · funciones puras, no tocan la pantalla.
   Modelo inspirado en Microsoft Project: una lista de fases y actividades, con duración y predecesoras.
   La estructura del cronograma es libre; el presupuesto de cada actividad se asigna desde la cotización.

   Cronograma de un proyecto:
   {
     proyecto_id, creado, modo: 'borrador' | 'vigente' | 'propuesta',
     trabajo: estructura | null,       // borrador antes de la línea base, o propuesta de cambio en edición
     lineas_base: [ { version, fecha, aprobado_por, motivo, solicitud_id, estructura } ],   // nunca se modifican
     reportes:    [ { id, paquete_id (id de la actividad), fecha, avance, costo_periodo, costo_acumulado, observaciones, evidencias, reportado_por } ],
     solicitudes: [ { id, fecha, solicitante, motivo, estado, cambios, estructura, base_version, fecha_decision, decidido_por, comentario, version_resultante } ]
   }
   estructura = { modelo: 2, tareas: [ tarea ] }   (el orden de la lista es el orden en pantalla)
   tarea = { id, nombre, fase (true = fase que agrupa), nivel (0 o 1: 1 = dentro de la fase de arriba), responsable,
             duracion (días calendario, 0 = hito), inicio (solo si no tiene predecesoras),
             predecesoras: [ { id, tipo, demora } ]  como en Microsoft Project. tipo: 'FC' fin a comienzo (por defecto), 'CC' comienzo a comienzo,
                                'FF' fin a fin, 'CF' comienzo a fin. demora en días: positiva = espera, negativa = adelanto,
             asignaciones: [ asignación ], presupuesto (suma de las asignaciones, se guarda calculado) }
   asignación = { tipo: 'scope', ref: id del scope de la cotización, pct }
              | { tipo: 'concepto', ref: clave del concepto, pct }
              | { tipo: 'total', pct }            (porcentaje del presupuesto total del proyecto)
              | { tipo: 'valor', valor }          (valor fijo; consume el presupuesto total en proporción)
   ===================================================================================== */
(function (global) {
  'use strict';
  const DIA = 864e5;
  const dia = s => (s ? Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') : null);
  const aTexto = t => new Date(t).toISOString().slice(0, 10);
  const sumarDias = (f, n) => aTexto(dia(f) + n * DIA);
  const duracion = (inicio, fin) => (inicio && fin ? Math.round((dia(fin) - dia(inicio)) / DIA) + 1 : null);
  /* Calendario laborable (lunes a viernes), como el calendario estándar de Microsoft Project */
  const esLaborable = f => { const d = new Date(dia(f)).getUTCDay(); return d !== 0 && d !== 6; };
  const aLaborable = f => { let x = f; while (x && !esLaborable(x)) x = sumarDias(x, 1); return x; };
  const sumarLaborables = (f, n) => { let x = f, k = Math.abs(n), paso = n >= 0 ? 1 : -1; while (k > 0) { x = sumarDias(x, paso); if (esLaborable(x)) k--; } return x; };
  const duracionLaborable = (inicio, fin) => { if (!inicio || !fin) return null; let n = 0; for (let t = dia(inicio); t <= dia(fin); t += DIA) if (esLaborable(aTexto(t))) n++; return n; };
  const esLab = e => !!(e && e.calendario === 'laborable');
  /* Suma días y cuenta duraciones según el calendario del cronograma */
  const sumarSegun = (e, f, n) => (esLab(e) ? sumarLaborables(f, n) : sumarDias(f, n));
  const duracionSegun = (e, inicio, fin) => (esLab(e) ? duracionLaborable(inicio, fin) : duracion(inicio, fin));
  const sum = (arr, f) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
  const div = (a, b) => (b ? a / b : null);
  const copia = o => JSON.parse(JSON.stringify(o));
  const pesos = v => Math.round(Math.abs(v)).toLocaleString('es-CO');
  let cont = 0;
  const nuevoId = p => p + '-' + Date.now().toString(36) + '-' + (++cont).toString(36);
  const EPS = 1e-6;

  /* ---------- la cotización como fuente de presupuesto ---------- */
  const NOMBRE_SECCION = { materials: 'Materiales', engineering: 'Ingeniería y diseño', fabrication: 'Procesos de fabricación', packing: 'Empaque', transportation: 'Transporte', installation: 'Instalación y mano de obra', other: 'Otros costos y permisos' };
  const SUELTOS = '__sueltos';
  /* Scopes de la cotización ganada: uno por scope group, más uno con los ítems que no tienen scope group */
  function scopesCotizacion(ctx, pid) {
    pid = String(pid);
    const version = [...(ctx.idx.versiones.get(pid) || [])].filter(v => v.estado === 'Aprobada').sort((a, b) => dia(b.fecha_aprobacion) - dia(a.fecha_aprobacion))[0];
    const items = version ? (ctx.idx.items.get(version.id) || []) : [];
    const sgs = ctx.idx.sg.get(pid) || [];
    const grupos = sgs.map(s => ({ id: s.id, nombre: s.nombre, items: items.filter(i => i.scope_group_id === s.id) })).filter(g => g.items.length);
    const sueltos = items.filter(i => !i.scope_group_id || !sgs.some(s => s.id === i.scope_group_id));
    if (sueltos.length) grupos.push({ id: SUELTOS, nombre: sueltos.map(i => i.descripcion).join(' / ').slice(0, 70), items: sueltos });
    for (const g of grupos) g.presupuesto = sum(g.items, i => i.costo_cop);
    return grupos;
  }
  /* Conceptos de un scope: cada material cotizado por separado y las demás secciones completas. Suman el costo del scope. */
  function partidasCotizacion(ctx, pid, origen) {
    const g = scopesCotizacion(ctx, pid).find(x => x.id === origen);
    if (!g) return [];
    const out = [], varios = g.items.length > 1;
    for (const it of g.items) {
      const pre = varios ? '#' + it.numero + ' · ' : '';
      const secs = ctx.idx.secciones.get(it.id) || [];
      if (!secs.length) out.push({ clave: 'I:' + it.id, seccion: 'other', item: it.numero, nombre: pre + it.descripcion, valor: Number(it.costo_cop) || 0 });
      for (const s of secs) {
        const v = Number(s.costo_cop) || 0;
        if (!v) continue;   /* una sección en cero no es un concepto para asignar */
        /* cada línea del detalle es un concepto; las secciones sin detalle van como un solo concepto */
        const mats = (ctx.idx.materiales.get(it.id) || []).filter(m => (m.seccion || 'materials') === s.seccion);
        if (s.seccion === 'materials' || mats.length) {
          let suma = 0;
          for (const m of mats) { const x = Number(m.parcial_cop) || 0; suma += x; out.push({ clave: 'M:' + m.id, seccion: s.seccion, item: it.numero, nombre: pre + m.nombre, valor: x }); }
          if (!mats.length || Math.abs(v - suma) > 0.5) out.push({ clave: 'S:' + it.id + ':' + s.seccion, seccion: s.seccion, item: it.numero, nombre: pre + (mats.length ? (s.seccion === 'materials' ? 'Otros materiales del ítem' : 'Otros conceptos de la sección') : (NOMBRE_SECCION[s.seccion] || s.seccion)), valor: v - suma });
        } else out.push({ clave: 'S:' + it.id + ':' + s.seccion, seccion: s.seccion, item: it.numero, nombre: pre + (NOMBRE_SECCION[s.seccion] || s.seccion), valor: v });
      }
    }
    return out;
  }
  /* Catálogo de la cotización: total, scopes y conceptos, listo para asignar */
  function catalogo(ctx, pid) {
    const scopes = scopesCotizacion(ctx, pid).map(g => ({ id: g.id, nombre: g.nombre, presupuesto: g.presupuesto, partidas: partidasCotizacion(ctx, pid, g.id) }));
    const partida = new Map(); for (const s of scopes) for (const p of s.partidas) partida.set(p.clave, { ...p, scope: s.id, scopeNombre: s.nombre });
    return { total: sum(scopes, s => s.presupuesto), scopes, scope: new Map(scopes.map(s => [s.id, s])), partida };
  }
  /* Valor en pesos de una asignación */
  function valorAsignacion(cat, a) {
    if (a.tipo === 'valor') return Number(a.valor) || 0;
    const f = (Number(a.pct) || 0) / 100;
    if (a.tipo === 'total') return f * cat.total;
    if (a.tipo === 'scope') { const s = cat.scope.get(a.ref); return s ? f * s.presupuesto : 0; }
    if (a.tipo === 'concepto') { const p = cat.partida.get(a.ref); return p ? f * p.valor : 0; }
    return 0;
  }
  function textoAsignacion(cat, a) {
    const pct = a.pct != null ? ' ' + String(Math.round(a.pct * 10) / 10).replace('.', ',') + ' %' : '';
    if (a.tipo === 'valor') return 'Valor fijo';
    if (a.tipo === 'total') return 'Total del proyecto' + pct;
    if (a.tipo === 'scope') { const s = cat && cat.scope.get(a.ref); return (s ? s.nombre : 'Scope') + pct; }
    const p = cat && cat.partida.get(a.ref); return (p ? p.scopeNombre + ': ' + p.nombre : 'Concepto') + (a.pct < 100 ? pct : '');
  }
  /* Qué fracción de cada concepto está usada.
     Un scope se reparte entre sus conceptos en proporción. Un porcentaje del total o un valor fijo toman de lo que
     todavía está libre (lo "por asignar"), repartido en proporción entre los conceptos con saldo. */
  function consumo(cat, e, excluir) {
    const u = new Map([...cat.partida.keys()].map(k => [k, 0]));
    let demanda = 0; const demScope = new Map();
    /* toma "d" pesos de lo libre de una lista de conceptos, en proporción a lo que le queda a cada uno */
    const tomar = (claves, d, base) => {
      const libres = claves.map(k => [k, Math.max(0, 1 - u.get(k))]), F = sum(libres, ([k, l]) => l * cat.partida.get(k).valor);
      if (F > 0) { const r = d / F; for (const [k, l] of libres) if (l > 0) u.set(k, u.get(k) + l * r); }
      else for (const k of claves) u.set(k, u.get(k) + d / (base || 1));
    };
    for (const t of receptores(e)) {
      for (const a of t.asignaciones || []) {
        /* excluir = { tarea } quita todo lo de esa actividad; { tarea, asignacion } quita solo esa asignación (null = ninguna) */
        if (excluir && excluir.tarea === t.id && ('asignacion' in excluir ? excluir.asignacion === a : true)) continue;
        const f = (Number(a.pct) || 0) / 100;
        if (a.tipo === 'concepto' && u.has(a.ref)) u.set(a.ref, u.get(a.ref) + f);
        else if (a.tipo === 'scope') { const s = cat.scope.get(a.ref); if (s) demScope.set(s.id, (demScope.get(s.id) || 0) + f * s.presupuesto); }
        else if (a.tipo === 'total') demanda += f * cat.total;
        else if (a.tipo === 'valor') demanda += Number(a.valor) || 0;
      }
    }
    /* un porcentaje de un scope toma de lo libre de ese scope; un porcentaje del total o un valor, de lo libre de todo el proyecto */
    for (const [id, d] of demScope) { const s = cat.scope.get(id); tomar(s.partidas.map(p => p.clave), d, s.presupuesto); }
    if (demanda > 0) tomar([...u.keys()], demanda, cat.total);
    return u;
  }
  /* Resumen de lo asignado: por concepto, por scope y en total */
  function balance(cat, e, excluir) {
    const u = consumo(cat, e, excluir);
    const libre = k => Math.max(0, 1 - (u.get(k) || 0));
    const scopes = cat.scopes.map(s => {
      const usado = sum(s.partidas, p => Math.min(1, u.get(p.clave)) * p.valor);
      return { id: s.id, usado, pct: div(usado, s.presupuesto), disponiblePct: s.presupuesto ? sum(s.partidas, p => libre(p.clave) * p.valor) / s.presupuesto * 100 : 0, excedido: s.partidas.some(p => u.get(p.clave) > 1 + EPS) };
    });
    const usado = sum([...cat.partida.values()], p => Math.min(1, u.get(p.clave)) * p.valor);
    const excedidos = [...cat.partida.values()].filter(p => u.get(p.clave) > 1 + EPS);
    return { uso: u, libre, scopes: new Map(scopes.map(s => [s.id, s])), usado, pct: div(usado, cat.total), disponibleTotalPct: cat.total ? sum([...cat.partida.values()], p => libre(p.clave) * p.valor) / cat.total * 100 : 0, excedidos };
  }
  /* Quién recibe presupuesto de la cotización: los paquetes y las actividades sueltas (fuera de un scope) */
  function receptores(e) { if (!e || !e.tareas) return []; const { padre } = fases(e); return e.tareas.filter(t => t.fase || !padre.get(t.id)); }
  /* Recalcula los presupuestos guardados: el scope suma sus asignaciones de la cotización y cada actividad del scope
     recibe su parte (porcentaje del scope o valor). Las actividades sueltas suman sus propias asignaciones. */
  function recalcular(e, cat) {
    const { padre, grupos } = fases(e), byId = new Map(e.tareas.map(t => [t.id, t]));
    for (const t of e.tareas) if (t.fase || !padre.get(t.id)) t.presupuesto = Math.round(sum(t.asignaciones || [], a => valorAsignacion(cat, a)));
    for (const t of e.tareas) if (!t.fase && !t.grupo && padre.get(t.id)) t.presupuesto = valorReparto(t, byId.get(padre.get(t.id)), cat);
    /* la fila resumen suma el presupuesto de sus actividades */
    for (const [g, ids] of grupos) byId.get(g).presupuesto = Math.round(sum(ids, id => Number(byId.get(id).presupuesto) || 0));
    return e;
  }
  /* Desglose de un scope del cronograma: valor que recibe de cada concepto de la cotización */
  function partidasDeScope(cat, fase) {
    const m = new Map(); if (!cat || !fase) return m;
    for (const a of fase.asignaciones || []) {
      const f = (Number(a.pct) || 0) / 100;
      if (a.tipo === 'scope') { const s = cat.scope.get(a.ref); if (s) for (const p of s.partidas) m.set(p.clave, (m.get(p.clave) || 0) + p.valor * f); }
      else if (a.tipo === 'concepto') { const p = cat.partida.get(a.ref); if (p) m.set(p.clave, (m.get(p.clave) || 0) + p.valor * f); }
    }
    return m;
  }
  /* Parte del scope que recibe una actividad: reparto = { tipo: 'pct', valor } (porcentaje de todo el scope),
     { tipo: 'valor', valor } (pesos) o { tipo: 'conceptos', items: { clave: porcentaje } } (porcentaje de cada concepto del desglose) */
  function valorReparto(t, paquete, cat) {
    const r = t.reparto; if (!r || !paquete) return 0;
    if (r.tipo === 'conceptos') { const m = partidasDeScope(cat, paquete); return Math.round(Object.entries(r.items || {}).reduce((a, [k, p]) => a + (m.get(k) || 0) * (Number(p) || 0) / 100, 0)); }
    return Math.round(r.tipo === 'pct' ? (Number(paquete.presupuesto) || 0) * (Number(r.valor) || 0) / 100 : Number(r.valor) || 0);
  }
  const textoReparto = r => (!r ? '' : r.tipo === 'conceptos' ? 'Por concepto' : r.tipo === 'pct' ? String(Math.round(r.valor * 100) / 100).replace('.', ',') + ' %' : Math.round(r.valor).toLocaleString('es-CO'));
  /* Lee lo que se escribe en la celda de presupuesto de una actividad: "30 %" o "30%" = porcentaje del scope; "15.000.000" = valor */
  function leerReparto(texto) {
    const s = String(texto || '').trim(); if (!s) return null;
    if (s.includes('%')) { const n = Number(s.replace('%', '').replace(/\s/g, '').replace(',', '.')); return n > 0 ? { tipo: 'pct', valor: n } : null; }
    const n = Number(s.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')); if (!(n > 0)) return null;
    return n <= 100 ? { tipo: 'pct', valor: n } : { tipo: 'valor', valor: n };   /* un número de 100 o menos sin %, se toma como porcentaje */
  }
  /* Cómo va el reparto de cada scope entre sus actividades */
  function repartos(e) {
    const { hijos } = fases(e), byId = new Map(e.tareas.map(t => [t.id, t])), m = new Map();
    for (const t of e.tareas) if (t.fase) { const hs = (hijos.get(t.id) || []).map(h => byId.get(h)), dist = sum(hs, h => h.presupuesto); m.set(t.id, { presupuesto: Number(t.presupuesto) || 0, distribuido: dist, porDistribuir: (Number(t.presupuesto) || 0) - dist, actividades: hs.length }); }
    return m;
  }
  /* Presupuesto que ya salió de la cotización (paquetes + actividades sueltas) */
  const asignadoCotizacion = e => sum(receptores(e), t => t.presupuesto);

  /* ---------- estructura y programación ---------- */
  function nuevaTarea(op = {}) { return { id: nuevoId(op.fase ? 'F' : 'T'), nombre: op.nombre || '', fase: !!op.fase, nivel: op.fase ? 0 : (op.nivel || 0), responsable: op.responsable || '', duracion: op.duracion ?? null, inicio: op.inicio || null, predecesoras: op.predecesoras || [], asignaciones: op.asignaciones || [], reparto: op.reparto || null, presupuesto: op.presupuesto || 0 }; }
  function nuevo(pid, estructura) {
    return { proyecto_id: String(pid), creado: aTexto(Date.now()), modo: 'borrador', trabajo: estructura || { modelo: 2, tareas: [] }, lineas_base: [], reportes: [], solicitudes: [] };
  }
  const esModelo2 = cr => { const e = cr && (cr.trabajo || (cr.lineas_base && cr.lineas_base.length && cr.lineas_base[cr.lineas_base.length - 1].estructura)); return !!(e && Array.isArray(e.tareas)); };
  /* Jerarquía como en Microsoft Project. nivel 0 = fuera de un scope; 1, 2, 3… = sangría dentro del scope de arriba.
     Una fila es resumen (grupo) cuando la fila siguiente tiene más sangría: toma las fechas y el presupuesto de sus actividades.
     padre: scope de cada fila · hijos: actividades (sin resúmenes) de cada scope ·
     grupos: actividades que cuelgan de cada resumen · arriba: resumen o scope inmediatamente encima */
  function fases(e) {
    const padre = new Map(), hijos = new Map(), grupos = new Map(), arriba = new Map(), ts = e.tareas, pila = []; let f = null;
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      if (t.fase) { f = t; hijos.set(t.id, []); padre.set(t.id, null); arriba.set(t.id, null); pila.length = 0; if (t.grupo) delete t.grupo; continue; }
      const nv = Math.round(Number(t.nivel) || 0);
      if (!f || nv <= 0) { padre.set(t.id, null); arriba.set(t.id, null); if (t.nivel !== 0) t.nivel = 0; if (t.grupo) delete t.grupo; pila.length = 0; continue; }
      const prev = ts[i - 1], tope = prev && !prev.fase ? (Number(prev.nivel) || 0) + 1 : 1;
      t.nivel = Math.max(1, Math.min(nv, tope));
      while (pila.length && pila[pila.length - 1].nivel >= t.nivel) pila.pop();
      padre.set(t.id, f.id); arriba.set(t.id, pila.length ? pila[pila.length - 1].id : f.id);
      const sig = ts[i + 1];
      if (sig && !sig.fase && (Number(sig.nivel) || 0) > t.nivel) { t.grupo = true; grupos.set(t.id, []); pila.push({ id: t.id, nivel: t.nivel }); }
      else { if (t.grupo) delete t.grupo; hijos.get(f.id).push(t.id); for (const g of pila) grupos.get(g.id).push(t.id); }
    }
    return { padre, hijos, grupos, arriba };
  }
  /* Calcula inicio y fin de todas las tareas, como Microsoft Project: duración + predecesoras (fin a comienzo con demora).
     Una tarea sin predecesoras usa su fecha de inicio. Las fases van del primer inicio al último fin de sus actividades. */
  function programar(e) {
    const byId = new Map(e.tareas.map(t => [t.id, t])), { hijos, grupos, arriba } = fases(e), res = new Map(), ciclos = new Set();
    /* como en Microsoft Project, una actividad no puede depender del grupo que la contiene */
    const ancestro = (id, a) => { for (let x = arriba.get(id); x; x = arriba.get(x)) if (x === a) return true; return false; };
    const S = (f, n) => sumarSegun(e, f, n), A = f => (esLab(e) ? aLaborable(f) : f);
    function calc(id, pila) {
      if (res.has(id)) return res.get(id);
      if (pila.has(id)) { for (const x of pila) ciclos.add(x); return { inicio: null, fin: null }; }
      pila.add(id);
      const t = byId.get(id); let r = { inicio: null, fin: null };
      if (t.fase || t.grupo) {   /* scope o resumen: del primer inicio al último fin de sus actividades */
        const hs = ((t.fase ? hijos : grupos).get(id) || []).map(h => calc(h, pila)).filter(x => x.inicio && x.fin);
        if (hs.length) r = { inicio: hs.map(x => x.inicio).sort()[0], fin: hs.map(x => x.fin).sort().slice(-1)[0] };
      } else {
        let ini = null, falta = false;
        const vale = p => byId.has(p.id) && p.id !== id && !ancestro(id, p.id);
        /* las dependencias de un grupo también mueven a sus actividades (como en Microsoft Project) */
        const preds = (t.predecesoras || []).filter(vale); let iniGrupo = null;
        for (let x = arriba.get(id); x; x = arriba.get(x)) { const g = byId.get(x); if (!g || !g.grupo) continue; preds.push(...(g.predecesoras || []).filter(vale)); if (!iniGrupo && g.inicio) iniGrupo = g.inicio; }
        const d = t.duracion === '' || t.duracion == null ? null : Math.max(0, Math.round(Number(t.duracion)));
        /* con varias predecesoras manda la que exige el inicio más tarde */
        if (preds.length) for (const p of preds) {
          const q = calc(p.id, pila), tipo = p.tipo || 'FC', dem = Number(p.demora) || 0;
          const atrasFin = d == null ? null : d === 0 ? 0 : d - 1;   /* días entre el inicio y el fin de esta actividad */
          let c = null;
          if (tipo === 'FC' && q.fin) c = S(q.fin, (q.fin === q.inicio && Number(byId.get(p.id).duracion) === 0 ? 0 : 1) + dem);
          else if (tipo === 'CC' && q.inicio) c = S(q.inicio, dem);
          else if (tipo === 'FF' && q.fin && atrasFin != null) c = S(q.fin, dem - atrasFin);
          else if (tipo === 'CF' && q.inicio && atrasFin != null) c = S(q.inicio, dem - 1 - atrasFin);
          if (!c) { falta = true; break; }
          if (!ini || c > ini) ini = c;
        }
        else ini = t.inicio || iniGrupo || null;
        if (ini && !falta) { ini = A(ini); r = { inicio: ini, fin: d == null ? null : d === 0 ? ini : S(ini, d - 1) }; }   /* sin duración: queda el inicio, falta el fin */
      }
      pila.delete(id); res.set(id, r); return r;
    }
    for (const t of e.tareas) calc(t.id, new Set());
    for (const id of ciclos) res.set(id, { inicio: null, fin: null, ciclo: true });
    return res;
  }
  const actividadesRaw = e => (e && e.tareas ? (fases(e), e.tareas.filter(t => !t.fase && !t.grupo)) : []);
  /* Actividades con sus fechas calculadas y la fase a la que pertenecen */
  function paquetes(e) {
    if (!e || !e.tareas) return [];
    const prog = programar(e), { padre } = fases(e), byId = new Map(e.tareas.map(t => [t.id, t]));
    return actividadesRaw(e).map(t => { const f = padre.get(t.id) ? byId.get(padre.get(t.id)) : null; const p = prog.get(t.id) || {}; return { ...t, inicio_plan: (t.predecesoras || []).length ? null : t.inicio || null, inicio: p.inicio, fin: p.fin, ciclo: !!p.ciclo, scope_id: f ? f.id : '__sin', scope_nombre: f ? f.nombre : 'Sin scope' }; });
  }
  function totales(e) {
    const ps = paquetes(e);
    const ini = ps.map(p => dia(p.inicio)).filter(Boolean), fin = ps.map(p => dia(p.fin)).filter(Boolean);
    return { presupuesto: sum(ps, p => p.presupuesto), asignado: asignadoCotizacion(e), paquetes: ps.length, actividades: ps.length, fases: e && e.tareas ? e.tareas.filter(t => t.fase).length : 0, grupos: e && e.tareas ? e.tareas.filter(t => t.fase).length : 0, inicio: ini.length ? aTexto(Math.min(...ini)) : null, fin: fin.length ? aTexto(Math.max(...fin)) : null };
  }
  /* Predecesoras escritas como en Project: números de fila separados por coma, con demora opcional ("2, 4+5") */
  /* Predecesoras escritas como en Microsoft Project en español: número de fila, tipo y espera o adelanto.
     "2" = fin a comienzo de la fila 2 · "3CC" · "4FF+2" · "5FC-3" · también acepta los códigos en inglés FS, SS, FF y SF */
  const TIPO_INGLES = { FS: 'FC', SS: 'CC', FF: 'FF', SF: 'CF' };
  const NOMBRE_TIPO = { FC: 'fin a comienzo', CC: 'comienzo a comienzo', FF: 'fin a fin', CF: 'comienzo a fin' };
  function leerPredecesoras(e, texto, propia) {
    const out = [];
    for (const parte of String(texto || '').split(/[;,]/).map(s => s.trim().toUpperCase().replace(/\s+/g, '')).filter(Boolean)) {
      const m = parte.match(/^(\d+)(FC|CC|FF|CF|FS|SS|SF)?(?:([+-])(\d+)(?:D|DIAS|DÍAS)?)?$/); if (!m) continue;
      const t = e.tareas[Number(m[1]) - 1]; if (!t || t.id === propia || t.fase) continue;
      const tipo = m[2] ? (TIPO_INGLES[m[2]] || m[2]) : 'FC';
      if (!out.some(x => x.id === t.id)) out.push({ id: t.id, tipo, demora: m[3] ? (m[3] === '-' ? -1 : 1) * Number(m[4]) : 0 });
    }
    return out;
  }
  function textoPredecesoras(e, preds) { return (preds || []).map(p => { const i = e.tareas.findIndex(t => t.id === p.id); if (i < 0) return null; const tipo = p.tipo || 'FC'; return (i + 1) + (tipo !== 'FC' || p.demora ? tipo : '') + (p.demora ? (p.demora > 0 ? '+' : '') + p.demora : ''); }).filter(Boolean).join(', '); }

  const vigente = cr => (cr && cr.lineas_base.length ? cr.lineas_base[cr.lineas_base.length - 1] : null);
  const version = (cr, n) => (cr ? cr.lineas_base.find(l => l.version === n) || null : null);
  const visible = cr => (!cr ? null : cr.modo === 'vigente' ? cr.trabajo || vigente(cr).estructura : cr.trabajo);
  const editable = cr => !!cr && (cr.modo === 'borrador' || cr.modo === 'propuesta' || (cr.modo === 'vigente' && !!cr.trabajo));
  const pendiente = cr => (cr ? cr.solicitudes.find(s => s.estado === 'pendiente') || null : null);

  /* Revisa que la estructura sirva como línea base. cat = catálogo de la cotización (opcional) */
  function validar(e, cat) {
    const errores = [], avisos = [];
    const acts = paquetes(e);
    if (!acts.length) errores.push('El cronograma no tiene actividades.');
    for (const p of acts) {
      const n = `"${p.nombre || 'sin nombre'}"`;
      if (!String(p.nombre || '').trim()) errores.push('Hay una actividad sin nombre.');
      if (p.ciclo) errores.push(`La actividad ${n} tiene predecesoras en círculo (una depende de otra que depende de ella).`);
      else if (!p.inicio) errores.push(`La actividad ${n} no tiene fecha de inicio.`);
      else if (!p.fin) errores.push(`La actividad ${n} no tiene duración.`);
      if (!(Number(p.presupuesto) > 0) && Number(p.duracion) !== 0) avisos.push(p.scope_id !== "__sin" ? `La actividad ${n} no tiene parte del presupuesto de su scope.` : `La actividad ${n} no tiene presupuesto asignado.`);
    }
    if (e && e.tareas) {
      const { hijos } = fases(e), rep = repartos(e);
      for (const t of e.tareas) if (t.fase) {
        const x = rep.get(t.id), n = `"${t.nombre}"`;
        if (!(hijos.get(t.id) || []).length) avisos.push(`El scope ${n} no tiene actividades.`);
        if (!(t.asignaciones || []).length) avisos.push(`El scope ${n} no tiene presupuesto de la cotización.`);
        if (x.porDistribuir < -(x.actividades + 1)) errores.push(`Las actividades del scope ${n} suman ${pesos(x.porDistribuir)} pesos más que su presupuesto.`);
        else if (x.porDistribuir > x.actividades + 1 && x.actividades) avisos.push(`Al scope ${n} le faltan ${pesos(x.porDistribuir)} pesos por repartir entre sus actividades.`);
      }
    }
    if (cat && e) {
      const b = balance(cat, e);
      for (const p of b.excedidos.slice(0, 5)) errores.push(`"${p.nombre}" (${p.scopeNombre}) está asignado más del 100 %.`);
      const dif = asignadoCotizacion(e) - cat.total;
      if (Math.abs(dif) > 1) avisos.push(dif < 0 ? `Faltan ${pesos(dif)} pesos del presupuesto aprobado por asignar a scopes o actividades.` : `Lo asignado suma ${pesos(dif)} pesos más que el presupuesto aprobado.`);
    }
    return { errores: [...new Set(errores)], avisos: [...new Set(avisos)], ok: !errores.length };
  }

  /* ---------- línea base y control de cambios ---------- */
  function establecerLineaBase(cr, quien, fecha, cat) {
    const v = validar(cr.trabajo, cat);
    if (!v.ok) throw new Error(v.errores[0]);
    cr.lineas_base.push({ version: 1, fecha: fecha || aTexto(Date.now()), aprobado_por: quien || '', motivo: 'Línea base inicial', solicitud_id: null, estructura: copia(cr.trabajo) });
    cr.modo = 'vigente';   /* como en Microsoft Project: la línea base queda guardada y el cronograma se sigue ajustando */
    return cr;
  }
  /* Cronogramas guardados antes de este cambio: si ya tienen línea base y no tienen copia de trabajo, se crea una igual a la línea base */
  function asegurarTrabajo(cr) { if (cr && cr.modo === 'vigente' && !cr.trabajo && cr.lineas_base.length) cr.trabajo = copia(vigente(cr).estructura); return cr; }
  function iniciarPropuesta(cr) {
    if (pendiente(cr)) throw new Error('Ya hay una solicitud de cambio esperando aprobación.');
    asegurarTrabajo(cr); cr.antes = copia(cr.trabajo); cr.modo = 'propuesta';
    return cr;
  }
  function descartarPropuesta(cr) { cr.trabajo = cr.antes || null; delete cr.antes; cr.modo = 'vigente'; asegurarTrabajo(cr); return cr; }

  const CAMPOS = [['nombre', 'Nombre'], ['responsable', 'Responsable'], ['scope', 'Scope'], ['inicio', 'Fecha de inicio'], ['fin', 'Fecha de fin'], ['duracion', 'Duración (días)'], ['predecesoras', 'Predecesoras'], ['presupuesto', 'Presupuesto (pesos)'], ['origen', 'Origen del presupuesto']];
  /* Compara dos estructuras y devuelve la lista de cambios: qué elemento, qué campo, valor original y valor propuesto */
  function diferencias(a, b, cat) {
    const out = [];
    const fa = new Map(a.tareas.filter(t => t.fase).map(t => [t.id, t])), fb = new Map(b.tareas.filter(t => t.fase).map(t => [t.id, t]));
    const origenPq = t => (t.asignaciones || []).map(x => textoAsignacion(cat, x)).join(' + ') || '—';
    for (const t of fb.values()) {
      const o = fa.get(t.id);
      if (!o) { out.push({ tipo: 'agregado', elemento: 'Scope', nombre: t.nombre, campos: [{ campo: 'Nombre', antes: '—', despues: t.nombre, k: 'nombre' }, { campo: 'Presupuesto (pesos)', antes: '—', despues: Number(t.presupuesto) || 0, k: 'presupuesto' }, { campo: 'Origen del presupuesto', antes: '—', despues: origenPq(t), k: 'origen' }] }); continue; }
      const campos = [];
      if (Number(o.presupuesto) !== Number(t.presupuesto)) campos.push({ campo: 'Presupuesto (pesos)', antes: Number(o.presupuesto) || 0, despues: Number(t.presupuesto) || 0, k: 'presupuesto' });
      if (origenPq(o) !== origenPq(t)) campos.push({ campo: 'Origen del presupuesto', antes: origenPq(o), despues: origenPq(t), k: 'origen' });
      if (campos.length) out.push({ tipo: 'modificado', elemento: 'Scope', nombre: t.nombre, campos });
    }
    for (const t of fa.values()) if (!fb.has(t.id)) out.push({ tipo: 'eliminado', elemento: 'Scope', nombre: t.nombre, campos: [{ campo: 'Presupuesto (pesos)', antes: Number(t.presupuesto) || 0, despues: 0, k: 'presupuesto' }] });
    const nombres = e => new Map(e.tareas.map(t => [t.id, t.nombre]));
    const na = nombres(a), nb = nombres(b);
    const val = (p, k, n) => k === 'duracion' ? (p.duracion ?? '') : k === 'scope' ? p.scope_nombre : k === 'presupuesto' ? Number(p.presupuesto) || 0
      : k === 'predecesoras' ? (p.predecesoras || []).map(x => (n.get(x.id) || '?') + ' (' + NOMBRE_TIPO[x.tipo || 'FC'] + (x.demora ? ', ' + (x.demora > 0 ? '+' : '') + x.demora + ' días' : '') + ')').join(', ') || '—'
      : k === 'origen' ? (p.reparto ? (p.reparto.tipo === 'conceptos' ? 'Por concepto: ' + Object.entries(p.reparto.items || {}).map(([k, v]) => ((cat && cat.partida.get(k)) || { nombre: k }).nombre + ' ' + v + ' %').join(', ') : p.reparto.tipo === 'pct' ? textoReparto(p.reparto) + ' del scope' : 'Valor fijo del scope') : (p.asignaciones || []).map(x => textoAsignacion(cat, x)).join(' + ') || '—') : p[k] ?? '';
    const pa = new Map(paquetes(a).map(p => [p.id, p])), pb = new Map(paquetes(b).map(p => [p.id, p]));
    for (const p of pb.values()) {
      const o = pa.get(p.id);
      if (!o) { out.push({ tipo: 'agregado', elemento: 'Actividad', nombre: p.nombre, scope: p.scope_nombre, paquete_id: p.id, campos: CAMPOS.filter(c => c[0] !== 'scope').map(([k, t]) => ({ campo: t, antes: '—', despues: val(p, k, nb), k })) }); continue; }
      /* solo lo que la persona editó: no el nombre, ni las fechas que se corrieron solas por una dependencia, ni el presupuesto que se recalculó sin cambiar su origen */
      const cambia = k => String(val(o, k, na)) !== String(val(p, k, nb));
      const campos = CAMPOS.filter(([k]) => k !== 'nombre' && k !== 'fin' && (k !== 'presupuesto' || cambia('origen')) && (k !== 'inicio' ? cambia(k) : String(o.inicio_plan || '') !== String(p.inicio_plan || ''))).map(([k, t]) => ({ campo: t, antes: k === 'inicio' ? o.inicio_plan || '—' : val(o, k, na), despues: k === 'inicio' ? p.inicio_plan || '—' : val(p, k, nb), k }));
      if (campos.length) out.push({ tipo: 'modificado', elemento: 'Actividad', nombre: p.nombre, scope: p.scope_nombre, paquete_id: p.id, campos });
    }
    for (const p of pa.values()) if (!pb.has(p.id)) out.push({ tipo: 'eliminado', elemento: 'Actividad', nombre: p.nombre, scope: p.scope_nombre, paquete_id: p.id, campos: [{ campo: 'Presupuesto (pesos)', antes: Number(p.presupuesto) || 0, despues: 0, k: 'presupuesto' }] });
    return out;
  }
  function enviarSolicitud(cr, { solicitante, motivo, fecha, cat }) {
    if (cr.modo !== 'propuesta') throw new Error('No hay una propuesta de cambio en edición.');
    if (!String(motivo || '').trim()) throw new Error('Escribe el motivo del cambio.');
    const base = vigente(cr), cambios = diferencias(base.estructura, cr.trabajo, cat);
    if (!cambios.length) throw new Error('La propuesta no cambia nada frente a la línea base vigente.');
    const v = validar(cr.trabajo, cat); if (!v.ok) throw new Error(v.errores[0]);
    const s = { id: 'SC-' + String(cr.solicitudes.length + 1).padStart(3, '0'), fecha: fecha || aTexto(Date.now()), solicitante: solicitante || '', motivo: motivo.trim(), estado: 'pendiente', base_version: base.version, cambios, estructura: copia(cr.trabajo) };
    cr.solicitudes.push(s); cr.trabajo = cr.antes || null; delete cr.antes; cr.modo = 'vigente'; asegurarTrabajo(cr);
    return s;
  }
  function decidir(cr, id, aprobar, { quien, comentario, fecha }) {
    const s = cr.solicitudes.find(x => x.id === id);
    if (!s || s.estado !== 'pendiente') throw new Error('La solicitud no está pendiente.');
    s.estado = aprobar ? 'aprobada' : 'rechazada'; s.fecha_decision = fecha || aTexto(Date.now()); s.decidido_por = quien || ''; s.comentario = comentario || '';
    if (aprobar) {
      const n = vigente(cr).version + 1;
      cr.lineas_base.push({ version: n, fecha: s.fecha_decision, aprobado_por: s.decidido_por, motivo: s.motivo, solicitud_id: s.id, estructura: copia(s.estructura) });
      s.version_resultante = n; cr.trabajo = copia(s.estructura);
    }
    return s;
  }

  /* ---------- reportes de avance ---------- */
  const reportesDe = (cr, pid) => cr.reportes.filter(r => r.paquete_id === pid).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  function estadoEn(cr, paqueteId, t) { let u = null; for (const r of reportesDe(cr, paqueteId)) if (dia(r.fecha) <= t) u = r; return u; }
  function agregarReporte(cr, r) {
    if (!(r.avance >= 0 && r.avance <= 1)) throw new Error('El avance debe estar entre 0 % y 100 %.');
    if (!r.fecha) throw new Error('Falta la fecha del reporte.');
    const periodo = Number(r.costo_periodo) || 0;
    if (r.inicio_real && r.fin_real && r.fin_real < r.inicio_real) throw new Error('El fin real no puede ser anterior al inicio real.');
    const n = { id: nuevoId('R'), paquete_id: r.paquete_id, fecha: r.fecha, avance: r.avance, costo_periodo: periodo, costo_acumulado: periodo, observaciones: r.observaciones || '', evidencias: r.evidencias || [], reportado_por: r.reportado_por || '', inicio_real: r.inicio_real || null, fin_real: r.fin_real || null };
    cr.reportes.push(n); recalcularAcumulados(cr, r.paquete_id);
    return n;
  }
  /* Fechas reales de una actividad hasta t: las últimas reportadas. El fin real solo vale mientras el último avance sea 100 %. */
  function realesEn(cr, paqueteId, t) {
    let inicio = null, fin = null;
    for (const r of reportesDe(cr, paqueteId)) if (dia(r.fecha) <= t) { if (r.inicio_real) inicio = r.inicio_real; fin = r.avance >= 1 ? (r.fin_real || fin) : null; }
    return { inicio, fin };
  }
  function recalcularAcumulados(cr, paqueteId) { let a = 0; for (const r of reportesDe(cr, paqueteId)) { a += Number(r.costo_periodo) || 0; r.costo_acumulado = a; } }
  function borrarReporte(cr, id) { const r = cr.reportes.find(x => x.id === id); cr.reportes = cr.reportes.filter(x => x.id !== id); if (r) recalcularAcumulados(cr, r.paquete_id); }

  /* ---------- Valor Ganado ---------- */
  function fraccionPlan(p, t) {
    const a = dia(p.inicio), b = dia(p.fin);
    if (a == null || b == null || t < a) return 0;
    return Math.min(1, ((t - a) / DIA + 1) / ((b - a) / DIA + 1));
  }
  function semaforo(cfg, v) { if (v == null || !isFinite(v)) return 'sin_dato'; return v >= cfg.umbral_verde ? 'verde' : v < cfg.umbral_rojo ? 'rojo' : 'amarillo'; }
  function indicadores(x, cfg) {
    x.cv = x.ev - x.ac; x.sv = x.ev - x.pv;
    x.cpi = x.ac > 0 ? x.ev / x.ac : null;
    x.spi = x.pv > 0 ? x.ev / x.pv : null;
    x.eac = x.cpi ? x.bac / x.cpi : x.ac > 0 ? x.ac + (x.bac - x.ev) : x.bac;
    x.etc = x.eac - x.ac; x.vac = x.bac - x.eac;
    x.avance = div(x.ev, x.bac); x.avancePlan = div(x.pv, x.bac); x.consumido = div(x.ac, x.bac);
    x.semCPI = semaforo(cfg, x.cpi); x.semSPI = semaforo(cfg, x.spi);
    return x;
  }
  /* Indicadores en una fecha contra una versión de la línea base. Las actividades se agrupan por fase. */
  /* Costo de las compras repartidas en el cronograma hasta la fecha t: actividad → valor; 'S:' + scope → lo repartido al scope sin actividad */
  function costoCompras(cr, compras, t) {
    const m = new Map(); if (!cr || !cr.compras || !compras) return m;
    const tot = new Map(compras.map(c => [String(c.id), c]));
    for (const [id, filas] of Object.entries(cr.compras)) {
      const c = tot.get(String(id)); if (!c || (t != null && c.fecha_solicitud && dia(c.fecha_solicitud) > t)) continue;
      for (const f of filas || []) { const v = (Number(c.total) || 0) * (Number(f.pct) || 0) / 100, k = f.actividad || (f.scope ? 'S:' + f.scope : null); if (k) m.set(k, (m.get(k) || 0) + v); }
    }
    return m;
  }
  function evaluar(cr, estructura, fechaCorte, cfg, compras, extra) {
    const t = dia(fechaCorte), ids = new Set(), grupos = new Map(), cc = costoCompras(cr, compras, t);
    if (extra) for (const [k, v] of extra) cc.set(k, (cc.get(k) || 0) + v);   /* mano de obra directa repartida a los scopes */
    for (const p of paquetes(estructura)) {
      ids.add(p.id);
      const r = estadoEn(cr, p.id, t), bac = Number(p.presupuesto) || 0;
      const x = { id: p.id, nombre: p.nombre, responsable: p.responsable, inicio: p.inicio, fin: p.fin, bac, pv: bac * fraccionPlan(p, t), ev: r ? bac * r.avance : 0, ac: (r ? r.costo_acumulado : 0) + (cc.get(p.id) || 0), ultimo: r, reales: realesEn(cr, p.id, t), reportes: reportesDe(cr, p.id).filter(z => dia(z.fecha) <= t).length };
      x.diasSinReporte = r ? Math.round((t - dia(r.fecha)) / DIA) : null;
      if (!grupos.has(p.scope_id)) grupos.set(p.scope_id, { id: p.scope_id, nombre: p.scope_nombre, paquetes: [] });
      grupos.get(p.scope_id).paquetes.push(indicadores(x, cfg));
    }
    const scopes = [...grupos.values()].map(g => {
      const ps = g.paquetes, f = { ...g, bac: sum(ps, p => p.bac), pv: sum(ps, p => p.pv), ev: sum(ps, p => p.ev), ac: sum(ps, p => p.ac) + (cc.get('S:' + g.id) || 0) };
      const ini = ps.map(p => dia(p.inicio)).filter(Boolean), fin = ps.map(p => dia(p.fin)).filter(Boolean);
      f.inicio = ini.length ? aTexto(Math.min(...ini)) : null; f.fin = fin.length ? aTexto(Math.max(...fin)) : null;
      return indicadores(f, cfg);
    });
    const fuera = [...new Set(cr.reportes.map(r => r.paquete_id))].filter(id => !ids.has(id)).map(id => ({ id, ac: (estadoEn(cr, id, t) || { costo_acumulado: 0 }).costo_acumulado })).filter(x => x.ac);
    const T = { bac: sum(scopes, f => f.bac), pv: sum(scopes, f => f.pv), ev: sum(scopes, f => f.ev), ac: sum(scopes, f => f.ac) + sum(fuera, x => x.ac), acFuera: sum(fuera, x => x.ac) };
    indicadores(T, cfg);
    const tot = totales(estructura); T.inicio = tot.inicio; T.fin = tot.fin;
    return { fecha: aTexto(t), scopes, total: T, fuera };
  }
  function curva(cr, estructura, cfg, corte, extra) {
    const tot = totales(estructura); if (!tot.inicio) return [];
    const a = dia(tot.inicio), b = Math.max(dia(tot.fin), dia(corte)), tc = dia(corte), fechas = [];
    for (let t = a; t <= b; t += 7 * DIA) fechas.push(t);
    if (!fechas.includes(tc) && tc >= a && tc <= b) fechas.push(tc);
    for (const r of cr.reportes) { const t = dia(r.fecha); if (t >= a && t <= tc && !fechas.includes(t)) fechas.push(t); }
    if (!fechas.includes(dia(tot.fin))) fechas.push(dia(tot.fin));
    fechas.sort((x, y) => x - y);
    const pk = paquetes(estructura), otras = (extra || []).map(e => paquetes(e)), todos = [...new Set(cr.reportes.map(r => r.paquete_id))];
    return fechas.map(t => {
      const pt = { fecha: aTexto(t), pv: sum(pk, p => (Number(p.presupuesto) || 0) * fraccionPlan(p, t)) };
      otras.forEach((o, i) => { pt['pv' + i] = sum(o, p => (Number(p.presupuesto) || 0) * fraccionPlan(p, t)); });
      if (t <= tc) {
        pt.ev = sum(pk, p => { const r = estadoEn(cr, p.id, t); return r ? (Number(p.presupuesto) || 0) * r.avance : 0; });
        pt.ac = sum(todos, id => { const r = estadoEn(cr, id, t); return r ? r.costo_acumulado : 0; });
      }
      return pt;
    });
  }
  function cierresDeMes(desde, hasta) {
    const out = []; const d = new Date(dia(desde)); let y = d.getUTCFullYear(), m = d.getUTCMonth();
    while (true) { const fin = Date.UTC(y, m + 1, 0); if (fin > dia(hasta)) break; out.push(aTexto(fin)); m++; if (m > 11) { m = 0; y++; } }
    if (!out.includes(aTexto(dia(hasta)))) out.push(aTexto(dia(hasta)));
    return out;
  }
  function aplicarAEvaluacion(r, ev, cr) {
    const E = ev.total, res = { ...r, total: { ...r.total }, totalMilestones: r.total, fuenteEVM: 'cronograma', cronoVersion: vigente(cr).version, cronoEval: ev }, N = res.total;
    Object.assign(N, { bacCrono: E.bac, ev: E.ev, pv: E.pv, ac: E.ac, avance: E.avance, avancePlan: E.avancePlan, cpi: E.cpi, spi: E.spi, eac: E.eac, semCPI: E.semCPI, semSPI: E.semSPI, cv: E.cv, sv: E.sv, etc: E.etc, vac: E.vac });
    N.margenOper = N.precioCop - N.eac; N.margenProy = N.margenOper + N.efecto + N.efectoEstimado;
    N.margenProyPct = div(N.margenProy, N.precioCop + N.efecto + N.efectoEstimado);
    N.pctGastado = div(N.ac, E.bac);
    return res;
  }

  /* ---------- ejemplo para Pendry (492): un scope por cada ítem de la cotización 3261.01, con sus actividades ---------- */
  /* Cronograma nuevo: cada scope de la cotización aprobada llega como scope con el 100 % de su costo. El Project Manager agrega las actividades. */
  function desdeCotizacion(ctx, pid) {
    const cat = catalogo(ctx, pid);
    const tareas = cat.scopes.map(s => nuevaTarea({ fase: true, nombre: s.nombre, asignaciones: [{ tipo: 'scope', ref: s.id, pct: 100 }] }));
    return nuevo(pid, recalcular({ modelo: 2, tareas }, cat));
  }
  /* Residence Washington 67: cronograma de Microsoft Project (20/11/2026) cargado tal cual, con calendario laborable */
  /* Reparto de ejemplo de las compras de Washington 67: dos completas, una parcial y las demás pendientes */
  function comprasDemoWashington() {
    const f = (scope, actividad, pct) => ({ scope, actividad, pct }), log = (accion) => ({ fecha: '2026-11-09T15:00:00.000Z', quien: 'Project Manager (ficticio)', accion });
    return {
      compras: { 18001: [f('W9', 'W12', 70), f('W15', 'W16', 20), f('W15', 'W17', 10)], 18002: [f('W15', 'W23', 60), f('W15', 'W22', 40)], 18003: [f('W15', 'W16', 50), f('W15', 'W17', 30)] },
      comprasScopes: { 18001: ['W9', 'W15'], 18002: ['W15'], 18003: ['W15'] },
      comprasFinal: { 18001: true, 18002: true },
      comprasLog: { 18001: [log('Distribuyó la compra: 70 %, 20 % y 10 %'), log('Finalizó la distribución')], 18002: [log('Distribuyó la compra: 60 % y 40 %'), log('Finalizó la distribución')], 18003: [log('Distribución parcial: 80 %')] }
    };
  }
  function cronogramaWashington(ctx, pid) {
    const cat = catalogo(ctx, pid), L = [];
    /* cada scope recibe el 100 % del ítem de la cotización ficticia que tiene su mismo nombre */
    const fase = (k, nombre) => { const s = cat.scopes.find(x => x.nombre === nombre); const t = nuevaTarea({ fase: true, nombre, asignaciones: s ? [{ tipo: 'scope', ref: s.id, pct: 100 }] : [] }); t.id = k; L.push(t); };
    const act = (k, nombre, duracion, pred, inicio, nivel = 1) => { const t = nuevaTarea({ nivel, nombre, duracion, inicio: inicio || null }); t.id = k; t.predecesoras = (pred || []).map(id => ({ id, tipo: 'FC', demora: 0 })); L.push(t); };
    act('W2', 'Kickoff Meeting', 0, null, '2026-06-09', 0);
    act('W3', 'Downpayment', 0, null, '2026-07-20', 0);
    fase('W4', 'SHOP DRAWINGS & CALCS');
    act('W5', 'SD and calcs Submission', 25, ['W3']);
    act('W6', 'Shop Drawings Review by Client', 10, ['W5']);
    act('W7', 'SD Resubmittal', 5, ['W6']);
    act('W8', 'SD Approval by Client', 65, ['W7']);
    fase('W9', 'MATERIAL PROCUREMENT');
    act('W10', 'Wood Grain Stock Color Approval', 134, ['W2']);
    act('W11', 'Wood Grain Stock color procurement', 30, ['W10']);
    act('W12', 'Extruded Profiles - Painted (6 wks)', 30, ['W11', 'W8']);
    fase('W13', 'FABRICATION DRAWINGS');
    act('W14', 'Fabrication Drawings', 10, ['W8']);
    fase('W15', 'FABRICATION');
    act('W16', 'Fabrication - Terrace ceiling', 4, ['W12', 'W14']);
    act('W17', 'Fabrication - Living room - Interior', 4, ['W16']);
    act('W18', 'Fabrication - Living room Office', 4, ['W17']);
    act('W19', 'Fabrication - Master Bedroom', 4, ['W18']);
    act('W20', 'Fabrication - Private Yard', 4, ['W19']);
    act('W21', 'Fabrication - Property line Fence', 5, ['W20']);
    act('W22', 'Fabrication - Entrance Gate and Fence', 5, ['W21']);
    act('W23', 'Fabrication - Terrace Gate and Fence', 4, ['W22']);
    fase('W24', 'SHIPPING');
    act('W25', 'Shipping - Container - Puerto Rico', 10, ['W23']);
    const cr = nuevo(pid, recalcular({ modelo: 2, calendario: 'laborable', tareas: L }, cat)); cr.creado = '2026-11-20';
    Object.assign(cr, comprasDemoWashington());
    return cr;
  }
  function ejemplo(ctx, pid) {
    const cat = catalogo(ctx, pid);
    const pm = 'Alejandra Sepúlveda', planta = 'Jefe de planta', ing = 'Ingeniería ES Metals', inst = 'Coordinador de instalación';
    const L = [], id = {};
    const fase = (k, nombre, asignaciones) => { const t = nuevaTarea({ fase: true, nombre, asignaciones }); t.id = k; L.push(t); id[k] = t; };
    const act = (k, nombre, o) => { const t = nuevaTarea({ nivel: 1, nombre, ...o }); t.id = k; t.predecesoras = (o.pred || []).map(x => (typeof x === 'string' ? { id: x, tipo: 'FC', demora: 0 } : x)); delete t.pred; L.push(t); id[k] = t; };
    /* Cada scope de la cotización llega como scope del cronograma con el 100 % de su costo; sus actividades reciben una parte */
    const PASOS = [['Planos de taller y aprobación', ing, 60, 10], ['Compra de material', pm, 90, 40], ['Fabricación', planta, 120, 25], ['Empaque y despacho a obra', planta, 30, 5], ['Instalación', inst, 90, 20]];
    const desfase = [0, 0, 30, 60, 0, 90];
    cat.scopes.forEach((s, i) => {
      const k = 'S' + (i + 1);
      fase(k, s.nombre, [{ tipo: 'scope', ref: s.id, pct: 100 }]);
      if (s.presupuesto <= 0) { act(k + '-A1', 'Desmonte de los fins', { responsable: inst, inicio: '2026-12-01', duracion: 15, reparto: { tipo: 'pct', valor: 100 } }); return; }
      PASOS.forEach(([n, resp, dur, pct], j) => {
        const o = { responsable: resp, duracion: dur, reparto: { tipo: 'pct', valor: pct } };
        if (j === 0) o.inicio = sumarDias('2025-07-01', desfase[i] || 0);
        else o.pred = [j === 2 ? { id: k + '-A2', tipo: 'CC', demora: 30 } : k + '-A' + j];
        act(k + '-A' + (j + 1), n, o);
      });
    });
    const e = recalcular({ modelo: 2, tareas: L }, cat);
    const cr = nuevo(pid, e); cr.creado = '2025-07-03';
    establecerLineaBase(cr, pm + ' (Project Manager)', '2025-07-08', cat);
    /* reportes mensuales ficticios: [rendimiento del costo, rendimiento del plazo] por actividad */
    const perfil = { 'S1-A3': [0.97, 0.9], 'S3-A2': [1.04, 0.95], 'S3-A3': [0.8, 0.75], 'S4-A2': [1.02, 1], 'S5-A5': [0.98, 0.85], 'S6-A2': [0.95, 0.92], 'S6-A3': [1.05, 0.78] };
    const obs = ['Avance según lo programado.', 'Se recibió material parcial; se espera el resto la próxima semana.', 'El cliente pidió ajustes a los planos.', 'Retraso por disponibilidad de planta.', 'Sin novedades.'];
    let k = 0;
    for (const p of paquetes(vigente(cr).estructura)) {
      const [cpi, spi] = perfil[p.id] || [1, 1];
      if (!p.inicio || dia(p.inicio) > dia(ctx.corte)) continue;
      let antes = 0;
      for (const f of cierresDeMes(p.inicio, ctx.corte).filter(f => dia(f) >= dia(p.inicio))) {
        const plan = fraccionPlan(p, dia(f));
        let av = Math.min(1, Math.round(plan * spi * 20) / 20); if (plan >= 1 && spi >= 0.95) av = 1; if (av < antes) av = antes;
        const acum = Math.round(av * p.presupuesto / cpi / 1000) * 1000;
        const ult = cr.reportes.filter(r => r.paquete_id === p.id).slice(-1)[0];
        if ((ult && ult.avance === av) || (!ult && av === 0)) continue;
        agregarReporte(cr, { paquete_id: p.id, fecha: f, avance: av, costo_periodo: acum - (ult ? ult.costo_acumulado : 0), observaciones: obs[k++ % obs.length], evidencias: av >= 1 ? [{ nombre: 'Acta ' + p.nombre.toLowerCase() + '.pdf', tamano: 182000 }] : [], reportado_por: p.responsable, inicio_real: ult ? null : sumarDias(p.inicio, 3) > f ? f : sumarDias(p.inicio, 3), fin_real: av >= 1 ? f : null });
        antes = av; if (av >= 1) break;
      }
    }
    /* cambio aprobado: la fabricación del trellis de la zona de juegos se alarga 30 días */
    iniciarPropuesta(cr);
    cr.trabajo.tareas.find(t => t.id === 'S3-A3').duracion += 30;
    enviarSolicitud(cr, { solicitante: pm + ' (Project Manager)', motivo: 'El cliente demoró la aprobación de muestras del trellis de las cocinas exteriores; la fabricación necesita 30 días más.', fecha: '2026-04-10', cat });
    decidir(cr, 'SC-001', true, { quien: 'Gerencia de proyectos', comentario: 'Aprobado. Documentar la demora con el cliente.', fecha: '2026-04-14' });
    /* cambio pendiente: los canopies necesitan 21 días más */
    iniciarPropuesta(cr);
    cr.trabajo.tareas.find(t => t.id === 'S6-A3').duracion += 21;
    enviarSolicitud(cr, { solicitante: pm + ' (Project Manager)', motivo: 'La planta está ocupada con otro proyecto; se necesitan 21 días más para fabricar los canopies.', fecha: '2026-11-05', cat });
    return cr;
  }

  global.Cronograma = { asegurarTrabajo, DIA, dia, aTexto, sumarDias, duracion, esLaborable, sumarLaborables, duracionLaborable, sumarSegun, duracionSegun, cronogramaWashington, comprasDemoWashington, nuevoId, copia, NOMBRE_SECCION, SUELTOS, scopesCotizacion, partidasCotizacion, catalogo, partidasDeScope, costoCompras, valorAsignacion, textoAsignacion, consumo, balance, recalcular, receptores, valorReparto, textoReparto, leerReparto, repartos, asignadoCotizacion,
    nuevaTarea, nuevo, esModelo2, fases, programar, paquetes, desdeCotizacion, totales, leerPredecesoras, textoPredecesoras, vigente, version, visible, editable, pendiente, validar,
    establecerLineaBase, iniciarPropuesta, descartarPropuesta, diferencias, enviarSolicitud, decidir, NOMBRE_TIPO, reportesDe, estadoEn, realesEn, agregarReporte, borrarReporte, recalcularAcumulados,
    fraccionPlan, evaluar, curva, cierresDeMes, aplicarAEvaluacion, ejemplo, semaforo };
})(typeof window !== 'undefined' ? window : globalThis);
