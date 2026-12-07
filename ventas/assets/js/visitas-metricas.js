// ventas/assets/js/visitas-metricas.js  ·  v2.1
// Funciones PURAS (sin DOM ni red): reciben un dataset ya descargado y calculan
// todas las métricas del panel. Se pueden probar con Node.
//
// dataset  = { desde, hasta, visitas[], eventos[], leads[] }
// catalogo = Map(sku → { nombre, familia, linea, stock, activo })   (opcional)

export const LIMA_MS = 5 * 3600 * 1000; // Perú: UTC-5, sin horario de verano

// ---------- Eventos ----------
// Exploración (no cuenta como contacto)
// Cómo usan el catálogo (outlet / saldos / catálogo) y la intención de visitar la tienda
export const USO_EVENTOS = {
  busqueda_modelo: 'Buscaron por modelo (filtro)', abrir_filtros: 'Abrieron los filtros',
  filtros_aplicar: 'Aplicaron filtros', filtros_limpiar: 'Limpiaron filtros',
  filtro_usado: 'Eligieron una opción de filtro', familia_filtrar: 'Filtraron por familia',
  orden_cambiar: 'Cambiaron el orden', solo_destacados: 'Activaron “Destacados”',
  solo_con_stock: 'Activaron “Solo con stock”', qr_abrir: 'Abrieron el escáner QR',
  faq_abrir: 'Abrieron las preguntas frecuentes', faq_pregunta: 'Leyeron una pregunta frecuente',
  info_como_funciona: 'Abrieron “¿Cómo funciona?”', ver_productos_cta: 'Tocaron “Ver productos”'
};
export const VISITA_EVENTOS = {
  info_como_llegar: 'Abrieron “¿Cómo llegar?”', mapa_abrir: 'Abrieron Google Maps', direccion_copiar: 'Copiaron la dirección'
};
export const EV_INTERACCION = new Set([
  'abrir_producto', 'busqueda', 'abrir_visor', 'zoom_visor', 'copiar_link',
  'compartir_whatsapp', 'favorito_add', 'ver_galeria',
  ...Object.keys(USO_EVENTOS), ...Object.keys(VISITA_EVENTOS)
]);
// Proceso de contacto por WhatsApp (botón flotante → formulario → asesor automático → chat).
// click_whatsapp / click_cotizar / lead_creado se mantienen solo por el histórico.
const EV_C_ABRIR = new Set(['wa_abrir', 'click_whatsapp', 'click_cotizar']);
const EV_C_FORM = new Set(['wa_form_inicio']);
const EV_C_ENVIADO = new Set(['wa_form_enviado', 'lead_creado', 'cotizacion_enviada']);
const EV_C_CHAT = new Set(['wa_chat_abierto']);
export const EV_INTENCION = new Set([...EV_C_ABRIR, ...EV_C_FORM, ...EV_C_ENVIADO, ...EV_C_CHAT]);

// ---------- Fechas (hora de Lima) ----------
export function fechaLima(d = new Date()) { return new Date(d.getTime() - LIMA_MS).toISOString().slice(0, 10); }
export function diaLima(iso) { return new Date(new Date(iso).getTime() - LIMA_MS).toISOString().slice(0, 10); }
export function sumarDias(fecha, n) {
  return new Date(new Date(fecha + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);
}
export function diasEntre(desde, hasta) {
  const out = [];
  let d = desde;
  while (d <= hasta && out.length < 400) { out.push(d); d = sumarDias(d, 1); }
  return out;
}
export function periodoAnterior(desde, hasta) {
  const n = diasEntre(desde, hasta).length;
  return { desde: sumarDias(desde, -n), hasta: sumarDias(desde, -1) };
}
export function delta(actual, previo) {
  if (previo == null || actual == null) return null;
  if (previo === 0) return actual === 0 ? 0 : null;
  return ((actual - previo) / previo) * 100;
}

// ---------- Utilidades ----------
const DISPOSITIVOS = ['desktop', 'movil', 'tablet'];
export const devKey = (d) => (DISPOSITIVOS.includes(d) ? d : 'otro');
const pathDe = (p) => String(p || '').split('?')[0];
const inc = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
const r1 = (n) => Math.round(n * 10) / 10;
const skey = (r) => r.session_id || `${r.visitor_id}|${String(r.recibido_en).slice(0, 13)}`;
const mediana = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * Línea REAL de una fila. En producto.html la línea es el parámetro ?origen=outlet|saldos|catalogo
 * de la URL; los registros antiguos guardaron "catalogo" por error, así que se corrige aquí.
 */
export function lineaDe(r) {
  const p = r.pagina || '';
  if (p.includes('producto')) {
    const m = /[?&]origen=(outlet|saldos|catalogo)(?:&|$)/.exec(p);
    if (m) return m[1];
  }
  return r.linea || null;
}

// ---------- Fuente de tráfico ----------
export const FUENTE_LABELS = {
  directo: 'Directo / sin etiqueta', sitio_web: 'Otro sitio web', buscador: 'Buscadores',
  google: 'Google', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok',
  whatsapp: 'WhatsApp', volante: 'Volante', feria: 'Feria', qr: 'Código QR',
  camion: 'Camión', planta: 'Planta', llamada: 'Llamada', email: 'Email',
  referido: 'Referido', web: 'Web'
};
export const TIPO_LABELS = {
  etiqueta: 'Enlace etiquetado', referrer: 'Sitio de origen', app: 'App del celular', directo: 'Sin información'
};
export function fuenteLabel(f) {
  if (!f) return '—';
  if (FUENTE_LABELS[f]) return FUENTE_LABELS[f];
  const t = String(f).replace(/[-_]+/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function fuenteDeReferrer(ref) {
  if (!ref || ref === 'directo') return 'directo';
  const r = String(ref).toLowerCase();
  if (/google\./.test(r)) return 'google';
  if (/bing\.|duckduckgo\.|yahoo\.|ecosia\./.test(r)) return 'buscador';
  if (/instagram\./.test(r)) return 'instagram';
  if (/facebook\.|fb\.com|fb\.me|messenger\./.test(r)) return 'facebook';
  if (/tiktok\./.test(r)) return 'tiktok';
  if (/wa\.me|whatsapp\./.test(r)) return 'whatsapp';
  return 'sitio_web';
}
// "otro" viene del error antiguo (origen=outlet guardado como fuente): se ignora y se infiere del referrer
const valida = (x) => (x && x !== 'otro' ? x : null);
export function fuenteDe(v) {
  return valida(v.fuente) || valida(v.utm_source) || fuenteDeReferrer(v.referrer);
}
export function fuenteTipoDe(v) {
  if (v.fuente_tipo) return v.fuente_tipo;
  if (valida(v.utm_source)) return 'etiqueta';
  return fuenteDeReferrer(v.referrer) === 'directo' ? 'directo' : 'referrer';
}
export function skuDe(e) { return e.producto_sku || (e.datos && e.datos.sku) || null; }

// pagina_salida puede llegar varias veces por visita: se queda el máximo
export function dedupSalidas(rows) {
  const mapa = new Map();
  let n = 0;
  rows.forEach((r) => {
    const k = r.visita_id || `legacy-${n++}`;
    const a = mapa.get(k);
    if (!a) mapa.set(k, { ...r });
    else {
      a.duracion_seg = Math.max(a.duracion_seg || 0, r.duracion_seg || 0);
      a.scroll_max = Math.max(a.scroll_max || 0, r.scroll_max || 0);
      a.recibido_en = r.recibido_en;
    }
  });
  return [...mapa.values()];
}

// ---------- Filtros cruzados ----------
export function aplicarFiltros(ds, f = {}) {
  const { linea = '', dispositivo = '', fuente = '', sku = '' } = f;

  const fuenteSes = new Map();
  if (fuente) {
    ds.visitas.forEach((v) => {
      if (v.session_id && !fuenteSes.has(v.session_id)) fuenteSes.set(v.session_id, fuenteDe(v));
    });
  }

  const V = ds.visitas.filter((v) =>
    (!linea || lineaDe(v) === linea) &&
    (!dispositivo || devKey(v.dispositivo) === dispositivo) &&
    (!fuente || fuenteDe(v) === fuente) &&
    (!sku || v.producto_sku === sku));

  const E = ds.eventos.filter((e) =>
    (!linea || lineaDe(e) === linea) &&
    (!dispositivo || devKey(e.dispositivo) === dispositivo) &&
    (!sku || skuDe(e) === sku) &&
    (!fuente || (e.session_id && fuenteSes.get(e.session_id) === fuente)));

  let L = ds.leads;
  if (linea || dispositivo || fuente || sku) {
    const vs = new Set(V.map((v) => v.visitor_id));
    L = L.filter((l) => vs.has(l.visitor_id));
  }
  return { desde: ds.desde, hasta: ds.hasta, V, E, L };
}

// ---------- Cálculo principal ----------
export function calcular(F, cat = null) {
  const { V, E, L, desde, hasta } = F;
  const leadSet = new Set(L.map((l) => l.visitor_id));

  const visitantes = new Map();
  const sesiones = new Map();
  const nuevosSet = new Set();
  const dias = new Map();
  diasEntre(desde, hasta).forEach((d) => dias.set(d, { dia: d, visitas: 0, vis: new Set() }));
  const disp = { movil: 0, tablet: 0, desktop: 0, otro: 0 };
  const cPag = new Map(), cUtm = new Map(), cCamp = new Map(), cRef = new Map();
  const prod = new Map();
  const porLineaVis = new Map();
  let sinEtiqueta = 0;

  const nuevoProd = (sku) => ({ sku, lineas: new Map(), vistas: 0, vis: new Set(), contactosVis: new Set(), inter: 0, clics: 0 });

  // ---- 1) visitas ----
  V.forEach((v) => {
    const vid = v.visitor_id || 'sin-id';
    const lin = lineaDe(v);

    let a = visitantes.get(vid);
    if (!a) {
      a = {
        id: vid, visitas: 0, sesiones: new Set(), skus: new Set(), lineas: new Set(),
        primera: v.recibido_en, ultima: v.recibido_en, dispositivo: v.dispositivo,
        fuente: fuenteDe(v), eventos: 0, interaccion: 0, intencion: 0, dwell: 0, maxPag: 0
      };
      visitantes.set(vid, a);
    }
    a.visitas++;
    a.ultima = v.recibido_en;
    a.dispositivo = v.dispositivo;
    if (lin) a.lineas.add(lin);
    if (v.producto_sku) a.skus.add(v.producto_sku);

    const k = skey(v);
    let s = sesiones.get(k);
    if (!s) {
      s = {
        k, visitor: vid, paginas: 0, inicio: v.recibido_en, fuente: fuenteDe(v), tipo: fuenteTipoDe(v),
        dispositivo: devKey(v.dispositivo), landing: pathDe(v.pagina), interact: false, contacto: false, dwell: 0
      };
      sesiones.set(k, s);
    }
    s.paginas++;
    a.sesiones.add(k);

    if (v.primera_visita === true && v.visitor_id) nuevosSet.add(vid);

    const d = diaLima(v.recibido_en);
    if (!dias.has(d)) dias.set(d, { dia: d, visitas: 0, vis: new Set() });
    const dd = dias.get(d);
    dd.visitas++;
    dd.vis.add(vid);

    disp[devKey(v.dispositivo)]++;
    inc(cPag, pathDe(v.pagina));
    if (valida(v.utm_source)) inc(cUtm, v.utm_source); else sinEtiqueta++;
    if (v.utm_campaign) inc(cCamp, v.utm_campaign);
    inc(cRef, v.referrer && v.referrer !== 'directo' ? v.referrer : 'Directo');

    if (lin) {
      if (!porLineaVis.has(lin)) porLineaVis.set(lin, new Set());
      porLineaVis.get(lin).add(vid);
    }
    if (v.producto_sku) {
      let p = prod.get(v.producto_sku);
      if (!p) { p = nuevoProd(v.producto_sku); prod.set(v.producto_sku, p); }
      p.vistas++;
      p.vis.add(vid);
      if (lin) inc(p.lineas, lin);
    }
  });

  sesiones.forEach((s) => {
    const a = visitantes.get(s.visitor);
    if (a && s.paginas > a.maxPag) a.maxPag = s.paginas;
  });

  // ---- 2) eventos ----
  const evCount = new Map();
  const busq = new Map();
  const S = { abrir: new Set(), form: new Set(), enviado: new Set(), chat: new Set() };
  const porBoton = new Map(), porAsesor = new Map(), porLineaCont = new Map(), porPaginaCont = new Map();
  let waEventosAbrir = 0;
  const usoMap = new Map(), faqMap = new Map(), ordMap = new Map(), filtroMap = new Map(), famFiltroMap = new Map();
  const visitaVis = new Set();

  E.forEach((e) => {
    const t = e.tipo;
    inc(evCount, t);
    const s = sesiones.get(skey(e));
    const a = visitantes.get(e.visitor_id);
    const d = e.datos || {};
    const esInt = EV_INTENCION.has(t);

    if (s && (esInt || EV_INTERACCION.has(t))) s.interact = true;
    if (s && esInt) s.contacto = true;
    if (a) {
      a.eventos++;
      if (esInt) a.intencion++;
      if (EV_INTERACCION.has(t)) a.interaccion++;
    }

    if (EV_C_ABRIR.has(t)) {
      S.abrir.add(e.visitor_id);
      waEventosAbrir++;
      inc(porBoton, d.boton || 'sin_dato');
      inc(porLineaCont, lineaDe(e) || 'sin-linea');
      inc(porPaginaCont, pathDe(e.pagina));
    }
    if (USO_EVENTOS[t] || VISITA_EVENTOS[t]) {
      let u = usoMap.get(t);
      if (!u) { u = { tipo: t, eventos: 0, vis: new Set() }; usoMap.set(t, u); }
      u.eventos++; u.vis.add(e.visitor_id);
      if (VISITA_EVENTOS[t] && visitantes.has(e.visitor_id)) visitaVis.add(e.visitor_id);
    }
    if (t === 'faq_pregunta' && d.pregunta) inc(faqMap, d.pregunta);
    if (t === 'orden_cambiar' && d.valor) inc(ordMap, d.valor);
    if (t === 'filtro_usado' && d.filtro) inc(filtroMap, d.filtro);
    if (t === 'familia_filtrar' && d.familia) inc(famFiltroMap, d.familia);
    if (EV_C_FORM.has(t)) S.form.add(e.visitor_id);
    if (EV_C_ENVIADO.has(t)) S.enviado.add(e.visitor_id);
    if (EV_C_CHAT.has(t)) S.chat.add(e.visitor_id);
    if (t === 'wa_chat_abierto' || t === 'wa_form_enviado') {
      const as = d.asesor || 'sin_dato';
      let r = porAsesor.get(as);
      if (!r) { r = { asesor: as, chats: 0, enviados: 0 }; porAsesor.set(as, r); }
      if (t === 'wa_chat_abierto') r.chats++; else r.enviados++;
    }

    const sku = skuDe(e);
    if (sku) {
      let p = prod.get(sku);
      if (!p) { p = nuevoProd(sku); prod.set(sku, p); }
      if (EV_INTERACCION.has(t)) p.inter++;
      if (t === 'abrir_producto') p.clics++;
      if (esInt) p.contactosVis.add(e.visitor_id);
      const lin = lineaDe(e);
      if (lin && !p.vistas) inc(p.lineas, lin);
    }

    if (t === 'busqueda' && d.termino) {
      const term = String(d.termino).toLowerCase().trim();
      if (term) {
        let b = busq.get(term);
        if (!b) { b = { termino: term, busquedas: 0, sinRes: 0, sinMedir: 0 }; busq.set(term, b); }
        b.busquedas++;
        if (typeof d.resultados === 'number') { if (d.resultados === 0) b.sinRes++; }
        else b.sinMedir++;
      }
    }
  });

  // ---- 3) salidas (tiempo / scroll): una por visita ----
  const salidas = dedupSalidas(E.filter((e) => e.tipo === 'pagina_salida'));
  const engMap = new Map();
  salidas.forEach((x) => {
    const a = visitantes.get(x.visitor_id);
    if (a) a.dwell += x.duracion_seg || 0;
    const s = sesiones.get(skey(x));
    if (s) s.dwell = Math.max(s.dwell, x.duracion_seg || 0);
    const p = pathDe(x.pagina);
    let g = engMap.get(p);
    if (!g) { g = { pagina: p, visitas: 0, dwell: 0, scroll: 0 }; engMap.set(p, g); }
    g.visitas++;
    g.dwell += x.duracion_seg || 0;
    g.scroll += x.scroll_max || 0;
  });
  const dwellProm = salidas.length ? Math.round(salidas.reduce((t, x) => t + (x.duracion_seg || 0), 0) / salidas.length) : 0;
  const scrollProm = salidas.length ? Math.round(salidas.reduce((t, x) => t + (x.scroll_max || 0), 0) / salidas.length) : 0;

  // ---- 4) rebote "real": 1 página, sin ninguna interacción y menos de 10 s ----
  const esRebote = (s) => s.paginas === 1 && !s.interact && s.dwell < 10;
  const nSes = sesiones.size;
  const rebotadores = [...sesiones.values()].filter(esRebote).length;

  // ---- 5) embudo de contacto (visitantes únicos, cada paso incluye al siguiente) ----
  const enV = (set) => new Set([...set].filter((id) => visitantes.has(id)));
  const chat = enV(S.chat);
  const enviado = new Set([...enV(S.enviado), ...chat, ...[...leadSet].filter((id) => visitantes.has(id))]);
  const form = new Set([...enV(S.form), ...enviado]);
  const abrir = new Set([...enV(S.abrir), ...form]);
  const nVis = visitantes.size;

  let explor = 0;
  const filasVisitantes = [...visitantes.values()].map((a) => {
    const lead = enviado.has(a.id);
    const tieneInt = a.intencion > 0 || lead;
    if (tieneInt || abrir.has(a.id) || a.maxPag >= 2 || a.skus.size > 0 || a.interaccion > 0) explor++;
    const score = a.intencion * 5 + Math.min(a.skus.size, 5) + (a.sesiones.size - 1) * 2 +
                  (a.dwell >= 120 ? 2 : 0) + Math.min(a.interaccion, 5) * 0.5;
    return {
      id: a.id, visitas: a.visitas, sesiones: a.sesiones.size, productos: a.skus.size,
      eventos: a.eventos, interaccion: a.interaccion, intencion: a.intencion, dwell: a.dwell,
      primera: a.primera, ultima: a.ultima, dispositivo: a.dispositivo, fuente: a.fuente,
      lineas: [...a.lineas], lead, score: r1(score)
    };
  });
  const calientes = filasVisitantes
    .filter((a) => !a.lead && (a.intencion > 0 || a.productos >= 3 || (a.sesiones >= 2 && a.productos >= 1)))
    .sort((a, b) => b.score - a.score);

  const funnel = [
    { k: 'visitantes', label: 'Visitantes', n: nVis },
    { k: 'exploraron', label: 'Exploraron (2+ páginas, producto o interacción)', n: explor },
    { k: 'abrieron', label: 'Abrieron WhatsApp', n: abrir.size },
    { k: 'enviaron', label: 'Dejaron sus datos (lead)', n: enviado.size }
  ];
  const contactoPasos = [
    { k: 'abrir', label: 'Abrieron WhatsApp (botón flotante)', n: abrir.size },
    { k: 'form', label: 'Empezaron a llenar sus datos', n: form.size },
    { k: 'enviado', label: 'Enviaron sus datos (lead creado)', n: enviado.size },
    { k: 'chat', label: 'Abrieron el chat con su asesor', n: chat.size }
  ];
  const abandono = Math.max(0, abrir.size - enviado.size);

  // tiempo desde la primera visita hasta dejar los datos (mediana, minutos)
  const difs = [];
  L.forEach((l) => {
    const a = visitantes.get(l.visitor_id);
    if (!a) return;
    const m = (new Date(l.creado_en) - new Date(a.primera)) / 60000;
    if (m >= 0) difs.push(m);
  });

  // ---- 6) fuentes, landings y dispositivos (por sesión) ----
  const agrupaSes = (claveFn) => {
    const m = new Map();
    sesiones.forEach((s) => {
      const k = claveFn(s);
      let g = m.get(k);
      if (!g) { g = { k, sesiones: 0, vis: new Set(), rebotes: 0, paginas: 0, contactos: 0, conv: new Set(), tipos: new Map() }; m.set(k, g); }
      g.sesiones++; g.vis.add(s.visitor); g.paginas += s.paginas;
      if (esRebote(s)) g.rebotes++;
      if (s.contacto) g.contactos++;
      if (enviado.has(s.visitor)) g.conv.add(s.visitor);
      inc(g.tipos, s.tipo);
    });
    return [...m.values()].map((g) => ({
      k: g.k, sesiones: g.sesiones, visitantes: g.vis.size,
      rebote: g.sesiones ? Math.round((g.rebotes / g.sesiones) * 100) : 0,
      paginasPorSesion: g.sesiones ? r1(g.paginas / g.sesiones) : 0,
      contactos: g.contactos, tasaContacto: g.sesiones ? r1((g.contactos / g.sesiones) * 100) : 0,
      convertidos: g.conv.size, tasaLead: g.vis.size ? r1((g.conv.size / g.vis.size) * 100) : 0,
      tipo: [...g.tipos.entries()].sort((a, b) => b[1] - a[1])[0][0]
    })).sort((a, b) => b.sesiones - a.sesiones);
  };
  const fuentes = agrupaSes((s) => s.fuente).map((g) => ({ fuente: g.k, ...g }));
  const landings = agrupaSes((s) => s.landing).map((g) => ({ pagina: g.k, ...g }));
  const dispSes = agrupaSes((s) => s.dispositivo).map((g) => ({ dispositivo: g.k, ...g }));

  // ---- 7) mapa de calor: sesiones por día de semana y hora (Lima) ----
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0));
  let heatMax = 0, mejor = null;
  sesiones.forEach((s) => {
    const dow = (new Date(diaLima(s.inicio) + 'T12:00:00Z').getUTCDay() + 6) % 7; // lunes = 0
    const hr = new Date(new Date(s.inicio).getTime() - LIMA_MS).getUTCHours();
    heat[dow][hr]++;
    if (heat[dow][hr] > heatMax) { heatMax = heat[dow][hr]; mejor = { dow, hr, n: heatMax }; }
  });

  // ---- 8) conversión por línea y por día ----
  const convPorLinea = ['catalogo', 'outlet', 'saldos'].map((l) => {
    const set = porLineaVis.get(l) || new Set();
    const conv = [...set].filter((id) => enviado.has(id)).length;
    return { linea: l, visitantes: set.size, convertidos: conv, tasa: set.size ? r1((conv / set.size) * 100) : 0 };
  });
  const porDia = [...dias.values()].sort((a, b) => a.dia.localeCompare(b.dia)).map((d) => {
    const conv = [...d.vis].filter((id) => enviado.has(id)).length;
    return { dia: d.dia, visitas: d.visitas, visitantes: d.vis.size, convertidos: conv, tasa: d.vis.size ? r1((conv / d.vis.size) * 100) : 0 };
  });

  // ---- 9) productos y familias (con el catálogo si está disponible) ----
  const productos = [...prod.values()].map((p) => {
    const c = cat && cat.get(p.sku);
    const lineaTop = [...p.lineas.entries()].sort((a, b) => b[1] - a[1])[0];
    const sinStock = !!c && (c.activo === false || c.stock === 0);
    const contactos = p.contactosVis.size;
    return {
      sku: p.sku, nombre: c ? c.nombre : null, familia: c ? c.familia : null,
      linea: lineaTop ? lineaTop[0] : (c && c.linea) || 'sin-linea',
      stock: c ? c.stock : null, sinStock,
      vistas: p.vistas, visitantes: p.vis.size, interacciones: p.inter, clics: p.clics, contactos,
      tasaContacto: p.vis.size ? r1((contactos / p.vis.size) * 100) : 0
    };
  }).sort((a, b) => b.vistas - a.vistas);

  let familias = [];
  if (cat) {
    const fm = new Map();
    productos.forEach((p) => {
      const f = p.familia || 'Sin familia';
      let g = fm.get(f);
      if (!g) { g = { familia: f, vistas: 0, productos: 0, vis: new Set(), cont: new Set() }; fm.set(f, g); }
      g.vistas += p.vistas; g.productos++;
      prod.get(p.sku).vis.forEach((id) => g.vis.add(id));
      prod.get(p.sku).contactosVis.forEach((id) => g.cont.add(id));
    });
    familias = [...fm.values()].map((g) => ({
      familia: g.familia, vistas: g.vistas, productos: g.productos, visitantes: g.vis.size, contactos: g.cont.size,
      tasaContacto: g.vis.size ? r1((g.cont.size / g.vis.size) * 100) : 0
    })).sort((a, b) => b.vistas - a.vistas);
  }

  // ---- 10) KPIs ----
  const cnt = (t) => evCount.get(t) || 0;
  const bList = [...busq.values()];
  const kpis = {
    visitas: V.length, visitantes: nVis, sesiones: nSes,
    nuevos: nuevosSet.size, recurrentes: Math.max(0, nVis - nuevosSet.size),
    paginasPorSesion: nSes ? r1(V.length / nSes) : 0,
    paginasPorVisitante: nVis ? r1(V.length / nVis) : 0,
    rebotadores, tasaRebote: nSes ? Math.round((rebotadores / nSes) * 100) : 0,
    dwell: dwellProm, scroll: scrollProm,
    visitasPorDia: r1(V.length / Math.max(1, diasEntre(desde, hasta).length)),
    busquedas: cnt('busqueda'),
    busquedasSinRes: bList.reduce((t, b) => t + b.sinRes, 0),
    busquedasSinMedir: bList.reduce((t, b) => t + b.sinMedir, 0),
    waEventos: waEventosAbrir, waAbrieron: abrir.size,
    visitaFisica: visitaVis.size,
    waTotal: cnt('wa_abrir') + cnt('wa_form_inicio') + cnt('wa_form_enviado') + cnt('wa_chat_abierto'), waForm: form.size,
    enviaron: enviado.size, chats: chat.size,
    abandono, tasaAbandono: abrir.size ? Math.round((abandono / abrir.size) * 100) : 0,
    tiempoLeadMin: mediana(difs),
    convertidos: enviado.size, tasaConversion: nVis ? r1((enviado.size / nVis) * 100) : 0,
    totalEventos: E.length
  };

  const top = (map, kName) => [...map.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ [kName]: k, visitas: n }));
  const lst = (map, kName) => [...map.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ [kName]: k, cantidad: n }));

  return {
    kpis, porDia, dispositivos: disp, funnel, convPorLinea, fuentes, landings, dispSes, productos, familias,
    demandaSinStock: productos.filter((p) => p.sinStock && p.vistas > 0),
    topPaginas: top(cPag, 'pagina'), topOrigenes: top(cUtm, 'origen'),
    topCampanas: top(cCamp, 'campaign'), topReferrers: top(cRef, 'referrer'), sinEtiqueta,
    busquedas: bList.sort((a, b) => b.busquedas - a.busquedas),
    engagement: [...engMap.values()].map((g) => ({
      pagina: g.pagina, visitas: g.visitas,
      dwellPromedio: Math.round(g.dwell / g.visitas), scrollPromedio: Math.round(g.scroll / g.visitas)
    })).sort((a, b) => b.visitas - a.visitas),
    tiposEvento: [...evCount.entries()].sort((a, b) => b[1] - a[1]).map(([tipo, n]) => ({ tipo, cantidad: n })),
    contacto: {
      pasos: contactoPasos, abandono, tasaAbandono: kpis.tasaAbandono,
      porBoton: lst(porBoton, 'boton'),
      porAsesor: [...porAsesor.values()].sort((a, b) => (b.chats + b.enviados) - (a.chats + a.enviados)),
      porLinea: lst(porLineaCont, 'linea'), porPagina: lst(porPaginaCont, 'pagina')
    },
    uso: Object.entries(USO_EVENTOS).map(([tipo, label]) => ({
      tipo, label, eventos: (usoMap.get(tipo) || { eventos: 0 }).eventos, visitantes: usoMap.get(tipo) ? usoMap.get(tipo).vis.size : 0
    })).sort((a, b) => b.eventos - a.eventos),
    visitaTienda: Object.entries(VISITA_EVENTOS).map(([tipo, label]) => ({
      tipo, label, eventos: (usoMap.get(tipo) || { eventos: 0 }).eventos, visitantes: usoMap.get(tipo) ? usoMap.get(tipo).vis.size : 0
    })),
    faqs: top(faqMap, 'pregunta').map((x) => ({ pregunta: x.pregunta, veces: x.visitas })),
    ordenes: top(ordMap, 'orden').map((x) => ({ orden: x.orden, veces: x.visitas })),
    filtrosUsados: top(filtroMap, 'filtro').map((x) => ({ filtro: x.filtro, veces: x.visitas })),
    familiasFiltradas: top(famFiltroMap, 'familia').map((x) => ({ familia: x.familia, veces: x.visitas })),
    heat: { matriz: heat, max: heatMax, mejor },
    visitantes: filasVisitantes, calientes
  };
}

// ---------- Hallazgos automáticos ----------
const DIAS_SEMANA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

export function generarInsights(M, Mp) {
  const k = M.kpis, out = [];
  const nom = (p) => (p.nombre ? `${p.nombre} (${p.sku})` : p.sku);

  if (k.visitas === 0) return [{ tipo: 'info', texto: 'No hay visitas en el rango seleccionado (o todas fueron tráfico interno).' }];

  if (Mp && Mp.kpis.visitas > 0) {
    const d = delta(k.visitas, Mp.kpis.visitas);
    if (d != null && d >= 20) out.push({ tipo: 'ok', texto: `Las visitas subieron ${Math.round(d)}% frente al periodo anterior.` });
    if (d != null && d <= -20) out.push({ tipo: 'alerta', texto: `Las visitas bajaron ${Math.abs(Math.round(d))}% frente al periodo anterior.` });
  }

  const agotados = M.demandaSinStock.filter((p) => p.vistas >= 3).slice(0, 3);
  if (agotados.length) {
    out.push({ tipo: 'alerta', texto: `Demanda sin stock: ${agotados.map((p) => `${nom(p)} (${p.vistas} vistas)`).join(', ')}. Hay clientes mirando algo que no puedes vender.` });
  }

  const sinContacto = M.productos.filter((p) => !p.sinStock && p.vistas >= 10 && p.contactos === 0).slice(0, 3);
  if (sinContacto.length && k.waTotal > 0) {
    out.push({ tipo: 'info', texto: `Mucho interés pero ningún contacto: ${sinContacto.map((p) => `${nom(p)} (${p.vistas} vistas)`).join(', ')}. Revisa fotos, precio o descripción.` });
  }

  const f10 = M.fuentes.filter((f) => f.visitantes >= 10 && f.fuente !== 'directo');
  const mejor = [...f10].sort((a, b) => b.tasaLead - a.tasaLead)[0];
  if (mejor && mejor.tasaLead > 0) out.push({ tipo: 'ok', texto: `Mejor fuente por leads: ${fuenteLabel(mejor.fuente)} (${mejor.tasaLead}% de sus visitantes dejó datos).` });
  const sinLeads = f10.filter((f) => f.convertidos === 0).sort((a, b) => b.sesiones - a.sesiones)[0];
  if (sinLeads) out.push({ tipo: 'info', texto: `${fuenteLabel(sinLeads.fuente)} trae ${sinLeads.sesiones} sesiones pero ningún lead en este periodo.` });

  const bSin = M.busquedas.filter((b) => b.sinRes > 0)[0];
  if (bSin) out.push({ tipo: 'alerta', texto: `Buscaron “${bSin.termino}” ${bSin.sinRes} ${bSin.sinRes === 1 ? 'vez' : 'veces'} sin encontrar resultados: ¿falta ese producto o un nombre alternativo?` });

  if (k.waAbrieron >= 5 && k.tasaAbandono >= 40) {
    out.push({ tipo: 'alerta', texto: `${k.abandono} de ${k.waAbrieron} visitantes que abrieron WhatsApp no enviaron sus datos (${k.tasaAbandono}%). Revisa si el formulario es largo o falla en celular.` });
  }
  if (k.waTotal === 0 && k.visitas >= 20) {
    out.push({ tipo: 'info', texto: 'No llegan eventos del botón de WhatsApp en este rango. Si el botón sí se usa, falta conectar el tracking (ver pestaña Contacto).' });
  }

  const m = M.dispSes.find((d) => d.dispositivo === 'movil'), dsk = M.dispSes.find((d) => d.dispositivo === 'desktop');
  if (m && dsk && m.sesiones >= 20 && dsk.sesiones >= 20 && m.rebote - dsk.rebote >= 15) {
    out.push({ tipo: 'info', texto: `En celular el rebote es ${m.rebote}% vs ${dsk.rebote}% en computadora: revisa la experiencia móvil.` });
  }

  if (k.visitaFisica >= 3) {
    out.push({ tipo: 'ok', texto: `${k.visitaFisica} visitantes mostraron intención de ir a la tienda (abrieron “¿Cómo llegar?”, Google Maps o copiaron la dirección).` });
  }

  if (M.heat.mejor && M.heat.max >= 3) {
    const h = M.heat.mejor;
    out.push({ tipo: 'info', texto: `Mayor tráfico: ${DIAS_SEMANA[h.dow]} entre las ${h.hr}:00 y las ${h.hr + 1}:00 (hora de Lima).` });
  }
  return out.slice(0, 7);
}