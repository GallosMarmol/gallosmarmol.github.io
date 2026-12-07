// ============================================================
// VISITAS API v2 — Analítica de páginas públicas
// ------------------------------------------------------------
// CÓMO USAR: en supabase-client.js reemplaza TODO el bloque
//   `export const VisitasAPI = { ... };`
// por este archivo. `TrackingConfigAPI` NO cambia. Usa el `supabase`
// que ya existe en ese archivo.
//
// REQUIERE (ejecutar antes en Supabase):
//   1) tracking_supabase.sql   (es_interno, recibido_en, visita_id, session_id)
//   2) las dos líneas de `id` (ver mensaje) para paginar con orden estable
//
// QUÉ CORRIGE
//   - Excluye tráfico interno (es_interno = false). Se puede incluir con
//     VisitasAPI.config.incluirInternos = true.
//   - Supabase devuelve máx. 1000 filas por consulta: ahora se pagina.
//   - Los días y rangos se calculan en hora de Lima (UTC-5), no en UTC.
//   - pagina_salida: se cuenta UNA vez por visita (máx. por visita_id).
//   - comportamiento(): usaba variables sin declarar (totalVisitas,
//     paginasPorVisitante) y fallaba siempre. Ahora usa session_id.
// ============================================================

const LIMA_OFFSET = '-05:00';        // Perú no usa horario de verano
const LIMA_MS = 5 * 3600 * 1000;
const COL_FECHA = 'recibido_en';     // fecha del servidor (no depende del reloj del cliente)
const PAGINA = 1000;
const MAX_FILAS = 100000;

// ---------- helpers de fecha ----------
function rangoLima(desde, hasta) {
  const ini = `${desde}T00:00:00${LIMA_OFFSET}`;
  const fin = new Date(new Date(`${hasta}T00:00:00${LIMA_OFFSET}`).getTime() + 86400000).toISOString();
  return { ini, fin };
}

function diaLima(iso) {
  return new Date(new Date(iso).getTime() - LIMA_MS).toISOString().slice(0, 10);
}

function diasEntre(desde, hasta) {
  const out = [];
  let t = new Date(desde + 'T00:00:00Z').getTime();
  const fin = new Date(hasta + 'T00:00:00Z').getTime();
  while (t <= fin && out.length < 400) {
    out.push(new Date(t).toISOString().slice(0, 10));
    t += 86400000;
  }
  return out;
}

// ---------- constructores de consulta ----------
function qVisitas(columnas, desde, hasta, linea) {
  const { ini, fin } = rangoLima(desde, hasta);
  let q = supabase.from('visitas_publicas').select(columnas).gte(COL_FECHA, ini).lt(COL_FECHA, fin);
  if (linea) q = q.eq('linea', linea);
  if (!VisitasAPI.config.incluirInternos) q = q.eq('es_interno', false);
  return q;
}

function qEventos(columnas, desde, hasta, linea) {
  const { ini, fin } = rangoLima(desde, hasta);
  let q = supabase.from('eventos_publicos').select(columnas).gte(COL_FECHA, ini).lt(COL_FECHA, fin);
  if (linea) q = q.eq('linea', linea);
  if (!VisitasAPI.config.incluirInternos) q = q.eq('es_interno', false);
  return q;
}

// Trae TODAS las filas paginando de a 1000 (orden estable por id)
async function traerTodo(construir) {
  const filas = [];
  for (let i = 0; i < MAX_FILAS; i += PAGINA) {
    const { data, error } = await construir().order('id', { ascending: true }).range(i, i + PAGINA - 1);
    if (error) throw error;
    const lote = data || [];
    filas.push(...lote);
    if (lote.length < PAGINA) break;
  }
  return filas;
}

// pagina_salida puede llegar varias veces por visita: se queda el máximo
function dedupSalidas(rows) {
  const mapa = new Map();
  let n = 0;
  rows.forEach((r) => {
    const k = r.visita_id || `legacy-${n++}`;
    const a = mapa.get(k);
    if (!a) {
      mapa.set(k, { ...r });
    } else {
      a.duracion_seg = Math.max(a.duracion_seg || 0, r.duracion_seg || 0);
      a.scroll_max = Math.max(a.scroll_max || 0, r.scroll_max || 0);
    }
  });
  return [...mapa.values()];
}

function topConteo(rows, claveFn) {
  const c = {};
  rows.forEach((r) => {
    const k = claveFn(r);
    if (k == null || k === '') return;
    c[k] = (c[k] || 0) + 1;
  });
  return Object.entries(c).sort((a, b) => b[1] - a[1]);
}

async function idsInternos() {
  if (VisitasAPI.config.incluirInternos) return new Set();
  try {
    const { data, error } = await supabase
      .from('trafico_interno_visitantes').select('visitor_id').eq('activo', true);
    if (error) throw error;
    return new Set((data || []).map((r) => String(r.visitor_id)));
  } catch (e) {
    console.warn('[VisitasAPI] no se pudo leer visitantes internos:', e);
    return new Set();
  }
}

async function cargarLeads(desde, hasta) {
  const { ini, fin } = rangoLima(desde, hasta);
  const internos = await idsInternos();
  const leads = await traerTodo(() =>
    supabase.from('leads').select('visitor_id').gte('creado_en', ini).lt('creado_en', fin).not('visitor_id', 'is', null)
  );
  return new Set(leads.map((l) => l.visitor_id).filter((id) => !internos.has(String(id))));
}

// ============================================================
export const VisitasAPI = {

  config: { incluirInternos: false },

  // ---------- Resumen ----------
  async resumen(desde, hasta, linea = null) {
    const rows = await traerTodo(() =>
      qVisitas('visitor_id, session_id, primera_visita, dispositivo', desde, hasta, linea));

    const visitantes = new Set(rows.map((v) => v.visitor_id).filter(Boolean));
    const nuevosSet = new Set(rows.filter((v) => v.primera_visita === true && v.visitor_id).map((v) => v.visitor_id));
    const sesiones = new Set(rows.map((v) => v.session_id).filter(Boolean));

    const porDispositivo = { movil: 0, tablet: 0, desktop: 0, otro: 0 };
    rows.forEach((v) => {
      if (porDispositivo[v.dispositivo] !== undefined) porDispositivo[v.dispositivo]++;
      else porDispositivo.otro++;
    });

    return {
      visitasTotales: rows.length,
      visitantesUnicos: visitantes.size,
      sesiones: sesiones.size,
      // Ahora son visitantes únicos (antes eran filas/páginas vistas)
      nuevos: nuevosSet.size,
      recurrentes: Math.max(0, visitantes.size - nuevosSet.size),
      porDispositivo
    };
  },

  // ---------- Evolución diaria (días sin datos = 0) ----------
  async porDia(desde, hasta, linea = null) {
    const rows = await traerTodo(() => qVisitas(`${COL_FECHA}, visitor_id`, desde, hasta, linea));
    const mapa = {};
    diasEntre(desde, hasta).forEach((d) => { mapa[d] = { dia: d, visitas: 0, vis: new Set() }; });
    rows.forEach((v) => {
      const d = diaLima(v[COL_FECHA]);
      if (!mapa[d]) mapa[d] = { dia: d, visitas: 0, vis: new Set() };
      mapa[d].visitas++;
      if (v.visitor_id) mapa[d].vis.add(v.visitor_id);
    });
    return Object.values(mapa)
      .map((d) => ({ dia: d.dia, visitas: d.visitas, visitantes: d.vis.size }))
      .sort((a, b) => a.dia.localeCompare(b.dia));
  },

  // ---------- Comportamiento (con sesiones reales) ----------
  async comportamiento(desde, hasta, linea = null) {
    const rows = await traerTodo(() =>
      qVisitas(`visitor_id, session_id, ${COL_FECHA}`, desde, hasta, linea).not('visitor_id', 'is', null));

    const totalVisitas = rows.length;
    const visitantes = new Set(rows.map((v) => v.visitor_id));
    const totalVisitantes = visitantes.size;
    const dias = Math.max(1, diasEntre(desde, hasta).length);

    if (totalVisitas === 0) {
      return {
        paginasPorVisitante: 0, paginasPorSesion: 0, tasaRebote: 0, duracionMediaSeg: 0,
        totalVisitantes: 0, totalVisitas: 0, rebotadores: 0, totalSesiones: 0, visitasPorDia: 0
      };
    }

    // Sesión = session_id; datos antiguos (sin session_id) = visitante + hora
    const sesiones = new Map();
    rows.forEach((v) => {
      const k = v.session_id || `${v.visitor_id}|${String(v[COL_FECHA]).slice(0, 13)}`;
      sesiones.set(k, (sesiones.get(k) || 0) + 1);
    });
    const totalSesiones = sesiones.size;
    const rebotadores = [...sesiones.values()].filter((n) => n === 1).length;

    // Duración: una medición por visita (máximo)
    let duracionMediaSeg = 0;
    try {
      const salidas = dedupSalidas(await traerTodo(() =>
        qEventos('visita_id, duracion_seg', desde, hasta, linea)
          .eq('tipo', 'pagina_salida').not('duracion_seg', 'is', null)));
      if (salidas.length) {
        duracionMediaSeg = Math.round(salidas.reduce((s, e) => s + (e.duracion_seg || 0), 0) / salidas.length);
      }
    } catch (e) {
      console.warn('[comportamiento] duración falló:', e);
    }

    const r1 = (n) => Math.round(n * 10) / 10;
    return {
      paginasPorVisitante: r1(totalVisitas / totalVisitantes),
      paginasPorSesion: r1(totalVisitas / totalSesiones),
      tasaRebote: Math.round((rebotadores / totalSesiones) * 100),
      duracionMediaSeg,
      totalVisitantes,
      totalVisitas,
      rebotadores,
      totalSesiones,
      visitasPorDia: r1(totalVisitas / dias)
    };
  },

  // ---------- Tops (todos aceptan `linea` como último parámetro) ----------
  async topPaginas(desde, hasta, limite = 10, linea = null) {
    const rows = await traerTodo(() => qVisitas('pagina', desde, hasta, linea));
    return topConteo(rows, (v) => (v.pagina || '').split('?')[0])
      .slice(0, limite).map(([pagina, visitas]) => ({ pagina, visitas }));
  },

  async topProductos(desde, hasta, limite = 10, linea = null) {
    const rows = await traerTodo(() =>
      qVisitas('producto_sku', desde, hasta, linea).not('producto_sku', 'is', null));
    return topConteo(rows, (v) => v.producto_sku)
      .slice(0, limite).map(([sku, visitas]) => ({ sku, visitas }));
  },

  async topProductosPorLinea(desde, hasta, linea = null, limite = 10) {
    const rows = await traerTodo(() =>
      qVisitas('producto_sku, linea', desde, hasta, linea).not('producto_sku', 'is', null));
    const conteo = {};
    rows.forEach((v) => {
      const key = `${v.producto_sku}|${v.linea || 'sin-linea'}`;
      if (!conteo[key]) conteo[key] = { sku: v.producto_sku, linea: v.linea || 'sin-linea', visitas: 0 };
      conteo[key].visitas++;
    });
    return Object.values(conteo).sort((a, b) => b.visitas - a.visitas).slice(0, limite);
  },

  async topOrigenes(desde, hasta, limite = 10, linea = null) {
    const rows = await traerTodo(() =>
      qVisitas('utm_source', desde, hasta, linea).not('utm_source', 'is', null));
    return topConteo(rows, (v) => v.utm_source)
      .slice(0, limite).map(([origen, visitas]) => ({ origen, visitas }));
  },

  async topCampanas(desde, hasta, limite = 10, linea = null) {
    const rows = await traerTodo(() =>
      qVisitas('utm_campaign', desde, hasta, linea).not('utm_campaign', 'is', null));
    return topConteo(rows, (v) => v.utm_campaign)
      .slice(0, limite).map(([campaign, visitas]) => ({ campaign, visitas }));
  },

  async topReferrers(desde, hasta, limite = 10, linea = null) {
    const rows = await traerTodo(() => qVisitas('referrer', desde, hasta, linea));
    return topConteo(rows, (v) => v.referrer || 'Directo')
      .slice(0, limite).map(([referrer, visitas]) => ({ referrer, visitas }));
  },

  async recientes(desde, hasta, limite = 20, linea = null) {
    const { data, error } = await qVisitas('*', desde, hasta, linea)
      .order(COL_FECHA, { ascending: false }).limit(limite);
    if (error) throw error;
    return data || [];
  },

  // ---------- Eventos ----------
  async kpisEventos(desde, hasta, linea = null) {
    const rows = await traerTodo(() =>
      qEventos('tipo, duracion_seg, scroll_max, visitor_id, visita_id', desde, hasta, linea));

    const salidas = dedupSalidas(rows.filter((r) => r.tipo === 'pagina_salida'));
    const prom = (campo) => salidas.length
      ? Math.round(salidas.reduce((s, r) => s + (r[campo] || 0), 0) / salidas.length) : 0;
    const cuenta = (tipo) => rows.filter((r) => r.tipo === tipo).length;

    return {
      totalSalidas: salidas.length,
      dwellPromedioSeg: prom('duracion_seg'),
      scrollPromedioPct: prom('scroll_max'),
      busquedas: cuenta('busqueda'),
      clickCotizar: cuenta('click_cotizar'),
      clickCargarMas: cuenta('click_cargar_mas'),
      abrirProducto: cuenta('abrir_producto'),
      leadCreado: cuenta('lead_creado')
    };
  },

  async topBusquedasSinResultados(desde, hasta, limite = 10, linea = null) {
    const rows = await traerTodo(() => qEventos('datos', desde, hasta, linea).eq('tipo', 'busqueda'));
    const sinRes = rows.filter((e) => e.datos && e.datos.termino && (e.datos.resultados || 0) === 0);
    return topConteo(sinRes, (e) => e.datos.termino)
      .slice(0, limite).map(([termino, busquedas]) => ({ termino, busquedas }));
  },

  async engagementPorPagina(desde, hasta, linea = null, limite = 10) {
    const rows = dedupSalidas(await traerTodo(() =>
      qEventos('visita_id, pagina, duracion_seg, scroll_max', desde, hasta, linea).eq('tipo', 'pagina_salida')));

    const g = {};
    rows.forEach((e) => {
      const p = (e.pagina || '').split('?')[0];
      if (!g[p]) g[p] = { visitas: 0, dwell: 0, scroll: 0 };
      g[p].visitas++;
      g[p].dwell += e.duracion_seg || 0;
      g[p].scroll += e.scroll_max || 0;
    });
    return Object.entries(g).map(([pagina, d]) => ({
      pagina,
      visitas: d.visitas,
      dwellPromedio: Math.round(d.dwell / d.visitas),
      scrollPromedio: Math.round(d.scroll / d.visitas)
    })).sort((a, b) => b.dwellPromedio - a.dwellPromedio).slice(0, limite);
  },

  async eventosRecientes(desde, hasta, limite = 20, linea = null) {
    const { data, error } = await qEventos('*', desde, hasta, linea)
      .order(COL_FECHA, { ascending: false }).limit(limite);
    if (error) throw error;
    return data || [];
  },

  async topProductosEventosPorLinea(desde, hasta, linea = null, limite = 10) {
    const rows = await traerTodo(() =>
      qEventos('producto_sku, linea', desde, hasta, linea)
        .eq('tipo', 'abrir_producto').not('producto_sku', 'is', null));
    const conteo = {};
    rows.forEach((e) => {
      const key = `${e.producto_sku}|${e.linea || 'sin-linea'}`;
      if (!conteo[key]) conteo[key] = { sku: e.producto_sku, linea: e.linea || 'sin-linea', clics: 0 };
      conteo[key].clics++;
    });
    return Object.values(conteo).sort((a, b) => b.clics - a.clics).slice(0, limite);
  },

  // ---------- Conversión ----------
  async tasaConversion(desde, hasta, linea = null) {
    const visitas = await traerTodo(() =>
      qVisitas('visitor_id', desde, hasta, linea).not('visitor_id', 'is', null));
    const visitantes = new Set(visitas.map((v) => v.visitor_id));
    const leadsUnicos = await cargarLeads(desde, hasta);
    const convertidos = [...visitantes].filter((v) => leadsUnicos.has(v)).length;

    return {
      totalVisitantes: visitantes.size,
      totalLeads: leadsUnicos.size,
      convertidos,
      tasaConversion: visitantes.size > 0 ? Math.round((convertidos / visitantes.size) * 1000) / 10 : 0
    };
  },

  async conversionDetallada(desde, hasta, linea = null) {
    const visitas = await traerTodo(() =>
      qVisitas(`visitor_id, linea, fuente, utm_source, referrer, ${COL_FECHA}`, desde, hasta, linea)
        .not('visitor_id', 'is', null));
    const leadsPorId = await cargarLeads(desde, hasta);

    const tasa = (conv, vis) => (vis > 0 ? Math.round((conv / vis) * 1000) / 10 : 0);
    const agrupar = (claveFn) => {
      const m = {};
      visitas.forEach((v) => {
        const k = claveFn(v);
        if (!k) return;
        if (!m[k]) m[k] = { vis: new Set(), conv: new Set() };
        m[k].vis.add(v.visitor_id);
        if (leadsPorId.has(v.visitor_id)) m[k].conv.add(v.visitor_id);
      });
      return m;
    };

    // Por línea
    const mLinea = agrupar((v) => (['catalogo', 'outlet', 'saldos'].includes(v.linea) ? v.linea : null));
    const porLinea = ['catalogo', 'outlet', 'saldos'].map((k) => {
      const d = mLinea[k] || { vis: new Set(), conv: new Set() };
      return { linea: k, visitantes: d.vis.size, convertidos: d.conv.size, tasa: tasa(d.conv.size, d.vis.size) };
    });

    // Por origen: fuente (v2) → utm_source → referrer → Directo
    const mOrigen = agrupar((v) => v.fuente || v.utm_source || v.referrer || 'Directo');
    const porOrigen = Object.entries(mOrigen).map(([origen, d]) => ({
      origen, visitantes: d.vis.size, convertidos: d.conv.size, tasa: tasa(d.conv.size, d.vis.size)
    })).sort((a, b) => b.tasa - a.tasa || b.visitantes - a.visitantes);

    // Por día (hora de Lima)
    const mDia = agrupar((v) => diaLima(v[COL_FECHA]));
    const porDia = Object.entries(mDia).map(([dia, d]) => ({
      dia, visitantes: d.vis.size, convertidos: d.conv.size, tasa: tasa(d.conv.size, d.vis.size)
    })).sort((a, b) => a.dia.localeCompare(b.dia));

    return { porLinea, porOrigen, porDia };
  },

  // ============================================================
  // v3 — Panel interactivo
  // ============================================================

  /**
   * Descarga UNA vez todo lo que el panel necesita para el rango (hora de Lima).
   * Los filtros, pestañas y comparaciones se calculan en memoria sobre este dataset
   * (ver visitas-metricas.js), sin volver a consultar a Supabase.
   */
  async dataset(desde, hasta) {
    const COLS_V = 'visita_id, visitor_id, session_id, recibido_en, pagina, linea, producto_sku, ' +
                   'referrer, utm_source, utm_medium, utm_campaign, fuente, dispositivo, primera_visita';
    const COLS_E = 'evento_id, visita_id, visitor_id, session_id, recibido_en, tipo, pagina, linea, ' +
                   'producto_sku, datos, duracion_seg, scroll_max, dispositivo';
    const { ini, fin } = rangoLima(desde, hasta);
    const internos = await idsInternos();

    const [visitas, eventos, leadsRaw] = await Promise.all([
      traerTodo(() => qVisitas(COLS_V, desde, hasta, null)),
      traerTodo(() => qEventos(COLS_E, desde, hasta, null)),
      traerTodo(() => supabase.from('leads').select('id, visitor_id, creado_en')
        .gte('creado_en', ini).lt('creado_en', fin).not('visitor_id', 'is', null))
    ]);
    const leads = leadsRaw.filter((l) => !internos.has(String(l.visitor_id)));
    return { desde, hasta, visitas, eventos, leads };
  },

  /**
   * Historial completo de UN visitante (sin límite de fechas).
   * De los leads solo se devuelve id, fecha y estado (nunca datos personales).
   */
  async ficha(visitorId) {
    const id = String(visitorId || '').trim();
    if (!id) throw new Error('Escribe un visitor_id');

    const visitas = await traerTodo(() => supabase.from('visitas_publicas')
      .select('visita_id, session_id, recibido_en, pagina, linea, producto_sku, referrer, utm_source, ' +
              'utm_campaign, fuente, dispositivo, primera_visita, es_interno, screen_width, screen_height, idioma')
      .eq('visitor_id', id));
    const eventos = await traerTodo(() => supabase.from('eventos_publicos')
      .select('evento_id, visita_id, session_id, recibido_en, tipo, pagina, linea, producto_sku, datos, ' +
              'duracion_seg, scroll_max, es_interno')
      .eq('visitor_id', id));

    let leads = [];
    try {
      const { data, error } = await supabase.from('leads').select('*').eq('visitor_id', id);
      if (!error) leads = (data || []).map((l) => ({ id: l.id, creado_en: l.creado_en, estado: l.estado || l.etapa || null }));
    } catch (e) { /* sin acceso a leads: se omite */ }

    let marcado = false;
    try {
      const { data } = await supabase.from('trafico_interno_visitantes')
        .select('visitor_id').eq('visitor_id', id).eq('activo', true).maybeSingle();
      marcado = !!data;
    } catch (e) { /* ignorar */ }

    return {
      id, visitas, eventos, leads,
      interno: marcado || visitas.some((v) => v.es_interno) || eventos.some((e) => e.es_interno)
    };
  }
};
