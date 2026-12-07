// familia/assets/js/tracking.js  ·  v2.1.0
// Tracking anónimo de páginas públicas · Gallos Mármol
//
// - Respeta Do Not Track y Global Privacy Control.
// - Sin cookies. Usa localStorage para: visitor_id, sesión y cola de reintentos.
// - Marca (o descarta) el tráfico interno de la empresa.
// - Sesiones con 30 min de inactividad, atribución por sesión, dwell por tiempo visible.
// - Cola de eventos con reintentos y deduplicación (evento_id / visita_id).
// - Tracking declarativo: <button data-track="click_whatsapp" data-track-sku="X">
//
// API pública:  GMTrack.evento(tipo, {sku, ...datos})  ·  window.trackEvento (alias)
// Marcar un navegador como interno:  abrir cualquier página con  ?gm_interno=1
// Quitar la marca:                   abrir cualquier página con  ?gm_interno=0

(function () {
  'use strict';
  if (window.__gmTracking) return;
  window.__gmTracking = true;

  // ============================================================
  // 0. PRIVACIDAD
  // ============================================================
  const dnt = navigator.doNotTrack === '1' ||
              window.doNotTrack === '1' ||
              navigator.msDoNotTrack === '1' ||
              navigator.globalPrivacyControl === true;
  if (dnt) return;

  // ============================================================
  // 1. CONFIGURACIÓN
  // ============================================================
  const VERSION = '2.1.0';

  const SUPABASE_URL = 'https://qfwhwolehgjomjanvydu.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFmd2h3b2xlaGdqb21qYW52eWR1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgzOTk2NTUsImV4cCI6MjEwMzk3NTY1NX0.zErWxdb561yQlmWwGXhrwCjYurUdZbaXQC7lpXZ5jz0';

  const CFG = {
    EP_VISITAS: `${SUPABASE_URL}/rest/v1/visitas_publicas`,
    EP_EVENTOS: `${SUPABASE_URL}/rest/v1/eventos_publicos`,
    EP_CONFIG:  `${SUPABASE_URL}/rest/v1/tracking_config?select=activo,activo_eventos&id=eq.1`,

    // 'marcar' = se envía con es_interno=true (recomendado: puedes verificar que funciona
    //            y las vistas lo excluyen). 'omitir' = no se envía nada.
    MODO_INTERNO: 'marcar',

    SESION_INACTIVIDAD_MS: 30 * 60 * 1000,
    CONFIG_TTL_MS: 5 * 60 * 1000,
    CONFIG_ERROR_TTL_MS: 60 * 1000,
    LOTE_MAX: 20,
    FLUSH_MS: 5000,
    PENDIENTES_MAX: 100,
    MAX_DWELL_SEG: 30 * 60,
    MAX_SALIDAS_POR_PAGINA: 10,
    MAX_ERRORES_JS: 3,
    MAX_DATOS_BYTES: 1500
  };

  const HEADERS = {
    'apikey': SUPABASE_ANON_KEY,
    'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
    'Prefer': 'resolution=ignore-duplicates,return=minimal'
  };

  // Claves de storage (las primeras se conservan para no perder visitantes existentes)
  const K = {
    visitor: 'gm_visitor_id',
    primerOrigen: 'gm_primer_origen',
    cfgVisitas: 'gm_tracking_activo',
    cfgEventos: 'gm_tracking_eventos_activo',
    cfgTs: 'gm_tracking_cache_ts',
    sid: 'gm_sid',
    sidTs: 'gm_sid_ts',
    primeraSid: 'gm_primera_sid',
    attr: 'gm_attr',
    interno: 'gm_interno',
    cola: 'gm_cola',
    legacy: 'gm_modo_compat'
  };

  const ORIGENES_VALIDOS = [
    'volante', 'instagram', 'facebook', 'tiktok', 'feria', 'whatsapp', 'camion',
    'planta', 'llamada', 'referido', 'email', 'google', 'qr', 'otro', 'web'
  ];
  // En producto.html, ?origen= indica la LÍNEA desde la que se llegó (no una fuente de marketing)
  const LINEAS_NAV = ['catalogo', 'outlet', 'saldos', 'saldos_exportacion'];
  const ORIGEN_ALIAS = {
    volantes: 'volante', ig: 'instagram', insta: 'instagram', fb: 'facebook',
    wa: 'whatsapp', wsp: 'whatsapp', 'e-mail': 'email', mail: 'email',
    camiones: 'camion', 'camión': 'camion', ferias: 'feria'
  };

  // ============================================================
  // 2. UTILIDADES
  // ============================================================
  const DEBUG = (() => { try { return new URLSearchParams(location.search).has('debug_tracking'); } catch { return false; } })();
  const log  = (...a) => { if (DEBUG) console.log('[tracking]', ...a); };
  const warn = (...a) => { if (DEBUG) console.warn('[tracking]', ...a); };

  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch {} }
  };

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  function qs(k) { try { return new URLSearchParams(location.search).get(k); } catch { return null; } }

  function esBot() {
    if (navigator.webdriver === true) return true;
    const ua = navigator.userAgent || '';
    return /bot|crawler|spider|crawling|headless|phantom|slurp|bingpreview|lighthouse|pagespeed|gtmetrix|facebookexternalhit|embedly/i.test(ua);
  }

  function getDispositivo() {
    const w = window.innerWidth || 0;
    if (w < 640) return 'movil';
    if (w < 1024) return 'tablet';
    return 'desktop';
  }

  function getSku() { return qs('sku') || null; }

  function getReferrer() {
    if (!document.referrer) return 'directo';
    try {
      const url = new URL(document.referrer);
      if (url.hostname === location.hostname) return null; // navegación interna
      return url.origin + url.pathname;
    } catch { return null; }
  }

  function getLinea() {
    const path = location.pathname;
    // producto.html: la línea la define ?origen= (NO usar data-linea, el módulo la cambia tarde)
    if (/producto/.test(path)) {
      const o = (qs('origen') || '').toLowerCase();
      return ['outlet', 'saldos', 'catalogo'].includes(o) ? o : 'catalogo';
    }
    const d = document.body && document.body.dataset && document.body.dataset.linea;
    if (d) return d;
    const cls = (document.body && document.body.className) || '';
    if (cls.includes('page-saldos')) return 'saldos';
    if (cls.includes('page-outlet')) return 'outlet';
    if (cls.includes('page-catalogo') || cls.includes('page-favoritos')) return 'catalogo';
    if (cls.includes('page-cotizacion')) return 'cotizacion';
    if (path.includes('saldos_exportacion')) return 'saldos';
    if (path.includes('outlet')) return 'outlet';
    if (path.includes('catalogo')) return 'catalogo';
    if (path.includes('cotizacion')) return 'cotizacion';
    return null;
  }

  // ============================================================
  // 3. TRÁFICO INTERNO
  // ============================================================
  // Capas (cliente): 1) marca manual ?gm_interno=1  2) sesión de staff de Supabase.
  // Capa servidor (SQL): IP de la oficina + lista de visitor_id internos.
  function procesarMarcaInterna() {
    try {
      const p = new URLSearchParams(location.search);
      if (!p.has('gm_interno')) return;
      const v = p.get('gm_interno');
      if (v === '1') ls.set(K.interno, '1');
      else if (v === '0') ls.del(K.interno);
      p.delete('gm_interno');
      const rest = p.toString();
      history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
      console.info(`[tracking] navegador ${v === '1' ? 'MARCADO como interno' : 'ya NO es interno'}.`);
    } catch {}
  }

  function detectarInterno() {
    if (ls.get(K.interno) === '1') return true;
    // Si alguien inició sesión con Supabase Auth en este mismo origen (panel admin),
    // es personal de la empresa. Los clientes del sitio público no inician sesión.
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (/^sb-.+-auth-token$/.test(k)) {
          const raw = localStorage.getItem(k);
          if (raw && raw.indexOf('access_token') !== -1) return true;
        }
      }
    } catch {}
    return false;
  }

  procesarMarcaInterna();
  let INTERNO = detectarInterno();
  const silenciado = () => INTERNO && CFG.MODO_INTERNO === 'omitir';

  // ============================================================
  // 4. VISITANTE, SESIÓN Y ATRIBUCIÓN
  // ============================================================
  function getVisitor() {
    let id = ls.get(K.visitor);
    if (id) return { id, nuevo: false };
    id = uuid();
    const ok = ls.set(K.visitor, id);
    return { id, nuevo: ok };
  }

  function getSesion() {
    const ahora = Date.now();
    let sid = ls.get(K.sid);
    const ts = parseInt(ls.get(K.sidTs) || '0', 10);
    let nueva = false;
    if (!sid || ahora - ts > CFG.SESION_INACTIVIDAD_MS) {
      sid = uuid();
      nueva = true;
      ls.set(K.sid, sid);
    }
    ls.set(K.sidTs, String(ahora));
    return { id: sid, nueva };
  }

  function normalizarOrigen(raw) {
    if (!raw) return null;
    const o = String(raw).toLowerCase().trim().replace(/\s+/g, '-');
    if (!o || LINEAS_NAV.includes(o)) return null;       // 'outlet', 'saldos'… son la línea, no una fuente
    if (ORIGENES_VALIDOS.includes(o)) return o;
    if (ORIGEN_ALIAS[o]) return ORIGEN_ALIAS[o];
    return o.replace(/[^a-z0-9_-]/g, '').slice(0, 40) || null;   // etiqueta propia: se conserva tal cual
  }

  function leerUtmsUrl() {
    const low = (k) => { const v = qs(k); return v ? String(v).toLowerCase().trim().slice(0, 100) : null; };
    return {
      utm_source: normalizarOrigen(qs('origen')) || normalizarOrigen(qs('utm_source')),
      utm_medium: low('utm_medium'),
      utm_campaign: low('utm_campaign'),
      utm_content: low('utm_content'),
      utm_term: low('utm_term')
    };
  }

  // Devuelve { fuente, tipo }: etiqueta (URL) > referrer > navegador interno de una app > directo
  function inferirFuente(utms, referrer) {
    if (utms.utm_source) return { fuente: utms.utm_source, tipo: 'etiqueta' };
    if (referrer && referrer !== 'directo') {
      const r = referrer.toLowerCase();
      let f = 'sitio_web';
      if (/google\./.test(r)) f = 'google';
      else if (/bing\.|duckduckgo\.|yahoo\.|ecosia\./.test(r)) f = 'buscador';
      else if (/instagram\./.test(r)) f = 'instagram';
      else if (/facebook\.|fb\.com|fb\.me|messenger\./.test(r)) f = 'facebook';
      else if (/tiktok\./.test(r)) f = 'tiktok';
      else if (/wa\.me|whatsapp\./.test(r)) f = 'whatsapp';
      return { fuente: f, tipo: 'referrer' };
    }
    // Sin etiqueta ni referrer: los navegadores internos de Instagram/Facebook/TikTok se identifican por el user-agent
    const ua = navigator.userAgent || '';
    if (/Instagram/i.test(ua)) return { fuente: 'instagram', tipo: 'app' };
    if (/FBAN|FBAV|FB_IAB/i.test(ua)) return { fuente: 'facebook', tipo: 'app' };
    if (/musical_ly|TikTok|BytedanceWebview/i.test(ua)) return { fuente: 'tiktok', tipo: 'app' };
    return { fuente: 'directo', tipo: 'directo' };
  }

  // La atribución vive solo durante la sesión (no se arrastra para siempre).
  function getAtribucion(sesion) {
    const actual = leerUtmsUrl();
    const hayUrl = Object.values(actual).some(Boolean);
    let guardada = null;
    try { guardada = JSON.parse(ls.get(K.attr) || 'null'); } catch {}

    if (!hayUrl && guardada && guardada.sid === sesion.id) {
      return Object.assign({}, guardada, { nueva: false });
    }
    const inf = inferirFuente(actual, getReferrer());
    const nuevo = Object.assign({ sid: sesion.id }, actual, { fuente: inf.fuente, fuente_tipo: inf.tipo });
    ls.set(K.attr, JSON.stringify(nuevo));
    return Object.assign({}, nuevo, { nueva: true });
  }

  // ============================================================
  // 5. CONFIG REMOTA (tracking_config) CON CACHÉ
  // ============================================================
  function leerCfgCache(respetarTtl) {
    const v = ls.get(K.cfgVisitas), e = ls.get(K.cfgEventos);
    if (v === null || e === null) return null;
    const ts = parseInt(ls.get(K.cfgTs) || '0', 10);
    if (respetarTtl && Date.now() - ts >= CFG.CONFIG_TTL_MS) return null;
    return { visitas: v === '1', eventos: e === '1' };
  }

  function guardarCfg(cfg, ttl) {
    ls.set(K.cfgVisitas, cfg.visitas ? '1' : '0');
    ls.set(K.cfgEventos, cfg.eventos ? '1' : '0');
    ls.set(K.cfgTs, String(Date.now() - (CFG.CONFIG_TTL_MS - ttl)));
  }

  async function obtenerConfig() {
    const cache = leerCfgCache(true);
    if (cache) return cache;
    try {
      const res = await fetch(CFG.EP_CONFIG, { headers: HEADERS, credentials: 'omit' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const d = await res.json();
      const cfg = { visitas: d && d[0] ? d[0].activo === true : false, eventos: d && d[0] ? d[0].activo_eventos !== false : true };
      guardarCfg(cfg, CFG.CONFIG_TTL_MS);
      return cfg;
    } catch (e) {
      warn('config no disponible, se asume activo (reintento en 1 min):', e);
      const cfg = { visitas: true, eventos: true };
      guardarCfg(cfg, CFG.CONFIG_ERROR_TTL_MS);
      return cfg;
    }
  }

  // ============================================================
  // 6. TRANSPORTE Y COLA
  // ============================================================
  const VISITA_ID = uuid(); // id de esta carga de página
  const estado = { cfg: null };
  let cola = [];
  let timer = null;

  // Columnas que ya existían antes de v2. Si Supabase rechaza las nuevas (400) porque falta ejecutar
  // los SQL de migración, se reenvía con estas para NO perder datos mientras se arregla.
  const CLAVES_ANTIGUAS = {
    visitas: ['pagina', 'linea', 'producto_sku', 'referrer', 'utm_source', 'utm_medium', 'utm_campaign',
      'utm_content', 'utm_term', 'dispositivo', 'screen_width', 'screen_height', 'pixel_ratio', 'visitor_id', 'primera_visita'],
    eventos: ['pagina', 'linea', 'producto_sku', 'tipo', 'datos', 'visitor_id', 'dispositivo', 'creado_en', 'duracion_seg', 'scroll_max']
  };
  const recortar = (filas, claves) => filas.map((f) => { const o = {}; claves.forEach((k) => { if (k in f) o[k] = f[k]; }); return o; });
  const modoCompat = () => Date.now() - parseInt(ls.get(K.legacy) || '0', 10) < 10 * 60 * 1000;
  let avisado400 = false;

  function post(endpoint, filas, columnaUnica) {
    return fetch(columnaUnica ? `${endpoint}?on_conflict=${columnaUnica}` : endpoint, {
      method: 'POST', headers: HEADERS, body: JSON.stringify(filas), keepalive: true, credentials: 'omit'
    });
  }

  // tipo: 'visitas' | 'eventos'
  async function enviar(endpoint, filas, columnaUnica, tipo) {
    const claves = CLAVES_ANTIGUAS[tipo];
    try {
      let res;
      if (claves && modoCompat()) res = await post(endpoint, recortar(filas, claves), null);
      else res = await post(endpoint, filas, columnaUnica);
      if (res.ok) { log('enviado OK →', endpoint.split('/').pop(), filas.length); return true; }

      if (res.status === 400 && claves && !modoCompat()) {
        if (!avisado400) {
          avisado400 = true;
          console.warn('[tracking] Supabase rechazó los datos nuevos (400). Falta ejecutar tracking_supabase.sql y tracking_v21.sql. ' +
            'Se reenvía en modo compatible (sin sesión ni fuente) para no perder visitas.');
        }
        if (DEBUG) res.text().then((t) => log('detalle del 400:', t));
        ls.set(K.legacy, String(Date.now()));
        const r2 = await post(endpoint, recortar(filas, claves), null);
        if (r2.ok) return true;
        return !(r2.status >= 500 || r2.status === 429 || r2.status === 408);
      }

      const reintentable = res.status >= 500 || res.status === 429 || res.status === 408;
      warn('rechazado', res.status);
      if (DEBUG) res.text().then((t) => log('detalle:', t));
      return !reintentable; // 4xx: no tiene sentido reintentar
    } catch (e) {
      warn('error de red:', e);
      return false;
    }
  }

  function guardarPendientes(filas) {
    let prev = [];
    try { prev = JSON.parse(ls.get(K.cola) || '[]'); } catch {}
    if (!Array.isArray(prev)) prev = [];
    ls.set(K.cola, JSON.stringify(prev.concat(filas).slice(-CFG.PENDIENTES_MAX)));
  }

  function tomarPendientes() {
    let p = [];
    try { p = JSON.parse(ls.get(K.cola) || '[]'); } catch {}
    ls.del(K.cola);
    return Array.isArray(p) ? p : [];
  }

  function eventosPausados() {
    const c = estado.cfg || leerCfgCache(false);
    return !!c && c.eventos === false;
  }

  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!cola.length) return;
    if (eventosPausados()) { cola = []; return; }
    const lote = cola.splice(0, cola.length);
    enviar(CFG.EP_EVENTOS, lote, 'evento_id', 'eventos').then((ok) => { if (!ok) guardarPendientes(lote); });
  }

  function encolar(fila) {
    if (silenciado()) return;
    cola.push(fila);
    if (cola.length >= CFG.LOTE_MAX) flush();
    else if (!timer) timer = setTimeout(() => { timer = null; flush(); }, CFG.FLUSH_MS);
  }

  // ============================================================
  // 7. EVENTOS
  // ============================================================
  const VISITOR = getVisitor();

  function construirEvento(tipo, sku, datos, extra) {
    let d = datos && Object.keys(datos).length ? datos : null;
    if (d) {
      try { if (JSON.stringify(d).length > CFG.MAX_DATOS_BYTES) d = { truncado: true }; } catch { d = null; }
    }
    return Object.assign({
      evento_id: uuid(),
      visita_id: VISITA_ID,
      session_id: getSesion().id,
      visitor_id: VISITOR.id,
      pagina: location.pathname + location.search,
      linea: getLinea(),
      producto_sku: sku || getSku(),
      tipo,
      datos: d,
      dispositivo: getDispositivo(),
      duracion_seg: null,
      scroll_max: null,
      es_interno: INTERNO,
      creado_en: new Date().toISOString()
    }, extra || {});
  }

  let ultimaBusq = { clave: '', t: 0 };
  let ultimoWaAbrir = 0;
  const sinTildes = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

  function trackEvento(tipo, datos) {
    if (!tipo || !/^[a-z0-9_]{2,40}$/.test(tipo)) { warn('tipo de evento inválido:', tipo); return; }
    if (eventosPausados()) return;
    const d = Object.assign({}, datos || {});
    const sku = d.sku || null; // se conserva también dentro de datos (el panel lee e.datos.sku)
    if (tipo === 'wa_abrir') {                       // un solo toque = un solo evento
      const ahoraWa = Date.now();
      if (ahoraWa - ultimoWaAbrir < 1200) return;
      ultimoWaAbrir = ahoraWa;
    }
    if ((tipo === 'busqueda' || tipo === 'busqueda_modelo') && d.termino) {
      const clave = tipo + '|' + sinTildes(d.termino);
      const ahora = Date.now();
      if (clave === ultimaBusq.clave && ahora - ultimaBusq.t < 8000) return;   // misma búsqueda ya registrada
      ultimaBusq = { clave, t: ahora };
    }
    encolar(construirEvento(tipo, sku, d));
    log('evento:', tipo, d);
  }

  // Tracking declarativo: data-track="tipo" + data-track-xxx="valor"
  document.addEventListener('click', (e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-track]') : null;
    if (!el) return;
    const datos = {};
    for (const a of el.attributes) {
      if (a.name.indexOf('data-track-') === 0) datos[a.name.slice(11).replace(/-/g, '_')] = a.value;
    }
    trackEvento(el.getAttribute('data-track'), datos);
  }, true);

  // ---------- WhatsApp ----------
  // Detecta: botón flotante (.wa-fab), botón de la barra móvil, [data-wa-open], y cualquier
  // apertura de wa.me / api.whatsapp.com (enlace o window.open). Guarda solo el número del
  // ASESOR (no el texto del mensaje, que puede contener datos del cliente).
  const WA_RE = /(?:wa\.me|api\.whatsapp\.com|web\.whatsapp\.com|whatsapp:\/\/)/i;
  const MAPS_RE = /maps\.app\.goo\.gl|google\.[a-z.]+\/maps|goo\.gl\/maps/i;
  let waUltimoChat = 0;
  function trackWaChat(url, via) {
    const t = Date.now();
    if (t - waUltimoChat < 1500) return;
    waUltimoChat = t;
    const m = String(url).match(/(?:wa\.me\/|phone=)\+?(\d{8,15})/i);
    trackEvento('wa_chat_abierto', { asesor: m ? m[1] : null, via });
  }
  const openOriginal = window.open;
  window.open = function (url) {
    try { if (url && WA_RE.test(String(url))) trackWaChat(url, 'window_open'); } catch {}
    return openOriginal.apply(this, arguments);
  };
  document.addEventListener('click', (e) => {
    const t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    const a = t.closest('a[href]');
    if (a && WA_RE.test(a.href)) trackWaChat(a.href, 'enlace');
    if (a && MAPS_RE.test(a.href)) trackEvento('mapa_abrir');
    const btn = t.closest('.wa-fab, #stickybar-btn-wa, [data-wa-open]');
    if (btn) {
      const boton = btn.getAttribute('data-wa-boton') || (btn.matches('.wa-fab') ? 'fab' : (btn.id === 'stickybar-btn-wa' ? 'barra_movil' : 'otro'));
      trackEvento('wa_abrir', { boton });
    }
  }, true);

  // ---------- Cambios en selects / casillas: data-track-change="evento" ----------
  document.addEventListener('change', (e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-track-change]') : null;
    if (!el) return;
    const datos = {};
    if (el.tagName === 'SELECT') datos.valor = String(el.value).slice(0, 40);
    else if (el.type === 'checkbox') datos.valor = el.checked ? 'si' : 'no';
    trackEvento(el.getAttribute('data-track-change'), datos);
  }, true);

  // ---------- Preguntas frecuentes: cualquier <details> con "faq" en su clase ----------
  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!d || d.tagName !== 'DETAILS' || !d.open || !/faq/i.test(d.className || '')) return;
    const sm = d.querySelector('summary');
    trackEvento('faq_pregunta', { pregunta: (sm ? sm.textContent : '').replace(/\s+/g, ' ').trim().slice(0, 80) });
  }, true);

  // ---------- Búsquedas ----------
  // Automático para <input type="search"> y <input data-track-search>.
  //   data-results-text="#contador"  → lee el número del contador de la página ("45 productos", "Mostrando 12 de 45")
  //   data-results=".tarjeta"        → alternativa: cuenta las tarjetas visibles
  //   data-track-field="nombre"      → nombre del campo (si contiene "modelo" se registra como busqueda_modelo)
  // O manualmente: GMTrack.busqueda('travertino', 12)
  function parseConteo(txt) {
    const t = String(txt || '').toLowerCase();
    const de = /\bde\s+(\d[\d.,]*)/.exec(t);                    // "Mostrando 12 de 45 resultados filtrados"
    const nums = de ? [de[1]] : (t.match(/\d[\d.,]*/g) || []);   // "150 productos · mostrando 12" → 150
    if (nums.length) {
      const n = parseInt(String(nums[0]).replace(/[.,]/g, ''), 10);
      return Number.isFinite(n) ? n : null;
    }
    return /sin resultados|no se encontr|ning[uú]n|no hay/.test(t) ? 0 : null;
  }
  function leerResultados(inp) {
    const selTxt = inp.getAttribute('data-results-text');
    if (selTxt) {
      const el = document.querySelector(selTxt);
      if (el) return { texto: el.textContent || '', n: parseConteo(el.textContent) };
    }
    const sel = inp.getAttribute('data-results');
    if (sel) {
      try { return { texto: null, n: [...document.querySelectorAll(sel)].filter((el) => el.getClientRects().length > 0).length }; } catch {}
    }
    return { texto: null, n: null };
  }
  function trackBusqueda(termino, resultados, campo) {
    const t = String(termino || '').toLowerCase().trim().replace(/\s+/g, ' ').slice(0, 80);
    if (t.length < 2) return;
    if (/@|\d{7,}/.test(t)) return;   // parece un correo o un teléfono: no se guarda (privacidad)
    const tipo = /modelo/i.test(campo || '') ? 'busqueda_modelo' : 'busqueda';
    trackEvento(tipo, { termino: t, resultados: Number.isFinite(resultados) ? resultados : null, campo: campo || null });
  }
  function enlazarBusqueda(inp) {
    if (inp.__gmBusq) return;
    inp.__gmBusq = true;
    const campo = inp.getAttribute('data-track-field') || inp.id || 'buscador';
    let tm = null, antes = null;
    const disparar = () => {
      tm = null;
      let intentos = 0;
      // Espera a que la página termine de filtrar (el contador deja de decir "Cargando" y cambia)
      const poll = () => {
        const r = leerResultados(inp);
        const listo = r.texto == null
          ? intentos >= 1
          : (!/cargando/i.test(r.texto) && (r.texto !== antes || intentos >= 12));
        if (listo) { trackBusqueda(inp.value, r.n, campo); return; }
        intentos++;
        setTimeout(poll, 250);
      };
      setTimeout(poll, 300);
    };
    inp.addEventListener('input', () => {
      if (tm === null) antes = leerResultados(inp).texto;   // estado ANTES de que la lista cambie
      clearTimeout(tm);
      tm = setTimeout(disparar, 1000);
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(tm); disparar(); } });
  }
  function enlazarBusquedas() {
    document.querySelectorAll('input[type="search"], input[data-track-search]').forEach(enlazarBusqueda);
  }

  // ---------- Adaptador del catálogo (outlet / saldos / catálogo) ----------
  // catalogo-core.js arma los ids con el prefijo de la línea (outlet-search, outlet-count, outlet-btn-filtros…).
  // Se mide leyendo esos ids/clases, sin modificar catalogo-core.js ni los HTML. Si algún día cambian,
  // el panel (Actividad → Estado del tracking) mostrará "Sin datos" en lugar de fallar en silencio.
  let adaptadorActivo = false;
  function iniciarAdaptadorCatalogo() {
    if (adaptadorActivo) return;
    const cont = document.querySelector('[id$="-count"]');
    const buscador = document.querySelector('input[id$="-search"]:not([id*="modelo"])');
    if (!cont || !buscador) return;
    adaptadorActivo = true;
    const texto = () => cont.textContent || '';

    // Búsquedas: se registran cuando el usuario termina de escribir o elige una sugerencia,
    // con la cantidad de resultados que muestra el contador de la página.
    const vigilar = (inp, campo) => {
      if (!inp) return;
      inp.__gmBusq = true;                              // evita el enlace automático genérico
      let tm = null, ultimo = '', esperas = 0;
      const registrar = () => {
        const q = sinTildes(inp.value);
        if (q.length < 2) { ultimo = ''; return; }
        if (q === ultimo) return;
        if (/cargando/i.test(texto()) && esperas++ < 15) { tm = setTimeout(registrar, 400); return; }
        esperas = 0; ultimo = q;
        trackBusqueda(q, parseConteo(texto()), campo);
      };
      const programar = (ms) => { clearTimeout(tm); esperas = 0; tm = setTimeout(registrar, ms || 1300); };
      inp.addEventListener('input', () => programar());
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') programar(500); });
      new MutationObserver(() => programar()).observe(cont, { childList: true, characterData: true, subtree: true });
      document.addEventListener('click', (e) => {
        if (e.target.closest && e.target.closest('.saldos-sug-item, [data-sugerencia]')) programar();
      }, true);
    };
    vigilar(buscador, buscador.id);
    vigilar(document.querySelector('input[id$="-modelo-search"]'), 'modelo');

    // Clics
    document.addEventListener('click', (e) => {
      const t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      const m = (sel) => t.closest(sel);
      if (m('[id$="-btn-aplicar"]')) return trackEvento('filtros_aplicar');
      if (m('[id$="-btn-limpiar"]')) return trackEvento('filtros_limpiar');
      if (m('[id$="-qr-btn"]')) return trackEvento('qr_abrir');
      if (m('[id$="-faq-fab"]')) return trackEvento('faq_abrir');
      if (m('#btn-como-funciona')) return trackEvento('info_como_funciona');
      if (m('#btn-como-llegar')) return trackEvento('info_como_llegar');
      if (m('#como-llegar-copiar')) return trackEvento('direccion_copiar');
      if (m('#btn-como-funciona-ver-productos')) return trackEvento('ver_productos_cta');
      if (m('[id$="-infinite-whatsapp"]')) {
        // El enlace "¿No encuentras lo que buscas?" abre el botón flotante por código; este evento va primero
        return trackEvento('wa_abrir', { boton: 'no_encuentro', termino: sinTildes(buscador.value).slice(0, 60) || null });
      }
      const chip = m('.saldos-familia-chip');
      if (chip) {
        const nombre = chip.getAttribute('data-familia') ? chip.textContent.replace(/\s*\d+\s*$/, '').replace(/\s+/g, ' ').trim() : 'todas';
        return trackEvento('familia_filtrar', { familia: nombre.slice(0, 60) });
      }
      const faceta = m('[data-faceta]');
      if (faceta && faceta.tagName !== 'SELECT') return trackEvento('filtro_usado', { filtro: faceta.getAttribute('data-faceta') });
      const sug = m('.saldos-sug-item[data-sku]');
      if (sug) return trackEvento('abrir_producto', { sku: sug.getAttribute('data-sku'), via: 'sugerencia' });
      const enlace = m('a[href*="sku="]');
      if (enlace && m('[id$="-grid"]')) {
        try {
          const sku = new URL(enlace.getAttribute('href'), location.href).searchParams.get('sku');
          trackEvento('abrir_producto', { sku, via: 'listado', con_busqueda: sinTildes(buscador.value).length >= 2 });
        } catch {}
      }
    }, true);

    // Cambios de orden y casillas
    document.addEventListener('change', (e) => {
      const el = e.target;
      if (!el || !el.matches) return;
      if (el.matches('select[id$="-orden"]')) trackEvento('orden_cambiar', { valor: String(el.value).slice(0, 40) });
      else if (el.matches('input[id$="solo-destacados"], input[id$="toggle-destacados"]')) trackEvento('solo_destacados', { valor: el.checked ? 'si' : 'no' });
      else if (el.matches('input[id$="toggle-stock"]')) trackEvento('solo_con_stock', { valor: el.checked ? 'si' : 'no' });
      else if (el.matches('select.saldos-select-dimension')) trackEvento('filtro_usado', { filtro: el.getAttribute('data-faceta') || 'medida' });
    }, true);
  }

  // Errores JS (máx. 3 por página, para detectar fallos reales de clientes)
  let erroresJs = 0;
  window.addEventListener('error', (e) => {
    if (erroresJs++ >= CFG.MAX_ERRORES_JS) return;
    trackEvento('error_js', {
      msg: String(e.message || '').slice(0, 160),
      src: String(e.filename || '').split('/').pop().slice(0, 60),
      line: e.lineno || null
    });
  });

  // ============================================================
  // 8. TIEMPO VISIBLE + SCROLL
  // ============================================================
  let visibleDesde = document.visibilityState === 'visible' ? Date.now() : null;
  let visibleAcumMs = 0;
  let scrollMaxPct = 0;
  let salidasEnviadas = 0;
  let ultimaSalida = '';

  function acumularVisible() {
    if (visibleDesde) { visibleAcumMs += Date.now() - visibleDesde; visibleDesde = null; }
  }
  function dwellSeg() {
    const ms = visibleAcumMs + (visibleDesde ? Date.now() - visibleDesde : 0);
    return Math.min(Math.round(ms / 1000), CFG.MAX_DWELL_SEG);
  }
  function calcularScrollPct() {
    try {
      const alto = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
      const vp = window.innerHeight;
      if (alto <= vp + 10) return 100;
      return Math.min(100, Math.round(((window.scrollY + vp) / alto) * 100));
    } catch { return 0; }
  }

  let scrollTs = 0;
  window.addEventListener('scroll', () => {
    const t = Date.now();
    if (t - scrollTs < 200) return;
    scrollTs = t;
    const p = calcularScrollPct();
    if (p > scrollMaxPct) scrollMaxPct = p;
  }, { passive: true });

  // Se envía una "foto" acumulada; en el servidor se usa el MAX por visita_id.
  function registrarSalida() {
    if (eventosPausados() || silenciado()) return;
    if (salidasEnviadas >= CFG.MAX_SALIDAS_POR_PAGINA) return;
    const seg = dwellSeg();
    if (seg < 1) return;
    const sello = seg + ':' + scrollMaxPct;
    if (sello === ultimaSalida) return;
    ultimaSalida = sello;
    salidasEnviadas++;
    cola.push(construirEvento('pagina_salida', null, null, { duracion_seg: seg, scroll_max: scrollMaxPct }));
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      acumularVisible();
      registrarSalida();
      flush();
    } else {
      visibleDesde = Date.now();
      getSesion(); // renueva la sesión al volver
    }
  });

  window.addEventListener('pagehide', () => {
    acumularVisible();
    registrarSalida();
    flush();
  });

  // ============================================================
  // 9. VISITA (page view)
  // ============================================================
  function enviarVisita(sesion, attr, primeraSesion) {
    const linea = getLinea();
    if (!linea) { warn('página sin línea, no se trackea:', location.pathname); return; }
    if (silenciado()) return;

    let tz = null;
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch {}

    const fila = {
      visita_id: VISITA_ID,
      session_id: sesion.id,
      visitor_id: VISITOR.id,
      pagina: location.pathname + location.search,
      linea,
      producto_sku: getSku(),
      referrer: getReferrer(),
      utm_source: attr.utm_source || null,
      utm_medium: attr.utm_medium || null,
      utm_campaign: attr.utm_campaign || null,
      utm_content: attr.utm_content || null,
      utm_term: attr.utm_term || null,
      fuente: attr.fuente || 'directo',
      fuente_tipo: attr.fuente_tipo || 'directo',
      primer_origen: ls.get(K.primerOrigen),
      dispositivo: getDispositivo(),
      screen_width: (window.screen && window.screen.width) || null,
      screen_height: (window.screen && window.screen.height) || null,
      pixel_ratio: window.devicePixelRatio || 1,
      idioma: navigator.language || null,
      zona_horaria: tz,
      primera_visita: primeraSesion,
      es_interno: INTERNO
    };

    enviar(CFG.EP_VISITAS, [fila], 'visita_id', 'visitas');
    log('visita:', fila);
  }

  // ============================================================
  // 10. INIT
  // ============================================================
  async function init() {
    if (esBot()) { log('bot detectado, no se trackea'); return; }

    const cfg = await obtenerConfig();
    estado.cfg = cfg;

    const sesion = getSesion();

    // Primera sesión del visitante (nuevo vs. recurrente). Visitantes previos a v2 → 'previo'.
    let pSid = ls.get(K.primeraSid);
    if (!pSid) {
      pSid = VISITOR.nuevo ? sesion.id : 'previo';
      ls.set(K.primeraSid, pSid);
    }
    const primeraSesion = pSid === sesion.id;

    const attr = getAtribucion(sesion);
    if (primeraSesion && attr.utm_source && !ls.get(K.primerOrigen)) ls.set(K.primerOrigen, attr.utm_source);

    if (cfg.visitas) enviarVisita(sesion, attr, primeraSesion);
    else log('tracking de visitas pausado');

    if (!cfg.eventos) { log('tracking de eventos pausado'); cola = []; ls.del(K.cola); return; }

    // Reintentar eventos que fallaron en cargas anteriores
    const pend = tomarPendientes();
    if (pend.length) { cola = pend.concat(cola); flush(); }

    iniciarAdaptadorCatalogo();
    enlazarBusquedas();
    let mt = null;
    new MutationObserver(() => { clearTimeout(mt); mt = setTimeout(enlazarBusquedas, 500); })
      .observe(document.body, { childList: true, subtree: true });

    if (attr.nueva && attr.utm_campaign) {
      trackEvento('campaign_landing', { utm_campaign: attr.utm_campaign, utm_source: attr.utm_source });
    }
  }

  // ============================================================
  // 11. API PÚBLICA
  // ============================================================
  window.GMTrack = {
    version: VERSION,
    evento: trackEvento,
    busqueda: (t, r, c) => trackBusqueda(t, r, c),
    esInterno: () => INTERNO,
    marcarInterno(valor) {
      if (valor) ls.set(K.interno, '1'); else ls.del(K.interno);
      INTERNO = detectarInterno();
      return INTERNO;
    },
    visitorId: () => VISITOR.id,
    sessionId: () => getSesion().id
  };
  // Compatibilidad con v1. Se protege: catalogo-core.js hace `window.trackEvento = suFuncion` y esa
  // función nunca llega a llamar al tracker, así que se ignoran las reasignaciones.
  try {
    Object.defineProperty(window, 'trackEvento', { configurable: true, get: () => trackEvento, set: () => {} });
  } catch { window.trackEvento = trackEvento; }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();