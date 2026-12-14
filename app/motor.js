/* =====================================================================================
   MOTOR DE CÁLCULO · Módulo EVALUATION (ES Metals)
   No toca la pantalla: recibe datos con el esquema de datos/esquema.json y devuelve números.
   La interfaz y la futura conexión con la API de Project Agenda usan solo estas funciones.

   Reglas principales
   - Costos en COP contra COP. La TRM solo afecta el ingreso.
   - Línea base: la versión de cotización en estado "Aprobada".
   - Avance real   = Σ (peso del hito × % completado) por scope group.
   - Avance plan   = cada hito avanza en línea recta entre la fecha planeada del hito anterior y la suya.
   - EV = avance real × BAC.   PV = avance planeado × BAC.   AC = compras del scope (COP).
   - CPI = EV / AC.   SPI = EV / PV.   EAC = BAC / CPI.
   - Compras sin scope: se muestran a nivel proyecto; el prorrateo opcional las reparte según el
     presupuesto de materiales de cada scope group.
   - Efecto cambiario = USD facturado × (TRM de la factura − TRM de la cotización). Proformas no cuentan.
   ===================================================================================== */
(function (global) {
  'use strict';
  const DIA = 864e5;
  const SECCIONES = ['materials', 'engineering', 'fabrication', 'packing', 'transportation', 'installation', 'other'];
  const SIN_SCOPE = '__SIN__';

  /* ---------- utilidades ---------- */
  const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  const dia = s => (s ? Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') : null);
  const sum = (arr, f) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
  const div = (a, b) => (b ? a / b : null);
  function agrupar(arr, k) { const m = new Map(); for (const x of arr || []) { const v = x[k]; if (!m.has(v)) m.set(v, []); m.get(v).push(x); } return m; }

  /* Convierte "3.185,01", "3185.01" o 3185 en número. miles=true asume punto de miles si hay 3 decimales. */
  function aNumero(t, miles) {
    if (t == null || t === '') return null;
    if (typeof t === 'number') return t;
    let s = String(t).replace(/[^\d.,-]/g, '');
    const c = s.lastIndexOf(','), p = s.lastIndexOf('.');
    if (c >= 0 && p >= 0) s = c > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (c >= 0) s = (s.match(/,/g).length > 1) ? s.replace(/,/g, '') : s.replace(',', '.');
    else if (p >= 0 && ((s.match(/\./g).length > 1) || (miles && /\.\d{3}$/.test(s)))) s = s.replace(/\./g, '');
    const n = Number(s);
    return isNaN(n) ? null : n;
  }
  const esSi = v => v === true || /^(si|sí|true|1|x)$/i.test(String(v ?? '').trim());

  /* ---------- configuración ---------- */
  function leerConfig(datos, extra) {
    const c = { umbral_verde: 0.95, umbral_rojo: 0.85, trm_referencia: null, prorrateo_por_defecto: true, dias_milestones_al_dia: 7, fecha_corte: null, secciones_compras: ['materials', 'packing', 'transportation'] };
    for (const r of datos.config || []) {
      if (['umbral_verde', 'umbral_rojo', 'trm_referencia', 'dias_milestones_al_dia'].includes(r.clave)) c[r.clave] = aNumero(r.valor);
      else if (r.clave === 'prorrateo_por_defecto') c[r.clave] = esSi(r.valor);
      else if (r.clave === 'secciones_compras') c[r.clave] = String(r.valor || '').split(',').map(s => s.trim()).filter(Boolean);
      else c[r.clave] = r.valor;
    }
    c.pesos = Object.fromEntries((datos.hitos || []).map(h => [h.id, Number(h.peso) || 0]));
    return Object.assign(c, extra || {});
  }

  /* ---------- contexto: índices y asignaciones hechas en pantalla ---------- */
  function crearContexto(datos, opciones = {}) {
    const cfg = leerConfig(datos, opciones.config);
    const corte = opciones.corte || cfg.fecha_corte || new Date().toISOString().slice(0, 10);
    const d = datos;
    const ctx = {
      datos: d, cfg, corte, tCorte: dia(corte),
      hitos: [...(d.hitos || [])].sort((a, b) => a.orden - b.orden),
      asignScope: opciones.asignacionesScope || {},     // { compra_id: scope_group_id | 'GLOBAL' }
      asignFamilia: opciones.asignacionesFamilia || {}, // { 'codigo:30105239' | 'texto:NOMBRE': familia_id }
      idx: {
        proyecto: new Map((d.proyectos || []).map(p => [String(p.id), p])),
        versiones: agrupar(d.cotizacion_versiones, 'proyecto_id'),
        sg: agrupar(d.scope_groups, 'proyecto_id'),
        items: agrupar(d.items, 'version_id'),
        secciones: agrupar(d.costos_seccion, 'item_id'),
        materiales: agrupar(d.materiales_cotizados, 'item_id'),
        ms: agrupar(d.milestones, 'scope_group_id'),
        compras: agrupar(d.compras, 'proyecto_id'),
        lineas: agrupar(d.compra_lineas, 'compra_id'),
        facturas: agrupar(d.facturas, 'proyecto_id'),
        co: agrupar(d.change_orders, 'proyecto_id'),
        fisico: agrupar(d.avance_fisico, 'scope_group_id'),
        familia: new Map((d.familias || []).map(f => [f.id, f])),
        maestra: new Map((d.clasificacion || []).map(r => [r.tipo + ':' + (r.tipo === 'texto' ? norm(r.clave) : String(r.clave)), r])),
        reglas: [...(d.reglas_familia || [])].sort((a, b) => a.prioridad - b.prioridad)
      }
    };
    return ctx;
  }

  /* ---------- familias ---------- */
  /* Prioridad: asignación en pantalla > tabla maestra > familia que traiga el dato > regla por palabra clave */
  function familiaDe(ctx, codigo, texto, familiaDato) {
    const claves = [];
    if (codigo) claves.push('codigo:' + String(codigo));
    claves.push('texto:' + norm(texto));
    for (const k of claves) if (ctx.asignFamilia[k]) return { id: ctx.asignFamilia[k], origen: 'manual' };
    for (const k of claves) { const m = ctx.idx.maestra.get(k); if (m) return { id: m.familia_id, origen: m.origen === 'sugerida' ? 'sugerida' : 'manual' }; }
    if (familiaDato) return { id: familiaDato, origen: 'dato' };
    const t = norm(texto);
    for (const r of ctx.idx.reglas) if (r.palabra && t.includes(norm(r.palabra))) return { id: r.familia_id, origen: 'regla', regla: r.palabra };
    return { id: null, origen: 'sin' };
  }

  /* ---------- compras: scope y TRM leídos de las notas ---------- */
  function scopeDeCompra(ctx, c) {
    const a = ctx.asignScope[c.id];
    if (a !== undefined) return { id: a === 'GLOBAL' ? null : a, origen: 'manual' };
    if (c.scope_group_id) return { id: c.scope_group_id, origen: 'dato' };
    const m = /scope\s*:\s*([^\n\r]+)/i.exec(c.notas || '');
    if (!m) return { id: null, origen: 'sin' };
    const txt = norm(m[1]);
    let mejor = null, largo = 0;
    for (const s of ctx.idx.sg.get(c.proyecto_id) || []) {
      const alias = [s.nombre, ...String(s.alias_notas || '').split(',')].map(norm).filter(x => x.length >= 3);
      for (const al of alias) if ((txt.includes(al) || al.includes(txt)) && al.length > largo) { mejor = s; largo = al.length; }
    }
    return mejor ? { id: mejor.id, origen: 'sugerida', texto: m[1].trim() } : { id: null, origen: 'no_reconocido', texto: m[1].trim() };
  }
  function trmDeCompra(c) {
    const v = aNumero(c.trm);
    if (v) return { valor: v, origen: 'dato' };
    const m = /TRM\s*\$?\s*([\d.,]+)/i.exec(c.notas || '');
    if (m) return { valor: aNumero(m[1], true), origen: 'notas' };
    return { valor: null, origen: c.moneda_original === 'USD' ? 'falta' : 'no_aplica' };
  }
  /* Si el proyecto tiene cronograma, el scope de cada compra sale del reparto por % hecho en la pestaña Purchases
     (reparto = { compra_id: [{ sg, pct }] }), el mismo que alimenta el Actual Cost del cronograma. Lo que falta por repartir queda Global. */
  function scopeDeReparto(partes) {
    const dist = sum(partes, p => p.pct);
    if (!(dist > 0.0001)) return { id: null, origen: 'sin_repartir', pct: 0 };
    const mayor = partes.slice().sort((a, b) => b.pct - a.pct)[0];
    return { id: mayor.sg, origen: dist >= 99.999 ? 'cronograma' : 'parcial', pct: dist, varios: partes.length > 1 };
  }
  function prepararCompras(ctx, pid, reparto) {
    return (ctx.idx.compras.get(pid) || []).map(c => {
      const lineas = (ctx.idx.lineas.get(c.id) || []).map(l => {
        const f = familiaDe(ctx, l.codigo, l.item, l.familia_id);
        const fam = f.id ? ctx.idx.familia.get(f.id) : null;
        return { ...l, subtotal: Number(l.subtotal_cop) || 0, familia: f.id, origenFamilia: f.origen, seccion: fam ? fam.seccion_referencia : 'sin_clasificar' };
      });
      return { ...c, lineas, total: sum(lineas, l => l.subtotal), enStock: sum(lineas.filter(l => l.estado_material === 'en_stock'), l => l.subtotal), scope: reparto ? scopeDeReparto(reparto[String(c.id)] || []) : scopeDeCompra(ctx, c), reparto: reparto ? reparto[String(c.id)] || [] : null, trmInfo: trmDeCompra(c) };
    });
  }

  /* ---------- avance ---------- */
  function avanceReal(ctx, ms) {
    if (!ms.length) return null;
    return sum(ms, m => (ctx.cfg.pesos[m.hito_id] || 0) * (Number(m.porcentaje) || 0));
  }
  /* Avance planeado a una fecha: cada hito crece en línea recta entre la fecha planeada anterior y la suya */
  function avancePlan(ctx, ms, t, inicio) {
    const porHito = new Map(ms.map(m => [m.hito_id, m]));
    if (!ms.some(m => m.fecha_planeada)) return null;
    let prev = dia(inicio), total = 0;
    for (const h of ctx.hitos) {
      const m = porHito.get(h.id); const fin = m && dia(m.fecha_planeada);
      if (!fin) continue;
      const ini = Math.min(prev ?? fin, fin);
      const f = t >= fin ? 1 : t <= ini ? 0 : (t - ini) / (fin - ini);
      total += (ctx.cfg.pesos[h.id] || 0) * f;
      prev = fin;
    }
    return total;
  }
  /* Avance real a una fecha pasada: cada hito crece en línea recta desde que terminó el anterior
     hasta su fecha real (si está completo) o hasta su última actualización (si va parcial). */
  function avanceRealEn(ctx, ms, t, inicio) {
    const porHito = new Map(ms.map(m => [m.hito_id, m]));
    let prev = dia(inicio), total = 0;
    for (const h of ctx.hitos) {
      const m = porHito.get(h.id); if (!m) continue;
      const peso = ctx.cfg.pesos[h.id] || 0, pct = Number(m.porcentaje) || 0;
      if (!pct) continue;
      const completo = pct >= 1 && m.fecha_real;
      const fin = dia(completo ? m.fecha_real : (m.actualizado_en || m.fecha_real));
      if (fin == null) continue;
      const ini = Math.min(prev ?? fin, fin);
      const f = t >= fin ? 1 : t <= ini ? 0 : (t - ini) / (fin - ini);
      total += peso * pct * f;
      if (completo) prev = Math.max(prev ?? fin, fin);
    }
    return total;
  }

  const semaforo = (ctx, v) => (v == null ? 'sin_dato' : v >= ctx.cfg.umbral_verde ? 'verde' : v >= ctx.cfg.umbral_rojo ? 'amarillo' : 'rojo');

  /* ---------- evaluación de un proyecto ---------- */
  function evaluarProyecto(ctx, pid, op = {}) {
    pid = String(pid);
    const p = ctx.idx.proyecto.get(pid);
    if (!p) return null;
    const cfg = ctx.cfg, prorrateo = op.prorrateo ?? cfg.prorrateo_por_defecto;
    const usd = p.moneda_venta === 'USD', trmCot = aNumero(p.trm_cotizacion);
    const trmRef = aNumero(cfg.trm_referencia);
    const tasaUSD = usd ? trmCot : trmRef;  // para mostrar en USD
    const version = [...(ctx.idx.versiones.get(pid) || [])].filter(v => v.estado === 'Aprobada').sort((a, b) => dia(b.fecha_aprobacion) - dia(a.fecha_aprobacion))[0] || null;
    const items = version ? (ctx.idx.items.get(version.id) || []) : [];
    const sgs = ctx.idx.sg.get(pid) || [];
    const sgIds = new Set(sgs.map(s => s.id));
    const scopeDeItem = it => (it.scope_group_id && sgIds.has(it.scope_group_id) ? it.scope_group_id : SIN_SCOPE);
    const cos = (ctx.idx.co.get(pid) || []).filter(c => c.estado === 'Aprobado');

    /* filas por scope group (más una fila para ítems sin grupo) */
    const filas = new Map();
    const nueva = (id, nombre) => ({ id, nombre, sinGrupo: id === SIN_SCOPE, items: [], secciones: Object.fromEntries(SECCIONES.map(s => [s, 0])), seccionesReal: {}, bac: 0, precio: 0, materiales: 0, coCosto: 0, coPrecio: 0, compras: [], acDirecto: 0, acProrrateo: 0, enStock: 0, facturado: 0, facturadoCop: 0, efecto: 0, efectoEstimado: 0, facturasSinTrm: 0 });
    for (const s of sgs) filas.set(s.id, nueva(s.id, s.nombre));
    for (const it of items) {
      const k = scopeDeItem(it);
      if (!filas.has(k)) filas.set(k, nueva(k, 'Ítems sin scope group'));
      const f = filas.get(k);
      f.items.push(it); f.bac += Number(it.costo_cop) || 0; f.precio += Number(it.precio_venta) || 0;
      for (const s of ctx.idx.secciones.get(it.id) || []) f.secciones[s.seccion] = (f.secciones[s.seccion] || 0) + (Number(s.costo_cop) || 0);
    }
    for (const f of filas.values()) f.materiales = f.secciones.materials;
    for (const c of cos) { const f = filas.get(c.scope_group_id); if (f) { f.coCosto += Number(c.costo_cop) || 0; f.coPrecio += Number(c.precio_venta) || 0; } }

    /* compras */
    const compras = prepararCompras(ctx, pid, op.reparto);
    /* "Comprable": secciones que se pagan con compras (por defecto materials, packing, transportation).
       Las líneas sin familia se cuentan como comprables porque casi siempre son material. */
    const comprable = s => s === 'sin_clasificar' || (cfg.secciones_compras || []).includes(s);
    let global = 0, globalStock = 0, globalComprable = 0; const comprasGlobales = [];
    for (const c of compras) {
      if (c.reparto) {   /* reparto del cronograma: cada scope recibe su % de la compra; lo que no se ha repartido queda global */
        const comp0 = sum(c.lineas.filter(l => comprable(l.seccion)), l => l.subtotal);
        let resto = 1;
        for (const p of c.reparto) {
          const f = filas.get(p.sg), k = p.pct / 100; if (!f || !(k > 0)) continue;
          resto -= k; if (!f.compras.includes(c)) f.compras.push(c);
          f.acDirecto += c.total * k; f.acComprableDirecto = (f.acComprableDirecto || 0) + comp0 * k; f.enStock += c.enStock * k;
          for (const l of c.lineas) f.seccionesReal[l.seccion] = (f.seccionesReal[l.seccion] || 0) + l.subtotal * k;
        }
        if (resto > 0.00001) { global += c.total * resto; globalComprable += comp0 * resto; globalStock += c.enStock * resto; comprasGlobales.push(c); }
        continue;
      }
      const f = c.scope.id && filas.get(c.scope.id);
      const comp = sum(c.lineas.filter(l => comprable(l.seccion)), l => l.subtotal);
      if (f) { f.compras.push(c); f.acDirecto += c.total; f.acComprableDirecto = (f.acComprableDirecto || 0) + comp; f.enStock += c.enStock; for (const l of c.lineas) f.seccionesReal[l.seccion] = (f.seccionesReal[l.seccion] || 0) + l.subtotal; }
      else { global += c.total; globalComprable += comp; globalStock += c.enStock; comprasGlobales.push(c); }
    }
    const conGrupo = [...filas.values()].filter(f => !f.sinGrupo);
    const baseProrr = sum(conGrupo, f => f.materiales);
    for (const f of conGrupo) { f.parteGlobal = baseProrr ? global * f.materiales / baseProrr : 0; f.parteGlobalComprable = baseProrr ? globalComprable * f.materiales / baseProrr : 0; }

    /* facturas */
    const itemScope = new Map(items.map(it => [it.id, scopeDeItem(it)]));
    const facturas = (ctx.idx.facturas.get(pid) || []).map(fc => {
      const valida = String(fc.concepto).toLowerCase() !== 'proforma';
      const trm = aNumero(fc.trm), esUSD = fc.moneda === 'USD';
      const trmUsada = esUSD ? (trm || trmRef) : null, estimada = esUSD && !trm;
      return { ...fc, valida, trmUsada, trmEstimada: estimada, scope: itemScope.get(fc.item_id) || null, cop: esUSD ? (Number(fc.total) || 0) * (trmUsada || 0) : Number(fc.total) || 0, efecto: esUSD && trmCot && trmUsada ? (Number(fc.total) || 0) * (trmUsada - trmCot) : 0 };
    });
    for (const fc of facturas) {
      if (!fc.valida) continue;
      const f = filas.get(fc.scope); if (!f) continue;
      f.facturado += Number(fc.total) || 0; f.facturadoCop += fc.cop;
      if (fc.trmEstimada) { f.efectoEstimado += fc.efecto; f.facturasSinTrm++; } else f.efecto += fc.efecto;
    }

    /* indicadores por fila */
    const corteT = ctx.tCorte;
    const calcular = f => {
      const ms = f.sinGrupo ? [] : (ctx.idx.ms.get(f.id) || []);
      f.milestones = Object.fromEntries(ms.map(m => [m.hito_id, m]));
      f.avance = avanceReal(ctx, ms);
      f.avancePlan = avancePlan(ctx, ms, corteT, p.fecha_inicio);
      const act = ms.map(m => dia(m.actualizado_en)).filter(Boolean);
      f.actualizado = act.length ? new Date(Math.max(...act)).toISOString().slice(0, 10) : null;
      f.diasSinActualizar = act.length ? Math.round((corteT - Math.max(...act)) / DIA) : null;
      f.bacConCO = f.bac + f.coCosto; f.precioConCO = f.precio + f.coPrecio;
      f.ac = f.acDirecto + (prorrateo ? (f.parteGlobal || 0) : 0);
      f.ev = f.avance == null ? null : f.avance * f.bacConCO;
      f.pv = f.avancePlan == null ? null : f.avancePlan * f.bacConCO;
      f.cpi = f.ev != null && f.ac > 0 ? f.ev / f.ac : null;
      f.spi = f.ev != null && f.pv > 0 ? f.ev / f.pv : null;
      f.eac = f.cpi ? f.bacConCO / f.cpi : f.bacConCO;
      f.semCPI = semaforo(ctx, f.cpi); f.semSPI = semaforo(ctx, f.spi);
      /* CPI de compras: compara solo lo que se compra, mientras no haya Time Report de mano de obra */
      f.bacCompras = sum((cfg.secciones_compras || []), s => f.secciones[s]);
      f.acCompras = (f.acComprableDirecto || 0) + (prorrateo ? (f.parteGlobalComprable || 0) : 0);
      f.evCompras = f.avance == null ? null : f.avance * f.bacCompras;
      f.cpiCompras = f.evCompras != null && f.acCompras > 0 ? f.evCompras / f.acCompras : null;
      f.semCPICompras = semaforo(ctx, f.cpiCompras);
      f.precioCop = usd ? f.precioConCO * trmCot : f.precioConCO;
      f.margenCot = f.precioCop - f.bacConCO;
      f.margenOper = f.precioCop - f.eac;
      f.margenProy = f.margenOper + f.efecto + f.efectoEstimado;
      f.margenCotPct = div(f.margenCot, f.precioCop);
      f.margenProyPct = div(f.margenProy, f.precioCop + f.efecto + f.efectoEstimado);
      f.pctFacturado = div(f.facturado, f.precioConCO);
      f.pctGastado = div(f.ac, f.bacConCO);
      const fis = (ctx.idx.fisico.get(f.id) || []).sort((a, b) => dia(b.fecha) - dia(a.fecha))[0];
      f.avanceFisico = fis ? { liberado: fis.liberado, fabricado: fis.fabricado, despachado: fis.despachado, instalado: fis.instalado, fecha: fis.fecha } : null;
      return f;
    };
    const scopes = [...filas.values()].map(calcular);

    /* total del proyecto: siempre incluye las compras globales */
    const T = { bac: sum(scopes, f => f.bac), bacConCO: sum(scopes, f => f.bacConCO), precio: sum(scopes, f => f.precio), precioConCO: sum(scopes, f => f.precioConCO), ev: sum(scopes, f => f.ev), pv: sum(scopes, f => f.pv), acDirecto: sum(scopes, f => f.acDirecto), global, enStock: sum(scopes, f => f.enStock) + globalStock, facturado: sum(scopes, f => f.facturado), facturadoCop: sum(scopes, f => f.facturadoCop), efecto: sum(scopes, f => f.efecto), efectoEstimado: sum(scopes, f => f.efectoEstimado) };
    T.ac = T.acDirecto + global;
    T.avance = div(T.ev, T.bacConCO); T.avancePlan = div(T.pv, T.bacConCO);
    T.cpi = T.ac > 0 && T.ev ? T.ev / T.ac : null; T.spi = T.pv > 0 && T.ev ? T.ev / T.pv : null;
    T.eac = T.cpi ? T.bacConCO / T.cpi : T.bacConCO;
    T.semCPI = semaforo(ctx, T.cpi); T.semSPI = semaforo(ctx, T.spi);
    T.bacCompras = sum(scopes, f => f.bacCompras); T.evCompras = sum(scopes, f => f.evCompras);
    T.acCompras = sum(scopes, f => f.acComprableDirecto || 0) + globalComprable;
    T.cpiCompras = T.acCompras > 0 && T.evCompras ? T.evCompras / T.acCompras : null; T.semCPICompras = semaforo(ctx, T.cpiCompras);
    T.precioCop = usd ? T.precioConCO * trmCot : T.precioConCO;
    T.margenCot = T.precioCop - T.bacConCO; T.margenOper = T.precioCop - T.eac; T.margenProy = T.margenOper + T.efecto + T.efectoEstimado;
    T.margenCotPct = div(T.margenCot, T.precioCop); T.margenProyPct = div(T.margenProy, T.precioCop + T.efecto + T.efectoEstimado);
    T.pctFacturado = div(T.facturado, T.precioConCO); T.pctGastado = div(T.ac, T.bacConCO);
    T.inicial = { bac: T.bac, precio: T.precio }; T.conCO = { bac: T.bacConCO, precio: T.precioConCO };
    T.secciones = Object.fromEntries(SECCIONES.map(s => [s, sum(scopes, f => f.secciones[s])]));

    const fam = familias(ctx, items, compras);
    const res = { proyecto: p, version, usd, trmCot, trmRef, tasaUSD, prorrateo, corte: ctx.corte, scopes, total: T, compras, comprasGlobales, facturas, familias: fam };
    res.alertas = alertas(ctx, res);
    res.calidad = calidad(ctx, res);
    return res;
  }

  /* ---------- familias: presupuestado vs. comprado a nivel proyecto ---------- */
  function familias(ctx, items, compras) {
    const filas = new Map();
    const fila = id => { if (!filas.has(id)) { const f = ctx.idx.familia.get(id); filas.set(id, { id, nombre: f ? f.nombre : 'Sin clasificar', seccion: f ? f.seccion_referencia : null, presupuesto: 0, comprado: 0, enStock: 0, lineasCot: [], lineasCompra: [] }); } return filas.get(id); };
    for (const f of ctx.datos.familias || []) fila(f.id);
    for (const it of items) for (const m of (ctx.idx.materiales.get(it.id) || []).filter(x => (x.seccion || 'materials') === 'materials')) {
      const r = familiaDe(ctx, null, m.nombre, m.familia_id), f = fila(r.id || 'sin');
      const v = Number(m.parcial_cop) || 0; f.presupuesto += v; f.lineasCot.push({ ...m, item: it, origenFamilia: r.origen, valor: v });
    }
    for (const c of compras) for (const l of c.lineas) { const f = fila(l.familia || 'sin'); f.comprado += l.subtotal; if (l.estado_material === 'en_stock') f.enStock += l.subtotal; f.lineasCompra.push({ ...l, compra: c }); }
    /* presupuesto de las secciones contra las que se comparan las familias que no se cotizan como material */
    const secPres = {};
    for (const it of items) for (const s of ctx.idx.secciones.get(it.id) || []) secPres[s.seccion] = (secPres[s.seccion] || 0) + (Number(s.costo_cop) || 0);
    const lista = [...filas.values()].filter(f => f.presupuesto || f.comprado || f.id !== 'sin').map(f => ({
      ...f, diferencia: f.presupuesto - f.comprado, pctConsumido: div(f.comprado, f.presupuesto),
      noPresupuestado: f.comprado > 0 && !f.presupuesto,
      seccionPresupuesto: f.seccion && f.seccion !== 'materials' ? (secPres[f.seccion] || 0) : null
    }));
    const porSeccion = {};
    for (const f of lista) if (f.seccion && f.seccion !== 'materials') { const s = porSeccion[f.seccion] = porSeccion[f.seccion] || { seccion: f.seccion, presupuesto: secPres[f.seccion] || 0, comprado: 0, familias: [] }; s.comprado += f.comprado; s.familias.push(f.id); }
    return { lista, porSeccion: Object.values(porSeccion) };
  }

  /* ---------- alertas (banners amarillos) ---------- */
  function alertas(ctx, r) {
    const a = [], add = (tipo, n, mensaje, destino) => { if (n) a.push({ tipo, cantidad: n, mensaje, destino }); };
    /* "Hay 1 ítem pendiente…" / "Hay 3 ítems pendientes…" */
    const hay = (n, uno, varios) => `Hay ${n} ${n === 1 ? uno : varios}`;
    const sinGrupo = r.scopes.find(f => f.sinGrupo), nItems = sinGrupo ? sinGrupo.items.length : 0;
    add('items_sin_scope', nItems, hay(nItems, 'ítem de la cotización pendiente de asignar a un scope group.', 'ítems de la cotización pendientes de asignar a un scope group.'), 'SCOPES');
    const sinScope = r.compras.filter(c => !c.scope.id);
    const sinRepartir = r.compras.filter(c => c.reparto && c.scope.pct < 99.999);
    if (r.compras.some(c => c.reparto)) add('compras_sin_scope', sinRepartir.length, hay(sinRepartir.length, 'compra sin repartir completa en la pestaña Purchases.', 'compras sin repartir completas en la pestaña Purchases.'), 'COMPRAS');
    else add('compras_sin_scope', sinScope.length, hay(sinScope.length, 'compra sin scope asignado.', 'compras sin scope asignado.'), 'COMPRAS');
    const sugeridas = r.compras.filter(c => c.scope.origen === 'sugerida');
    add('scope_sugerido', sugeridas.length, hay(sugeridas.length, 'compra con scope leído de las notas, pendiente de confirmar.', 'compras con scope leído de las notas, pendientes de confirmar.'), 'COMPRAS');
    const sinFam = sum(r.familias.lista.filter(f => f.id === 'sin'), f => f.lineasCot.length + f.lineasCompra.length);
    add('sin_familia', sinFam, hay(sinFam, 'línea de material sin familia.', 'líneas de material sin familia.'), 'FAMILIAS');
    const facSinTrm = r.facturas.filter(f => f.valida && f.trmEstimada);
    add('facturas_sin_trm', facSinTrm.length, hay(facSinTrm.length, 'factura en USD sin TRM', 'facturas en USD sin TRM') + '. Se usa la TRM de referencia, marcada como estimada.', 'INGRESOS Y TRM');
    const comSinTrm = r.compras.filter(c => c.trmInfo.origen === 'falta');
    add('compras_sin_trm', comSinTrm.length, hay(comSinTrm.length, 'compra en USD sin TRM registrada.', 'compras en USD sin TRM registrada.'), 'COMPRAS');
    const viejos = r.scopes.filter(f => f.diasSinActualizar != null && f.diasSinActualizar > ctx.cfg.dias_milestones_al_dia);
    add('milestones_desactualizados', viejos.length, hay(viejos.length, 'scope', 'scopes') + ` con milestones sin actualizar hace más de ${ctx.cfg.dias_milestones_al_dia} días.`, 'SCOPES');
    const noPres = r.familias.lista.filter(f => f.noPresupuestado && f.id !== 'sin' && !(f.seccionPresupuesto > 0));
    add('no_presupuestado', noPres.length, hay(noPres.length, 'familia con compras pero sin presupuesto.', 'familias con compras pero sin presupuesto.'), 'FAMILIAS');
    return a;
  }

  /* ---------- calidad del dato ---------- */
  function calidad(ctx, r) {
    const valor = sum(r.compras, c => c.total);
    const conScope = sum(r.compras.filter(c => c.scope.id), c => c.total * (c.reparto ? Math.min(100, c.scope.pct) / 100 : 1));
    const confirmadas = sum(r.compras.filter(c => c.scope.id && (c.scope.origen === 'dato' || c.scope.origen === 'manual' || c.scope.origen === 'cronograma' || c.scope.origen === 'parcial')), c => c.total * (c.reparto ? Math.min(100, c.scope.pct) / 100 : 1));
    const lineas = r.familias.lista.flatMap(f => [...f.lineasCot.map(l => ({ v: l.valor, ok: f.id !== 'sin' })), ...f.lineasCompra.map(l => ({ v: l.subtotal, ok: f.id !== 'sin' }))]);
    const vTot = sum(lineas, l => l.v), vOk = sum(lineas.filter(l => l.ok), l => l.v);
    const conMs = r.scopes.filter(f => f.diasSinActualizar != null);
    const alDia = conMs.filter(f => f.diasSinActualizar <= ctx.cfg.dias_milestones_al_dia);
    const sinGrupo = r.scopes.find(f => f.sinGrupo);
    const itemsTot = sum(r.scopes, f => f.items.length);
    const q = {
      comprasConScope: div(conScope, valor), comprasConfirmadas: div(confirmadas, valor),
      materialesConFamilia: div(vOk, vTot), milestonesAlDia: div(alDia.length, conMs.length),
      itemsConScope: div(itemsTot - (sinGrupo ? sinGrupo.items.length : 0), itemsTot)
    };
    const partes = [q.comprasConScope, q.materialesConFamilia, q.milestonesAlDia].filter(v => v != null);
    q.indice = partes.length ? sum(partes, v => v) / partes.length : null;
    return q;
  }

  /* ---------- curva S: PV, EV y AC acumulados por semana ---------- */
  function curvaS(ctx, r) {
    const p = r.proyecto, t0 = dia(p.fecha_inicio), tFin = Math.max(dia(p.fecha_fin_plan) || 0, ctx.tCorte);
    const puntos = [];
    const fechasCompra = r.compras.map(c => ({ t: dia(c.fecha_solicitud), v: c.total }));
    for (let t = t0; ; t += 7 * DIA) {
      const tt = Math.min(t, tFin);
      const pv = sum(r.scopes.filter(f => !f.sinGrupo), f => (avancePlan(ctx, ctx.idx.ms.get(f.id) || [], tt, p.fecha_inicio) || 0) * f.bacConCO);
      let ev = null, ac = null;
      if (tt <= ctx.tCorte) {
        ev = sum(r.scopes.filter(f => !f.sinGrupo), f => avanceRealEn(ctx, ctx.idx.ms.get(f.id) || [], tt, p.fecha_inicio) * f.bacConCO);
        ac = sum(fechasCompra.filter(x => x.t <= tt), x => x.v);
      }
      puntos.push({ fecha: new Date(tt).toISOString().slice(0, 10), pv, ev, ac });
      if (tt >= tFin) break;
      if (t < ctx.tCorte && t + 7 * DIA > ctx.tCorte) { /* asegura un punto exacto en la fecha de corte */
        const tc = ctx.tCorte;
        puntos.push({ fecha: ctx.corte, pv: sum(r.scopes.filter(f => !f.sinGrupo), f => (avancePlan(ctx, ctx.idx.ms.get(f.id) || [], tc, p.fecha_inicio) || 0) * f.bacConCO), ev: r.total.ev, ac: sum(fechasCompra.filter(x => x.t <= tc), x => x.v) });
      }
    }
    return puntos;
  }

  /* ---------- foto semanal (snapshots) ---------- */
  function foto(ctx, r, fecha) {
    const f = fecha || ctx.corte;
    const fila = (x, sg) => ({ fecha: f, proyecto_id: r.proyecto.id, scope_group_id: sg, avance: x.avance, avance_planeado: x.avancePlan, ev: x.ev, pv: x.pv, ac: x.ac, cpi: x.cpi, spi: x.spi, eac: x.eac });
    return [fila(r.total, null), ...r.scopes.filter(s => !s.sinGrupo).map(s => fila(s, s.id))];
  }

  /* ---------- portafolio: una fila por proyecto ---------- */
  function evaluarPortafolio(ctx, op) {
    return (ctx.datos.proyectos || []).map(p => evaluarProyecto(ctx, p.id, op)).filter(Boolean);
  }

  global.Motor = { SECCIONES, SIN_SCOPE, norm, aNumero, leerConfig, crearContexto, familiaDe, scopeDeCompra, trmDeCompra, evaluarProyecto, evaluarPortafolio, curvaS, foto, semaforo };
})(typeof window !== 'undefined' ? window : globalThis);
