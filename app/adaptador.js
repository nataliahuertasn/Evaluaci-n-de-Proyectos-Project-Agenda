/* =====================================================================================
   ADAPTADOR DE DATOS · única puerta de entrada de datos a la pantalla.
   Fase 1: datos cargados desde Excel (guardados en este navegador) o, si no hay, datos de ejemplo.
   Fase 2: implementar AdaptadorAPI.cargar() con la API de Project Agenda y cambiar la línea final.
   Debe devolver un objeto con las tablas de datos/esquema.json.
   ===================================================================================== */
(function (global) {
  'use strict';
  const CLAVE = 'pa_eval_datos';
  const ejemplo = () => { const d = JSON.parse(JSON.stringify(global.DATOS_EJEMPLO || {})); d.meta = { fuente: 'Datos de ejemplo' };
    /* proyectos que no se muestran en la maqueta (siguen en los datos solo para las pruebas automáticas) */
    const ocultos = ['492', '7810']; for (const k of Object.keys(d)) if (Array.isArray(d[k])) d[k] = d[k].filter(x => !(x && (ocultos.includes(String(x.proyecto_id)) || (k === 'proyectos' && ocultos.includes(String(x.id))))));
    return d; };
  const AdaptadorLocal = {
    cargar() {
      try { const g = localStorage.getItem(CLAVE); if (g) return JSON.parse(g); } catch (e) { /* sin acceso: usa ejemplo */ }
      return ejemplo();
    },
    /* Devuelve true si quedó guardado en el navegador */
    guardar(datos) { try { localStorage.setItem(CLAVE, JSON.stringify(datos)); return true; } catch (e) { return false; } },
    restablecer() { try { localStorage.removeItem(CLAVE); } catch (e) { /* nada */ } return ejemplo(); }
  };
  /* Plantilla para la fase 2 (ejemplo, no se usa todavía):
  const AdaptadorAPI = {
    async cargar() {
      const r = await fetch('https://projectagenda.com/api/...', { headers: { Authorization: 'Bearer ...' } });
      return transformarAlEsquema(await r.json());
    },
    guardar() { return false },        // los datos los guarda Project Agenda
    async restablecer() { return this.cargar(); }
  };
  */
  global.Adaptador = AdaptadorLocal;
})(typeof window !== 'undefined' ? window : globalThis);
