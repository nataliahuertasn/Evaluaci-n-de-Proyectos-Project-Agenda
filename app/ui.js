/* =====================================================================================
   PANTALLA · Módulo EVALUATION con el estilo de Project Agenda (Vue 3 + Vuetify 3).
   Solo lee datos a través de Adaptador y calcula con Motor.
   ===================================================================================== */
(function () {
  'use strict';
  if (typeof Vue === 'undefined' || typeof Vuetify === 'undefined') {
    document.getElementById('app').innerHTML = '<div style="font:16px Roboto,sans-serif;padding:40px;color:#b00">No se pudieron cargar las librerías de interfaz. Revisa la conexión a internet y vuelve a abrir el archivo.</div>';
    return;
  }
  const { createApp, reactive, computed, watch, markRaw, nextTick } = Vue;
  const vref = Vue.ref;

  /* ---------------- Formato colombiano ---------------- */
  function num(v, d = 0) {
    if (v == null || !isFinite(v)) return '—';
    const s = Math.abs(v).toFixed(d).split('.');
    const g = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    const cero = Number(Math.abs(v).toFixed(d)) === 0;
    return (v < 0 && !cero ? '-' : '') + g + (s[1] ? ',' + s[1] : '');
  }
  const pct = (v, d = 1) => (v == null || !isFinite(v) ? '—' : num(v * 100, d) + ' %');
  /* En el cronograma los meses van con su nombre corto en inglés (01 Jan 2026) para que no se confunda el día con el mes */
  const MES_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fechaMes = f => { if (!f) return '—'; const [y, m, d] = String(f).slice(0, 10).split('-'); return `${d} ${MES_EN[Number(m) - 1]} ${y}`; };
  const fecha = f => { if (!f) return '—'; const [y, m, d] = String(f).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const SECCION = { materials: 'Materials', engineering: 'Engineering & Design', fabrication: 'Fabrication Process', packing: 'Packing Materials', transportation: 'Transportation', installation: 'Installation', other: 'Other', sin_clasificar: 'Sin clasificar' };
  const DESTINO = { SCOPES: 'scopes', COMPRAS: 'compras', FAMILIAS: 'familias', 'INGRESOS Y TRM': 'ingresos' };
  const TABS_PROYECTO = [['details', 'Project details'], ['quotes', 'Quotes'], ['purchases', 'Purchases'], ['evaluation', 'Evaluation']];
  /* Dos pestañas: Cronograma y Estadísticas. Cada una tiene sus vistas internas; S.sub guarda la vista abierta. */
  const GRUPOS = {
    cronograma: [['cronograma', 'Diagrama de Gantt', 'mdi-chart-gantt'], ['mod', 'Mano de obra', 'mdi-account-hard-hat']],
    estadisticas: [['resumen', 'Resumen', 'mdi-view-dashboard-outline'], ['valor', 'Valor Ganado', 'mdi-chart-line'], ['scopes', 'Scopes', 'mdi-layers-outline'], ['familias', 'Familias', 'mdi-shape-outline'], ['compras', 'Compras', 'mdi-cart-outline'], ['ingresos', 'Ingresos y TRM', 'mdi-swap-horizontal'], ['calidad', 'Calidad del dato', 'mdi-check-decagram-outline']]
  };
  const SUBTABS = [['cronograma', 'Schedule'], ['estadisticas', 'Estadísticas']];
  const grupoDe = sub => (GRUPOS.cronograma.some(v => v[0] === sub) ? 'cronograma' : 'estadisticas');
  const ultimaVista = { cronograma: 'cronograma', estadisticas: 'resumen' };

  /* ---------------- Estado (lo editable se guarda en este navegador) ---------------- */
  const CLAVE = 'pa_evaluation_v2';   /* v2: cotización 3261.01 */
  let guardado = {};
  try { guardado = JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch (e) { guardado = {}; }
  const S = reactive({
    datos: markRaw(Adaptador.cargar()),
    vista: 'proyectos', pid: null, tab: 'evaluation', sub: 'resumen',
    moneda: 'COP', prorrateo: null, vistaScopes: 'milestones', abiertos: {},
    filtro: { estado: 'vivas', scope: '', texto: '', tipo: '' }, pagina: 1, porPagina: 50,
    dialogo: { abierto: false, tipo: null, id: null },
    config: guardado.config || {}, asignScope: guardado.asignScope || {}, asignFam: guardado.asignFam || {}, catalogos: guardado.catalogos || null,
    aviso: { ver: false, texto: '', color: '' }, errorDlg: { abierto: false, texto: '' },
    /* cronograma */
    crono: {}, escala: 'semanas', ganttAbiertos: {}, versionComp: null, fechaEval: null, rol: 'pm', segAbierto: null, segScopes: {}, dlgRepScope: { abierto: false, scope: null, filas: [] }, veAbiertos: {},
    selTarea: null, panelCot: false, anchoCot: 340, cotAbiertos: {}, pctFila: {}, pctRapido: 100, valorTxt: '', anchoTabla: 640, anchoNom: 250,
    dlgLB: { abierto: false, quien: '' },
    dlgRep: { abierto: false, t: null, avance: 0, actDur: '', inicio: null, fin: null, obs: '', evid: [] }, segSel: {},
    conf: { abierto: false, titulo: '', texto: '', si: null },
    propuesta: { motivo: '', solicitante: '' }, decision: {}, dlgHist: false, dlgDep: false, histFiltro: 'todo', dlgSol: { abierto: false, comentario: '' }
  });
  watch(() => [S.config, S.asignScope, S.asignFam, S.catalogos], () => {
    try { localStorage.setItem(CLAVE, JSON.stringify({ config: S.config, asignScope: S.asignScope, asignFam: S.asignFam, catalogos: S.catalogos })); } catch (e) { /* el navegador no permite guardar */ }
  }, { deep: true });
  const avisar = (t, color) => { if (color === 'error') { Object.assign(S.errorDlg, { abierto: true, texto: t }); return; } S.aviso.texto = t; S.aviso.color = color || ''; S.aviso.ver = true; };

  /* Fotos semanales de indicadores: se guardan solas una vez por semana (según la fecha de corte) */
  const CLAVE_FOTOS = 'pa_eval_fotos_v2';
  let fotosGuardadas = {};
  try { fotosGuardadas = JSON.parse(localStorage.getItem(CLAVE_FOTOS)) || {}; } catch (e) { fotosGuardadas = {}; }
  S.fotos = fotosGuardadas;
  watch(() => S.fotos, () => { try { localStorage.setItem(CLAVE_FOTOS, JSON.stringify(S.fotos)); } catch (e) { /* sin acceso */ } }, { deep: true });
  function semanaISO(f) { const d = new Date(String(f).slice(0, 10) + 'T00:00:00Z'); const dia = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dia + 3); const y = d.getUTCFullYear(); const s = 1 + Math.round(((d - new Date(Date.UTC(y, 0, 4))) / 864e5 - 3 + ((new Date(Date.UTC(y, 0, 4)).getUTCDay() + 6) % 7)) / 7); return y + '-S' + String(s).padStart(2, '0'); }

  /* ---------------- Cálculo: contexto y evaluación de todos los proyectos ---------------- */
  const datosEf = computed(() => {
    const d = S.datos, cat = JSON.parse(JSON.stringify(S.catalogos || {}));
    return { ...d, familias: cat.familias || d.familias, reglas_familia: cat.reglas_familia || d.reglas_familia, clasificacion: cat.clasificacion || d.clasificacion };
  });
  const ctx = computed(() => {
    const datos = datosEf.value, extra = JSON.parse(JSON.stringify(S.config));
    if (extra.pesos) extra.pesos = { ...Motor.leerConfig(datos).pesos, ...extra.pesos };
    return markRaw(Motor.crearContexto(datos, { config: extra, asignacionesScope: { ...S.asignScope }, asignacionesFamilia: { ...S.asignFam } }));
  });
  const prorrateoEf = computed(() => (S.prorrateo == null ? ctx.value.cfg.prorrateo_por_defecto : S.prorrateo));

  /* Cronogramas: se guardan en este navegador. La primera vez se carga el ejemplo de Pendry (492). */
  const CLAVE_CRONO = 'pa_eval_cronograma_v4';   /* v4: cada proyecto arranca con los scopes de su cotización, sin actividades */
  let cronoGuardado = null;
  try { cronoGuardado = JSON.parse(localStorage.getItem(CLAVE_CRONO)); } catch (e) { cronoGuardado = null; }
  if (cronoGuardado) for (const k of Object.keys(cronoGuardado)) if (!Cronograma.esModelo2(cronoGuardado[k])) delete cronoGuardado[k];
  S.crono = cronoGuardado || {};
  /* Washington 67: los scopes guardados antes de tener cotización se conectan con el ítem del mismo nombre */
  if (S.crono.W67) { const c = S.crono.W67, cat = Cronograma.catalogo(ctx.value, 'W67'); for (const e of [c.trabajo, ...(c.lineas_base || []).map(l => l.estructura)].filter(Boolean)) { let cambio = false; for (const t of e.tareas) if (t.fase && !(t.asignaciones || []).length) { const s = cat.scopes.find(x => x.nombre === t.nombre); if (s) { t.asignaciones = [{ tipo: 'scope', ref: s.id, pct: 100 }]; cambio = true; } } if (cambio) Cronograma.recalcular(e, cat); } }
  /* El cronograma siempre existe: si el proyecto no tiene uno, se cargan los scopes de su cotización aprobada */
  watch(() => S.pid, pid => { try { if (String(pid) === '7288' && !localStorage.getItem('pa_eval_crono_7288_v2')) { delete S.crono[pid]; localStorage.setItem('pa_eval_crono_7288_v2', '1'); } } catch (e) { /* sin acceso */ } if (pid && ctx.value.idx.proyecto.has(String(pid)) && (!S.crono[pid] || (!(S.crono[pid].trabajo && S.crono[pid].trabajo.tareas || []).length && !(S.crono[pid].lineas_base || []).length && !(S.crono[pid].reportes || []).length))) S.crono[pid] = String(pid) === 'W67' ? Cronograma.cronogramaWashington(ctx.value, pid) : Cronograma.desdeCotizacion(ctx.value, pid); }, { immediate: true });

  /* ---------- Mano de obra directa: reporte mensual por proyecto (Diseño, Ingeniería, Operaciones) y su reparto entre scopes ----------
     S.mod.reportes[periodo] = { filas: [{ proyecto_id, nombre, diseno, ingenieria, operaciones, total }], sinCoincidir, cargado, por, archivo }
     S.mod.reparto[pid][periodo] = { diseno: [{ scope, pct }], ingenieria: [...], operaciones: [...], log: [], cerrado }
     S.mod.correos = avisos enviados al Project Manager (simulados en la maqueta) */
  /* Compras registradas con el botón New (se guardan en este navegador): S.comprasNuevas[pid] = [compra] */
  const CLAVE_CN = 'pa_eval_compras_nuevas_v1';
  let cnGuardadas = null;
  try { cnGuardadas = JSON.parse(localStorage.getItem(CLAVE_CN)); } catch (e) { cnGuardadas = null; }
  Object.assign(S, { comprasNuevas: cnGuardadas || {} });
  watch(() => S.comprasNuevas, () => { try { localStorage.setItem(CLAVE_CN, JSON.stringify(S.comprasNuevas)); } catch (e) { /* sin acceso */ } }, { deep: true });
  const comprasDe = pid => { const r = evals.value[String(pid)]; return [...(r ? r.compras : []), ...(S.comprasNuevas[String(pid)] || [])]; };
  /* Washington 67: si su cronograma se guardó antes de tener compras de ejemplo, se le carga el reparto de ejemplo */
  if (S.crono.W67 && !S.crono.W67.compras) Object.assign(S.crono.W67, Cronograma.comprasDemoWashington());
  const CLAVE_MOD = 'pa_eval_mod_v1';
  let modGuardado = null;
  try { modGuardado = JSON.parse(localStorage.getItem(CLAVE_MOD)); } catch (e) { modGuardado = null; }
  Object.assign(S, { mod: modGuardado && modGuardado.reportes ? modGuardado : { reportes: {}, reparto: {}, correos: [] }, modPeriodo: null, modFoco: null, arrastreAv: null, modArea: 'diseno', modAbiertos: {}, modoAv: false, avBorrador: {}, dlgPdf: false, dlgMod: { abierto: false, paso: 1, periodo: '', filas: [], archivo: '' } });
  /* una sola vez: Washington 67 queda sin mano de obra cargada, para cargarla en vivo en la reunión */
  try {
    if (!localStorage.getItem('pa_eval_mod_sin_w67')) {
      for (const [per, rep] of Object.entries(S.mod.reportes)) { rep.filas = (rep.filas || []).filter(f => f.proyecto_id !== 'W67'); if (!rep.filas.length) delete S.mod.reportes[per]; }
      delete S.mod.reparto.W67;
      S.mod.correos = (S.mod.correos || []).filter(c => c.pid !== 'W67');
      localStorage.setItem(CLAVE_MOD, JSON.stringify(S.mod)); localStorage.setItem('pa_eval_mod_sin_w67', '1');
    }
  } catch (e) { /* sin acceso */ }
  watch(() => S.mod, () => { try { localStorage.setItem(CLAVE_MOD, JSON.stringify(S.mod)); } catch (e) { /* sin acceso */ } }, { deep: true });
  const AREAS_MOD = [['diseno', 'Diseño', 'mdi-pencil-ruler', '#7e57c2'], ['ingenieria', 'Ingeniería', 'mdi-cog-outline', '#1976d2'], ['operaciones', 'Operaciones', 'mdi-hammer-wrench', '#ef6c00']];
  const NOMBRE_ESTADO_MOD = { pendiente: 'Pendiente de asignación', parcial: 'Asignación parcial', completa: 'Asignación completa' };
  const MESES_MOD = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const nombrePeriodo = p => (p ? MESES_MOD[Number(p.slice(5, 7)) - 1] + ' ' + p.slice(0, 4) : '');
  const modDe = pid => Object.entries(S.mod.reportes).map(([periodo, rep]) => ({ periodo, rep, fila: rep.filas.find(x => x.proyecto_id === String(pid)) })).filter(x => x.fila).sort((a, b) => a.periodo.localeCompare(b.periodo));
  const VACIO_MOD = () => ({ diseno: [], ingenieria: [], operaciones: [], log: [], cerrado: false });
  const leerRepartoMOD = (pid, per) => (S.mod.reparto[pid] && S.mod.reparto[pid][per]) || VACIO_MOD();
  const repartoMOD = (pid, per) => { const r = S.mod.reparto; if (!r[pid]) r[pid] = {}; if (!r[pid][per]) r[pid][per] = VACIO_MOD(); return r[pid][per]; };
  const sumaMOD = (rp, k) => (rp[k] || []).reduce((a, f) => a + (Number(f.pct) || 0), 0);
  function estadoMOD(pid, per) {
    const m = modDe(pid).find(x => x.periodo === per); if (!m) return null;
    const rp = leerRepartoMOD(pid, per); let total = 0, asignado = 0, completas = 0, conAlgo = 0;
    for (const [k] of AREAS_MOD) { const v = Number(m.fila[k]) || 0, pc = Math.min(100, sumaMOD(rp, k)); total += v; asignado += v * pc / 100; if (v <= 0 || pc >= 99.999) completas++; if (pc > 0) conAlgo++; }
    return { periodo: per, total, asignado, pendiente: Math.max(0, total - asignado), estado: completas === AREAS_MOD.length ? 'completa' : conAlgo ? 'parcial' : 'pendiente', cerrado: !!rp.cerrado };
  }
  /* Mano de obra repartida a cada scope ('S:' + id): todos los períodos, o los que empezaron hasta la fecha t */
  /* Mano de obra repartida: cada fila va a su paquete (actividad) o, si es "Todo el scope", al scope.
     Vista del Schedule: el paquete suma también en su scope. Valor ganado (modoEVM): solo en el paquete, o en el scope si no tiene paquete,
     porque allá el scope ya suma sus paquetes. m.origen guarda de qué área y período viene cada costo. */
  function costoMOD(pid, t, modoEVM) {
    const m = new Map(), origen = new Map(); m.origen = origen;
    const sumar = (k, v, o) => { m.set(k, (m.get(k) || 0) + v); if (!origen.has(k)) origen.set(k, []); origen.get(k).push(o); };
    for (const x of modDe(pid)) {
      if (t != null && Cronograma.dia(x.periodo + '-01') > t) continue;
      const rp = leerRepartoMOD(pid, x.periodo);
      for (const [k, nombre] of AREAS_MOD) {
        const v = Number(x.fila[k]) || 0;
        for (const f of rp[k] || []) {
          const val = v * (Number(f.pct) || 0) / 100; if (!val) continue;
          const o = { area: nombre, periodo: x.periodo, pct: Number(f.pct) || 0, valor: val };
          if (f.actividad) { sumar(f.actividad, val, o); if (!modoEVM && f.scope) sumar('S:' + f.scope, val, o); }
          else if (f.scope) sumar('S:' + f.scope, val, o);
        }
      }
    }
    return m;
  }
  const abrirMOD = (pid, per) => { abrirProyecto(pid); S.sub = 'mod'; S.modPeriodo = per || null; };
  watch(() => S.crono, () => { try { localStorage.setItem(CLAVE_CRONO, JSON.stringify(S.crono)); } catch (e) { /* sin acceso */ } }, { deep: true });

  /* Si el proyecto tiene línea base, los indicadores de Valor Ganado salen del cronograma; si no, de los milestones */
  /* Estadísticas usa el mismo reparto de compras que el Actual Cost del cronograma (pestaña Purchases).
     Cada scope del cronograma pasa su % al scope de la cotización del que sale su presupuesto. */
  function repartoCrono(c, pid) {
    const cr = S.crono[String(pid)]; if (!cr) return undefined;
    const e = Cronograma.visible(cr); if (!e) return undefined;
    const cat = Cronograma.catalogo(c, pid), destino = new Map();
    for (const t of e.tareas.filter(x => x.fase)) {
      const pesos = new Map();
      for (const a of t.asignaciones || []) {
        const sc = a.tipo === 'scope' ? cat.scope.get(a.ref) : null, pa = a.tipo === 'concepto' ? cat.partida.get(a.ref) : null;
        const sg = sc ? sc.id : pa ? pa.scope : null, v = (Number(a.pct) || 0) / 100 * (sc ? sc.presupuesto : pa ? pa.valor : 0);
        if (sg && v > 0) pesos.set(sg, (pesos.get(sg) || 0) + v);
      }
      const tot = [...pesos.values()].reduce((x, y) => x + y, 0);
      destino.set(t.id, tot ? [...pesos].map(([sg, v]) => [sg === '__sueltos' ? Motor.SIN_SCOPE : sg, v / tot]) : []);
    }
    const out = {};
    for (const [id, filas] of Object.entries(cr.compras || {})) {
      const m = new Map();
      for (const f of filas || []) for (const [sg, w] of destino.get(f.scope) || []) m.set(sg, (m.get(sg) || 0) + (Number(f.pct) || 0) * w);
      out[String(id)] = [...m].map(([sg, pct]) => ({ sg, pct }));
    }
    return out;
  }
  const evals = computed(() => {
    const c = ctx.value;
    return markRaw(Object.fromEntries((S.datos.proyectos || []).map(p => {
      const op = { prorrateo: prorrateoEf.value, reparto: repartoCrono(c, p.id) };
      let r = Motor.evaluarProyecto(c, p.id, op);
      const cr = S.crono[String(p.id)];
      if (r && cr && cr.lineas_base && cr.lineas_base.length) r = Cronograma.aplicarAEvaluacion(r, Cronograma.evaluar(cr, Cronograma.vigente(cr).estructura, c.corte, c.cfg, [...r.compras, ...(S.comprasNuevas[String(p.id)] || [])], costoMOD(p.id, Cronograma.dia(c.corte), true)), cr);
      return [String(p.id), r];
    })));
  });
  const R = computed(() => evals.value[S.pid] || null);
  function tomarFoto(r, origen) {
    const filas = Motor.foto(ctx.value, r).map(f => ({ ...f, semana: semanaISO(f.fecha), origen }));
    const lista = (S.fotos[r.proyecto.id] || []).filter(f => f.fecha !== filas[0].fecha);
    S.fotos[r.proyecto.id] = [...lista, ...filas].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  }
  /* Foto automática: si en la semana de la fecha de corte todavía no hay foto del proyecto, se toma una */
  watch(evals, ev => {
    for (const r of Object.values(ev)) {
      if (!r) continue;
      const sem = semanaISO(r.corte);
      if (!(S.fotos[r.proyecto.id] || []).some(f => f.semana === sem)) tomarFoto(r, 'automática');
    }
  }, { immediate: true });

  /* Dinero según el interruptor de moneda. En USD usa la TRM de la cotización; si el proyecto es nacional usa la TRM de referencia y lo marca con * */
  function dinero(vCop, r, compacto) {
    r = r || R.value;
    if (vCop == null || !isFinite(vCop)) return '—';
    if (S.moneda === 'USD') {
      const t = r && r.tasaUSD; if (!t) return '—';
      const v = vCop / t;
      return (compacto && Math.abs(v) >= 1e6 ? num(v / 1e6, 2) + ' M' : num(v, compacto ? 0 : 2)) + ' $' + (r.usd ? '' : '*');
    }
    return (compacto && Math.abs(vCop) >= 1e6 ? num(vCop / 1e6, 1) + ' M' : num(vCop)) + ' COP';
  }
  const enMoneda = (vCop, r) => { r = r || R.value; return vCop == null ? null : S.moneda === 'USD' ? (r && r.tasaUSD ? vCop / r.tasaUSD : null) : vCop; };
  const ventaOriginal = (v, p) => p.moneda_venta === 'USD' ? num(v, 2) + ' $' : num(v) + ' COP';
  const nombreScope = id => { const s = (S.datos.scope_groups || []).find(x => x.id === id); return s ? s.nombre : (id === Motor.SIN_SCOPE ? 'Ítems sin scope group' : 'Global (sin scope)'); };
  const nombreFamilia = id => { if (!id) return 'Sin clasificar'; const f = (datosEf.value.familias || []).find(x => x.id === id); return f ? f.nombre : id; };
  const claveFamilia = (codigo, texto) => codigo ? 'codigo:' + codigo : 'texto:' + Motor.norm(texto);
  function asignarFamilia(codigo, texto, fam) { const k = claveFamilia(codigo, texto); if (fam) S.asignFam[k] = fam; else delete S.asignFam[k]; }
  function asignarScope(compraId, valor) { if (valor === undefined) delete S.asignScope[compraId]; else S.asignScope[compraId] = valor; }
  const irReparto = c => { S.irCompra = String(c.id); S.tab = 'purchases'; };
  const abrirProyecto = id => { S.pid = String(id); S.vista = 'detalle'; S.tab = 'evaluation'; S.sub = 'cronograma'; S.abiertos = {}; S.versionComp = null; S.fechaEval = null; S.segAbierto = null; S.panelCot = false; window.scrollTo(0, 0); };
  const irA = destino => { S.sub = DESTINO[destino] || 'calidad'; window.scrollTo(0, 0); };

  /* ---------------- Componentes base ---------------- */
  const Kpi = {
    props: ['icono', 'color', 'etiqueta', 'valor', 'sub', 'ayuda'],
    template: `<div class="kpi"><div class="cuadro" :style="{ background: color }"><v-icon color="white" size="30">{{ icono }}</v-icon></div>
      <div style="min-width:0"><div class="lbl">{{ etiqueta }}<ayuda v-if="ayuda" :k="ayuda"></ayuda></div><div class="val"><slot>{{ valor }}</slot></div><div class="sub" v-if="sub">{{ sub }}</div></div></div>`
  };
  /* ---------------- Ayuda de cada tarjeta: qué significa y cómo se calcula ---------------- */
  const AYUDA = {
    proyectosActivos: { que: 'Cuántos proyectos siguen en ejecución.', como: 'Se cuentan los proyectos cuyo estado no es "Cerrado".' },
    enRojo: { que: 'Cuántos proyectos están gastando bastante más de lo que vale el trabajo que han hecho.', como: 'Se cuentan los proyectos cuyo índice de rendimiento del costo está por debajo del límite rojo de Configuración (0,85). El índice de rendimiento del costo es el valor ganado dividido entre el costo real.' },
    margenTotal: { que: 'Lo que se espera ganar entre todos los proyectos activos, con lo que se sabe hoy.', como: 'Para cada proyecto: precio de venta en pesos, más la ganancia o pérdida por el dólar, menos el costo estimado al terminar. Luego se suman todos los proyectos. El porcentaje es esa suma dividida entre la venta total. Los proyectos vendidos en dólares se pasan a pesos con la tasa de cambio de su cotización.' },
    avance: { que: 'Qué parte del trabajo del proyecto está terminada, según los milestones.', como: 'En cada scope: se multiplica el peso de cada hito por su porcentaje completado y se suman. En el proyecto: el valor ganado dividido entre el presupuesto total, así un scope grande pesa más que uno pequeño. El avance "Planeado" sale de las fechas planeadas de los hitos: cada hito avanza en línea recta entre la fecha del hito anterior y la suya.' },
    cpi: { que: 'Índice de rendimiento del costo: cuánto trabajo se obtiene por cada peso gastado. 1,00 quiere decir que se gasta justo lo presupuestado; 0,90 quiere decir que cada peso gastado rinde 90 centavos de trabajo.', como: 'Valor ganado dividido entre costo real. El valor ganado es el avance multiplicado por el presupuesto total. El costo real es la suma de las compras del proyecto; si el prorrateo está encendido, las compras sin scope se reparten entre los scopes. El índice de compras compara solo las secciones Materials, Packing y Transportation contra las compras de esas familias, porque la mano de obra propia todavía no se registra.' },
    spi: { que: 'Índice de rendimiento del plazo: si el proyecto va adelantado o atrasado frente al plan. 1,00 quiere decir al día; por debajo de 1 quiere decir atrasado.', como: 'Valor ganado dividido entre valor planeado. El valor planeado es el avance que se esperaba tener a hoy, según las fechas planeadas de los hitos, multiplicado por el presupuesto total.' },
    eac: { que: 'Costo estimado al terminar: cuánto costará el proyecto al final si sigue rindiendo igual que hasta hoy.', como: 'Presupuesto total dividido entre el índice de rendimiento del costo. Si todavía no hay costo real, se toma el presupuesto total.' },
    margenProy: { que: 'Lo que se espera ganar al terminar el proyecto, incluida la ganancia o pérdida que ya dejó el dólar.', como: 'Margen proyectado = (precio de venta en pesos − costo estimado al terminar + ganancia o pérdida por el dólar) dividido entre (precio de venta en pesos + ganancia o pérdida por el dólar). El margen cotizado es (precio de venta en pesos − presupuesto total) dividido entre el precio de venta en pesos.' },
    efectoTRM: { que: 'Lo que se ganó o perdió solo porque el dólar cambió frente a la tasa de cambio usada en la cotización. No depende de cómo se ejecutó el proyecto.', como: 'Para cada factura en dólares: dólares facturados × (tasa de cambio del día de la factura − tasa de cambio de la cotización). Luego se suman. Las proformas no cuentan. Las facturas que no tienen tasa de cambio se calculan con la tasa de referencia de Configuración y se muestran aparte como estimadas.' },
    precio: { que: 'Valor total vendido al cliente.', como: 'Suma del precio de venta de los ítems de la cotización aprobada, más los change orders aprobados.' },
    facturado: { que: 'Lo que ya se le facturó al cliente.', como: 'Suma de las facturas GOOD y SERVICE, sin las proformas. El porcentaje es lo facturado dividido entre el precio del proyecto.' },
    efectoCambiario: { que: 'Ganancia o pérdida en pesos por facturar en dólares con una tasa de cambio distinta a la de la cotización.', como: 'Para cada factura: dólares facturados × (tasa de cambio de la factura − tasa de cambio de la cotización). Se suman todas las facturas que tienen tasa de cambio, sin las proformas.' },
    efectoEstimado: { que: 'Ganancia o pérdida por el dólar de las facturas que no tienen tasa de cambio registrada. Es una estimación.', como: 'Dólares facturados × (tasa de cambio de referencia − tasa de cambio de la cotización). La tasa de cambio de referencia se cambia en Configuración.' },
    indiceCalidad: { que: 'Qué tan completos y al día están los datos del proyecto. Mientras más alto, más confiables son los indicadores.', como: 'Promedio de tres porcentajes: compras con scope, materiales con familia y scopes con milestones al día.' },
    comprasScope: { que: 'Qué parte de lo comprado ya sabe a qué scope pertenece.', como: 'Valor de las compras con scope (sugerido o confirmado) dividido entre el valor de todas las compras. "Confirmadas" cuenta solo las que vienen asignadas en el sistema o se asignaron a mano.' },
    materialesFamilia: { que: 'Qué parte del material cotizado y comprado ya tiene familia.', como: 'Valor de las líneas que tienen familia dividido entre el valor de todas las líneas de material, cotizadas y compradas.' },
    milestonesAlDia: { que: 'Qué scopes tienen los milestones actualizados recientemente.', como: 'Scopes con milestones actualizados en los últimos días definidos en Configuración, divididos entre todos los scopes que tienen milestones.' },
    curvaS: { que: 'Compara en el tiempo tres líneas: lo que se planeó, lo que vale el trabajo hecho y lo que se ha gastado.', como: 'Valores acumulados semana a semana. Valor planeado = avance planeado × presupuesto total. Valor ganado = avance real × presupuesto total. Costo real = compras hechas hasta esa fecha. Si la línea del costo real va por encima de la del valor ganado, se está gastando más de lo que vale lo hecho. Si la del valor ganado va por debajo de la del valor planeado, el proyecto va atrasado.' },
    margenOpTrm: { que: 'Separa cuánto margen se movió por la ejecución del proyecto y cuánto por el dólar.', como: 'Margen cotizado + efecto de la ejecución (presupuesto total − costo estimado al terminar) + ganancia o pérdida por el dólar = margen proyectado.' },
    facturadoAvance: { que: 'Muestra lado a lado lo avanzado, lo facturado y lo gastado, sin mezclarlos.', como: 'Avance = valor ganado dividido entre presupuesto total. Facturado = lo facturado dividido entre el precio de venta. Gastado = costo real dividido entre presupuesto total.' },
    cotizacionCO: { que: 'Compara la cotización aprobada sola contra la cotización con los change orders.', como: 'Cada change order aprobado suma su costo y su precio al scope al que está ligado.' },
    tendencia: { que: 'Cómo han cambiado semana a semana el índice de rendimiento del costo y el índice de rendimiento del plazo.', como: 'Cada foto semanal guarda el valor ganado dividido entre el costo real (rendimiento del costo) y el valor ganado dividido entre el valor planeado (rendimiento del plazo). Con menos de dos fotos, la tendencia se reconstruye con las fechas de los milestones y de las compras, desde que el proyecto lleva 15 % de valor ganado.' },
    familiasG: { que: 'Compara, para cada familia de material, lo presupuestado contra lo comprado.', como: 'Presupuestado = suma de los parciales de los materiales cotizados de esa familia. Comprado = suma de los subtotales de las líneas de compra de esa familia. Porcentaje consumido = comprado dividido entre presupuestado.' },
    familiasSeccion: { que: 'Pintura, servicios, consumibles y logística no aparecen como material en la cotización, así que se comparan contra su sección de costo.', como: 'Diferencia = presupuesto de la sección − compras de las familias que corresponden a esa sección. Qué familia corresponde a qué sección se define en Configuración.' },
    facturadoScope: { que: 'Muestra, por scope, si la facturación va adelantada o atrasada frente al avance.', como: 'Porcentaje facturado = lo facturado del scope dividido entre su precio. Si supera al avance por más de 10 puntos es "Facturación adelantada"; si queda 10 puntos o más por debajo, "Facturación atrasada".' },
    pendSugeridas: { que: 'Compras a las que se les leyó el scope en las notas ("Scope: …"), pero que nadie ha confirmado.', como: 'Se compara el texto que sigue a "Scope:" con el nombre y los otros nombres de cada scope group, y gana la coincidencia más larga. "Confirmar todas" las deja como asignación manual.' },
    pendSinScope: { que: 'Compras que no se pudieron ligar a ningún scope. Cuentan en el costo del proyecto, pero no en el de un scope, salvo que el prorrateo esté encendido.', como: 'Son las compras que no tienen scope en el sistema, no traen "Scope:" reconocible en las notas y no tienen asignación manual.' },
    pendSinFamilia: { que: 'Materiales que no caen en ninguna familia, ni por la tabla maestra ni por las palabras clave.', como: 'Se agrupan por código del material (compras) o por texto (cotización). La familia que elijas aquí entra a la tabla maestra y se aplica en todos los proyectos.' },
    pendItems: { que: 'Ítems de la cotización que no pertenecen a ningún scope group, así que no tienen milestones ni avance.', como: 'Son los ítems de la cotización aprobada sin scope group. Su costo sí suma al presupuesto total del proyecto.' },
    pendMilestones: { que: 'Scopes con milestones que no se han actualizado recientemente, así que su avance puede estar desactualizado.', como: 'Días entre la fecha de corte y la última actualización de sus milestones, mayor que el límite definido en Configuración.' },
    pendFacturas: { que: 'Facturas en dólares que no tienen tasa de cambio registrada.', como: 'Su ganancia o pérdida por el dólar se estima con la tasa de cambio de referencia de Configuración y se muestra aparte como estimada.' },
    pendComprasTrm: { que: 'Compras negociadas en dólares que no tienen tasa de cambio, ni en el campo ni en las notas.', como: 'No cambia el costo, porque las compras se registran en pesos. Es solo una alerta sobre la calidad del dato.' },
    /* Cronograma y Valor Ganado */
    avanceCrono: { que: 'Qué parte del trabajo del proyecto está terminada, medida con los reportes de avance de cada actividad de trabajo.', como: 'Valor ganado dividido entre el presupuesto total de la línea base. El valor ganado de cada actividad es su presupuesto por su porcentaje de avance físico. El avance "Planeado" es el valor planeado dividido entre el presupuesto total, según las fechas del cronograma.' },
    vgPresupuesto: { que: 'Presupuesto total del proyecto según la línea base: la suma del presupuesto de todos los actividades.', como: 'Suma del presupuesto asignado a cada actividad en la versión de la línea base que estás comparando.' },
    vgPV: { que: 'Valor planeado: cuánto trabajo debería estar hecho a la fecha de evaluación según el cronograma, expresado en pesos del presupuesto.', como: 'Para cada actividad: presupuesto × (días transcurridos desde su inicio planeado ÷ duración planeada), sin pasar del 100 %. Luego se suman las actividades.' },
    vgEV: { que: 'Valor ganado: cuánto vale, a precios del presupuesto, el trabajo que realmente está hecho. No es plata gastada ni cobrada.', como: 'Para cada actividad: presupuesto × porcentaje de avance físico del último reporte hasta la fecha de evaluación. Luego se suman las actividades.' },
    vgAC: { que: 'Costo real: lo que de verdad se ha gastado.', como: 'Suma del costo real acumulado del último reporte de cada actividad hasta la fecha de evaluación. Incluye el costo de actividades que no existen en la versión comparada.' },
    vgCPI: { que: 'Índice de rendimiento del costo: cuánto trabajo se obtiene por cada peso gastado. 1,00 quiere decir que se gasta justo lo presupuestado; 0,90 quiere decir que cada peso gastado rinde 90 centavos de trabajo.', como: 'Valor ganado dividido entre costo real.' },
    vgSPI: { que: 'Índice de rendimiento del plazo: si el trabajo va adelantado o atrasado frente al cronograma. 1,00 quiere decir al día; por debajo de 1 quiere decir atrasado.', como: 'Valor ganado dividido entre valor planeado.' },
    vgCV: { que: 'Variación del costo: cuánta plata se ha ahorrado (positivo) o se ha gastado de más (negativo) por el trabajo hecho.', como: 'Valor ganado menos costo real.' },
    vgSV: { que: 'Variación del plazo, expresada en pesos: cuánto trabajo hay adelantado (positivo) o atrasado (negativo) frente al cronograma.', como: 'Valor ganado menos valor planeado.' },
    vgEAC: { que: 'Costo estimado al terminar: cuánto costará el proyecto al final si sigue rindiendo igual que hasta hoy.', como: 'Presupuesto total dividido entre el índice de rendimiento del costo. Si todavía no hay costo real, es el presupuesto total. Si hay costo pero ningún avance, es el costo real más todo el presupuesto.' },
    vgETC: { que: 'Costo por terminar: cuánta plata falta por gastar para acabar el proyecto.', como: 'Costo estimado al terminar menos costo real.' },
    vgVAC: { que: 'Variación al terminar: cuánto quedará por debajo (positivo) o por encima (negativo) del presupuesto el proyecto al final.', como: 'Presupuesto total menos costo estimado al terminar.' },
    vgCurva: { que: 'Compara en el tiempo lo planeado en el cronograma, lo que vale el trabajo hecho y lo que se ha gastado.', como: 'Valores acumulados semana a semana. La línea punteada es el valor planeado de la línea base original, para ver cuánto se movió el plan con los cambios aprobados.' },
    vgVersiones: { que: 'Muestra el mismo avance y el mismo costo medidos contra cada versión aprobada de la línea base.', como: 'El valor ganado y el valor planeado se recalculan con el presupuesto y las fechas de cada versión. El costo real es el mismo en todas.' },
    vgHistorico: { que: 'Cómo estaba el proyecto al cierre de cada mes.', como: 'Para cada cierre de mes se usan solo los reportes hechos hasta esa fecha y la versión de la línea base que estás comparando.' },
    crPresupuesto: { que: 'Presupuesto aprobado del proyecto: el costo de la cotización ganada. Es la bolsa que se reparte entre las actividades del cronograma.', como: 'Suma del costo de los ítems de la cotización aprobada. Asignado = suma del presupuesto de las actividades. Por asignar = aprobado menos asignado.' },
    segAvance: { que: 'Avance físico: qué parte del trabajo de la actividad está terminada, según el último reporte. Se compara con el avance planeado (línea naranja).', como: 'Lo reporta el responsable de la actividad. El avance planeado es la fracción de días transcurridos entre el inicio y el fin planeados.' },
    segConsumido: { que: 'Presupuesto consumido: qué parte del presupuesto de la actividad ya se gastó. No es lo mismo que el avance: se puede gastar el 60 % habiendo hecho solo el 40 %.', como: 'Costo real acumulado dividido entre el presupuesto de la actividad.' }
  };
  const Ayuda = {
    props: ['k'],
    computed: { a() { return AYUDA[this.k] || { que: '', como: '' }; } },
    template: `<v-tooltip location="top" max-width="400" :open-delay="150">
      <template v-slot:activator="{ props }"><v-icon v-bind="props" size="17" color="grey-darken-1" style="cursor:help;vertical-align:-3px;margin-left:2px" aria-label="Qué significa y cómo se calcula">mdi-help-circle-outline</v-icon></template>
      <div style="font-size:13px;line-height:1.45;text-transform:none;letter-spacing:0"><div><b>Qué significa:</b> {{ a.que }}</div><div style="margin-top:6px"><b>Cómo se calcula:</b> {{ a.como }}</div></div>
    </v-tooltip>`
  };
  const Sem = { props: ['v', 's', 'texto'], template: `<span class="sem" :class="s || 'sin_dato'">{{ texto || (v == null ? 'Sin dato' : num(v, 2)) }}</span>` };
  const Est = { props: ['e'], template: `<span class="est" :class="e">{{ e }}</span>` };
  const Org = {
    props: ['o'],
    computed: { t() { return { sugerida: 'sugerido', manual: 'manual', dato: 'sistema', regla: 'regla', sin: 'pendiente', no_reconocido: 'no reconocido', cronograma: 'repartida en el cronograma', parcial: 'repartida en parte', sin_repartir: 'sin repartir', estimada: 'estimada', notas: 'de notas' }[this.o] || this.o; } },
    template: `<span class="org" :class="o">{{ t }}</span>`
  };
  const Banner = {
    props: ['a'],
    computed: { html() { return esc(this.a.mensaje).replace(/^Hay (\d+)/, 'Hay <b>$1</b>'); } },
    template: `<div class="pa-banner"><v-icon color="#f0b429" size="26">mdi-alert</v-icon><span v-html="html"></span><a class="review" @click="irA(a.destino)">REVIEW</a></div>`
  };
  const Barra = {
    props: ['v', 'b', 'color'],
    template: `<div class="barra"><div class="t"><i :style="{ width: Math.min(Math.max(v || 0, 0), 1) * 100 + '%', background: color || '' }"></i><i v-if="b != null" class="b" :style="{ width: Math.min(Math.max(b, 0), 1) * 100 + '%' }"></i></div><span>{{ pct(v, 0) }}</span></div>`
  };
  const Grafica = {
    props: { opcion: Object, alto: { type: Number, default: 330 } },
    template: `<div ref="el" :style="{ height: alto + 'px', width: '100%' }"></div>`,
    mounted() {
      if (typeof echarts === 'undefined') { this.$refs.el.innerHTML = '<p class="pa-nota">No cargó la librería de gráficas.</p>'; return; }
      this.c = echarts.init(this.$refs.el); this.c.setOption(this.opcion, true);
      this.ro = new ResizeObserver(() => this.c && this.c.resize()); this.ro.observe(this.$refs.el);
      if (this.$attrs.onClicbarra) this.c.on('click', p => this.$emit('clicbarra', p));
    },
    emits: ['clicbarra'],
    watch: { opcion(o) { this.c && this.c.setOption(o, true); } },
    beforeUnmount() { this.ro && this.ro.disconnect(); this.c && this.c.dispose(); }
  };
  const ejeTiempo = { type: 'time', axisLabel: { color: '#777', fontSize: 11, formatter: v => { const d = new Date(v); return ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][d.getUTCMonth()] + ' ' + String(d.getUTCFullYear()).slice(2); } }, axisLine: { lineStyle: { color: '#bbb' } }, splitLine: { show: false } };
  const tooltip = { backgroundColor: '#fff', borderColor: '#ccc', textStyle: { color: '#222', fontSize: 12.5 } };

  /* ---------------- Listado de proyectos ---------------- */
  /* ---------------- Tablero de proyectos: igual a Project Agenda (lo nuevo vive dentro de cada proyecto) ---------------- */
  const Proyectos = {
    setup() {
      const filas = computed(() => Object.values(evals.value).map(r => {
        const p = r.proyecto, usd = p.moneda_venta === 'USD', precio = Number(r.total.precioConCO) || Number(p.precio_contrato) || 0, fact = Number(r.total.facturado) || 0;
        return { r, p, usd, precio, fact, pct: precio ? fact / precio : 0, saldo: precio - fact };
      }));
      const f = reactive({ ref: '', sap: '', nom: '', cli: '', acc: '', pm: '', col: '', precio: '', fact: '' });
      const tiene = (v, q) => !q || Motor.norm(v).includes(Motor.norm(q));
      const vistas = computed(() => filas.value.filter(x => tiene(x.p.id, f.ref) && tiene(x.p.codigo_sap, f.sap) && tiene(x.p.nombre, f.nom) && tiene(x.p.cliente, f.cli) && tiene(x.p.account_manager || '', f.acc) && tiene(x.p.pm, f.pm) && tiene(x.p.colaboradores || '', f.col) && tiene(String(Math.round(x.precio)), f.precio) && tiene(String(Math.round(x.fact)), f.fact)));
      const saldo = mon => { const l = filas.value.filter(x => x.usd === (mon === 'USD')); return { n: l.length, v: l.reduce((a, x) => a + x.saldo, 0) }; };
      const modPendiente = pid => { const l = modDe(pid); const m = l.length ? estadoMOD(pid, l[l.length - 1].periodo) : null; return m && m.estado !== 'completa' ? m : null; };
      const abrirCargaMOD = () => Object.assign(S.dlgMod, { abierto: true, paso: 1, periodo: S.dlgMod.periodo || hoy().slice(0, 7), filas: [], archivo: '' });
      const exportar = () => {
        const ws = XLSX.utils.aoa_to_sheet([['Reference', 'SAP Code', 'Name', 'Client', 'Account M.', 'Project M.', 'Collaborators', 'Currency', 'Price', 'Billed', 'Billed %', 'Balance to Bill'],
          ...filas.value.map(x => [x.p.id, x.p.codigo_sap, x.p.nombre, x.p.cliente, x.p.account_manager || '', x.p.pm, x.p.colaboradores || '', x.usd ? 'USD' : 'COP', Math.round(x.precio * 100) / 100, Math.round(x.fact * 100) / 100, Math.round(x.pct * 1000) / 10, Math.round(x.saldo * 100) / 100])]);
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Projects'); guardarExcel(wb, 'Projects.xlsx');
      };
      const valor = (x, v) => (x.usd ? num(v, 0) + ' USD' : num(v) + ' COP');
      return { filas, vistas, f, saldo, modPendiente, abrirCargaMOD, abrirMOD, exportar, valor, nombrePeriodo };
    },
    template: `<div class="pb">
      <div class="pb-top">
        <div class="pb-card"><span class="pb-ico" style="background:#3a8ee6"><v-icon color="white" size="30">mdi-clipboard-multiple-outline</v-icon></span><div><div class="pb-k">PROJECTS</div><div class="pb-v">{{ filas.length }}</div></div></div>
        <div class="pb-card"><span class="pb-ico" style="background:#f9a825"><v-icon color="white" size="30">mdi-cash-check</v-icon></span><div><div class="pb-k">Balance To Bill (COP)</div><div class="pb-v">({{ saldo('COP').n }})</div><div class="pb-v">{{ num(saldo('COP').v) }}</div></div></div>
        <div class="pb-card"><span class="pb-ico" style="background:#2e8b57"><v-icon color="white" size="30">mdi-cash-check</v-icon></span><div><div class="pb-k">Balance To Bill (USD)</div><div class="pb-v">({{ saldo('USD').n }}) {{ num(saldo('USD').v) }}</div></div></div>
        <v-spacer></v-spacer>
        <div class="pb-btns">
          <v-menu location="bottom end"><template v-slot:activator="{ props }"><v-btn v-bind="props" color="primary" rounded="pill" size="large" prepend-icon="mdi-file-excel">Inform</v-btn></template>
            <v-list density="compact"><v-list-item prepend-icon="mdi-file-excel-outline" title="Exportar proyectos a Excel" @click="exportar"></v-list-item><v-list-item prepend-icon="mdi-file-upload-outline" title="Carga de costos de mano de obra" @click="abrirCargaMOD"></v-list-item><v-divider></v-divider><v-list-item prepend-icon="mdi-cog-outline" title="Configuración (maqueta)" @click="S.vista = 'config'"></v-list-item></v-list></v-menu>
          <v-btn color="primary" rounded="pill" size="large" prepend-icon="mdi-plus" title="Ya existe en Project Agenda">New</v-btn>
        </div>
      </div>
      <div class="pb-tabla"><table class="pb-t">
        <thead><tr>
          <th><div class="pb-f"><label>Reference</label><input v-model="f.ref"></div></th>
          <th><div class="pb-f"><label>SAP Code</label><input v-model="f.sap"></div></th>
          <th style="min-width:180px"><div class="pb-f"><label>Name</label><input v-model="f.nom"></div></th>
          <th><div class="pb-f"><label>Client</label><input v-model="f.cli"></div></th>
          <th><div class="pb-f"><label>Account M.</label><input v-model="f.acc"></div></th>
          <th><div class="pb-f"><label>Project M.</label><input v-model="f.pm"></div></th>
          <th><div class="pb-f"><label>Collaborators</label><input v-model="f.col"></div></th>
          <th><div class="pb-f"><label>Price</label><input v-model="f.precio"></div></th>
          <th><div class="pb-f"><label>Billed</label><input v-model="f.fact"></div></th>
          <th class="pb-c">Balance to Bill</th><th class="pb-c">Inv</th><th class="pb-c">Action</th>
        </tr></thead>
        <tbody>
          <tr v-for="x in vistas" :key="x.p.id" class="clic" @click="abrirProyecto(x.p.id)">
            <td>{{ x.p.id }}</td><td>{{ x.p.codigo_sap }}</td><td>{{ x.p.nombre }}</td><td>{{ x.p.cliente }}</td><td>{{ x.p.account_manager || '—' }}</td><td>{{ x.p.pm }}</td><td>{{ x.p.colaboradores || '—' }}</td>
            <td class="r">{{ valor(x, x.precio) }}</td><td class="r"><b>{{ num(x.fact, 0) }} ({{ Math.round(x.pct * 100) }}%)</b></td><td class="r">{{ num(x.saldo, 0) }}</td><td class="r">{{ num(x.p.inv || 0, 0) }}</td>
            <td class="pb-acc" @click.stop>
              <v-icon size="20" title="Abrir el proyecto" @click="abrirProyecto(x.p.id)">mdi-pencil</v-icon>
              <v-icon size="20" title="Cronograma del proyecto" @click="abrirProyecto(x.p.id)">mdi-calendar-text-outline</v-icon>
              <v-icon v-if="modPendiente(x.p.id)" size="20" color="#ef6c00" :title="'Mano de obra de ' + nombrePeriodo(modPendiente(x.p.id).periodo) + ' pendiente de asignar: ' + dinero(modPendiente(x.p.id).pendiente)" @click="abrirMOD(x.p.id, modPendiente(x.p.id).periodo)">mdi-account-hard-hat</v-icon>
            </td>
          </tr>
          <tr v-if="!vistas.length"><td colspan="12" class="pa-nota" style="padding:18px">Ningún proyecto coincide con los filtros.</td></tr>
        </tbody></table>
        <div class="pa-pag"><span>Rows per page: 50</span><span>1-{{ vistas.length }} of {{ vistas.length }}</span></div>
      </div>
      <dialogo-mod></dialogo-mod>
    </div>`
  };

  /* ---------------- Pestaña QUOTES (ya existe en Project Agenda; aquí solo se muestra la cotización aprobada) ---------------- */
  const Cotizaciones = {
    setup() {
      const abiertas = reactive({});
      const n2 = v => Number(v || 0).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const lista = computed(() => (ctx.value.idx.versiones.get(String(S.pid)) || []).filter(v => v.estado === 'Aprobada').map(v => {
        const items = [...(ctx.value.idx.items.get(v.id) || [])].sort((a, b) => a.numero - b.numero).map(i => {
          const venta = Number(i.precio_venta) || 0, costo = Number(i.costo_usd) || 0;
          return { ...i, venta, costo, bruto: i.margen_bruto != null ? Number(i.margen_bruto) : venta - costo, porCantidad: i.cantidad ? venta / i.cantidad : 0 };
        });
        return { ...v, items, precio: items.reduce((a, i) => a + i.venta, 0) };
      }));
      watch(lista, l => { for (const v of l) if (abiertas[v.id] === undefined) abiertas[v.id] = true; }, { immediate: true });
      return { lista, abiertas, n2, S };
    },
    template: `<div class="qt">
      <div class="qt-cab"><span>QUOTES</span><v-btn color="primary" rounded="pill" prepend-icon="mdi-plus" disabled>Add</v-btn></div>
      <table class="qt-tab">
        <thead><tr><th style="width:56px"></th><th>ID</th><th>Name</th><th>Price</th><th>OC</th><th>Action</th></tr></thead>
        <tbody><template v-for="v in lista" :key="v.id">
          <tr class="qt-fila"><td><v-btn icon variant="tonal" size="small" density="comfortable" @click="abiertas[v.id] = !abiertas[v.id]"><v-icon>{{ abiertas[v.id] ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon></v-btn></td>
            <td>{{ v.version }}</td><td>{{ v.nombre || v.version }}</td><td>{{ n2(v.precio).replace(/,00$/, '') }} $</td><td></td><td><v-icon color="grey-darken-1">mdi-delete</v-icon></td></tr>
          <tr v-if="abiertas[v.id]"><td colspan="6" class="qt-det">
            <table class="qt-items">
              <thead><tr><th>ROW</th><th>COST</th><th class="r">QTY</th><th class="r">COST</th><th class="r">MARGIN</th><th class="r">GROSS MARGIN</th><th class="r">PRICE PER QUANTITY</th><th class="r">SALE PRICE</th></tr></thead>
              <tbody><tr v-for="i in v.items" :key="i.id"><td>{{ i.numero }}</td><td class="qt-desc">{{ i.descripcion }}</td><td class="r">{{ i.cantidad }}</td><td class="r">{{ n2(i.costo) }} $</td><td class="r">{{ (Number(i.margen) * 100).toFixed(2) }}%</td><td class="r">{{ n2(i.bruto) }} $</td><td class="r">{{ n2(i.porCantidad) }} $ / {{ i.unidad || 'ft2' }}</td><td class="r">{{ n2(i.venta) }} $</td></tr></tbody>
            </table>
            <p class="pa-nota" style="margin:10px 4px 0">Esta es la cotización aprobada. Cada ítem llega como un scope del cronograma en <b>EVALUATION → Schedule</b>, con su costo como presupuesto.</p>
          </td></tr>
        </template></tbody>
      </table>
    </div>`
  };

  /* ---------------- MANO DE OBRA DIRECTA: carga del reporte mensual desde el tablero de proyectos ---------------- */
  const EJEMPLO_MOD = [
    ['Pendry Group 1', 5200000, 8400000, 12600000, 26200000],
    ['Residence Washington 67', 3100000, 6300000, 9800000, 19200000],
    ['Edificio Altavista 93', 4000000, 7000000, 5000000, 16500000],
    ['Torre Empresarial Norte', 2000000, 3500000, 4500000, 10000000]
  ];
  const DialogoMOD = {
    setup() {
      const d = S.dlgMod;
      const limpio = s => Motor.norm(String(s || '').replace(/\(ficticio\)/i, '')).toLowerCase();
      function buscar(nombre, codigo) {
        const ps = S.datos.proyectos || [], cod = String(codigo || '').trim(), n = limpio(nombre);
        return (cod && ps.find(p => String(p.id) === cod || String(p.codigo_sap) === cod)) || ps.find(p => limpio(p.nombre) === n) || (n.length > 4 && ps.find(p => limpio(p.nombre).includes(n) || n.includes(limpio(p.nombre)))) || null;
      }
      function prepararFilas(rows) {
        d.filas = rows.filter(r => String(r.nombre || '').trim()).map(r => {
          const p = buscar(r.nombre, r.codigo), dis = Number(r.diseno) || 0, ing = Number(r.ingenieria) || 0, ope = Number(r.operaciones) || 0, suma = dis + ing + ope;
          return { nombre: String(r.nombre).trim(), proyecto_id: p ? String(p.id) : '', diseno: dis, ingenieria: ing, operaciones: ope, totalArchivo: r.total === '' || r.total == null ? null : Number(r.total), total: suma };
        });
        d.paso = 2;
      }
      const usarEjemplo = () => { d.archivo = 'Reporte de prueba (mano de obra ' + nombrePeriodo(d.periodo) + ')'; prepararFilas(EJEMPLO_MOD.map(x => ({ nombre: x[0], diseno: x[1], ingenieria: x[2], operaciones: x[3], total: x[4] }))); };
      const descargarEjemplo = () => {
        const ws = XLSX.utils.aoa_to_sheet([['Nombre del proyecto', 'Diseño', 'Ingeniería', 'Operaciones', 'Total MOD'], ...EJEMPLO_MOD]);
        ws['!cols'] = [{ wch: 30 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Mano de obra'); guardarExcel(wb, 'Reporte_mano_de_obra_ejemplo.xlsx');
      };
      async function leerArchivo(ev) {
        const f = ev.target.files && ev.target.files[0]; if (!f) return;
        try {
          const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }), filas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
          const iCab = filas.findIndex(r => r.some(c => /proyecto|project/i.test(String(c))));
          if (iCab < 0) { avisar('No encontré la columna con el nombre del proyecto. Revisa que el archivo tenga los títulos: Nombre del proyecto, Diseño, Ingeniería, Operaciones y Total MOD.', 'error'); return; }
          const cab = filas[iCab].map(c => Motor.norm(c).toLowerCase()), col = re => cab.findIndex(c => re.test(c));
          const c = { nombre: col(/proyecto|project|nombre/), codigo: col(/refer|codigo|sap|^id$/), diseno: col(/dise/), ingenieria: col(/ingenier|engineer/), operaciones: col(/operac|operation/), total: col(/total/) };
          if (c.diseno < 0 || c.ingenieria < 0 || c.operaciones < 0) { avisar('Faltan columnas en el archivo: deben estar Diseño, Ingeniería y Operaciones.', 'error'); return; }
          const num = v => (typeof v === 'number' ? v : Motor.aNumero(v, true) || 0);
          d.archivo = f.name;
          prepararFilas(filas.slice(iCab + 1).map(r => ({ nombre: r[c.nombre], codigo: c.codigo >= 0 ? r[c.codigo] : '', diseno: num(r[c.diseno]), ingenieria: num(r[c.ingenieria]), operaciones: num(r[c.operaciones]), total: c.total >= 0 && r[c.total] !== '' ? num(r[c.total]) : null })));
        } catch (e) { avisar('No se pudo leer el archivo. Usa un Excel (.xlsx) o un CSV.', 'error'); }
        finally { ev.target.value = ''; }
      }
      const proyectosOps = computed(() => (S.datos.proyectos || []).map(p => ({ title: p.nombre, value: String(p.id) })));
      const coinciden = computed(() => d.filas.filter(f => f.proyecto_id));
      const sinCoincidir = computed(() => d.filas.filter(f => !f.proyecto_id));
      const repetidos = computed(() => { const ids = coinciden.value.map(f => f.proyecto_id); return ids.filter((x, i) => ids.indexOf(x) !== i); });
      const existe = computed(() => !!S.mod.reportes[d.periodo]);
      const nombreProy = id => ((S.datos.proyectos || []).find(p => String(p.id) === id) || {}).nombre || '';
      const pmDe = id => ((S.datos.proyectos || []).find(p => String(p.id) === id) || {}).pm || 'Project Manager';
      function confirmar() {
        if (!coinciden.value.length) { avisar('Ningún proyecto del archivo coincide con la plataforma. Asígnalos en la columna "Proyecto en la plataforma".', 'error'); return; }
        if (repetidos.value.length) { avisar('Hay dos filas para el mismo proyecto. Deja una sola fila por proyecto.', 'error'); return; }
        const per = d.periodo, ahora = new Date().toISOString();
        S.mod.reportes[per] = { filas: coinciden.value.map(f => ({ proyecto_id: f.proyecto_id, nombre: f.nombre, diseno: f.diseno, ingenieria: f.ingenieria, operaciones: f.operaciones, total: f.total })), sinCoincidir: sinCoincidir.value.map(f => f.nombre), cargado: ahora, por: 'Contabilidad (usuario de prueba)', archivo: d.archivo };
        S.mod.correos = S.mod.correos.filter(c => c.periodo !== per);
        for (const f of coinciden.value) S.mod.correos.push({ periodo: per, pid: f.proyecto_id, para: pmDe(f.proyecto_id), fecha: ahora, asunto: 'Costos de mano de obra pendientes de asignación – ' + nombreProy(f.proyecto_id), diseno: f.diseno, ingenieria: f.ingenieria, operaciones: f.operaciones });
        d.paso = 3;
      }
      const correos = computed(() => S.mod.correos.filter(c => c.periodo === d.periodo));
      const abrir = c => { d.abierto = false; abrirMOD(c.pid, c.periodo); };
      return { d, usarEjemplo, descargarEjemplo, leerArchivo, proyectosOps, coinciden, sinCoincidir, repetidos, existe, confirmar, correos, abrir, nombreProy, nombrePeriodo };
    },
    template: `<v-dialog v-model="d.abierto" max-width="1040" scrollable><v-card>
      <div class="hist-tit"><v-btn icon variant="text" density="comfortable" color="primary" @click="d.abierto = false"><v-icon>mdi-close</v-icon></v-btn><b>Carga de costos de mano de obra</b><v-spacer></v-spacer><span class="pa-nota">Paso {{ d.paso }} de 3</span></div>
      <v-card-text style="padding-top:16px">
        <template v-if="d.paso === 1">
          <div class="mo-paso1">
            <label class="mo-campo"><span>Período</span><input type="month" v-model="d.periodo"></label>
            <label class="mo-adjuntar"><v-icon color="primary">mdi-paperclip</v-icon><span>Adjuntar reporte en Excel</span><input type="file" accept=".xlsx,.xls,.csv" @change="leerArchivo" hidden></label>
          </div>
          <a href="#" class="pa-nota mo-ej" @click.prevent="descargarEjemplo">Descargar un archivo de ejemplo</a>
        </template>
        <template v-else-if="d.paso === 2">
          <div class="mo-pre-cab"><div><b>Vista previa</b> · {{ d.archivo }} · Período <b>{{ nombrePeriodo(d.periodo) }}</b></div><label class="mo-campo mini"><span>Período</span><input type="month" v-model="d.periodo"></label></div>
          <div v-if="existe" class="ct-aviso" style="margin:8px 0">Ya hay un reporte de {{ nombrePeriodo(d.periodo) }}. Si confirmas, <b>se reemplaza</b> (no se duplica). Las distribuciones que ya hicieron los Project Managers se conservan.</div>
          <div v-if="sinCoincidir.length" class="ct-aviso neg-aviso" style="margin:8px 0"><b>{{ sinCoincidir.length }} {{ sinCoincidir.length === 1 ? 'proyecto no coincide' : 'proyectos no coinciden' }}</b> con los registrados en la plataforma: {{ sinCoincidir.map(f => f.nombre).join(', ') }}. Elige el proyecto correcto o déjalo sin asignar para que no se cargue.</div>
          <div class="pa-tw"><table class="pa-table mo-prev">
            <thead><tr><th>Proyecto en el archivo</th><th>Proyecto en la plataforma</th><th class="r">Diseño</th><th class="r">Ingeniería</th><th class="r">Operaciones</th><th class="r">Total MOD</th><th>Validación</th></tr></thead>
            <tbody><tr v-for="(f, i) in d.filas" :key="i" :class="{ 'mo-nocoincide': !f.proyecto_id }">
              <td>{{ f.nombre }}</td>
              <td style="min-width:220px"><v-select :items="proyectosOps" v-model="f.proyecto_id" density="compact" variant="outlined" hide-details clearable placeholder="No coincide · elegir"></v-select></td>
              <td class="r">{{ dinero(f.diseno) }}</td><td class="r">{{ dinero(f.ingenieria) }}</td><td class="r">{{ dinero(f.operaciones) }}</td><td class="r"><b>{{ dinero(f.total) }}</b></td>
              <td><span v-if="f.totalArchivo == null" class="pa-nota">Total calculado</span><span v-else-if="Math.abs(f.totalArchivo - f.total) < 1" class="pos">El total cuadra</span><span v-else class="neg" :title="'El archivo dice ' + dinero(f.totalArchivo)">El total del archivo ({{ dinero(f.totalArchivo, null, true) }}) no cuadra; se usa la suma de las áreas</span></td>
            </tr></tbody>
            <tfoot><tr class="tot"><td colspan="2">{{ coinciden.length }} proyectos se cargarán</td><td class="r">{{ dinero(coinciden.reduce((a, f) => a + f.diseno, 0)) }}</td><td class="r">{{ dinero(coinciden.reduce((a, f) => a + f.ingenieria, 0)) }}</td><td class="r">{{ dinero(coinciden.reduce((a, f) => a + f.operaciones, 0)) }}</td><td class="r">{{ dinero(coinciden.reduce((a, f) => a + f.total, 0)) }}</td><td></td></tr></tfoot>
          </table></div>
          <p v-if="repetidos.length" class="neg" style="margin:8px 0 0">Hay dos filas para el mismo proyecto ({{ repetidos.map(nombreProy).join(', ') }}). Deja una sola.</p>
        </template>
        <template v-else>
          <div class="mo-ok"><v-icon color="#2e7d32" size="30">mdi-check-circle</v-icon><div><b>Reporte de {{ nombrePeriodo(d.periodo) }} cargado.</b> {{ correos.length }} proyectos quedaron con la mano de obra pendiente de asignar y se avisó a cada Project Manager.</div></div>
          <p class="pa-nota" style="margin:10px 0">En la maqueta los correos no salen de verdad: así es el correo que recibe cada Project Manager.</p>
          <div v-for="c in correos" :key="c.pid" class="mo-correo">
            <div class="mo-correo-cab"><v-icon size="18">mdi-email-outline</v-icon><span><b>Para:</b> {{ c.para }}</span><span><b>Asunto:</b> {{ c.asunto }}</span></div>
            <p>Hola,</p><p>Se ha cargado el reporte mensual de costos de mano de obra directa correspondiente al período <b>{{ nombrePeriodo(c.periodo) }}</b>.</p>
            <p>Tu proyecto tiene los siguientes costos pendientes de asignación:</p>
            <ul><li>Diseño: {{ dinero(c.diseno) }}</li><li>Ingeniería: {{ dinero(c.ingenieria) }}</li><li>Operaciones: {{ dinero(c.operaciones) }}</li></ul>
            <p>Por favor, ingresa a la plataforma para distribuir estos costos entre los Scopes correspondientes.</p>
            <a href="#" class="mo-link" @click.prevent="abrir(c)"><v-icon size="16">mdi-open-in-app</v-icon> Abrir {{ nombreProy(c.pid) }} en la plataforma</a>
          </div>
        </template>
      </v-card-text>
      <v-card-actions style="padding:12px 20px">
        <template v-if="d.paso === 2"><v-btn variant="text" @click="d.paso = 1">Volver</v-btn><v-spacer></v-spacer><v-btn color="primary" variant="flat" rounded="pill" :disabled="!coinciden.length" @click="confirmar">Confirmar carga y avisar a los PM</v-btn></template>
        <template v-else><v-spacer></v-spacer><v-btn color="primary" variant="flat" rounded="pill" @click="d.abierto = false">{{ d.paso === 3 ? 'Listo' : 'Cancelar' }}</v-btn></template>
      </v-card-actions>
    </v-card></v-dialog>`
  };

  /* ---------------- MANO DE OBRA DIRECTA: distribución visual de cada área entre los scopes del proyecto ---------------- */
  const PALETA_MOD = ['#1976d2', '#43a047', '#fb8c00', '#8e24aa', '#00897b', '#e53935', '#3949ab', '#6d4c41', '#c0ca33', '#d81b60'];
  const ManoObra = {
    setup() {
      const pid = computed(() => String(S.pid));
      const lista = computed(() => modDe(pid.value));
      const per = computed({ get: () => { const ps = lista.value.map(x => x.periodo); return ps.includes(S.modPeriodo) ? S.modPeriodo : ps[ps.length - 1] || null; }, set: v => { S.modPeriodo = v; } });
      const fila = computed(() => (lista.value.find(x => x.periodo === per.value) || {}).fila || null);
      const rp = computed(() => leerRepartoMOD(pid.value, per.value));
      const est = computed(() => Cronograma.visible(CR.value));
      const scopes = computed(() => (est.value ? est.value.tareas.filter(t => t.fase).map((t, i) => ({ id: t.id, nombre: t.nombre || 'Scope sin nombre', color: PALETA_MOD[i % PALETA_MOD.length] })) : []));
      const scopeDe = id => scopes.value.find(s => s.id === id) || { nombre: 'Ya no está en el cronograma', color: '#bdbdbd' };
      const total = k => Number(fila.value && fila.value[k]) || 0;
      const suma = k => sumaMOD(rp.value, k);
      const estadoArea = k => (total(k) <= 0 || suma(k) >= 99.999 ? 'completa' : suma(k) > 0 ? 'parcial' : 'pendiente');
      const resumen = computed(() => (per.value ? estadoMOD(pid.value, per.value) : null));
      const cerrado = computed(() => !!rp.value.cerrado);
      /* paquetes = actividades dentro de un scope */
      const acts = computed(() => { const e = est.value; if (!e) return []; const pad = Cr.fases(e).padre; return e.tareas.filter(t => !t.fase && !t.grupo && pad.get(t.id)).map(t => ({ id: t.id, nombre: t.nombre || 'Actividad sin nombre', scope: pad.get(t.id), t })); });
      const nombreFila = f => (f.actividad ? ((acts.value.find(a => a.id === f.actividad) || {}).nombre || 'Ya no está en el cronograma') : 'Todo el scope');
      const libres = k => acts.value.filter(a => !(rp.value[k] || []).some(f => f.actividad === a.id)).map(a => ({ title: a.nombre + '  ·  ' + scopeDe(a.scope).nombre, value: a.id }));
      const foco = computed(() => (S.modFoco ? acts.value.find(a => a.id === S.modFoco) || null : null));
      const quien = () => (R.value && R.value.proyecto.pm) || 'Project Manager';
      const nombreArea = k => AREAS_MOD.find(a => a[0] === k)[1];
      const p1 = v => String(Math.round((Number(v) || 0) * 10) / 10).replace('.', ',') + ' %';
      const anotar = txt => repartoMOD(pid.value, per.value).log.push({ fecha: new Date().toISOString(), quien: quien(), accion: txt });
      const hora = iso => { const d = new Date(iso); return fecha(Cronograma.aTexto(d.getTime() - d.getTimezoneOffset() * 60000)) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
      const agregar = (k, aid) => {
        if (!aid || cerrado.value) return;
        const a = acts.value.find(x => x.id === aid); if (!a) return;
        const r = repartoMOD(pid.value, per.value); if (r[k].some(f => f.actividad === aid)) return;
        const libre = Math.max(0, Math.round((100 - sumaMOD(r, k)) * 10) / 10);
        r[k].push({ scope: a.scope, actividad: aid, pct: libre }); anotar(nombreArea(k) + ': agregó ' + a.nombre + ' con ' + p1(libre));
      };
      /* árbol por scope: cada paquete tiene su % en el área elegida (0 = sin asignar) */
      const filaDe = (k, aid) => (rp.value[k] || []).find(f => f.actividad === aid) || null;
      const pctDe = (k, aid) => (filaDe(k, aid) || { pct: 0 }).pct;
      const ponerPct = (k, a, v, registrar) => {
        if (cerrado.value) return;
        const r = repartoMOD(pid.value, per.value); let f = r[k].find(x => x.actividad === a.id);
        const otros = sumaMOD(r, k) - (f ? Number(f.pct) || 0 : 0);
        let n = Math.round(Number(String(v).replace(',', '.')) * 10) / 10; if (isNaN(n) || n < 0) n = 0;
        n = Math.min(n, Math.round((100 - otros) * 10) / 10);
        if (n <= 0) { if (f) { r[k].splice(r[k].indexOf(f), 1); if (registrar) anotar(nombreArea(k) + ': quitó ' + a.nombre); } return; }
        if (!f) { f = { scope: a.scope, actividad: a.id, pct: 0 }; r[k].push(f); }
        f.pct = n; if (registrar) anotar(nombreArea(k) + ': ' + a.nombre + ' ' + p1(n));
      };
      const escribirPct = (k, a, el) => { ponerPct(k, a, el.value, true); el.value = pctDe(k, a.id); };
      const arbol = computed(() => scopes.value.map(s => ({ ...s, paquetes: acts.value.filter(a => a.scope === s.id) })).filter(s => s.paquetes.length || (rp.value[S.modArea] || []).some(f => f.scope === s.id && !f.actividad)));
      const sumaScope = (k, sid) => (rp.value[k] || []).filter(f => f.scope === sid).reduce((a, f) => a + (Number(f.pct) || 0), 0);
      const filaScope = (k, sid) => (rp.value[k] || []).find(f => f.scope === sid && !f.actividad) || null;
      const abierto = s => (S.modAbiertos[s.id] !== undefined ? S.modAbiertos[s.id] : sumaScope(S.modArea, s.id) > 0 || (foco.value && foco.value.scope === s.id));
      const alternarScope = s => { S.modAbiertos[s.id] = !abierto(s); };
      const agregarFocoTodas = () => { for (const [k] of AREAS_MOD) agregar(k, S.modFoco); };
      const quitar = (k, i) => { if (cerrado.value) return; const r = repartoMOD(pid.value, per.value), f = r[k][i]; r[k].splice(i, 1); anotar(nombreArea(k) + ': quitó ' + nombreFila(f)); };
      /* Sugerencia: lo avanzado en el mes. Peso de cada paquete = avance ganado en el mes × su presupuesto
         (o × su duración si los paquetes no tienen presupuesto). Sin avance en el mes: los paquetes programados ese mes, por días. */
      function pesosDelMes() {
        const c = CR.value, y = Number(per.value.slice(0, 4)), mo = Number(per.value.slice(5, 7));
        const d0 = Date.UTC(y, mo - 1, 1), d1 = Date.UTC(y, mo, 0), D = Cronograma.DIA;
        const avanzado = acts.value.map(a => { const antes = Cronograma.estadoEn(c, a.id, d0 - D), ahora = Cronograma.estadoEn(c, a.id, d1); return { a, d: (ahora ? ahora.avance : 0) - (antes ? antes.avance : 0) }; }).filter(x => x.d > 0.0001);
        if (avanzado.length) {
          const conPres = avanzado.every(x => Number(x.a.t.presupuesto) > 0);
          return { criterio: 'avance del mes × ' + (conPres ? 'presupuesto' : 'duración') + ' de cada paquete', pesos: avanzado.map(x => ({ a: x.a, w: x.d * (conPres ? Number(x.a.t.presupuesto) : Number(x.a.t.duracion) || 1) })) };
        }
        const prog = Cronograma.programar(est.value), lab = est.value.calendario === 'laborable';
        const prog2 = acts.value.map(a => { const p = prog.get(a.id) || {}; if (!p.inicio || !p.fin) return null; const i = Math.max(Cronograma.dia(p.inicio), d0), f = Math.min(Cronograma.dia(p.fin), d1); if (f < i) return null; const dias = lab ? Cronograma.duracionLaborable(Cronograma.aTexto(i), Cronograma.aTexto(f)) : Math.round((f - i) / D) + 1; return dias > 0 ? { a, w: dias } : null; }).filter(Boolean);
        return prog2.length ? { criterio: 'no hay avance reportado en ' + nombrePeriodo(per.value) + '; se usan los paquetes programados ese mes, por días', pesos: prog2 } : null;
      }
      const sugerir = k => {
        if (cerrado.value) return;
        const s = pesosDelMes();
        if (!s) { avisar('No hay avance reportado ni paquetes programados en ' + nombrePeriodo(per.value) + '. Reparte a mano.', 'error'); return; }
        const tot = s.pesos.reduce((a, x) => a + x.w, 0), r = repartoMOD(pid.value, per.value);
        const filas = s.pesos.map(x => ({ scope: x.a.scope, actividad: x.a.id, pct: Math.floor(x.w / tot * 1000) / 10 }));
        const usado = filas.reduce((a, f) => a + f.pct, 0); filas[filas.length - 1].pct = Math.round((filas[filas.length - 1].pct + 100 - usado) * 10) / 10;
        const areas = k ? [k] : AREAS_MOD.map(a => a[0]);
        for (const ar of areas) { r[ar] = filas.map(f => ({ ...f })); anotar(nombreArea(ar) + ': aplicó el reparto sugerido (' + s.criterio + ')'); }
        avisar('Reparto sugerido según ' + s.criterio + '. Ajusta los porcentajes si hace falta.');
      };
      const setPct = (k, f, v) => { if (cerrado.value) return; const otros = suma(k) - (Number(f.pct) || 0); let n = Math.round(Number(String(v).replace(',', '.')) * 10) / 10; if (isNaN(n) || n < 0) n = 0; f.pct = Math.min(n, Math.round((100 - otros) * 10) / 10); };
      const fijar = (k, f) => anotar(nombreArea(k) + ': ' + nombreFila(f) + ' ' + p1(f.pct));
      const escribir = (k, f, el) => { const antes = f.pct; setPct(k, f, el.value); el.value = f.pct; if (f.pct !== antes) fijar(k, f); };
      const iguales = k => { if (cerrado.value) return; const fs = repartoMOD(pid.value, per.value)[k]; if (!fs.length) return; const c = Math.floor(1000 / fs.length) / 10; fs.forEach((f, i) => { f.pct = i === fs.length - 1 ? Math.round((100 - c * (fs.length - 1)) * 10) / 10 : c; }); anotar(nombreArea(k) + ': repartió en partes iguales'); };
      const resto = k => { if (cerrado.value) return; const fs = repartoMOD(pid.value, per.value)[k]; if (!fs.length) return; const f = fs[fs.length - 1]; f.pct = Math.round((f.pct + 100 - suma(k)) * 10) / 10; anotar(nombreArea(k) + ': lo pendiente a ' + scopeDe(f.scope).nombre); };
      const guardado = vref(null);
      const guardarAvance = () => { anotar('Guardó el avance de la distribución'); guardado.value = hora(new Date().toISOString()); avisar('Avance guardado. Puedes seguir después.'); };
      const cerrar = () => { if (resumen.value.estado !== 'completa') { avisar('Para cerrar el período, distribuye el 100 % de Diseño, Ingeniería y Operaciones.', 'error'); return; } const r = repartoMOD(pid.value, per.value); r.cerrado = true; anotar('Cerró el período: asignación completa'); };
      const reabrir = () => { const r = repartoMOD(pid.value, per.value); r.cerrado = false; anotar('Reabrió el período para modificar'); };
      const historial = computed(() => (rp.value.log || []).slice().reverse());
      return { S, AREAS_MOD, NOMBRE_ESTADO_MOD, lista, per, fila, rp, scopes, scopeDe, pctDe, ponerPct, escribirPct, arbol, sumaScope, filaScope, abierto, alternarScope, acts, nombreFila, foco, agregarFocoTodas, sugerir, total, suma, estadoArea, resumen, cerrado, libres, agregar, quitar, setPct, fijar, escribir, iguales, resto, guardado, guardarAvance, cerrar, reabrir, historial, hora, p1, nombrePeriodo };
    },
    template: `<div class="mo">
      <div v-if="!lista.length" class="pa-card" style="max-width:820px"><h2>Sin reportes de mano de obra</h2><p style="margin:0">Todavía no se ha cargado un reporte mensual de mano de obra directa para este proyecto. Se carga desde el tablero de proyectos, en <b>Inform → Carga de costos de mano de obra</b>.</p></div>
      <template v-else>
        <div class="mo-top">
          <div class="mo-periodos"><span class="pa-nota">Período</span><button v-for="x in lista" :key="x.periodo" class="seg-btn" :class="{ on: x.periodo === per }" @click="per = x.periodo">{{ nombrePeriodo(x.periodo) }}</button></div>
          <div class="mo-res">
            <div><small>Mano de obra cargada</small><b>{{ dinero(resumen.total) }}</b></div>
            <div><small>Distribuida</small><b class="pos">{{ dinero(resumen.asignado) }}</b></div>
            <div><small>Pendiente</small><b :class="resumen.pendiente > 1 ? 'neg' : ''">{{ dinero(resumen.pendiente) }}</b></div>
            <span class="mo-chip grande" :class="resumen.estado">{{ cerrado ? 'Período cerrado · ' : '' }}{{ NOMBRE_ESTADO_MOD[resumen.estado] }}</span>
          </div>
          <div class="mo-acc"><span v-if="guardado" class="pa-nota">Guardado {{ guardado }}</span><v-btn v-if="!cerrado" variant="outlined" color="primary" rounded="pill" size="small" prepend-icon="mdi-content-save-outline" @click="guardarAvance">Guardar avance</v-btn><v-btn v-if="!cerrado" color="primary" rounded="pill" size="small" prepend-icon="mdi-lock-check-outline" @click="cerrar">Cerrar período</v-btn><v-btn v-else variant="outlined" color="primary" rounded="pill" size="small" prepend-icon="mdi-lock-open-outline" @click="reabrir">Reabrir para modificar</v-btn></div>
        </div>
        <div v-if="!acts.length" class="ct-aviso">El cronograma no tiene paquetes. Crea las actividades de cada scope en el Diagrama de Gantt para repartir la mano de obra.</div>
        <div v-if="foco" class="mo-foco-b"><v-icon size="18" color="primary">mdi-target</v-icon><span>Paquete elegido desde el Gantt: <b>{{ foco.nombre }}</b> · {{ scopeDe(foco.scope).nombre }}</span><v-spacer></v-spacer><v-btn v-if="!cerrado" size="small" variant="tonal" color="primary" rounded="pill" @click="agregarFocoTodas">Agregarlo a las tres áreas</v-btn><v-icon size="18" class="clic" title="Quitar" @click="S.modFoco = null">mdi-close</v-icon></div>
        <div class="mo-areas">
          <button v-for="a in AREAS_MOD" :key="a[0]" class="mo-area" :class="[estadoArea(a[0]), { on: S.modArea === a[0] }]" @click="S.modArea = a[0]">
            <span class="mo-ico" :style="{ background: a[3] }"><v-icon color="white" size="20">{{ a[2] }}</v-icon></span>
            <span class="mo-area-t"><b>{{ a[1] }}</b><span class="mo-area-v">{{ dinero(total(a[0])) }}</span>
              <span class="mo-area-b"><i :style="{ width: Math.min(100, suma(a[0])) + '%', background: a[3] }"></i></span>
              <small :class="estadoArea(a[0])">{{ suma(a[0]) >= 99.999 ? 'Todo distribuido' : 'Pendiente ' + p1(100 - suma(a[0])) }}</small></span>
          </button>
        </div>
        <div class="mo-panel">
          <div class="mo-panel-cab">
            <div><b>{{ AREAS_MOD.find(x => x[0] === S.modArea)[1] }}</b> · reparte {{ dinero(total(S.modArea)) }} entre los paquetes de cada scope</div>
            <v-spacer></v-spacer>
            <span :class="suma(S.modArea) >= 99.999 ? 'pc-ok100' : 'pc-falta'">{{ suma(S.modArea) >= 99.999 ? '100 % distribuido' : 'Falta ' + p1(100 - suma(S.modArea)) + ' · ' + dinero(total(S.modArea) * (100 - suma(S.modArea)) / 100) }}</span>
            <button v-if="!cerrado" class="seg-btn" title="Según lo avanzado por cada paquete en el mes" @click="sugerir(S.modArea)"><v-icon size="14">mdi-auto-fix</v-icon> Sugerir</button>
          </div>
          <div v-for="s in arbol" :key="s.id" class="mo-scope">
            <div class="mo-scope-cab clic" @click="alternarScope(s)">
              <v-icon size="18">{{ abierto(s) ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon>
              <b class="mo-scope-n">{{ s.nombre }}</b>
              <span class="pa-nota">{{ s.paquetes.length }} {{ s.paquetes.length === 1 ? 'paquete' : 'paquetes' }}</span>
              <v-spacer></v-spacer>
              <span v-if="sumaScope(S.modArea, s.id) > 0" class="mo-scope-s"><b>{{ p1(sumaScope(S.modArea, s.id)) }}</b> · {{ dinero(total(S.modArea) * sumaScope(S.modArea, s.id) / 100) }}</span>
              <span v-else class="pa-nota">Sin asignar</span>
            </div>
            <template v-if="abierto(s)">
              <div v-if="filaScope(S.modArea, s.id)" class="mo-paq">
                <span class="mo-paq-n">Todo el scope <small>(asignado antes)</small></span>
                <v-slider :model-value="filaScope(S.modArea, s.id).pct" @update:model-value="v => setPct(S.modArea, filaScope(S.modArea, s.id), v)" @end="fijar(S.modArea, filaScope(S.modArea, s.id))" :min="0" :max="100" :step="1" :color="s.color" :disabled="cerrado" hide-details density="compact"></v-slider>
                <span class="mo-paq-p"><input class="pc-pct" :value="filaScope(S.modArea, s.id).pct" :disabled="cerrado" @change="e => escribir(S.modArea, filaScope(S.modArea, s.id), e.target)"> %</span>
                <span class="mo-paq-v">{{ dinero(total(S.modArea) * filaScope(S.modArea, s.id).pct / 100) }}</span>
              </div>
              <div v-for="p in s.paquetes" :key="p.id" class="mo-paq" :class="{ on: pctDe(S.modArea, p.id) > 0, 'mo-foco': S.modFoco === p.id }">
                <span class="mo-paq-n" :title="p.nombre">{{ p.nombre }}</span>
                <v-slider :model-value="pctDe(S.modArea, p.id)" @update:model-value="v => ponerPct(S.modArea, p, v, false)" @end="ponerPct(S.modArea, p, pctDe(S.modArea, p.id), true)" :min="0" :max="100" :step="1" :color="s.color" :disabled="cerrado" hide-details density="compact"></v-slider>
                <span class="mo-paq-p"><input class="pc-pct" :value="pctDe(S.modArea, p.id)" :disabled="cerrado" @change="e => escribirPct(S.modArea, p, e.target)"> %</span>
                <span class="mo-paq-v">{{ pctDe(S.modArea, p.id) > 0 ? dinero(total(S.modArea) * pctDe(S.modArea, p.id) / 100) : '—' }}</span>
              </div>
            </template>
          </div>
        </div>
      </template>
    </div>`
  };

  /* ---------------- Pestaña PURCHASES: cada compra se reparte por % entre scopes y actividades del cronograma ---------------- */
  const PestanaCompras = {
    setup() {
      const st = reactive({ id: S.irCompra || null, nuevo: false, ver: true }); S.irCompra = null;
      const p1 = v => String(Math.round((Number(v) || 0) * 10) / 10).replace('.', ',') + ' %';
      const lista = computed(() => comprasDe(S.pid).slice().sort((a, b) => String(b.fecha_solicitud).localeCompare(String(a.fecha_solicitud)) || String(b.id).localeCompare(String(a.id))));
      const compra = computed(() => lista.value.find(c => String(c.id) === String(st.id)) || null);
      const est = computed(() => Cronograma.visible(CR.value));
      const padres = computed(() => (est.value ? Cr.fases(est.value).padre : new Map()));
      const filasDe = id => leerDist()[String(id)] || [];
      const sumaDe = id => filasDe(id).reduce((a, f) => a + (Number(f.pct) || 0), 0);
      const filas = computed(() => (compra.value ? filasDe(compra.value.id) : []));
      const suma = computed(() => (compra.value ? sumaDe(compra.value.id) : 0));
      const finalizada = computed(() => { const c = CR.value; return !!(c && c.comprasFinal && compra.value && c.comprasFinal[String(compra.value.id)]); });
      const quien = () => (R.value && R.value.proyecto.pm) || 'Usuario';
      const registrar = (accion, id) => { const c = CR.value; id = id || (compra.value && String(compra.value.id)); if (!c || !id) return; if (!c.comprasLog) c.comprasLog = {}; (c.comprasLog[id] = c.comprasLog[id] || []).push({ fecha: new Date().toISOString(), quien: quien(), accion }); };
      const historial = computed(() => { const c = CR.value; return (c && c.comprasLog && compra.value && (c.comprasLog[String(compra.value.id)] || []).slice().reverse()) || []; });
      const nombreScope = id => { const e = est.value, s = e && e.tareas.find(x => x.id === id); return s ? s.nombre || 'Scope sin nombre' : 'Ya no está en el cronograma'; };
      const nombreAct = f => { if (!f.actividad) return 'Todo el scope'; const e = est.value, x = e && e.tareas.find(z => z.id === f.actividad); return x ? x.nombre || 'Actividad sin nombre' : 'Ya no está en el cronograma'; };
      /* Scope: uno o varios. Paquete: una o varias actividades de esos scopes. Cada paquete lleva su % de la compra. */
      const scopeOps = computed(() => (est.value ? est.value.tareas.filter(t => t.fase).map(t => ({ title: t.nombre || 'Scope sin nombre', value: t.id })) : []));
      const extraScopes = () => { const c = CR.value; return (c && c.comprasScopes && compra.value && c.comprasScopes[String(compra.value.id)]) || []; };
      const selScopes = computed(() => [...new Set([...extraScopes(), ...filas.value.map(f => f.scope).filter(Boolean)])]);
      const setScopes = v => {
        const c = CR.value; if (!c || !compra.value || finalizada.value) return;
        const id = String(compra.value.id);
        if (!c.comprasScopes) c.comprasScopes = {};
        if (!c.compras) c.compras = {};
        c.comprasScopes[id] = v || [];
        c.compras[id] = (c.compras[id] || []).filter(f => (v || []).includes(f.scope));
        registrar('Scopes: ' + ((v || []).map(nombreScope).join(', ') || 'ninguno'));
      };
      const actOps = computed(() => {
        const e = est.value, sel = selScopes.value; if (!e) return [];
        return e.tareas.filter(t => !t.fase && !t.grupo && sel.includes(padres.value.get(t.id))).map(t => ({ title: (t.nombre || 'Actividad sin nombre') + '  ·  ' + nombreScope(padres.value.get(t.id)), value: t.id }));
      });
      const selActs = computed(() => filas.value.filter(f => f.actividad).map(f => f.actividad));
      const setActs = v => {
        const c = CR.value; if (!c || !compra.value || finalizada.value) return;
        if (!c.compras) c.compras = {};
        const id = String(compra.value.id), antes = c.compras[id] || [];
        const conAct = (v || []).map(a => antes.find(f => f.actividad === a) || { scope: padres.value.get(a), actividad: a, pct: 0 });
        const nuevas = [...antes.filter(f => !f.actividad), ...conAct];
        const usado = nuevas.filter(f => antes.includes(f)).reduce((x, f) => x + (Number(f.pct) || 0), 0), libres = nuevas.filter(f => !antes.includes(f));
        if (libres.length) { const resto = Math.max(0, 100 - usado), cada = Math.floor(resto / libres.length * 10) / 10; libres.forEach((f, i) => { f.pct = i === libres.length - 1 ? Math.round((resto - cada * (libres.length - 1)) * 10) / 10 : cada; }); }
        c.compras[id] = nuevas;
        registrar('Paquetes: ' + (conAct.map(nombreAct).join(', ') || 'ninguno'));
      };
      const setPct = (f, v, el) => {
        if (finalizada.value) { el.value = f.pct; return; }
        const n = Number(String(v).replace(',', '.').replace(/[^0-9.]/g, ''));
        const otras = suma.value - (Number(f.pct) || 0);
        if (isNaN(n) || n < 0) { avisar('Escribe un porcentaje entre 0 y 100.', 'error'); el.value = f.pct; return; }
        if (otras + n > 100.0001) { avisar('Ya hay ' + p1(otras) + ' distribuido. Solo queda ' + p1(100 - otras) + ' disponible.', 'error'); el.value = f.pct; return; }
        f.pct = n; registrar(nombreAct(f) + ': ' + p1(n));
      };
      const quitarPaquete = f => { if (finalizada.value) return; const c = CR.value, id = String(compra.value.id); c.compras[id] = (c.compras[id] || []).filter(x => x !== f); registrar('Quitó ' + nombreAct(f)); };
      const finalizar = () => {
        if (suma.value < 99.999) { avisar('Para finalizar, distribuye el 100 % de la compra. Falta ' + p1(100 - suma.value) + ' (' + dinero(compra.value.total * (100 - suma.value) / 100) + ').', 'error'); return; }
        const c = CR.value; if (!c.comprasFinal) c.comprasFinal = {}; c.comprasFinal[String(compra.value.id)] = true; registrar('Finalizó la distribución');
      };
      const editarDist = () => { const c = CR.value; delete c.comprasFinal[String(compra.value.id)]; registrar('Reabrió la distribución para editarla'); };
      const estadoCompra = c => { const s = sumaDe(c.id); return s >= 99.999 ? 'completa' : s > 0 ? 'parcial' : 'pendiente'; };
      const NOMBRE_EST_COMPRA = { pendiente: 'Pendiente de asignación', parcial: 'Asignación parcial', completa: 'Asignación completa' };
      const resumen = c => {
        const fs = filasDe(c.id).filter(f => f.scope && (Number(f.pct) || 0) > 0);
        if (!fs.length) return '';
        const n = new Set(fs.map(f => f.scope)).size, a = fs.filter(f => f.actividad).length;
        return n + (n === 1 ? ' scope asignado' : ' scopes asignados') + ' | ' + a + (a === 1 ? ' paquete' : ' paquetes') + ' | ' + p1(sumaDe(c.id)) + ' distribuido';
      };
      const hora = iso => { const d = new Date(iso); return fecha(Cr.aTexto(d.getTime() - d.getTimezoneOffset() * 60000)) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
      const abrir = id => { st.id = id; st.nuevo = false; };
      /* ----- nueva compra ----- */
      const nueva = reactive({ tipo: 'material', fecha: '', entrega: '', proveedor: '', comprador: '', lugar: '', importacion: 'NO', notas: '', lineas: [] });
      const lineaVacia = () => ({ codigo: '', item: '', cantidad: '', unidad: 'un', precio: '', nota: '' });
      const abrirNueva = () => { Object.assign(nueva, { tipo: 'material', fecha: hoy(), entrega: '', proveedor: '', comprador: '', lugar: '', importacion: 'NO', notas: '', lineas: [lineaVacia()] }); st.nuevo = true; st.id = null; };
      const subtotal = l => (Number(l.cantidad) || 0) * (Number(l.precio) || 0);
      const totalNueva = computed(() => nueva.lineas.reduce((a, l) => a + subtotal(l), 0));
      const siguienteId = () => { let m = 18000; for (const p of S.datos.proyectos || []) for (const c of comprasDe(p.id)) { const n = parseInt(c.id, 10); if (!isNaN(n) && n > m && n < 900000) m = n; } return String(m + 1); };
      const guardarNueva = () => {
        const lineas = nueva.lineas.filter(l => String(l.item).trim() && Number(l.cantidad) > 0 && Number(l.precio) > 0);
        if (!String(nueva.notas).trim()) { avisar('Escribe la descripción de la compra.', 'error'); return; }
        if (!String(nueva.proveedor).trim()) { avisar('Escribe el proveedor.', 'error'); return; }
        if (!lineas.length) { avisar('Agrega al menos un material con cantidad y precio unitario.', 'error'); return; }
        const id = siguienteId(), pid = String(S.pid);
        const c = { id, proyecto_id: pid, tipo: nueva.tipo, estado: 'Purchasing', fecha_solicitud: nueva.fecha || hoy(), fecha_entrega: nueva.entrega || null, proveedor: nueva.proveedor.trim(), orden_compra: '', notas: nueva.notas.trim(), comprador: nueva.comprador.trim(), solicitante: quien(), lugar: nueva.lugar.trim(), es_importacion: nueva.importacion === 'YES', moneda_original: 'COP', creado: new Date().toISOString(), nueva: true,
          lineas: lineas.map((l, i) => ({ id: id + '-' + (i + 1), indice: i + 1, codigo: l.codigo.trim(), item: l.item.trim(), cantidad: Number(l.cantidad), unidad: l.unidad, precio_unitario_cop: Number(l.precio), subtotal: subtotal(l), nota: l.nota })) };
        c.total = c.lineas.reduce((a, l) => a + l.subtotal, 0);
        if (!S.comprasNuevas[pid]) S.comprasNuevas[pid] = [];
        S.comprasNuevas[pid].push(c);
        registrar('Registró la compra por ' + dinero(c.total), id);
        st.nuevo = false; st.id = id;
        avisar('Compra ' + id + ' registrada. Queda pendiente de asignación hasta que la distribuyas.');
      };
      return { S, R, st, p1, lista, compra, filas, suma, finalizada, setPct, resumen, scopeOps, selScopes, setScopes, actOps, selActs, setActs, quitarPaquete, finalizar, editarDist, nombreAct, nombreScope, estadoCompra, NOMBRE_EST_COMPRA, historial, hora, sumaDe, abrir, nueva, abrirNueva, lineaVacia, subtotal, totalNueva, siguienteId, guardarNueva };
    },
    template: `<div class="qt">
      <template v-if="st.nuevo">
        <div class="pc">
          <div class="pc-tit"><v-btn icon variant="text" color="primary" density="comfortable" @click="st.nuevo = false"><v-icon>mdi-close</v-icon></v-btn><b>New Purchase</b><span class="pa-nota" style="margin-left:12px">ID {{ siguienteId() }} · se asigna solo al guardar</span></div>
          <div class="pc-grid">
            <div class="pc-campo"><v-icon>mdi-format-list-bulleted</v-icon><div><small>Select a Type</small><select v-model="nueva.tipo" class="pc-in"><option>material</option><option>service</option><option>comex services</option><option>asset</option></select></div></div>
            <div class="pc-campo ro"><v-icon>mdi-account-hard-hat</v-icon><div><small>Select a Project</small><span>{{ R.proyecto.nombre }}</span></div></div>
            <div class="pc-campo ro"><v-icon>mdi-account</v-icon><div><small>Project Manager</small><span>{{ R.proyecto.pm }}</span></div></div>
            <div class="pc-campo ro"><v-icon>mdi-barcode</v-icon><div><small>Project SAP Code</small><span>{{ R.proyecto.codigo_sap }}</span></div></div>
            <div class="pc-campo ro"><v-icon>mdi-file-document</v-icon><div><small>Project Offer</small><span>{{ R.proyecto.oferta || '—' }}</span></div></div>
            <div class="pc-campo"><v-icon>mdi-calendar</v-icon><div><small>Due Date</small><campo-fecha compacto v-model="nueva.entrega"></campo-fecha></div></div>
            <div class="pc-campo"><v-icon>mdi-account-box-outline</v-icon><div><small>Buyer</small><input v-model="nueva.comprador" class="pc-in" placeholder="Comprador"></div></div>
            <div class="pc-campo ro"><v-icon>mdi-account</v-icon><div><small>Requested by</small><span>{{ R.proyecto.pm }}</span></div></div>
            <div class="pc-campo"><v-icon>mdi-warehouse</v-icon><div><small>Delivery Location</small><input v-model="nueva.lugar" class="pc-in" placeholder="Lugar de entrega"></div></div>
            <div class="pc-campo"><v-icon>mdi-truck-delivery</v-icon><div><small>Is it an import?</small><select v-model="nueva.importacion" class="pc-in"><option>NO</option><option>YES</option></select></div></div>
            <div class="pc-campo"><v-icon>mdi-calendar-check</v-icon><div><small>Purchase Date</small><campo-fecha compacto v-model="nueva.fecha"></campo-fecha></div></div>
            <div class="pc-campo"><v-icon>mdi-store</v-icon><div><small>Supplier</small><input v-model="nueva.proveedor" class="pc-in" placeholder="Proveedor"></div></div>
            <div class="pc-campo pc-span3"><v-icon>mdi-text</v-icon><div><small>Notes · descripción de la compra</small><input v-model="nueva.notas" class="pc-in" placeholder="Ej.: Perfiles de aluminio para la fachada"></div></div>
          </div>
          <div class="pc-items"><div class="pc-items-tit">ITEMS</div>
            <table class="qt-items pc-nuevos">
              <thead><tr><th>INDEX</th><th>CODE</th><th>ITEM</th><th class="r">QTY</th><th>UNIT</th><th class="r">Unit Price</th><th class="r">SubTotal</th><th>NOTES</th><th></th></tr></thead>
              <tbody><tr v-for="(l, i) in nueva.lineas" :key="i">
                <td>{{ i + 1 }}</td><td><input v-model="l.codigo" class="pc-in" placeholder="Código"></td><td><input v-model="l.item" class="pc-in" placeholder="Material o concepto"></td>
                <td class="r"><input v-model="l.cantidad" type="number" min="0" class="pc-in r" style="width:80px"></td>
                <td><select v-model="l.unidad" class="pc-in"><option>un</option><option>kg</option><option>m</option><option>m2</option><option>ml</option><option>rollo</option><option>gl</option></select></td>
                <td class="r"><input v-model="l.precio" type="number" min="0" class="pc-in r" style="width:120px"></td>
                <td class="r">{{ dinero(subtotal(l)) }}</td><td><input v-model="l.nota" class="pc-in" placeholder="Opcional"></td>
                <td><v-icon v-if="nueva.lineas.length > 1" size="18" class="clic" title="Quitar" @click="nueva.lineas.splice(i, 1)">mdi-delete-outline</v-icon></td></tr></tbody>
              <tfoot><tr><td colspan="6"><v-btn variant="text" color="primary" size="small" prepend-icon="mdi-plus" @click="nueva.lineas.push(lineaVacia())">Agregar material</v-btn></td><td class="r"><b>{{ dinero(totalNueva) }}</b></td><td colspan="2" class="pa-nota">Total de la compra</td></tr></tfoot>
            </table>
          </div>
          <div class="pc-pie"><span class="pa-nota">Al guardar, la compra queda <b>pendiente de asignación</b>. La puedes distribuir entre scopes y paquetes ahora o después.</span><v-spacer></v-spacer><v-btn variant="text" @click="st.nuevo = false">Cancelar</v-btn><v-btn color="primary" variant="flat" rounded="pill" prepend-icon="mdi-content-save-outline" @click="guardarNueva">Guardar compra</v-btn></div>
        </div>
      </template>
      <template v-else-if="!compra">
        <div class="qt-cab"><span>PURCHASES</span><v-btn color="primary" rounded="pill" prepend-icon="mdi-plus" @click="abrirNueva">New</v-btn></div>
        <table class="qt-tab pc-lista">
          <thead><tr><th>ID</th><th>Type</th><th>Description</th><th>Supplier</th><th>Request date</th><th>Status</th><th>Total</th><th>Asignación</th></tr></thead>
          <tbody><tr v-for="c in lista" :key="c.id" class="qt-fila clic" @click="abrir(c.id)">
            <td><b>{{ c.id }}</b></td><td>{{ c.tipo }}</td><td style="text-align:left">{{ c.notas || '—' }}</td><td style="text-align:left">{{ c.proveedor }}</td><td>{{ fecha(c.fecha_solicitud) }}</td><td>{{ c.estado }}</td><td style="text-align:right">{{ dinero(c.total) }}</td>
            <td><span class="pc-chip" :class="estadoCompra(c)">{{ NOMBRE_EST_COMPRA[estadoCompra(c)] }}</span><div v-if="resumen(c)" class="pa-nota" style="margin-top:3px">{{ resumen(c) }}</div></td></tr></tbody>
        </table>
      </template>
      <div v-else class="pc">
        <div class="pc-tit"><v-btn icon variant="text" color="primary" density="comfortable" @click="st.id = null"><v-icon>mdi-close</v-icon></v-btn><b>Purchase ID: {{ compra.id }}</b><span class="pc-chip" :class="estadoCompra(compra)" style="margin-left:12px">{{ NOMBRE_EST_COMPRA[estadoCompra(compra)] }}</span></div>
        <div class="pc-grid">
          <div class="pc-campo"><v-icon>mdi-format-list-bulleted</v-icon><div><small>Select a Type</small><span>{{ compra.tipo }}</span></div></div>
          <div class="pc-campo"><v-icon>mdi-account-hard-hat</v-icon><div><small>Select a Project</small><span>{{ R.proyecto.nombre }}</span></div></div>
          <div class="pc-campo"><v-icon>mdi-account</v-icon><div><small>Project Manager</small><span>{{ R.proyecto.pm }}</span></div></div>
          <div class="pc-campo"><v-icon>mdi-barcode</v-icon><div><small>Project SAP Code</small><span>{{ R.proyecto.codigo_sap }}</span></div></div>
          <div class="pc-campo"><v-icon>mdi-file-document</v-icon><div><small>Project Offer</small><span>{{ R.proyecto.oferta || '—' }}</span></div></div>
          <div class="pc-campo"><v-icon>mdi-calendar</v-icon><div><small>Due Date</small><span>{{ fecha(compra.fecha_entrega) }}</span></div></div>
          <div class="pc-campo"><v-icon>mdi-account-box-outline</v-icon><div><small>Buyer</small><span>{{ compra.comprador || '—' }}</span></div></div>
          <div class="pc-campo"><v-icon>mdi-account</v-icon><div><small>Requested by</small><span>{{ compra.solicitante || '—' }}</span></div></div>
          <div class="pc-campo"><v-icon>mdi-warehouse</v-icon><div><small>Delivery Location</small><span>{{ compra.lugar || '—' }}</span></div></div>
          <div class="pc-campo"><v-icon>mdi-truck-delivery</v-icon><div><small>Is it an import?</small><span>{{ compra.es_importacion ? 'YES' : 'NO' }}</span></div></div>
          <div class="pc-campo"><v-icon>mdi-text</v-icon><div><small>Notes</small><span :title="compra.notas">{{ compra.notas || '—' }}</span></div></div>
          <div class="pc-campo pc-asig"><v-icon>mdi-folder-outline</v-icon><div style="flex:1;min-width:0"><small>Scope</small>
            <v-select :items="scopeOps" :model-value="selScopes" @update:model-value="setScopes" multiple chips closable-chips variant="plain" density="compact" hide-details :disabled="finalizada" placeholder="Elige uno o varios" class="pc-sel"></v-select></div></div>
          <div class="pc-campo pc-asig pc-span2"><v-icon>mdi-package-variant-closed</v-icon><div style="flex:1;min-width:0"><small>Paquete</small>
            <v-select :items="actOps" :model-value="selActs" @update:model-value="setActs" multiple chips closable-chips variant="plain" density="compact" hide-details :disabled="!selScopes.length || finalizada" :placeholder="selScopes.length ? 'Elige uno o varios paquetes' : 'Primero elige el scope'" no-data-text="Ese scope todavía no tiene paquetes" class="pc-sel"></v-select></div></div>
        </div>
        <div class="pc-dist2">
          <div class="pc-resumen">
            <v-btn icon variant="text" density="compact" :title="st.ver ? 'Ocultar el detalle' : 'Mostrar el detalle'" @click="st.ver = !st.ver"><v-icon color="primary" size="20">{{ st.ver ? 'mdi-eye' : 'mdi-eye-off' }}</v-icon></v-btn>
            <span class="pc-res-t">{{ resumen(compra) || 'Sin asignar' }}</span>
            <div class="pc-res-barra" :title="p1(suma) + ' distribuido'"><i :style="{ width: Math.min(100, suma) + '%' }"></i></div>
          </div>
          <div v-if="st.ver && filas.length" class="pc-det">
            <div v-for="(f, i) in filas" :key="i" class="pc-lin">
              <div class="pc-lin-n"><span>{{ nombreAct(f) }}</span><small>{{ nombreScope(f.scope) }}</small></div>
              <span class="pc-lin-p"><input class="pc-pct" :value="f.pct" :disabled="finalizada" @change="e => setPct(f, e.target.value, e.target)"> %</span>
              <span class="pc-lin-v">{{ dinero(compra.total * (Number(f.pct) || 0) / 100) }}</span>
              <v-icon v-if="!finalizada" size="16" class="clic pc-lin-x" title="Quitar" @click="quitarPaquete(f)">mdi-close</v-icon><span v-else class="pc-lin-x"></span>
            </div>
            <div class="pc-lin-pie">
              <span v-if="suma < 99.999" class="pc-falta">Falta {{ p1(100 - suma) }} · {{ dinero(compra.total * (100 - suma) / 100) }}</span>
              <span v-else class="pc-ok100"><v-icon size="16">mdi-check-circle</v-icon> 100 % asignado</span>
              <v-spacer></v-spacer>
              <template v-if="finalizada"><span class="pc-ok100">Finalizada</span><v-btn variant="text" color="primary" size="small" @click="editarDist">Editar</v-btn></template>
              <v-btn v-else color="primary" variant="flat" rounded="pill" size="small" :disabled="suma < 99.999" :title="suma < 99.999 ? 'Para finalizar debe sumar 100 %' : ''" @click="finalizar">Finalizar</v-btn>
            </div>
          </div>
        </div>
        <div class="pc-adj"><span><b>ATTACHED:</b> <span class="pa-nota">—</span><v-btn icon="mdi-plus" size="small" color="primary" variant="flat" title="Ya existe en Project Agenda"></v-btn></span><span><b>QUOTES:</b> <span class="pa-nota">—</span><v-btn icon="mdi-plus" size="small" color="primary" variant="flat" title="Ya existe en Project Agenda"></v-btn></span><span><b>ORDERS:</b> <span class="pa-nota">{{ compra.orden_compra || '—' }}</span><v-btn icon="mdi-plus" size="small" color="primary" variant="flat" title="Ya existe en Project Agenda"></v-btn></span></div>
        <div class="pc-adj"><b>INVOICES:</b></div>
        <div class="pc-items"><div class="pc-items-tit">ITEMS</div>
          <table class="qt-items">
            <thead><tr><th>INDEX</th><th>CODE</th><th>ITEM</th><th class="r">QTY</th><th class="r">Unit Price</th><th class="r">SubTotal</th><th>NOTES</th><th class="c">ACTION</th></tr></thead>
            <tbody><tr v-for="l in compra.lineas" :key="l.id"><td>{{ l.indice }}</td><td>{{ l.codigo }}</td><td>{{ l.item }}</td><td class="r">{{ num(l.cantidad, 0) }} {{ l.unidad }}</td><td class="r">{{ dinero(l.precio_unitario_cop) }}</td><td class="r">{{ dinero(l.subtotal) }}</td><td>{{ l.nota || '' }}</td><td class="c"><v-icon size="18" color="grey-darken-1">mdi-upload</v-icon> <v-icon size="18" color="grey-darken-1">mdi-eye-outline</v-icon></td></tr></tbody>
            <tfoot><tr><td colspan="5" class="r"><b>Total</b></td><td class="r"><b>{{ dinero(compra.total) }}</b></td><td colspan="2"></td></tr></tfoot>
          </table>
        </div>
        <details v-if="historial.length" class="pc-hist" style="margin-top:12px"><summary>Historial de cambios ({{ historial.length }})</summary><div v-for="(h, i) in historial" :key="i" class="pc-hist-f"><span>{{ hora(h.fecha) }}</span><b>{{ h.quien }}</b><span>{{ h.accion }}</span></div></details>
        <div class="pc-pie"><v-btn variant="tonal" rounded="pill" disabled>Reject</v-btn><v-spacer></v-spacer><v-btn variant="tonal" rounded="pill" disabled>{{ compra.estado }}</v-btn></div>
      </div>
    </div>`
  };

  /* ---------------- Detalle del proyecto ---------------- */
  const Detalle = {
    setup() {
      const r = R;
      const sinDatos = computed(() => TABS_PROYECTO.find(t => t[0] === S.tab)[1]);
      const grupo = computed({ get: () => grupoDe(S.sub), set: g => { S.sub = ultimaVista[g]; } });
      watch(() => S.sub, s => { ultimaVista[grupoDe(s)] = s; });
      return { r, TABS_PROYECTO, SUBTABS, GRUPOS, grupo, sinDatos };
    },
    template: `<div v-if="r">
      <div class="pa-title"><v-btn icon variant="text" density="comfortable" @click="S.vista = 'proyectos'" title="Cerrar"><v-icon>mdi-close</v-icon></v-btn>{{ r.proyecto.nombre }}</div>
      <v-tabs v-model="S.tab" class="pa-tabs" height="56" show-arrows color="primary">
        <v-tab v-for="t in TABS_PROYECTO" :key="t[0]" :value="t[0]">{{ t[1] }}</v-tab>
      </v-tabs>
      <cotizaciones v-if="S.tab === 'quotes'"></cotizaciones>
      <pestana-compras v-else-if="S.tab === 'purchases'"></pestana-compras>
      <div v-else-if="S.tab !== 'evaluation'" class="pa-panel"><p style="font-size:15px;margin:8px 0">La pestaña <b>{{ sinDatos.toUpperCase() }}</b> ya existe en Project Agenda. Esta maqueta solo construye la pestaña nueva <b>EVALUATION</b>.</p><v-btn color="primary" rounded="pill" @click="S.tab = 'evaluation'">Ir a Evaluation</v-btn></div>
      <template v-else>
        <v-tabs v-model="grupo" class="pa-subtabs" height="48" color="primary">
          <v-tab v-for="t in SUBTABS" :key="t[0]" :value="t[0]">{{ t[1] }}</v-tab>
        </v-tabs>
        <div class="pa-panel">
          <div class="pa-vistas">
            <v-btn v-for="v in GRUPOS[grupo]" :key="v[0]" :prepend-icon="v[2]" rounded="pill" size="small" :variant="S.sub === v[0] ? 'flat' : 'text'" :color="S.sub === v[0] ? 'primary' : 'grey-darken-2'" @click="S.sub = v[0]">{{ v[1] }}</v-btn>
          </div>
          <div v-if="grupo === 'estadisticas'" class="pa-toolbar">
            <div class="pa-nota">Línea base: cotización <b>{{ r.version ? r.version.version : '—' }}</b> aprobada el {{ r.version ? fecha(r.version.fecha_aprobacion) : '—' }} · Corte {{ fecha(r.corte) }}{{ r.usd ? ' · TRM cotización ' + num(r.trmCot, 0) : ' · Proyecto nacional' }}</div>
            <v-spacer></v-spacer>
            <v-switch v-if="grupo === 'estadisticas'" :model-value="prorrateoEf" @update:model-value="v => S.prorrateo = v" color="primary" density="compact" hide-details inset label="Prorratear compras globales"></v-switch>
            <v-switch :model-value="S.moneda === 'USD'" @update:model-value="v => S.moneda = v ? 'USD' : 'COP'" color="primary" density="compact" hide-details inset :label="S.moneda === 'USD' ? 'Original (USD)' : 'Original (COP)'"></v-switch>
          </div>
          <resumen v-if="S.sub === 'resumen'"></resumen>
          <gantt v-else-if="S.sub === 'cronograma'"></gantt>

          <mano-obra v-else-if="S.sub === 'mod'"></mano-obra>
          <valor-ganado v-else-if="S.sub === 'valor'"></valor-ganado>
          <scopes v-else-if="S.sub === 'scopes'"></scopes>
          <familias v-else-if="S.sub === 'familias'"></familias>
          <compras v-else-if="S.sub === 'compras'"></compras>
          <ingresos v-else-if="S.sub === 'ingresos'"></ingresos>
          <calidad v-else-if="S.sub === 'calidad'"></calidad>
          <p v-if="S.moneda === 'USD' && !r.usd" class="pa-nota" style="margin-top:12px">* Proyecto nacional: los valores en USD usan la TRM de referencia ({{ num(r.trmRef, 0) }}) y son estimados.</p>
        </div>
      </template>
    </div>`
  };

  /* ---------------- RESUMEN ---------------- */
  const Resumen = {
    setup() {
      const r = R;
      const curva = computed(() => {
        const cr = CR.value;
        const pts = r.value.fuenteEVM === 'cronograma' ? Cronograma.curva(cr, Cronograma.vigente(cr).estructura, ctx.value.cfg, ctx.value.corte) : Motor.curvaS(ctx.value, r.value);
        const serie = (k) => pts.filter(p => p[k] != null).map(p => [p.fecha, enMoneda(p[k])]);
        const u = S.moneda === 'USD' ? '$' : 'COP';
        return {
          color: ['#9e9e9e', '#1976D2', '#f57c00'], grid: { left: 70, right: 30, top: 40, bottom: 30 },
          legend: { top: 0, left: 0, textStyle: { color: '#444' } },
          tooltip: { trigger: 'axis', ...tooltip, valueFormatter: v => num(v, 0) + ' ' + u },
          xAxis: ejeTiempo,
          yAxis: { type: 'value', axisLabel: { color: '#777', formatter: v => S.moneda === 'USD' ? num(v / 1e3, 0) + ' K' : num(v / 1e6, 0) + ' M' }, splitLine: { lineStyle: { color: '#eee' } } },
          series: [
            { name: 'Valor planeado (PV)', type: 'line', showSymbol: false, data: serie('pv'), lineStyle: { width: 2, type: 'solid' } },
            { name: 'Valor ganado (EV)', type: 'line', showSymbol: false, step: false, data: serie('ev'), lineStyle: { width: 3 } },
            { name: 'Costo real (AC)', type: 'line', showSymbol: false, data: serie('ac'), lineStyle: { width: 3 } }
          ]
        };
      });
      return { r, curva };
    },
    template: `<div>
      <div v-if="!r.fuenteEVM" class="pa-banner"><v-icon color="#f0b429" size="26">mdi-chart-gantt</v-icon><span>El cronograma todavía <b>no tiene línea base aprobada</b>. Mientras tanto, los indicadores se calculan con los porcentajes de los milestones, que no están ligados al presupuesto de cada actividad.</span><a class="review" @click="S.sub = 'cronograma'">IR AL SCHEDULE</a></div>
      <div class="pa-fila kpi-fila" style="margin:14px 0 16px">
        <kpi icono="mdi-progress-check" color="#3a8ee6" :ayuda="r.fuenteEVM ? 'avanceCrono' : 'avance'" etiqueta="Avance" :valor="pct(r.total.avance)" :sub="'Planeado ' + pct(r.total.avancePlan)"></kpi>
        <kpi icono="mdi-speedometer" color="#f2a51a" :ayuda="r.fuenteEVM ? 'vgCPI' : 'cpi'" etiqueta="CPI (costo)" :sub="r.fuenteEVM ? 'Valor ganado ÷ costo real' : 'CPI de compras: ' + num(r.total.cpiCompras, 2)"><sem :v="r.total.cpi" :s="r.total.semCPI"></sem></kpi>
        <kpi icono="mdi-calendar-clock" color="#2e9e4f" :ayuda="r.fuenteEVM ? 'vgSPI' : 'spi'" etiqueta="SPI (plazo)" sub="Valor ganado ÷ valor planeado"><sem :v="r.total.spi" :s="r.total.semSPI"></sem></kpi>
        <kpi icono="mdi-calculator-variant" color="#e8743b" :ayuda="r.fuenteEVM ? 'vgEAC' : 'eac'" etiqueta="Costo al terminar (EAC)" :valor="dinero(r.total.eac, r, true)" :sub="'Presupuesto ' + dinero(r.fuenteEVM ? r.total.bacCrono : r.total.bacConCO, r, true)"></kpi>
        <kpi icono="mdi-chart-line" color="#3a8ee6" ayuda="margenProy" etiqueta="Margen proyectado" :valor="pct(r.total.margenProyPct)" :sub="'Cotizado ' + pct(r.total.margenCotPct) + ' · ' + dinero(r.total.margenProy, r, true)"></kpi>
        <kpi icono="mdi-swap-horizontal" color="#8e6fd8" ayuda="efectoTRM" etiqueta="Efecto TRM" :valor="r.usd ? dinero(r.total.efecto, r, true) : 'No aplica'" :sub="r.usd ? (r.total.efectoEstimado ? 'Más ' + dinero(r.total.efectoEstimado, r, true) + ' estimado' : 'Solo facturas con TRM') : 'Proyecto nacional en COP'"></kpi>
      </div>
      <div class="pa-grid2">
        <div class="pa-card"><h2>Curva S: planeado vs. ganado vs. costo real <ayuda k="curvaS"></ayuda></h2><grafica :opcion="curva" :alto="340"></grafica>
          <p class="pa-nota">Si la línea naranja (costo real) va por encima de la azul (valor ganado), se está gastando más de lo que vale el trabajo hecho. Si la azul va por debajo de la gris, el proyecto va atrasado.</p></div>
        <tendencia></tendencia>
        <div class="pa-card"><h2>Margen: operación vs. TRM <ayuda k="margenOpTrm"></ayuda></h2>
          <table class="pa-table"><tbody>
            <tr><td>Margen cotizado</td><td class="r">{{ dinero(r.total.margenCot, r) }}</td><td class="r">{{ pct(r.total.margenCotPct) }}</td></tr>
            <tr><td>Efecto de la ejecución (BAC − EAC)</td><td class="r" :class="r.total.margenOper - r.total.margenCot < 0 ? 'neg' : 'pos'">{{ dinero(r.total.margenOper - r.total.margenCot, r) }}</td><td></td></tr>
            <tr><td>Efecto cambiario (facturas con TRM)</td><td class="r" :class="r.total.efecto < 0 ? 'neg' : 'pos'">{{ r.usd ? dinero(r.total.efecto, r) : 'No aplica' }}</td><td></td></tr>
            <tr v-if="r.total.efectoEstimado"><td>Efecto cambiario estimado <org o="estimada"></org></td><td class="r">{{ dinero(r.total.efectoEstimado, r) }}</td><td></td></tr>
            <tr class="tot"><td>Margen proyectado</td><td class="r">{{ dinero(r.total.margenProy, r) }}</td><td class="r">{{ pct(r.total.margenProyPct) }}</td></tr>
          </tbody></table></div>
        <div class="pa-card"><h2>Facturado vs. avance <ayuda k="facturadoAvance"></ayuda></h2>
          <table class="pa-table"><tbody>
            <tr><td style="width:40%">Avance real</td><td><barra :v="r.total.avance"></barra></td></tr>
            <tr><td>Facturado (sin proformas)</td><td><barra :v="r.total.pctFacturado" color="#36c25b"></barra></td></tr>
            <tr><td>Gastado (AC ÷ BAC)</td><td><barra :v="r.total.pctGastado" color="#f57c00"></barra></td></tr>
          </tbody></table>
          <h2 style="margin-top:14px">Cotización inicial vs. con change orders <ayuda k="cotizacionCO"></ayuda></h2>
          <table class="pa-table"><thead><tr><th></th><th class="r">Costo (BAC)</th><th class="r">Precio</th></tr></thead><tbody>
            <tr><td>Cotización inicial</td><td class="r">{{ dinero(r.total.inicial.bac, r) }}</td><td class="r">{{ ventaOriginal(r.total.inicial.precio, r.proyecto) }}</td></tr>
            <tr><td>Con change orders</td><td class="r">{{ dinero(r.total.conCO.bac, r) }}</td><td class="r">{{ ventaOriginal(r.total.conCO.precio, r.proyecto) }}</td></tr>
          </tbody></table>
          <p class="pa-nota">En la fase 1 no se cargan change orders; el modelo ya los admite ligados a un scope group.</p></div>
      </div>
    </div>`
  };

  /* ---------------- SCOPES ---------------- */
  const Scopes = {
    setup() {
      const r = R;
      const hitos = computed(() => ctx.value.hitos.map(h => ({ ...h, peso: ctx.value.cfg.pesos[h.id] || 0 })));
      const celda = (f, h) => { const m = f.milestones && f.milestones[h.id]; const v = m ? Number(m.porcentaje) || 0 : 0; return { v, c: v >= 1 ? 'ok' : v > 0 ? 'par' : '' }; };
      const toggle = id => { S.abiertos[id] = !S.abiertos[id]; };
      const todos = v => { for (const f of r.value.scopes) S.abiertos[f.id] = v; };
      const secciones = f => [...Motor.SECCIONES, 'sin_clasificar'].map(s => ({ s, pres: f.secciones[s] || 0, real: f.seccionesReal[s] || 0 })).filter(x => x.pres || x.real);
      return { r, hitos, celda, toggle, todos, secciones };
    },
    template: `<div>
      <banner v-for="a in r.alertas.filter(a => a.destino === 'SCOPES')" :key="a.tipo" :a="a"></banner>
      <div class="pa-toolbar">
        <v-btn-toggle v-model="S.vistaScopes" mandatory density="compact" color="primary" variant="outlined" divided>
          <v-btn value="milestones">Milestones</v-btn><v-btn value="costos">Costo y margen</v-btn>
        </v-btn-toggle>
        <v-spacer></v-spacer>
        <v-btn-toggle density="compact" variant="outlined" divided><v-btn @click="todos(true)">Expand all</v-btn><v-btn @click="todos(false)">Collapse all</v-btn></v-btn-toggle>
      </div>
      <div class="pa-tw"><table class="pa-table">
        <thead v-if="S.vistaScopes === 'milestones'"><tr><th></th><th>Quote</th><th>Scope / Item</th><th>Type of scope</th><th class="r">Price</th>
          <th v-for="h in hitos" :key="h.id" class="c">{{ h.nombre }}<small>({{ num(h.peso * 100, 0) }}%)</small></th>
          <th>Progress</th><th class="c">Plan</th><th class="c">SPI</th><th>Actualizado</th></tr></thead>
        <thead v-else><tr><th></th><th>Scope / Item</th><th class="r">BAC</th><th class="r">EV</th><th class="r">AC</th><th class="c">CPI</th><th class="c">CPI compras</th><th class="r">EAC</th><th class="r">Margen cotizado</th><th class="r">Margen proyectado</th><th>Facturado vs. avance</th></tr></thead>
        <tbody>
          <template v-for="f in r.scopes" :key="f.id">
            <tr class="clic" @click="toggle(f.id)" :class="{ sel: S.abiertos[f.id] }">
              <td style="width:30px"><v-icon size="18">{{ S.abiertos[f.id] ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon></td>
              <template v-if="S.vistaScopes === 'milestones'">
                <td>{{ r.version ? r.version.version : '' }}</td>
                <td><b>{{ f.nombre }}</b><div class="pa-nota">{{ f.items.map(i => '#' + i.numero).join(', ') }}</div></td>
                <td>{{ [...new Set(f.items.map(i => i.categoria))].join(', ') }}</td>
                <td class="r">{{ ventaOriginal(f.precioConCO, r.proyecto) }}</td>
                <td v-for="h in hitos" :key="h.id" class="c"><span v-if="f.sinGrupo" class="pa-nota">—</span><span v-else class="hito" :class="celda(f, h).c">{{ celda(f, h).v ? num(celda(f, h).v * 100, 0) + '%' : '—' }}</span></td>
                <td><barra v-if="!f.sinGrupo" :v="f.avance" :b="f.avancePlan"></barra><span v-else class="pa-nota">Sin scope group</span></td>
                <td class="c">{{ pct(f.avancePlan, 0) }}</td>
                <td class="c"><sem v-if="!f.sinGrupo" :v="f.spi" :s="f.semSPI"></sem></td>
                <td><span :class="f.diasSinActualizar > ctx.cfg.dias_milestones_al_dia ? 'neg' : ''">{{ fecha(f.actualizado) }}</span></td>
              </template>
              <template v-else>
                <td><b>{{ f.nombre }}</b></td>
                <td class="r">{{ dinero(f.bacConCO) }}</td><td class="r">{{ dinero(f.ev) }}</td>
                <td class="r">{{ dinero(f.ac) }}<div class="pa-nota" v-if="r.prorrateo && f.parteGlobal">incl. {{ dinero(f.parteGlobal, r, true) }} prorrateado</div></td>
                <td class="c"><sem v-if="!f.sinGrupo" :v="f.cpi" :s="f.semCPI"></sem></td>
                <td class="c"><sem v-if="!f.sinGrupo" :v="f.cpiCompras" :s="f.semCPICompras"></sem></td>
                <td class="r">{{ dinero(f.eac) }}</td>
                <td class="r">{{ pct(f.margenCotPct) }}</td>
                <td class="r" :class="f.margenProyPct < f.margenCotPct ? 'neg' : 'pos'">{{ pct(f.margenProyPct) }}</td>
                <td><barra :v="f.pctFacturado" :b="f.avance" color="#36c25b"></barra></td>
              </template>
            </tr>
            <tr v-if="S.abiertos[f.id]" class="det"><td :colspan="S.vistaScopes === 'milestones' ? hitos.length + 9 : 11">
              <div class="pa-grid2" style="margin-top:8px">
                <div><div class="pa-nota" style="margin-bottom:4px">Desglose por sección de costo (real según la familia de cada compra{{ r.prorrateo ? ', sin prorrateo' : '' }})</div>
                  <table class="pa-table"><thead><tr><th>Sección</th><th class="r">Presupuesto</th><th class="r">Comprado</th><th class="r">Diferencia</th></tr></thead><tbody>
                    <tr v-for="x in secciones(f)" :key="x.s"><td>{{ SECCION[x.s] }}</td><td class="r">{{ dinero(x.pres) }}</td><td class="r">{{ dinero(x.real) }}</td><td class="r" :class="x.pres - x.real < 0 ? 'neg' : ''">{{ dinero(x.pres - x.real) }}</td></tr>
                  </tbody></table></div>
                <div><div class="pa-nota" style="margin-bottom:4px">Ítems de la cotización</div>
                  <table class="pa-table"><thead><tr><th>#</th><th>Description</th><th>Category</th><th class="r">Qty</th><th class="r">Cost</th><th class="r">Sale price</th></tr></thead><tbody>
                    <tr v-for="it in f.items" :key="it.id"><td>{{ it.numero }}</td><td>{{ it.descripcion }}</td><td>{{ it.categoria }}</td><td class="r">{{ num(it.cantidad, 2) }} {{ it.unidad }}</td><td class="r">{{ dinero(it.costo_cop) }}</td><td class="r">{{ ventaOriginal(it.precio_venta, r.proyecto) }}</td></tr>
                  </tbody></table></div>
              </div></td></tr>
          </template>
          <tr class="tot" v-if="S.vistaScopes === 'costos'"><td></td><td>Total proyecto (incluye compras globales)</td><td class="r">{{ dinero(r.total.bacConCO) }}</td><td class="r">{{ dinero(r.total.ev) }}</td><td class="r">{{ dinero(r.total.ac) }}</td><td class="c"><sem :v="r.total.cpi" :s="r.total.semCPI"></sem></td><td class="c"><sem :v="r.total.cpiCompras" :s="r.total.semCPICompras"></sem></td><td class="r">{{ dinero(r.total.eac) }}</td><td class="r">{{ pct(r.total.margenCotPct) }}</td><td class="r">{{ pct(r.total.margenProyPct) }}</td><td><barra :v="r.total.pctFacturado" :b="r.total.avance" color="#36c25b"></barra></td></tr>
        </tbody></table></div>
      <p class="pa-nota" style="margin-top:10px" v-if="S.vistaScopes === 'milestones'">Barra azul: avance real. Línea naranja: avance planeado según las fechas de los hitos. Las fechas en rojo llevan más de {{ ctx.cfg.dias_milestones_al_dia }} días sin actualizar.</p>
      <p class="pa-nota" style="margin-top:10px" v-else>Compras globales del proyecto: {{ dinero(r.total.global) }}. {{ r.prorrateo ? 'Están repartidas entre los scopes según su presupuesto de materiales.' : 'No están repartidas: los scopes se ven mejor de lo que están. Actívalo con "Prorratear compras globales".' }} En "Facturado vs. avance", la barra verde es lo facturado y la línea naranja el avance.</p>
    </div>`
  };

  /* ---------------- FAMILIAS ---------------- */
  const Familias = {
    setup() {
      const r = R;
      const lista = computed(() => r.value.familias.lista.filter(f => f.presupuesto || f.comprado));
      const opcion = computed(() => {
        const l = [...lista.value].reverse(), f = v => enMoneda(v);
        return {
          color: ['#9e9e9e', '#1976D2'], grid: { left: 10, right: 40, top: 34, bottom: 10, containLabel: true },
          legend: { top: 0, left: 0 }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, ...tooltip, valueFormatter: v => num(v, 0) + (S.moneda === 'USD' ? ' $' : ' COP') },
          xAxis: { type: 'value', axisLabel: { color: '#777', formatter: v => S.moneda === 'USD' ? num(v / 1e3, 0) + ' K' : num(v / 1e6, 0) + ' M' }, splitLine: { lineStyle: { color: '#eee' } } },
          yAxis: { type: 'category', data: l.map(x => x.nombre), axisLabel: { color: '#444', fontSize: 12 }, axisTick: { show: false } },
          series: [{ name: 'Presupuestado', type: 'bar', barWidth: 10, data: l.map(x => f(x.presupuesto)), itemStyle: { borderRadius: [0, 3, 3, 0] } }, { name: 'Comprado', type: 'bar', barWidth: 10, data: l.map(x => f(x.comprado)), itemStyle: { borderRadius: [0, 3, 3, 0] } }]
        };
      });
      const abrir = id => { S.dialogo = { abierto: true, tipo: 'familia', id }; };
      const clicBarra = p => { const l = [...lista.value].reverse(); abrir(l[p.dataIndex].id); };
      return { r, lista, opcion, abrir, clicBarra };
    },
    template: `<div>
      <banner v-for="a in r.alertas.filter(a => a.destino === 'FAMILIAS')" :key="a.tipo" :a="a"></banner>
      <div class="pa-card" style="margin-bottom:16px"><h2>Presupuestado vs. comprado por familia <ayuda k="familiasG"></ayuda></h2><grafica :opcion="opcion" :alto="Math.max(260, lista.length * 42 + 60)" @clicbarra="clicBarra"></grafica><p class="pa-nota">Haz clic en una barra o en una fila para ver las líneas cotizadas y compradas.</p></div>
      <div class="pa-tw"><table class="pa-table">
        <thead><tr><th>Familia</th><th class="r">Presupuestado</th><th class="r">Comprado</th><th class="r">Diferencia</th><th>% consumido</th><th class="r">En stock</th><th>Cómo se compara</th><th></th></tr></thead>
        <tbody><tr v-for="f in lista" :key="f.id" class="clic" @click="abrir(f.id)">
          <td><b>{{ f.nombre }}</b></td><td class="r">{{ dinero(f.presupuesto) }}</td><td class="r">{{ dinero(f.comprado) }}</td>
          <td class="r" :class="f.diferencia < 0 ? 'neg' : ''">{{ f.presupuesto ? dinero(f.diferencia) : '—' }}</td>
          <td><barra v-if="f.presupuesto" :v="f.pctConsumido" :color="f.pctConsumido > 1 ? '#e53935' : ''"></barra><span v-else class="pa-nota">—</span></td>
          <td class="r">{{ f.enStock ? dinero(f.enStock) : '—' }}</td>
          <td class="pa-nota">{{ f.id === 'sin' ? 'Pendiente de clasificar' : f.presupuesto ? 'Contra materiales cotizados' : f.seccionPresupuesto != null ? 'Contra la sección ' + SECCION[f.seccion] : 'No presupuestado' }}</td>
          <td><v-icon size="20" color="grey">mdi-eye</v-icon></td></tr></tbody></table></div>
      <div class="pa-card" style="margin-top:16px" v-if="r.familias.porSeccion.length"><h2>Familias que no se cotizan como material <ayuda k="familiasSeccion"></ayuda></h2>
        <p class="pa-nota" style="margin-top:-4px">Pintura, servicios, consumibles y logística no aparecen en el desglose de materiales. Se comparan contra la sección de costo que les corresponde.</p>
        <table class="pa-table"><thead><tr><th>Sección de costo</th><th>Familias</th><th class="r">Presupuesto de la sección</th><th class="r">Comprado</th><th class="r">Diferencia</th></tr></thead><tbody>
          <tr v-for="s in r.familias.porSeccion" :key="s.seccion"><td>{{ SECCION[s.seccion] }}</td><td>{{ s.familias.map(nombreFamilia).join(', ') }}</td><td class="r">{{ dinero(s.presupuesto) }}</td><td class="r">{{ dinero(s.comprado) }}</td><td class="r" :class="s.presupuesto - s.comprado < 0 ? 'neg' : ''">{{ dinero(s.presupuesto - s.comprado) }}</td></tr>
        </tbody></table>
        <p class="pa-nota">La sección Fabrication Process incluye mano de obra propia, que se verá cuando se conecte el Time Report.</p></div>
    </div>`
  };

  /* ---------------- COMPRAS ---------------- */
  const Compras = {
    setup() {
      const r = R;
      const opcionesScope = computed(() => [{ title: 'Global (sin scope)', value: 'GLOBAL' }, ...(S.datos.scope_groups || []).filter(s => s.proyecto_id === r.value.proyecto.id).map(s => ({ title: s.nombre, value: s.id }))]);
      const lista = computed(() => {
        const f = S.filtro, t = Motor.norm(f.texto);
        return r.value.compras.filter(c => (f.estado === 'todas' || (f.estado === 'vivas' ? c.estado !== 'Closed' : c.estado === 'Closed'))
          && (!f.tipo || c.tipo === f.tipo)
          && (!f.scope || (f.scope === 'SIN' ? !c.scope.id : f.scope === 'SUG' ? c.scope.origen === 'sugerida' : c.scope.id === f.scope))
          && (!t || Motor.norm([c.id, c.notas, c.proveedor, ...c.lineas.map(l => l.item + ' ' + l.codigo)].join(' ')).includes(t)))
          .sort((a, b) => (a.fecha_solicitud < b.fecha_solicitud ? 1 : -1));
      });
      const pagina = computed(() => lista.value.slice((S.pagina - 1) * S.porPagina, S.pagina * S.porPagina));
      watch(() => [S.filtro.estado, S.filtro.scope, S.filtro.texto, S.filtro.tipo], () => { S.pagina = 1; });
      const valorScope = c => (c.scope.id ? c.scope.id : 'GLOBAL');
      const confirmar = c => asignarScope(c.id, c.scope.id || 'GLOBAL');
      const familias = c => [...new Set(c.lineas.map(l => l.familia || null))];
      const abrir = c => { S.dialogo = { abierto: true, tipo: 'compra', id: c.id }; };
      const nombreSG = id => { const s = (S.datos.scope_groups || []).find(x => x.id === id); return s ? s.nombre : id === Motor.SIN_SCOPE ? 'Ítems sin scope group' : id; };
      const textoReparto = c => c.reparto.map(p => nombreSG(p.sg) + ' ' + String(Math.round(p.pct * 10) / 10).replace('.', ',') + ' %').join(' · ');
      return { r, opcionesScope, lista, pagina, valorScope, confirmar, familias, abrir, textoReparto, irReparto };
    },
    template: `<div>
      <banner v-for="a in r.alertas.filter(a => a.destino === 'COMPRAS')" :key="a.tipo" :a="a"></banner>
      <div class="pa-toolbar">
        <v-btn-toggle v-model="S.filtro.estado" mandatory density="compact" variant="flat" color="grey-lighten-1" bg-color="grey-lighten-3">
          <v-btn value="vivas">Live purchases</v-btn><v-btn value="cerradas">Closed</v-btn><v-btn value="todas">Todas</v-btn>
        </v-btn-toggle>
        <v-select v-model="S.filtro.scope" class="mini" density="compact" hide-details variant="outlined" bg-color="white" label="Scope" :items="[{ title: 'Todos', value: '' }, { title: 'Sin scope', value: 'SIN' }, { title: 'Scope sugerido por confirmar', value: 'SUG' }, ...opcionesScope.filter(o => o.value !== 'GLOBAL')]"></v-select>
        <v-select v-model="S.filtro.tipo" class="mini" style="min-width:170px" density="compact" hide-details variant="outlined" bg-color="white" label="Type" :items="[{ title: 'Todos', value: '' }, 'material', 'service', 'comex services']"></v-select>
        <v-text-field v-model="S.filtro.texto" density="compact" hide-details variant="outlined" bg-color="white" prepend-inner-icon="mdi-magnify" label="Buscar ID, ítem, código o nota" style="max-width:300px"></v-text-field>
        <v-spacer></v-spacer><span class="pa-nota">{{ lista.length }} compras · {{ dinero(lista.reduce((a, c) => a + c.total, 0)) }}</span>
      </div>
      <div class="pa-tw"><table class="pa-table">
        <thead><tr><th>ID</th><th>Type</th><th>Items</th><th class="r">Total price</th><th>Req date</th><th class="c">Status</th><th>Notes</th><th>Scope</th><th>Familias</th><th>TRM</th><th class="c">Actions</th></tr></thead>
        <tbody><tr v-for="c in pagina" :key="c.id">
          <td>{{ c.id }}<div v-if="c.ficticio" class="pa-nota">ficticio</div></td><td>{{ c.tipo }}</td>
          <td style="max-width:260px">{{ c.lineas.map(l => l.item + ' (' + num(l.cantidad, l.unidad === 'kg' ? 1 : 0) + ')').join(' · ') }}</td>
          <td class="r">{{ num(c.total) }}</td><td>{{ fecha(c.fecha_solicitud) }}</td><td class="c"><est :e="c.estado"></est></td>
          <td style="max-width:220px" class="pa-nota">{{ c.notas || '—' }}</td>
          <td v-if="c.reparto" style="min-width:250px"><div class="reparto-txt">{{ c.reparto.length ? textoReparto(c) : 'Global (sin repartir)' }}</div>
            <div class="d-flex align-center ga-1"><org :o="c.scope.origen"></org><a v-if="c.scope.origen !== 'cronograma'" href="#" class="pa-nota" @click.prevent="irReparto(c)">Repartir en Purchases</a></div></td>
          <td v-else style="min-width:250px"><div class="d-flex align-center ga-1">
            <v-select :model-value="valorScope(c)" @update:model-value="v => asignarScope(c.id, v)" :items="opcionesScope" density="compact" hide-details variant="underlined" style="min-width:190px"></v-select>
            <v-btn v-if="c.scope.origen === 'sugerida'" icon size="x-small" color="primary" variant="tonal" title="Confirmar el scope sugerido" @click="confirmar(c)"><v-icon>mdi-check</v-icon></v-btn></div>
            <org :o="c.scope.origen"></org></td>
          <td><span v-for="f in familias(c)" :key="f || 'sin'" class="org" :class="f ? 'dato' : 'sin'">{{ nombreFamilia(f) }}</span></td>
          <td><span v-if="c.trmInfo.valor">{{ num(c.trmInfo.valor, 2) }} <org :o="c.trmInfo.origen === 'notas' ? 'notas' : 'dato'"></org></span><org v-else-if="c.trmInfo.origen === 'falta'" o="sin"></org><span v-else class="pa-nota">COP</span></td>
          <td class="c"><v-btn icon variant="text" size="small" @click="abrir(c)" title="Ver líneas y asignar familia"><v-icon>mdi-eye</v-icon></v-btn></td>
        </tr><tr v-if="!pagina.length"><td colspan="11" class="pa-nota">No hay compras con esos filtros.</td></tr></tbody></table>
        <div class="pa-pag"><span>Rows per page: {{ S.porPagina }}</span><span>{{ lista.length ? (S.pagina - 1) * S.porPagina + 1 : 0 }}-{{ Math.min(S.pagina * S.porPagina, lista.length) }} of {{ lista.length }}</span>
          <v-btn icon variant="text" size="small" :disabled="S.pagina === 1" @click="S.pagina--"><v-icon>mdi-chevron-left</v-icon></v-btn><v-btn icon variant="text" size="small" :disabled="S.pagina * S.porPagina >= lista.length" @click="S.pagina++"><v-icon>mdi-chevron-right</v-icon></v-btn></div></div>
      <p class="pa-nota" style="margin-top:10px">{{ r.compras.some(c => c.reparto) ? 'El scope de cada compra sale del reparto por % que se hace en la pestaña Purchases, el mismo que usa el Actual Cost del cronograma.' : 'El scope se sugiere leyendo "Scope: …" en las notas. Confírmalo con ✓ o cámbialo en la lista.' }} Las compras siempre se registran en COP; la TRM solo se muestra como referencia.</p>
    </div>`
  };

  /* ---------------- INGRESOS Y TRM ---------------- */
  const Ingresos = {
    setup() {
      const r = R;
      const facturas = computed(() => [...r.value.facturas].sort((a, b) => (a.fecha_emision < b.fecha_emision ? 1 : -1)));
      const item = id => (S.datos.items || []).find(i => i.id === id);
      return { r, facturas, item };
    },
    template: `<div>
      <banner v-for="a in r.alertas.filter(a => a.destino === 'INGRESOS Y TRM')" :key="a.tipo" :a="a"></banner>
      <div class="pa-fila" style="margin-bottom:16px">
        <kpi icono="mdi-file-document-outline" color="#3a8ee6" ayuda="precio" etiqueta="Precio del proyecto" :valor="ventaOriginal(r.total.precioConCO, r.proyecto)"></kpi>
        <kpi icono="mdi-receipt-text-check-outline" color="#2e9e4f" ayuda="facturado" etiqueta="Facturado (sin proformas)" :valor="ventaOriginal(r.total.facturado, r.proyecto)" :sub="pct(r.total.pctFacturado) + ' del precio · avance ' + pct(r.total.avance)"></kpi>
        <kpi icono="mdi-swap-horizontal" color="#8e6fd8" ayuda="efectoCambiario" etiqueta="Efecto cambiario" :valor="r.usd ? num(r.total.efecto) + ' COP' : 'No aplica'" :sub="r.usd ? 'USD facturado × (TRM factura − ' + num(r.trmCot, 0) + ')' : 'Proyecto nacional en COP'"></kpi>
        <kpi v-if="r.total.efectoEstimado" icono="mdi-help-circle-outline" color="#f2a51a" ayuda="efectoEstimado" etiqueta="Efecto estimado" :valor="num(r.total.efectoEstimado) + ' COP'" :sub="'Facturas sin TRM, con TRM de referencia ' + num(r.trmRef, 0)"></kpi>
      </div>
      <div class="pa-tw"><div class="seccion-tit" style="background:#fff;font-size:28px;font-weight:700;text-transform:uppercase;letter-spacing:0">Invoices</div><table class="pa-table">
        <thead><tr><th>ID</th><th>Issue date</th><th>Concept</th><th>Item / Scope</th><th>Currency</th><th class="r">Total</th><th class="r">TRM</th><th class="r">Total COP</th><th class="r">Efecto cambiario</th><th class="c">Status</th></tr></thead>
        <tbody><tr v-for="f in facturas" :key="f.id" :style="!f.valida ? 'opacity:.55' : ''">
          <td>{{ f.id }}<div v-if="f.ficticio" class="pa-nota">ficticia</div></td><td>{{ fecha(f.fecha_emision) }}</td><td>{{ f.concepto }}<div v-if="!f.valida" class="pa-nota">no cuenta</div></td>
          <td>#{{ item(f.item_id) ? item(f.item_id).numero : '?' }} · {{ nombreScope(f.scope) }}</td><td>{{ f.moneda }}</td>
          <td class="r">{{ f.moneda === 'USD' ? num(f.total, 2) + ' $' : num(f.total) + ' COP' }}</td>
          <td class="r"><template v-if="f.moneda === 'USD'">{{ num(f.trmUsada, 0) }} <org v-if="f.trmEstimada" o="estimada"></org><org v-else-if="f.trm_ficticia" o="dato"></org></template><span v-else class="pa-nota">—</span></td>
          <td class="r">{{ num(f.cop) }}</td><td class="r" :class="f.efecto < 0 ? 'neg' : f.efecto > 0 ? 'pos' : ''">{{ f.moneda === 'USD' && f.valida ? num(f.efecto) : '—' }}</td>
          <td class="c"><est :e="f.estado"></est></td></tr></tbody></table>
        <div class="pa-pie"><span>Total project price = {{ ventaOriginal(r.total.precioConCO, r.proyecto) }}</span><span>Total invoiced (without proformas) = {{ ventaOriginal(r.total.facturado, r.proyecto) }} ({{ pct(r.total.pctFacturado, 0) }})</span></div></div>
      <div class="pa-card" style="margin-top:16px"><h2>Facturado vs. avance por scope <ayuda k="facturadoScope"></ayuda></h2>
        <table class="pa-table"><thead><tr><th>Scope</th><th class="r">Precio</th><th class="r">Facturado</th><th>% facturado</th><th>% avance</th><th>Lectura</th><th class="r">Efecto cambiario</th></tr></thead><tbody>
          <tr v-for="f in r.scopes" :key="f.id"><td>{{ f.nombre }}</td><td class="r">{{ ventaOriginal(f.precioConCO, r.proyecto) }}</td><td class="r">{{ ventaOriginal(f.facturado, r.proyecto) }}</td>
            <td><barra :v="f.pctFacturado" color="#36c25b"></barra></td><td><barra v-if="f.avance != null" :v="f.avance"></barra><span v-else class="pa-nota">Sin milestones</span></td>
            <td class="pa-nota">{{ f.avance == null ? '—' : f.pctFacturado - f.avance > 0.1 ? 'Facturación adelantada' : f.avance - f.pctFacturado > 0.1 ? 'Facturación atrasada' : 'En línea' }}</td>
            <td class="r" :class="f.efecto < 0 ? 'neg' : ''">{{ r.usd ? num(f.efecto) + ' COP' : '—' }}</td></tr></tbody></table>
        <p class="pa-nota">Facturar no es avanzar: se muestran lado a lado sin mezclarlos. Las proformas no cuentan como facturado.</p></div>
    </div>`
  };

  /* ---------------- CALIDAD DEL DATO ---------------- */
  const Calidad = {
    setup() {
      const r = R;
      const sinGrupo = computed(() => (r.value.scopes.find(f => f.sinGrupo) || { items: [] }).items);
      const conReparto = computed(() => r.value.compras.some(c => c.reparto));
      const sinScope = computed(() => (conReparto.value ? r.value.compras.filter(c => c.reparto && c.scope.pct < 99.999) : r.value.compras.filter(c => !c.scope.id)));
      const sugeridas = computed(() => r.value.compras.filter(c => c.scope.origen === 'sugerida'));
      const sinFam = computed(() => { const f = r.value.familias.lista.find(x => x.id === 'sin'); if (!f) return []; const m = new Map();
        for (const l of f.lineasCot) { const k = 'texto:' + Motor.norm(l.nombre); if (!m.has(k)) m.set(k, { codigo: null, texto: l.nombre, origen: 'Cotización', valor: 0, n: 0 }); const x = m.get(k); x.valor += l.valor; x.n++; }
        for (const l of f.lineasCompra) { const k = l.codigo ? 'codigo:' + l.codigo : 'texto:' + Motor.norm(l.item); if (!m.has(k)) m.set(k, { codigo: l.codigo, texto: l.item, origen: 'Compra', valor: 0, n: 0 }); const x = m.get(k); x.valor += l.subtotal; x.n++; }
        return [...m.values()].sort((a, b) => b.valor - a.valor); });
      const facSinTrm = computed(() => r.value.facturas.filter(f => f.valida && f.trmEstimada));
      const comSinTrm = computed(() => r.value.compras.filter(c => c.trmInfo.origen === 'falta'));
      const viejos = computed(() => r.value.scopes.filter(f => f.diasSinActualizar > ctx.value.cfg.dias_milestones_al_dia));
      const opcionesScope = computed(() => [{ title: 'Global (sin scope)', value: 'GLOBAL' }, ...(S.datos.scope_groups || []).filter(s => s.proyecto_id === r.value.proyecto.id).map(s => ({ title: s.nombre, value: s.id }))]);
      const familiasOp = computed(() => (datosEf.value.familias || []).map(f => ({ title: f.nombre, value: f.id })));
      const confirmarTodas = () => { for (const c of sugeridas.value) asignarScope(c.id, c.scope.id); avisar(sugeridas.value.length ? 'Scopes confirmados' : 'No había scopes por confirmar'); };
      return { r, conReparto, irReparto, sinGrupo, sinScope, sugeridas, sinFam, facSinTrm, comSinTrm, viejos, opcionesScope, familiasOp, confirmarTodas };
    },
    template: `<div>
      <div class="pa-fila" style="margin-bottom:16px">
        <kpi icono="mdi-shield-check-outline" color="#3a8ee6" ayuda="indiceCalidad" etiqueta="Índice de calidad" :valor="pct(r.calidad.indice, 0)" sub="Promedio de los tres indicadores de la derecha"></kpi>
        <kpi icono="mdi-tag-outline" color="#f2a51a" ayuda="comprasScope" etiqueta="Compras con scope" :valor="pct(r.calidad.comprasConScope, 0)" :sub="'Confirmadas ' + pct(r.calidad.comprasConfirmadas, 0) + ' · por valor'"></kpi>
        <kpi icono="mdi-shape-outline" color="#2e9e4f" ayuda="materialesFamilia" etiqueta="Materiales con familia" :valor="pct(r.calidad.materialesConFamilia, 0)" sub="Cotizados y comprados · por valor"></kpi>
        <kpi icono="mdi-flag-checkered" color="#e8743b" ayuda="milestonesAlDia" etiqueta="Milestones al día" :valor="pct(r.calidad.milestonesAlDia, 0)" :sub="'Actualizados en los últimos ' + ctx.cfg.dias_milestones_al_dia + ' días'"></kpi>
      </div>
      <div class="pa-card" style="margin-bottom:14px" v-if="sugeridas.length"><div class="d-flex align-center"><h2 style="margin:0">Compras con scope sugerido ({{ sugeridas.length }}) <ayuda k="pendSugeridas"></ayuda></h2><v-spacer></v-spacer><v-btn color="primary" rounded="pill" prepend-icon="mdi-check-all" @click="confirmarTodas">Confirmar todas</v-btn></div>
        <p class="pa-nota">El scope se leyó de las notas. Revisa en la sub-pestaña COMPRAS si alguno no corresponde.</p></div>
      <div class="pa-card" style="margin-bottom:14px" v-if="sinScope.length"><h2>{{ conReparto ? 'Compras sin repartir completas' : 'Compras sin scope' }} ({{ sinScope.length }}) <ayuda k="pendSinScope"></ayuda></h2>
        <table class="pa-table"><thead><tr><th>ID</th><th>Items</th><th class="r">Total</th><th>Notes</th><th>{{ conReparto ? 'Repartido' : 'Asignar scope' }}</th></tr></thead><tbody>
          <tr v-for="c in sinScope" :key="c.id"><td>{{ c.id }}</td><td>{{ c.lineas.map(l => l.item).join(' · ') }}</td><td class="r">{{ num(c.total) }}</td><td class="pa-nota">{{ c.notas || '—' }}</td>
            <td v-if="c.reparto" style="min-width:200px">{{ pct(c.scope.pct / 100, 0) }} · <a href="#" @click.prevent="irReparto(c)">Repartir en Purchases</a></td>
            <td v-else style="min-width:240px"><v-select :model-value="'GLOBAL'" @update:model-value="v => asignarScope(c.id, v)" :items="opcionesScope" density="compact" hide-details variant="underlined"></v-select></td></tr></tbody></table>
        <p class="pa-nota">{{ conReparto ? 'El scope de cada compra sale del reparto por % de la pestaña Purchases, el mismo que usa el Actual Cost del cronograma. Lo que falta por repartir queda como Global.' : 'Las compras globales (por ejemplo, el aluminio de todo el proyecto) pueden quedarse como "Global": se analizan a nivel proyecto o con prorrateo.' }}</p></div>
      <div class="pa-card" style="margin-bottom:14px" v-if="sinFam.length"><h2>Materiales sin familia ({{ sinFam.length }}) <ayuda k="pendSinFamilia"></ayuda></h2>
        <table class="pa-table"><thead><tr><th>Origen</th><th>Código</th><th>Material</th><th class="r">Líneas</th><th class="r">Valor</th><th>Asignar familia</th></tr></thead><tbody>
          <tr v-for="m in sinFam" :key="(m.codigo || '') + m.texto"><td>{{ m.origen }}</td><td>{{ m.codigo || '—' }}</td><td>{{ m.texto }}</td><td class="r">{{ m.n }}</td><td class="r">{{ num(m.valor) }}</td>
            <td style="min-width:240px"><v-select :model-value="null" @update:model-value="v => asignarFamilia(m.codigo, m.texto, v)" :items="familiasOp" placeholder="Elegir familia" density="compact" hide-details variant="underlined"></v-select></td></tr></tbody></table>
        <p class="pa-nota">Lo que asignes aquí entra a la tabla maestra (CONFIGURACIÓN) y aplica en todos los proyectos.</p></div>
      <div class="pa-grid2">
        <div class="pa-card"><h2>Ítems sin scope group ({{ sinGrupo.length }}) <ayuda k="pendItems"></ayuda></h2><p v-if="!sinGrupo.length" class="pa-nota">Todo asignado.</p>
          <div v-for="it in sinGrupo" :key="it.id" style="padding:4px 0">#{{ it.numero }} {{ it.descripcion }} <span class="pa-nota">· se asigna en MILESTONES → CREATE SCOPE GROUP</span></div></div>
        <div class="pa-card"><h2>Milestones sin actualizar ({{ viejos.length }}) <ayuda k="pendMilestones"></ayuda></h2><p v-if="!viejos.length" class="pa-nota">Todos al día.</p>
          <div v-for="f in viejos" :key="f.id" style="padding:4px 0">{{ f.nombre }} <span class="neg">· {{ f.diasSinActualizar }} días</span></div></div>
        <div class="pa-card"><h2>Facturas sin TRM ({{ facSinTrm.length }}) <ayuda k="pendFacturas"></ayuda></h2><p v-if="!facSinTrm.length" class="pa-nota">Todas tienen TRM.</p>
          <div v-for="f in facSinTrm" :key="f.id" style="padding:4px 0">{{ f.id }} · {{ num(f.total, 2) }} $ · {{ fecha(f.fecha_emision) }} <org o="estimada"></org></div></div>
        <div class="pa-card"><h2>Compras en USD sin TRM ({{ comSinTrm.length }}) <ayuda k="pendComprasTrm"></ayuda></h2><p v-if="!comSinTrm.length" class="pa-nota">Ninguna.</p>
          <div v-for="c in comSinTrm" :key="c.id" style="padding:4px 0">{{ c.id }} · {{ c.lineas.map(l => l.item).join(', ') }} · {{ num(c.total) }} COP</div></div>
      </div>
    </div>`
  };

  /* ---------------- Ventana modal: compra o familia ---------------- */
  const Dialogo = {
    setup() {
      const compra = computed(() => S.dialogo.tipo === 'compra' && R.value ? R.value.compras.find(c => c.id === S.dialogo.id) : null);
      const familia = computed(() => S.dialogo.tipo === 'familia' && R.value ? R.value.familias.lista.find(f => f.id === S.dialogo.id) : null);
      const familiasOp = computed(() => [{ title: 'Sin clasificar', value: null }, ...(datosEf.value.familias || []).map(f => ({ title: f.nombre, value: f.id }))]);
      return { compra, familia, familiasOp };
    },
    template: `<v-dialog v-model="S.dialogo.abierto" max-width="1300" scrollable>
      <v-card v-if="compra">
        <div class="pa-modal-tit"><v-btn icon variant="text" color="primary" @click="S.dialogo.abierto = false"><v-icon>mdi-close</v-icon></v-btn>Purchase ID: {{ compra.id }}</div>
        <v-card-text>
          <div class="pa-fila" style="margin-bottom:18px">
            <div class="campo"><v-icon color="grey-darken-1">mdi-format-list-bulleted</v-icon><div><div class="k">Type</div><div class="v">{{ compra.tipo }}</div></div></div>
            <div class="campo"><v-icon color="grey-darken-1">mdi-account-hard-hat</v-icon><div><div class="k">Project</div><div class="v">{{ R.proyecto.nombre }}</div></div></div>
            <div class="campo"><v-icon color="grey-darken-1">mdi-calendar</v-icon><div><div class="k">Req date</div><div class="v">{{ fecha(compra.fecha_solicitud) }}</div></div></div>
            <div class="campo"><v-icon color="grey-darken-1">mdi-truck-outline</v-icon><div><div class="k">Supplier</div><div class="v">{{ compra.proveedor || '—' }}</div></div></div>
            <div class="campo"><v-icon color="grey-darken-1">mdi-text</v-icon><div><div class="k">Notes</div><div class="v" style="white-space:pre-line">{{ compra.notas || '—' }}</div></div></div>
            <div class="campo"><v-icon color="grey-darken-1">mdi-tag-outline</v-icon><div><div class="k">Scope</div><div class="v">{{ nombreScope(compra.scope.id) }} <org :o="compra.scope.origen"></org></div></div></div>
          </div>
          <div class="seccion-tit">Items</div>
          <table class="pa-table"><thead><tr><th>Index</th><th>Code</th><th>Item</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">SubTotal</th><th>Familia</th><th>Estado material</th></tr></thead><tbody>
            <tr v-for="l in compra.lineas" :key="l.id"><td>{{ l.indice }}</td><td>{{ l.codigo || '—' }}</td><td>{{ l.item }}</td><td class="r">{{ num(l.cantidad, l.unidad === 'kg' ? 1 : 0) }} {{ l.unidad }}</td><td class="r">{{ num(l.precio_unitario_cop, 2) }}</td><td class="r">{{ num(l.subtotal) }}</td>
              <td style="min-width:260px"><div class="d-flex align-center"><v-select :model-value="l.familia" @update:model-value="v => asignarFamilia(l.codigo, l.item, v)" :items="familiasOp" density="compact" hide-details variant="underlined"></v-select><org :o="l.origenFamilia"></org></div></td>
              <td>{{ l.estado_material || 'comprado' }}</td></tr></tbody></table>
          <div class="pa-pie" style="justify-content:flex-end">Total (no tax) {{ num(compra.total) }} COP</div>
          <p class="pa-nota" style="margin-top:8px">La familia se guarda por código SAP (o por texto si no hay código) y aplica a todas las compras de ese material.</p>
        </v-card-text></v-card>
      <v-card v-else-if="familia">
        <div class="pa-modal-tit"><v-btn icon variant="text" color="primary" @click="S.dialogo.abierto = false"><v-icon>mdi-close</v-icon></v-btn>{{ familia.nombre }}</div>
        <v-card-text>
          <div class="seccion-tit">Materials cotizados · {{ dinero(familia.presupuesto) }}</div>
          <table class="pa-table"><thead><tr><th>Item</th><th>Name</th><th class="r">Weight</th><th class="r">Qty</th><th>Unit</th><th class="r">Cost</th><th class="r">Parcial</th><th>Familia</th></tr></thead><tbody>
            <tr v-for="l in familia.lineasCot" :key="l.id"><td>#{{ l.item.numero }}</td><td>{{ l.nombre }}</td><td class="r">{{ l.peso_unitario ? num(l.peso_unitario, 2) : '--' }}</td><td class="r">{{ num(l.cantidad, 2) }}</td><td>{{ l.unidad }}</td><td class="r">{{ num(l.costo_unitario_cop) }} COP</td><td class="r">{{ num(l.valor) }} COP</td>
              <td style="min-width:240px"><div class="d-flex align-center"><v-select :model-value="familia.id === 'sin' ? null : familia.id" @update:model-value="v => asignarFamilia(null, l.nombre, v)" :items="familiasOp" density="compact" hide-details variant="underlined"></v-select><org :o="l.origenFamilia"></org></div></td></tr>
            <tr v-if="!familia.lineasCot.length"><td colspan="8" class="pa-nota">Sin materiales cotizados en esta familia.</td></tr></tbody></table>
          <div class="seccion-tit" style="margin-top:16px">Compras · {{ dinero(familia.comprado) }}</div>
          <table class="pa-table"><thead><tr><th>Purchase</th><th>Code</th><th>Item</th><th class="r">Qty</th><th class="r">SubTotal</th><th>Scope</th><th>Familia</th></tr></thead><tbody>
            <tr v-for="l in familia.lineasCompra" :key="l.id"><td>{{ l.compra.id }}</td><td>{{ l.codigo || '—' }}</td><td>{{ l.item }}</td><td class="r">{{ num(l.cantidad, l.unidad === 'kg' ? 1 : 0) }} {{ l.unidad }}</td><td class="r">{{ num(l.subtotal) }}</td><td>{{ nombreScope(l.compra.scope.id) }}</td>
              <td style="min-width:240px"><div class="d-flex align-center"><v-select :model-value="l.familia" @update:model-value="v => asignarFamilia(l.codigo, l.item, v)" :items="familiasOp" density="compact" hide-details variant="underlined"></v-select><org :o="l.origenFamilia"></org></div></td></tr>
            <tr v-if="!familia.lineasCompra.length"><td colspan="7" class="pa-nota">Sin compras en esta familia.</td></tr></tbody></table>
        </v-card-text></v-card>
    </v-dialog>`
  };

  /* ---------------- CONFIGURACIÓN ---------------- */
  const Configuracion = {
    setup() {
      const cfg = computed(() => ctx.value.cfg);
      const asegurarCatalogos = () => { if (!S.catalogos) S.catalogos = { familias: JSON.parse(JSON.stringify(S.datos.familias || [])), reglas_familia: JSON.parse(JSON.stringify(S.datos.reglas_familia || [])), clasificacion: JSON.parse(JSON.stringify(S.datos.clasificacion || [])) }; return S.catalogos; };
      const familias = computed(() => (S.catalogos ? S.catalogos.familias : S.datos.familias) || []);
      const reglas = computed(() => [...((S.catalogos ? S.catalogos.reglas_familia : S.datos.reglas_familia) || [])].sort((a, b) => a.prioridad - b.prioridad));
      const maestra = computed(() => [
        ...((S.catalogos ? S.catalogos.clasificacion : S.datos.clasificacion) || []).map(m => ({ clave: m.tipo + ':' + m.clave, tipo: m.tipo, texto: m.clave, familia_id: m.familia_id, origen: 'tabla maestra' })),
        ...Object.entries(S.asignFam).map(([k, v]) => ({ clave: k, tipo: k.split(':')[0], texto: k.slice(k.indexOf(':') + 1), familia_id: v, origen: 'asignado en pantalla' }))]);
      const sumaPesos = computed(() => Object.values(cfg.value.pesos).reduce((a, v) => a + v, 0));
      const setPeso = (id, v) => { S.config.pesos = { ...(S.config.pesos || {}), [id]: (Number(v) || 0) / 100 }; };
      const setVal = (k, v, n) => { S.config[k] = n ? (v === '' ? null : Number(v)) : v; };
      const toggleSeccion = (s, on) => { const a = new Set(cfg.value.secciones_compras); on ? a.add(s) : a.delete(s); S.config.secciones_compras = [...a]; };
      const nueva = { nombre: '', seccion: 'materials', palabra: '', familia: 'otros' };
      const N = reactive(nueva);
      const agregarFamilia = () => { const n = N.nombre.trim(); if (!n) return; const c = asegurarCatalogos(); let id = Motor.norm(n).toLowerCase().replace(/[^a-z0-9]+/g, '_'); if (c.familias.some(f => f.id === id)) id += '_' + c.familias.length; c.familias.push({ id, nombre: n, seccion_referencia: N.seccion }); N.nombre = ''; };
      const borrarFamilia = id => { const c = asegurarCatalogos(); c.familias = c.familias.filter(f => f.id !== id); c.reglas_familia = c.reglas_familia.filter(r => r.familia_id !== id); for (const k of Object.keys(S.asignFam)) if (S.asignFam[k] === id) delete S.asignFam[k]; };
      const editarFamilia = (id, campo, v) => { const c = asegurarCatalogos(); const f = c.familias.find(x => x.id === id); if (f) f[campo] = v; };
      const agregarRegla = () => { const p = N.palabra.trim(); if (!p) return; const c = asegurarCatalogos(); const max = Math.max(0, ...c.reglas_familia.map(r => r.prioridad)); c.reglas_familia.push({ id: 'R' + Date.now(), palabra: p.toUpperCase(), familia_id: N.familia, prioridad: max + 10 }); N.palabra = ''; };
      const borrarRegla = id => { const c = asegurarCatalogos(); c.reglas_familia = c.reglas_familia.filter(r => r.id !== id); };
      const editarRegla = (id, campo, v) => { const c = asegurarCatalogos(); const r = c.reglas_familia.find(x => x.id === id); if (r) r[campo] = campo === 'prioridad' ? Number(v) || 0 : v; };
      const borrarMaestra = m => { if (m.origen === 'asignado en pantalla') delete S.asignFam[m.clave]; else { const c = asegurarCatalogos(); c.clasificacion = c.clasificacion.filter(x => x.tipo + ':' + x.clave !== m.clave); } };
      const restablecer = () => { if (!confirm('Se borrarán la configuración, las familias editadas y todas las asignaciones de scope y familia hechas en este navegador. ¿Continuar?')) return; S.config = {}; S.catalogos = null; S.asignScope = {}; S.asignFam = {}; S.prorrateo = null; avisar('Configuración restablecida'); };
      const familiasOp = computed(() => familias.value.map(f => ({ title: f.nombre, value: f.id })));
      const secciones = Motor.SECCIONES.map(s => ({ title: SECCION[s], value: s }));
      /* Tabla maestra a Excel: familias, reglas, asignaciones manuales y una hoja de revisión con la familia de cada material */
      function exportarMaestra() {
        if (typeof XLSX === 'undefined') return avisar('No cargó la librería de Excel.');
        const c = datosEf.value, manual = maestra.value.map(m => ({ tipo: m.tipo, clave: m.texto, familia_id: m.familia_id, origen: 'manual' }));
        const wb = Carga.libro({ familias: c.familias, reglas_familia: c.reglas_familia, clasificacion: manual }, ['familias', 'reglas_familia', 'clasificacion'], window.ESQUEMA, true);
        const filas = [['proyecto', 'origen', 'codigo', 'material', 'valor_cop', 'familia', 'asignada_por']];
        for (const r of Object.values(evals.value)) for (const f of r.familias.lista) {
          for (const l of f.lineasCot) filas.push([r.proyecto.id, 'cotización', '', l.nombre, l.valor, f.id === 'sin' ? '' : f.id, l.origenFamilia]);
          for (const l of f.lineasCompra) filas.push([r.proyecto.id, 'compra ' + l.compra.id, l.codigo || '', l.item, l.subtotal, f.id === 'sin' ? '' : f.id, l.origenFamilia]);
        }
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), 'revision');
        guardarExcel(wb, 'tabla_maestra_familias.xlsx');
      }
      async function importarMaestra(archivo) {
        if (!archivo) return; if (typeof XLSX === 'undefined') return avisar('No cargó la librería de Excel.');
        const libro = XLSX.read(await archivo.arrayBuffer());
        const { tablas } = Carga.leerLibros([{ libro, archivo: archivo.name }], window.ESQUEMA);
        const sub = {}; for (const t of ['familias', 'reglas_familia', 'clasificacion']) if (tablas[t]) sub[t] = tablas[t];
        if (!Object.keys(sub).length) return avisar('El archivo no tiene hojas familias, reglas_familia ni clasificacion.');
        const v = Carga.validar(sub, datosEf.value, window.ESQUEMA);
        const cat = asegurarCatalogos();
        for (const t of Object.keys(sub)) cat[t] = v.tablas[t].filas;
        if (sub.clasificacion) S.asignFam = {};
        avisar(v.totalErrores ? `Importado con ${v.totalErrores} filas descartadas por error` : 'Tabla maestra importada');
      }
      return { cfg, familias, reglas, maestra, sumaPesos, setPeso, setVal, toggleSeccion, N, agregarFamilia, borrarFamilia, editarFamilia, agregarRegla, borrarRegla, editarRegla, borrarMaestra, restablecer, familiasOp, secciones, exportarMaestra, importarMaestra };
    },
    template: `<div>
      <div class="pa-title"><v-btn icon variant="text" density="comfortable" @click="S.vista = S.pid ? 'detalle' : 'proyectos'"><v-icon>mdi-close</v-icon></v-btn>Configuración · Evaluation</div>
      <div class="pa-panel">
        <div class="pa-grid2">
          <div class="pa-card"><h2>Pesos de los hitos</h2>
            <table class="pa-table"><thead><tr><th>Hito</th><th class="r">Peso (%)</th></tr></thead><tbody>
              <tr v-for="h in ctx.hitos" :key="h.id"><td>{{ h.nombre }}</td><td class="r" style="width:140px"><v-text-field :model-value="Math.round((cfg.pesos[h.id] || 0) * 1000) / 10" @update:model-value="v => setPeso(h.id, v)" type="number" density="compact" hide-details variant="underlined" suffix="%"></v-text-field></td></tr>
              <tr class="tot"><td>Total</td><td class="r" :class="Math.abs(sumaPesos - 1) > 0.0001 ? 'neg' : ''">{{ num(sumaPesos * 100, 1) }} %</td></tr></tbody></table>
            <p class="pa-nota" v-if="Math.abs(sumaPesos - 1) > 0.0001">Los pesos deben sumar 100 %.</p></div>
          <div class="pa-card"><h2>Semáforo, TRM y reglas de cálculo</h2>
            <div class="pa-fila">
              <v-text-field label="Verde desde (CPI y SPI)" :model-value="cfg.umbral_verde" @update:model-value="v => setVal('umbral_verde', v, true)" type="number" step="0.01" density="compact" variant="outlined" hide-details style="max-width:200px"></v-text-field>
              <v-text-field label="Rojo por debajo de" :model-value="cfg.umbral_rojo" @update:model-value="v => setVal('umbral_rojo', v, true)" type="number" step="0.01" density="compact" variant="outlined" hide-details style="max-width:200px"></v-text-field>
              <v-text-field label="TRM de referencia (estimada)" :model-value="cfg.trm_referencia" @update:model-value="v => setVal('trm_referencia', v, true)" type="number" density="compact" variant="outlined" hide-details style="max-width:220px"></v-text-field>
              <v-text-field label="Días para milestones al día" :model-value="cfg.dias_milestones_al_dia" @update:model-value="v => setVal('dias_milestones_al_dia', v, true)" type="number" density="compact" variant="outlined" hide-details style="max-width:220px"></v-text-field>
            </div>
            <v-switch :model-value="cfg.prorrateo_por_defecto" @update:model-value="v => S.config.prorrateo_por_defecto = v" color="primary" inset density="compact" hide-details label="Prorratear compras globales por defecto" class="mt-3"></v-switch>
            <div class="pa-nota" style="margin:10px 0 4px">Secciones que se pagan con compras (base del CPI de compras):</div>
            <div class="d-flex flex-wrap"><v-checkbox v-for="s in secciones" :key="s.value" :label="s.title" :model-value="cfg.secciones_compras.includes(s.value)" @update:model-value="v => toggleSeccion(s.value, v)" density="compact" hide-details color="primary" style="flex:0 0 50%"></v-checkbox></div></div>
        </div>
        <div class="pa-card" style="margin-top:16px"><h2>Familias de materiales</h2>
          <table class="pa-table"><thead><tr><th>Nombre</th><th>Sección de costo contra la que se compara si no se cotiza como material</th><th></th></tr></thead><tbody>
            <tr v-for="f in familias" :key="f.id"><td><v-text-field :model-value="f.nombre" @update:model-value="v => editarFamilia(f.id, 'nombre', v)" density="compact" hide-details variant="underlined"></v-text-field></td>
              <td style="width:340px"><v-select :model-value="f.seccion_referencia" @update:model-value="v => editarFamilia(f.id, 'seccion_referencia', v)" :items="secciones" density="compact" hide-details variant="underlined"></v-select></td>
              <td class="c" style="width:60px"><v-btn icon variant="text" size="small" @click="borrarFamilia(f.id)" title="Eliminar"><v-icon>mdi-delete</v-icon></v-btn></td></tr></tbody></table>
          <div class="d-flex ga-3 align-center mt-3"><v-text-field v-model="N.nombre" label="Nueva familia" density="compact" variant="outlined" hide-details style="max-width:320px"></v-text-field><v-select v-model="N.seccion" :items="secciones" density="compact" variant="outlined" hide-details style="max-width:260px"></v-select><v-btn color="primary" rounded="pill" prepend-icon="mdi-plus" @click="agregarFamilia">New</v-btn></div></div>
        <div class="pa-grid2" style="margin-top:16px">
          <div class="pa-card"><h2>Clasificación automática por palabra clave</h2>
            <p class="pa-nota" style="margin-top:-4px">Se busca la palabra en la descripción, sin importar mayúsculas. Se aplica primero la de menor prioridad. Nunca cambia una asignación manual.</p>
            <table class="pa-table"><thead><tr><th>Palabra</th><th>Familia</th><th class="r">Prioridad</th><th></th></tr></thead><tbody>
              <tr v-for="g in reglas" :key="g.id"><td><v-text-field :model-value="g.palabra" @update:model-value="v => editarRegla(g.id, 'palabra', v)" density="compact" hide-details variant="underlined"></v-text-field></td>
                <td><v-select :model-value="g.familia_id" @update:model-value="v => editarRegla(g.id, 'familia_id', v)" :items="familiasOp" density="compact" hide-details variant="underlined"></v-select></td>
                <td class="r" style="width:100px"><v-text-field :model-value="g.prioridad" @update:model-value="v => editarRegla(g.id, 'prioridad', v)" type="number" density="compact" hide-details variant="underlined"></v-text-field></td>
                <td style="width:50px"><v-btn icon variant="text" size="small" @click="borrarRegla(g.id)"><v-icon>mdi-delete</v-icon></v-btn></td></tr></tbody></table>
            <div class="d-flex ga-3 align-center mt-3"><v-text-field v-model="N.palabra" label="Palabra" density="compact" variant="outlined" hide-details style="max-width:180px"></v-text-field><v-select v-model="N.familia" :items="familiasOp" density="compact" variant="outlined" hide-details></v-select><v-btn color="primary" rounded="pill" prepend-icon="mdi-plus" @click="agregarRegla">Add</v-btn></div></div>
          <div class="pa-card"><h2>Tabla maestra material → familia</h2>
            <p class="pa-nota" style="margin-top:-4px">Asignaciones manuales. Por código SAP (compras) o por texto (cotización).</p>
            <div class="d-flex ga-2 mb-3 flex-wrap"><v-btn color="primary" rounded="pill" size="small" prepend-icon="mdi-microsoft-excel" @click="exportarMaestra">Exportar a Excel</v-btn>
              <v-btn color="primary" variant="outlined" rounded="pill" size="small" prepend-icon="mdi-upload" @click="$refs.archivoMaestra.click()">Importar desde Excel</v-btn>
              <input ref="archivoMaestra" type="file" accept=".xlsx,.xls" hidden @change="e => { importarMaestra(e.target.files[0]); e.target.value = ''; }"></div>
            <table class="pa-table"><thead><tr><th>Tipo</th><th>Código o texto</th><th>Familia</th><th>Origen</th><th></th></tr></thead><tbody>
              <tr v-for="m in maestra" :key="m.clave + m.origen"><td>{{ m.tipo }}</td><td>{{ m.texto }}</td><td>{{ nombreFamilia(m.familia_id) }}</td><td class="pa-nota">{{ m.origen }}</td><td><v-btn icon variant="text" size="small" @click="borrarMaestra(m)"><v-icon>mdi-delete</v-icon></v-btn></td></tr>
              <tr v-if="!maestra.length"><td colspan="5" class="pa-nota">Sin asignaciones manuales.</td></tr></tbody></table></div>
        </div>
        <div class="d-flex mt-4"><v-spacer></v-spacer><v-btn color="error" variant="flat" rounded="pill" prepend-icon="mdi-restore" @click="restablecer">Restablecer</v-btn></div>
        <p class="pa-nota" style="margin-top:8px">Los cambios se guardan solos en este navegador.</p>
      </div>
    </div>`
  };

  /* ---------------- Tendencia (fotos semanales) ---------------- */
  const Tendencia = {
    setup() {
      const r = R;
      const fotos = computed(() => [...(S.fotos[r.value.proyecto.id] || []), ...(S.datos.snapshots || []).filter(f => String(f.proyecto_id) === r.value.proyecto.id)].filter(f => !f.scope_group_id));
      /* Con menos de 2 fotos, la tendencia se reconstruye con las fechas de milestones y compras */
      const reconstruida = computed(() => fotos.value.length < 2);
      const puntos = computed(() => {
        if (!reconstruida.value) return fotos.value.map(f => ({ fecha: f.fecha, cpi: f.cpi, spi: f.spi }));
        const bac = r.value.total.bacConCO;
        return Motor.curvaS(ctx.value, r.value).filter(p => p.ev != null && p.ev > bac * 0.15 && p.ac > 0).map(p => ({ fecha: p.fecha, cpi: p.ev / p.ac, spi: p.pv ? p.ev / p.pv : null }));
      });
      const opcion = computed(() => {
        const c = ctx.value.cfg;
        return {
          color: ['#1976D2', '#2e9e4f'], grid: { left: 50, right: 30, top: 40, bottom: 30 }, legend: { top: 0, left: 0 },
          tooltip: { trigger: 'axis', ...tooltip, valueFormatter: v => num(v, 2) }, xAxis: ejeTiempo,
          yAxis: { type: 'value', min: v => Math.min(0.5, Math.floor(v.min * 10) / 10), max: v => Math.max(1.3, Math.ceil(v.max * 10) / 10), axisLabel: { color: '#777', formatter: v => num(v, 1) }, splitLine: { lineStyle: { color: '#eee' } } },
          series: [
            { name: 'CPI', type: 'line', showSymbol: !reconstruida.value, symbolSize: 8, data: puntos.value.map(p => [p.fecha, p.cpi]), lineStyle: { width: 3 },
              markArea: { silent: true, data: [[{ yAxis: 0, itemStyle: { color: 'rgba(229,57,53,.06)' } }, { yAxis: c.umbral_rojo }], [{ yAxis: c.umbral_rojo, itemStyle: { color: 'rgba(246,192,38,.08)' } }, { yAxis: c.umbral_verde }]] } },
            { name: 'SPI', type: 'line', showSymbol: !reconstruida.value, symbolSize: 8, data: puntos.value.map(p => [p.fecha, p.spi]), lineStyle: { width: 3 } }
          ]
        };
      });
      const exportar = () => {
        if (typeof XLSX === 'undefined') return avisar('No cargó la librería de Excel.');
        const todas = Object.values(S.fotos).flat();
        guardarExcel(Carga.libro({ snapshots: todas }, ['snapshots'], window.ESQUEMA, false), 'fotos_semanales.xlsx');
      };
      const tomar = () => { tomarFoto(r.value, 'manual'); avisar('Foto guardada'); };
      return { r, fotos, reconstruida, opcion, exportar, tomar };
    },
    template: `<div class="pa-card"><div class="d-flex align-center flex-wrap ga-2"><h2 style="margin:0">Tendencia de CPI y SPI <ayuda k="tendencia"></ayuda></h2><v-spacer></v-spacer>
        <v-btn color="primary" rounded="pill" size="small" prepend-icon="mdi-camera" @click="tomar">Tomar foto</v-btn>
        <v-btn color="primary" variant="outlined" rounded="pill" size="small" prepend-icon="mdi-microsoft-excel" @click="exportar">Exportar fotos</v-btn></div>
      <grafica :opcion="opcion" :alto="260"></grafica>
      <p class="pa-nota">{{ reconstruida ? 'Aún hay menos de 2 fotos guardadas, así que la tendencia se reconstruye con las fechas de los milestones y de las compras, desde que el proyecto lleva 15 % de valor ganado. Cada semana se guarda una foto automática al abrir el módulo.' : fotos.length + ' fotos guardadas. Cada semana se guarda una foto automática; también puedes tomar una a mano.' }} Franja roja: por debajo de {{ num(ctx.cfg.umbral_rojo, 2) }}. Franja amarilla: hasta {{ num(ctx.cfg.umbral_verde, 2) }}.</p></div>`
  };

  /* ---------------- CARGA DE DATOS DESDE EXCEL ---------------- */
  const CargaDatos = {
    setup() {
      const E = reactive({ archivos: [], leidos: null, val: null, avisos: [], quitar: false, corte: new Date().toISOString().slice(0, 10), arrastrando: false });
      const esquema = window.ESQUEMA;
      async function leer(files) {
        files = [...(files || [])]; if (!files.length) return;  /* copia: el selector se limpia después */
        if (typeof XLSX === 'undefined') return avisar('No cargó la librería de Excel. Revisa la conexión a internet.');
        const libros = [];
        for (const f of files) libros.push({ libro: XLSX.read(await f.arrayBuffer()), archivo: f.name });
        const l = Carga.leerLibros(libros, esquema);
        E.archivos = files.map(f => f.name); E.leidos = markRaw(l.tablas); E.avisos = l.avisos;
        validar();
        if (!Object.keys(l.tablas).length) avisar('Ninguna hoja corresponde a una plantilla. Usa las plantillas sin cambiar los nombres de las hojas.');
      }
      function validar() { if (E.leidos) E.val = markRaw(Carga.validar(E.leidos, S.datos, esquema, { quitarEjemplo: E.quitar })); }
      watch(() => E.quitar, validar);
      function aplicar() {
        const nuevo = Carga.aplicar(S.datos, E.val, { quitarEjemplo: E.quitar, corte: E.corte, fuente: 'Excel: ' + E.archivos.join(', ') });
        const ok = Adaptador.guardar(nuevo);
        S.datos = markRaw(nuevo); S.pid = null; E.val = null; E.leidos = null; E.archivos = [];
        avisar(ok ? 'Datos importados y guardados en este navegador' : 'Datos importados solo para esta sesión: el navegador no permitió guardarlos');
      }
      function restablecer() { if (!confirm('Se borrarán los datos cargados desde Excel en este navegador y volverán los datos de ejemplo. ¿Continuar?')) return; S.datos = markRaw(Adaptador.restablecer()); S.pid = null; avisar('Volviste a los datos de ejemplo'); }
      const plantilla = n => { if (typeof XLSX === 'undefined') return avisar('No cargó la librería de Excel.'); guardarExcel(Carga.libro(null, Carga.PLANTILLAS[n], esquema, true), 'Plantilla_' + n + '.xlsx'); };
      const exportar = () => { if (typeof XLSX === 'undefined') return avisar('No cargó la librería de Excel.'); guardarExcel(Carga.libro(S.datos, Object.keys(esquema), esquema, false), 'datos_evaluacion.xlsx'); };
      const errores = computed(() => E.val ? Object.entries(E.val.tablas).flatMap(([t, r]) => r.errores.map(e => ({ t, ...e }))) : []);
      const conteo = computed(() => Object.keys(esquema).map(t => ({ t, n: (S.datos[t] || []).length })));
      const soltar = ev => { E.arrastrando = false; leer(ev.dataTransfer.files); };
      return { E, leer, aplicar, restablecer, plantilla, exportar, errores, conteo, soltar, PL: Object.keys(Carga.PLANTILLAS) };
    },
    template: `<div>
      <div class="pa-title"><v-btn icon variant="text" density="comfortable" @click="S.vista = 'proyectos'"><v-icon>mdi-close</v-icon></v-btn>Carga de datos · Evaluation</div>
      <div class="pa-panel">
        <div class="pa-grid2">
          <div class="pa-card"><h2>1. Descarga las plantillas</h2>
            <p class="pa-nota" style="margin-top:-4px">Una plantilla por tipo de dato. Cada una trae una hoja INSTRUCCIONES. No cambies los nombres de las hojas ni de las columnas. También están en la carpeta <b>plantillas</b>.</p>
            <div class="d-flex flex-wrap ga-2"><v-btn v-for="p in PL" :key="p" color="primary" variant="outlined" rounded="pill" size="small" prepend-icon="mdi-microsoft-excel" @click="plantilla(p)">{{ p }}</v-btn></div></div>
          <div class="pa-card"><h2>2. Carga tus archivos</h2>
            <label class="d-block" :style="{ border: '2px dashed ' + (E.arrastrando ? '#1976D2' : '#bbb'), borderRadius: '6px', padding: '22px', textAlign: 'center', cursor: 'pointer', background: E.arrastrando ? '#e8f1fc' : '#fafafa' }"
              @dragover.prevent="E.arrastrando = true" @dragleave="E.arrastrando = false" @drop.prevent="soltar">
              <v-icon size="36" color="primary">mdi-cloud-upload-outline</v-icon><div>Arrastra aquí uno o varios Excel, o haz clic para elegirlos</div><div class="pa-nota">.xlsx · puedes cargar las 6 plantillas a la vez</div>
              <input type="file" multiple accept=".xlsx,.xls" hidden @change="e => { leer(e.target.files); e.target.value = ''; }"></label>
            <div class="pa-nota" style="margin-top:8px" v-if="E.archivos.length">Archivos: {{ E.archivos.join(', ') }}</div></div>
        </div>
        <div class="pa-card" style="margin-top:16px" v-if="E.val"><h2>3. Resultado de la validación</h2>
          <div v-for="a in E.avisos" :key="a" class="pa-banner"><v-icon color="#f0b429">mdi-alert</v-icon>{{ a }}</div>
          <table class="pa-table"><thead><tr><th>Hoja</th><th class="r">Filas</th><th class="r">Válidas</th><th class="r">Con error</th><th>Avisos</th></tr></thead><tbody>
            <tr v-for="(r, t) in E.val.tablas" :key="t"><td>{{ t }}</td><td class="r">{{ r.total }}</td><td class="r">{{ r.filas.length }}</td><td class="r" :class="r.errores.length ? 'neg' : ''">{{ r.errores.length }}</td><td class="pa-nota">{{ r.avisos.join(' ') || '—' }}</td></tr></tbody></table>
          <template v-if="errores.length"><div class="pa-nota" style="margin:12px 0 4px">Primeros errores (las filas con error no se importan):</div>
            <table class="pa-table"><thead><tr><th>Hoja</th><th class="r">Fila</th><th>Columna</th><th>Problema</th><th>Archivo</th></tr></thead><tbody>
              <tr v-for="(e, i) in errores.slice(0, 60)" :key="i"><td>{{ e.t }}</td><td class="r">{{ e.fila }}</td><td>{{ e.campo }}</td><td>{{ e.msg }}</td><td class="pa-nota">{{ e.archivo || '' }}</td></tr></tbody></table></template>
          <div class="d-flex flex-wrap align-center ga-4 mt-4">
            <v-checkbox v-model="E.quitar" color="primary" density="compact" hide-details label="Quitar los datos de ejemplo (se conservan hitos, familias, reglas y configuración)"></v-checkbox>
            <v-text-field v-model="E.corte" type="date" label="Fecha de corte" density="compact" variant="outlined" hide-details style="max-width:190px"></v-text-field>
            <v-spacer></v-spacer><v-btn color="primary" rounded="pill" prepend-icon="mdi-database-import" :disabled="!E.val.totalValidas" @click="aplicar">Importar {{ E.val.totalValidas }} filas válidas</v-btn></div>
          <p class="pa-nota" style="margin-top:8px">Los proyectos del archivo reemplazan sus propios datos; los demás proyectos no se tocan. Hitos, familias y reglas se reemplazan completos si vienen en el archivo.</p></div>
        <div class="pa-card" style="margin-top:16px"><h2>Datos actuales</h2>
          <p class="pa-nota" style="margin-top:-4px">Fuente: <b>{{ (S.datos.meta && S.datos.meta.fuente) || 'Datos de ejemplo' }}</b>{{ S.datos.meta && S.datos.meta.cargado ? ' · cargado ' + S.datos.meta.cargado : '' }}</p>
          <div class="d-flex flex-wrap" style="gap:6px 18px"><span v-for="c in conteo" :key="c.t" class="pa-nota">{{ c.t }}: <b>{{ c.n }}</b></span></div>
          <div class="d-flex ga-2 mt-4"><v-btn color="primary" variant="outlined" rounded="pill" prepend-icon="mdi-microsoft-excel" @click="exportar">Exportar todos los datos</v-btn><v-btn color="error" variant="flat" rounded="pill" prepend-icon="mdi-restore" @click="restablecer">Volver a datos de ejemplo</v-btn></div></div>
      </div>
    </div>`
  };

  /* =====================================================================================
     CRONOGRAMA · SEGUIMIENTO · INDICADORES DE VALOR GANADO · CONTROL DE CAMBIOS
     ===================================================================================== */
  const Cr = Cronograma;
  const CR = computed(() => (S.pid && S.crono[S.pid]) || null);
  watch(CR, c => { Cr.asegurarTrabajo(c); }, { immediate: true });
  const hoy = () => ctx.value.corte;   /* en la maqueta, "hoy" es la fecha de corte de Configuración */
  /* Registro de ajustes después de la línea base: solo lo que la persona edita a mano (duración, inicio escrito, dependencias,
     presupuesto, actividades nuevas o quitadas). Las fechas que se corren solas por una dependencia y los cambios de nombre no se anotan. */
  const fotoTarea = (e, t) => ({ duracion: t.duracion ?? null, inicio: (t.predecesoras || []).length ? null : t.inicio || null, pred: JSON.stringify((t.predecesoras || []).map(p => [p.id, p.tipo || 'FC', Number(p.demora) || 0])), predTxt: Cr.textoPredecesoras(e, t.predecesoras) || '', origen: JSON.stringify(t.fase ? t.asignaciones || [] : t.reparto || t.asignaciones || null), nombre: t.nombre || '', fase: !!t.fase });
  const CAMPO_AJUSTE = { duracion: 'Duración', inicio: 'Fecha de inicio', pred: 'Predecesoras', origen: 'Presupuesto asignado' };
  watch(() => { const c = CR.value; return c && c.modo === 'vigente' && c.trabajo ? JSON.stringify(c.trabajo.tareas.map(t => [t.id, fotoTarea(c.trabajo, t)])) : null; }, clave => {
    const c = CR.value; if (!clave || !c) return;
    const v = Cr.vigente(c).version, ahora = Object.fromEntries(JSON.parse(clave));
    if (!c.foto || c.foto.v !== v) { c.foto = { v, m: ahora }; return; }   /* línea base nueva: se empieza a contar desde ahí */
    const antes = c.foto.m, log = c.ajustes || (c.ajustes = []), quien = (R.value && R.value.proyecto.pm) || 'Project Manager', dia = hoy();
    const anotar = x => {
      /* el mismo campo de la misma actividad editado varias veces el mismo día queda como un solo ajuste */
      const u = x.campo ? [...log].reverse().find(y => y.id === x.id && y.campo === x.campo && y.fecha === dia) : null;
      if (u) { u.despues = x.despues; if (String(u.antes) === String(u.despues)) log.splice(log.indexOf(u), 1); return; }
      log.push({ fecha: dia, quien, ...x });
    };
    for (const [id, a] of Object.entries(ahora)) {
      const b = antes[id];
      if (!b) { anotar({ id, tipo: 'agregado', elemento: a.fase ? 'Scope' : 'Actividad' }); continue; }
      if (log.some(y => y.id === id && y.tipo === 'agregado')) continue;   /* lo que se le pone a una actividad nueva es parte de "agregada" */
      for (const k of Object.keys(CAMPO_AJUSTE)) if (String(a[k] ?? '') !== String(b[k] ?? '')) anotar({ id, tipo: 'modificado', campo: k, antes: k === 'pred' ? b.predTxt : b[k], despues: k === 'pred' ? a.predTxt : a[k] });
    }
    for (const [id, b] of Object.entries(antes)) if (!ahora[id]) anotar({ id, tipo: 'eliminado', elemento: b.fase ? 'Scope' : 'Actividad', nombre: b.nombre });
    c.foto = { v, m: ahora };
  }, { immediate: true });
  function accion(f, ok) { try { const x = f(); if (ok) avisar(ok); return x; } catch (e) { avisar(e.message); return null; } }
  function confirmar(titulo, texto, si) { Object.assign(S.conf, { abierto: true, titulo, texto, si }); }
  const valorCampo = (k, v) => (v === '—' || v == null || v === '' ? '—' : k === 'presupuesto' ? dinero(Number(v)) : k === 'inicio' || k === 'fin' ? fecha(v) : String(v));
  const textoModo = cr => !cr ? '' : cr.modo === 'borrador' ? 'Borrador · todavía no hay línea base' : cr.modo === 'propuesta' ? 'Propuesta de cambio en edición · sobre la versión ' + Cr.vigente(cr).version : 'Línea base versión ' + Cr.vigente(cr).version + ' guardada el ' + fecha(Cr.vigente(cr).fecha) + ' · el cronograma se ajusta y se compara contra ella';
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const ESCALA_PX = { dias: 26, semanas: 9, meses: 3.2 };
  const versionComp = computed(() => { const cr = CR.value; if (!cr || !cr.lineas_base.length) return null; return (S.versionComp && Cr.version(cr, S.versionComp)) || Cr.vigente(cr); });
  const fechaEval = computed(() => S.fechaEval || ctx.value.corte);
  const evalCrono = computed(() => { const cr = CR.value, v = versionComp.value; return v ? Cr.evaluar(cr, v.estructura, fechaEval.value, ctx.value.cfg, comprasDe(S.pid), costoMOD(S.pid, Cr.dia(fechaEval.value), true)) : null; });

  /* ---------- Selector de fecha con calendario (el campo de fecha del navegador era muy angosto en la tabla) ---------- */
  const aISO = d => { const z = new Date(d); return z.getFullYear() + '-' + String(z.getMonth() + 1).padStart(2, '0') + '-' + String(z.getDate()).padStart(2, '0'); };
  const CampoFecha = {
    props: { modelValue: String, max: String, min: String, label: String, compacto: Boolean },
    emits: ['update:modelValue'],
    data: () => ({ abierto: false }),
    computed: {
      valorDate() { return this.modelValue ? new Date(this.modelValue + 'T12:00:00') : null; },
      maxDate() { return this.max ? new Date(this.max + 'T12:00:00') : undefined; },
      minDate() { return this.min ? new Date(this.min + 'T12:00:00') : undefined; },
      texto() { if (!this.modelValue) return ''; if (this.compacto) return fechaMes(this.modelValue); const [y, m, d] = this.modelValue.split('-'); return d + '/' + m + '/' + y; }
    },
    methods: { elegir(d) { if (!d) return; this.$emit('update:modelValue', aISO(d)); this.abierto = false; } },
    template: `<v-menu v-model="abierto" :close-on-content-click="false" location="bottom start">
      <template v-slot:activator="{ props }">
        <button v-if="compacto" v-bind="props" type="button" class="campo-fecha" :class="{ vacio: !modelValue }" title="Elegir fecha" @click.stop><v-icon size="15">mdi-calendar</v-icon><span>{{ texto || 'Elegir' }}</span></button>
        <v-text-field v-else v-bind="props" :model-value="texto" :label="label" readonly prepend-inner-icon="mdi-calendar" variant="outlined" density="compact"></v-text-field>
      </template>
      <v-date-picker :model-value="valorDate" :min="minDate" :max="maxDate" @update:model-value="elegir" hide-header color="primary" elevation="8"></v-date-picker>
    </v-menu>`
  };

  /* ---------- SCHEDULE: tabla tipo Microsoft Project + Gantt + panel de la cotización ---------- */
  const H_FILA = 34;
  const catCot = computed(() => (S.pid ? Cr.catalogo(ctx.value, S.pid) : null));
  const estVisible = computed(() => Cr.visible(CR.value));
  /* Compras repartidas en el cronograma: cronograma.compras = { idCompra: [{ scope, actividad, pct }] }.
     Cada fila suma (valor de la compra × %) a su actividad y a su scope. */
  const leerDist = () => (CR.value && CR.value.compras) || {};
  /* Costo real que viene de las compras: cada % de una compra va a su paquete (actividad); el scope suma sus paquetes.
     El valor de la compra se reparte, no se repite: la suma de los scopes nunca pasa del total de la compra.
     m.origen guarda de qué compra viene cada costo (trazabilidad). */
  const costoCompras = computed(() => {
    const m = new Map(), origen = new Map(), d = leerDist(); m.origen = origen;
    if (!S.pid) return m;
    const total = new Map(comprasDe(S.pid).map(x => [String(x.id), x.total]));
    const sumar = (k, v, o) => { m.set(k, (m.get(k) || 0) + v); if (!origen.has(k)) origen.set(k, []); origen.get(k).push(o); };
    for (const [id, filas] of Object.entries(d)) {
      const v0 = total.get(String(id)) || 0;
      for (const f of filas || []) {
        const v = v0 * (Number(f.pct) || 0) / 100; if (!v) continue;
        const o = { id: String(id), pct: Number(f.pct) || 0, valor: v };
        if (f.actividad) sumar(f.actividad, v, o);
        if (f.scope) sumar('S:' + f.scope, v, o);
      }
    }
    return m;
  });
  const origenCompras = k => (costoCompras.value.origen.get(k) || []).map(o => 'Compra ' + o.id + ' · ' + String(Math.round(o.pct * 10) / 10).replace('.', ',') + ' %: ' + dinero(o.valor)).join('\n');
  const esEditable = computed(() => Cr.editable(CR.value));
  const recalcular = () => { if (estVisible.value && catCot.value) Cr.recalcular(estVisible.value, catCot.value); };
  /* Una actividad no puede recibir más de lo que le queda por repartir a su scope: devuelve el mensaje de error o null */
  function errorReparto(t, rep) {
    const e = estVisible.value; if (!e || !rep) return null;
    const { padre, hijos } = Cr.fases(e), pid = padre.get(t.id); if (!pid) return null;
    const pq = e.tareas.find(x => x.id === pid), base = Number(pq.presupuesto) || 0;
    if (!base) return 'El scope "' + pq.nombre + '" todavía no tiene presupuesto. Asígnale primero desde la cotización.';
    const otros = (hijos.get(pid) || []).filter(id => id !== t.id).reduce((a, id) => a + (Number(e.tareas.find(x => x.id === id).presupuesto) || 0), 0);
    const libre = Math.max(0, base - otros), pedido = Cr.valorReparto({ reparto: rep }, pq);
    if (pedido > libre + 1) return 'Ya hay ' + num(otros / base * 100, 0) + ' % asignado. Solo queda ' + num(libre / base * 100, 0) + ' % disponible.';
    return null;
  }
  /* ---------- Guardar un archivo generado en la página ----------
     Publicada en claude.ai, la página entrega el archivo con la capacidad "downloads" (el visitante confirma);
     abierta como archivo local, lo descarga directo. */
  let descargasP = null;
  const descargas = () => (descargasP = descargasP || (window.claude && window.claude.use ? Promise.resolve(window.claude.use('downloads')).catch(() => null) : Promise.resolve(null)));
  async function guardarArchivo(nombre, data) {
    const d = await descargas();
    if (d) {
      try { await d.save({ filename: nombre, data }); }
      catch (e) { if (e && e.code === 'declined') return; avisar('No se pudo descargar ' + nombre + (e && e.code === 'host_unavailable' ? '. Abre la herramienta en un navegador de computador para descargarlo.' : '.'), 'error'); }
      return;
    }
    const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
    const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  const guardarExcel = (wb, nombre) => guardarArchivo(nombre, new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })]));

  /* ---------- Descargar el cronograma en PDF, como la impresión de Microsoft Project ----------
     Con valores: incluye Budget y Actual Cost (uso interno). Sin valores: solo fechas, para el cliente. */
  function cronogramaPDF(o) {
    const J = window.jspdf && window.jspdf.jsPDF;
    if (!J) { avisar('No cargó la librería de PDF. Revisa la conexión a internet y vuelve a intentar.', 'error'); return; }
    const { e, prog, fz, avance, costo, proyecto, conValores, aprobado } = o;
    if (!e || !e.tareas.length) { avisar('El cronograma todavía no tiene actividades.', 'error'); return; }
    const doc = new J({ orientation: 'landscape', unit: 'mm', format: 'a3' });
    const W = 420, H = 297, M = 10, FH = 6.4, CH = 11, lab = e.calendario === 'laborable';
    const col = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    const aclarar = h => { const c = col(h); return '#' + c.map(v => Math.round(v + (255 - v) * 0.5).toString(16).padStart(2, '0')).join(''); };
    const relleno = h => doc.setFillColor(...col(h)), trazo = h => doc.setDrawColor(...col(h)), tinta = h => doc.setTextColor(...col(h));
    const corta = (s, w) => { s = String(s ?? ''); if (doc.getTextWidth(s) <= w) return s; while (s.length > 1 && doc.getTextWidth(s + '…') > w) s = s.slice(0, -1); return s + '…'; };
    /* filas */
    const filas = e.tareas.map((t, i) => {
      const p = prog.get(t.id) || {}, hs = t.fase || t.grupo ? ((t.fase ? fz.hijos : fz.grupos).get(t.id) || []).map(id => e.tareas.find(x => x.id === id)).filter(Boolean) : [];
      let av = 0;
      if (t.fase || t.grupo) { const dd = hs.filter(h => Number(h.duracion) > 0), sd = dd.reduce((a, h) => a + Number(h.duracion), 0); av = sd ? dd.reduce((a, h) => a + Number(h.duracion) * avance(h.id), 0) / sd : 0; }
      else av = avance(t.id);
      const dur = t.fase || t.grupo ? Cr.duracionSegun(e, p.inicio, p.fin) : (t.duracion === '' || t.duracion == null ? null : Number(t.duracion));
      return { t, n: i + 1, ini: p.inicio, fin: p.fin, dur, av, hijo: !t.fase && fz.padre.get(t.id), hito: !t.fase && !t.grupo && Number(t.duracion) === 0,
        pred: Cr.textoPredecesoras(e, t.predecesoras), pres: Number(t.presupuesto) || 0, ac: costo(t.fase ? 'S:' + t.id : t.id) };
    });
    if (conValores) {
      const raiz = filas.filter(f => f.t.fase || !f.hijo), tp = raiz.reduce((a, f) => a + f.pres, 0), ta = raiz.reduce((a, f) => a + f.ac, 0);
      const ini = filas.map(f => f.ini).filter(Boolean).sort()[0], fin = filas.map(f => f.fin).filter(Boolean).sort().slice(-1)[0];
      filas.push({ total: true, t: { nombre: 'Total del proyecto', fase: true }, n: '', ini, fin, dur: Cr.duracionSegun(e, ini, fin), pres: tp, ac: ta, pred: '' });
      o.totPres = tp; o.totAc = ta;
    }
    /* columnas */
    const cols = [{ k: 'n', t: '#', w: 9, r: 1 }, { k: 'nom', t: 'Scope / Activity', w: 82 }, { k: 'dur', t: 'Duration', w: 18, r: 1 }, { k: 'ini', t: 'Start', w: 21 }, { k: 'fin', t: 'Finish', w: 21 }, { k: 'pred', t: 'Predecessors', w: 23 }];
    if (conValores) cols.push({ k: 'pres', t: 'Budget', w: 30, r: 1 }, { k: 'ac', t: 'Actual Cost', w: 28, r: 1 });
    let x = M; for (const c of cols) { c.x = x; x += c.w; }
    const gx = x + 2, gw = W - M - gx;
    /* escala de tiempo: meses completos */
    const fechas = filas.flatMap(f => [f.ini, f.fin]).filter(Boolean).sort();
    if (!fechas.length) { avisar('El cronograma todavía no tiene fechas.', 'error'); return; }
    const d0 = new Date(fechas[0] + 'T00:00:00Z'), d1 = new Date(fechas[fechas.length - 1] + 'T00:00:00Z');
    const t0 = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1), t1 = Date.UTC(d1.getUTCFullYear(), d1.getUTCMonth() + 1, 1);
    const xDe = f => gx + (Date.parse(f + 'T00:00:00Z') - t0) / (t1 - t0) * gw;
    const xFinDe = f => gx + (Date.parse(f + 'T00:00:00Z') + Cr.DIA - t0) / (t1 - t0) * gw;
    const meses = []; for (let m = new Date(t0); m.getTime() < t1; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) meses.push(new Date(m));
    const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const y0 = M + 17, porPag = Math.floor((H - M - 12 - (y0 + CH)) / FH), paginas = Math.max(1, Math.ceil(filas.length / porPag));
    const nombreProy = (proyecto && proyecto.nombre) || 'Proyecto';
    const fondoMeses = (yIni, yFin) => { trazo('#e3e7eb'); doc.setLineWidth(0.15); for (const m of meses) { const xm = gx + (m.getTime() - t0) / (t1 - t0) * gw; doc.line(xm, yIni, xm, yFin); } };
    for (let pg = 0; pg < paginas; pg++) {
      if (pg) doc.addPage();
      /* encabezado */
      doc.setFont('helvetica', 'bold'); doc.setFontSize(15); tinta('#1d2731'); doc.text(nombreProy + ' · Cronograma', M, M + 5);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); tinta('#5f6b76');
      doc.text('Impreso el ' + fecha(Cr.aTexto(Date.now())) + ' · Fecha de corte ' + fecha(hoy()) + ' · Duración en ' + (lab ? 'días laborables (lunes a viernes)' : 'días calendario'), M, M + 11);
      if (conValores) { doc.setFont('helvetica', 'bold'); tinta('#1d2731'); doc.text('Presupuesto aprobado ' + dinero(aprobado || 0) + '   ·   Asignado a scopes ' + dinero(o.totPres) + '   ·   Costo real ' + dinero(o.totAc) + '   ·   Uso interno', W - M, M + 11, { align: 'right' }); doc.setFont('helvetica', 'normal'); }
      /* cabecera de la tabla */
      relleno('#eef2f7'); doc.rect(M, y0, W - 2 * M, CH, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); tinta('#37474f');
      for (const c of cols) doc.text(c.t, c.r ? c.x + c.w - 1.5 : c.x + 1.5, y0 + 7, { align: c.r ? 'right' : 'left' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
      for (const m of meses) { const xm = gx + (m.getTime() - t0) / (t1 - t0) * gw, wm = gx + (Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1) - t0) / (t1 - t0) * gw - xm; const txt = MES[m.getUTCMonth()] + (wm > 14 ? ' ' + m.getUTCFullYear() : " '" + String(m.getUTCFullYear()).slice(2)); doc.text(corta(txt, wm - 1), xm + wm / 2, y0 + 7, { align: 'center' }); }
      const ys = y0 + CH, lote = filas.slice(pg * porPag, (pg + 1) * porPag), yFin = ys + lote.length * FH;
      fondoMeses(y0, yFin);
      /* hoy */
      const xh = xDe(hoy()); if (xh >= gx && xh <= gx + gw) { trazo('#e53935'); doc.setLineWidth(0.3); doc.line(xh, ys, xh, yFin); }
      lote.forEach((f, i) => {
        const y = ys + i * FH, yc = y + FH / 2;
        if (f.total) { relleno('#e3eefb'); doc.rect(M, y, W - 2 * M, FH, 'F'); trazo('#1565c0'); doc.setLineWidth(0.4); doc.line(M, y, W - M, y); }
        else if (f.t.colorFondo) { relleno(f.t.colorFondo); doc.rect(M, y, gx - M - 2, FH, 'F'); }
        else if (f.t.fase) { relleno('#f4f7fb'); doc.rect(M, y, gx - M - 2, FH, 'F'); }
        trazo('#eceff2'); doc.setLineWidth(0.15); doc.line(M, y + FH, W - M, y + FH);
        doc.setFontSize(8); doc.setFont('helvetica', f.t.fase || f.t.grupo ? 'bold' : 'normal'); tinta('#1d2731');
        const val = { n: String(f.n), nom: f.t.nombre || (f.t.fase ? 'Scope sin nombre' : 'Actividad sin nombre'), dur: f.dur == null ? '—' : f.dur + ' d', ini: f.ini ? fechaMes(f.ini) : '—', fin: f.fin ? fechaMes(f.fin) : '—', pred: f.pred || '', pres: f.pres ? dinero(f.pres) : '—', ac: f.ac ? dinero(f.ac) : '—' };
        for (const c of cols) {
          const sang = c.k === 'nom' && f.hijo ? 5 * (Number(f.t.nivel) || 1) : 0;
          if (c.k === 'n') tinta('#90a4ae'); else tinta(f.t.colorTexto || '#1d2731');
          doc.text(corta(val[c.k], c.w - 3 - sang), c.r ? c.x + c.w - 1.5 : c.x + 1.5 + sang, yc + 1.2, { align: c.r ? 'right' : 'left' });
        }
        /* barra */
        if (!f.ini || f.total) return;
        if (f.hito) {
          const xm = xDe(f.ini) + 0.4; relleno('#263238'); doc.triangle(xm - 1.8, yc, xm, yc - 1.8, xm + 1.8, yc, 'F'); doc.triangle(xm - 1.8, yc, xm, yc + 1.8, xm + 1.8, yc, 'F');
          doc.setFontSize(7); tinta('#37474f'); doc.text(fecha(f.ini).slice(0, 5), xm + 2.8, yc + 1); return;
        }
        if (!f.fin) return;
        const xa = xDe(f.ini), xb = Math.max(xa + 0.6, xFinDe(f.fin));
        if (f.t.fase) {
          relleno(f.t.colorBarra || '#37474f'); doc.rect(xa, yc - 0.9, xb - xa, 1.8, 'F');
          doc.triangle(xa, yc - 0.9, xa + 1.6, yc - 0.9, xa, yc + 1.9, 'F'); doc.triangle(xb, yc - 0.9, xb - 1.6, yc - 0.9, xb, yc + 1.9, 'F');
          if (f.av > 0) { relleno('#1976D2'); doc.rect(xa, yc - 0.45, (xb - xa) * Math.min(1, f.av), 0.9, 'F'); }
        } else {
          relleno(f.t.colorBarra ? aclarar(f.t.colorBarra) : '#90caf9'); doc.rect(xa, yc - 1.6, xb - xa, 3.2, 'F');
          if (f.av > 0) { relleno(f.t.colorBarra || '#1976D2'); doc.rect(xa, yc - 0.6, (xb - xa) * Math.min(1, f.av), 1.2, 'F'); }
          if (xb + 2 < gx + gw - 20) { doc.setFontSize(6.5); tinta('#78909c'); doc.text(corta(f.t.nombre || '', gx + gw - xb - 3), xb + 1.5, yc + 0.9); }
        }
      });
      /* pie */
      doc.setFontSize(7.5); tinta('#5f6b76'); doc.setFont('helvetica', 'normal');
      const yp = H - M - 2; let xl = M;
      const ley = (dib, txt) => { dib(xl, yp - 1.2); doc.text(txt, xl + 7, yp); xl += 9 + doc.getTextWidth(txt) + 6; };
      ley((a, b) => { relleno('#37474f'); doc.rect(a, b - 0.6, 5, 1.4, 'F'); }, 'Scope');
      ley((a, b) => { relleno('#90caf9'); doc.rect(a, b - 1.3, 5, 2.6, 'F'); }, 'Actividad');
      ley((a, b) => { relleno('#1976D2'); doc.rect(a, b - 0.5, 5, 1, 'F'); }, 'Avance');
      ley((a, b) => { relleno('#263238'); doc.triangle(a + 1, b, a + 2.5, b - 1.5, a + 4, b, 'F'); doc.triangle(a + 1, b, a + 2.5, b + 1.5, a + 4, b, 'F'); }, 'Hito');
      ley((a, b) => { trazo('#e53935'); doc.setLineWidth(0.4); doc.line(a + 2.5, b - 1.5, a + 2.5, b + 1.5); }, 'Fecha de corte');
      doc.text('Página ' + (pg + 1) + ' de ' + paginas, W - M, yp, { align: 'right' });
    }
    guardarArchivo('Cronograma - ' + nombreProy + (conValores ? ' - con valores' : ' - cliente') + '.pdf', doc.output('blob'));
  }

  const Gantt = {
    setup() {
      const cr = CR, r = R, est = estVisible, ed = esEditable;
      /* Barras de referencia y filas cambiadas: siempre contra la línea base guardada */
      const base = computed(() => { const c = cr.value; if (!c) return null; return c.lineas_base.length ? Cr.vigente(c) : null; });
      const prog = computed(() => (est.value ? Cr.programar(est.value) : new Map()));
      const refProg = computed(() => (base.value ? Cr.programar(base.value.estructura) : new Map()));
      /* Baseline Finish: fin de cada fila según la línea base guardada; los ajustes al cronograma no la cambian */
      const lbProg = computed(() => { const c = cr.value; return c && c.lineas_base.length ? Cr.programar(Cr.vigente(c).estructura) : new Map(); });
      const refTareas = computed(() => new Map(base.value ? base.value.estructura.tareas.map(t => [t.id, t]) : []));
      const fz = computed(() => (est.value ? Cr.fases(est.value) : { padre: new Map(), hijos: new Map() }));
      const avanceDe = id => { if (S.modoAv && id in S.avBorrador) return S.avBorrador[id]; const u = cr.value && Cr.estadoEn(cr.value, id, Cr.dia(hoy())); return u ? u.avance : 0; };
      const modMap = computed(() => costoMOD(S.pid));
      /* detalle del Actual Cost: de qué compras y de qué mano de obra viene */
      const pctT = v => String(Math.round(v * 10) / 10).replace('.', ',') + ' %';
      const detalleAC = f => {
        if (f.t.grupo) return f.ac ? 'Suma del costo de las actividades del grupo: ' + dinero(f.ac) : 'Sin costos todavía';
        const k = f.t.fase ? 'S:' + f.t.id : f.t.id, l = [];
        for (const o of costoCompras.value.origen.get(k) || []) l.push('Compra ' + o.id + ' · ' + pctT(o.pct) + ': ' + dinero(o.valor));
        for (const o of modMap.value.origen.get(k) || []) l.push('Mano de obra ' + o.area + ' (' + nombrePeriodo(o.periodo) + ') · ' + pctT(o.pct) + ': ' + dinero(o.valor));
        if (!l.length) return modDe(S.pid).length ? 'Sin costos todavía. Clic para asignar mano de obra' : 'Sin costos todavía';
        l.push('Total: ' + dinero(f.ac));
        return l.join('\n') + (modDe(S.pid).length ? '\nClic para asignar mano de obra' : '');
      };
      const irMOD = f => { if (!modDe(S.pid).length) { avisar('Este proyecto todavía no tiene reportes de mano de obra.'); return; } S.modFoco = f.t.fase ? null : f.t.id; S.sub = 'mod'; };
      /* total del proyecto: scopes más actividades sueltas; cada costo se cuenta una sola vez */
      /* compras del proyecto que todavía no se reparten (o se reparten en parte) en la pestaña Purchases */
      const sinRepartir = computed(() => { const d = leerDist(); let valor = 0, n = 0; for (const c of comprasDe(S.pid)) { const p = (d[String(c.id)] || []).reduce((a, f) => a + (Number(f.pct) || 0), 0); if (p < 99.999) { valor += c.total * (100 - p) / 100; n++; } } return { valor, n }; });
      const acTotal = computed(() => { const e = est.value; if (!e) return 0; const pad = fz.value.padre; return e.tareas.reduce((a, t) => a + (t.fase ? (costoCompras.value.get('S:' + t.id) || 0) + (modMap.value.get('S:' + t.id) || 0) : pad.get(t.id) || t.grupo ? 0 : (costoCompras.value.get(t.id) || 0) + (modMap.value.get(t.id) || 0)), 0); });
      const descargarPDF = conValores => cronogramaPDF({ e: est.value, prog: prog.value, fz: fz.value, avance: avanceDe, costo: k => (costoCompras.value.get(k) || 0) + (modMap.value.get(k) || 0), proyecto: r.value && r.value.proyecto, aprobado: catCot.value ? catCot.value.total : 0, conValores });
      const cambiarCalendario = () => { const e = est.value; if (!e) return; const lab = e.calendario === 'laborable'; confirmar('Calendario del cronograma', lab ? 'Las duraciones pasan a contar todos los días, incluidos sábados y domingos. Las fechas se recalculan.' : 'Las duraciones pasan a contar solo días laborables (lunes a viernes), como en Microsoft Project. Las fechas se recalculan.', () => { e.calendario = lab ? 'calendario' : 'laborable'; }); };
      const filas = computed(() => {
        const e = est.value; if (!e) return [];
        const byId = new Map(e.tareas.map(t => [t.id, t])), out = [];
        const arriba = fz.value.arriba || new Map(), cerrado = id => { for (let a = arriba.get(id); a; a = arriba.get(a)) if (S.ganttAbiertos[a] === false) return true; return false; };
        e.tareas.forEach((t, i) => {
          const padre = fz.value.padre.get(t.id);
          if (cerrado(t.id)) return;
          const p = prog.value.get(t.id) || {};
          let presupuesto = Number(t.presupuesto) || 0, avance = avanceDe(t.id), nHijos = 0;
          let porRepartir = null;
          if (t.grupo) { const hs = (fz.value.grupos.get(t.id) || []).map(h => byId.get(h)), dd = hs.filter(h => Number(h.duracion) > 0), sd = dd.reduce((a, h) => a + Number(h.duracion), 0); nHijos = hs.length; avance = sd ? dd.reduce((a, h) => a + Number(h.duracion) * avanceDe(h.id), 0) / sd : 0; }
          if (t.fase) { const hs = (fz.value.hijos.get(t.id) || []).map(h => byId.get(h)); nHijos = hs.length; const dist = hs.reduce((a, h) => a + (Number(h.presupuesto) || 0), 0); porRepartir = presupuesto - dist; { const dd = hs.filter(h => Number(h.duracion) > 0), sd = dd.reduce((a, h) => a + Number(h.duracion), 0); avance = sd ? dd.reduce((a, h) => a + Number(h.duracion) * avanceDe(h.id), 0) / sd : 0; } }
          const o = refProg.value.get(t.id), oT = refTareas.value.get(t.id);
          out.push({ t, n: i + 1, inicio: p.inicio, fin: p.fin, ciclo: p.ciclo, presupuesto, avance, nHijos, abierto: S.ganttAbiertos[t.id] !== false, ac: t.grupo ? (fz.value.grupos.get(t.id) || []).reduce((a, h) => a + (costoCompras.value.get(h) || 0) + (modMap.value.get(h) || 0), 0) : (costoCompras.value.get(t.fase ? 'S:' + t.id : t.id) || 0) + (modMap.value.get(t.fase ? 'S:' + t.id : t.id) || 0), acMod: modMap.value.get(t.fase ? 'S:' + t.id : t.id) || 0,
            ref: o && o.inicio ? o : null, lbFin: (lbProg.value.get(t.id) || {}).fin || null, nuevo: !!base.value && !oT, cambiado: !!oT && (() => { const a = fotoTarea(base.value.estructura, oT), b = fotoTarea(e, t); return Object.keys(CAMPO_AJUSTE).some(k => String(a[k] ?? '') !== String(b[k] ?? '')); })(),
            porRepartir, enPaquete: !t.fase && !t.grupo && !!padre, sum: !!(t.fase || t.grupo), repartoTxt: Cr.textoReparto(t.reparto),
            predTxt: Cr.textoPredecesoras(e, t.predecesoras), origen: !t.fase && padre ? (t.reparto ? (t.reparto.tipo === 'conceptos' ? 'Por concepto del desglose del scope' : t.reparto.tipo === 'pct' ? Cr.textoReparto(t.reparto) + ' del scope' : 'Valor fijo del scope') : 'Sin parte del scope') : (t.asignaciones || []).map(a => Cr.textoAsignacion(catCot.value, a) + ': ' + dinero(Cr.valorAsignacion(catCot.value, a))).join('\n') });
        });
        return out;
      });
      const tot = computed(() => (est.value ? Cr.totales(est.value) : null));
      const bal = computed(() => (est.value && catCot.value ? Cr.balance(catCot.value, est.value) : null));
      const aprobado = computed(() => (catCot.value ? catCot.value.total : 0));
      /* línea de tiempo */
      const rango = computed(() => {
        const fs = [...prog.value.values(), ...refProg.value.values()].flatMap(p => [p.inicio, p.fin]).filter(Boolean).map(Cr.dia);
        fs.push(Cr.dia(hoy()));
        const da = new Date(Math.min(...fs)), db = new Date(Math.max(...fs));
        return { a: Date.UTC(da.getUTCFullYear(), da.getUTCMonth(), 1), b: Date.UTC(db.getUTCFullYear(), db.getUTCMonth() + 2, 0) };
      });
      const px = computed(() => ESCALA_PX[S.escala]);
      const x = f => (Cr.dia(f) - rango.value.a) / Cr.DIA * px.value;
      const ancho = computed(() => ((rango.value.b - rango.value.a) / Cr.DIA + 1) * px.value);
      /* Colores por fila, como en Microsoft Project: relleno de la fila, color de la letra y color de la barra del Gantt */
      const GRUPOS_COLOR = [
        { k: 'colorFondo', t: 'Relleno de la fila', colores: [{ v: '', n: 'Sin relleno' }, { v: '#fff59d', n: 'Amarillo' }, { v: '#ffcc80', n: 'Naranja' }, { v: '#ef9a9a', n: 'Rojo' }, { v: '#f8bbd0', n: 'Rosado' }, { v: '#ce93d8', n: 'Morado' }, { v: '#90caf9', n: 'Azul' }, { v: '#80deea', n: 'Turquesa' }, { v: '#a5d6a7', n: 'Verde' }, { v: '#e0e0e0', n: 'Gris' }] },
        { k: 'colorTexto', t: 'Color de la letra', colores: [{ v: '', n: 'Automático' }, { v: '#c62828', n: 'Rojo' }, { v: '#ef6c00', n: 'Naranja' }, { v: '#2e7d32', n: 'Verde' }, { v: '#1565c0', n: 'Azul' }, { v: '#6a1b9a', n: 'Morado' }, { v: '#757575', n: 'Gris' }, { v: '#000000', n: 'Negro' }] },
        { k: 'colorBarra', t: 'Color de la barra en el Gantt', colores: [{ v: '', n: 'Automático' }, { v: '#e53935', n: 'Rojo' }, { v: '#fb8c00', n: 'Naranja' }, { v: '#fdd835', n: 'Amarillo' }, { v: '#43a047', n: 'Verde' }, { v: '#00acc1', n: 'Turquesa' }, { v: '#1e88e5', n: 'Azul' }, { v: '#8e24aa', n: 'Morado' }, { v: '#d81b60', n: 'Rosado' }, { v: '#6d4c41', n: 'Café' }, { v: '#546e7a', n: 'Gris' }] }
      ];
      const filaColor = computed(() => S.selTarea && cr.value ? (cr.value.trabajo.tareas || []).find(t => t.id === S.selTarea) || null : null);
      function ponerColor(k, v) {
        const t = filaColor.value; if (!t) return;
        for (const c of (k ? [k] : GRUPOS_COLOR.map(g => g.k))) { if (k && v) t[c] = v; else delete t[c]; }
      }
      /* la barra toma el color elegido; el avance se pinta con el mismo color más oscuro */
      const colorBarra = t => t.colorBarra ? { background: t.colorBarra + '80', '--avance': t.colorBarra } : null;
      const barra = (i, f, k) => ({ left: x(i) + 'px', width: Math.max(3, x(f) + px.value - x(i)) + 'px', top: (k * H_FILA + 9) + 'px' });
      const cabecera = computed(() => {
        const { a, b } = rango.value, p = px.value, D = Cr.DIA, arriba = [], abajo = [];
        for (let d = new Date(a); d.getTime() <= b;) {
          const y = d.getUTCFullYear(), m = d.getUTCMonth(), ini = Date.UTC(y, m, 1), fin = Date.UTC(y, m + 1, 1);
          (S.escala === 'meses' ? abajo : arriba).push({ k: 'm' + ini, left: (ini - a) / D * p, w: (fin - ini) / D * p, t: S.escala === 'meses' ? MESES[m] : MESES[m] + ' ' + y });
          d = new Date(fin);
        }
        if (S.escala === 'meses') for (let y = new Date(a).getUTCFullYear(); Date.UTC(y, 0, 1) <= b; y++) { const ini = Math.max(Date.UTC(y, 0, 1), a), fin = Math.min(Date.UTC(y + 1, 0, 1), b + D); arriba.push({ k: 'y' + y, left: (ini - a) / D * p, w: (fin - ini) / D * p, t: String(y) }); }
        if (S.escala === 'dias') for (let t = a; t <= b; t += D) { const z = new Date(t); abajo.push({ k: 'd' + t, left: (t - a) / D * p, w: p, t: z.getUTCDate(), finde: z.getUTCDay() === 0 || z.getUTCDay() === 6 }); }
        if (S.escala === 'semanas') { let t = a + ((8 - new Date(a).getUTCDay()) % 7) * D; for (; t <= b; t += 7 * D) abajo.push({ k: 's' + t, left: (t - a) / D * p, w: 7 * p, t: new Date(t).getUTCDate() }); }
        return { arriba, abajo };
      });
      const lineas = computed(() => ({ backgroundImage: 'linear-gradient(to right, #eeeeee 1px, transparent 1px)', backgroundSize: (S.escala === 'dias' ? px.value : S.escala === 'semanas' ? 7 * px.value : 30.44 * px.value) + 'px 100%', backgroundPositionX: (S.escala === 'semanas' && cabecera.value.abajo[0] ? cabecera.value.abajo[0].left : 0) + 'px' }));
      /* flechas de dependencia: salen del fin o del comienzo de la predecesora y llegan al comienzo o al fin de la actividad, según el tipo */
      const flechas = computed(() => {
        const idx = new Map(filas.value.map((f, k) => [f.t.id, k])), out = [];
        filas.value.forEach((f, k) => {
          if (!f.inicio) return;
          for (const p of f.t.predecesoras || []) {
            const j = idx.get(p.id); if (j == null) continue; const q = filas.value[j]; if (!q.fin) continue;
            const tipo = p.tipo || 'FC', desdeFin = tipo === 'FC' || tipo === 'FF', aFin = tipo === 'FF' || tipo === 'CF';
            if (!(desdeFin ? q.fin : q.inicio) || !(aFin ? f.fin : f.inicio)) continue;
            const x1 = desdeFin ? x(q.fin) + px.value : x(q.inicio), y1 = j * H_FILA + H_FILA / 2, x2 = aFin ? x(f.fin) + px.value : x(f.inicio), y2 = k * H_FILA + H_FILA / 2, s1 = desdeFin ? 1 : -1, s2 = aFin ? 1 : -1;
            const a = x1 + 6 * s1, b = x2 + 8 * s2, ym = y2 - (y2 > y1 ? 10 : -10);
            const d = !aFin && desdeFin && x2 >= x1 + 10 ? `M${x1} ${y1} H${a} V${y2} H${x2 - 1}` : `M${x1} ${y1} H${a} V${ym} H${b} V${y2} H${x2 + (aFin ? 1 : -1)}`;
            out.push({ k: q.t.id + f.t.id + tipo, d, tipo });
          }
        });
        return out;
      });
      /* edición en línea */
      const pm = () => (r.value && r.value.proyecto.pm) || '';
      const enfocar = id => nextTick(() => { const el = document.querySelector('[data-nom="' + id + '"]'); if (el) el.focus(); });
      function agregar(f, fase) {
        const e = est.value; let i = f ? e.tareas.indexOf(f.t) : e.tareas.length - 1;
        /* actividad nueva desde un scope: va al final de las actividades de ese scope */
        if (f && f.t.fase && !fase) { while (e.tareas[i + 1] && !e.tareas[i + 1].fase && e.tareas[i + 1].nivel >= 1) i++; S.ganttAbiertos[f.t.id] = true; }
        const prev = e.tareas[i];
        /* debajo de un scope o de un resumen entra como su primera actividad; debajo de una actividad, al mismo nivel */
        const nivel = fase || !prev ? 0 : prev.fase ? 1 : prev.grupo ? prev.nivel + 1 : prev.nivel || 0;
        if (prev && prev.grupo) S.ganttAbiertos[prev.id] = true;
        const t = Cr.nuevaTarea({ fase, nivel, responsable: fase ? '' : pm() });
        if (prev && prev.fase && S.ganttAbiertos[prev.id] === false) S.ganttAbiertos[prev.id] = true;
        e.tareas.splice(i + 1, 0, t); S.selTarea = fase ? null : t.id; enfocar(t.id);
      }
      /* Escribir la fecha de fin calcula la duración (como en Project); sin fecha de inicio, la actividad empieza y termina ese día */
      function setFin(f, v) {
        if (!v) return;
        const ini = f.inicio || (!(f.t.predecesoras || []).length ? (f.t.inicio = v) : null);
        if (!ini) { alert('Esta actividad todavía no tiene fecha de inicio: revisa sus predecesoras.'); return; }
        if (v < ini) { alert('La fecha de fin no puede ser anterior a la de inicio (' + fechaMes(ini) + ').'); return; }
        f.t.duracion = Math.max(1, Cronograma.duracionSegun(est.value, ini, v) || 1);
      }
      const setDur = (t, v) => { const n = parseInt(String(v ?? '').replace(/[^0-9]/g, ''), 10); t.duracion = isNaN(n) ? null : n; };
      const setPred = (t, v, el) => { const txt = String(v || '').trim(), l = Cr.leerPredecesoras(est.value, txt, t.id), partes = txt ? txt.split(/[;,]/).filter(s => s.trim()).length : 0; if (partes > l.length) { avisar('No entendí alguna de las dependencias. Escribe el número de fila y, si quieres, el tipo y los días: 2, 3CC, 4FF+2 o 5FC-3. No se puede depender de sí misma ni de un scope.', 'error'); if (el) el.value = Cr.textoPredecesoras(est.value, t.predecesoras); return; } t.predecesoras = l; };
      /* Sangría como en Microsoft Project: n es el nuevo nivel. Si la fila es un resumen, sus actividades se mueven con ella. */
      const sangrar = (t, n) => {
        if (t.fase) return; const ts = est.value.tareas, i = ts.indexOf(t), viejo = Number(t.nivel) || 0, prev = ts[i - 1];
        if (n > viejo) {
          if (n === 1 && !ts.slice(0, i).some(x => x.fase)) { avisar('Para meter la actividad en un scope, primero crea un scope arriba de ella.'); return; }
          const tope = !prev ? 0 : prev.fase ? 1 : (Number(prev.nivel) || 0) + 1;
          if (n > tope) { avisar(prev && !prev.fase && (Number(prev.nivel) || 0) === 0 ? 'Para meter la actividad en un scope, primero crea un scope arriba de ella.' : 'No se puede sangrar más: la fila de arriba tiene que quedar como su grupo.'); return; }
        }
        let j = i + 1; while (ts[j] && !ts[j].fase && (Number(ts[j].nivel) || 0) > viejo) j++;
        const bloque = ts.slice(i, j), d = n - viejo;
        for (const x of bloque) {
          const nv = Math.max(0, (Number(x.nivel) || 0) + d);
          if (viejo === 0 && nv >= 1 && (x.asignaciones || []).length) { x.asignaciones = []; avisar('La actividad entra al scope: su presupuesto ahora es una parte del presupuesto del scope.'); }
          if (nv === 0 && x.reparto) { x.reparto = null; avisar('La actividad sale del scope: asígnale presupuesto directamente desde la cotización.'); }
          x.nivel = nv;
        }
        /* una actividad no depende del grupo que la contiene: esa dependencia se quita (las del grupo siguen aplicando) */
        const arr = Cr.fases(est.value).arriba;
        for (const x of ts) if ((x.predecesoras || []).length) x.predecesoras = x.predecesoras.filter(p => { for (let y = arr.get(x.id); y; y = arr.get(y)) if (y === p.id) return false; return true; });
        recalcular();
      };
      function quitar(f) {
        const e = est.value, t = f.t, hijos = t.fase ? (fz.value.hijos.get(t.id) || []) : [], ids = new Set([t.id, ...(t.fase ? e.tareas.filter(x => fz.value.padre.get(x.id) === t.id).map(x => x.id) : [])]);
        const tieneReportes = cr.value.reportes.some(x => ids.has(x.paquete_id));
        if (t.grupo) {   /* quitar un resumen deja sus actividades, un nivel a la izquierda */
          confirmar('Quitar grupo', '¿Quitar el grupo "' + (t.nombre || 'sin nombre') + '"? Sus actividades se quedan en el cronograma, un nivel a la izquierda.', () => {
            const i = e.tareas.indexOf(t), viejo = Number(t.nivel) || 0;
            for (let j = i + 1; e.tareas[j] && !e.tareas[j].fase && (Number(e.tareas[j].nivel) || 0) > viejo; j++) e.tareas[j].nivel = Math.max(1, e.tareas[j].nivel - 1);
            e.tareas = e.tareas.filter(x => x.id !== t.id);
            for (const x of e.tareas) x.predecesoras = (x.predecesoras || []).filter(p => p.id !== t.id);
            if (S.selTarea === t.id) S.selTarea = null;
            recalcular();
          });
          return;
        }
        confirmar(t.fase ? 'Quitar scope' : 'Quitar actividad', (t.fase ?'¿Quitar el scope "' + t.nombre + '"' + (hijos.length ? ' y sus ' + hijos.length + (hijos.length === 1 ? ' actividad' : ' actividades') : '') + '? Su presupuesto vuelve a quedar por asignar en la cotización.' : '¿Quitar la actividad "' + (t.nombre || 'sin nombre') + '"? Su presupuesto vuelve a quedar por asignar.') + (tieneReportes ? ' Tiene reportes de avance: su costo real se sigue contando en el proyecto.' : ''), () => {
          e.tareas = e.tareas.filter(x => !ids.has(x.id));
          for (const x of e.tareas) x.predecesoras = (x.predecesoras || []).filter(p => !ids.has(p.id));
          if (ids.has(S.selTarea)) S.selTarea = null;
          recalcular();
        });
      }
      const seleccionar = f => { S.selTarea = f.t.id; };
      /* ---- avance desde el cronograma, como en Microsoft Project (una sola columna: % completado acumulado) ---- */
      const aplicarAv = (t, av) => { const s = estadoSeg(t.id), n = normalizarSeg(t, av, s.inicio, av >= 1 ? s.fin : null, prog.value.get(t.id)); return guardarSeg(t, n.av, n.ini, n.fin); };
      const setAvance = (f, v, el) => {
        const txt = String(v).replace(',', '.').replace('%', '').trim(), n = Number(txt);
        if (txt === '' || isNaN(n) || n < 0 || n > 100) { avisar('El % completado va de 0 a 100.', 'error'); el.value = Math.round((f.avance || 0) * 100); return; }
        S.avBorrador[f.t.id] = n / 100;
      };
      const iniciarAv = () => { S.avBorrador = {}; S.modoAv = true; S.sub = 'cronograma'; };
      const cancelarAv = () => { S.avBorrador = {}; S.modoAv = false; };
      const pendientesAv = computed(() => Object.keys(S.avBorrador).length);
      const confirmarAv = () => {
        const e = est.value, ids = Object.keys(S.avBorrador); let n = 0;
        for (const id of ids) { const t = e && e.tareas.find(x => x.id === id); if (t && aplicarAv(t, S.avBorrador[id])) n++; }
        S.avBorrador = {}; S.modoAv = false;
        avisar(n ? (n === 1 ? 'Se guardó el avance de 1 actividad.' : 'Se guardó el avance de ' + n + ' actividades.') : 'No había cambios de avance.');
      };
      const objetivoAv = () => {
        const e = est.value, t = e && e.tareas.find(x => x.id === S.selTarea); if (!t) return [];
        if (!t.fase && !t.grupo) return [t];
        return ((t.fase ? fz.value.hijos : fz.value.grupos).get(t.id) || []).map(id => e.tareas.find(x => x.id === id)).filter(Boolean);
      };
      const avanceRapido = p => {
        const ts = objetivoAv();
        if (!ts.length) { avisar('Haz clic en una actividad o en un scope y luego en Marcar a tiempo.', 'error'); return; }
        const corte = Cr.dia(hoy());
        for (const t of ts) { const q = prog.value.get(t.id) || {}; S.avBorrador[t.id] = p === 'plan' ? (q.inicio && q.fin ? Cr.fraccionPlan({ inicio: q.inicio, fin: q.fin }, corte) : 0) : p / 100; }
      };
      /* arrastrar el relleno de la barra */
      const arrastrarAv = (ev, f) => {
        if (!S.modoAv) return;
        const barraEl = ev.currentTarget.parentElement, r = barraEl.getBoundingClientRect();
        const calc = x => Math.round(Math.min(1, Math.max(0, (x - r.left) / r.width)) * 20) / 20;
        S.arrastreAv = { id: f.t.id, v: calc(ev.clientX) };
        const mover = e => { S.arrastreAv = { id: f.t.id, v: calc(e.clientX) }; };
        const soltar = () => { document.removeEventListener('mousemove', mover); document.removeEventListener('mouseup', soltar); const v = S.arrastreAv.v; S.arrastreAv = null; S.avBorrador[f.t.id] = v; S.selTarea = f.t.id; };
        document.addEventListener('mousemove', mover); document.addEventListener('mouseup', soltar);
      };
      const avVista = f => (S.arrastreAv && S.arrastreAv.id === f.t.id ? S.arrastreAv.v : f.avance || 0);
      const setReparto = (t, v, el) => { const rep = Cr.leerReparto(v), err = errorReparto(t, rep); if (err) { avisar(err, 'error'); if (el) el.value = Cr.textoReparto(t.reparto); return; } t.reparto = rep; recalcular(); };
      const toggle = f => { S.ganttAbiertos[f.t.id] = !f.abierto; };
      const todos = v => { for (const t of est.value.tareas) if (t.fase || t.grupo) S.ganttAbiertos[t.id] = v; };
      /* paneles con desplazamiento vertical sincronizado y divisor que se arrastra */
      const izq = vref(null), der = vref(null); let sinc = false;
      function sync(desde) { if (sinc) return; const a = desde === 'izq' ? izq.value : der.value, b = desde === 'izq' ? der.value : izq.value; if (a && b && b.scrollTop !== a.scrollTop) { sinc = true; b.scrollTop = a.scrollTop; requestAnimationFrame(() => { sinc = false; }); } }
      function arrastrarCot(ev) { const x0 = ev.clientX, w0 = S.anchoCot; const mover = e => { S.anchoCot = Math.max(280, Math.min(900, w0 - (e.clientX - x0))); }; const soltar = () => { window.removeEventListener('mousemove', mover); window.removeEventListener('mouseup', soltar); }; window.addEventListener('mousemove', mover); window.addEventListener('mouseup', soltar); ev.preventDefault(); }
      function arrastrar(ev) { const x0 = ev.clientX, w0 = S.anchoTabla; const mover = e => { S.anchoTabla = Math.max(320, Math.min(1800, w0 + e.clientX - x0)); }; const soltar = () => { window.removeEventListener('mousemove', mover); window.removeEventListener('mouseup', soltar); }; window.addEventListener('mousemove', mover); window.addEventListener('mouseup', soltar); ev.preventDefault(); }
      /* ancho de la columna Scope / Activity: se arrastra desde el borde derecho del título; la tabla crece lo mismo */
      /* Tab sangra y Mayúscula + Tab quita sangría (también Alt + Mayúscula + flechas, como en Microsoft Project) */
      const teclaSangria = (ev, f) => { if (f.t.fase) return; ev.preventDefault(); f.t.nombre = ev.target.value; if (ev.shiftKey) { if (f.t.nivel) sangrar(f.t, f.t.nivel - 1); } else sangrar(f.t, (f.t.nivel || 0) + 1); enfocar(f.t.id); };
      /* Enter baja a la misma columna de la fila siguiente, como en Excel (Mayúscula + Enter sube) */
      function bajar(e) {
        const el = e.target, CAMPO = 'input.ci, input.av-in, button.campo-fecha'; if (!el.matches || !el.matches(CAMPO)) return;
        const celda = el.closest('.t-fila > span'), fila = el.closest('.t-fila'); if (!celda || !fila) return;
        e.preventDefault(); e.stopPropagation();
        if (el.tagName === 'INPUT') el.dispatchEvent(new Event('change'));   /* guarda lo escrito antes de bajar */
        const col = [...fila.children].indexOf(celda), filas = [...e.currentTarget.querySelectorAll('.t-fila:not(.t-cab)')], paso = e.shiftKey ? -1 : 1;
        for (let i = filas.indexOf(fila) + paso; i >= 0 && i < filas.length; i += paso) { const x = filas[i].children[col] && filas[i].children[col].querySelector(CAMPO); if (x) { x.focus(); alFinal(x); x.scrollIntoView({ block: 'nearest' }); return; } }
        el.blur();
      }
      const cols = computed(() => ({ gridTemplateColumns: '34px ' + S.anchoNom + 'px 70px 116px 116px 112px 104px 86px 200px 120px' }));
      function arrastrarNom(ev) { const x0 = ev.clientX, n0 = S.anchoNom, w0 = S.anchoTabla; const mover = e => { const d = e.clientX - x0; S.anchoNom = Math.max(160, Math.min(900, n0 + d)); S.anchoTabla = Math.max(320, Math.min(1800, w0 + S.anchoNom - n0)); }; const soltar = () => { window.removeEventListener('mousemove', mover); window.removeEventListener('mouseup', soltar); }; window.addEventListener('mousemove', mover); window.addEventListener('mouseup', soltar); }
      /* modos */
      const pend = computed(() => Cr.pendiente(cr.value));
      const proponer = () => accion(() => { Cr.iniciarPropuesta(cr.value); }, 'Cambio de línea base abierto: ajusta el cronograma y envía la solicitud. Al aprobarla, pasa a ser la nueva línea base.');
      const descartar = () => confirmar('Descartar propuesta', '¿Descartar todos los cambios de la propuesta? La línea base vigente no se toca.', () => Cr.descartarPropuesta(cr.value));
      const crear = () => { S.crono[S.pid] = Cr.desdeCotizacion(ctx.value, S.pid); };
      const restablecer = () => confirmar('Cargar ejemplo con actividades', 'Se reemplaza el cronograma de este proyecto por un ejemplo ya armado, con actividades, línea base, reportes y solicitudes.', () => { S.crono[S.pid] = Cr.ejemplo(ctx.value, S.pid); S.selTarea = null; });
      const borrarTodo = () => confirmar('Borrar cronograma', 'Se borran las actividades, las versiones, los reportes y las solicitudes. Quedan cargados los scopes de la cotización, sin actividades. Los indicadores vuelven a calcularse con los milestones.', () => { S.crono[S.pid] = Cr.desdeCotizacion(ctx.value, S.pid); S.selTarea = null; });
      const abrirLB = () => { S.dlgLB.abierto = true; S.dlgLB.quien = pm() + ' (Project Manager)'; };
      watch(() => est.value && JSON.stringify(est.value.tareas.map(t => [t.asignaciones, t.reparto, t.nivel, t.fase])), () => { if (ed.value) recalcular(); });
      const porRepartirTotal = computed(() => filas.value.filter(f => f.t.fase).reduce((a, f) => a + (f.presupuesto < 0 ? Math.min(0, f.porRepartir || 0) : Math.max(0, f.porRepartir || 0)), 0));   /* un scope deductivo (costo negativo) resta */
      return { cr, r, est, ed, base, catCot, iniciarAv, cols, arrastrarNom, teclaSangria, bajar, setFin, fechaMes, GRUPOS_COLOR, filaColor, ponerColor, colorBarra, cancelarAv, confirmarAv, pendientesAv, setAvance, avanceRapido, arrastrarAv, avVista, descargarPDF, cambiarCalendario, detalleAC, irMOD, acTotal, sinRepartir, origenCompras, izq, der, ESCALA_PX, arrastrarCot, filas, porRepartirTotal, setReparto, tot, bal, aprobado, cabecera, ancho, barra, x, lineas, flechas, H_FILA, agregar, setDur, setPred, sangrar, quitar, seleccionar, toggle, todos, sync, arrastrar, pend, proponer, descartar, crear, restablecer, borrarTodo, abrirLB, hoy };
    },
    mounted() { this.$nextTick(() => { const d = this.$refs.der; if (d) d.scrollLeft = Math.max(0, this.x(this.hoy()) - 200); }); },
    template: `<div>
      <div v-if="!cr" class="pa-card" style="max-width:900px">
        <h2>Arma el cronograma del proyecto</h2>
        <p style="margin:0 0 10px;font-size:14.5px;line-height:1.55">El cronograma se arma desde la <b>cotización aprobada</b>: cada ítem de la cotización llega como un <b>scope</b>, con su costo como presupuesto. Tú solo agregas las <b>actividades</b> de cada scope, como en Microsoft Project: nombre, duración, fecha de inicio o predecesoras, y la parte del presupuesto del scope que recibe cada una.</p>
        <p class="pa-nota" style="margin-bottom:14px">Cotización aprobada: <b>{{ catCot ? catCot.scopes.length : 0 }} scopes</b> · presupuesto aprobado <b>{{ dinero(aprobado) }}</b>. Si hace falta, también puedes crear scopes adicionales.</p>
        <div class="d-flex ga-2 flex-wrap"><v-btn color="primary" rounded="pill" prepend-icon="mdi-plus" @click="crear">Crear cronograma</v-btn><v-btn v-if="S.pid === '492'" variant="outlined" color="primary" rounded="pill" prepend-icon="mdi-eye-outline" @click="S.crono[S.pid] = Cronograma.ejemplo(ctx, S.pid)">Ver un ejemplo armado</v-btn></div>
      </div>
      <template v-else>
        <div class="pa-toolbar">
          <template v-if="ed"><v-btn size="small" color="primary" rounded="pill" variant="outlined" prepend-icon="mdi-package-variant-plus" @click="agregar(null, true)">Scope</v-btn></template>
          <v-btn v-if="cr.modo === 'borrador'" size="small" color="primary" rounded="pill" prepend-icon="mdi-flag-checkered" @click="abrirLB">Establecer línea base</v-btn>
          <template v-else-if="cr.modo === 'vigente'"><span class="lb-chip" :title="'Puedes seguir ajustando duraciones, fechas y actividades. Baseline Finish guarda la fecha de fin de la línea base y el Finish muestra la fecha ajustada.'"><v-icon size="15">mdi-flag-checkered</v-icon>Línea base guardada el {{ fecha(Cronograma.vigente(cr).fecha) }}</span><v-btn size="small" color="primary" rounded="pill" variant="text" prepend-icon="mdi-file-edit-outline" :disabled="!!pend" title="Solo si necesitas mover la línea base misma; eso sí pasa por aprobación" @click="proponer">Cambiar la línea base</v-btn><span v-if="pend" class="pa-nota">Hay una solicitud esperando aprobación ({{ pend.id }}). <a href="#" @click.prevent="S.dlgSol.abierto = true">Revisar solicitud</a></span></template>
          <template v-else><v-btn size="small" color="primary" rounded="pill" prepend-icon="mdi-send" @click="S.dlgSol.abierto = true">Enviar solicitud de cambio</v-btn><v-btn size="small" color="error" variant="text" rounded="pill" @click="descartar">Descartar propuesta</v-btn></template>
          <v-menu :close-on-content-click="false" location="bottom start"><template v-slot:activator="{ props }"><v-btn v-bind="props" size="small" rounded="pill" variant="text" color="primary" prepend-icon="mdi-palette-outline" title="Colores de la fila elegida, como en Microsoft Project">Colores</v-btn></template>
            <div class="paleta">
              <template v-if="filaColor"><div class="pal-fila">Fila elegida: <b>{{ filaColor.nombre || 'Sin nombre' }}</b></div>
                <div v-for="g in GRUPOS_COLOR" :key="g.k" class="pal-g"><div class="pal-t">{{ g.t }}</div><div class="pal-c"><span v-for="c in g.colores" :key="c.v || 'x'" :class="{ on: (filaColor[g.k] || '') === c.v, nada: !c.v }" :style="{ background: c.m || c.v || '#fff' }" :title="c.n" @click="ponerColor(g.k, c.v)"><v-icon v-if="!c.v" size="14">mdi-close</v-icon></span></div></div>
                <div class="pal-pie"><a @click="ponerColor(null)">Quitar todos los colores de esta fila</a></div></template>
              <div v-else class="pa-nota" style="padding:4px 2px">Haz clic en una fila del cronograma para elegirla y luego escoge sus colores.</div>
            </div>
          </v-menu>
          <v-spacer></v-spacer>

          <v-btn-toggle v-model="S.escala" mandatory density="compact" color="primary" variant="outlined" divided><v-btn value="dias">Días</v-btn><v-btn value="semanas">Semanas</v-btn><v-btn value="meses">Meses</v-btn></v-btn-toggle>
          <v-btn icon variant="text" density="comfortable" title="Historial del cronograma" @click="S.dlgHist = true"><v-icon color="primary">mdi-history</v-icon></v-btn>
          <v-menu><template v-slot:activator="{ props }"><v-btn v-bind="props" icon variant="text" density="comfortable"><v-icon>mdi-dots-vertical</v-icon></v-btn></template>
            <v-list density="compact"><v-list-item prepend-icon="mdi-clipboard-check-outline" title="Reportar avance" subtitle="Escribir el % completado de las actividades" :disabled="S.modoAv" @click="iniciarAv"></v-list-item><v-list-item prepend-icon="mdi-file-pdf-box" title="Descargar PDF" @click="S.dlgPdf = true"></v-list-item><v-divider></v-divider><v-list-item v-if="ed" prepend-icon="mdi-calendar-range" :title="est && est.calendario === 'laborable' ? 'Usar días calendario' : 'Usar días laborables (lunes a viernes)'" :subtitle="est && est.calendario === 'laborable' ? 'Ahora: días laborables, como en Project' : 'Ahora: días calendario'" @click="cambiarCalendario"></v-list-item><v-list-item v-if="S.pid === '492'" prepend-icon="mdi-restore" title="Cargar ejemplo con actividades" @click="restablecer"></v-list-item><v-list-item prepend-icon="mdi-delete-outline" title="Borrar cronograma" @click="borrarTodo"></v-list-item></v-list></v-menu>
        </div>
        <div v-if="S.modoAv" class="av-modo"><v-icon color="primary">mdi-clipboard-check-outline</v-icon><div class="av-modo-t"><b>Reportando avance</b><span>Escribe el % completado acumulado de cada actividad o arrastra el relleno de su barra. Nada se guarda hasta que confirmes.</span></div><v-spacer></v-spacer><v-btn size="small" variant="text" color="primary" prepend-icon="mdi-check-circle-outline" title="Pone en la actividad o scope seleccionado el avance que debería llevar a la fecha de corte" @click="avanceRapido('plan')">Marcar a tiempo</v-btn><v-btn size="small" variant="text" @click="cancelarAv">Cancelar</v-btn><v-btn size="small" color="primary" variant="flat" rounded="pill" prepend-icon="mdi-content-save-check-outline" @click="confirmarAv">Confirmar avance{{ pendientesAv ? ' (' + pendientesAv + ')' : '' }}</v-btn></div>
        <v-dialog v-model="S.dlgPdf" max-width="520"><v-card>
          <div class="hist-tit"><v-btn icon variant="text" density="comfortable" color="primary" @click="S.dlgPdf = false"><v-icon>mdi-close</v-icon></v-btn><b>Descargar cronograma en PDF</b></div>
          <v-card-text style="padding-top:16px"><p style="margin:0 0 12px">¿Qué versión necesitas?</p>
            <div class="pdf-op" @click="S.dlgPdf = false; descargarPDF(true)"><v-icon color="primary" size="28">mdi-cash-multiple</v-icon><div><b>Con costos</b><span>Incluye Budget, Actual Cost y totales. Para uso interno.</span></div></div>
            <div class="pdf-op" @click="S.dlgPdf = false; descargarPDF(false)"><v-icon color="primary" size="28">mdi-account-tie-outline</v-icon><div><b>Sin costos</b><span>Solo actividades, duraciones, fechas y dependencias. Para el cliente.</span></div></div>
          </v-card-text></v-card></v-dialog>
        <div class="pa-fila" style="margin:18px 0 14px">
          <div class="mini"><span>Presupuesto aprobado <ayuda k="crPresupuesto"></ayuda></span><b>{{ dinero(aprobado) }}</b></div>
          <div class="mini"><span>Asignado a scopes</span><b>{{ dinero(tot.asignado) }}</b><span>{{ pct(aprobado ? tot.asignado / aprobado : null, 1) }} del aprobado</span></div>
          <div class="mini" :class="Math.abs(aprobado - tot.asignado) > 1 ? 'alerta' : 'bien'"><span>Por asignar</span><b>{{ Math.abs(aprobado - tot.asignado) > 1 ? dinero(aprobado - tot.asignado) : 'Todo asignado' }}</b><span v-if="bal && bal.excedidos.length" class="neg">{{ bal.excedidos.length }} conceptos asignados de más</span></div>
          <div class="mini" :class="tot.asignado <= 1 ? '' : porRepartirTotal > 1 ? 'alerta' : 'bien'"><span>Por repartir en actividades</span><b>{{ tot.asignado <= 1 ? 'Nada por repartir' : porRepartirTotal > 1 ? dinero(porRepartirTotal) : 'Todo repartido' }}</b><span v-if="tot.asignado <= 1">Primero asigna presupuesto a los scopes</span><span v-else-if="porRepartirTotal > 1">{{ pct(porRepartirTotal / tot.asignado, 1) }} de lo asignado a scopes</span></div>
          <div class="mini"><span>Duración</span><b>{{ fecha(tot.inicio) }} → {{ fecha(tot.fin) }}</b></div>
          <div class="mini" :class="{ alerta: sinRepartir.valor > 1 }"><span>Actual Cost del proyecto</span><b>{{ dinero(acTotal) }}</b><span v-if="sinRepartir.valor > 1" title="Esas compras ya se hicieron pero todavía no se reparten entre las actividades en la pestaña Purchases; por eso no aparecen en ninguna fila">Falta repartir {{ dinero(sinRepartir.valor) }} de {{ sinRepartir.n }} {{ sinRepartir.n === 1 ? 'compra' : 'compras' }} · <a href="#" @click.prevent="S.tab = 'purchases'">Purchases</a></span><span v-else>Compras repartidas y mano de obra</span></div>
          <div class="mini"><span>Estructura</span><b>{{ tot.fases }} scopes · {{ tot.actividades }} actividades</b></div>
        </div>
        <div class="sch-wrap">
          <div class="sch">
            <div class="sch-izq" ref="izq" :style="{ width: S.anchoTabla + 'px' }" @scroll="sync('izq')" @keydown.enter.capture="bajar">
              <div class="t-fila t-cab" :style="cols"><span class="c-n">#</span><span class="c-nom"><span class="nom-res" title="Arrastra para ensanchar o angostar la columna" @mousedown.stop.prevent="arrastrarNom"></span><span class="g-exp"><v-icon size="16" class="clic" title="Expandir todo" @click="todos(true)">mdi-chevron-down</v-icon><v-icon size="16" class="clic" title="Contraer todo" @click="todos(false)">mdi-chevron-up</v-icon></span>Scope / Activity</span><span class="c-d r" title="Duración en días calendario">Duration</span><span class="c-f" title="Fecha de inicio">Start</span><span class="c-f2" title="Fecha de fin">Finish</span><span class="c-lb" title="Baseline Finish: la fecha de fin que quedó guardada en la línea base. No cambia aunque cambien la duración o las fechas; sirve para comparar contra el Finish actual">Baseline Finish</span><span class="c-p" title="De qué actividades depende: número de fila, tipo y días, como en Microsoft Project">Predecessors<v-icon size="15" color="primary" class="clic" style="margin-left:3px" title="Cómo funcionan las dependencias" @click="S.dlgDep = true">mdi-help-circle-outline</v-icon></span><span class="c-av r" title="Avance acumulado de la actividad. En los scopes se calcula con sus actividades, según lo que dura cada una">% Complete</span><span class="c-b r" title="Presupuesto asignado">Budget</span><span class="c-ac r" title="Compras repartidas (pestaña Purchases) más mano de obra directa repartida a los scopes">Actual Cost</span></div>
              <div v-for="f in filas" :key="f.t.id" class="t-fila" :style="[cols, f.t.colorFondo ? { background: f.t.colorFondo } : null, f.t.colorTexto ? { color: f.t.colorTexto } : null]" :class="{ pintada: f.t.colorFondo, fase: f.t.fase, grupo: f.t.grupo, sel: S.selTarea === f.t.id, cambiado: f.cambiado, nuevo: f.nuevo }" @click="seleccionar(f)">
                <span class="c-n">{{ f.n }}</span>
                <span class="c-nom" :class="{ hijo: !f.t.fase && f.t.nivel }" :style="{ paddingLeft: (f.t.fase ? 2 : f.t.nivel ? (f.t.grupo ? 34 : 38) + (f.t.nivel - 1) * 28 : 6) + 'px', '--sang': (14 + Math.max(0, (f.t.nivel || 1) - 1) * 28) + 'px' }" :title="f.t.nombre">
                  <v-icon v-if="f.sum" size="17" class="clic" @click.stop="toggle(f)">{{ f.abierto ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon>
                  <v-icon v-else-if="f.t.duracion === 0" size="13" color="#455a64" title="Hito">mdi-rhombus</v-icon>
                  <input v-if="ed" class="ci" :class="{ b: f.sum }" :data-nom="f.t.id" :value="f.t.nombre" :placeholder="f.t.fase ? 'Nombre del scope' : f.t.grupo ? 'Nombre del grupo' : 'Nombre de la actividad'" @change="e => f.t.nombre = e.target.value" @keydown.tab="e => teclaSangria(e, f)" @keydown.alt.shift.right.prevent="f.t.fase || sangrar(f.t, (f.t.nivel || 0) + 1)" @keydown.alt.shift.left.prevent="f.t.fase || !f.t.nivel || sangrar(f.t, f.t.nivel - 1)">
                  <span v-else class="txt" :class="{ b: f.sum }" :title="f.t.nombre">{{ f.t.nombre }}</span>
                  <span v-if="ed && f.t.fase" class="add-act" title="Agregar una actividad a este scope" @click.stop="agregar(f, false)"><v-icon size="14">mdi-plus</v-icon>Actividad</span>
                  <v-icon v-if="ed && f.t.fase" size="16" class="del-scope" title="Quitar este scope" @click.stop="quitar(f)">mdi-delete-outline</v-icon>
                  <span v-if="ed && !f.t.fase" class="hov" @click.stop>
                    <v-icon v-if="f.t.nivel" size="16" :title="f.t.nivel === 1 ? 'Sacar del scope' : 'Quitar sangría (un nivel a la izquierda)'" @click="sangrar(f.t, f.t.nivel - 1)">mdi-format-indent-decrease</v-icon>
                    <v-icon size="16" :title="f.t.nivel ? 'Aplicar sangría: queda dentro de la fila de arriba, que pasa a ser su grupo' : 'Meter en el scope de arriba'" @click="sangrar(f.t, (f.t.nivel || 0) + 1)">mdi-format-indent-increase</v-icon>
                    <v-icon v-if="!f.t.fase" size="16" title="Insertar actividad debajo" @click="agregar(f, false)">mdi-plus</v-icon>
                    <v-icon size="16" title="Quitar" @click="quitar(f)">mdi-delete-outline</v-icon>
                  </span>
                </span>
                <span class="c-d r"><input v-if="ed && !f.sum" class="ci r" :class="{ falta: (f.inicio || (f.t.predecesoras || []).length) && !f.fin }" type="text" inputmode="numeric" :value="f.t.duracion" :placeholder="(f.inicio || (f.t.predecesoras || []).length) && !f.fin ? 'días' : '—'" :title="(f.inicio || (f.t.predecesoras || []).length) && !f.fin ? 'Escribe la duración en días' : ''" @change="e => setDur(f.t, e.target.value)"><span v-else class="ci r ro" :class="{ b: f.sum }">{{ f.sum ? (Cronograma.duracionSegun(est, f.inicio, f.fin) || '—') : (f.t.duracion ?? '—') }}</span></span>
                <span class="c-f"><campo-fecha v-if="ed && !f.sum && !(f.t.predecesoras || []).length" compacto :model-value="f.inicio || f.t.inicio" @update:model-value="v => { f.t.inicio = v; }"></campo-fecha><span v-else class="calc" :class="{ neg: f.ciclo }" :title="(f.t.predecesoras || []).length ? 'Calculada por sus dependencias' : ''"><v-icon v-if="!f.sum && (f.t.predecesoras || []).length" size="13">mdi-link-variant</v-icon><component :is="f.sum ? 'b' : 'span'">{{ f.ciclo ? 'En círculo' : fechaMes(f.inicio) }}</component></span></span>
                <span class="c-f2"><campo-fecha v-if="ed && !f.sum" compacto :model-value="f.fin" :min="f.inicio || undefined" @update:model-value="v => setFin(f, v)"></campo-fecha><component v-else :is="f.sum ? 'b' : 'span'">{{ fechaMes(f.fin) }}</component></span>
                <span class="c-lb"><span v-if="f.lbFin" :class="{ b: f.sum, tarde: f.fin && f.fin > f.lbFin, antes: f.fin && f.fin < f.lbFin }" :title="f.fin && f.fin !== f.lbFin ? 'Finish actual ' + fechaMes(f.fin) + ': ' + Math.abs(Cronograma.duracionSegun(est, f.fin < f.lbFin ? f.fin : f.lbFin, f.fin < f.lbFin ? f.lbFin : f.fin) - 1) + ' días ' + (f.fin > f.lbFin ? 'después' : 'antes') + ' de la línea base' : 'Igual a la línea base'">{{ fechaMes(f.lbFin) }}</span><span v-else class="lb-vacio" :title="cr.lineas_base.length ? 'Actividad agregada después de la línea base: no tiene Baseline Finish, como en Microsoft Project' : 'Se llena al establecer la línea base'">—</span></span>
                <span class="c-p"><input v-if="ed && !f.t.fase" class="ci" :value="f.predTxt" placeholder="—" title="Número de fila, tipo y días. Ejemplos: 2 · 3CC · 4FF+2 · 5FC-3" @change="e => setPred(f.t, e.target.value, e.target)"><span v-else-if="!f.t.fase" :title="f.predTxt">{{ f.predTxt }}</span></span>
                <span class="c-av r"><template v-if="!f.sum && S.modoAv"><input class="ci r av-in" :class="{ cambio: f.t.id in S.avBorrador }" :value="Math.round(avVista(f) * 100)" title="Escribe el avance acumulado (por ejemplo 45 si ya va en 45 %)" @click.stop @change="e => setAvance(f, e.target.value, e.target)" @keydown.enter="e => e.target.blur()"><span class="av-pc">%</span></template><b v-else-if="f.sum" :title="f.t.fase ? 'Avance del scope según sus actividades' : 'Avance del grupo según sus actividades'">{{ Math.round((f.avance || 0) * 100) }} %</b><span v-else>{{ Math.round(avVista(f) * 100) }} %</span></span>
                <span class="c-b r" :title="f.origen">
                  <template v-if="f.t.fase"><span v-if="!(f.t.asignaciones || []).length" class="sin-pres" @click.stop="S.selTarea = f.t.id; S.panelCot = true">Asignar</span><template v-else><v-icon v-if="Math.abs(f.porRepartir) > f.nHijos + 1" size="15" :color="f.porRepartir < 0 ? 'error' : 'warning'" :title="f.porRepartir < 0 ? 'Las actividades reciben ' + dinero(-f.porRepartir) + ' más que el scope' : 'Faltan ' + dinero(f.porRepartir) + ' por repartir entre las actividades'">mdi-alert-circle</v-icon><v-icon size="15" color="primary" class="clic" :title="ed ? 'Editar el presupuesto de este scope' : 'Ver de dónde sale el presupuesto'" @click.stop="S.selTarea = f.t.id; S.panelCot = true">mdi-pencil-outline</v-icon><b class="monto">{{ dinero(f.presupuesto, r, true) }}</b></template></template>
                  <template v-else-if="f.t.grupo"><b class="monto" title="Suma del presupuesto de las actividades del grupo">{{ f.presupuesto ? dinero(f.presupuesto, r, true) : '—' }}</b></template>
                  <template v-else-if="f.enPaquete"><v-icon size="15" color="primary" class="clic" title="Asignar a esta actividad una parte del presupuesto del scope" @click.stop="S.selTarea = f.t.id; S.panelCot = true">mdi-pencil-outline</v-icon><span v-if="f.presupuesto" class="monto">{{ dinero(f.presupuesto, r, true) }}</span><span v-else-if="ed" class="sin-pres" @click.stop="S.selTarea = f.t.id; S.panelCot = true">Asignar</span><span v-else class="monto">—</span></template>
                  <template v-else-if="f.presupuesto"><v-icon size="15" color="primary" class="clic" :title="ed ? 'Editar el presupuesto' : 'Ver de dónde sale el presupuesto'" @click.stop="S.selTarea = f.t.id; S.panelCot = true">mdi-pencil-outline</v-icon><span class="monto">{{ dinero(f.presupuesto, r, true) }}</span></template><span v-else-if="f.t.duracion !== 0" class="sin-pres" @click.stop="S.selTarea = f.t.id; S.panelCot = true">Asignar</span></span>
                <span class="c-ac r clic" :title="detalleAC(f)" @click.stop="irMOD(f)"><component :is="f.sum ? 'b' : 'span'" class="monto">{{ f.ac ? dinero(f.ac, r, true) : '—' }}</component></span>
              </div>
            </div>
            <div class="sch-div" title="Arrastra para cambiar el ancho de la tabla" @mousedown="arrastrar"></div>
            <div class="sch-der" ref="der" @scroll="sync('der')">
              <div :style="{ width: ancho + 'px', position: 'relative' }">
                <div class="g-cab2">
                  <div class="g-c1"><span v-for="c in cabecera.arriba" :key="c.k" :style="{ left: c.left + 'px', width: c.w + 'px' }">{{ c.t }}</span></div>
                  <div class="g-c2"><span v-for="c in cabecera.abajo" :key="c.k" :class="{ finde: c.finde }" :style="{ left: c.left + 'px', width: c.w + 'px' }">{{ c.t }}</span></div>
                </div>
                <div class="g-cuerpo" :style="[{ height: (filas.length + (ed ? 1 : 0)) * H_FILA + 'px' }, lineas]">
                  <div v-for="(f, k) in filas" :key="'b' + f.t.id">
                    <div v-if="S.selTarea === f.t.id" class="g-selfila" :style="{ top: k * H_FILA + 'px' }"></div>
                    <div v-if="f.ref" class="g-ref" :style="{ left: x(f.ref.inicio) + 'px', width: Math.max(3, x(f.ref.fin) + ESCALA_PX[S.escala] - x(f.ref.inicio)) + 'px', top: (k * H_FILA + 27) + 'px' }" :title="'Línea base versión ' + base.version + ': ' + fecha(f.ref.inicio) + ' → ' + fecha(f.ref.fin)"></div>
                    <template v-if="f.inicio && f.fin">
                      <div v-if="!f.sum && f.t.duracion === 0" class="g-hito" :style="{ left: (x(f.inicio) + ESCALA_PX[S.escala] / 2 - 7) + 'px', top: (k * H_FILA + 10) + 'px' }" :title="f.t.nombre + ': ' + fecha(f.inicio)"></div>
                      <div v-else class="g-bar" :class="f.t.fase ? 'scope' : f.t.grupo ? 'scope grupo' : 'paquete'" :style="[barra(f.inicio, f.fin, k), colorBarra(f.t)]" :title="f.t.nombre + ': ' + fecha(f.inicio) + ' → ' + fecha(f.fin) + ' · avance ' + pct(f.avance, 0)" @click="seleccionar(f)"><i :style="{ width: Math.min(avVista(f), 1) * 100 + '%' }"></i><em v-if="!f.t.fase && S.escala !== 'meses' && avVista(f)">{{ pct(avVista(f), 0) }}</em><b v-if="!f.t.fase && S.modoAv" class="g-tir" :class="{ on: S.arrastreAv && S.arrastreAv.id === f.t.id }" :style="{ left: Math.min(avVista(f), 1) * 100 + '%' }" title="Arrastra para reportar el avance" @mousedown.stop.prevent="arrastrarAv($event, f)" @click.stop></b></div>
                    </template>
                  </div>
                  <svg class="g-flechas" :width="ancho" :height="filas.length * H_FILA"><defs><marker id="punta" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" fill="#78909c"></path></marker></defs><path v-for="a in flechas" :key="a.k" :d="a.d" fill="none" stroke="#78909c" stroke-width="1.2" marker-end="url(#punta)"></path></svg>
                  <div class="g-hoy" :style="{ left: x(hoy()) + 'px' }"></div>
                </div>
              </div>
            </div>
          </div>
          <div v-if="S.panelCot" class="sch-div cot-div" title="Arrastra para hacer más ancho o más angosto el panel" @mousedown="arrastrarCot"></div>
          <panel-cotizacion v-if="S.panelCot"></panel-cotizacion>
        </div>
      <v-dialog v-model="S.dlgDep" max-width="860" scrollable><v-card>
        <div class="hist-tit"><v-btn icon variant="text" density="comfortable" color="primary" @click="S.dlgDep = false"><v-icon>mdi-close</v-icon></v-btn><b>Cómo funciona la columna Predecessors</b></div>
        <v-card-text class="dep-ayuda">
          <p>Una <b>dependencia</b> conecta dos actividades: dice que una no puede <b>empezar</b> o <b>terminar</b> hasta que la otra empiece o termine. La actividad de la que se depende se llama <b>predecesora</b> y la que espera se llama <b>sucesora</b>. La dependencia siempre se escribe en la fila de la sucesora.</p>
          <p>Cuando una actividad tiene dependencias, <b>su fecha de inicio se calcula sola</b> (aparece con el ícono <v-icon size="14">mdi-link-variant</v-icon>). Si la predecesora se mueve o se retrasa, la sucesora se mueve con ella y el Gantt dibuja una flecha roja entre las dos barras.</p>

          <h4>Los cuatro tipos</h4>
          <div class="dep-grid">
            <div class="dep-caja"><b class="dep-t">Fin a comienzo <span class="dep-cod">FC</span></b><div class="dep-uso">La sucesora <b>empieza cuando termina</b> la predecesora. Es el tipo por defecto y el más usado.</div>
              <div class="dep-g"><div class="dep-b a" style="left:12px;width:100px">Planos de taller</div><div class="dep-b b" style="left:120px;width:100px">Aprobación</div><div class="dep-l" style="left:112px;top:16px;width:8px;height:16px;border-top-width:2px;border-right-width:2px"></div><div class="dep-pd" style="left:115px;top:32px"></div></div>
              <div class="dep-esc">Se escribe: <code>2</code> o <code>2FC</code></div><div class="dep-ej">Ejemplo: la aprobación del cliente empieza cuando se entregan los planos de taller (fila 2).</div></div>
            <div class="dep-caja"><b class="dep-t">Comienzo a comienzo <span class="dep-cod">CC</span></b><div class="dep-uso">La sucesora <b>empieza cuando empieza</b> la predecesora (o unos días después). Sirve para trabajos que avanzan en paralelo.</div>
              <div class="dep-g"><div class="dep-b a" style="left:40px;width:160px">Compra de aluminio</div><div class="dep-b b" style="left:70px;width:100px">Tornillería</div><div class="dep-l" style="left:32px;top:16px;width:8px;height:30px;border-top-width:2px;border-left-width:2px"></div><div class="dep-l" style="left:32px;top:45px;width:32px;height:0;border-top-width:2px"></div><div class="dep-pr" style="left:64px;top:42px"></div></div>
              <div class="dep-esc">Se escribe: <code>6CC</code> o <code>6CC+15</code></div><div class="dep-ej">Ejemplo: la tornillería se empieza a comprar 15 días después de que empieza la compra del aluminio (fila 6).</div></div>
            <div class="dep-caja"><b class="dep-t">Fin a fin <span class="dep-cod">FF</span></b><div class="dep-uso">La sucesora <b>termina cuando termina</b> la predecesora (o unos días después). El sistema calcula hacia atrás cuándo debe empezar, por eso necesita la duración.</div>
              <div class="dep-g"><div class="dep-b a" style="left:12px;width:148px">Fabricación</div><div class="dep-b b" style="left:80px;width:95px">Pintura</div><div class="dep-l" style="left:160px;top:16px;width:21px;height:30px;border-top-width:2px;border-right-width:2px"></div><div class="dep-pi" style="left:175px;top:42px"></div></div>
              <div class="dep-esc">Se escribe: <code>9FF</code> o <code>9FF+2</code></div><div class="dep-ej">Ejemplo: la pintura termina dos días después de que termina la fabricación (fila 9).</div></div>
            <div class="dep-caja"><b class="dep-t">Comienzo a fin <span class="dep-cod">CF</span></b><div class="dep-uso">La sucesora <b>termina cuando empieza</b> la predecesora. Se usa muy poco: para algo que tiene que estar listo justo antes de otra cosa.</div>
              <div class="dep-g"><div class="dep-b a" style="left:150px;width:100px">Instalación</div><div class="dep-b b" style="left:30px;width:108px">Andamios listos</div><div class="dep-l" style="left:144px;top:16px;width:6px;height:30px;border-top-width:2px;border-left-width:2px"></div><div class="dep-pi" style="left:138px;top:42px"></div></div>
              <div class="dep-esc">Se escribe: <code>13CF</code></div><div class="dep-ej">Ejemplo: el andamio tiene que quedar listo cuando empieza la instalación (fila 13).</div></div>
          </div>
          <div class="dep-ley"><span><i style="background:#607d8b"></i>Predecesora</span><span><i style="background:#1565c0"></i>Sucesora (la fila donde se escribe)</span><span><i style="background:#c62828;height:2px"></i>Dependencia</span></div>

          <h4>Cómo se escribe</h4>
          <p>En la columna <b>Predecessors</b>, en la fila de la sucesora, se escriben tres partes, sin espacios:</p>
          <div class="dep-partes"><div><code>9</code><span>Número de fila de la predecesora (columna #)</span></div><div><code>FF</code><span>Tipo. Si no lo pones, es fin a comienzo</span></div><div><code>+2</code><span>Días de espera (+) o de adelanto (−). Opcional</span></div></div>
          <table class="dep-tab">
            <tr><th>Escribes</th><th>Qué significa</th></tr>
            <tr><td><code>2</code></td><td>Empieza el día siguiente a que termine la fila 2.</td></tr>
            <tr><td><code>2+5</code></td><td>Empieza 5 días después de que termine la fila 2 (por ejemplo, tiempo de secado o de transporte).</td></tr>
            <tr><td><code>2-3</code></td><td>Empieza 3 días antes de que termine la fila 2, para adelantar trabajo.</td></tr>
            <tr><td><code>3CC</code></td><td>Empieza el mismo día que empieza la fila 3.</td></tr>
            <tr><td><code>3CC+10</code></td><td>Empieza 10 días después de que empiece la fila 3.</td></tr>
            <tr><td><code>5FF</code></td><td>Termina el mismo día que termina la fila 5.</td></tr>
            <tr><td><code>4, 6CC</code></td><td>Depende de las dos. Manda la que obligue a empezar más tarde.</td></tr>
          </table>

          <h4>Reglas</h4>
          <ul>
            <li>Se puede depender de varias actividades: sepáralas con coma o punto y coma.</li>
            <li>Solo se depende de <b>actividades</b>, no de un scope. Una actividad no puede depender de sí misma.</li>
            <li>No se permiten <b>dependencias en círculo</b> (la fila 4 depende de la 5 y la 5 de la 4). Si pasa, el inicio dice <b>En círculo</b> y no deja aprobar la línea base.</li>
            <li>Para poner la fecha de inicio a mano, borra lo que hay en <b>Predecessors</b>.</li>
            <li>Si insertas o borras filas, los números se actualizan solos.</li>
            <li>Los días son <b>días calendario</b> (incluyen fines de semana y festivos).</li>
            <li>También se aceptan minúsculas y los códigos en inglés de Microsoft Project: <code>FS</code> = FC, <code>SS</code> = CC, <code>FF</code> = FF, <code>SF</code> = CF.</li>
          </ul>
        </v-card-text>
      </v-card></v-dialog>
      </template>
    </div>`
  };

  /* ---------- Panel lateral: la cotización como fuente del presupuesto ---------- */
  const PanelCotizacion = {
    setup() {
      const cat = catCot, est = estVisible, ed = esEditable;
      const elegida = computed(() => (est.value ? est.value.tareas.find(t => t.id === S.selTarea) || null : null));
      const fz = computed(() => (est.value ? Cr.fases(est.value) : { padre: new Map(), hijos: new Map() }));
      /* si la actividad está dentro de un scope, su presupuesto es una parte del scope; si no, recibe de la cotización */
      const paquete = computed(() => { const t = elegida.value; if (!t || t.fase || t.grupo) return null; const p = fz.value.padre.get(t.id); return p ? est.value.tareas.find(x => x.id === p) : null; });
      const sel = computed(() => (elegida.value && !paquete.value && !elegida.value.grupo ? elegida.value : null));
      const hermanos = computed(() => (paquete.value ? (fz.value.hijos.get(paquete.value.id) || []).map(id => est.value.tareas.find(x => x.id === id)) : []));
      const porRep = computed(() => (paquete.value ? (Number(paquete.value.presupuesto) || 0) - hermanos.value.reduce((a, h) => a + (Number(h.presupuesto) || 0), 0) : 0));
      const darPct = p => { const rep = { tipo: 'pct', valor: p }, err = errorReparto(elegida.value, rep); if (err) { avisar(err, 'error'); return; } elegida.value.reparto = rep; recalcular(); };
      const darResto = () => { const pq = paquete.value, resto = porRep.value + (Number(elegida.value.presupuesto) || 0); if (!pq.presupuesto || resto <= 0) { avisar('No queda nada por repartir en este scope.'); return; } elegida.value.reparto = { tipo: 'pct', valor: resto / pq.presupuesto * 100 }; recalcular(); };
      const partesIguales = () => { const hs = hermanos.value.filter(h => Number(h.duracion) !== 0); if (!hs.length) return; for (const h of hermanos.value) h.reparto = Number(h.duracion) === 0 ? null : { tipo: 'pct', valor: 100 / hs.length }; recalcular(); };
      const bal = computed(() => (est.value && cat.value ? Cr.balance(cat.value, est.value) : null));
      const puede = computed(() => !!(ed.value && sel.value));
      const asig = (tipo, ref) => (sel.value ? (sel.value.asignaciones || []).find(a => a.tipo === tipo && (ref == null || a.ref === ref)) || null : null);
      const abajo1 = v => Math.floor(v * 10 + 1e-6) / 10;
      /* Pone (o cambia, o quita con 0) un porcentaje para la actividad seleccionada, sin pasarse de lo disponible */
      function poner(tipo, ref, pct) {
        const t = sel.value; if (!t || !ed.value) return;
        if (pct > 0 && tipo === 'total' && (t.asignaciones || []).some(a => a.tipo === 'scope' || a.tipo === 'concepto')) { avisar('Este scope ya tiene asignaciones por scope o concepto. Quítalas primero para usar un % global.'); return; }
        if (pct > 0 && tipo !== 'total' && (t.asignaciones || []).some(a => a.tipo === 'total')) { avisar('Este scope ya tiene un % global del proyecto. Quítalo primero para asignar por scope o concepto.'); return; }
        t.asignaciones = t.asignaciones || [];
        const actual = asig(tipo, ref);
        const b = Cr.balance(cat.value, est.value, { tarea: t.id, asignacion: actual });
        const max = tipo === 'scope' ? b.scopes.get(ref).disponiblePct : tipo === 'total' ? b.disponibleTotalPct : b.libre(ref) * 100;
        const v = Math.min(Number(pct) || 0, max);
        if (v <= 1e-9) { if (actual) t.asignaciones.splice(t.asignaciones.indexOf(actual), 1); if (pct > 0) avisar('No queda presupuesto disponible de eso: ya está asignado a otras actividades.'); }
        else if (v < pct - 0.05) { avisar('Ya hay ' + num(100 - max, 0) + ' % asignado. Solo queda ' + num(max, 0) + ' % disponible.', 'error'); return; }
        else { if (actual) actual.pct = v; else t.asignaciones.push(tipo === 'total' ? { tipo, pct: v } : { tipo, ref, pct: v }); }
        recalcular();
      }
      function ponerValor() {
        const t = sel.value, v = Motor.aNumero(S.valorTxt, true) || 0; if (!t || v <= 0) return;
        const b = Cr.balance(cat.value, est.value), max = b.disponibleTotalPct / 100 * cat.value.total;
        if (v > max + 1) { avisar('Ese valor supera lo que queda disponible del presupuesto aprobado (' + dinero(max) + ').'); return; }
        t.asignaciones = t.asignaciones || []; t.asignaciones.push({ tipo: 'valor', valor: v }); S.valorTxt = ''; recalcular();
      }
      /* Asigna el porcentaje escrito en la fila; si no se escribió nada, asigna todo lo disponible */
      function asignarFila(tipo, ref, clave) {
        const b = bal.value, disp = tipo === 'total' ? b.disponibleTotalPct : tipo === 'scope' ? b.scopes.get(ref).disponiblePct : b.libre(ref) * 100;
        const v = Number(S.pctFila[clave]) || disp; if (!(v > 0)) return;
        poner(tipo, ref, v); delete S.pctFila[clave];
      }
      /* un % global sobre el total del proyecto y las asignaciones por scope o concepto no se mezclan en el mismo scope */
      /* Scope del cronograma en foco (el seleccionado o el de la actividad) y su desglose en la cotización */
      const foco = computed(() => (sel.value && sel.value.fase ? sel.value : paquete.value));
      const detalle = computed(() => {
        const sc = foco.value, c = cat.value; if (!sc || !c) return [];
        const grupos = new Map();
        const grupo = s => { if (!grupos.has(s.id)) grupos.set(s.id, { id: s.id, nombre: s.nombre, partidas: [], valor: 0 }); return grupos.get(s.id); };
        for (const a of sc.asignaciones || []) {
          const f = (Number(a.pct) || 0) / 100;
          if (a.tipo === 'scope') { const s = c.scope.get(a.ref); if (s) for (const p of s.partidas) grupo(s).partidas.push({ ...p, valor: p.valor * f }); }
          else if (a.tipo === 'concepto') { const p = c.partida.get(a.ref); if (p) grupo(c.scope.get(p.scope)).partidas.push({ ...p, valor: p.valor * f }); }
        }
        for (const g of grupos.values()) g.valor = g.partidas.reduce((x, p) => x + p.valor, 0);
        return [...grupos.values()];
      });
      /* % de cada concepto que ya tomaron las otras actividades del scope */
      const usoConcepto = (clave, sinId) => hermanos.value.filter(h => h && h.id !== sinId).reduce((a, h) => {
        const r = h.reparto; if (!r) return a;
        if (r.tipo === 'conceptos') return a + (Number((r.items || {})[clave]) || 0);
        if (r.tipo === 'pct') return a + (Number(r.valor) || 0);
        const base = Number(paquete.value.presupuesto) || 0; return a + (base ? (Number(r.valor) || 0) / base * 100 : 0);
      }, 0);
      const pctConcepto = clave => { const r = elegida.value && elegida.value.reparto; if (!r) return ''; if (r.tipo === 'conceptos') return (r.items || {})[clave] ?? ''; if (r.tipo === 'pct') return Math.round(r.valor * 100) / 100; return ''; };
      const pctTodo = () => { const r = elegida.value && elegida.value.reparto; return r && r.tipo === 'pct' ? Math.round(r.valor * 100) / 100 : ''; };
      const ponerConcepto = (clave, v, el) => {
        const t = elegida.value, txt = String(v).trim(), n = txt === '' ? 0 : Number(txt.replace(',', '.'));
        if (isNaN(n) || n < 0 || n > 100) { avisar('Escribe un porcentaje entre 0 y 100.', 'error'); el.value = pctConcepto(clave); return; }
        const otros = usoConcepto(clave, t.id);
        if (otros + n > 100.0001) { avisar('Ya hay ' + num(otros, 0) + ' % de este concepto asignado. Solo queda ' + num(Math.max(0, 100 - otros), 0) + ' % disponible.', 'error'); el.value = pctConcepto(clave); return; }
        let items = {}; const r = t.reparto;
        if (r && r.tipo === 'conceptos') items = { ...r.items };
        else if (r && r.tipo === 'pct') for (const g of detalle.value) for (const p of g.partidas) items[p.clave] = Number(r.valor) || 0;
        if (n > 0) items[clave] = n; else delete items[clave];
        t.reparto = Object.keys(items).length ? { tipo: 'conceptos', items } : null;
        recalcular();
      };
      const ponerTodo = (v, el) => {
        const txt = String(v).trim();
        if (txt === '') { elegida.value.reparto = null; recalcular(); return; }
        const n = Number(txt.replace(',', '.'));
        if (isNaN(n) || n <= 0 || n > 100) { avisar('Escribe un porcentaje entre 0 y 100.', 'error'); el.value = pctTodo(); return; }
        const rep = { tipo: 'pct', valor: n }, err = errorReparto(elegida.value, rep);
        if (err) { avisar(err, 'error'); el.value = pctTodo(); return; }
        elegida.value.reparto = rep; recalcular();
      };
      const tieneDetalle = computed(() => !!(sel.value && (sel.value.asignaciones || []).some(a => a.tipo === 'scope' || a.tipo === 'concepto')));
      const cambiar = (tipo, ref, v) => {
        /* si el scope de la cotización venía asignado completo, se pasa a conceptos para poder cambiar cada línea */
        const pa = tipo === 'concepto' ? cat.value.partida.get(ref) : null, as = pa ? asig('scope', pa.scope) : null;
        if (as) { const s = cat.value.scope.get(pa.scope); sel.value.asignaciones.splice(sel.value.asignaciones.indexOf(as), 1); for (const p of s.partidas) sel.value.asignaciones.push({ tipo: 'concepto', ref: p.clave, pct: as.pct }); }
        const n = Number(String(v).replace(',', '.')); poner(tipo, ref, n > 0 ? n : 0); };
      const equivScope = s => (sel.value ? (sel.value.asignaciones || []).filter(a => (a.tipo === 'scope' && a.ref === s.id) || (a.tipo === 'concepto' && s.partidas.some(p => p.clave === a.ref))).reduce((x, a) => x + Cr.valorAsignacion(cat.value, a), 0) : 0);
      const quitar = a => { sel.value.asignaciones.splice(sel.value.asignaciones.indexOf(a), 1); recalcular(); };
      const toggleScope = id => { S.cotAbiertos[id] = !S.cotAbiertos[id]; };
      const usoScope = id => (bal.value ? bal.value.scopes.get(id) : { pct: 0 });
      /* Varias líneas seleccionadas reciben el mismo % de una vez */
      const marcadas = reactive({}), lote = reactive({ pct: '' });
      const marcar = (clave, v) => { if (v) marcadas[clave] = true; else delete marcadas[clave]; };
      const nMarcadas = computed(() => Object.keys(marcadas).length);
      const grupoMarcado = ps => ps.length > 0 && ps.every(p => marcadas[p.clave]);
      const marcarGrupo = (ps, v) => { for (const p of ps) marcar(p.clave, v); };
      const limpiarMarcadas = () => { for (const k of Object.keys(marcadas)) delete marcadas[k]; lote.pct = ''; };
      function aplicarMarcadas() {
        const n = Number(String(lote.pct).replace(',', '.'));
        if (String(lote.pct).trim() === '' || isNaN(n) || n < 0 || n > 100) { avisar('Escribe un porcentaje entre 0 y 100.', 'error'); return; }
        for (const k of Object.keys(marcadas)) { if (paquete.value) ponerConcepto(k, String(n), { value: '' }); else cambiar('concepto', k, n); }
        limpiarMarcadas();
      }
      /* escribir el % en una línea marcada lo pone en todas las marcadas */
      function ponerFila(clave, v, el) {
        if (!marcadas[clave] || nMarcadas.value < 2) { if (paquete.value) ponerConcepto(clave, v, el); else cambiar('concepto', clave, v); return; }
        const txt = String(v).trim(), n = txt === '' ? 0 : Number(txt.replace(',', '.'));
        if (isNaN(n) || n < 0 || n > 100) { avisar('Escribe un porcentaje entre 0 y 100.', 'error'); return; }
        for (const k of Object.keys(marcadas)) { if (paquete.value) ponerConcepto(k, String(n), { value: '' }); else cambiar('concepto', k, n); }
      }
      watch(() => S.selTarea, limpiarMarcadas);
      return { cat, est, ed, sel, foco, marcadas, lote, marcar, nMarcadas, grupoMarcado, marcarGrupo, limpiarMarcadas, aplicarMarcadas, ponerFila, detalle, usoConcepto, pctConcepto, pctTodo, ponerConcepto, ponerTodo, asignarFila, tieneDetalle, cambiar, equivScope, elegida, paquete, hermanos, porRep, darPct, darResto, partesIguales, bal, puede, asig, poner, ponerValor, quitar, toggleScope, usoScope, Cr };
    },
    template: `<aside class="cot" :style="{ width: S.anchoCot + 'px' }">
      <div class="cot-tit"><v-icon size="20">mdi-file-document-outline</v-icon><b>Cotización</b><v-spacer></v-spacer><v-icon size="18" class="clic" title="Ocultar" @click="S.panelCot = false">mdi-close</v-icon></div>
      <div class="cot-sel" v-if="paquete">
        <div style="font-weight:600;font-size:15px">{{ elegida.nombre || 'Sin nombre' }}</div>
        <div class="pa-nota">Scope {{ paquete.nombre }}</div>
        <div v-if="!paquete.presupuesto" class="pa-nota" style="color:#8a5a00;margin-top:6px">El scope <b>{{ paquete.nombre }}</b> todavía no tiene presupuesto. Selecciónalo en la tabla y asígnale de la cotización.</div>
        <template v-else>
          <div class="cot-res">
            <div><span>Presupuesto de la actividad</span><b>{{ dinero(elegida.presupuesto, null, true) }}</b></div>
            <div><span>Presupuesto del scope</span><b>{{ dinero(paquete.presupuesto, null, true) }}</b></div>
            <div><span>Asignado del scope</span><b>{{ dinero(paquete.presupuesto - porRep, null, true) }}</b></div>
          </div>
          <div class="cot-res-bar"><i :style="{ width: Math.min(100, Math.max(0, (paquete.presupuesto - porRep) / paquete.presupuesto * 100)) + '%' }"></i></div>
          <div class="pa-nota" style="margin-top:4px">{{ Math.abs(porRep) > hermanos.length + 1 ? (porRep > 0 ? 'Quedan ' + dinero(porRep, null, true) + ' por asignar' : 'Se pasó por ' + dinero(-porRep, null, true)) : 'Todo el scope está asignado' }}</div>
        </template>
      </div>
      <div class="cot-sel cot-form" v-else-if="sel">
        <div class="cf-tit">{{ sel.fase ? 'Scope' : 'Actividad sin scope' }}</div>
        <div class="cf-nom">{{ sel.nombre || 'Sin nombre' }}</div>
        <div class="cf-lbl">Presupuesto asignado</div>
        <div class="cf-val">{{ dinero(sel.presupuesto) }}<span v-if="cat.total" class="pa-nota"> · {{ pct(sel.presupuesto / cat.total, 1) }} del proyecto</span></div>
      </div>
      <div v-else-if="elegida && elegida.grupo" class="cot-sel pa-nota">El grupo <b>{{ elegida.nombre || 'sin nombre' }}</b> suma el presupuesto de sus actividades: <b>{{ dinero(elegida.presupuesto) }}</b>. Para asignar presupuesto, selecciona una de sus actividades.</div>
      <div v-else class="cot-sel pa-nota">Selecciona un <b>scope</b> en la tabla para {{ ed ? 'asignarle presupuesto de la cotización' : 'ver de dónde sale su presupuesto' }}, o una actividad para ver o repartir su parte del scope.</div>
      <template v-if="detalle.length && !puede">
        <div class="ct-tit">Detalle del presupuesto de la cotización</div>
        <div v-if="paquete && ed" class="ct-lote" :class="{ vacio: !nMarcadas }"><b v-if="nMarcadas">{{ nMarcadas }} {{ nMarcadas === 1 ? 'línea seleccionada' : 'líneas seleccionadas' }}</b><span v-else class="pa-nota">Marca las líneas con el cuadrito y escribe el % aquí o en cualquiera de ellas</span><span class="asg"><input class="pct-in mini" type="text" inputmode="decimal" v-model="lote.pct" placeholder="%" :disabled="!nMarcadas" @keydown.enter="aplicarMarcadas"><span>%</span></span><v-btn size="small" color="primary" variant="flat" :disabled="!nMarcadas" @click="aplicarMarcadas">Aplicar</v-btn><v-btn v-if="nMarcadas" size="small" variant="text" @click="limpiarMarcadas">Quitar selección</v-btn></div>
        <div class="ct-wrap"><table class="ct">
          <thead><tr><th>Concepto de la cotización</th><th class="r">Valor</th><th class="r">{{ paquete ? 'Disponible' : '% del scope' }}</th><th v-if="paquete" class="r">Asignar %</th></tr></thead>
          <tbody>
            <template v-for="g in detalle" :key="g.id">
              <tr class="sc"><td><div class="d-flex align-center"><input v-if="paquete && ed" type="checkbox" class="ct-chk" title="Seleccionar todas las líneas" :checked="grupoMarcado(g.partidas)" @change="e => marcarGrupo(g.partidas, e.target.checked)"><div class="ct-nom" :title="g.nombre">{{ g.nombre }}</div></div></td><td class="r"><b>{{ dinero(g.valor, null, true) }}</b></td><td class="r"><b v-if="!paquete">100 %</b></td>
                <td v-if="paquete"></td></tr>
              <tr v-for="p in g.partidas" :key="p.clave" class="cc"><td><div class="d-flex align-center"><input v-if="paquete && ed" type="checkbox" class="ct-chk" :checked="!!marcadas[p.clave]" @change="e => marcar(p.clave, e.target.checked)"><div style="min-width:0"><div class="ct-nom" style="padding-left:14px" :title="p.nombre">{{ p.nombre }}</div><small style="padding-left:14px">{{ Cr.NOMBRE_SECCION[p.seccion] }}</small></div></div></td><td class="r">{{ dinero(p.valor, null, true) }}<small v-if="paquete && pctConcepto(p.clave) !== ''" class="pos">= {{ dinero(p.valor * pctConcepto(p.clave) / 100, null, true) }}</small></td>
                <td class="r"><template v-if="paquete"><span :class="usoConcepto(p.clave) >= 99.999 ? 'neg' : 'pos'" title="Lo que queda sin asignar de esta línea, después de lo que ya tienen todas las actividades del scope, incluida esta">{{ num(Math.max(0, 100 - usoConcepto(p.clave)), 0) }} %</span></template><template v-else>{{ pct(g.valor ? p.valor / g.valor : 0, 1) }}</template></td>
                <td v-if="paquete" class="r"><span v-if="ed" class="asg"><input class="pct-in mini" type="text" inputmode="decimal" :value="pctConcepto(p.clave)" placeholder="%" @change="e => ponerFila(p.clave, e.target.value, e.target)" @keydown.enter="e => e.target.blur()"><span>%</span></span><span v-else>{{ pctConcepto(p.clave) !== '' ? num(pctConcepto(p.clave), 1) + ' %' : '—' }}</span></td></tr>
            </template>
          </tbody></table></div>
        <p v-if="paquete" class="pa-nota" style="margin:8px 2px 0">Asigna a la actividad <b>{{ elegida.nombre || 'sin nombre' }}</b> un % de cada ítem de la cotización. Disponible: lo que queda sin asignar de cada línea, ya restado lo de todas las actividades del scope, incluida esta. Marca varias líneas y escribe el % en cualquiera de ellas: se pone en todas las marcadas.</p>
      </template>
      <template v-else>
      <div class="ct-tit">Detalle del presupuesto de la cotización</div>
      <div v-if="ed && sel && asig('total')" class="ct-aviso">Este scope tiene un % global del proyecto. Para asignar por scope o por concepto, quita primero ese porcentaje.</div>
      <div v-if="puede && !asig(\x27total\x27)" class="ct-lote" :class="{ vacio: !nMarcadas }"><b v-if="nMarcadas">{{ nMarcadas }} {{ nMarcadas === 1 ? 'línea seleccionada' : 'líneas seleccionadas' }}</b><span v-else class="pa-nota">Marca las líneas con el cuadrito y escribe el % aquí o en cualquiera de ellas</span><span class="asg"><input class="pct-in mini" type="text" inputmode="decimal" v-model="lote.pct" placeholder="%" :disabled="!nMarcadas" @keydown.enter="aplicarMarcadas"><span>%</span></span><v-btn size="small" color="primary" variant="flat" :disabled="!nMarcadas" @click="aplicarMarcadas">Aplicar</v-btn><v-btn v-if="nMarcadas" size="small" variant="text" @click="limpiarMarcadas">Quitar selección</v-btn></div>
      <div class="ct-wrap"><table class="ct">
        <thead><tr><th>Scope de la cotización</th><th class="r">% asignado</th><th class="r">Asignar %</th><th class="r">Equivale a</th></tr></thead>
        <tbody>
          <template v-for="s in cat.scopes" :key="s.id">
            <tr class="sc" :class="{ exc: usoScope(s.id).excedido }">
              <td><div class="d-flex align-center"><input v-if="puede && !asig('total')" type="checkbox" class="ct-chk" title="Seleccionar todas las líneas" :checked="grupoMarcado(s.partidas)" @change="e => { marcarGrupo(s.partidas, e.target.checked); if (e.target.checked) S.cotAbiertos[s.id] = true; }"><v-icon size="18" class="clic" @click="toggleScope(s.id)">{{ S.cotAbiertos[s.id] ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon><div class="clic" style="min-width:0" @click="toggleScope(s.id)"><div class="ct-nom" :title="s.nombre">{{ s.nombre }}</div><small>{{ dinero(s.presupuesto, null, true) }}</small></div></div></td>
              <td class="r"><b :class="usoScope(s.id).excedido ? 'neg' : ''">{{ pct(usoScope(s.id).pct, 0) }}</b><small :class="usoScope(s.id).disponiblePct <= 0.0001 ? 'neg' : 'pos'">{{ usoScope(s.id).disponiblePct <= 0.0001 ? 'agotado' : 'disp. ' + num(usoScope(s.id).disponiblePct, 0) + ' %' }}</small></td>
              <td class="r"><span class="pa-nota">{{ asig('scope', s.id) ? num(asig('scope', s.id).pct, 1) + ' %' : '' }}</span></td>
              <td class="r">{{ equivScope(s) ? dinero(equivScope(s), null, true) : '—' }}</td>
            </tr>
            <template v-if="S.cotAbiertos[s.id]">
              <tr v-for="p in s.partidas" :key="p.clave" class="cc" :class="{ lleno: bal.libre(p.clave) <= 1e-6 && !asig('concepto', p.clave) }">
                <td><div class="d-flex align-center" style="padding-left:18px"><input v-if="puede && !asig('total')" type="checkbox" class="ct-chk" :checked="!!marcadas[p.clave]" @change="e => marcar(p.clave, e.target.checked)"><div style="min-width:0"><div class="ct-nom" style="padding-left:24px" :title="p.nombre">{{ p.nombre }}</div><small style="padding-left:24px">{{ Cr.NOMBRE_SECCION[p.seccion] }} · {{ dinero(p.valor, null, true) }}</small></div></div></td>
                <td class="r">{{ pct(Math.min(bal.uso.get(p.clave), 9.99), 0) }}<small :class="bal.libre(p.clave) <= 1e-6 ? 'neg' : 'pos'">{{ bal.libre(p.clave) <= 1e-6 ? 'agotado' : 'disp. ' + num(bal.libre(p.clave) * 100, 0) + ' %' }}</small></td>
                <td class="r"><span v-if="puede && !asig('total')" class="asg"><input class="pct-in mini" type="text" inputmode="decimal" :value="asig('concepto', p.clave) ? Math.round(asig('concepto', p.clave).pct * 10) / 10 : asig('scope', s.id) ? Math.round(asig('scope', s.id).pct * 10) / 10 : ''" :placeholder="num(bal.libre(p.clave) * 100, 0)" @change="e => ponerFila(p.clave, e.target.value, e.target)" @keydown.enter="e => e.target.blur()"><span>%</span></span><span v-else>{{ asig('concepto', p.clave) ? num(asig('concepto', p.clave).pct, 1) + ' %' : '—' }}</span></td>
                <td class="r">{{ asig('concepto', p.clave) ? dinero(Cr.valorAsignacion(cat, asig('concepto', p.clave)), null, true) : '—' }}</td>
              </tr>
            </template>
          </template>
          <tr class="tot"><td>Total del proyecto<small>{{ dinero(cat.total, null, true) }}</small></td><td class="r">{{ pct(bal && bal.pct, 0) }}<small class="pos">disp. {{ num(bal ? bal.disponibleTotalPct : 0, 0) }} %</small></td><td class="r">{{ sel && asig('total') ? num(asig('total').pct, 1) + ' %' : '' }}</td><td class="r">{{ sel ? dinero(sel.presupuesto, null, true) : '' }}</td></tr>
        </tbody></table></div>
      <p class="pa-nota" style="margin:8px 2px 0">% asignado: cuánto de cada scope o concepto ya está repartido entre todos los scopes del cronograma. Asignar %: lo que toma el scope seleccionado de cada concepto; abre el scope de la cotización con la flecha para ver sus conceptos. Marca varias líneas y escribe el % en cualquiera de ellas: se pone en todas las marcadas. Equivale a: su valor en pesos.</p>
      </template>
    </aside>`
  };

  /* ---------- Historial del cronograma (línea de tiempo) y solicitud de cambio ---------- */
  const DialogosHistorial = {
    setup() {
      const cr = CR, r = R;
      const pm = () => ((r.value && r.value.proyecto.pm) || 'Project Manager');
      const nombreTarea = id => { const c = cr.value; const fuentes = [c.trabajo, ...c.lineas_base.map(l => l.estructura)].filter(Boolean); for (const e of fuentes) { const t = e.tareas.find(x => x.id === id); if (t) return t.nombre || 'Actividad sin nombre'; } return 'Actividad'; };
      /* todo lo que le pasó al cronograma, del más antiguo al más reciente */
      const eventos = computed(() => {
        const c = cr.value; if (!c) return [];
        const ev = [{ f: c.creado, o: 0, t: 'Cronograma creado', q: pm(), color: '#1976D2', tipo: 'cambio' }];
        for (const l of c.lineas_base) ev.push({ f: l.fecha, o: 2, t: l.version === 1 ? 'Línea base aprobada' : 'Cambio aprobado · versión ' + l.version, q: l.aprobado_por, d: l.version === 1 ? '' : l.motivo, color: '#36c25b', tipo: 'cambio' });
        for (const s of c.solicitudes) {
          ev.push({ f: s.fecha, o: 1, t: 'Solicitud de cambio ' + s.id, q: s.solicitante, d: s.motivo, color: '#f39c12', tipo: 'cambio' });
          if (s.estado === 'rechazada') ev.push({ f: s.fecha_decision, o: 2, t: 'Solicitud ' + s.id + ' rechazada', q: s.decidido_por, d: s.comentario, color: '#e53935', tipo: 'cambio' });
          if (s.estado === 'pendiente') ev.push({ f: s.fecha, o: 3, t: 'Esperando aprobación', q: s.id, color: '#f6c026', tipo: 'cambio', pendiente: true });
        }
        for (const a of (c.ajustes || [])) {
          const nom = a.tipo === 'eliminado' ? a.nombre || 'sin nombre' : nombreTarea(a.id);
          const val = x => x == null || x === '' ? '—' : a.campo === 'inicio' ? fechaMes(x) : a.campo === 'duracion' ? x + ' días' : x;
          ev.push(a.tipo === 'agregado' ? { f: a.fecha, o: 3, t: a.elemento + ' agregada: ' + nom, q: a.quien, color: '#5c6bc0', tipo: 'cambio' }
            : a.tipo === 'eliminado' ? { f: a.fecha, o: 3, t: a.elemento + ' quitada: ' + nom, q: a.quien, color: '#e57373', tipo: 'cambio' }
            : { f: a.fecha, o: 3, t: 'Ajuste: ' + nom, q: a.quien, d: (CAMPO_AJUSTE[a.campo] || a.campo) + (a.campo === 'origen' ? ' cambiado' : ': ' + val(a.antes) + ' → ' + val(a.despues)), color: '#5c6bc0', tipo: 'cambio' });
        }
        for (const x of c.reportes) ev.push({ f: x.fecha, o: 4, t: 'Avance ' + pct(x.avance, 0) + ' · ' + nombreTarea(x.paquete_id), q: x.reportado_por, d: x.observaciones, color: '#90a4ae', tipo: 'avance' });
        if (c.modo === 'propuesta') ev.push({ f: hoy(), o: 5, t: 'Propuesta de cambio en edición', q: pm(), color: '#9e9e9e', tipo: 'cambio' });
        return ev.filter(e => S.histFiltro === 'todo' || e.tipo === S.histFiltro).sort((a, b) => (a.f < b.f ? -1 : a.f > b.f ? 1 : a.o - b.o));
      });
      /* solicitud: enviar la propuesta o decidir la pendiente */
      const pend = computed(() => Cr.pendiente(cr.value));
      const difs = computed(() => (cr.value && cr.value.modo === 'propuesta' ? Cr.diferencias(Cr.vigente(cr.value).estructura, cr.value.trabajo, catCot.value) : pend.value ? pend.value.cambios : []));
      const val = computed(() => (cr.value && cr.value.modo === 'propuesta' ? Cr.validar(cr.value.trabajo, catCot.value) : { errores: [], avisos: [] }));
      function enviar() { if (accion(() => Cr.enviarSolicitud(cr.value, { solicitante: pm() + ' (Project Manager)', motivo: S.propuesta.motivo, fecha: hoy(), cat: catCot.value }), 'Solicitud enviada para aprobación.')) { S.propuesta.motivo = ''; S.dlgSol.abierto = false; } }
      function decidir(aprobar) {
        const s = pend.value, c = S.dlgSol.comentario || '';
        if (!aprobar && !c.trim()) { avisar('Escribe el motivo del rechazo.', 'error'); return; }
        const x = accion(() => Cr.decidir(cr.value, s.id, aprobar, { quien: 'Gerencia de proyectos', comentario: c, fecha: hoy() }));
        if (x) { avisar(aprobar ? 'Cambio aprobado: se creó la versión ' + x.version_resultante + ' de la línea base.' : 'Solicitud rechazada. La línea base no cambia.'); S.dlgSol.abierto = false; S.dlgSol.comentario = ''; }
      }
      return { cr, eventos, pend, difs, val, enviar, decidir, valorCampo };
    },
    template: `<div>
      <v-dialog v-model="S.dlgHist" max-width="580" scrollable><v-card>
        <div class="hist-tit"><v-btn icon variant="text" density="comfortable" color="primary" @click="S.dlgHist = false"><v-icon>mdi-close</v-icon></v-btn><b>Historial del cronograma</b></div>
        <div class="hist-filtro"><button v-for="o in [['todo', 'Todo'], ['cambio', 'Cronograma y cambios'], ['avance', 'Reportes de avance']]" :key="o[0]" class="pct" :class="{ on: S.histFiltro === o[0] }" @click="S.histFiltro = o[0]">{{ o[1] }}</button></div>
        <v-card-text style="padding:0 24px 16px">
          <div v-if="!eventos.length" class="pa-nota" style="padding:20px 0">Todavía no hay movimientos.</div>
          <div class="tl">
            <div v-for="(e, i) in eventos" :key="i" class="tl-item">
              <span class="tl-dot" :style="{ background: e.color }"></span>
              <div style="min-width:0"><div class="tl-t">{{ e.t }}</div><div class="tl-q">{{ e.q }}</div><div v-if="e.d" class="tl-d">{{ e.d }}</div>
                <a v-if="e.pendiente" href="#" class="tl-a" @click.prevent="S.dlgHist = false; S.dlgSol.abierto = true">Revisar solicitud</a></div>
              <div class="tl-f">{{ fecha(e.f) }}</div>
            </div>
          </div>
        </v-card-text>
      </v-card></v-dialog>

      <v-dialog v-model="S.dlgSol.abierto" max-width="760" scrollable><v-card v-if="cr">
        <div class="pa-modal-tit" style="font-size:21px"><v-icon>mdi-file-edit-outline</v-icon>{{ cr.modo === 'propuesta' ? 'Enviar solicitud de cambio' : 'Solicitud ' + (pend ? pend.id : '') }}</div>
        <v-card-text style="padding-top:14px">
          <template v-if="cr.modo !== 'propuesta' && pend"><div class="pa-nota">Enviada el {{ fecha(pend.fecha) }} por {{ pend.solicitante }}</div><div style="font-size:14.5px;margin:6px 0 10px"><b>Motivo:</b> {{ pend.motivo }}</div></template>
          <p v-if="!difs.length" class="pa-nota">Todavía no hay cambios frente a la línea base. Edita el cronograma y vuelve a abrir esta ventana.</p>
          <table v-else class="pa-table"><thead><tr><th>Elemento</th><th>Campo</th><th>Antes</th><th>Propuesto</th></tr></thead><tbody>
            <template v-for="(c, i) in difs" :key="i"><tr v-for="(x, j) in (c.campos.length ? c.campos : [{ campo: '—', antes: '', despues: '' }])" :key="j"><td v-if="j === 0" :rowspan="Math.max(1, c.campos.length)"><b>{{ c.elemento }} "{{ c.nombre }}"</b> <span class="org" :class="c.tipo === 'agregado' ? 'manual' : c.tipo === 'eliminado' ? 'sin' : 'sugerida'">{{ c.tipo }}</span></td><td>{{ x.campo }}</td><td class="pa-nota">{{ valorCampo(x.k, x.antes) }}</td><td><b>{{ valorCampo(x.k, x.despues) }}</b></td></tr></template>
          </tbody></table>
          <template v-if="cr.modo === 'propuesta'">
            <div v-for="e in val.errores" :key="e" class="neg" style="font-size:13.5px;margin-top:6px"><v-icon size="16" color="error">mdi-close-circle</v-icon> {{ e }}</div>
            <v-textarea v-model="S.propuesta.motivo" label="Motivo del cambio" rows="2" auto-grow variant="outlined" density="compact" style="margin-top:14px"></v-textarea>
          </template>
          <v-textarea v-else-if="pend" v-model="S.dlgSol.comentario" label="Comentario de la decisión (obligatorio para rechazar)" rows="2" auto-grow variant="outlined" density="compact" style="margin-top:14px"></v-textarea>
        </v-card-text>
        <v-card-actions style="padding:10px 20px">
          <v-spacer></v-spacer><v-btn variant="text" @click="S.dlgSol.abierto = false">Cerrar</v-btn>
          <v-btn v-if="cr.modo === 'propuesta'" color="primary" variant="flat" rounded="pill" prepend-icon="mdi-send" :disabled="!difs.length || !S.propuesta.motivo.trim() || val.errores.length > 0" @click="enviar">Enviar para aprobación</v-btn>
          <template v-else-if="pend"><v-btn color="error" variant="outlined" rounded="pill" @click="decidir(false)">Rechazar</v-btn><v-btn color="success" variant="flat" rounded="pill" @click="decidir(true)">Aprobar</v-btn></template>
        </v-card-actions>
      </v-card></v-dialog>
    </div>`
  };

  /* ---------- Ventanas pequeñas: línea base y confirmar ---------- */
  const DialogosCrono = {
    setup() {
      const r = R;
      const val = computed(() => (S.dlgLB.abierto && CR.value && CR.value.trabajo ? Cr.validar(CR.value.trabajo, catCot.value) : { errores: [], avisos: [] }));
      const establecer = () => { if (accion(() => Cr.establecerLineaBase(CR.value, S.dlgLB.quien, hoy(), catCot.value), 'Línea base versión 1 establecida. Ya se pueden reportar avances.')) S.dlgLB.abierto = false; };
      const si = () => { const f = S.conf.si; S.conf.abierto = false; if (f) accion(f); };
      return { val, establecer, si, r };
    },
    template: `<div>
      <v-dialog v-model="S.dlgLB.abierto" max-width="760" scrollable><v-card>
        <div class="pa-modal-tit" style="font-size:22px"><v-icon>mdi-flag-checkered</v-icon>Establecer la línea base</div>
        <v-card-text style="padding-top:14px">
          <p style="margin-top:0;font-size:14px;line-height:1.5">La línea base congela las actividades, sus fechas, duraciones, predecesoras y presupuesto. Desde ese momento los indicadores se miden contra ella, y cualquier cambio necesita una solicitud aprobada que crea una versión nueva.</p>
          <div v-for="e in val.errores" :key="e" class="neg" style="font-size:13.5px;margin:3px 0"><v-icon size="16" color="error">mdi-close-circle</v-icon> {{ e }}</div>
          <div v-for="a in val.avisos" :key="a" style="font-size:13.5px;margin:3px 0;color:#8a5a00"><v-icon size="16" color="warning">mdi-alert</v-icon> {{ a }}</div>
          <div v-if="!val.errores.length && !val.avisos.length" class="pos" style="font-size:13.5px"><v-icon size="16" color="success">mdi-check-circle</v-icon> Todo listo: todas las actividades tienen fechas, responsable y presupuesto, y está asignado todo el presupuesto aprobado.</div>
          <v-text-field v-model="S.dlgLB.quien" label="Aprobada por" variant="outlined" density="compact" style="margin-top:14px;max-width:420px"></v-text-field>
        </v-card-text>
        <v-card-actions><span class="pa-nota" v-if="val.errores.length">Corrige los errores para continuar.</span><v-spacer></v-spacer><v-btn variant="text" @click="S.dlgLB.abierto = false">Cancelar</v-btn><v-btn color="primary" variant="flat" rounded="pill" :disabled="val.errores.length > 0" @click="establecer">Aprobar línea base</v-btn></v-card-actions>
      </v-card></v-dialog>
      <v-dialog v-model="S.errorDlg.abierto" max-width="480"><v-card>
        <div class="pa-modal-tit" style="font-size:20px;color:#c62828"><v-icon color="error">mdi-alert-circle</v-icon>No es posible</div>
        <v-card-text style="padding-top:14px;font-size:14.5px;line-height:1.5">{{ S.errorDlg.texto }}</v-card-text>
        <v-card-actions><v-spacer></v-spacer><v-btn color="primary" variant="flat" rounded="pill" @click="S.errorDlg.abierto = false">Entendido</v-btn></v-card-actions>
      </v-card></v-dialog>
      <v-dialog v-model="S.conf.abierto" max-width="480"><v-card>
        <div class="pa-modal-tit" style="font-size:20px">{{ S.conf.titulo }}</div>
        <v-card-text style="padding-top:14px;font-size:14.5px">{{ S.conf.texto }}</v-card-text>
        <v-card-actions><v-spacer></v-spacer><v-btn variant="text" @click="S.conf.abierto = false">Cancelar</v-btn><v-btn color="error" variant="flat" rounded="pill" @click="si">Sí, continuar</v-btn></v-card-actions>
      </v-card></v-dialog>
    </div>`
  };

  /* ---------- SEGUIMIENTO como en Microsoft Project: tabla de seguimiento + ventana Actualizar tareas ----------
     Cada cambio guarda el estado de la actividad en la fecha de estado (hoy). Reglas de Project:
     % > 0 sin comienzo real → comienzo real = comienzo programado; 100 % sin fin real → fin real = comienzo real + duración;
     fin real → 100 %; duración real → % = duración real ÷ duración; el scope se calcula por duración. */
  function estadoSeg(id) {
    const c = CR.value, t = Cr.dia(hoy()), u = c ? Cr.estadoEn(c, id, t) : null, re = c ? Cr.realesEn(c, id, t) : { inicio: null, fin: null };
    return { avance: u ? u.avance : 0, inicio: re.inicio, fin: re.fin, ultimo: u };
  }
  function guardarSeg(t, av, ini, fin, extra) {
    const c = CR.value; if (!c) return false;
    if (ini && fin && fin < ini) { avisar('El fin real no puede ser anterior al comienzo real.', 'error'); return false; }
    const f = hoy(), ult = Cr.reportesDe(c, t.id).slice(-1)[0], quien = (R.value && R.value.proyecto.pm) || '';
    const datos = { avance: Math.round(av * 10000) / 10000, inicio_real: av > 0 ? ini || null : null, fin_real: av >= 1 ? fin || null : null };
    if (ult && ult.fecha === f) { Object.assign(ult, datos); if (extra) { if (extra.obs != null) ult.observaciones = extra.obs; if (extra.evid && extra.evid.length) ult.evidencias = extra.evid; } }
    else Cr.agregarReporte(c, { paquete_id: t.id, fecha: f, costo_periodo: 0, observaciones: (extra && extra.obs) || '', evidencias: (extra && extra.evid) || [], reportado_por: quien, ...datos });
    return true;
  }
  function normalizarSeg(t, av, ini, fin, prog) {
    const d = t.duracion === '' || t.duracion == null ? null : Number(t.duracion), p = prog || {};
    av = Math.min(1, Math.max(0, av));
    if (fin) av = 1;
    const e = Cr.visible(CR.value);
    if (av > 0 && !ini) ini = p.inicio || (fin && d ? Cr.sumarSegun(e, fin, -Math.max(0, d - 1)) : hoy());
    if (av >= 1 && !fin) fin = ini && d != null ? Cr.sumarSegun(e, ini, Math.max(0, d - 1)) : p.fin || hoy();
    if (av <= 0) { ini = null; fin = null; }
    if (av < 1) fin = null;
    return { av, ini, fin };
  }
  const Seguimiento = {
    setup() {
      const cr = CR, r = R;
      const est = computed(() => Cr.visible(cr.value));
      const prog = computed(() => (est.value ? Cr.programar(est.value) : new Map()));
      const fzs = computed(() => (est.value ? Cr.fases(est.value) : { padre: new Map(), hijos: new Map() }));
      const corte = computed(() => Cr.dia(hoy()));
      const dur = t => (t.duracion === '' || t.duracion == null ? null : Number(t.duracion));
      const filas = computed(() => {
        const e = est.value; if (!e) return [];
        const out = [], porId = new Map();
        e.tareas.forEach((t, i) => {
          const pad = fzs.value.padre.get(t.id), p = prog.value.get(t.id) || {};
          if (t.fase) { out.push({ t, n: i + 1, fase: true, inicio: p.inicio, fin: p.fin }); porId.set(t.id, out[out.length - 1]); return; }
          const s = estadoSeg(t.id), d = dur(t), actDur = d != null ? Math.round(d * s.avance * 10) / 10 : null;
          const plan = p.inicio && p.fin ? Cr.fraccionPlan({ inicio: p.inicio, fin: p.fin }, corte.value) : 0;
          out.push({ t, n: i + 1, fase: false, padre: pad, inicio: p.inicio, fin: p.fin, dur: d, avance: s.avance, plan, iniReal: s.inicio, finReal: s.fin, actDur, remDur: d != null ? Math.round((d - actDur) * 10) / 10 : null, ultimo: s.ultimo });
        });
        for (const f of out) if (f.fase) {
          const hs = out.filter(x => x.padre === f.t.id), dd = hs.filter(h => h.dur > 0), sd = dd.reduce((a, h) => a + h.dur, 0);
          f.hijos = hs.length; f.dur = f.inicio && f.fin ? Cr.duracionSegun(est.value, f.inicio, f.fin) : null;
          f.avance = sd ? dd.reduce((a, h) => a + h.dur * h.avance, 0) / sd : 0;
          f.plan = sd ? dd.reduce((a, h) => a + h.dur * h.plan, 0) / sd : 0;
          const ir = hs.map(h => h.iniReal).filter(Boolean).sort(); f.iniReal = ir[0] || null;
          f.finReal = hs.length && hs.every(h => h.finReal) ? hs.map(h => h.finReal).sort().slice(-1)[0] : null;
          f.actDur = f.dur != null ? Math.round(f.dur * f.avance * 10) / 10 : null; f.remDur = f.dur != null ? Math.round((f.dur - f.actDur) * 10) / 10 : null;
        }
        return out.filter(f => f.fase || !f.padre || S.segScopes[f.padre] !== false);
      });
      const abierto = id => S.segScopes[id] !== false;
      const alternar = id => { S.segScopes[id] = !abierto(id); };
      const todos = v => { for (const f of filas.value) if (f.fase) S.segScopes[f.t.id] = v; };
      const seleccionadas = computed(() => filas.value.filter(f => !f.fase && S.segSel[f.t.id]));
      const marcar = (f, v) => { if (f.fase) { for (const x of est.value.tareas) if (fzs.value.padre.get(x.id) === f.t.id) S.segSel[x.id] = v; } else S.segSel[f.t.id] = v; };
      const marcado = f => (f.fase ? f.hijos > 0 && est.value.tareas.filter(x => fzs.value.padre.get(x.id) === f.t.id).every(x => S.segSel[x.id]) : !!S.segSel[f.t.id]);
      const aplicar = (f, av, ini, fin) => { const n = normalizarSeg(f.t, av, ini, fin, prog.value.get(f.t.id)); return guardarSeg(f.t, n.av, n.ini, n.fin); };
      const setPct = (f, v, el) => {
        const n = Number(String(v).replace(',', '.').replace('%', '').trim());
        if (String(v).trim() === '' || isNaN(n) || n < 0 || n > 100) { avisar('El % completado va de 0 a 100.', 'error'); el.value = Math.round(f.avance * 100); return; }
        aplicar(f, n / 100, f.iniReal, n >= 100 ? f.finReal : null);
      };
      const setIni = (f, v) => { aplicar(f, v && !f.avance ? 0.0001 : f.avance, v, f.finReal); };
      const setFin = (f, v) => { aplicar(f, v ? 1 : Math.min(f.avance, 0.99), f.iniReal, v); };
      const setActDur = (f, v, el) => {
        const n = Number(String(v).replace(',', '.').trim());
        if (!f.dur) { avisar('La actividad no tiene duración.', 'error'); el.value = f.actDur ?? ''; return; }
        if (isNaN(n) || n < 0) { avisar('Escribe la duración real en días.', 'error'); el.value = f.actDur ?? ''; return; }
        aplicar(f, n / f.dur, f.iniReal, null);
      };
      const rapido = p => {
        if (!seleccionadas.value.length) { avisar('Marca primero una o varias actividades en la tabla.', 'error'); return; }
        for (const f of seleccionadas.value) aplicar(f, p === 'plan' ? f.plan : p / 100, f.iniReal, null);
        avisar(seleccionadas.value.length === 1 ? 'Se actualizó 1 actividad.' : 'Se actualizaron ' + seleccionadas.value.length + ' actividades.');
      };
      const abrirDialogo = f => Object.assign(S.dlgRep, { abierto: true, t: f.t, f, avance: Math.round(f.avance * 100), actDur: f.actDur ?? '', inicio: f.iniReal, fin: f.finReal, obs: '', evid: [] });
      const actualizarSel = () => { if (seleccionadas.value.length !== 1) { avisar('Marca una sola actividad para abrir Actualizar tareas.', 'error'); return; } abrirDialogo(seleccionadas.value[0]); };
      const p0 = v => Math.round((v || 0) * 100) + ' %';
      return { cr, r, filas, abierto, alternar, todos, seleccionadas, marcar, marcado, setPct, setIni, setFin, setActDur, rapido, abrirDialogo, actualizarSel, p0, hoy };
    },
    template: `<div>
      <div class="pa-toolbar seg-barra">
        <span class="seg-estado"><v-icon size="18">mdi-calendar-check</v-icon>Fecha de estado: <b>{{ fecha(hoy()) }}</b></span>
        <span class="seg-sep"></span>
        <span class="pa-nota">{{ seleccionadas.length ? seleccionadas.length + (seleccionadas.length === 1 ? ' actividad marcada' : ' actividades marcadas') : 'Marca actividades para actualizar' }}</span>
        <button v-for="p in [0, 25, 50, 75, 100]" :key="p" class="seg-btn" :title="'Poner ' + p + ' % completado'" @click="rapido(p)">{{ p }} %</button>
        <button class="seg-btn" title="Poner el avance que debería llevar a la fecha de estado" @click="rapido('plan')"><v-icon size="15">mdi-check-circle-outline</v-icon> Marcar a tiempo</button>
        <v-btn size="small" color="primary" rounded="pill" variant="outlined" prepend-icon="mdi-calendar-edit" @click="actualizarSel">Actualizar tareas</v-btn>
      </div>
      <div class="pa-tw"><table class="pa-table seg-tab seg-p">
        <thead><tr><th style="width:34px"></th><th style="width:34px">#</th><th><span class="g-exp"><v-icon size="16" class="clic" title="Expandir todo" @click="todos(true)">mdi-chevron-down</v-icon><v-icon size="16" class="clic" title="Contraer todo" @click="todos(false)">mdi-chevron-up</v-icon></span>Scope / Activity</th>
          <th class="r" title="Duración en días">Duration</th><th title="Comienzo programado">Start</th><th title="Fin programado">Finish</th><th class="r" title="% completado">% Complete</th><th class="r" title="Duración restante (días)">Rem. Dur.</th><th title="Último cambio de avance">Last Update</th><th style="width:40px"></th></tr></thead>
        <tbody>
          <tr v-for="f in filas" :key="f.t.id" :class="{ grupo: f.fase, sel: !f.fase && S.segSel[f.t.id] }">
            <td class="c"><input type="checkbox" :checked="marcado(f)" @change="e => marcar(f, e.target.checked)"></td>
            <td class="pa-nota">{{ f.n }}</td>
            <td :style="{ paddingLeft: f.fase ? '6px' : '30px' }"><v-icon v-if="f.fase" size="17" class="clic" @click="alternar(f.t.id)">{{ abierto(f.t.id) ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon><b v-if="f.fase">{{ f.t.nombre || 'Scope sin nombre' }}</b><span v-else>{{ f.t.nombre || 'Actividad sin nombre' }}</span></td>
            <td class="r">{{ f.dur ?? '—' }}</td><td>{{ fecha(f.inicio) }}</td><td>{{ fecha(f.fin) }}</td>
            <td class="r"><div class="seg-pc"><input v-if="!f.fase" class="seg-in r" :value="Math.round(f.avance * 100)" @change="e => setPct(f, e.target.value, e.target)" @keydown.enter="e => e.target.blur()"><b v-else>{{ p0(f.avance) }}</b><span v-if="!f.fase">%</span></div><div class="seg-bar" :title="'Planeado a la fecha de estado: ' + p0(f.plan)"><i :style="{ width: Math.min(100, f.avance * 100) + '%' }"></i><em :style="{ left: Math.min(100, f.plan * 100) + '%' }"></em></div></td>
            <td class="r">{{ f.remDur ?? '—' }}</td>
            <td class="pa-nota">{{ !f.fase && f.ultimo ? fecha(f.ultimo.fecha) : '' }}</td>
            <td class="c"><v-icon v-if="!f.fase" size="18" class="clic" color="primary" title="Actualizar tareas" @click="abrirDialogo(f)">mdi-calendar-edit</v-icon></td>
          </tr>
          <tr v-if="!filas.length"><td colspan="10" class="pa-nota">Todavía no hay actividades. Agrégalas en el Diagrama de Gantt.</td></tr>
        </tbody></table></div>
      <p class="pa-nota" style="margin-top:10px">Como en Microsoft Project: escribe el % completado de cada actividad o usa los botones de arriba. Las fechas reales se registran solas (y se pueden ajustar en Actualizar tareas, con el ícono del calendario). El scope se calcula por duración. La barra azul es el avance y la marca naranja lo planeado a la fecha de estado. El costo real sale de las compras (pestaña Purchases).</p>
    </div>`
  };

  /* ---------- Ventana Actualizar tareas (como en Microsoft Project) ---------- */
  const DialogoReporte = {
    setup() {
      const d = S.dlgRep;
      const dur = computed(() => (d.t && d.t.duracion !== '' && d.t.duracion != null ? Number(d.t.duracion) : null));
      const restante = computed(() => (dur.value != null ? Math.max(0, Math.round((dur.value - dur.value * (Number(d.avance) || 0) / 100) * 10) / 10) : '—'));
      const historia = computed(() => (d.t && CR.value ? Cr.reportesDe(CR.value, d.t.id).slice().reverse() : []));
      const cambioPct = v => { d.avance = v; if (dur.value != null) d.actDur = Math.round(dur.value * v / 100 * 10) / 10; if (Number(v) < 100) d.fin = null; };
      const cambioActDur = v => { d.actDur = v; const n = Number(String(v).replace(',', '.')); if (dur.value && !isNaN(n)) d.avance = Math.min(100, Math.round(n / dur.value * 1000) / 10); if (Number(d.avance) < 100) d.fin = null; };
      const errores = computed(() => { const e = []; const n = Number(d.avance); if (isNaN(n) || n < 0 || n > 100) e.push('El % completado va de 0 a 100.'); if (d.inicio && d.fin && d.fin < d.inicio) e.push('El fin real es anterior al comienzo real.'); return e; });
      const archivos = fs => { d.evid = (Array.isArray(fs) ? fs : fs ? [fs] : []).map(f => ({ nombre: f.name, tamano: f.size })); };
      const borrar = rep => confirmar('Borrar actualización', '¿Borrar la actualización del ' + fecha(rep.fecha) + '?', () => Cr.borrarReporte(CR.value, rep.id));
      function guardar() {
        if (errores.value.length) return;
        const prog = Cr.programar(Cr.visible(CR.value)).get(d.t.id);
        const n = normalizarSeg(d.t, Number(d.avance) / 100, d.inicio, d.fin, prog);
        if (guardarSeg(d.t, n.av, n.ini, n.fin, { obs: String(d.obs || '').trim(), evid: d.evid })) { d.abierto = false; avisar('Actividad actualizada.'); }
      }
      return { d, dur, restante, historia, cambioPct, cambioActDur, errores, archivos, borrar, guardar };
    },
    template: `<v-dialog v-model="d.abierto" max-width="760" scrollable>
      <v-card v-if="d.t">
        <div class="pa-modal-tit" style="font-size:22px"><v-icon>mdi-calendar-edit</v-icon>Actualizar tareas<v-spacer></v-spacer><v-btn icon variant="text" @click="d.abierto = false"><v-icon>mdi-close</v-icon></v-btn></div>
        <v-card-text style="padding-top:14px">
          <div class="rep-datos"><div><span class="rep-k">Nombre:</span><span><b>{{ d.t.nombre || 'Sin nombre' }}</b></span></div><div><span class="rep-k">Duración:</span><span>{{ dur ?? '—' }} días</span></div></div>
          <div class="pa-grid2" style="margin-top:16px">
            <v-text-field :model-value="d.avance" @update:model-value="cambioPct" type="number" min="0" max="100" label="% completado" suffix="%" variant="outlined" density="compact" hide-details></v-text-field>
          </div>
          <div class="d-flex ga-1 flex-wrap" style="margin-top:10px"><button v-for="p in [0, 25, 50, 75, 100]" :key="p" class="seg-btn" @click="cambioPct(p)">{{ p }} %</button></div>
          <v-textarea v-model="d.obs" label="Notas" rows="2" auto-grow variant="outlined" density="compact" style="margin-top:16px"></v-textarea>
          <v-file-input label="Evidencias (opcional)" multiple chips variant="outlined" density="compact" prepend-icon="mdi-paperclip" hide-details @update:model-value="archivos"></v-file-input>
          <div class="ct-tit" style="margin:18px 0 6px">Historial de actualizaciones</div>
          <table class="pa-table"><thead><tr><th>Fecha</th><th class="r">% completado</th><th>Comienzo real</th><th>Fin real</th><th>Notas</th><th></th></tr></thead><tbody>
            <tr v-for="h in historia" :key="h.id"><td>{{ fecha(h.fecha) }}<div class="pa-nota">{{ h.reportado_por }}</div></td><td class="r">{{ pct(h.avance, 0) }}</td><td>{{ h.inicio_real ? fecha(h.inicio_real) : '—' }}</td><td>{{ h.fin_real ? fecha(h.fin_real) : '—' }}</td><td style="max-width:220px">{{ h.observaciones }}<div v-for="e in h.evidencias" :key="e.nombre" class="pa-nota"><v-icon size="14">mdi-paperclip</v-icon> {{ e.nombre }}</div></td><td><v-icon size="17" class="clic" title="Borrar" @click="borrar(h)">mdi-delete-outline</v-icon></td></tr>
            <tr v-if="!historia.length"><td colspan="6" class="pa-nota">Todavía no hay actualizaciones.</td></tr>
          </tbody></table>
        </v-card-text>
        <v-card-actions style="padding:12px 20px"><span v-if="errores.length" class="pa-nota neg">{{ errores[0] }}</span><v-spacer></v-spacer><v-btn variant="text" @click="d.abierto = false">Cancelar</v-btn><v-btn color="primary" variant="flat" rounded="pill" :disabled="errores.length > 0" @click="guardar">Aceptar</v-btn></v-card-actions>
      </v-card>
    </v-dialog>`
  };

  /* ---------- Ventana: reportar avance de todo un scope en una sola tabla ----------
     Cada fila es una actividad. Solo se guardan las filas que cambiaron; el avance del scope sale de sus actividades. */
  const DialogoReporteScope = {
    setup() {
      const d = S.dlgRepScope, r = R;
      const costo = f => Motor.aNumero(f.costoTxt, true) || 0;
      const av = f => Number(f.avance);
      const cambio = f => av(f) !== f.antes || costo(f) !== 0 || !!String(f.obs || '').trim() || f.evid.length > 0 || f.inicioReal !== f.p.reales.inicio || (av(f) >= 100 && f.finReal !== f.p.reales.fin);
      const error = f => {
        if (!cambio(f)) return null;
        if (f.avance === '' || !(av(f) >= 0 && av(f) <= 100)) return 'El avance va de 0 a 100 %';
        if (costo(f) < 0) return 'El costo no puede ser negativo';
        if (av(f) > 0 && !f.inicioReal) return 'Falta el inicio real';
        if (av(f) >= 100 && !f.finReal) return 'Falta el fin real';
        if (av(f) >= 100 && f.finReal < f.inicioReal) return 'El fin es anterior al inicio';
        return null;
      };
      const cambiadas = computed(() => d.filas.filter(cambio));
      const malas = computed(() => cambiadas.value.filter(f => error(f)));
      const quien = computed(() => (r.value && r.value.proyecto.pm) || '');
      const avanceScope = computed(() => { const b = d.filas.reduce((a, f) => a + f.p.bac, 0); return b ? d.filas.reduce((a, f) => a + f.p.bac * (Math.min(100, Math.max(0, av(f) || 0)) / 100), 0) / b : null; });
      const costoScope = computed(() => d.filas.reduce((a, f) => a + costo(f), 0));
      const archivos = (f, ev) => { f.evid = [...ev.target.files].map(x => ({ nombre: x.name, tamano: x.size })); };
      function guardar() {
        if (!cambiadas.value.length || malas.value.length) return;
        const n = cambiadas.value.length;
        if (accion(() => { for (const f of [...cambiadas.value]) Cr.agregarReporte(CR.value, { paquete_id: f.p.id, fecha: hoy(), avance: av(f) / 100, costo_periodo: costo(f), observaciones: String(f.obs || '').trim(), evidencias: f.evid, reportado_por: quien.value, inicio_real: f.inicioReal, fin_real: av(f) >= 100 ? f.finReal : null }); return true; }, n === 1 ? 'Se guardó 1 reporte.' : 'Se guardaron ' + n + ' reportes.')) d.abierto = false;
      }
      return { d, cambio, error, cambiadas, malas, quien, avanceScope, costoScope, archivos, guardar, hoy };
    },
    template: `<v-dialog v-model="d.abierto" max-width="1280" scrollable>
      <v-card v-if="d.scope">
        <div class="pa-modal-tit" style="font-size:22px"><v-icon>mdi-clipboard-list-outline</v-icon>Reportar avance del scope<v-spacer></v-spacer><v-btn icon variant="text" @click="d.abierto = false"><v-icon>mdi-close</v-icon></v-btn></div>
        <v-card-text style="padding-top:14px">
          <div style="font-size:15px;margin-bottom:8px"><b>{{ d.scope.nombre }}</b></div>
          <div class="rep-datos" style="margin-bottom:14px"><div><span class="rep-k">Fecha de reporte:</span><span>{{ hoy().split('-').reverse().join('/') }}</span></div><div><span class="rep-k">Reportado por:</span><span>{{ quien || '—' }}</span></div></div>
          <div class="pa-tw"><table class="pa-table rep-scope">
            <thead><tr><th>Actividad</th><th class="r">Avance actual</th><th class="r">Avance nuevo</th><th>Inicio real</th><th>Fin real</th><th class="r">Costo real del progreso</th><th>Observaciones</th><th class="c">Evidencias</th></tr></thead>
            <tbody>
              <tr v-for="f in d.filas" :key="f.p.id" :class="{ cambiada: cambio(f) }">
                <td><b style="font-weight:500">{{ f.p.nombre || 'Sin nombre' }}</b><div v-if="error(f)" class="neg" style="font-size:12px">{{ error(f) }}</div></td>
                <td class="r">{{ f.antes }} %</td>
                <td class="r" style="white-space:nowrap"><input class="rs-in r" style="width:60px" type="text" inputmode="decimal" :aria-label="'Avance nuevo de ' + f.p.nombre" :value="f.avance" @input="e => { const t = e.target.value.replace(',', '.').trim(); f.avance = t === '' || isNaN(Number(t)) ? '' : Number(t); }"> %</td>
                <td><campo-fecha compacto v-model="f.inicioReal" :max="hoy()"></campo-fecha></td>
                <td><campo-fecha v-if="Number(f.avance) >= 100" compacto v-model="f.finReal" :max="hoy()"></campo-fecha><span v-else class="pa-nota">—</span></td>
                <td class="r"><input class="rs-in r" style="width:130px" type="text" inputmode="numeric" placeholder="0" :aria-label="'Costo real de ' + f.p.nombre" v-model="f.costoTxt"></td>
                <td style="min-width:200px"><input class="rs-in" style="width:100%" type="text" placeholder="Observaciones" :aria-label="'Observaciones de ' + f.p.nombre" v-model="f.obs"></td>
                <td class="c"><label class="rs-clip" :title="f.evid.length ? f.evid.map(x => x.nombre).join(', ') : 'Adjuntar evidencias'"><v-icon size="19" :color="f.evid.length ? 'primary' : 'grey-darken-1'">mdi-paperclip</v-icon><span v-if="f.evid.length">{{ f.evid.length }}</span><input type="file" multiple @change="e => archivos(f, e)"></label></td>
              </tr>
              <tr class="tot"><td>Total del scope</td><td class="r">{{ pct(d.scope.avance, 0) }}</td><td class="r">{{ pct(avanceScope, 0) }}</td><td></td><td></td><td class="r">{{ dinero(costoScope) }}</td><td></td><td></td></tr>
            </tbody></table></div>
        </v-card-text>
        <v-card-actions style="padding:12px 20px"><span class="pa-nota" :class="{ neg: malas.length }">{{ malas.length ? (malas.length === 1 ? 'Hay 1 actividad por corregir' : 'Hay ' + malas.length + ' actividades por corregir') : cambiadas.length === 1 ? '1 actividad con cambios' : cambiadas.length + ' actividades con cambios' }}</span><v-spacer></v-spacer><v-btn variant="text" @click="d.abierto = false">Cancelar</v-btn><v-btn color="primary" variant="flat" rounded="pill" :disabled="!cambiadas.length || malas.length > 0" @click="guardar">Guardar reportes</v-btn></v-card-actions>
      </v-card>
    </v-dialog>`
  };

  /* ---------- INDICADORES DE VALOR GANADO ---------- */
  const ValorGanado = {
    setup() {
      const cr = CR, r = R, ev = evalCrono, v = versionComp;
      const T = computed(() => ev.value && ev.value.total);
      const versiones = computed(() => (cr.value ? cr.value.lineas_base.map(l => ({ value: l.version, title: 'Versión ' + l.version + (l.version === 1 ? ' (original)' : '') + (l === Cr.vigente(cr.value) ? ' · vigente' : '') + ' · ' + fecha(l.fecha) })) : []));
      const inicio = computed(() => (cr.value && cr.value.lineas_base.length ? Cr.totales(cr.value.lineas_base[0].estructura).inicio : null));
      const fechas = computed(() => (inicio.value ? Cr.cierresDeMes(inicio.value, hoy()).reverse().map(f => ({ value: f, title: f === hoy() ? fecha(f) + ' (fecha de corte)' : fecha(f) + ' (cierre de mes)' })) : []));
      const curva = computed(() => {
        if (!v.value) return {};
        const orig = cr.value.lineas_base[0], extra = v.value.version !== 1 ? [orig.estructura] : [];
        const pts = Cr.curva(cr.value, v.value.estructura, ctx.value.cfg, fechaEval.value, extra);
        const s = k => pts.filter(p => p[k] != null).map(p => [p.fecha, enMoneda(p[k])]);
        const series = [{ name: 'Valor planeado', type: 'line', showSymbol: false, data: s('pv'), lineStyle: { width: 2 } }, { name: 'Valor ganado', type: 'line', showSymbol: false, data: s('ev'), lineStyle: { width: 3 } }, { name: 'Costo real', type: 'line', showSymbol: false, data: s('ac'), lineStyle: { width: 3 } }];
        if (extra.length) series.push({ name: 'Valor planeado original (versión 1)', type: 'line', showSymbol: false, data: s('pv0'), lineStyle: { width: 2, type: 'dashed' } });
        return { color: ['#9e9e9e', '#1976D2', '#f57c00', '#7e57c2'], grid: { left: 70, right: 30, top: 44, bottom: 30 }, legend: { top: 0, left: 0, textStyle: { color: '#444' } }, tooltip: { trigger: 'axis', ...tooltip, valueFormatter: x => num(x, 0) + (S.moneda === 'USD' ? ' $' : ' COP') }, xAxis: ejeTiempo,
          yAxis: { type: 'value', axisLabel: { color: '#777', formatter: x => S.moneda === 'USD' ? num(x / 1e3, 0) + ' K' : num(x / 1e6, 0) + ' M' }, splitLine: { lineStyle: { color: '#eee' } } }, series,
          markLine: undefined };
      });
      const porVersion = computed(() => (cr.value ? cr.value.lineas_base.map(l => ({ l, t: Cr.evaluar(cr.value, l.estructura, fechaEval.value, ctx.value.cfg, comprasDe(S.pid), costoMOD(S.pid, Cr.dia(fechaEval.value), true)).total })) : []));
      const historico = computed(() => (v.value && inicio.value ? Cr.cierresDeMes(inicio.value, fechaEval.value).map(f => ({ f, t: Cr.evaluar(cr.value, v.value.estructura, f, ctx.value.cfg, comprasDe(S.pid), costoMOD(S.pid, Cr.dia(f), true)).total })).filter(x => x.t.pv > 0).reverse() : []));
      const toggle = id => { S.veAbiertos[id] = !S.veAbiertos[id]; };
      const elegirVersion = n => { S.versionComp = n; };
      return { cr, r, ev, v, T, versiones, fechas, curva, porVersion, historico, toggle, elegirVersion, fechaEval };
    },
    template: `<div>
      <div v-if="!ev" class="pa-card" style="max-width:820px"><h2>Todavía no hay línea base</h2><p style="margin:0 0 12px">Los indicadores de Valor Ganado se calculan contra la línea base del cronograma. Mientras no exista, el resumen usa los milestones.</p><v-btn color="primary" rounded="pill" @click="S.sub = 'cronograma'">Ir al cronograma</v-btn></div>
      <template v-else>
        <div class="pa-toolbar">
          <v-select :model-value="v.version" @update:model-value="elegirVersion" :items="versiones" label="Comparar contra la línea base" variant="outlined" density="compact" hide-details style="max-width:380px"></v-select>
          <v-select :model-value="fechaEval" @update:model-value="x => S.fechaEval = x" :items="fechas" label="Fecha de evaluación" variant="outlined" density="compact" hide-details style="max-width:300px"></v-select>
          <span class="pa-nota" v-if="v.version !== cr.lineas_base[cr.lineas_base.length - 1].version">Estás viendo una versión anterior de la línea base.</span>
        </div>
        <div class="pa-fila kpis-vg" style="margin-bottom:16px">
          <kpi icono="mdi-cash-multiple" color="#607d8b" ayuda="vgPresupuesto" etiqueta="Presupuesto total (BAC)" :valor="dinero(T.bac, r, true)" :sub="'Plan hasta ' + fecha(T.fin)"></kpi>
          <kpi icono="mdi-calendar-text" color="#9e9e9e" ayuda="vgPV" etiqueta="Valor planeado (PV)" :valor="dinero(T.pv, r, true)" :sub="'Avance planeado ' + pct(T.avancePlan)"></kpi>
          <kpi icono="mdi-progress-check" color="#1976D2" ayuda="vgEV" etiqueta="Valor ganado (EV)" :valor="dinero(T.ev, r, true)" :sub="'Avance físico ' + pct(T.avance)"></kpi>
          <kpi icono="mdi-cash-minus" color="#f57c00" ayuda="vgAC" etiqueta="Costo real (AC)" :valor="dinero(T.ac, r, true)" :sub="'Presupuesto consumido ' + pct(T.consumido)"></kpi>
          <kpi icono="mdi-speedometer" color="#f2a51a" ayuda="vgCPI" etiqueta="Índice de costo (CPI)" sub="Valor ganado ÷ costo real"><sem :v="T.cpi" :s="T.semCPI"></sem></kpi>
          <kpi icono="mdi-calendar-clock" color="#2e9e4f" ayuda="vgSPI" etiqueta="Índice de plazo (SPI)" sub="Valor ganado ÷ valor planeado"><sem :v="T.spi" :s="T.semSPI"></sem></kpi>
          <kpi icono="mdi-scale-unbalanced" color="#e5534b" ayuda="vgCV" etiqueta="Variación del costo (CV)" sub="Valor ganado − costo real"><span :class="T.cv < 0 ? 'neg' : 'pos'">{{ dinero(T.cv, r, true) }}</span></kpi>
          <kpi icono="mdi-timer-sand" color="#8e6fd8" ayuda="vgSV" etiqueta="Variación del plazo (SV)" sub="Valor ganado − valor planeado"><span :class="T.sv < 0 ? 'neg' : 'pos'">{{ dinero(T.sv, r, true) }}</span></kpi>
          <kpi icono="mdi-calculator-variant" color="#e8743b" ayuda="vgEAC" etiqueta="Costo al terminar (EAC)" :valor="dinero(T.eac, r, true)" sub="Presupuesto ÷ índice de costo"></kpi>
          <kpi icono="mdi-cash-clock" color="#3a8ee6" ayuda="vgETC" etiqueta="Costo por terminar (ETC)" :valor="dinero(T.etc, r, true)" sub="Costo al terminar − costo real"></kpi>
          <kpi icono="mdi-flag-checkered" color="#455a64" ayuda="vgVAC" etiqueta="Variación al terminar (VAC)" sub="Presupuesto − costo al terminar"><span :class="T.vac < 0 ? 'neg' : 'pos'">{{ dinero(T.vac, r, true) }}</span></kpi>
        </div>
        <div class="pa-card" style="margin-bottom:16px"><h2>Curva S del cronograma <ayuda k="vgCurva"></ayuda></h2><grafica :opcion="curva" :alto="330"></grafica></div>
        <div class="pa-card" style="margin-bottom:16px;padding:0">
          <h2 style="padding:14px 16px 0">Indicadores por scope y actividad · {{ fecha(fechaEval) }}</h2>
          <div class="pa-tw" style="box-shadow:none"><table class="pa-table">
            <thead><tr><th></th><th>Scope / actividad</th><th class="r">Presupuesto<small>BAC</small></th><th class="r">Valor planeado<small>PV</small></th><th class="r">Valor ganado<small>EV</small></th><th class="r">Costo real<small>AC</small></th><th class="r">Variación costo<small>CV</small></th><th class="r">Variación plazo<small>SV</small></th><th class="c">Índice costo<small>CPI</small></th><th class="c">Índice plazo<small>SPI</small></th><th class="r">Costo al terminar<small>EAC</small></th><th class="r">Costo por terminar<small>ETC</small></th><th class="r">Variación al terminar<small>VAC</small></th></tr></thead>
            <tbody>
              <template v-for="s in ev.scopes" :key="s.id">
                <tr class="clic grupo" @click="toggle(s.id)"><td style="width:30px"><v-icon size="18">{{ S.veAbiertos[s.id] ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon></td><td><b>{{ s.nombre }}</b><div class="pa-nota">{{ s.paquetes.length }} actividades</div></td>
                  <td class="r">{{ dinero(s.bac) }}</td><td class="r">{{ dinero(s.pv) }}</td><td class="r">{{ dinero(s.ev) }}</td><td class="r">{{ dinero(s.ac) }}</td><td class="r" :class="s.cv < 0 ? 'neg' : ''">{{ dinero(s.cv) }}</td><td class="r" :class="s.sv < 0 ? 'neg' : ''">{{ dinero(s.sv) }}</td><td class="c"><sem :v="s.cpi" :s="s.semCPI"></sem></td><td class="c"><sem :v="s.spi" :s="s.semSPI"></sem></td><td class="r">{{ dinero(s.eac) }}</td><td class="r">{{ dinero(s.etc) }}</td><td class="r" :class="s.vac < 0 ? 'neg' : ''">{{ dinero(s.vac) }}</td></tr>
                <template v-if="S.veAbiertos[s.id]"><tr v-for="p in s.paquetes" :key="p.id" class="sub"><td></td><td>{{ p.nombre }}<div class="pa-nota">{{ p.responsable }} · {{ fecha(p.inicio) }} → {{ fecha(p.fin) }}</div></td>
                  <td class="r">{{ dinero(p.bac) }}</td><td class="r">{{ dinero(p.pv) }}</td><td class="r">{{ dinero(p.ev) }}</td><td class="r">{{ dinero(p.ac) }}</td><td class="r" :class="p.cv < 0 ? 'neg' : ''">{{ dinero(p.cv) }}</td><td class="r" :class="p.sv < 0 ? 'neg' : ''">{{ dinero(p.sv) }}</td><td class="c"><sem :v="p.cpi" :s="p.semCPI"></sem></td><td class="c"><sem :v="p.spi" :s="p.semSPI"></sem></td><td class="r">{{ dinero(p.eac) }}</td><td class="r">{{ dinero(p.etc) }}</td><td class="r" :class="p.vac < 0 ? 'neg' : ''">{{ dinero(p.vac) }}</td></tr></template>
              </template>
              <tr v-if="T.acFuera" class="sub"><td></td><td colspan="4" class="pa-nota">Costo de actividades que no existen en esta versión de la línea base</td><td class="r">{{ dinero(T.acFuera) }}</td><td colspan="7"></td></tr>
              <tr class="tot"><td></td><td>Total proyecto</td><td class="r">{{ dinero(T.bac) }}</td><td class="r">{{ dinero(T.pv) }}</td><td class="r">{{ dinero(T.ev) }}</td><td class="r">{{ dinero(T.ac) }}</td><td class="r">{{ dinero(T.cv) }}</td><td class="r">{{ dinero(T.sv) }}</td><td class="c"><sem :v="T.cpi" :s="T.semCPI"></sem></td><td class="c"><sem :v="T.spi" :s="T.semSPI"></sem></td><td class="r">{{ dinero(T.eac) }}</td><td class="r">{{ dinero(T.etc) }}</td><td class="r">{{ dinero(T.vac) }}</td></tr>
            </tbody></table></div>
        </div>
        <div class="pa-grid2">
          <div class="pa-card"><h2>Comparación entre versiones de la línea base <ayuda k="vgVersiones"></ayuda></h2>
            <table class="pa-table"><thead><tr><th>Versión</th><th class="r">Presupuesto</th><th>Fin del plan</th><th class="r">Valor planeado</th><th class="c">Índice costo</th><th class="c">Índice plazo</th><th class="r">Variación al terminar</th></tr></thead><tbody>
              <tr v-for="x in porVersion" :key="x.l.version" class="clic" :class="{ sel: x.l.version === v.version }" @click="elegirVersion(x.l.version)"><td><b>{{ x.l.version }}</b>{{ x.l.version === 1 ? ' (original)' : '' }}<div class="pa-nota">{{ fecha(x.l.fecha) }}</div></td><td class="r">{{ dinero(x.t.bac, r, true) }}</td><td>{{ fecha(x.t.fin) }}</td><td class="r">{{ dinero(x.t.pv, r, true) }}</td><td class="c"><sem :v="x.t.cpi" :s="x.t.semCPI"></sem></td><td class="c"><sem :v="x.t.spi" :s="x.t.semSPI"></sem></td><td class="r" :class="x.t.vac < 0 ? 'neg' : ''">{{ dinero(x.t.vac, r, true) }}</td></tr>
            </tbody></table><p class="pa-nota">Haz clic en una versión para ver todos los indicadores contra ella.</p></div>
          <div class="pa-card"><h2>Resultados históricos por cierre de mes <ayuda k="vgHistorico"></ayuda></h2>
            <div style="max-height:330px;overflow:auto"><table class="pa-table"><thead><tr><th>Fecha</th><th class="r">Avance planeado</th><th class="r">Avance físico</th><th class="r">Costo real</th><th class="c">Índice costo</th><th class="c">Índice plazo</th></tr></thead><tbody>
              <tr v-for="h in historico" :key="h.f"><td>{{ fecha(h.f) }}</td><td class="r">{{ pct(h.t.avancePlan, 0) }}</td><td class="r">{{ pct(h.t.avance, 0) }}</td><td class="r">{{ dinero(h.t.ac, r, true) }}</td><td class="c"><sem :v="h.t.cpi" :s="h.t.semCPI"></sem></td><td class="c"><sem :v="h.t.spi" :s="h.t.semSPI"></sem></td></tr>
            </tbody></table></div><p class="pa-nota">Medido contra la versión {{ v.version }}.</p></div>
        </div>
      </template>
    </div>`
  };

  /* ---------- CONTROL DE CAMBIOS ---------- */
  const ControlCambios = {
    setup() {
      const cr = CR, r = R;
      const difs = computed(() => (cr.value && cr.value.modo === 'propuesta' ? Cr.diferencias(Cr.vigente(cr.value).estructura, cr.value.trabajo, catCot.value) : []));
      const val = computed(() => (cr.value && cr.value.modo === 'propuesta' ? Cr.validar(cr.value.trabajo, catCot.value) : { errores: [], avisos: [] }));
      const pend = computed(() => Cr.pendiente(cr.value));
      const historial = computed(() => (cr.value ? cr.value.solicitudes.slice().reverse() : []));
      const versiones = computed(() => (cr.value ? cr.value.lineas_base.slice().reverse().map(l => ({ l, t: Cr.totales(l.estructura), vig: l === Cr.vigente(cr.value) })) : []));
      const quien = computed(() => (S.rol === 'pm' ? (r.value.proyecto.pm || 'Project Manager') + ' (Project Manager)' : 'Gerencia de proyectos (aprobador)'));
      function enviar() { if (accion(() => Cr.enviarSolicitud(cr.value, { solicitante: quien.value, motivo: S.propuesta.motivo, fecha: hoy(), cat: catCot.value }), 'Solicitud enviada para aprobación.')) S.propuesta.motivo = ''; }
      const proponer = () => { if (accion(() => Cr.iniciarPropuesta(cr.value))) { S.sub = 'cronograma'; avisar('Propuesta abierta: edita el cronograma y vuelve aquí para enviarla.'); } };
      const descartar = () => confirmar('Descartar propuesta', '¿Descartar todos los cambios de la propuesta? La línea base vigente no se toca.', () => Cr.descartarPropuesta(cr.value));
      function decidir(s, aprobar) { const c = S.decision[s.id] || ''; if (!aprobar && !c.trim()) { avisar('Escribe el motivo del rechazo.'); return; } const x = accion(() => Cr.decidir(cr.value, s.id, aprobar, { quien: quien.value, comentario: c, fecha: hoy() })); if (x) avisar(aprobar ? 'Cambio aprobado: se creó la versión ' + x.version_resultante + ' de la línea base.' : 'Solicitud rechazada. La línea base no cambia.'); }
      const verVersion = n => { S.versionComp = n; S.sub = 'valor'; };
      const ESTADO = { pendiente: 'Pendiente', aprobada: 'Billed', rechazada: 'Rejected' };
      return { cr, r, difs, val, pend, historial, versiones, quien, enviar, proponer, descartar, decidir, verVersion, valorCampo, ESTADO };
    },
    template: `<div>
      <div v-if="!cr || !cr.lineas_base.length" class="pa-card" style="max-width:820px"><h2>Todavía no hay línea base</h2><p style="margin:0 0 12px">Mientras el cronograma está en borrador se edita libremente. El control de cambios empieza cuando se aprueba la línea base.</p><v-btn color="primary" rounded="pill" @click="S.sub = 'cronograma'">Ir al cronograma</v-btn></div>
      <template v-else>
        <div class="pa-toolbar"><span class="pa-nota">Estás actuando como:</span>
          <v-btn-toggle v-model="S.rol" mandatory density="compact" color="primary" variant="outlined" divided><v-btn value="pm">Project Manager</v-btn><v-btn value="aprobador">Aprobador</v-btn></v-btn-toggle>
          <span class="pa-nota">En la maqueta se cambia aquí; en Project Agenda saldrá del usuario y sus permisos.</span><v-spacer></v-spacer>
          <v-btn v-if="cr.modo === 'vigente' && !pend" color="primary" rounded="pill" prepend-icon="mdi-file-edit-outline" @click="proponer">Cambiar la línea base</v-btn>
        </div>

        <div v-if="cr.modo === 'propuesta'" class="pa-card" style="margin-bottom:16px;border-left:5px solid #f0b429">
          <h2>Propuesta en edición · sobre la línea base versión {{ cr.lineas_base[cr.lineas_base.length - 1].version }}</h2>
          <p v-if="!difs.length" class="pa-nota">Todavía no hay cambios. Edita fechas, duraciones, presupuestos o actividades en el <a href="#" @click.prevent="S.sub = 'cronograma'">cronograma</a>.</p>
          <table v-else class="pa-table"><thead><tr><th>Elemento</th><th>Cambio</th><th>Campo</th><th>Información original</th><th>Información propuesta</th></tr></thead><tbody>
            <template v-for="(c, i) in difs" :key="i"><tr v-for="(x, j) in (c.campos.length ? c.campos : [{ campo: '—', antes: '', despues: '' }])" :key="j"><td v-if="j === 0" :rowspan="Math.max(1, c.campos.length)"><b>{{ c.elemento }} "{{ c.nombre }}"</b><div class="pa-nota" v-if="c.scope">{{ c.scope }}</div></td><td v-if="j === 0" :rowspan="Math.max(1, c.campos.length)"><span class="org" :class="c.tipo === 'agregado' ? 'manual' : c.tipo === 'eliminado' ? 'sin' : 'sugerida'">{{ c.tipo }}</span></td><td>{{ x.campo }}</td><td class="pa-nota">{{ valorCampo(x.k, x.antes) }}</td><td><b>{{ valorCampo(x.k, x.despues) }}</b></td></tr></template>
          </tbody></table>
          <div v-for="e in val.errores" :key="e" class="neg" style="font-size:13.5px;margin-top:6px"><v-icon size="16" color="error">mdi-close-circle</v-icon> {{ e }}</div>
          <div v-for="a in val.avisos" :key="a" style="font-size:13.5px;margin-top:6px;color:#8a5a00"><v-icon size="16" color="warning">mdi-alert</v-icon> {{ a }}</div>
          <v-textarea v-model="S.propuesta.motivo" label="Motivo del cambio" placeholder="Por qué se necesita el cambio y qué lo causó" rows="2" auto-grow variant="outlined" density="compact" style="margin-top:14px"></v-textarea>
          <div class="d-flex ga-2 align-center flex-wrap"><span class="pa-nota">Solicitante: {{ quien }}</span><v-spacer></v-spacer><v-btn variant="text" @click="S.sub = 'cronograma'">Seguir editando</v-btn><v-btn color="error" variant="text" @click="descartar">Descartar</v-btn><v-btn color="primary" variant="flat" rounded="pill" prepend-icon="mdi-send" :disabled="!difs.length || !S.propuesta.motivo.trim() || val.errores.length > 0" @click="enviar">Enviar para aprobación</v-btn></div>
        </div>

        <div v-if="pend" class="pa-card" style="margin-bottom:16px;border-left:5px solid #1976D2">
          <h2>Solicitud {{ pend.id }} esperando aprobación</h2>
          <div class="pa-nota" style="margin-bottom:8px">Enviada el {{ fecha(pend.fecha) }} por {{ pend.solicitante }} · sobre la versión {{ pend.base_version }}</div>
          <div style="font-size:14.5px;margin-bottom:10px"><b>Motivo:</b> {{ pend.motivo }}</div>
          <table class="pa-table"><thead><tr><th>Elemento</th><th>Campo</th><th>Información original</th><th>Información propuesta</th></tr></thead><tbody>
            <template v-for="(c, i) in pend.cambios" :key="i"><tr v-for="(x, j) in c.campos" :key="j"><td v-if="j === 0" :rowspan="c.campos.length"><b>{{ c.elemento }} "{{ c.nombre }}"</b> <span class="org" :class="c.tipo === 'agregado' ? 'manual' : c.tipo === 'eliminado' ? 'sin' : 'sugerida'">{{ c.tipo }}</span><div class="pa-nota" v-if="c.scope">{{ c.scope }}</div></td><td>{{ x.campo }}</td><td class="pa-nota">{{ valorCampo(x.k, x.antes) }}</td><td><b>{{ valorCampo(x.k, x.despues) }}</b></td></tr></template>
          </tbody></table>
          <template v-if="S.rol === 'aprobador'">
            <v-textarea v-model="S.decision[pend.id]" label="Comentario de la decisión (obligatorio para rechazar)" rows="2" auto-grow variant="outlined" density="compact" style="margin-top:14px"></v-textarea>
            <div class="d-flex ga-2"><v-spacer></v-spacer><v-btn color="error" variant="outlined" rounded="pill" prepend-icon="mdi-close" @click="decidir(pend, false)">Rechazar</v-btn><v-btn color="success" variant="flat" rounded="pill" prepend-icon="mdi-check" @click="decidir(pend, true)">Aprobar y crear versión {{ cr.lineas_base.length + 1 }}</v-btn></div>
          </template>
          <p v-else class="pa-nota" style="margin-top:10px">Para aprobar o rechazar, cambia a <b>Aprobador</b> arriba.</p>
        </div>

        <div class="pa-grid2">
          <div class="pa-card"><h2>Versiones de la línea base</h2>
            <table class="pa-table"><thead><tr><th>Versión</th><th>Aprobada</th><th>Motivo</th><th class="r">Presupuesto</th><th>Fin del plan</th><th></th></tr></thead><tbody>
              <tr v-for="x in versiones" :key="x.l.version"><td><b>{{ x.l.version }}</b><span v-if="x.vig" class="org manual">vigente</span><span v-if="x.l.version === 1" class="org dato">original</span></td><td>{{ fecha(x.l.fecha) }}<div class="pa-nota">{{ x.l.aprobado_por }}</div></td><td style="max-width:260px">{{ x.l.motivo }}<div class="pa-nota" v-if="x.l.solicitud_id">Solicitud {{ x.l.solicitud_id }}</div></td><td class="r">{{ dinero(x.t.presupuesto, r, true) }}</td><td>{{ fecha(x.t.fin) }}</td><td><v-btn size="small" variant="text" color="primary" @click="verVersion(x.l.version)">Ver indicadores</v-btn></td></tr>
            </tbody></table>
            <p class="pa-nota">Las versiones anteriores nunca se modifican: cada cambio aprobado crea una versión nueva.</p></div>
          <div class="pa-card"><h2>Historial de solicitudes</h2>
            <table class="pa-table"><thead><tr><th>Solicitud</th><th>Estado</th><th>Cambios</th><th>Decisión</th></tr></thead><tbody>
              <tr v-for="s in historial" :key="s.id"><td><b>{{ s.id }}</b><div class="pa-nota">{{ fecha(s.fecha) }} · {{ s.solicitante }}</div><div style="font-size:12.5px;max-width:300px">{{ s.motivo }}</div></td><td><span class="est" :class="ESTADO[s.estado]">{{ s.estado }}</span></td><td class="pa-nota">{{ s.cambios.map(c => c.elemento + ' "' + c.nombre + '": ' + c.campos.map(x => x.campo.toLowerCase()).join(', ')).join(' · ') }}</td><td><template v-if="s.estado !== 'pendiente'">{{ fecha(s.fecha_decision) }}<div class="pa-nota">{{ s.decidido_por }}{{ s.version_resultante ? ' · creó la versión ' + s.version_resultante : '' }}</div><div style="font-size:12.5px">{{ s.comentario }}</div></template><span v-else class="pa-nota">—</span></td></tr>
              <tr v-if="!historial.length"><td colspan="4" class="pa-nota">Todavía no hay solicitudes de cambio.</td></tr>
            </tbody></table></div>
        </div>
      </template>
    </div>`
  };

  /* ---------------- Aplicación ---------------- */
  const App = {
    template: `<v-app>
      <v-app-bar flat color="white" height="76" class="pa-bar">
        <v-spacer></v-spacer>
        <v-text-field class="pa-search" placeholder="Search" prepend-inner-icon="mdi-magnify" variant="outlined" density="compact" hide-details rounded="pill"></v-text-field>
        <v-btn icon variant="text" class="mx-3"><v-badge content="49" color="error"><v-icon size="30">mdi-bell-outline</v-icon></v-badge></v-btn>
        <v-icon size="44" color="grey-darken-3" class="mr-4">mdi-account-circle</v-icon>
      </v-app-bar>
      <v-navigation-drawer permanent rail rail-width="72" color="grey-lighten-4" class="pa-rail">
        <v-list density="comfortable" nav>
          <v-list-item prepend-icon="mdi-account-hard-hat" title="Projects" :active="S.vista === 'proyectos' || S.vista === 'detalle'" @click="S.vista = 'proyectos'"></v-list-item>
        </v-list>
        <template #append><v-list density="comfortable" nav><v-list-item prepend-icon="mdi-logout"></v-list-item></v-list></template>
      </v-navigation-drawer>
      <v-main>
        <proyectos v-if="S.vista === 'proyectos'"></proyectos>
        <detalle v-else-if="S.vista === 'detalle'"></detalle>
        <configuracion v-else-if="S.vista === 'config'"></configuracion>
        <carga-datos v-else-if="S.vista === 'carga'"></carga-datos>
      </v-main>
      <dialogo></dialogo>
      <dialogo-reporte></dialogo-reporte><dialogo-reporte-scope></dialogo-reporte-scope><dialogos-crono></dialogos-crono><dialogos-historial></dialogos-historial>
      <v-snackbar v-model="S.aviso.ver" :timeout="S.aviso.color === 'error' ? 5000 : 2500" :color="S.aviso.color || 'grey-darken-4'" location="top"><v-icon v-if="S.aviso.color === 'error'" class="mr-2">mdi-alert-circle</v-icon>{{ S.aviso.texto }}</v-snackbar>
    </v-app>`
  };

  const vuetify = Vuetify.createVuetify({
    date: { locale: { en: 'es-CO' } },   /* meses y días del calendario en español */
    theme: { themes: { light: { colors: { primary: '#1976D2', error: '#e53935', success: '#36c25b', warning: '#f6c026' } } } },
    defaults: { VBtn: { style: 'letter-spacing:1.2px;font-weight:500' } }
  });
  /* En las casillas de la tabla del cronograma y de los porcentajes, el cursor queda siempre al final del valor (a la derecha) */
  const alFinal = el => { try { const n = String(el.value || '').length; el.setSelectionRange(n, n); } catch (e) { /* casilla sin cursor de texto */ } };
  document.addEventListener('click', e => { const el = e.target; if (el && el.tagName === 'INPUT' && el.matches('input.ci, input.pct-in, input.av-in')) alFinal(el); });
  const app = createApp(App);
  Object.assign(app.config.globalProperties, { S, num, pct, fecha, dinero, ventaOriginal, nombreScope, nombreFamilia, asignarScope, asignarFamilia, abrirProyecto, irA, SECCION, Motor, Cronograma });
  Object.defineProperty(app.config.globalProperties, 'ctx', { get: () => ctx.value });
  Object.defineProperty(app.config.globalProperties, 'R', { get: () => R.value });
  Object.defineProperty(app.config.globalProperties, 'prorrateoEf', { get: () => prorrateoEf.value });
  const comps = { Cotizaciones, PestanaCompras, DialogoMod: DialogoMOD, ManoObra, Ayuda, Kpi, Sem, Est, Org, Banner, Barra, Grafica, Proyectos, Detalle, Resumen, Scopes, Familias, Compras, Ingresos, Calidad, Dialogo, Configuracion, Tendencia, CargaDatos, Gantt, PanelCotizacion, CampoFecha, DialogosCrono, DialogosHistorial, Seguimiento, DialogoReporte, DialogoReporteScope, ValorGanado, ControlCambios };
  for (const [n, c] of Object.entries(comps)) app.component(n, c);
  app.use(vuetify).mount('#app');
  window.__EVAL = { S, ctx, evals, R, tomarFoto, semanaISO, CR, evalCrono };  /* para depurar desde la consola */
})();
