/* =====================================================================================
   CARGA DESDE EXCEL · lee las plantillas, valida contra datos/esquema.json y mezcla con los datos actuales.
   No toca la pantalla. Usa SheetJS (XLSX) solo para leer y escribir libros.
   ===================================================================================== */
(function (global) {
  'use strict';
  const SECC = ['materials', 'engineering', 'fabrication', 'packing', 'transportation', 'installation', 'other'];
  const ENUMS = {
    'proyectos.tipo': ['internacional', 'nacional'], 'proyectos.moneda_venta': ['USD', 'COP'], 'proyectos.estado': ['En ejecución', 'Cerrado'],
    'cotizacion_versiones.estado': ['Aprobada', 'Obsoleta'], 'costos_seccion.seccion': SECC, 'familias.seccion_referencia': SECC,
    'compras.tipo': ['material', 'service', 'comex services'], 'compras.estado': ['Purchasing', 'InProgress', 'InTransit', 'Closed'], 'compras.moneda_original': ['COP', 'USD'],
    'compra_lineas.estado_material': ['comprado', 'en_stock', 'consumido'],
    'facturas.concepto': ['GOOD', 'SERVICE', 'proforma'], 'facturas.estado': ['Billed', 'Closed'], 'facturas.moneda': ['USD', 'COP'],
    'clasificacion.tipo': ['codigo', 'texto'], 'clasificacion.origen': ['manual', 'sugerida'], 'change_orders.estado': ['Aprobado', 'Pendiente', 'Negado']
  };
  /* columna → [tabla, columna] a la que debe apuntar */
  const REFS = {
    'cotizacion_versiones.proyecto_id': 'proyectos', 'scope_groups.proyecto_id': 'proyectos', 'items.proyecto_id': 'proyectos', 'items.version_id': 'cotizacion_versiones', 'items.scope_group_id': 'scope_groups',
    'costos_seccion.item_id': 'items', 'materiales_cotizados.item_id': 'items', 'materiales_cotizados.familia_id': 'familias',
    'change_orders.proyecto_id': 'proyectos', 'change_orders.scope_group_id': 'scope_groups',
    'milestones.proyecto_id': 'proyectos', 'milestones.scope_group_id': 'scope_groups', 'milestones.hito_id': 'hitos',
    'compras.proyecto_id': 'proyectos', 'compras.scope_group_id': 'scope_groups', 'compra_lineas.compra_id': 'compras', 'compra_lineas.familia_id': 'familias',
    'facturas.proyecto_id': 'proyectos', 'facturas.item_id': 'items', 'reglas_familia.familia_id': 'familias', 'clasificacion.familia_id': 'familias',
    'snapshots.proyecto_id': 'proyectos', 'time_report.proyecto_id': 'proyectos', 'stock.proyecto_id': 'proyectos', 'balance_to_bill.proyecto_id': 'proyectos',
    'avance_fisico.proyecto_id': 'proyectos', 'avance_fisico.scope_group_id': 'scope_groups'
  };
  /* Orden en que se validan: primero las tablas a las que otras apuntan */
  const ORDEN = ['hitos', 'familias', 'reglas_familia', 'clasificacion', 'config', 'proyectos', 'cotizacion_versiones', 'scope_groups', 'items', 'costos_seccion', 'materiales_cotizados', 'change_orders', 'milestones', 'compras', 'compra_lineas', 'facturas', 'snapshots', 'time_report', 'stock', 'balance_to_bill', 'avance_fisico'];
  const CATALOGOS = ['hitos', 'familias', 'reglas_familia', 'clasificacion', 'config'];
  const HIJOS = { costos_seccion: ['item_id', 'items'], materiales_cotizados: ['item_id', 'items'], compra_lineas: ['compra_id', 'compras'] };

  const vacio = v => v == null || (typeof v === 'string' && v.trim() === '');
  const pad = n => String(n).padStart(2, '0');
  function aFecha(v) {
    if (v instanceof Date && !isNaN(v)) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
    if (typeof v === 'number') { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v + 0.0014) * 864e5); return d.toISOString().slice(0, 10); }  /* número de serie de Excel; se ignora la hora (tolera desfases de segundos) */
    const s = String(v).trim(); let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
    if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/))) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
    return null;
  }
  function convertir(v, tipo) {
    if (tipo === 'número') { const n = Motor.aNumero(v); return n == null ? { error: `"${v}" no es un número` } : { v: n }; }
    if (tipo === 'fecha') { const f = aFecha(v); return f ? { v: f } : { error: `"${v}" no es una fecha (usa AAAA-MM-DD)` }; }
    if (tipo === 'sí/no') { const s = Motor.norm(v); if (['SI', 'TRUE', '1', 'X', 'YES'].includes(s)) return { v: true }; if (['NO', 'FALSE', '0'].includes(s)) return { v: false }; return { error: `"${v}" debe ser SI o NO` }; }
    if (typeof v === 'number' && Number.isInteger(v)) return { v: String(v) };
    return { v: String(v).trim() };
  }

  /* Lee uno o varios libros. Cada hoja cuyo nombre coincide con una tabla del esquema se toma como esa tabla. */
  function leerLibros(libros, esquema) {
    const tablas = {}, avisos = [];
    for (const { libro, archivo } of libros) {
      for (const hoja of libro.SheetNames) {
        const t = hoja.trim().toLowerCase();
        if (t === 'instrucciones') continue;
        if (!esquema[t]) { avisos.push(`La hoja "${hoja}" de ${archivo} no corresponde a ninguna tabla y se ignoró.`); continue; }
        const filas = XLSX.utils.sheet_to_json(libro.Sheets[hoja], { defval: null, raw: true })
          .map((f, i) => ({ ...f, _fila: i + 2, _archivo: archivo }))
          .filter(f => Object.keys(f).some(k => !k.startsWith('_') && !vacio(f[k])));
        if (!tablas[t]) tablas[t] = [];
        tablas[t].push(...filas);
      }
    }
    return { tablas, avisos };
  }

  /* Valida las tablas leídas. Devuelve filas convertidas y válidas, errores y avisos por tabla. */
  function validar(entrada, actual, esquema, op = {}) {
    const res = {}, avisos = [];
    const base = t => (op.quitarEjemplo && !CATALOGOS.includes(t)) ? [] : (actual[t] || []);
    const ids = {};
    const tablas = ORDEN.filter(t => entrada[t]).concat(Object.keys(entrada).filter(t => !ORDEN.includes(t)));
    for (const t of tablas) {
      const cols = esquema[t], filas = entrada[t], errores = [], buenas = [], vistos = new Set();
      const tieneId = cols.some(c => c.campo === 'id');
      const presentes = new Set(filas.flatMap(f => Object.keys(f)));
      for (const c of cols) if (c.obligatorio === 'Sí' && !presentes.has(c.campo) && filas.length) errores.push({ fila: '—', campo: c.campo, msg: 'Falta la columna obligatoria' });
      for (const f of filas) {
        const o = {}, errs = [];
        for (const c of cols) {
          const v = f[c.campo];
          if (vacio(v)) { if (c.obligatorio === 'Sí') errs.push({ campo: c.campo, msg: 'Dato obligatorio vacío' }); o[c.campo] = null; continue; }
          const r = convertir(v, c.tipo);
          if (r.error) { errs.push({ campo: c.campo, msg: r.error }); continue; }
          let val = r.v;
          const en = ENUMS[t + '.' + c.campo];
          if (en) { const ok = en.find(x => Motor.norm(x) === Motor.norm(val)); if (!ok) { errs.push({ campo: c.campo, msg: `"${val}" no es válido. Usa: ${en.join(', ')}` }); continue; } val = ok; }
          o[c.campo] = val;
        }
        if (t === 'proyectos' && o.moneda_venta === 'USD' && !o.trm_cotizacion) errs.push({ campo: 'trm_cotizacion', msg: 'Un proyecto en USD necesita la TRM de cotización' });
        if (tieneId && o.id != null) { if (vistos.has(o.id)) errs.push({ campo: 'id', msg: `"${o.id}" está repetido` }); vistos.add(o.id); }
        for (const [k, padre] of Object.entries(REFS)) {
          const [tt, campo] = k.split('.'); if (tt !== t || o[campo] == null) continue;
          if (!ids[padre]) ids[padre] = new Set(base(padre).map(x => String(x.id)));
          if (!ids[padre].has(String(o[campo]))) errs.push({ campo, msg: `"${o[campo]}" no existe en ${padre}` });
        }
        if (errs.length) errores.push(...errs.map(e => ({ fila: f._fila, archivo: f._archivo, ...e })));
        else buenas.push(o);
      }
      /* los ids válidos de esta tabla quedan disponibles para las tablas que dependen de ella */
      if (tieneId) ids[t] = new Set([...base(t).map(x => String(x.id)), ...buenas.map(x => String(x.id))]);
      res[t] = { total: filas.length, filas: buenas, errores, avisos: [] };
    }
    /* revisiones de coherencia (avisos, no bloquean) */
    if (res.hitos && res.hitos.filas.length) { const s = res.hitos.filas.reduce((a, h) => a + (h.peso || 0), 0); if (Math.abs(s - 1) > 0.001) res.hitos.avisos.push(`Los pesos de los hitos suman ${(s * 100).toFixed(1)} %, no 100 %.`); }
    if (res.costos_seccion && res.items) {
      const porItem = {}; for (const c of res.costos_seccion.filas) porItem[c.item_id] = (porItem[c.item_id] || 0) + c.costo_cop;
      const malos = res.items.filas.filter(i => porItem[i.id] != null && Math.abs(porItem[i.id] - i.costo_cop) > 1);
      if (malos.length) res.costos_seccion.avisos.push(`En ${malos.length} ítems las secciones no suman el costo del ítem (ej. ${malos[0].id}).`);
    }
    if (res.materiales_cotizados) {
      const malos = res.materiales_cotizados.filas.filter(m => { const e = (m.peso_unitario ? m.peso_unitario * m.cantidad : m.cantidad) * m.costo_unitario_cop; return Math.abs(e - m.parcial_cop) > Math.max(2, Math.abs(e) * 0.01); });
      if (malos.length) res.materiales_cotizados.avisos.push(`${malos.length} líneas tienen un parcial distinto a peso × cantidad × costo (ej. ${malos[0].id}).`);
    }
    if (res.facturas) { const n = res.facturas.filas.filter(f => f.moneda === 'USD' && !f.trm && f.concepto !== 'proforma').length; if (n) res.facturas.avisos.push(`${n} facturas en USD no tienen TRM: se marcarán con alerta.`); }
    const totalErrores = Object.values(res).reduce((a, r) => a + r.errores.length, 0);
    const totalValidas = Object.values(res).reduce((a, r) => a + r.filas.length, 0);
    return { tablas: res, avisos, totalErrores, totalValidas };
  }

  /* Mezcla las filas válidas con los datos actuales.
     - Catálogos (hitos, familias, reglas, clasificación, config): se reemplazan completos.
     - Tablas con proyecto_id: se reemplazan las filas de los proyectos que vienen en el archivo.
     - Tablas hijas (secciones, materiales, líneas de compra): se reemplazan las de esos mismos proyectos. */
  function aplicar(actual, validacion, op = {}) {
    const nuevo = JSON.parse(JSON.stringify(actual));
    if (op.quitarEjemplo) for (const k of Object.keys(nuevo)) if (Array.isArray(nuevo[k]) && !CATALOGOS.includes(k)) nuevo[k] = [];
    const T = validacion.tablas;
    const proyectosDe = (t, filas) => {
      if (filas.length && 'proyecto_id' in filas[0]) return new Set(filas.map(f => String(f.proyecto_id)));
      const h = HIJOS[t]; if (!h) return new Set();
      const padres = [...(nuevo[h[1]] || []), ...((T[h[1]] || {}).filas || [])];
      const m = new Map(padres.map(p => [String(p.id), String(p.proyecto_id)]));
      return new Set(filas.map(f => m.get(String(f[h[0]]))).filter(Boolean));
    };
    const orden = ORDEN.filter(t => T[t]);
    for (const t of orden) {
      const filas = T[t].filas; if (!filas.length) continue;
      if (CATALOGOS.includes(t)) {
        if (t === 'config') { const m = new Map((nuevo.config || []).map(c => [c.clave, c])); for (const c of filas) m.set(c.clave, c); nuevo.config = [...m.values()]; }
        else nuevo[t] = filas;
        continue;
      }
      const pids = proyectosDe(t, filas);
      if (filas.length && 'proyecto_id' in filas[0]) nuevo[t] = (nuevo[t] || []).filter(r => !pids.has(String(r.proyecto_id)));
      else if (HIJOS[t]) { const [campo, padre] = HIJOS[t]; const m = new Map((actual[padre] || []).map(p => [String(p.id), String(p.proyecto_id)])); nuevo[t] = (nuevo[t] || []).filter(r => !pids.has(m.get(String(r[campo])))); }
      nuevo[t] = [...(nuevo[t] || []), ...filas];
    }
    if (op.corte) { nuevo.config = (nuevo.config || []).filter(c => c.clave !== 'fecha_corte'); nuevo.config.push({ clave: 'fecha_corte', valor: op.corte, descripcion: 'Fecha de corte de los datos' }); }
    nuevo.meta = { fuente: op.fuente || 'Excel', cargado: new Date().toISOString().slice(0, 16).replace('T', ' ') };
    return nuevo;
  }

  /* Escribe un libro con las tablas pedidas (vacías = plantilla) */
  function libro(datos, tablas, esquema, conInstrucciones) {
    const wb = XLSX.utils.book_new();
    if (conInstrucciones) {
      const filas = [['Hoja', 'Columna', 'Tipo', 'Obligatorio', 'Descripción', 'Ejemplo']];
      for (const t of tablas) for (const c of esquema[t]) filas.push([t, c.campo, c.tipo, c.obligatorio, c.descripcion, c.ejemplo]);
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), 'INSTRUCCIONES');
    }
    for (const t of tablas) {
      const cols = esquema[t].map(c => c.campo);
      const filas = (datos && datos[t] || []).map(r => cols.map(c => r[c] === true ? 'SI' : r[c] === false ? 'NO' : r[c]));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([cols, ...filas]), t);
    }
    return wb;
  }

  global.Carga = { ENUMS, REFS, ORDEN, CATALOGOS, aFecha, convertir, leerLibros, validar, aplicar, libro,
    PLANTILLAS: { Cotizacion: ['proyectos', 'cotizacion_versiones', 'scope_groups', 'items', 'costos_seccion'], Materiales: ['materiales_cotizados'], Milestones: ['hitos', 'milestones'], Compras: ['compras', 'compra_lineas'], Facturas: ['facturas'], Familias: ['familias', 'reglas_familia', 'clasificacion'] } };
})(typeof window !== 'undefined' ? window : globalThis);
