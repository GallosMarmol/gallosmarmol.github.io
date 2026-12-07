// ============================================================
// assets/js/catalogo-core.js
// Núcleo compartido para catálogo, outlet y saldos.
// Sin cotización, sin carrito, sin favoritos.
// Solo listado + filtros + búsqueda + WhatsApp.
// ============================================================

import {
  CatalogoAPI,
  LineasConfigAPI
} from '../../../shared/js/supabase-client.js';

import {
  productCardHtml,
  escapeHtml,
  escapeAttr,
  convertirUrlGoogleDrive
} from './public.js';

import { initWhatsApp } from './whatsapp.js';

// ============================================================
// §0 — CONFIGURACIÓN GLOBAL
// ============================================================
const CFG = {
  linea: 'outlet',
  origen: 'outlet',
  porPagina: 12,
  debounceMs: 250,
  umbralChipsDimension: 20,
  storageKeys: {
    orden: 'gm.outlet.orden',
    vista: 'outlet_vista'
  },
  countdown: true,
  bloqueo: true,
  faqs: true,
  qr: true,
  sugerencias: true,
  filtrosPrecio: true,
  filtrosAvanzados: true,
  heroImgSelector: '.page-hero__bg-img',
  ctaScrollSelector: '.saldos-controls',

  labels: {
    titulo: 'Outlet · Gallos Mármol',
    tituloMantenimiento: 'Mantenimiento · Gallos Mármol',
    tituloProximamente: 'Próximamente · Gallos Mármol',
    tituloFinalizado: 'Finalizado · Gallos Mármol',

    countdownLlegaEn: 'El outlet llega en',
    countdownAbreEl: 'El outlet abre oficialmente el',
    countdownDisponibleTermina: '¡Outlet disponible! Termina el',
    countdownDisponibleSinFin: '¡El outlet ya está disponible!',
    countdownFinalizoEl: 'El outlet finalizó el',

    mantenimientoTitulo: 'Estamos actualizando el outlet',
    mantenimientoTexto: 'Estamos mejorando la experiencia del outlet. Vuelve en unos minutos.',

    proximamenteKicker: 'Próximamente',
    proximamenteTitulo: 'El outlet está por llegar',
    proximamenteTexto: 'Muy pronto podrás acceder a nuestras mejores ofertas.',

    finalizadoKicker: 'Finalizado',
    finalizadoTitulo: 'Esta sección ya no está disponible',
    finalizadoTexto: 'El outlet ya finalizó.',
    finalizadoTextoSufijo: 'Mientras tanto, explora nuestro catálogo y saldos disponibles.',

    ctaCatalogo: 'Ver catálogo',
    ctaCatalogoActual: 'Ver catálogo actual',
    ctaSaldos: 'Ver saldos',
    ctaSaldosExportacion: 'Ver saldos de exportación',
    ctaOutlet: 'Ver outlet',
    ctaOutletActual: 'Ver outlet actual'
  }
};

const ORDENES_VALIDAS = ['mayor-descuento', 'menor-precio', 'mayor-precio', 'recientes', 'a-z', 'orden'];

// ============================================================
// §0b — PRESETS DE LABELS POR LÍNEA
// ============================================================
const LABELS_POR_LINEA = {
  outlet: {
    titulo: 'Outlet · Gallos Mármol',
    tituloMantenimiento: 'Mantenimiento · Gallos Mármol',
    tituloProximamente: 'Próximamente · Gallos Mármol',
    tituloFinalizado: 'Finalizado · Gallos Mármol',
    countdownLlegaEn: 'El outlet llega en',
    countdownAbreEl: 'El outlet abre oficialmente el',
    countdownDisponibleTermina: '¡Outlet disponible! Termina el',
    countdownDisponibleSinFin: '¡El outlet ya está disponible!',
    countdownFinalizoEl: 'El outlet finalizó el',
    mantenimientoTitulo: 'Estamos actualizando el outlet',
    mantenimientoTexto: 'Estamos mejorando la experiencia del outlet. Vuelve en unos minutos.',
    proximamenteKicker: 'Próximamente',
    proximamenteTitulo: 'El outlet está por llegar',
    proximamenteTexto: 'Muy pronto podrás acceder a nuestras mejores ofertas.',
    finalizadoKicker: 'Finalizado',
    finalizadoTitulo: 'Esta sección ya no está disponible',
    finalizadoTexto: 'El outlet ya finalizó.',
    finalizadoTextoSufijo: 'Mientras tanto, explora nuestro catálogo y saldos disponibles.',
    ctaCatalogo: 'Ver catálogo',
    ctaCatalogoActual: 'Ver catálogo actual',
    ctaSaldos: 'Ver saldos',
    ctaSaldosExportacion: 'Ver saldos de exportación'
  },
  catalogo: {
    titulo: 'Catálogo · Gallos Mármol',
    tituloMantenimiento: 'Mantenimiento · Gallos Mármol',
    tituloProximamente: 'Próximamente · Gallos Mármol',
    tituloFinalizado: 'Finalizado · Gallos Mármol',
    countdownLlegaEn: 'El catálogo llega en',
    countdownAbreEl: 'El catálogo abre oficialmente el',
    countdownDisponibleTermina: '¡Catálogo disponible! Termina el',
    countdownDisponibleSinFin: '¡El catálogo ya está disponible!',
    countdownFinalizoEl: 'El catálogo finalizó el',
    mantenimientoTitulo: 'Estamos actualizando el catálogo',
    mantenimientoTexto: 'Estamos mejorando la experiencia del catálogo. Vuelve en unos minutos.',
    proximamenteKicker: 'Próximamente',
    proximamenteTitulo: 'El catálogo está por llegar',
    proximamenteTexto: 'Muy pronto podrás acceder a nuestro catálogo completo.',
    finalizadoKicker: 'Finalizado',
    finalizadoTitulo: 'Esta sección ya no está disponible',
    finalizadoTexto: 'El catálogo ya finalizó.',
    finalizadoTextoSufijo: 'Mientras tanto, explora nuestro outlet y saldos disponibles.',
    ctaCatalogo: 'Ver catálogo',
    ctaCatalogoActual: 'Ver catálogo actual',
    ctaOutlet: 'Ver outlet',
    ctaOutletActual: 'Ver outlet actual',
    ctaSaldos: 'Ver saldos',
    ctaSaldosExportacion: 'Ver saldos de exportación'
  },
  saldos: {
    titulo: 'Saldos de exportación · Gallos Mármol',
    tituloMantenimiento: 'Mantenimiento · Gallos Mármol',
    tituloProximamente: 'Próximamente · Gallos Mármol',
    tituloFinalizado: 'Finalizado · Gallos Mármol',
    countdownLlegaEn: 'Los saldos de exportación llegan en',
    countdownAbreEl: 'Los saldos de exportación abren oficialmente el',
    countdownDisponibleTermina: '¡Disponibles! Terminan el',
    countdownDisponibleSinFin: '¡Los saldos de exportación ya están disponibles!',
    countdownFinalizoEl: 'Los saldos de exportación finalizaron el',
    mantenimientoTitulo: 'Estamos actualizando los saldos de exportación',
    mantenimientoTexto: 'Estamos mejorando la experiencia de saldos de exportación. Vuelve en unos minutos.',
    proximamenteKicker: 'Próximamente',
    proximamenteTitulo: 'Los saldos de exportación están por llegar',
    proximamenteTexto: 'Muy pronto podrás acceder a nuestros saldos de exportación.',
    finalizadoKicker: 'Finalizado',
    finalizadoTitulo: 'Esta sección ya no está disponible',
    finalizadoTexto: 'Los saldos de exportación ya finalizaron.',
    finalizadoTextoSufijo: 'Mientras tanto, explora nuestro catálogo y outlet.',
    ctaCatalogo: 'Ver catálogo',
    ctaCatalogoActual: 'Ver catálogo actual',
    ctaOutlet: 'Ver outlet',
    ctaOutletActual: 'Ver outlet actual',
    ctaSaldos: 'Ver saldos',
    ctaSaldosExportacion: 'Ver saldos de exportación'
  }
};

// ============================================================
// §1 — UTILIDADES
// ============================================================
function debounce(fn, ms = CFG.debounceMs) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function normalizarTexto(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pareceSKU(termino) {
  if (!termino) return false;
  return /^[A-Z0-9]{6,}$/i.test(String(termino).trim());
}

function reducirPalabra(palabra) {
  if (!palabra || palabra.length <= 4) return palabra;
  if (palabra.endsWith('es') && palabra.length > 5) {
    const sinEs = palabra.slice(0, -2);
    if (sinEs.length >= 4 && /[aeiou]$/.test(sinEs)) return sinEs;
  }
  if (palabra.endsWith('s') && !palabra.endsWith('ss') && palabra.length > 4) {
    return palabra.slice(0, -1);
  }
  return palabra;
}

function tokensDe(str) {
  const norm = normalizarTexto(str);
  if (!norm) return [];
  return norm.split(' ').map(reducirPalabra).filter(Boolean);
}

function distanciaLevenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const m = [];
  for (let i = 0; i <= b.length; i++) m[i] = [i];
  for (let j = 0; j <= a.length; j++) m[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      m[i][j] = b.charAt(i - 1) === a.charAt(j - 1)
        ? m[i - 1][j - 1]
        : 1 + Math.min(m[i - 1][j - 1], m[i][j - 1], m[i - 1][j]);
    }
  }
  return m[b.length][a.length];
}

const SINONIMOS = {
  'marmol': ['marmol', 'marble'],
  'granito': ['granito', 'granite'],
  'cuarzo': ['cuarzo', 'quartz'],
  'travertino': ['travertino', 'travertine'],
  'porcelanato': ['porcelanato', 'porcelain', 'porcelanico'],
  'revestimiento': ['revestimiento', 'recubrimiento', 'revestir'],
  'moldura': ['moldura', 'molde', 'cornisa'],
  'baldosa': ['baldosa', 'baldosin', 'baldoson', 'tile', 'losa'],
  'losa': ['losa', 'slab', 'plancha'],
  'plancha': ['plancha', 'slab', 'losa'],
  'pulido': ['pulido', 'polished', 'brillante'],
  'mate': ['mate', 'matte', 'opaco'],
  'honed': ['honed', 'mate', 'apomazado'],
  'abujardado': ['abujardado', 'bushhammered'],
  'cepillado': ['cepillado', 'brushed'],
  'apomazado': ['apomazado', 'honed'],
  'blanco': ['blanco', 'white', 'bianco'],
  'negro': ['negro', 'black', 'nero'],
  'gris': ['gris', 'gray', 'grey', 'grigio'],
  'beige': ['beige', 'beis', 'crema'],
  'crema': ['crema', 'cream', 'beige'],
  'marron': ['marron', 'brown', 'cafe'],
  'piedra': ['piedra', 'stone', 'marmol', 'granito', 'cuarzo', 'travertino'],
  'natural': ['natural', 'stone', 'piedra'],
  'comercial': ['comercial', 'commercial', 'standard']
};

const SINONIMOS_AMPLIADOS = {
  'marmol':     ['marmol', 'marble', 'calcita', 'caliza', 'carrara', 'travertino'],
  'travertino': ['travertino', 'travertine', 'toba', 'tufo', 'romano', 'clasico'],
  'granito':    ['granito', 'granite', 'gneis', 'negra absoluto', 'absoluto'],
  'cuarzo':     ['cuarzo', 'quartz', 'cuarcita', 'silestone', 'compac'],
  'porcelanato':['porcelanato', 'porcelain', 'porcelanico', 'gres', 'gres porcelanico'],
  'gres':       ['gres', 'gres porcelanico', 'porcelanato', 'ceramica'],
  'ceramica':   ['ceramica', 'ceramic', 'gres', 'azulejo'],
  'pulido':     ['pulido', 'polished', 'brillante', 'espejo', 'lucido'],
  'mate':       ['mate', 'matte', 'opaco', 'satinado', 'honed'],
  'abujardado': ['abujardado', 'bushhammered', 'martelinado', 'picado'],
  'apomazado':  ['apomazado', 'honed', 'mate', 'satinado'],
  'flameado':   ['flameado', 'flamed', 'flame'],
  'cepillado':  ['cepillado', 'brushed', 'cepillado'],
  'envejecido': ['envejecido', 'antique', 'antiguo', 'rustico'],
  'cocina':     ['cocina', 'kitchen', 'mesada', 'encimera', 'tablero', 'countertop'],
  'bano':       ['bano', 'bath', 'ducha', 'lavabo', 'vanity'],
  'fachada':    ['fachada', 'facade', 'exterior', 'revestimiento exterior'],
  'piso':       ['piso', 'floor', 'suelo', 'baldosa', 'loseta'],
  'pared':      ['pared', 'wall', 'revestimiento', 'muro'],
  'escalera':   ['escalera', 'stairs', 'peldaño', 'grada'],
  'mesa':       ['mesa', 'table', 'tablero', 'top'],
  'blanco':     ['blanco', 'white', 'bianco', 'marfil', 'crema', 'hueso'],
  'negro':      ['negro', 'black', 'nero', 'azabache', 'carbon'],
  'gris':       ['gris', 'gray', 'grey', 'grigio', 'plomo', 'grafito'],
  'beige':      ['beige', 'beis', 'crema', 'arena', 'marfil'],
  'marron':     ['marron', 'brown', 'cafe', 'tierra', 'chocolate'],
  'rojo':       ['rojo', 'red', 'rosso', 'vino', 'burdeos'],
  'verde':      ['verde', 'green', 'verde', 'jade', 'esmeralda'],
  'azul':       ['azul', 'blue', 'azzurro', 'marino'],
  'dorado':     ['dorado', 'gold', 'oro', 'ambar'],
  'rosa':       ['rosa', 'pink', 'rosado', 'salmon'],
  'grande':     ['grande', 'large', 'xl', 'gran formato', 'slab'],
  'pequeno':    ['pequeno', 'small', 'mini', 'chico'],
  'grueso':     ['grueso', 'thick', 'espeso'],
  'fino':       ['fino', 'thin', 'delgado'],
  'cuadrado':   ['cuadrado', 'square', 'cuadrada'],
  'rectangular':['rectangular', 'rectangulo', 'rect']
};

Object.keys(SINONIMOS_AMPLIADOS).forEach(key => {
  const actual = SINONIMOS[key] || [];
  const nuevos = SINONIMOS_AMPLIADOS[key] || [];
  SINONIMOS[key] = Array.from(new Set([...actual, ...nuevos]));
});

const _cacheTokens = new Map();

function umbralFuzzy(len) {
  if (len <= 4) return 0;
  if (len <= 7) return 1;
  return 2;
}

function normalizarFonetico(s) {
  return String(s || '')
    .replace(/ll/g, 'y')
    .replace(/qu/g, 'k')
    .replace(/c([ei])/g, 's$1')
    .replace(/z/g, 's')
    .replace(/v/g, 'b');
}

function expandirTokens(tokens) {
  const out = new Set(tokens);
  tokens.forEach(t => {
    if (_cacheTokens.has(t)) {
      _cacheTokens.get(t).forEach(x => out.add(x));
      return;
    }
    const base = new Set([t]);
    const sinonimos = SINONIMOS[t];
    if (sinonimos) {
      sinonimos.forEach(s => base.add(reducirPalabra(normalizarTexto(s))));
    }
    _cacheTokens.set(t, base);
    base.forEach(x => out.add(x));
  });
  return Array.from(out);
}

function tokensMatchean(tokensBuscados, textoObjetivo) {
  if (!textoObjetivo) return false;
  const tokensObjetivo = tokensDe(textoObjetivo);
  if (tokensObjetivo.length === 0) return false;

  const tokensObjetivoFon = tokensObjetivo.map(t => normalizarFonetico(t));

  return tokensBuscados.every(tokenBuscado => {
    const variantes = expandirTokens([tokenBuscado]);
    return variantes.some(variante => {
      if (tokensObjetivo.some(t =>
        t.includes(variante) ||
        (variante.length >= 3 && variante.includes(t) && t.length >= 3)
      )) {
        return true;
      }

      const varianteFon = normalizarFonetico(variante);
      if (tokensObjetivoFon.some(t => t === varianteFon)) {
        return true;
      }

      const umbral = umbralFuzzy(variante.length);
      if (umbral === 0) return false;

      return tokensObjetivo.some(t => {
        if (Math.abs(t.length - variante.length) > umbral) return false;
        return distanciaLevenshtein(t, variante) <= umbral;
      });
    });
  });
}

function resaltarCoincidencias(textoYaEscapado, query) {
  if (!query || query.length < 2) return textoYaEscapado;
  if (!textoYaEscapado) return textoYaEscapado;

  const tokens = tokensDe(query).filter(t => t.length >= 2);
  if (tokens.length === 0) return textoYaEscapado;

  const pattern = tokens
    .map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .sort((a, b) => b.length - a.length)
    .join('|');

  const re = new RegExp(`(${pattern})`, 'gi');

  return textoYaEscapado.replace(re, '<mark class="srch-hl">$1</mark>');
}

const KEY_BUSQUEDAS_RECIENTES = () => `gm.${CFG.linea}.busquedas-recientes`;
const MAX_RECIENTES = 5;

function formatearMedidasProducto(p) {
  const f = (v, u) => {
    if (v == null || v === '') return null;
    const unidad = u || 'cm';
    const esPulgada = unidad === '"' || unidad === 'in' || unidad === 'pulg';
    return esPulgada ? `${v} pulg` : `${v} ${unidad}`;
  };

  const l = f(p._largo_original ?? p.largo, p._unidad_largo ?? p.unidad_largo_simbolo);
  const a = f(p._ancho_original ?? p.ancho, p._unidad_ancho ?? p.unidad_ancho_simbolo);
  const e = f(p._espesor_original ?? p.espesor, p._unidad_espesor ?? p.unidad_espesor_simbolo);

  const partes = [];
  if (l) partes.push(l);
  if (a) partes.push(a);
  if (e) partes.push(e);

  return partes.length > 0 ? partes.join(' × ') : null;
}

function guardarBusqueda(q) {
  const limpio = String(q || '').trim();
  if (limpio.length < 2) return;

  try {
    let arr = JSON.parse(localStorage.getItem(KEY_BUSQUEDAS_RECIENTES()) || '[]');
    if (!Array.isArray(arr)) arr = [];
    arr = arr.filter(x => normalizarTexto(x) !== normalizarTexto(limpio));
    arr.unshift(limpio);
    arr = arr.slice(0, MAX_RECIENTES);
    localStorage.setItem(KEY_BUSQUEDAS_RECIENTES(), JSON.stringify(arr));
  } catch (e) {}
}

function obtenerBusquedasRecientes() {
  try {
    const arr = JSON.parse(localStorage.getItem(KEY_BUSQUEDAS_RECIENTES()) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function eliminarBusqueda(q) {
  try {
    let arr = JSON.parse(localStorage.getItem(KEY_BUSQUEDAS_RECIENTES()) || '[]');
    if (!Array.isArray(arr)) return;
    arr = arr.filter(x => normalizarTexto(x) !== normalizarTexto(q));
    localStorage.setItem(KEY_BUSQUEDAS_RECIENTES(), JSON.stringify(arr));
  } catch (e) {}
}

const SRCH_ICONS = {
  producto: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/></svg>`,
  sku:      `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M3 9h18"/></svg>`,
  familia:  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
  material: `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5 12 2"/></svg>`,
  acabado:  `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18"/></svg>`,
  medida:   `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z"/><line x1="7" y1="9" x2="7" y2="15"/><line x1="11" y1="9" x2="11" y2="13"/><line x1="15" y1="9" x2="15" y2="15"/></svg>`,
  reciente: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`
};

function fechaLocalPE(d) {
  if (!d) return null;
  if (d instanceof Date) return isNaN(d.getTime()) ? null : d;

  const s = String(d).trim();

  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 5, 0, 0));
  }

  const f = new Date(s);
  return isNaN(f.getTime()) ? null : f;
}

function formatearFecha(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('es-PE', {
    day: 'numeric', month: 'long', year: 'numeric'
  });
}

// ============================================================
// §2 — FILTROS CENTRALIZADOS
// ============================================================
function stockDeProducto(p) {
  if (p.stock !== undefined && p.stock !== null) return Number(p.stock) || 0;
  if (Array.isArray(p.lineas)) {
    const l = p.lineas.find(x => x.linea === CFG.linea && x.activo !== false);
    if (l) return l.stock == null ? null : Number(l.stock);
  }
  return null;
}

function calcularDescuento(p) {
  const base = Number(p.precio_base ?? p.precio);
  const oferta = Number(p.precio_oferta);
  if (!base || !oferta || oferta >= base) return null;
  return Math.floor(((base - oferta) / base) * 100);
}

function precioFinal(p) {
  const oferta = Number(p.precio_oferta);
  if (oferta > 0) return oferta;
  const base = Number(p.precio_base ?? p.precio);
  if (base > 0) return base;
  return null;
}

function extraerMedidasDeQuery(q) {
  const norm = normalizarTexto(q);
  const patronPulgada = /(\d+(?:\.\d+)?)\s*(?:pulg|pulgada|pulgadas|in)\b/gi;
  const patronCm = /(\d+(?:\.\d+)?)\s*(?:cm|centimetro|centimetros)/gi;
  const patronMm = /(\d+(?:\.\d+)?)\s*(?:mm|milimetro|milimetros)/gi;
  const matchPulgada = [...norm.matchAll(patronPulgada)];
  const matchCm = [...norm.matchAll(patronCm)];
  const matchMm = [...norm.matchAll(patronMm)];
  if (matchPulgada.length === 0 && matchCm.length === 0 && matchMm.length === 0) return null;
  const valoresCm = [];
  matchPulgada.forEach(m => valoresCm.push(parseFloat(m[1]) * 2.54));
  matchCm.forEach(m => valoresCm.push(parseFloat(m[1])));
  matchMm.forEach(m => valoresCm.push(parseFloat(m[1]) * 0.1));
  return { valoresCm };
}

function matchMedidas(p, query) {
  const mq = extraerMedidasDeQuery(query);
  if (!mq) return null;
  const coincide = (valorCm) => {
    if (valorCm == null) return false;
    return mq.valoresCm.some(v => {
      const tol = v < 10 ? 0.15 : Math.max(v * 0.02, 0.5);
      return Math.abs(valorCm - v) <= tol;
    });
  };
  return coincide(p._largo_cm) || coincide(p._ancho_cm) || coincide(p._espesor_cm);
}

function matchBusqueda(p, q) {
  const norm = normalizarTexto(q);
  if (!norm) return true;
  if (pareceSKU(q)) {
    return String(p.sku || '').toUpperCase() === String(q).trim().toUpperCase();
  }
  const mm = matchMedidas(p, q);
  if (mm === true) return true;
  if (p._searchBlob && p._searchBlob.includes(norm)) return true;
  const campos = [
    p.nombre, p.sku, p.familia_nombre, p.material_nombre,
    p.acabado_nombre, p.calidad_nombre, p.borde_nombre,
    p.descripcion, p.modelo
  ];
  for (const c of campos) {
    if (c && normalizarTexto(c).includes(norm)) return true;
  }
  const tokensBuscados = tokensDe(q);
  if (tokensBuscados.length === 0) return true;
  for (const c of campos) {
    if (c && tokensMatchean(tokensBuscados, c)) return true;
  }
  return false;
}

function matchMulti(valor, lista) {
  return lista.length === 0 || lista.includes(valor);
}

function pasaFiltros(p, f) {
  if (!matchBusqueda(p, f.q)) return false;
  if (f.familia_id && p.familia_id !== f.familia_id) return false;
  if (!matchMulti(p.material_id, f.materiales)) return false;
  if (!matchMulti(p.acabado_id, f.acabados)) return false;
  if (f.largo.length && !f.largo.includes(p._largo_cm)) return false;
  if (f.ancho.length && !f.ancho.includes(p._ancho_cm)) return false;
  if (f.espesor.length && !f.espesor.includes(p._espesor_cm)) return false;
  if (f.soloDestacados && p.destacado !== true) return false;
  if (f.descuento != null) {
    const d = calcularDescuento(p);
    if (d == null || d < f.descuento) return false;
  }
  if (f.precioMin != null || f.precioMax != null) {
    const pr = precioFinal(p);
    if (pr == null) return false;
    if (f.precioMin != null && pr < f.precioMin) return false;
    if (f.precioMax != null && pr > f.precioMax) return false;
  }
  if (f.soloConStock) {
    const s = stockDeProducto(p);
    if (s === null || s <= 0) return false;
  }
  if (f.calidades.length && !f.calidades.includes(p.calidad_id)) return false;
  if (f.bordes.length && !f.bordes.includes(p.borde_id)) return false;
  if (f.modelo) {
    const q = normalizarTexto(f.modelo);
    if (!normalizarTexto(p.modelo || '').includes(q)) return false;
  }
  return true;
}

function fechaProducto(p) {
  const f = p.actualizado_en || p.creado_en;
  return f ? new Date(f).getTime() : 0;
}

function esDestacado(p) {
  if (!p) return false;
  const v = p.destacado;
  return v === true || v === 1 || v === '1' || v === 'true';
}

function valorOrden(p) {
  if (!p) return 999999;
  const n = Number(p.orden);
  return Number.isFinite(n) ? n : 999999;
}

function grupoPrecio(p) {
  const desc = calcularDescuento(p);
  if (desc != null && desc > 0) return 1;
  const pr = precioFinal(p);
  if (pr != null && pr > 0) return 2;
  return 3;
}

function desempateComun(a, b) {
  const fa = fechaProducto(a);
  const fb = fechaProducto(b);
  if (fa !== fb) return fb - fa;

  const cmp = String(a.nombre || '').localeCompare(
    String(b.nombre || ''),
    'es',
    { sensitivity: 'base' }
  );
  if (cmp !== 0) return cmp;

  const da = esDestacado(a) ? 1 : 0;
  const db = esDestacado(b) ? 1 : 0;
  return db - da;
}

function ordenarProductos(lista, orden) {
  const copia = [...lista];

  if (orden === 'mayor-descuento') {
    copia.sort((a, b) => {
      const ga = grupoPrecio(a);
      const gb = grupoPrecio(b);
      if (ga !== gb) return ga - gb;
      if (ga === 1) {
        const da = calcularDescuento(a) ?? 0;
        const db = calcularDescuento(b) ?? 0;
        if (da !== db) return db - da;
      }
      return desempateComun(a, b);
    });
    return copia;
  }

  if (orden === 'menor-precio') {
    copia.sort((a, b) => {
      const pa = precioFinal(a);
      const pb = precioFinal(b);
      const tieneA = pa != null && pa > 0;
      const tieneB = pb != null && pb > 0;
      if (tieneA !== tieneB) return tieneA ? -1 : 1;
      if (tieneA && tieneB && pa !== pb) return pa - pb;
      const fa = fechaProducto(a);
      const fb = fechaProducto(b);
      if (fa !== fb) return fb - fa;
      return String(a.nombre || '').localeCompare(
        String(b.nombre || ''),
        'es',
        { sensitivity: 'base' }
      );
    });
    return copia;
  }

  if (orden === 'mayor-precio') {
    copia.sort((a, b) => {
      const pa = precioFinal(a);
      const pb = precioFinal(b);
      const tieneA = pa != null && pa > 0;
      const tieneB = pb != null && pb > 0;
      if (tieneA !== tieneB) return tieneA ? -1 : 1;
      if (tieneA && tieneB && pa !== pb) return pb - pa;
      const fa = fechaProducto(a);
      const fb = fechaProducto(b);
      if (fa !== fb) return fb - fa;
      return String(a.nombre || '').localeCompare(
        String(b.nombre || ''),
        'es',
        { sensitivity: 'base' }
      );
    });
    return copia;
  }

  if (orden === 'recientes') {
    copia.sort((a, b) => {
      const fa = fechaProducto(a);
      const fb = fechaProducto(b);
      if (fa !== fb) return fb - fa;
      return String(a.nombre || '').localeCompare(
        String(b.nombre || ''),
        'es',
        { sensitivity: 'base' }
      );
    });
    return copia;
  }

  if (orden === 'a-z') {
    copia.sort((a, b) =>
      String(a.nombre || '').localeCompare(
        String(b.nombre || ''),
        'es',
        { sensitivity: 'base' }
      )
    );
    return copia;
  }

  if (orden === 'orden' || !orden) {
    copia.sort((a, b) => {
      const da = esDestacado(a) ? 1 : 0;
      const db = esDestacado(b) ? 1 : 0;
      if (da !== db) return db - da;
      const oa = valorOrden(a);
      const ob = valorOrden(b);
      if (oa !== ob) return oa - ob;
      return String(a.nombre || '').localeCompare(
        String(b.nombre || ''),
        'es',
        { sensitivity: 'base' }
      );
    });
    return copia;
  }

  if (orden) {
    console.warn(`[ordenarProductos] Criterio desconocido: "${orden}". Devolviendo sin ordenar.`);
  }
  return copia;
}

// ============================================================
// §3 — ESTADO
// ============================================================
let todosLosProductos = [];
let filtros = null;
let vista = 'grid';
let pagina = 1;
let resultadosFiltrados = [];
let countdownInterval = null;
let qrScanner = null;
let sugerenciaActiva = -1;
let precioSliderInstance = null;
let precioRangoGlobal = { min: 0, max: 0 };
let ultimoEstadoBloqueo = null;
let focusReturn = null;
let _memoFacetas = null;

let _infiniteObserver = null;
let _infiniteCargando = false;
let _infiniteTimeoutId = null;

function crearFiltrosIniciales() {
  let orden = 'mayor-descuento';
  try {
    const saved = localStorage.getItem(CFG.storageKeys.orden);
    if (ORDENES_VALIDAS.includes(saved)) orden = saved;
  } catch (e) {}
  return {
    q: '',
    familia_id: null,
    materiales: [],
    acabados: [],
    largo: [],
    ancho: [],
    espesor: [],
    soloDestacados: false,
    descuento: null,
    precioMin: null,
    precioMax: null,
    soloConStock: false,
    calidades: [],
    bordes: [],
    modelo: '',
    orden
  };
}

function resetFiltros() {
  filtros = crearFiltrosIniciales();
  filtros.orden = 'mayor-descuento';
  if ($search) $search.value = '';
  if ($soloDest) $soloDest.checked = false;
  if ($toggleStock) $toggleStock.checked = false;
  if ($toggleDestacados) $toggleDestacados.checked = false;
  if ($modeloSearch) $modeloSearch.value = '';
  if ($ordenSelect) $ordenSelect.value = 'mayor-descuento';
  try { localStorage.setItem(CFG.storageKeys.orden, 'mayor-descuento'); } catch (e) {}
  resetearSliderPrecio();
  aplicarFiltros();
}

// ============================================================
// §4 — REFERENCIAS DOM
// ============================================================
let $search, $sugerencias, $btnFiltros, $vistaGrid, $vistaLista, $soloDest,
  $count, $familias, $activos, $grid, $cargarMas, $btnCargarMas, $sheet,
  $sheetBackdrop, $sheetClose, $btnLimpiar, $btnAplicar, $btnTop, $contenido,
  $bloqueado, $precioSlider, $precioMinValor, $precioMaxValor, $precioReset,
  $toggleStock, $toggleDestacados, $modeloSearch, $ordenSelect, $qrModal, $qrStatus;

function cachearDom() {
  const $ = (id) => document.getElementById(`${CFG.linea}-${id}`);
  $search        = $('search');
  $sugerencias   = $('sugerencias');
  $btnFiltros    = $('btn-filtros');
  $vistaGrid     = $('vista-grid');
  $vistaLista    = $('vista-lista');
  $soloDest      = $('solo-destacados');
  $count         = $('count');
  $familias      = $('familias');
  $activos       = $('activos');
  $grid          = $('grid');
  $cargarMas     = $('cargar-mas');
  $btnCargarMas  = $('btn-cargar-mas');
  $sheet         = $('sheet');
  $sheetBackdrop = $('sheet-backdrop');
  $sheetClose    = $('sheet-close');
  $btnLimpiar    = $('btn-limpiar');
  $btnAplicar    = $('btn-aplicar');
  $contenido     = $('contenido');
  $bloqueado     = $('bloqueado');
  $precioSlider  = $('precio-slider');
  $precioMinValor= $('precio-min-valor');
  $precioMaxValor= $('precio-max-valor');
  $precioReset   = $('precio-reset');
  $toggleStock   = $('toggle-stock');
  $toggleDestacados = $('toggle-destacados');
  $modeloSearch  = $('modelo-search');
  $ordenSelect   = $('orden');

  $btnTop   = document.getElementById('btn-top');
  $qrModal  = document.getElementById('qr-modal');
  $qrStatus = document.getElementById('qr-status');

  const requeridos = [
    'search','grid','count','familias','sheet','sheet-backdrop',
    'sheet-close','btn-filtros','btn-aplicar','btn-limpiar',
    'contenido','bloqueado'
  ];
  const faltantes = requeridos.filter(id => !$(id));
  if (faltantes.length) {
    console.warn(`[catalogo-core:${CFG.linea}] Faltan IDs en el DOM:`, faltantes);
  }
}

// ============================================================
// §5 — RENDER
// ============================================================
function renderProductos() {
  if (!$grid) return;
  const totalMostrar = pagina * CFG.porPagina;
  const visibles = resultadosFiltrados.slice(0, totalMostrar);
  $grid.classList.toggle('saldos-productos--grid', vista === 'grid');
  $grid.classList.toggle('saldos-productos--lista', vista === 'lista');

  if (visibles.length === 0) {
    const esSKU = pareceSKU(filtros.q);
    const q = filtros.q || '';

    let sugerenciasTokens = [];
    if (q.length >= 2 && todosLosProductos.length > 0) {
      const tokens = tokensDe(q);
      sugerenciasTokens = tokens
        .map(t => ({
          token: t,
          count: todosLosProductos.filter(p => matchBusqueda(p, t)).length
        }))
        .filter(x => x.count > 0);
    }

    const svgIcon = esSKU
      ? `<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="9" y1="11" x2="13" y2="11"/></svg>`
      : `<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`;

    $grid.innerHTML = `
      <div class="saldos-empty" style="grid-column:1/-1;" aria-live="polite">
        <div class="saldos-empty__icon">${svgIcon}</div>
        <h3 class="saldos-empty__title">${esSKU ? 'SKU no encontrado' : 'Sin resultados'}</h3>
        <p class="saldos-empty__text">
          ${esSKU
            ? `No existe un producto con el SKU <strong>${escapeHtml(q)}</strong>. Verifica el código.`
            : `No encontramos productos para <strong>"${escapeHtml((q || 'estos filtros').trim() || 'estos filtros')}"</strong>.`}
        </p>
        ${sugerenciasTokens.length > 0 ? `
          <p style="margin-top:14px; font-size:13px; color:#6b6b6b;">¿Quisiste decir?</p>
          <div class="saldos-empty__sugerencias">
            ${sugerenciasTokens.map(x => `
              <button type="button" data-sugerencia="${escapeAttr(x.token)}">
                ${escapeHtml(x.token)} (${x.count})
              </button>
            `).join('')}
          </div>
        ` : ''}
        <button type="button" class="saldos-empty__btn" id="${CFG.linea}-empty-limpiar">
          ${esSKU ? 'Limpiar búsqueda' : 'Limpiar filtros'}
        </button>
      </div>`;

    document.getElementById(`${CFG.linea}-empty-limpiar`)?.addEventListener('click', resetFiltros);

    $grid.querySelectorAll('[data-sugerencia]').forEach(btn => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.sugerencia;
        if ($search) $search.value = t;
        filtros.q = t;
        guardarBusqueda(t);
        aplicarFiltros();
      });
    });

    if ($cargarMas) $cargarMas.style.display = 'none';
    actualizarEstadoInfinite();
    return;
  }

  const highlight = filtros.q && filtros.q.length >= 2 ? filtros.q : null;

  $grid.innerHTML = visibles.map(p =>
    productCardHtml(
      p,
      true,
      vista === 'lista' ? 'lista' : 'grid',
      CFG.origen,
      highlight ? { highlight } : {}
    )
  ).join('');

  actualizarEstadoInfinite();
}

function renderContador() {
  if (!$count) return;
  const total = todosLosProductos.length;
  const mostrados = resultadosFiltrados.length;
  const visibles = Math.min(pagina * CFG.porPagina, mostrados);

  let texto;
  if (mostrados === 0) {
    texto = 'Sin resultados';
  } else if (mostrados === total) {
    texto = `${mostrados} producto${mostrados !== 1 ? 's' : ''} · mostrando ${visibles}`;
  } else {
    texto = `Mostrando ${visibles} de ${mostrados} resultados filtrados`;
  }

  if ($count.textContent !== texto) {
    $count.textContent = texto;
    $count.classList.remove('is-updating');
    void $count.offsetWidth;
    $count.classList.add('is-updating');
  }
}

function renderFamilias() {
  if (!$familias) return;
  const pool = todosLosProductos.filter(p =>
    pasaFiltros(p, { ...filtros, familia_id: null })
  );
  const map = new Map();
  pool.forEach(p => {
    if (p.familia_id && p.familia_nombre) {
      const prev = map.get(p.familia_id);
      map.set(p.familia_id, { id: p.familia_id, nombre: p.familia_nombre, count: (prev?.count || 0) + 1 });
    }
  });
  const lista = Array.from(map.values()).sort((a, b) => a.nombre.localeCompare(b.nombre));
  $familias.innerHTML = `
    <button type="button" class="saldos-familia-chip ${!filtros.familia_id ? 'active' : ''}" data-familia="">
      Todas <span class="chip-count">${pool.length}</span>
    </button>
    ${lista.map(f => `
      <button type="button" class="saldos-familia-chip ${filtros.familia_id === f.id ? 'active' : ''}" data-familia="${escapeAttr(f.id)}">
        ${escapeHtml(f.nombre)} <span class="chip-count">${f.count}</span>
      </button>
    `).join('')}
  `;
  $familias.onclick = (e) => {
    const chip = e.target.closest('.saldos-familia-chip');
    if (!chip) return;
    filtros.familia_id = chip.dataset.familia || null;
    aplicarFiltros();
  };
}

function renderActivos() {
  if (!$activos) return;
  const chips = [];
  if (filtros.descuento != null) chips.push({ key: 'descuento', label: `Descuento ≥ ${filtros.descuento}%` });
  if (filtros.precioMin != null || filtros.precioMax != null) {
    const min = filtros.precioMin != null ? `S/ ${filtros.precioMin}` : 'S/ 0';
    const max = filtros.precioMax != null ? `S/ ${filtros.precioMax}` : '∞';
    chips.push({ key: 'precio', label: `Precio: ${min} – ${max}` });
  }
  if (filtros.soloConStock) chips.push({ key: 'soloConStock', label: 'Solo con stock' });
  filtros.calidades.forEach(id => {
    const c = todosLosProductos.find(p => p.calidad_id === id);
    chips.push({ key: 'calidad', value: id, label: c?.calidad_nombre || 'Calidad' });
  });
  filtros.bordes.forEach(id => {
    const b = todosLosProductos.find(p => p.borde_id === id);
    chips.push({ key: 'borde', value: id, label: b?.borde_nombre || 'Borde' });
  });
  if (filtros.modelo) chips.push({ key: 'modelo', label: `Modelo: "${filtros.modelo}"` });
  if (filtros.familia_id) {
    const fam = todosLosProductos.find(p => p.familia_id === filtros.familia_id);
    chips.push({ key: 'familia_id', label: fam?.familia_nombre || 'Familia' });
  }
  filtros.materiales.forEach(id => {
    const m = todosLosProductos.find(p => p.material_id === id);
    chips.push({ key: 'material', value: id, label: m?.material_nombre || 'Material' });
  });
  filtros.acabados.forEach(id => {
    const a = todosLosProductos.find(p => p.acabado_id === id);
    chips.push({ key: 'acabado', value: id, label: a?.acabado_nombre || 'Acabado' });
  });
  const fmtDim = (dim, val) => {
    const prod = todosLosProductos.find(p => p[`_${dim}_cm`] === val);
    const cm = Math.round(val * 10) / 10;
    if (!prod) return `${cm} cm`;
    const unidad = prod[`_unidad_${dim}`] || 'cm';
    const original = prod[`_${dim}_original`];
    if (unidad === 'cm') return `${cm} cm`;
    const esPulgada = unidad === '"' || unidad === 'in' || unidad === 'pulg';
    return `${original}${esPulgada ? '"' : ` ${unidad}`} (${cm} cm)`;
  };
  filtros.largo.forEach(v => chips.push({ key: 'largo', value: v, label: `Largo: ${fmtDim('largo', v)}` }));
  filtros.ancho.forEach(v => chips.push({ key: 'ancho', value: v, label: `Ancho: ${fmtDim('ancho', v)}` }));
  filtros.espesor.forEach(v => chips.push({ key: 'espesor', value: v, label: `Espesor: ${fmtDim('espesor', v)}` }));
  if (filtros.soloDestacados) chips.push({ key: 'soloDestacados', label: 'Solo destacados' });

  if (chips.length === 0) { $activos.innerHTML = ''; return; }
  const X = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
  $activos.innerHTML = `
    ${chips.map(c => `
      <button type="button" class="saldos-activo" data-key="${escapeAttr(c.key)}" data-value="${escapeAttr(c.value ?? '')}">
        <span>${escapeHtml(c.label)}</span><span class="saldos-activo__close">${X}</span>
      </button>
    `).join('')}
    <button type="button" class="saldos-activo saldos-activo--clear" id="${CFG.linea}-activos-clear">Limpiar todo</button>
  `;
  $activos.onclick = (e) => {
    if (e.target.closest(`#${CFG.linea}-activos-clear`)) { resetFiltros(); return; }
    const chip = e.target.closest('.saldos-activo');
    if (!chip) return;
    quitarFiltro(chip.dataset.key, chip.dataset.value);
  };
}

function quitarFiltro(key, value) {
  switch (key) {
    case 'familia_id': filtros.familia_id = null; break;
    case 'material': filtros.materiales = filtros.materiales.filter(x => x !== value); break;
    case 'acabado': filtros.acabados = filtros.acabados.filter(x => x !== value); break;
    case 'largo': filtros.largo = filtros.largo.filter(v => v !== parseFloat(value)); break;
    case 'ancho': filtros.ancho = filtros.ancho.filter(v => v !== parseFloat(value)); break;
    case 'espesor': filtros.espesor = filtros.espesor.filter(v => v !== parseFloat(value)); break;
    case 'soloDestacados': filtros.soloDestacados = false; if ($soloDest) $soloDest.checked = false; break;
    case 'descuento': filtros.descuento = null; break;
    case 'precio': filtros.precioMin = null; filtros.precioMax = null; resetearSliderPrecio(); break;
    case 'soloConStock': filtros.soloConStock = false; if ($toggleStock) $toggleStock.checked = false; break;
    case 'calidad': filtros.calidades = filtros.calidades.filter(x => x !== value); break;
    case 'borde': filtros.bordes = filtros.bordes.filter(x => x !== value); break;
    case 'modelo': filtros.modelo = ''; if ($modeloSearch) $modeloSearch.value = ''; break;
  }
  aplicarFiltros();
}

function aplicarFiltros() {
  _memoFacetas = null;
  resultadosFiltrados = ordenarProductos(
    todosLosProductos.filter(p => pasaFiltros(p, filtros)),
    filtros.orden
  );
  pagina = 1;
  renderProductos();
  renderContador();
  renderActivos();
  renderFacetas();
  renderFamilias();

  try {
    const p = new URLSearchParams(location.search);
    if (filtros.q) p.set('q', filtros.q); else p.delete('q');
    const nueva = `${location.pathname}?${p.toString()}`;
    if (location.pathname + location.search !== nueva) {
      history.replaceState(null, '', nueva);
    }
  } catch (e) {}

  if (_infiniteObserver) {
    _infiniteObserver.disconnect();
    _infiniteObserver = null;
  }
  if (_infiniteTimeoutId) {
    clearTimeout(_infiniteTimeoutId);
    _infiniteTimeoutId = null;
  }
  _infiniteCargando = false;

  const sentinel = document.getElementById(`${CFG.linea}-infinite-sentinel`);
  if (sentinel && pagina * CFG.porPagina < resultadosFiltrados.length) {
    sentinel.hidden = false;

    _infiniteObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          if (_infiniteCargando) return;
          if (!hayMasPaginas()) return;

          _infiniteCargando = true;
          const loader = document.getElementById(`${CFG.linea}-infinite-loader`);
          if (loader) loader.hidden = false;

          _infiniteTimeoutId = setTimeout(() => {
            pagina++;
            renderProductos();
            renderContador();
            _infiniteCargando = false;
            _infiniteTimeoutId = null;
            if (loader) loader.hidden = true;
            actualizarEstadoInfinite();
          }, 250);
        });
      },
      { rootMargin: '0px 0px 200px 0px', threshold: 0 }
    );

    _infiniteObserver.observe(sentinel);
  } else if (sentinel) {
    sentinel.hidden = true;
  }
}

// ============================================================
// §5b — FACETAS
// ============================================================
function baseFaceta(overrides) {
  const f = { ...filtros, ...overrides };
  return todosLosProductos.filter(p => pasaFiltros(p, f));
}

let _poolCache = new Map();
function baseFacetaCached(key, overrides) {
  if (_poolCache.has(key)) return _poolCache.get(key);
  const r = baseFaceta(overrides);
  _poolCache.set(key, r);
  return r;
}

function renderFacetas() {
  if (_memoFacetas === JSON.stringify(filtros)) return;
  _memoFacetas = JSON.stringify(filtros);
  _poolCache = new Map();

  const poolMat = baseFacetaCached('mat', { materiales: [] });
  const mapMat = new Map();
  poolMat.forEach(p => {
    if (p.material_id && p.material_nombre) {
      const prev = mapMat.get(p.material_id);
      mapMat.set(p.material_id, { id: p.material_id, nombre: p.material_nombre, count: (prev?.count || 0) + 1 });
    }
  });
  const $opMat = document.getElementById(`${CFG.linea}-opciones-material`);
  if ($opMat) {
    $opMat.innerHTML = mapMat.size === 0
      ? `<p class="saldos-filtro-vacio">Sin materiales disponibles</p>`
      : Array.from(mapMat.values()).sort((a, b) => a.nombre.localeCompare(b.nombre))
          .map(m => `<button type="button" class="saldos-filtro-opcion ${filtros.materiales.includes(m.id) ? 'active' : ''}" data-faceta="material" data-value="${escapeAttr(m.id)}">${escapeHtml(m.nombre)}<span class="saldos-filtro-opcion__count">${m.count}</span></button>`).join('');
  }

  const poolAca = baseFaceta({ acabados: [] });
  const mapAca = new Map();
  poolAca.forEach(p => {
    if (p.acabado_id && p.acabado_nombre) {
      const prev = mapAca.get(p.acabado_id);
      mapAca.set(p.acabado_id, { id: p.acabado_id, nombre: p.acabado_nombre, count: (prev?.count || 0) + 1 });
    }
  });
  const $opAca = document.getElementById(`${CFG.linea}-opciones-acabado`);
  if ($opAca) {
    $opAca.innerHTML = mapAca.size === 0
      ? `<p class="saldos-filtro-vacio">Sin acabados disponibles</p>`
      : Array.from(mapAca.values()).sort((a, b) => a.nombre.localeCompare(b.nombre))
          .map(a => `<button type="button" class="saldos-filtro-opcion ${filtros.acabados.includes(a.id) ? 'active' : ''}" data-faceta="acabado" data-value="${escapeAttr(a.id)}">${escapeHtml(a.nombre)}<span class="saldos-filtro-opcion__count">${a.count}</span></button>`).join('');
  }

  const poolFam = baseFaceta({ familia_id: null });
  const mapFam = new Map();
  poolFam.forEach(p => {
    if (p.familia_id && p.familia_nombre) {
      const prev = mapFam.get(p.familia_id);
      mapFam.set(p.familia_id, { id: p.familia_id, nombre: p.familia_nombre, count: (prev?.count || 0) + 1 });
    }
  });
  const $opFam = document.getElementById(`${CFG.linea}-opciones-familia`);
  if ($opFam) {
    const arr = Array.from(mapFam.values()).sort((a, b) => a.nombre.localeCompare(b.nombre));
    $opFam.innerHTML = `
      <button type="button" class="saldos-filtro-opcion ${!filtros.familia_id ? 'active' : ''}" data-faceta="familia" data-value="">
        Todas <span class="saldos-filtro-opcion__count">${poolFam.length}</span>
      </button>
      ${arr.map(f => `<button type="button" class="saldos-filtro-opcion ${filtros.familia_id === f.id ? 'active' : ''}" data-faceta="familia" data-value="${escapeAttr(f.id)}">${escapeHtml(f.nombre)}<span class="saldos-filtro-opcion__count">${f.count}</span></button>`).join('')}
    `;
  }

  const $opDesc = document.getElementById(`${CFG.linea}-opciones-descuento`);
  if ($opDesc) {
    const opciones = [
      { value: null, label: 'Cualquier descuento' },
      { value: 20, label: '≥ 20%' }, { value: 30, label: '≥ 30%' },
      { value: 50, label: '≥ 50%' }, { value: 70, label: '≥ 70%' }
    ];
    const poolDesc = baseFaceta({ descuento: null });
    $opDesc.innerHTML = opciones.map(o => {
      const count = poolDesc.filter(p => {
        const d = calcularDescuento(p);
        if (o.value == null) return d != null;
        return d != null && d >= o.value;
      }).length;
      return `<button type="button" class="saldos-filtro-opcion ${filtros.descuento === o.value ? 'active' : ''}" data-faceta="descuento" data-value="${o.value ?? ''}">${escapeHtml(o.label)}<span class="saldos-filtro-opcion__count">${count}</span></button>`;
    }).join('');
  }

  const $opCal = document.getElementById(`${CFG.linea}-opciones-calidad`);
  if ($opCal) {
    const poolCal = baseFaceta({ calidades: [] });
    const mapCal = new Map();
    poolCal.forEach(p => {
      if (p.calidad_id && p.calidad_nombre) {
        const prev = mapCal.get(p.calidad_id);
        mapCal.set(p.calidad_id, { id: p.calidad_id, nombre: p.calidad_nombre, count: (prev?.count || 0) + 1 });
      }
    });
    $opCal.innerHTML = mapCal.size === 0
      ? `<p class="saldos-filtro-vacio">Sin calidades disponibles</p>`
      : Array.from(mapCal.values()).sort((a, b) => a.nombre.localeCompare(b.nombre))
          .map(c => `<button type="button" class="saldos-filtro-opcion ${filtros.calidades.includes(c.id) ? 'active' : ''}" data-faceta="calidad" data-value="${escapeAttr(c.id)}">${escapeHtml(c.nombre)}<span class="saldos-filtro-opcion__count">${c.count}</span></button>`).join('');
  }

  const $opBor = document.getElementById(`${CFG.linea}-opciones-borde`);
  if ($opBor) {
    const poolBor = baseFaceta({ bordes: [] });
    const mapBor = new Map();
    poolBor.forEach(p => {
      if (p.borde_id && p.borde_nombre) {
        const prev = mapBor.get(p.borde_id);
        mapBor.set(p.borde_id, { id: p.borde_id, nombre: p.borde_nombre, count: (prev?.count || 0) + 1 });
      }
    });
    $opBor.innerHTML = mapBor.size === 0
      ? `<p class="saldos-filtro-vacio">Sin bordes disponibles</p>`
      : Array.from(mapBor.values()).sort((a, b) => a.nombre.localeCompare(b.nombre))
          .map(b => `<button type="button" class="saldos-filtro-opcion ${filtros.bordes.includes(b.id) ? 'active' : ''}" data-faceta="borde" data-value="${escapeAttr(b.id)}">${escapeHtml(b.nombre)}<span class="saldos-filtro-opcion__count">${b.count}</span></button>`).join('');
  }

  renderFacetaDimension('largo', baseFaceta({ largo: [] }));
  renderFacetaDimension('ancho', baseFaceta({ ancho: [] }));
  renderFacetaDimension('espesor', baseFaceta({ espesor: [] }));

  document.querySelectorAll('[data-faceta="material"], [data-faceta="acabado"], [data-faceta="familia"], [data-faceta="descuento"], [data-faceta="calidad"], [data-faceta="borde"]').forEach(btn => {
    btn.onclick = () => {
      const f = btn.dataset.faceta;
      const v = btn.dataset.value;
      if (f === 'material') toggleArr(filtros.materiales, v);
      else if (f === 'acabado') toggleArr(filtros.acabados, v);
      else if (f === 'familia') filtros.familia_id = v || null;
      else if (f === 'descuento') filtros.descuento = v === '' ? null : Number(v);
      else if (f === 'calidad') toggleArr(filtros.calidades, v);
      else if (f === 'borde') toggleArr(filtros.bordes, v);
      aplicarFiltros();
    };
  });
}

function renderFacetaDimension(dimension, pool) {
  const $op = document.getElementById(`${CFG.linea}-opciones-${dimension}`);
  if (!$op) return;
  const grupos = new Map();
  pool.forEach(p => {
    const val = p[`_${dimension}_cm`];
    if (val == null) return;
    const clave = Math.round(val * 100) / 100;
    if (!grupos.has(clave)) grupos.set(clave, { valorCm: clave, valorOriginal: p[`_${dimension}_original`], unidad: p[`_unidad_${dimension}`] || 'cm', count: 0 });
    grupos.get(clave).count++;
  });
  if (grupos.size === 0) { $op.innerHTML = `<p class="saldos-filtro-vacio">Sin valores disponibles</p>`; return; }
  const lista = Array.from(grupos.values()).sort((a, b) => a.valorCm - b.valorCm);
  const fmt = (g) => {
    const esPulgada = g.unidad === '"' || g.unidad === 'in' || g.unidad === 'pulg';
    const cm = Math.round(g.valorCm * 10) / 10;
    if (g.unidad === 'cm') return `${cm} cm`;
    return `${g.valorOriginal}${esPulgada ? '"' : ` ${g.unidad}`} (${cm} cm)`;
  };
  if (lista.length <= CFG.umbralChipsDimension) {
    $op.innerHTML = lista.map(g => `
      <button type="button" class="saldos-filtro-opcion ${filtros[dimension].includes(g.valorCm) ? 'active' : ''}" data-faceta="${dimension}" data-value="${g.valorCm}">
        ${escapeHtml(fmt(g))}<span class="saldos-filtro-opcion__count">${g.count}</span>
      </button>`).join('');
    $op.querySelectorAll('[data-faceta]').forEach(btn => {
      btn.onclick = () => {
        const val = parseFloat(btn.dataset.value);
        toggleArr(filtros[dimension], val);
        aplicarFiltros();
      };
    });
  } else {
    const actual = filtros[dimension][0] ?? '';
    $op.innerHTML = `
      <select class="saldos-select-dimension" data-faceta="${dimension}">
        <option value="">Todas las medidas</option>
        ${lista.map(g => `<option value="${g.valorCm}" ${actual === g.valorCm ? 'selected' : ''}>${escapeHtml(fmt(g))} — ${g.count} producto${g.count !== 1 ? 's' : ''}</option>`).join('')}
      </select>`;
    $op.querySelector('select').addEventListener('change', (e) => {
      const val = e.target.value ? parseFloat(e.target.value) : null;
      filtros[dimension] = val === null ? [] : [val];
      aplicarFiltros();
    });
  }
}

function toggleArr(arr, val) {
  const i = arr.indexOf(val);
  if (i > -1) arr.splice(i, 1); else arr.push(val);
}

// ============================================================
// §6 — SLIDER DE PRECIO
// ============================================================
function calcularRangoPrecioGlobal() {
  const precios = todosLosProductos.map(p => precioFinal(p)).filter(v => v != null && v > 0);
  if (precios.length === 0) return { min: 0, max: 0 };
  return {
    min: Math.floor(precios.reduce((a, b) => Math.min(a, b), Infinity)),
    max: Math.ceil(precios.reduce((a, b) => Math.max(a, b), -Infinity))
  };
}

function resetearSliderPrecio() {
  if (!precioSliderInstance) return;
  if (precioRangoGlobal.min === precioRangoGlobal.max) return;
  precioSliderInstance.set([precioRangoGlobal.min, precioRangoGlobal.max]);
}

function inicializarSliderPrecio() {
  if (!$precioSlider || typeof noUiSlider === 'undefined') return;
  const rango = calcularRangoPrecioGlobal();
  const rangoCambio = precioRangoGlobal.min !== rango.min || precioRangoGlobal.max !== rango.max;
  precioRangoGlobal = rango;
  if (rango.min === rango.max) {
    $precioSlider.style.display = 'none';
    if ($precioMinValor) $precioMinValor.textContent = `S/ ${rango.min}`;
    if ($precioMaxValor) $precioMaxValor.textContent = `S/ ${rango.max}`;
    return;
  }
  $precioSlider.style.display = '';
  if (precioSliderInstance && !rangoCambio) return;
  if (precioSliderInstance) {
    try { precioSliderInstance.destroy(); } catch (e) {}
    precioSliderInstance = null;
  }
  const step = (rango.max - rango.min) > 1000 ? 10 : 1;
  noUiSlider.create($precioSlider, {
    start: [filtros.precioMin ?? rango.min, filtros.precioMax ?? rango.max],
    connect: true,
    range: { min: rango.min, max: rango.max },
    step,
    tooltips: false,
    format: { to: v => Math.round(v), from: v => Number(v) }
  });
  precioSliderInstance = $precioSlider.noUiSlider;
  precioSliderInstance.on('update', (values) => {
    const [min, max] = values.map(Number);
    if ($precioMinValor) $precioMinValor.textContent = `S/ ${min}`;
    if ($precioMaxValor) $precioMaxValor.textContent = `S/ ${max}`;
  });
  precioSliderInstance.on('end', (values) => {
    const [min, max] = values.map(Number);
    filtros.precioMin = min === rango.min ? null : min;
    filtros.precioMax = max === rango.max ? null : max;
    aplicarFiltros();
  });
}

// ============================================================
// §7 — SHEET DE FILTROS + INERT
// ============================================================
const _inertStack = [];

function aplicarInert(on, exceptEl = null) {
  if (exceptEl) {
    if (on) {
      if (!_inertStack.includes(exceptEl)) _inertStack.push(exceptEl);
    } else {
      const i = _inertStack.indexOf(exceptEl);
      if (i > -1) _inertStack.splice(i, 1);
    }
  }

  const top = _inertStack[_inertStack.length - 1] || null;

  const targets = [
    document.querySelector('main'),
    document.querySelector('header'),
    document.querySelector('footer'),
    document.getElementById(`${CFG.linea}-faq-fab`),
    document.getElementById(`${CFG.linea}-sheet`),
    document.getElementById(`${CFG.linea}-sheet-backdrop`),
    document.getElementById(`${CFG.linea}-faq-drawer`),
    document.getElementById(`${CFG.linea}-faq-backdrop`),
    document.getElementById('btn-top'),
    document.getElementById('qr-modal'),
    document.getElementById('wa-fab'),
    document.getElementById('wa-modal'),
    document.getElementById('drawer-como-funciona'),
    document.getElementById('como-funciona-backdrop'),
    document.getElementById('drawer-como-llegar'),
    document.getElementById('como-llegar-backdrop')
  ].filter(Boolean);

  targets.forEach(el => {
    const debeSerInert = top !== null && el !== top;
    if (debeSerInert) el.setAttribute('inert', '');
    else el.removeAttribute('inert');
  });
}

// Exponer para que whatsapp.js lo use
window.aplicarInert = aplicarInert;

function abrirSheet() {
  if (!$sheet) return;
  renderFacetas();
  inicializarSliderPrecio();
  focusReturn = document.activeElement;
  $sheet.classList.add('open');
  $sheet.setAttribute('aria-hidden', 'false');
  if ($sheetBackdrop) $sheetBackdrop.classList.add('open');
  document.body.style.overflow = 'hidden';
  if ($btnFiltros) $btnFiltros.setAttribute('aria-expanded', 'true');
  aplicarInert(true, $sheet);
  setTimeout(() => $sheetClose?.focus(), 50);
  trackEvento('abrir_filtros', { linea: CFG.linea });
}

function cerrarSheet() {
  if (!$sheet) return;
  $sheet.classList.remove('open');
  $sheet.setAttribute('aria-hidden', 'true');
  if ($sheetBackdrop) $sheetBackdrop.classList.remove('open');
  document.body.style.overflow = '';
  if ($btnFiltros) $btnFiltros.setAttribute('aria-expanded', 'false');
  aplicarInert(false, $sheet);
  if (focusReturn && typeof focusReturn.focus === 'function') {
    try { focusReturn.focus(); } catch (e) {}
  }
}

function initSheet() {
  if (!$sheet) return;
  $btnFiltros?.addEventListener('click', abrirSheet);
  $sheetClose?.addEventListener('click', cerrarSheet);
  $sheetBackdrop?.addEventListener('click', cerrarSheet);
  $btnAplicar?.addEventListener('click', () => { aplicarFiltros(); cerrarSheet(); });
  $btnLimpiar?.addEventListener('click', () => { resetFiltros(); cerrarSheet(); });

  let startY = 0, currentY = 0, dragging = false;
  const handle = $sheet.querySelector('.saldos-sheet__handle');
  if (handle) {
    handle.addEventListener('touchstart', (e) => {
      startY = e.touches[0].clientY;
      dragging = true;
    }, { passive: true });
    handle.addEventListener('touchmove', (e) => {
      if (!dragging) return;
      currentY = e.touches[0].clientY;
      const delta = currentY - startY;
      if (delta > 0) $sheet.style.transform = `translateY(${delta}px)`;
    }, { passive: true });
    handle.addEventListener('touchend', () => {
      if (!dragging) return;
      dragging = false;
      const delta = currentY - startY;
      $sheet.style.transform = '';
      if (delta > 80) cerrarSheet();
      startY = currentY = 0;
    });
    handle.addEventListener('touchcancel', () => {
      dragging = false;
      $sheet.style.transform = '';
      startY = currentY = 0;
    });
  }
}

// ============================================================
// §8 — SUGERENCIAS
// ============================================================
function generarSugerencias(q) {
  const tokens = tokensDe(q);
  if (tokens.length === 0) return [];
  const encontrados = new Map();
  todosLosProductos.forEach((p, idx) => {
    let score = 0, tipo = null;
    if (p.sku && tokensMatchean(tokens, p.sku)) { score = 100; tipo = 'SKU'; }
    else if (p.nombre && tokensMatchean(tokens, p.nombre)) { score = 80; tipo = 'Producto'; }
    else if (p.familia_nombre && tokensMatchean(tokens, p.familia_nombre)) { score = 40; tipo = 'Familia'; }
    else if (p.material_nombre && tokensMatchean(tokens, p.material_nombre)) { score = 30; tipo = 'Material'; }
    else if (p.acabado_nombre && tokensMatchean(tokens, p.acabado_nombre)) { score = 20; tipo = 'Acabado'; }
    else if (matchMedidas(p, q) === true) {
      const tieneMedidas = p._largo_cm != null || p._ancho_cm != null || p._espesor_cm != null;
      if (tieneMedidas) { score = 10; tipo = 'Medida'; }
    }
    if (tipo) {
      const key = p.sku || p.id || `idx-${idx}`;
      const prev = encontrados.get(key);
      if (!prev || prev.score < score) encontrados.set(key, { producto: p, tipo, score });
    }
  });
  return Array.from(encontrados.values()).sort((a, b) => b.score - a.score).slice(0, 6);
}

function renderSugerencias(lista) {
  if (!$sugerencias) return;
  if (lista.length === 0) { cerrarSugerencias(); return; }

  const grupos = {
    'SKU':       { icon: SRCH_ICONS.sku,      items: [] },
    'Producto':  { icon: SRCH_ICONS.producto, items: [] },
    'Familia':   { icon: SRCH_ICONS.familia,  items: [] },
    'Material':  { icon: SRCH_ICONS.material, items: [] },
    'Acabado':   { icon: SRCH_ICONS.acabado,  items: [] },
    'Medida':    { icon: SRCH_ICONS.medida,   items: [] }
  };

  lista.forEach(s => {
    if (grupos[s.tipo]) grupos[s.tipo].items.push(s);
  });

  const fmtPrecio = (p) => {
    const final = Number(p.precio_oferta) > 0
      ? Number(p.precio_oferta)
      : Number(p.precio_base ?? p.precio);
    if (!final || final <= 0) return null;
    return `S/ ${final.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const fmtPrecioOld = (p) => {
    const base = Number(p.precio_base);
    const oferta = Number(p.precio_oferta);
    if (!(oferta > 0 && base > 0 && oferta < base)) return null;
    return `S/ ${base.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const fmtDescuento = (p) => {
    const base = Number(p.precio_base);
    const oferta = Number(p.precio_oferta);
    if (!(oferta > 0 && base > 0 && oferta < base)) return null;
    return `-${Math.round(((base - oferta) / base) * 100)}%`;
  };

  const renderItemProducto = (s, idx) => {
    const p = s.producto;
    const imgUrl = p.imagen_url
      ? (convertirUrlGoogleDrive(p.imagen_url) || p.imagen_url)
      : null;

    const imagenHtml = imgUrl
      ? `<img src="${escapeAttr(imgUrl)}" alt="" loading="lazy" class="saldos-sug-item__img">`
      : `<div class="saldos-sug-item__img saldos-sug-item__img--swatch"></div>`;

    const medidas = formatearMedidasProducto(p);
    const metaPartes = [];
    if (p.familia_nombre) metaPartes.push(p.familia_nombre);
    if (p.material_nombre) metaPartes.push(p.material_nombre);
    if (p.acabado_nombre) metaPartes.push(p.acabado_nombre);
    const meta = metaPartes.join(' · ');

    const precio = fmtPrecio(p);
    const precioOld = fmtPrecioOld(p);
    const descuento = fmtDescuento(p);

    const esMedida = s.tipo === 'Medida';
    const dataAttrs = esMedida
      ? `data-q="${escapeAttr(medidas || p.nombre)}" data-tipo="medida"`
      : `data-sku="${escapeAttr(p.sku)}" data-tipo="producto"`;

    return `<div class="saldos-sug-item saldos-sug-item--producto ${idx === sugerenciaActiva ? 'is-active' : ''}"
                 ${dataAttrs}
                 data-index="${idx}"
                 role="option"
                 aria-selected="${idx === sugerenciaActiva}">
      <div class="saldos-sug-item__media">
        ${imagenHtml}
      </div>
      <div class="saldos-sug-item__body">
        <div class="saldos-sug-item__title">${escapeHtml(p.nombre)}</div>
        ${meta ? `<div class="saldos-sug-item__meta">${escapeHtml(meta)}</div>` : ''}
        <div class="saldos-sug-item__bottom">
          ${medidas ? `<span class="saldos-sug-item__medidas">${escapeHtml(medidas)}</span>` : '<span></span>'}
          <span class="saldos-sug-item__precios">
            ${precioOld ? `<span class="saldos-sug-item__precio-old">${escapeHtml(precioOld)}</span>` : ''}
            ${precio ? `<span class="saldos-sug-item__precio">${escapeHtml(precio)}</span>` : ''}
            ${descuento ? `<span class="saldos-sug-item__desc">${escapeHtml(descuento)}</span>` : ''}
          </span>
        </div>
        <div class="saldos-sug-item__sku">SKU: ${escapeHtml(p.sku || '—')}</div>
      </div>
    </div>`;
  };

  const renderItemSimple = (s, idx, icon) => {
    const p = s.producto;
    let valor = p.nombre;
    if (s.tipo === 'Familia') valor = p.familia_nombre || p.nombre;
    else if (s.tipo === 'Material') valor = p.material_nombre || p.nombre;
    else if (s.tipo === 'Acabado') valor = p.acabado_nombre || p.nombre;

    return `<div class="saldos-sug-item saldos-sug-item--simple ${idx === sugerenciaActiva ? 'is-active' : ''}"
                 data-q="${escapeAttr(valor || '')}"
                 data-index="${idx}"
                 role="option"
                 aria-selected="${idx === sugerenciaActiva}">
      <div class="saldos-sug-item__icon">${icon}</div>
      <div class="saldos-sug-item__body saldos-sug-item__body--simple">
        <div class="saldos-sug-item__title">${escapeHtml(valor)}</div>
        <div class="saldos-sug-item__meta">${s.tipo}</div>
      </div>
    </div>`;
  };

  let html = '';
  let globalIdx = 0;

  Object.entries(grupos).forEach(([tipo, g]) => {
    if (g.items.length === 0) return;

    const esProducto = tipo === 'Producto' || tipo === 'SKU' || tipo === 'Medida';

    html += `<div class="saldos-sug-group">
      <div class="saldos-sug-group__header">
        <span class="saldos-sug-group__icon">${g.icon}</span>
        <span>${tipo}${g.items.length > 1 ? 's' : ''}</span>
      </div>
      ${g.items.map(s => {
        const item = esProducto
          ? renderItemProducto(s, globalIdx)
          : renderItemSimple(s, globalIdx, g.icon);
        globalIdx++;
        return item;
      }).join('')}
    </div>`;
  });

  $sugerencias.innerHTML = html;
  $sugerencias.hidden = false;
  sugerenciaActiva = -1;
}

function cerrarSugerencias() {
  if (!$sugerencias) return;
  $sugerencias.hidden = true;
  $sugerencias.innerHTML = '';
  sugerenciaActiva = -1;
}

function seleccionarSugerencia(sku) {
  cerrarSugerencias();
  const p = todosLosProductos.find(x => x.sku === sku);
  if (!p) return;
  window.location.href = `producto.html?sku=${encodeURIComponent(p.sku)}&origen=${CFG.origen}`;
}

function renderRecientes() {
  if (!$sugerencias) return;
  const recientes = obtenerBusquedasRecientes();
  if (recientes.length === 0) return;

  $sugerencias.innerHTML = `
    <div class="saldos-sug-group">
      <div class="saldos-sug-group__header">
        <span class="saldos-sug-group__icon">${SRCH_ICONS.reciente}</span>
        <span>Búsquedas recientes</span>
      </div>
      ${recientes.map(q => `
        <div class="saldos-sug-item saldos-sug-item--reciente" data-q="${escapeAttr(q)}">
          <div class="saldos-sug-item__icon">${SRCH_ICONS.reciente}</div>
          <div class="saldos-sug-item__body saldos-sug-item__body--simple">
            <div class="saldos-sug-item__title">${escapeHtml(q)}</div>
          </div>
          <button type="button" class="saldos-sug-item__remove" data-remove="${escapeAttr(q)}" aria-label="Quitar del historial">×</button>
        </div>
      `).join('')}
    </div>
  `;
  $sugerencias.hidden = false;
  sugerenciaActiva = -1;
}

let _rotarInterval = null;
let _debounceTimerSug = null;

function initSugerencias() {
  if (!$search || !$sugerencias) return;

  const $clearBtn = document.getElementById(`${CFG.linea}-search-clear`);
  const $skuBadge = document.getElementById(`${CFG.linea}-search-sku-badge`);
  const $loading  = document.getElementById(`${CFG.linea}-search-loading`);

  const EJEMPLOS = [
    '24 PULG',
    'TUMB',
    'HONED FILLED',
    'FIORITO',
    'COMERCIAL',
    'BPYM2NOC04041'
  ];
  let ejIdx = 0;
  const placeholderDefault = $search.getAttribute('placeholder') || 'Buscar productos…';
  const rotarPlaceholder = () => {
    if ($search.value.trim() !== '') return;
    $search.setAttribute('placeholder', `Ej: ${EJEMPLOS[ejIdx]}`);
    ejIdx = (ejIdx + 1) % EJEMPLOS.length;
  };
  const iniciarRotacion = () => {
    if (_rotarInterval) return;
    rotarPlaceholder();
    _rotarInterval = setInterval(rotarPlaceholder, 4000);
  };
  const pausarRotacion = () => {
    if (_rotarInterval) {
      clearInterval(_rotarInterval);
      _rotarInterval = null;
    }
  };
  iniciarRotacion();

  $search.addEventListener('focus', pausarRotacion);
  $search.addEventListener('blur', () => {
    if ($search.value.trim() === '') {
      $search.setAttribute('placeholder', placeholderDefault);
      iniciarRotacion();
    }
  });

  const actualizarClearBtn = () => {
    if ($clearBtn) $clearBtn.hidden = $search.value.trim() === '';
  };
  actualizarClearBtn();

  $clearBtn?.addEventListener('click', () => {
    $search.value = '';
    filtros.q = '';
    actualizarClearBtn();
    actualizarSkuBadge('');
    cerrarSugerencias();
    aplicarFiltros();
    $search.focus();
  });

  const actualizarSkuBadge = (q) => {
    if (!$skuBadge) return;
    const esSKU = pareceSKU(q);
    $skuBadge.hidden = !esSKU;
  };

  const mostrarLoading = (on) => {
    if (!$loading) return;
    $loading.hidden = !on;
  };

  $search.addEventListener('input', (e) => {
    const q = e.target.value.trim();
    filtros.q = q;

    actualizarClearBtn();
    actualizarSkuBadge(q);
    mostrarLoading(true);

    clearTimeout(_debounceTimerSug);
    const delay = q.length <= 3 ? 150 : 250;
    _debounceTimerSug = setTimeout(() => {
      aplicarFiltros();
      mostrarLoading(false);

      if (q.length >= 2) {
        renderSugerencias(generarSugerencias(q));
      } else {
        cerrarSugerencias();
        if (q === '') {
          renderRecientes();
        }
      }
    }, delay);
  });

  $search.addEventListener('focus', () => {
    if ($search.value.trim() !== '') return;
    renderRecientes();
  });

  $search.addEventListener('keydown', (e) => {
    if ($sugerencias.hidden) {
      if (e.key === 'Enter' && filtros.q.length >= 2) {
        guardarBusqueda(filtros.q);
        cerrarSugerencias();
      }
      return;
    }

    const items = $sugerencias.querySelectorAll('.saldos-sug-item, .saldos-sug-item--reciente');
    if (items.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      sugerenciaActiva = (sugerenciaActiva + 1) % items.length;
      items.forEach((it, i) => it.classList.toggle('is-active', i === sugerenciaActiva));
      items[sugerenciaActiva].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      sugerenciaActiva = (sugerenciaActiva - 1 + items.length) % items.length;
      items.forEach((it, i) => it.classList.toggle('is-active', i === sugerenciaActiva));
      items[sugerenciaActiva].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (sugerenciaActiva >= 0 && items[sugerenciaActiva]) {
        const item = items[sugerenciaActiva];
        if (item.dataset.sku) {
          guardarBusqueda(filtros.q);
          seleccionarSugerencia(item.dataset.sku);
        } else if (item.dataset.q) {
          const q = item.dataset.q;
          $search.value = q;
          filtros.q = q;
          actualizarClearBtn();
          actualizarSkuBadge(q);
          guardarBusqueda(q);
          aplicarFiltros();
          cerrarSugerencias();
        }
      } else if (filtros.q.length >= 2) {
        guardarBusqueda(filtros.q);
        cerrarSugerencias();
      }
    } else if (e.key === 'Escape') {
      cerrarSugerencias();
    }
  });

  $sugerencias.addEventListener('click', (e) => {
    const removeBtn = e.target.closest('.saldos-sug-item__remove');
    if (removeBtn) {
      e.stopPropagation();
      const q = removeBtn.dataset.remove;
      if (q) {
        eliminarBusqueda(q);
        renderRecientes();
      }
      return;
    }

    const item = e.target.closest('.saldos-sug-item, .saldos-sug-item--reciente');
    if (!item) return;

    if (item.dataset.sku) {
      guardarBusqueda(filtros.q);
      seleccionarSugerencia(item.dataset.sku);
    } else if (item.dataset.q) {
      const q = item.dataset.q;
      $search.value = q;
      filtros.q = q;
      actualizarClearBtn();
      actualizarSkuBadge(q);
      guardarBusqueda(q);
      aplicarFiltros();
      cerrarSugerencias();
    }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.saldos-controls__search') &&
        !e.target.closest(`#${CFG.linea}-sugerencias`)) {
      cerrarSugerencias();
    }
  });
}

// ============================================================
// §9 — QR
// ============================================================
function extraerSkuDeQR(texto) {
  const t = String(texto).trim();
  try {
    const url = new URL(t);
    const sku = url.searchParams.get('sku');
    if (sku) return sku.trim();
    const m = url.pathname.match(/\/producto\/([A-Z0-9-]+)/i);
    if (m) return m[1];
  } catch (e) {}
  const match = t.match(/[A-Z0-9][A-Z0-9-]{5,}/);
  if (!match) return null;
  if (!/\d/.test(match[0])) return null;
  const existe = todosLosProductos.some(p => p.sku === match[0]);
  return existe ? match[0] : null;
}

let _qrStarting = false;

function abrirModalQR() {
  if (!$qrModal) return;
  if (typeof Html5Qrcode === 'undefined') { GM.toast?.('Librería de QR no cargó'); return; }
  if (_qrStarting) return;
  _qrStarting = true;
  $qrModal.classList.add('open');
  $qrModal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  aplicarInert(true, $qrModal);
  if ($qrStatus) $qrStatus.textContent = 'Iniciando cámara…';
  if (!qrScanner) qrScanner = new Html5Qrcode('qr-reader');
  qrScanner.start(
    { facingMode: 'environment' },
    { fps: 10, qrbox: { width: 250, height: 250 } },
    (decoded) => {
      const sku = extraerSkuDeQR(decoded);
      if (!sku) {
        if ($qrStatus) $qrStatus.textContent = 'QR no corresponde a un producto.';
        return;
      }
      if ($qrStatus) $qrStatus.textContent = `SKU detectado: ${sku}`;
      if ($search) { $search.value = sku; filtros.q = sku; aplicarFiltros(); }
      setTimeout(() => cerrarModalQR(), 800);
    },
    () => {}
  ).then(() => {
    _qrStarting = false;
  }).catch((err) => {
    _qrStarting = false;
    if ($qrStatus) $qrStatus.textContent = 'No se pudo acceder a la cámara.';
    console.error(err);
  });
}

function cerrarModalQR() {
  if (!$qrModal) return;
  $qrModal.classList.remove('open');
  $qrModal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  aplicarInert(false, $qrModal);
  if (qrScanner) {
    qrScanner.stop()
      .catch(() => {})
      .finally(() => {
        try { qrScanner.clear(); } catch (e) {}
      });
  }
  if ($qrStatus) $qrStatus.textContent = '';
}

function initQR() {
  document.getElementById(`${CFG.linea}-qr-btn`)?.addEventListener('click', abrirModalQR);
  document.getElementById('qr-modal-close')?.addEventListener('click', cerrarModalQR);
  $qrModal?.addEventListener('click', (e) => { if (e.target.id === 'qr-modal') cerrarModalQR(); });
}

// ============================================================
// §10 — TOAST
// ============================================================
let _toastTimeout = null;

function mostrarToast(totalProductos, opciones = {}) {
  const {
    mensaje = '',
    tipo = 'info',
    duracion = 4000
  } = opciones;

  document.getElementById('gm-toast-solicitud')?.remove();
  clearTimeout(_toastTimeout);

  const iconos = {
    exito:    `<svg class="gm-toast-solicitud__icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
    error:    `<svg class="gm-toast-solicitud__icon gm-toast-solicitud__icon--error" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
    info:     `<svg class="gm-toast-solicitud__icon gm-toast-solicitud__icon--info" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`
  };

  const icono = iconos[tipo] || iconos.info;

  const toast = document.createElement('div');
  toast.id = 'gm-toast-solicitud';
  toast.className = `gm-toast-solicitud gm-toast-solicitud--${tipo}`;
  toast.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
  toast.innerHTML = `
    ${icono}
    <span class="gm-toast-solicitud__text">${escapeHtml(mensaje)}</span>
  `;
  document.body.appendChild(toast);

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    toast.classList.add('is-visible');
  } else {
    requestAnimationFrame(() => toast.classList.add('is-visible'));
  }

  const cerrar = () => {
    toast.classList.remove('is-visible');
    setTimeout(() => toast.remove(), 250);
  };

  if (duracion > 0) {
    _toastTimeout = setTimeout(cerrar, duracion);
  }

  return { cerrar };
}

window.mostrarToast = mostrarToast;

// ============================================================
// §13 — COUNTDOWN
// ============================================================
function renderCountdown(config) {
  const cont = document.getElementById(`${CFG.linea}-countdown`);
  if (!cont) return;
  if (!config) { cont.hidden = true; return; }

  const L = CFG.labels;
  const ahora = new Date();
  const estado = (config.estado || 'activo').toLowerCase().trim();
  const inicio = config.fecha_inicio ? fechaLocalPE(config.fecha_inicio) : null;
  const fin = config.fecha_fin ? fechaLocalPE(config.fecha_fin) : null;
  const msg = config.mensaje_custom ? String(config.mensaje_custom).trim() : '';

  const bloqueTiempo = (d, h, m, s) => `
    <div class="saldos-countdown__time">
      <span class="tiempo-seg"><b>${String(d).padStart(2,'0')}</b>${d === 1 ? 'día' : 'días'}</span>
      <span class="tiempo-seg"><b>${String(h).padStart(2,'0')}</b>h</span>
      <span class="tiempo-seg"><b>${String(m).padStart(2,'0')}</b>min</span>
      <span class="tiempo-seg"><b>${String(s).padStart(2,'0')}</b>seg</span>
    </div>`;

  const calcularTiempo = (diff) => ({
    d: Math.floor(diff / 86400000),
    h: Math.floor((diff / 3600000) % 24),
    m: Math.floor((diff / 60000) % 60),
    s: Math.floor((diff / 1000) % 60)
  });

  if (estado === 'mantenimiento') { cont.hidden = true; return; }

  if (estado === 'proximamente') {
    if (inicio && inicio > ahora) {
      const { d, h, m, s } = calcularTiempo(inicio - ahora);
      cont.innerHTML = `
        <span class="saldos-countdown__label">${L.countdownLlegaEn}</span>
        ${bloqueTiempo(d, h, m, s)}`;
      cont.classList.remove('saldos-countdown--hoy', 'saldos-countdown--finalizado');
      cont.hidden = false;
      return;
    }
    cont.innerHTML = `<span class="saldos-countdown__label">${msg || 'Muy pronto estaremos disponibles.'}</span>`;
    cont.classList.remove('saldos-countdown--hoy', 'saldos-countdown--finalizado');
    cont.hidden = false;
    return;
  }

  if (estado === 'finalizado') {
    const f = fin ? formatearFecha(fin) : null;
    cont.innerHTML = `<span class="saldos-countdown__label">${f ? `${L.countdownFinalizoEl} ${f}.` : (msg || L.finalizadoTexto)}</span>`;
    cont.classList.remove('saldos-countdown--hoy');
    cont.classList.add('saldos-countdown--finalizado');
    cont.hidden = false;
    return;
  }

  if (fin && fin <= ahora) {
    cont.innerHTML = `<span class="saldos-countdown__label">${L.countdownFinalizoEl} ${formatearFecha(fin)}.</span>`;
    cont.classList.remove('saldos-countdown--hoy');
    cont.classList.add('saldos-countdown--finalizado');
    cont.hidden = false;
    return;
  }

  if (inicio && inicio > ahora) {
    const { d, h, m, s } = calcularTiempo(inicio - ahora);
    const label = config.mostrar_antes_de_inicio === true
      ? `${L.countdownAbreEl} ${formatearFecha(inicio)}`
      : L.countdownLlegaEn;
    cont.innerHTML = `<span class="saldos-countdown__label">${label}</span>${bloqueTiempo(d, h, m, s)}`;
    cont.classList.remove('saldos-countdown--hoy', 'saldos-countdown--finalizado');
    cont.hidden = false;
    return;
  }

  if (inicio && inicio <= ahora && fin && fin > ahora) {
    const { d, h, m, s } = calcularTiempo(fin - ahora);
    cont.innerHTML = `<span class="saldos-countdown__label">${L.countdownDisponibleTermina} ${formatearFecha(fin)}.</span>${bloqueTiempo(d, h, m, s)}`;
    cont.classList.remove('saldos-countdown--finalizado');
    cont.classList.add('saldos-countdown--hoy');
    cont.hidden = false;
    return;
  }

  if (inicio && inicio <= ahora && !fin) {
    cont.innerHTML = `<span class="saldos-countdown__label">${L.countdownDisponibleSinFin}</span>`;
    cont.classList.remove('saldos-countdown--finalizado');
    cont.classList.add('saldos-countdown--hoy');
    cont.hidden = false;
    return;
  }

  cont.hidden = true;
}

// ============================================================
// §14 — BLOQUEO POR ESTADO
// ============================================================
function aplicarEstadoSegunFechas(config) {
  if (!$contenido || !$bloqueado) return;
  const L = CFG.labels;
  const ahora = new Date();

  const setTitle = (t) => { document.title = t; };
  const setRobots = (noindex) => {
    const meta = document.getElementById(`${CFG.linea}-robots`);
    if (meta) meta.setAttribute('content', noindex ? 'noindex,follow' : 'index,follow');
  };

  const desbloquear = () => {
    $contenido.classList.remove('hidden');
    if ($bloqueado.dataset.estado !== '') {
      $bloqueado.dataset.estado = '';
      $bloqueado.innerHTML = '';
    }
    setTitle(L.titulo);
    setRobots(false);
    ultimoEstadoBloqueo = null;
    setWhatsAppFabVisible(true);     
  };

  if (!config || config.activo === false) { desbloquear(); return; }

  const estado = (config.estado || 'activo').toLowerCase().trim();
  const msg = config.mensaje_custom ? String(config.mensaje_custom).trim() : '';

  const bloquear = (estadoKey, html, titulo, noindex = true) => {
    $contenido.classList.add('hidden');
    if ($bloqueado.dataset.estado !== estadoKey) {
      $bloqueado.dataset.estado = estadoKey;
      $bloqueado.innerHTML = html;
    }
    setTitle(titulo);
    setRobots(noindex);
    ultimoEstadoBloqueo = estadoKey;
    setWhatsAppFabVisible(false);       
  };

  const ctasCatalogoYSaldos = `
    <div class="saldos-bloqueado__cta">
      <a href="catalogo.html" class="btn btn-primary">${L.ctaCatalogo}</a>
      <a href="saldos_exportacion.html" class="btn btn-ghost">${L.ctaSaldosExportacion}</a>
    </div>`;

  const ctasCatalogoYOutlet = `
    <div class="saldos-bloqueado__cta">
      <a href="catalogo.html" class="btn btn-primary">${L.ctaCatalogo}</a>
      <a href="outlet.html" class="btn btn-ghost">${L.ctaOutlet}</a>
    </div>`;

  const ctasPorLinea = () => {
    if (CFG.linea === 'saldos') return ctasCatalogoYOutlet;
    if (CFG.linea === 'outlet') return ctasCatalogoYSaldos;
    return `<div class="saldos-bloqueado__cta">
      <a href="saldos_exportacion.html" class="btn btn-primary">${L.ctaSaldosExportacion}</a>
      <a href="outlet.html" class="btn btn-ghost">${L.ctaOutlet}</a>
    </div>`;
  };

  if (estado === 'mantenimiento') {
    bloquear('mantenimiento', `
      <div class="saldos-bloqueado saldos-bloqueado--mantenimiento">
        <div class="saldos-bloqueado__icon saldos-bloqueado__icon--circular">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
        </div>
        <span class="saldos-bloqueado__kicker saldos-bloqueado__kicker--mantenimiento">Mantenimiento</span>
        <h2 class="saldos-bloqueado__title">${L.mantenimientoTitulo}</h2>
        <p class="saldos-bloqueado__text">${msg ? `<strong>${escapeHtml(msg)}</strong>` : L.mantenimientoTexto}</p>
        ${ctasPorLinea()}
      </div>`, L.tituloMantenimiento);
    return;
  }

  if (estado === 'proximamente') {
    const inicio = config.fecha_inicio ? fechaLocalPE(config.fecha_inicio) : null;
    const f = inicio ? formatearFecha(inicio) : null;
    bloquear('proximamente', `
      <div class="saldos-bloqueado saldos-bloqueado--proximamente">
        <div class="saldos-bloqueado__icon saldos-bloqueado__icon--circular">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M9 2h6"/><path d="M12 2v2"/><path d="M19 6l-1.5 1.5"/></svg>
        </div>
        <span class="saldos-bloqueado__kicker">${L.proximamenteKicker}</span>
        <h2 class="saldos-bloqueado__title">${L.proximamenteTitulo}</h2>
        <p class="saldos-bloqueado__text">${msg ? `<strong>${escapeHtml(msg)}</strong>` : L.proximamenteTexto}${f ? `<br><strong>Apertura oficial:</strong> ${f}.` : ''}</p>
        ${ctasPorLinea()}
      </div>`, L.tituloProximamente);
    return;
  }

  if (estado === 'finalizado') {
    const fin = config.fecha_fin ? fechaLocalPE(config.fecha_fin) : null;
    const f = fin ? formatearFecha(fin) : null;
    bloquear('finalizado', `
      <div class="saldos-bloqueado saldos-bloqueado--finalizado">
        <div class="saldos-bloqueado__icon saldos-bloqueado__icon--circular">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M4.93 4.93l14.14 14.14"/></svg>
        </div>
        <span class="saldos-bloqueado__kicker saldos-bloqueado__kicker--finalizado">${L.finalizadoKicker}</span>
        <h2 class="saldos-bloqueado__title">${L.finalizadoTitulo}</h2>
        <p class="saldos-bloqueado__text">${f ? `${L.countdownFinalizoEl} ${f}.` : L.finalizadoTexto}${msg ? `<br><strong>${escapeHtml(msg)}</strong>` : ''}<br>${L.finalizadoTextoSufijo}</p>
        ${ctasPorLinea()}
      </div>`, L.tituloFinalizado);
    return;
  }

  const inicio = config.fecha_inicio ? fechaLocalPE(config.fecha_inicio) : null;
  const fin = config.fecha_fin ? fechaLocalPE(config.fecha_fin) : null;

  if (fin && fin <= ahora) {
    bloquear('finalizado', `
      <div class="saldos-bloqueado saldos-bloqueado--finalizado">
        <div class="saldos-bloqueado__icon saldos-bloqueado__icon--circular"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M4.93 4.93l14.14 14.14"/></svg></div>
        <span class="saldos-bloqueado__kicker saldos-bloqueado__kicker--finalizado">${L.finalizadoKicker}</span>
        <h2 class="saldos-bloqueado__title">${L.finalizadoTitulo}</h2>
        <p class="saldos-bloqueado__text">${L.countdownFinalizoEl} ${formatearFecha(fin)}.${msg ? `<br><strong>${escapeHtml(msg)}</strong>` : ''}<br>${L.finalizadoTextoSufijo}</p>
        ${ctasPorLinea()}
      </div>`, L.tituloFinalizado);
    return;
  }

  if (inicio && inicio > ahora) {
    if (config.mostrar_antes_de_inicio === true) { desbloquear(); return; }
    bloquear('proximamente', `
      <div class="saldos-bloqueado saldos-bloqueado--proximamente">
        <div class="saldos-bloqueado__icon saldos-bloqueado__icon--circular"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M9 2h6"/><path d="M12 2v2"/><path d="M19 6l-1.5 1.5"/></svg></div>
        <span class="saldos-bloqueado__kicker">${L.proximamenteKicker}</span>
        <h2 class="saldos-bloqueado__title">${L.proximamenteTitulo}</h2>
        <p class="saldos-bloqueado__text">${L.proximamenteTexto}<br><strong>Apertura oficial:</strong> ${formatearFecha(inicio)}.</p>
        ${ctasPorLinea()}
      </div>`, L.tituloProximamente);
    return;
  }

  desbloquear();
}

// ============================================================
// VISIBILIDAD DEL FAB WHATSAPP SEGÚN ESTADO
// ============================================================
function setWhatsAppFabVisible(visible) {
  const fab = document.getElementById('wa-fab') || document.querySelector('.wa-fab');
  if (!fab) return;
  fab.hidden = !visible;
  fab.setAttribute('aria-hidden', visible ? 'false' : 'true');
  fab.style.display = visible ? '' : 'none';
  document.body.classList.toggle('is-bloqueado', !visible);
  document.body.toggleAttribute('data-linea-bloqueada', !visible);
  if (!visible && document.activeElement === fab) {
    try { fab.blur(); } catch (e) {}
  }
}

async function initCountdown() {
  if (!CFG.countdown) return;
  try {
    const config = await LineasConfigAPI.get(CFG.linea);
    renderCountdown(config);
    aplicarEstadoSegunFechas(config);
    if (countdownInterval) clearInterval(countdownInterval);
    let _estadoAnterior = null;
    const calcularEstado = () => {
      if (!config) return 'activo';
      const ahora = Date.now();
      const estado = (config.estado || 'activo').toLowerCase().trim();
      if (estado !== 'activo') return estado;
      const ini = config.fecha_inicio ? new Date(config.fecha_inicio).getTime() : null;
      const fin = config.fecha_fin ? new Date(config.fecha_fin).getTime() : null;
      if (fin && fin <= ahora) return 'finalizado';
      if (ini && ini > ahora && config.mostrar_antes_de_inicio !== true) return 'proximamente';
      return 'activo';
    };

    countdownInterval = setInterval(() => {
      renderCountdown(config);
      const est = calcularEstado();
      if (est !== _estadoAnterior) {
        _estadoAnterior = est;
        aplicarEstadoSegunFechas(config);
      }
    }, 1000);
  } catch (err) {
    logError('countdown', err);
    aplicarEstadoSegunFechas(null);
  }
}

// ============================================================
// §15 — FAQs DRAWER
// ============================================================
function initFaqs() {
  if (!CFG.faqs) return;

  const getEl = (suffix) => document.getElementById(`${CFG.linea}-faq-${suffix}`);

  const fab      = getEl('fab');
  const drawer   = getEl('drawer');
  const backdrop = getEl('backdrop');
  const closeBtn = getEl('close');

  if (!fab || !drawer || !backdrop) return;

  let faqFocusReturn = null;

  const abrir = () => {
    faqFocusReturn = document.activeElement;
    drawer.classList.add('open');
    backdrop.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    fab.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    aplicarInert(true, drawer);
    setTimeout(() => closeBtn?.focus(), 50);
  };

  const cerrar = () => {
    drawer.classList.remove('open');
    backdrop.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    fab.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    aplicarInert(false, drawer);
    if (faqFocusReturn?.focus) {
      try { faqFocusReturn.focus(); } catch (e) {}
    }
  };

  const trap = (e) => {
    if (e.key !== 'Tab') return;
    const focusables = Array.from(drawer.querySelectorAll(
      'button, [href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])'
    )).filter(el => el.offsetParent !== null && !el.disabled);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last  = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  };

  fab.addEventListener('click', abrir);
  closeBtn?.addEventListener('click', cerrar);
  backdrop.addEventListener('click', cerrar);

  document.addEventListener('keydown', (e) => {
    if (!drawer.classList.contains('open')) return;
    if (e.key === 'Escape') { e.preventDefault(); cerrar(); }
    if (e.key === 'Tab')    { trap(e); }
  });
}

// ============================================================
// §16 — BOTONES HERO
// ============================================================
function initBotonesHero() {
  const irAlListado = () => {
    document.querySelector(CFG.ctaScrollSelector)?.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  };

  const BOTON_VER_POR_LINEA = {
    outlet: 'btn-ver-outlet',
    catalogo: 'btn-ver-catalogo',
    saldos: 'btn-ver-saldos'
  };

  const idBotonVer = BOTON_VER_POR_LINEA[CFG.linea];
  if (idBotonVer) {
    document.getElementById(idBotonVer)?.addEventListener('click', irAlListado);
  }
}

// ============================================================
// §17 — SWIPE HORIZONTAL EN LISTA
// ============================================================
function initSwipeLista() {
  if (!$grid) return;
  let startX = 0, endX = 0;
  $grid.addEventListener('touchstart', (e) => {
    if (vista !== 'lista') return;
    startX = e.changedTouches[0].screenX;
  }, { passive: true });
  $grid.addEventListener('touchend', (e) => {
    if (vista !== 'lista') return;
    endX = e.changedTouches[0].screenX;
    const diff = endX - startX;
    if (Math.abs(diff) < 60) return;
    const card = e.target.closest('.product-card--lista');
    if (!card) return;
    const cards = Array.from($grid.querySelectorAll('.product-card--lista'));
    const idx = cards.indexOf(card);
    if (diff < 0 && idx < cards.length - 1) cards[idx + 1].scrollIntoView({ behavior: 'smooth', block: 'center' });
    else if (diff > 0 && idx > 0) cards[idx - 1].scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, { passive: true });
}

// ============================================================
// §18 — ANALYTICS
// ============================================================
function trackEvento(tipo, datos) {
  try {
    if (typeof window.trackEvento === 'function' && window.trackEvento !== trackEvento) {
      window.trackEvento(tipo, { linea: CFG.linea, ...datos });
    }
  } catch (e) {}
}

window.trackEvento = trackEvento;

// ============================================================
// §19 — LOGGER
// ============================================================
function logError(contexto, err) {
  console.error(`[${CFG.linea}:${contexto}]`, err);
  try {
    if (typeof window.GM_ERROR_HANDLER === 'function') {
      window.GM_ERROR_HANDLER({ contexto, linea: CFG.linea, error: err?.message || String(err) });
    }
  } catch (e) {}
}

// ============================================================
// §20 — ACCESIBILIDAD
// ============================================================
function initA11y() {
  if (CFG.heroImgSelector) {
    const img = document.querySelector(CFG.heroImgSelector);
    img?.addEventListener('error', function () {
      this.style.display = 'none';
      this.closest('.page-hero')?.classList.add('page-hero--sin-foto');
    });
  }
  const style = document.createElement('style');
  style.textContent = `
    body.gm-a11y :focus-visible { outline: 2px solid #6b0000; outline-offset: 2px; }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        transition-duration: 0.01ms !important;
        scroll-behavior: auto !important;
      }
    }
  `;
  document.head.appendChild(style);
  document.body.classList.add('gm-a11y');
}

function inyectarMicrocopy() {
  const heroP = document.querySelector('.page-hero-in > p');
  if (heroP && !heroP.dataset.cotGuia) {
    heroP.dataset.cotGuia = '1';
    if (!/whatsapp|consulta/i.test(heroP.textContent)) {
      heroP.insertAdjacentHTML(
        'beforeend',
        ' <span class="cot-hero-guia">¿Te interesa un producto? Consúltanos por WhatsApp.</span>'
      );
    }
  }

  const controls = document.querySelector('.saldos-controls');
  if (controls && !controls.dataset.cotGuia) {
    controls.dataset.cotGuia = '1';
    controls.setAttribute(
      'aria-label',
      'Busca y filtra productos del outlet'
    );
  }
}

// ============================================================
// §21 — CARGA DE PRODUCTOS
// ============================================================
function prepararProducto(p) {
  const fL = Number(p.unidad_largo_factor_cm) || 1;
  const fA = Number(p.unidad_ancho_factor_cm) || 1;
  const fE = Number(p.unidad_espesor_factor_cm) || 1;
  const safeNum = (v, f) => {
    const n = Number(v);
    return Number.isFinite(n) ? n * f : null;
  };
  const out = {
    ...p,
    _largo_cm: safeNum(p.largo, fL),
    _ancho_cm: safeNum(p.ancho, fA),
    _espesor_cm: safeNum(p.espesor, fE),
    _largo_original: p.largo,
    _ancho_original: p.ancho,
    _espesor_original: p.espesor,
    _unidad_largo: p.unidad_largo_simbolo || 'cm',
    _unidad_ancho: p.unidad_ancho_simbolo || 'cm',
    _unidad_espesor: p.unidad_espesor_simbolo || 'cm'
  };
  out._searchBlob = normalizarTexto([
    p.nombre, p.sku, p.familia_nombre, p.material_nombre,
    p.acabado_nombre, p.calidad_nombre, p.borde_nombre,
    p.descripcion, p.modelo
  ].filter(Boolean).join(' '));
  return out;
}

function actualizarFechaActualizado(productos) {
  const el = document.getElementById(`${CFG.linea}-actualizado`);
  if (!el || !productos || productos.length === 0) return;
  const fechas = productos
    .map(p => p.actualizado_en || p.creado_en)
    .filter(Boolean)
    .map(f => new Date(f).getTime())
    .filter(t => !isNaN(t));
  if (fechas.length === 0) return;
  const masReciente = fechas.reduce((a, b) => (a > b ? a : b), 0);
  if (!masReciente || masReciente <= 0) return;
  el.innerHTML = `<span>Actualizado el ${formatearFecha(new Date(masReciente))}</span>`;
  el.hidden = false;
}

async function cargarProductos() {
  try {
    const productos = await CatalogoAPI.getProductos({ linea: CFG.linea });
    todosLosProductos = (productos || [])
      .filter(p => p.activo !== false)
      .map(prepararProducto);
    actualizarFechaActualizado(todosLosProductos);
    try {
      const g = localStorage.getItem(CFG.storageKeys.vista);
      if (g === 'lista' || g === 'grid') {
        vista = g;
        if (vista === 'lista') {
          $vistaLista?.classList.add('active');
          $vistaLista?.setAttribute('aria-pressed', 'true');
          $vistaGrid?.classList.remove('active');
          $vistaGrid?.setAttribute('aria-pressed', 'false');
        }
      }
    } catch (e) {}
    const params = new URLSearchParams(location.search);
    const famUrl = params.get('familia');
    if (famUrl) filtros.familia_id = famUrl;

    const qUrl = params.get('q');
    if (qUrl && $search) {
      $search.value = qUrl;
      filtros.q = qUrl;
      const $clearBtn = document.getElementById(`${CFG.linea}-search-clear`);
      const $skuBadge = document.getElementById(`${CFG.linea}-search-sku-badge`);
      if ($clearBtn) $clearBtn.hidden = false;
      if ($skuBadge) $skuBadge.hidden = !pareceSKU(qUrl);
    }

    aplicarFiltros();
    inicializarSliderPrecio();

  } catch (err) {
    logError('cargarProductos', err);
    if ($count) $count.textContent = 'Error';
    if ($grid) $grid.innerHTML = `
      <div class="saldos-empty" style="grid-column:1/-1;">
        <div class="saldos-empty__icon">⚠️</div>
        <h3 class="saldos-empty__title">Error al cargar</h3>
        <p class="saldos-empty__text">${escapeHtml(err.message || 'Error desconocido')}</p>
        <button type="button" class="saldos-empty__btn" id="${CFG.linea}-btn-retry">Reintentar</button>
      </div>`;
    document.getElementById(`${CFG.linea}-btn-retry`)?.addEventListener('click', () => {
      $grid.innerHTML = '';
      if ($count) $count.textContent = 'Cargando…';
      cargarProductos();
    });
  }
}

// ============================================================
// §22 — LISTENERS DE FILTROS
// ============================================================
function initFiltrosListeners() {
  $precioReset?.addEventListener('click', () => {
    filtros.precioMin = null;
    filtros.precioMax = null;
    resetearSliderPrecio();
    aplicarFiltros();
  });
  $toggleStock?.addEventListener('change', (e) => {
    filtros.soloConStock = e.target.checked;
    aplicarFiltros();
  });
  $toggleDestacados?.addEventListener('change', (e) => {
    filtros.soloDestacados = e.target.checked;
    if ($soloDest) $soloDest.checked = e.target.checked;
    aplicarFiltros();
  });
  $soloDest?.addEventListener('change', (e) => {
    filtros.soloDestacados = e.target.checked;
    if ($toggleDestacados) $toggleDestacados.checked = e.target.checked;
    aplicarFiltros();
  });
  let tModelo = null;
  $modeloSearch?.addEventListener('input', (e) => {
    clearTimeout(tModelo);
    tModelo = setTimeout(() => {
      filtros.modelo = e.target.value.trim();
      aplicarFiltros();
    }, 300);
  });
}

// ============================================================
// §23 — ORDEN, VISTA, BOTÓN TOP
// ============================================================
function initOrden() {
  if (!$ordenSelect) return;
  if ([...$ordenSelect.options].some(o => o.value === filtros.orden)) {
    $ordenSelect.value = filtros.orden;
  }
  $ordenSelect.addEventListener('change', (e) => {
    const n = e.target.value;
    if (!ORDENES_VALIDAS.includes(n)) return;
    filtros.orden = n;
    try { localStorage.setItem(CFG.storageKeys.orden, n); } catch (err) {}
    aplicarFiltros();
  });
}

function initVista() {
  $vistaGrid?.addEventListener('click', () => {
    if (vista === 'grid') return;
    vista = 'grid';
    $vistaGrid.classList.add('active');
    $vistaGrid.setAttribute('aria-pressed', 'true');
    $vistaLista?.classList.remove('active');
    $vistaLista?.setAttribute('aria-pressed', 'false');
    try { localStorage.setItem(CFG.storageKeys.vista, 'grid'); } catch (e) {}
    renderProductos();
  });
  $vistaLista?.addEventListener('click', () => {
    if (vista === 'lista') return;
    vista = 'lista';
    $vistaLista.classList.add('active');
    $vistaLista.setAttribute('aria-pressed', 'true');
    $vistaGrid?.classList.remove('active');
    $vistaGrid?.setAttribute('aria-pressed', 'false');
    try { localStorage.setItem(CFG.storageKeys.vista, 'lista'); } catch (e) {}
    renderProductos();
  });
}

// ============================================================
// §23b — INFINITE SCROLL
// ============================================================
function hayMasPaginas() {
  return pagina * CFG.porPagina < resultadosFiltrados.length;
}

function actualizarEstadoInfinite() {
  const sentinel = document.getElementById(`${CFG.linea}-infinite-sentinel`);
  const finEl    = document.getElementById(`${CFG.linea}-infinite-fin`);
  if (!sentinel || !finEl) return;

  const hayMas = hayMasPaginas();
  const hayResultados = resultadosFiltrados.length > 0;

  finEl.hidden = !(hayResultados && !hayMas);
  sentinel.hidden = !hayMas;
}

function initInfiniteScroll() {
  const linkWhatsApp = document.getElementById(`${CFG.linea}-infinite-whatsapp`);
  if (!linkWhatsApp) return;
  linkWhatsApp.addEventListener('click', (e) => {
    e.preventDefault();
    document.getElementById('wa-fab')?.click();
  });
}

function initBotonTop() {
  if (!$btnTop) return;
  $btnTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  window.addEventListener('scroll', () => {
    $btnTop.classList.toggle('visible', window.scrollY > 400);
  }, { passive: true });
}

// ============================================================
// §24 — INIT PRINCIPAL
// ============================================================
export function initCatalogo(opciones = {}) {
  Object.assign(CFG, opciones);

  window.mostrarToast = mostrarToast;

  const labelsLinea = LABELS_POR_LINEA[CFG.linea] || LABELS_POR_LINEA.outlet;
  CFG.labels = { ...CFG.labels, ...labelsLinea, ...(opciones.labels || {}) };

  cachearDom();
  filtros = crearFiltrosIniciales();

  if (typeof window.pubHeader === 'function') {
    try { window.pubHeader(CFG.linea); } catch (e) {}
  }

  document.body.classList.add('is-bloqueado'); 

  // === WhatsApp (FAB + modal compartido) ===
  initWhatsApp({ linea: CFG.linea, origen: CFG.origen });

  initA11y();
  initBotonesHero();
  initSheet();
  initSugerencias();
  initQR();
  initFaqs();
  initFaqsExclusivas();
  initComoFunciona();
  initComoLlegar();
  initOnboarding();
  initFiltrosListeners();
  initOrden();
  initVista();
  initInfiniteScroll();
  initBotonTop();
  initSwipeLista();
  inyectarMicrocopy();

  window.addEventListener('beforeunload', () => {
    if (countdownInterval) clearInterval(countdownInterval);
    if (_infiniteObserver) _infiniteObserver.disconnect();
    if (_infiniteTimeoutId) clearTimeout(_infiniteTimeoutId);
    if (_rotarInterval) clearInterval(_rotarInterval);
  });

  if (CFG.countdown) {
    initCountdown();
  } else {
    aplicarEstadoSegunFechas(null);
  }

  const estaBloqueado = () => {
    return ['mantenimiento', 'proximamente', 'finalizado'].includes(ultimoEstadoBloqueo);
  };

  Promise.resolve().then(() => {
    if (!estaBloqueado()) {
      cargarProductos();
    } else {
      const obs = setInterval(() => {
        if (!estaBloqueado()) {
          clearInterval(obs);
          cargarProductos();
        }
      }, 2000);
    }
  });
}

// ============================================================
// §25 — DRAWER "¿CÓMO FUNCIONA?"
// ============================================================
function initComoFunciona() {
  const btnOpen  = document.getElementById('btn-como-funciona');
  const drawer   = document.getElementById('drawer-como-funciona');
  const backdrop = document.getElementById('como-funciona-backdrop');
  const btnClose = document.getElementById('como-funciona-close');

  if (!btnOpen || !drawer || !backdrop) return;

  let focusReturnLocal = null;

  const abrir = () => {
    focusReturnLocal = document.activeElement;
    drawer.classList.add('open');
    backdrop.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    btnOpen.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    aplicarInert(true, drawer);
    setTimeout(() => btnClose?.focus(), 50);
  };

  const cerrar = () => {
    drawer.classList.remove('open');
    backdrop.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    btnOpen.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    aplicarInert(false, drawer);
    if (focusReturnLocal?.focus) {
      try { focusReturnLocal.focus(); } catch (e) {}
    }
  };

  btnOpen.addEventListener('click', abrir);
  btnClose?.addEventListener('click', cerrar);
  backdrop.addEventListener('click', cerrar);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer.classList.contains('open')) {
      e.preventDefault();
      cerrar();
    }
  });

  const btnVerProductos = document.getElementById('btn-como-funciona-ver-productos');
  btnVerProductos?.addEventListener('click', () => {
    cerrar();
    setTimeout(() => {
      document.querySelector('.saldos-controls')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    }, 320);
  });
}

// ============================================================
// §29 — ASIDE "CÓMO LLEGAR"
// ============================================================
function copiarAlPortapapeles(texto) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(texto);
  }
  return new Promise((resolve, reject) => {
    const textarea = document.createElement('textarea');
    textarea.value = texto;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (ok) resolve();
      else reject(new Error('execCommand falló'));
    } catch (e) {
      document.body.removeChild(textarea);
      reject(e);
    }
  });
}

function initComoLlegar() {
  const btnOpen  = document.getElementById('btn-como-llegar');
  const drawer   = document.getElementById('drawer-como-llegar');
  const backdrop = document.getElementById('como-llegar-backdrop');
  const btnClose = document.getElementById('como-llegar-close');
  const btnCopiar = document.getElementById('como-llegar-copiar');

  if (!btnOpen || !drawer || !backdrop) return;

  let focusReturnLocal = null;

  const abrir = () => {
    focusReturnLocal = document.activeElement;
    drawer.classList.add('open');
    backdrop.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    btnOpen.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    aplicarInert(true, drawer);
    setTimeout(() => btnClose?.focus(), 50);
  };

  const cerrar = () => {
    drawer.classList.remove('open');
    backdrop.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    btnOpen.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    aplicarInert(false, drawer);
    if (focusReturnLocal?.focus) {
      try { focusReturnLocal.focus(); } catch (e) {}
    }
  };

  btnOpen.addEventListener('click', abrir);
  btnClose?.addEventListener('click', cerrar);
  backdrop.addEventListener('click', cerrar);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer.classList.contains('open')) {
      e.preventDefault();
      cerrar();
    }
  });

  if (btnCopiar) {
    const TEXTO_ORIGINAL = btnCopiar.innerHTML;
    const HTML_EXITO = `
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="20 6 9 17 4 12"/>
      </svg>
      ¡Copiado!
    `;
    const HTML_ERROR = `
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10"/>
        <line x1="12" y1="8" x2="12" y2="12"/>
        <line x1="12" y1="16" x2="12.01" y2="16"/>
      </svg>
      No se pudo copiar
    `;

    btnCopiar.addEventListener('click', async () => {
      const direccionEl = document.getElementById('como-llegar-direccion-texto');
      const direccion = direccionEl
        ? direccionEl.textContent.replace(/\s+/g, ' ').trim()
        : '';

      if (!direccion) {
        mostrarToast(0, { mensaje: 'Dirección no disponible', tipo: 'error' });
        return;
      }

      try {
        await copiarAlPortapapeles(direccion);
        btnCopiar.classList.add('is-copied');
        btnCopiar.classList.remove('is-error');
        btnCopiar.innerHTML = HTML_EXITO;
        mostrarToast(0, { mensaje: 'Dirección copiada al portapapeles', tipo: 'exito' });
        setTimeout(() => {
          btnCopiar.classList.remove('is-copied');
          btnCopiar.innerHTML = TEXTO_ORIGINAL;
        }, 2000);
      } catch (e) {
        console.warn('[como-llegar] error copiando:', e);
        btnCopiar.classList.add('is-error');
        btnCopiar.classList.remove('is-copied');
        btnCopiar.innerHTML = HTML_ERROR;
        setTimeout(() => {
          btnCopiar.classList.remove('is-error');
          btnCopiar.innerHTML = TEXTO_ORIGINAL;
        }, 2000);
      }
    });
  }
}

// ============================================================
// §30 — FAQs EXCLUSIVAS
// ============================================================
function initFaqsExclusivas() {
  const drawer = document.getElementById(`${CFG.linea}-faq-drawer`);
  if (!drawer) return;

  const items = drawer.querySelectorAll('details');
  if (items.length === 0) return;

  items.forEach(item => {
    item.addEventListener('toggle', () => {
      if (!item.open) return;
      items.forEach(other => {
        if (other !== item && other.open) other.open = false;
      });
    });
  });
}

// ============================================================
// §26 — ONBOARDING PRIMERA VISITA
// ============================================================
function initOnboarding() {
  const banner = document.getElementById('onboarding-banner');
  if (!banner) return;

  const STORAGE_KEY = `gm.${CFG.linea}.onboarding-visto`;

  try {
    if (localStorage.getItem(STORAGE_KEY) === '1') return;
  } catch (e) {
    return;
  }

  const cerrar = (marcarVisto = true) => {
    banner.classList.remove('is-visible');
    setTimeout(() => { banner.hidden = true; }, 300);
    if (marcarVisto) {
      try { localStorage.setItem(STORAGE_KEY, '1'); } catch (e) {}
    }
  };

  setTimeout(() => {
    if (document.querySelector('.saldos-sheet.open, .outlet-faq-drawer.open, [role="dialog"][aria-hidden="false"]')) {
      return;
    }
    banner.hidden = false;
    requestAnimationFrame(() => banner.classList.add('is-visible'));
  }, 800);

  document.getElementById('onboarding-cerrar')?.addEventListener('click', () => cerrar());
  document.getElementById('onboarding-close-x')?.addEventListener('click', () => cerrar());
  document.getElementById('onboarding-ver-como')?.addEventListener('click', () => {
    document.getElementById('btn-como-funciona')?.click();
    cerrar();
  });
}