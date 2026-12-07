// ============================================================
// assets/js/whatsapp.js
// Módulo compartido de WhatsApp: botón flotante + modal + formulario + envío.
//
// Uso (una vez por página):
//   import { initWhatsApp } from './assets/js/whatsapp.js';
//   initWhatsApp({ linea: 'outlet' });   // origen = linea si no se indica
//
//   familia/outlet.html             → { linea: 'outlet' }
//   familia/catalogo.html           → { linea: 'catalogo' }
//   familia/saldos_exportacion.html → { linea: 'saldos' }
//   (si no se indica, se detecta por la ruta de la página)
//
// Opciones de initWhatsApp:
//   linea                    'catalogo' | 'outlet' | 'saldos'
//   origen                   por defecto igual a la línea
//   paisPorDefecto           'PE'
//   politicaUrl              enlace a la política de privacidad (opcional)
//   requiereConsentimiento   true → casilla obligatoria (opcional)
//   turnstileSiteKey         clave de Cloudflare Turnstile (opcional)
//
//   Incentivos (fase 1):
//   etiquetaBoton            texto del botón flotante; false = solo el ícono
//   teaser                   false = desactiva el globo de invitación
//   teaserTextos             { A: '...', B: '...' } para la prueba A/B
//                            (por defecto, textos propios de cada línea)
//   teaserRetardoMs          8000: espera antes de mostrar el globo
//   teaserScrollPct          0.4: o al bajar este % de la página (lo que ocurra antes)
//   teaserVisibleMs          15000: se oculta solo pasado este tiempo
//   teaserDiasSilencio       7: días sin volver a mostrarlo si lo cierran
//   teaserVariante           'A' | 'B' para forzar una variante (pruebas)
//   inyectarEstilos          false = no inyecta el CSS del globo y de la etiqueta
//
// Eventos (window.trackEvento y CustomEvent 'wa:evento'). Todos incluyen
// linea, origen, variante (A/B), dispositivo (movil|tablet|escritorio) y pagina:
//   wa_teaser_visto    { disparador: 'tiempo' | 'scroll' }
//   wa_teaser_click    { tiempo_visible_ms }
//   wa_teaser_cerrado  { motivo: 'usuario' | 'auto', tiempo_visible_ms }
//   wa_modal_abierto   { apertura: 'boton' | 'teaser' | 'api' | 'evento', teaser_visible }
//   wa_lead_enviado    { apertura, desde_teaser, fusionado, ... }
// Embudo: wa_teaser_visto → wa_modal_abierto → wa_lead_enviado.
//
// Resultado esperado de CatalogoAPI.crearLead (campos opcionales):
//   { id, referencia, vendedor_nombre,
//     fusionado,   // true → el mensaje se sumó a una consulta anterior (mismo asesor)
//     duplicado }  // true → el envío ya estaba registrado (reintento / doble clic)
//
// API pública (global):
//   GMWhatsApp.abrir('mensaje')
//   GMWhatsApp.abrir({ mensaje, productos: [{ producto_id, producto_nombre,
//                      producto_sku, cantidad, unidad_venta_id, unidad_simbolo }] })
//   GMWhatsApp.cerrar()
//   GMWhatsApp.destroy()
//   window.dispatchEvent(new CustomEvent('wa:abrir', { detail: { mensaje, productos } }))
// ============================================================

import { CatalogoAPI } from '../../../shared/js/supabase-client.js';

// ============================================================
// CONSTANTES
// ============================================================
const LINEAS_VALIDAS = ['catalogo', 'outlet', 'saldos'];

const CONFIG_DEFECTO = {
  linea: null,
  origen: null,
  paisPorDefecto: 'PE',
  politicaUrl: null,
  requiereConsentimiento: false,
  turnstileSiteKey: null,

  // Incentivos (fase 1)
  etiquetaBoton: null,        // null = texto propio de la línea
  teaser: true,
  teaserTextos: null,         // null = textos propios de la línea (A/B)
  teaserRetardoMs: 8000,
  teaserScrollPct: 0.4,
  teaserVisibleMs: 15_000,
  teaserDiasSilencio: 7,
  teaserVariante: null,
  inyectarEstilos: true
};

// Textos por línea. IMPORTANTE: son ejemplos; deben reflejar lo que la
// empresa realmente cumple (tiempos de respuesta, asesoría sin costo, etc.).
// teaser: [variante A, variante B] para la prueba A/B.
const TEXTOS_LINEA = {
  outlet: {
    etiqueta: 'Cotiza por WhatsApp',
    teaser: [
      '¿Buscas algo en particular? Te asesoramos sin compromiso.',
      'Cuéntanos qué necesitas y un asesor te contacta por WhatsApp.'
    ]
  },
  saldos: {
    etiqueta: 'Consulta disponibilidad',
    teaser: [
      'Consulta disponibilidad y medidas de nuestros saldos.',
      '¿Buscas una medida o cantidad específica? Escríbenos.'
    ]
  },
  catalogo: {
    etiqueta: 'Cotiza tu obra',
    teaser: [
      '¿Cotizas para tu obra? Cuéntanos y te asesoramos.',
      '¿Necesitas medidas y precios? Un asesor te ayuda.'
    ]
  }
};

const LIBPHONE_URL = 'https://esm.sh/libphonenumber-js@1.12.26/max';
const LIBPHONE_TIMEOUT_MS = 5000;
const ENVIO_TIMEOUT_MS = 15_000;
const MIN_APERTURA_MS = 1500;          // tiempo mínimo entre abrir y enviar (anti-bot)
const COOLDOWN_ENVIO_MS = 60_000;      // espera tras un envío exitoso
const COOLDOWN_KEY = 'gm_wa_ultimo_envio';
const VISITOR_KEY = 'gm_visitor_id';
const AB_KEY = 'gm_wa_ab';                          // variante A/B del visitante
const TEASER_SESION_KEY = 'gm_wa_teaser_sesion';    // ya se mostró en esta sesión
const TEASER_SILENCIO_KEY = 'gm_wa_teaser_silencio'; // lo cerraron o ya enviaron

const LIMITE_NOMBRE = 50;
const LIMITE_MENSAJE = 1000;
const MAX_ENLACES = 2;
const MAX_PRODUCTOS = 20;

// Tipos de número que no sirven para WhatsApp
const TIPOS_NO_MOVIL = new Set([
  'FIXED_LINE', 'TOLL_FREE', 'PREMIUM_RATE', 'SHARED_COST',
  'VOIP', 'PAGER', 'UAN', 'VOICEMAIL', 'PERSONAL_NUMBER'
]);

// Países que aparecen primero en el selector
const PAISES_FRECUENTES = [
  'PE', 'CO', 'MX', 'AR', 'CL', 'EC', 'BO', 'US', 'ES',
  'BR', 'UY', 'PY', 'VE', 'PA', 'CR', 'DO', 'GT'
];

// Lista de respaldo si libphonenumber no carga: [código, nombre, prefijo]
const PAISES_RESPALDO = [
  ['PE', 'Perú', '51'], ['CO', 'Colombia', '57'], ['MX', 'México', '52'],
  ['AR', 'Argentina', '54'], ['CL', 'Chile', '56'], ['EC', 'Ecuador', '593'],
  ['BO', 'Bolivia', '591'], ['US', 'Estados Unidos', '1'], ['ES', 'España', '34'],
  ['BR', 'Brasil', '55'], ['UY', 'Uruguay', '598'], ['PY', 'Paraguay', '595'],
  ['VE', 'Venezuela', '58'], ['PA', 'Panamá', '507'], ['CR', 'Costa Rica', '506'],
  ['DO', 'República Dominicana', '1'], ['GT', 'Guatemala', '502'],
  ['HN', 'Honduras', '504'], ['SV', 'El Salvador', '503'], ['NI', 'Nicaragua', '505'],
  ['CU', 'Cuba', '53'], ['PR', 'Puerto Rico', '1'], ['CA', 'Canadá', '1'],
  ['IT', 'Italia', '39'], ['FR', 'Francia', '33'], ['DE', 'Alemania', '49'],
  ['GB', 'Reino Unido', '44'], ['PT', 'Portugal', '351'], ['CN', 'China', '86']
];

const PLACEHOLDERS_TELEFONO = {
  PE: '9xx xxx xxx',
  CO: '3xx xxx xxxx',
  MX: '55 xxxx xxxx',
  AR: '11 xxxx xxxx',
  CL: '9 xxxx xxxx',
  EC: '9xx xxx xxx',
  BO: '7xx xxxxx',
  US: '(201) 555-0123',
  ES: '6xx xxx xxx',
  BR: '11 9xxxx xxxx',
  UY: '9x xxx xxx',
  PY: '9xx xxx xxx',
  VE: '4xx xxx xxxx',
  PA: '6xxx xxxx',
  CR: '8xxx xxxx',
  DO: '(809) 555-0123',
  GT: '5xxx xxxx'
};
const PLACEHOLDER_GENERICO = 'Número de teléfono';

const T = {
  btnEnviar: 'Enviar consulta',
  btnEnviando: 'Enviando…',
  nombreVacio: 'El nombre es obligatorio.',
  nombreCorto: 'El nombre debe tener al menos 2 letras.',
  nombreLargo: `El nombre no puede tener más de ${LIMITE_NOMBRE} caracteres.`,
  nombreInvalido: 'Solo se permiten letras, espacios, apóstrofes, puntos y guiones.',
  apellidoCorto: 'El apellido debe tener al menos 2 letras.',
  apellidoLargo: `El apellido no puede tener más de ${LIMITE_NOMBRE} caracteres.`,
  apellidoInvalido: 'Solo se permiten letras, espacios, apóstrofes, puntos y guiones.',
  telVacio: 'El teléfono es obligatorio.',
  telInvalido: 'Ingresa un teléfono válido para el país seleccionado.',
  telNoMovil: 'Ingresa un número móvil (el que usas en WhatsApp).',
  telFalso: 'Ingresa un número de teléfono real.',
  telCorto: 'Ingresa un teléfono válido.',
  mensajeLargo: `Máximo ${LIMITE_MENSAJE} caracteres.`,
  mensajeEnlaces: `No incluyas más de ${MAX_ENLACES} enlaces en el mensaje.`,
  consentimiento: 'Debes aceptar para poder enviar tu consulta.',
  verificacion: 'Completa la verificación de seguridad.',
  verificacionFallo: 'No se pudo cargar la verificación de seguridad. Recarga la página e intenta de nuevo.',
  revisaCampos: 'Revisa los campos marcados.',
  esperaUnMomento: 'Espera un momento antes de enviar.',
  yaEnviaste: 'Ya enviaste una consulta hace un momento. Espera un minuto para enviar otra.',
  sinConexion: 'Sin conexión a internet. Revisa tu red e intenta de nuevo.',
  timeout: 'El servidor tardó demasiado en responder. Intenta de nuevo.',
  errorEnvio: 'No pudimos enviar tu consulta. Intenta de nuevo en unos minutos.',
  rateLimit: 'Has enviado muchas consultas. Intenta de nuevo más tarde.',
  datosInvalidos: 'Revisa los datos ingresados e intenta de nuevo.',
  enviadoCerrado: 'Consulta enviada. Un asesor te contactará pronto.',
  enviadoCerradoFusionado: 'Ya teníamos tu consulta. Agregamos tu mensaje y tu asesor te contactará.',
  exitoTitulo: '¡Consulta enviada!',
  exitoTituloFusionado: '¡Ya tenemos tu consulta!',
  exitoTextoGenerico: 'Un asesor te contactará pronto.',
  exitoNotaFusionado: ' Agregamos tu nuevo mensaje a tu consulta anterior.',
  exitoNotaDuplicado: ' Tu consulta ya estaba registrada.',
  fabAria: 'Consultar por WhatsApp',
  cerrarSugerencia: 'Cerrar sugerencia',
  privacidad: 'Al enviar aceptas ser contactado por un asesor.',
  privacidadEnlace: 'Política de privacidad',
  consentimientoTexto: 'Acepto ser contactado por un asesor y el tratamiento de mis datos según la ',
  productosResumen: (nombres, extra) =>
    `Consulta sobre: ${nombres.join(', ')}${extra > 0 ? ` y ${extra} más` : ''}`
};

// ============================================================
// ESTADO INTERNO
// ============================================================
let _waInicializado = false;
let _waAbierto = false;
let _waEnviando = false;
let _waExito = false;
let _waVersion = 0;
let _waTimestampApertura = 0;
let _waResetTimeout = null;
let _waConfigBruta = { ...CONFIG_DEFECTO };
let _waConfig = resolverConfig(_waConfigBruta);

let _waLib = null;
let _waLibPromesa = null;

let _waTelefonoE164 = null;
let _waTelefonoDisplay = null;
let _waProductos = [];
let _waLeadKey = null;
let _waFocoPrevio = null;
let _waOverflowPrevio = '';

let _waTurnstilePromesa = null;
let _waTurnstileId = null;
let _waTurnstileToken = null;
let _waTurnstileFallo = false;

let _waToastTimeout = null;
let _waHandlerKeydown = null;
let _waHandlerEvento = null;

// Incentivos (fase 1)
let _waVariante = null;          // 'A' | 'B'
let _waAperturaActual = null;    // 'boton' | 'teaser' | 'api' | 'evento'
let _waTeaserVisible = false;
let _waTeaserMostrado = false;   // respaldo si sessionStorage no está disponible
let _waTeaserDesde = 0;
let _waTeaserAutoTimer = null;
let _waTeaserLimpiar = null;     // cancela los disparadores pendientes

// ============================================================
// UTILIDADES GENERALES
// ============================================================
const $ = (id) => document.getElementById(id);

function mostrar(elemento, visible) {
  if (!elemento) return;
  elemento.hidden = !visible;
  // Inline para que funcione aunque el CSS fije un display propio
  elemento.style.display = visible ? '' : 'none';
}

function crearEl(tag, { clase, texto, atributos } = {}) {
  const el = document.createElement(tag);
  if (clase) el.className = clase;
  if (texto != null) el.textContent = texto;
  if (atributos) {
    Object.entries(atributos).forEach(([k, v]) => el.setAttribute(k, v));
  }
  return el;
}

function normalizarLinea(valor) {
  if (typeof valor !== 'string') return null;
  const v = valor.trim().toLowerCase();
  return LINEAS_VALIDAS.includes(v) ? v : null;
}

function detectarLineaPorRuta() {
  const ruta = window.location.pathname.toLowerCase();
  if (ruta.includes('saldos')) return 'saldos';
  if (ruta.includes('outlet')) return 'outlet';
  if (ruta.includes('catalogo')) return 'catalogo';
  return null;
}

/** linea y origen coinciden con la página: outlet, catalogo o saldos. */
function resolverConfig(bruta) {
  const linea = normalizarLinea(bruta.linea) || detectarLineaPorRuta() || 'outlet';
  const origen = normalizarLinea(bruta.origen) || linea;
  return { ...bruta, linea, origen };
}

function generarUUID() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function generarVisitorId() {
  let id = null;
  try { id = localStorage.getItem(VISITOR_KEY); } catch { /* sin almacenamiento */ }
  if (!id) {
    id = generarUUID();
    try { localStorage.setItem(VISITOR_KEY, id); } catch { /* sin almacenamiento */ }
  }
  return id;
}

function conTimeout(promesa, ms) {
  let t;
  const limite = new Promise((_, reject) => {
    t = setTimeout(() => {
      const err = new Error('timeout');
      err.code = 'timeout';
      reject(err);
    }, ms);
  });
  return Promise.race([promesa, limite]).finally(() => clearTimeout(t));
}

function detectarDispositivo() {
  const ancho = window.innerWidth;
  if (ancho < 768) return 'movil';
  if (ancho < 1024) return 'tablet';
  return 'escritorio';
}

/** Variante A/B del visitante: se asigna una vez y se conserva entre visitas. */
function obtenerVariante() {
  if (_waVariante) return _waVariante;

  const forzada = String(_waConfig.teaserVariante || '').toUpperCase();
  if (forzada === 'A' || forzada === 'B') {
    _waVariante = forzada;
    return _waVariante;
  }

  let v = null;
  try { v = localStorage.getItem(AB_KEY); } catch { /* sin almacenamiento */ }
  if (v !== 'A' && v !== 'B') {
    v = Math.random() < 0.5 ? 'A' : 'B';
    try { localStorage.setItem(AB_KEY, v); } catch { /* sin almacenamiento */ }
  }
  _waVariante = v;
  return _waVariante;
}

/**
 * Registra un evento con el contexto común (línea, origen, variante,
 * dispositivo, página). Va a window.trackEvento si existe y además se emite
 * como CustomEvent 'wa:evento' para conectarlo a GA4, GTM, etc.
 */
function track(evento, datos = {}) {
  const payload = {
    linea: _waConfig.linea,
    origen: _waConfig.origen,
    variante: obtenerVariante(),
    dispositivo: detectarDispositivo(),
    pagina: window.location.pathname,
    ...datos
  };

  if (typeof window.trackEvento === 'function') {
    try { window.trackEvento(evento, payload); } catch { /* ignorar */ }
  }
  try {
    window.dispatchEvent(new CustomEvent('wa:evento', { detail: { evento, datos: payload } }));
  } catch { /* ignorar */ }
}

/** Limpia caracteres de control y de ancho cero. Normaliza a NFC. */
function limpiarTexto(texto, { multilinea = false } = {}) {
  let t = String(texto ?? '').normalize('NFC');
  t = t.replace(/[\u200B-\u200D\u2060\uFEFF]/g, '');
  t = multilinea
    ? t.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    : t.replace(/[\u0000-\u001F\u007F]/g, ' ');
  return t;
}

function colapsarEspacios(texto) {
  return texto.replace(/\s+/g, ' ').trim();
}

// ============================================================
// HTML DEL BOTÓN FLOTANTE Y DEL MODAL (solo marcado estático)
// ============================================================
const ICONO_WA_PATH = 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.885-9.885 9.885m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z';

const ICONO_WA_SVG = (size) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" fill="currentColor"><path d="${ICONO_WA_PATH}"/></svg>`;

const BTN_ENVIAR_HTML = `
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <line x1="22" y1="2" x2="11" y2="13"/>
    <polygon points="22 2 15 22 11 13 2 9 22 2"/>
  </svg>
  <span class="wa-btn__label">${T.btnEnviar}</span>
`;

function htmlWhatsApp() {
  return `
  <!-- Botón flotante -->
  <button type="button" class="wa-fab" id="wa-fab"
          aria-label="${T.fabAria}" aria-haspopup="dialog" aria-controls="wa-modal">
    ${ICONO_WA_SVG(28)}
    <span class="wa-fab__etiqueta" id="wa-fab-etiqueta"></span>
  </button>

  <!-- Globo de invitación (aparece según el comportamiento del visitante) -->
  <div class="wa-teaser" id="wa-teaser" style="display:none" hidden>
    <button type="button" class="wa-teaser__cuerpo" id="wa-teaser-abrir">
      <span class="wa-teaser__texto" id="wa-teaser-texto"></span>
    </button>
    <button type="button" class="wa-teaser__cerrar" id="wa-teaser-cerrar" aria-label="${T.cerrarSugerencia}">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <line x1="18" y1="6" x2="6" y2="18"/>
        <line x1="6" y1="6" x2="18" y2="18"/>
      </svg>
    </button>
  </div>

  <!-- Modal -->
  <div class="wa-modal" id="wa-modal" role="dialog" aria-modal="true"
       aria-labelledby="wa-modal-title" aria-hidden="true">
    <div class="wa-modal__backdrop" id="wa-modal-backdrop"></div>
    <div class="wa-modal__panel">

      <div class="wa-modal__header">
        <div class="wa-modal__header-icon">${ICONO_WA_SVG(22)}</div>
        <div class="wa-modal__header-text">
          <h2 class="wa-modal__title" id="wa-modal-title">¿Tienes dudas? Escríbenos</h2>
          <p class="wa-modal__subtitle">Cuéntanos qué necesitas y un asesor te contactará.</p>
        </div>
        <button type="button" class="wa-modal__close" id="wa-modal-close" aria-label="Cerrar">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18"/>
            <line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>

      <form class="wa-form" id="wa-form" novalidate>
        <!-- Honeypot -->
        <div class="wa-hp" style="position:absolute; left:-10000px; top:auto; width:1px; height:1px; overflow:hidden;" aria-hidden="true">
          <label for="wa-website">No completar</label>
          <input id="wa-website" name="website" type="text" tabindex="-1" autocomplete="off" value="">
        </div>

        <p class="wa-productos-resumen" id="wa-productos-resumen" hidden></p>


        <div class="wa-field">
          <label for="wa-nombre">Nombre <span class="wa-required">*</span></label>
          <input id="wa-nombre" name="nombre" type="text" placeholder="Ej. Carlos"
                 autocomplete="given-name" autocapitalize="words" maxlength="${LIMITE_NOMBRE}"
                 required aria-required="true" aria-describedby="wa-err-nombre">
          <div class="wa-error" id="wa-err-nombre" aria-live="polite"></div>
        </div>

        <div class="wa-field">
          <label for="wa-apellido">Apellido (opcional)</label>
          <input id="wa-apellido" name="apellido" type="text" placeholder="Ej. Chumpitaz"
                 autocomplete="family-name" autocapitalize="words" maxlength="${LIMITE_NOMBRE}"
                 aria-describedby="wa-err-apellido">
          <div class="wa-error" id="wa-err-apellido" aria-live="polite"></div>
        </div>

        <div class="wa-field">
          <label for="wa-telefono">Teléfono / WhatsApp <span class="wa-required">*</span></label>
          <div class="wa-phone-wrapper">
            <select id="wa-pais" class="wa-pais-select" aria-label="País"></select>
            <input id="wa-telefono" name="telefono" type="tel" inputmode="tel"
                   placeholder="9xx xxx xxx" autocomplete="tel-national" maxlength="25"
                   required aria-required="true" aria-describedby="wa-err-telefono">
          </div>
          <div class="wa-error" id="wa-err-telefono" aria-live="polite"></div>
        </div>

        <div class="wa-field">
          <label for="wa-mensaje">Mensaje</label>
          <textarea id="wa-mensaje" name="mensaje" rows="3"
                    placeholder="¿Qué producto buscas? ¿Para qué proyecto? (opcional)"
                    maxlength="${LIMITE_MENSAJE}" aria-describedby="wa-err-mensaje wa-contador"></textarea>
          <div class="wa-counter" id="wa-contador">0/${LIMITE_MENSAJE}</div>
          <div class="wa-error" id="wa-err-mensaje" aria-live="polite"></div>
        </div>

        <div class="wa-field wa-consent" id="wa-consent-wrap" hidden>
          <label class="wa-consent__label" for="wa-consent">
            <input type="checkbox" id="wa-consent" aria-describedby="wa-err-consent">
            <span id="wa-consent-texto"></span>
          </label>
          <div class="wa-error" id="wa-err-consent" aria-live="polite"></div>
        </div>

        <div class="wa-turnstile" id="wa-turnstile" hidden></div>
        <div class="wa-error" id="wa-err-turnstile" aria-live="polite"></div>

        <div class="wa-actions">
          <button type="submit" class="wa-btn wa-btn--primary" id="wa-submit">${BTN_ENVIAR_HTML}</button>
        </div>

        <p class="wa-privacy" id="wa-privacy"></p>
      </form>

      <div class="wa-success" id="wa-success" hidden>
        <div class="wa-success__icon">
          <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
            <polyline points="22 4 12 14.01 9 11.01"/>
          </svg>
        </div>
        <h3 class="wa-success__title" id="wa-success-title" tabindex="-1">¡Consulta enviada!</h3>
        <p class="wa-success__text" id="wa-success-text">Un asesor te contactará pronto.</p>
        <p class="wa-success__ref" id="wa-success-ref" hidden></p>
        <div class="wa-success__actions">
          <button type="button" class="wa-btn wa-btn--ghost" id="wa-success-cerrar">Cerrar</button>
        </div>
      </div>

    </div>
  </div>
  `;
}

/** Aplica la configuración que afecta al marcado (consentimiento, política, Turnstile). */
function aplicarConfigUI() {
  inyectarEstilos();

  // Botón flotante con texto (o solo el ícono si etiquetaBoton es false)
  const $fab = $('wa-fab');
  const $etiqueta = $('wa-fab-etiqueta');
  const etiqueta = etiquetaBoton();
  if ($fab && $etiqueta) {
    $etiqueta.textContent = etiqueta;
    $fab.classList.toggle('wa-fab--etiqueta', !!etiqueta);
    $fab.setAttribute('aria-label', etiqueta || T.fabAria);
  }

  const $privacy = $('wa-privacy');
  const $consentWrap = $('wa-consent-wrap');
  const $consentTexto = $('wa-consent-texto');

  const enlace = () => {
    const a = crearEl('a', { texto: T.privacidadEnlace, atributos: { target: '_blank', rel: 'noopener noreferrer' } });
    a.href = _waConfig.politicaUrl;
    return a;
  };

  if ($privacy) {
    $privacy.replaceChildren(document.createTextNode(T.privacidad));
    if (_waConfig.politicaUrl && !_waConfig.requiereConsentimiento) {
      $privacy.append(' ', enlace(), '.');
    }
    mostrar($privacy, !_waConfig.requiereConsentimiento);
  }

  if ($consentWrap && $consentTexto) {
    $consentTexto.replaceChildren(document.createTextNode(T.consentimientoTexto));
    if (_waConfig.politicaUrl) {
      $consentTexto.append(enlace(), '.');
    } else {
      $consentTexto.append(T.privacidadEnlace.toLowerCase() + '.');
    }
    mostrar($consentWrap, !!_waConfig.requiereConsentimiento);
  }
}

// ============================================================
// LIBPHONENUMBER (carga diferida con timeout)
// ============================================================
function cargarLibPhone() {
  if (_waLib) return Promise.resolve(_waLib);
  if (_waLibPromesa) return _waLibPromesa;

  _waLibPromesa = conTimeout(import(/* @vite-ignore */ LIBPHONE_URL), LIBPHONE_TIMEOUT_MS)
    .then((mod) => {
      _waLib = mod;
      poblarPaises();
      return _waLib;
    })
    .catch((e) => {
      console.warn('[wa] no se pudo cargar libphonenumber-js:', e?.message || e);
      _waLibPromesa = null; // permite reintentar en la próxima apertura
      return null;
    });

  return _waLibPromesa;
}

// ============================================================
// PAÍSES
// ============================================================
function obtenerListaPaises() {
  if (_waLib?.getCountries && _waLib?.getCountryCallingCode) {
    let nombres = null;
    try { nombres = new Intl.DisplayNames(['es'], { type: 'region' }); } catch { /* sin soporte */ }

    return _waLib.getCountries().map((codigo) => {
      let nombre = codigo;
      try { nombre = nombres?.of(codigo) || codigo; } catch { /* código no soportado */ }
      return { codigo, nombre, prefijo: _waLib.getCountryCallingCode(codigo) };
    });
  }
  return PAISES_RESPALDO.map(([codigo, nombre, prefijo]) => ({ codigo, nombre, prefijo }));
}

function crearOpcionPais({ codigo, nombre, prefijo }) {
  const op = document.createElement('option');
  op.value = codigo;
  op.textContent = `${nombre} (+${prefijo})`;
  return op;
}

function poblarPaises() {
  const $pais = $('wa-pais');
  if (!$pais) return;

  const seleccionado = $pais.value || _waConfig.paisPorDefecto;
  const lista = obtenerListaPaises();
  const porCodigo = new Map(lista.map((p) => [p.codigo, p]));

  const frecuentes = PAISES_FRECUENTES.map((c) => porCodigo.get(c)).filter(Boolean);
  const codigosFrecuentes = new Set(frecuentes.map((p) => p.codigo));
  const otros = lista
    .filter((p) => !codigosFrecuentes.has(p.codigo))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  const grupoFrecuentes = crearEl('optgroup', { atributos: { label: 'Frecuentes' } });
  frecuentes.forEach((p) => grupoFrecuentes.append(crearOpcionPais(p)));

  const grupoOtros = crearEl('optgroup', { atributos: { label: 'Otros países' } });
  otros.forEach((p) => grupoOtros.append(crearOpcionPais(p)));

  $pais.replaceChildren(grupoFrecuentes);
  if (otros.length) $pais.append(grupoOtros);

  const existe = [...$pais.options].some((o) => o.value === seleccionado);
  $pais.value = existe ? seleccionado : (porCodigo.has('PE') ? 'PE' : $pais.options[0]?.value);
  actualizarPlaceholderTelefono();
}

function actualizarPlaceholderTelefono() {
  const $pais = $('wa-pais');
  const $tel = $('wa-telefono');
  if (!$pais || !$tel) return;
  $tel.placeholder = PLACEHOLDERS_TELEFONO[$pais.value] || PLACEHOLDER_GENERICO;
}

// ============================================================
// TELÉFONO: formato, detección de país y validación
// ============================================================
/** Si pegan o escriben un número con +código, selecciona el país y lo formatea. */
function detectarPaisInternacional() {
  const $tel = $('wa-telefono');
  const $pais = $('wa-pais');
  if (!$tel || !$pais || !_waLib?.AsYouType) return false;

  const valor = $tel.value.trim();
  if (!/^(\+|00)/.test(valor)) return false;

  const normalizado = valor.replace(/^00/, '+');
  try {
    const f = new _waLib.AsYouType();
    f.input(normalizado);
    const pais = f.getCountry();
    if (!pais || ![...$pais.options].some((o) => o.value === pais)) return false;

    $pais.value = pais;
    actualizarPlaceholderTelefono();

    const numero = f.getNumber();
    if (numero?.nationalNumber) {
      $tel.value = numero.formatNational();
    }
    return true;
  } catch {
    return false;
  }
}

/** Formatea mientras se escribe, conservando la posición del cursor. */
function formatearTelefono() {
  const $tel = $('wa-telefono');
  const $pais = $('wa-pais');
  if (!$tel || !$pais || !_waLib?.AsYouType) return;

  const valor = $tel.value;
  if (/^(\+|00)/.test(valor.trim())) return;

  const pos = $tel.selectionStart ?? valor.length;
  const digitosAntes = valor.slice(0, pos).replace(/\D/g, '').length;
  const formateado = new _waLib.AsYouType($pais.value).input(valor);
  if (formateado === valor) return;

  $tel.value = formateado;

  let nuevaPos = formateado.length;
  if (digitosAntes === 0) {
    nuevaPos = 0;
  } else {
    let contados = 0;
    for (let i = 0; i < formateado.length; i++) {
      if (/\d/.test(formateado[i])) contados++;
      if (contados === digitosAntes) { nuevaPos = i + 1; break; }
    }
  }
  try { $tel.setSelectionRange(nuevaPos, nuevaPos); } catch { /* no soportado */ }
}

function onTelefonoInput() {
  if (!detectarPaisInternacional()) formatearTelefono();
}

/** Detecta números falsos evidentes: todos iguales o secuencias. */
function esNumeroFalso(nacional) {
  const d = String(nacional).replace(/\D/g, '');
  if (d.length < 6) return false;
  if (/^(\d)\1+$/.test(d)) return true;
  if (d.length >= 7) {
    const asc = '01234567890123456789';
    const desc = '98765432109876543210';
    if (asc.includes(d) || desc.includes(d)) return true;
  }
  return false;
}

function prefijoRespaldo(pais) {
  const fila = PAISES_RESPALDO.find(([codigo]) => codigo === pais);
  return fila ? fila[2] : '';
}

function validarTelefono() {
  const $tel = $('wa-telefono');
  const $pais = $('wa-pais');
  if (!$tel || !$pais) return false;

  _waTelefonoE164 = null;
  _waTelefonoDisplay = null;

  const valor = $tel.value.trim();
  if (!valor) return setError('wa-telefono', 'wa-err-telefono', T.telVacio);

  if (_waLib?.parsePhoneNumberFromString) {
    let phone = null;
    try {
      const normalizado = /^(\+|00)/.test(valor) ? valor.replace(/^00/, '+') : valor;
      phone = _waLib.parsePhoneNumberFromString(normalizado, $pais.value);
    } catch { phone = null; }

    if (!phone || !phone.isValid()) {
      return setError('wa-telefono', 'wa-err-telefono', T.telInvalido);
    }
    const tipo = typeof phone.getType === 'function' ? phone.getType() : undefined;
    if (tipo && TIPOS_NO_MOVIL.has(tipo)) {
      return setError('wa-telefono', 'wa-err-telefono', T.telNoMovil);
    }
    if (esNumeroFalso(phone.nationalNumber)) {
      return setError('wa-telefono', 'wa-err-telefono', T.telFalso);
    }

    _waTelefonoE164 = phone.number;
    _waTelefonoDisplay = phone.formatInternational();
    setError('wa-telefono', 'wa-err-telefono', '');
    return true;
  }

  // Respaldo sin librería (validación más básica)
  const digitos = valor.replace(/\D/g, '');
  if (digitos.length < 8 || digitos.length > 15) {
    return setError('wa-telefono', 'wa-err-telefono', T.telCorto);
  }
  if (esNumeroFalso(digitos)) {
    return setError('wa-telefono', 'wa-err-telefono', T.telFalso);
  }
  const prefijo = prefijoRespaldo($pais.value);
  _waTelefonoE164 = `+${prefijo}${digitos.replace(/^0+/, '')}`;
  _waTelefonoDisplay = _waTelefonoE164;
  setError('wa-telefono', 'wa-err-telefono', '');
  return true;
}

// ============================================================
// VALIDACIONES DE TEXTO
// ============================================================
/** Marca u oculta el error de un campo. Devuelve true si no hay error. */
function setError(idInput, idError, mensaje) {
  const $input = $(idInput);
  const $err = $(idError);
  if ($input) {
    if (mensaje) {
      $input.classList.add('wa-input-error');
      $input.setAttribute('aria-invalid', 'true');
    } else {
      $input.classList.remove('wa-input-error');
      $input.removeAttribute('aria-invalid');
    }
  }
  if ($err) $err.textContent = mensaje || '';
  return !mensaje;
}

const RE_NOMBRE = /^[\p{L}\p{M}][\p{L}\p{M}\s'’.-]*$/u;
const RE_URL_O_ARROBA = /https?:|www\.|@/i;

function validarPersona({ idInput, idError, obligatorio, msgVacio, msgCorto, msgLargo, msgInvalido }) {
  const $input = $(idInput);
  if (!$input) return true;

  const valor = colapsarEspacios(limpiarTexto($input.value));
  $input.value = valor;

  if (!valor) {
    return setError(idInput, idError, obligatorio ? msgVacio : '');
  }
  if (valor.length > LIMITE_NOMBRE) return setError(idInput, idError, msgLargo);

  const letras = (valor.match(/\p{L}/gu) || []).length;
  if (letras < 2) return setError(idInput, idError, msgCorto);
  if (!RE_NOMBRE.test(valor) || RE_URL_O_ARROBA.test(valor)) {
    return setError(idInput, idError, msgInvalido);
  }
  return setError(idInput, idError, '');
}

const validarNombre = () => validarPersona({
  idInput: 'wa-nombre', idError: 'wa-err-nombre', obligatorio: true,
  msgVacio: T.nombreVacio, msgCorto: T.nombreCorto,
  msgLargo: T.nombreLargo, msgInvalido: T.nombreInvalido
});

const validarApellido = () => validarPersona({
  idInput: 'wa-apellido', idError: 'wa-err-apellido', obligatorio: false,
  msgVacio: '', msgCorto: T.apellidoCorto,
  msgLargo: T.apellidoLargo, msgInvalido: T.apellidoInvalido
});

function validarMensaje() {
  const $msg = $('wa-mensaje');
  if (!$msg) return true;

  const limpio = limpiarTexto($msg.value, { multilinea: true }).trim();
  if (limpio.length > LIMITE_MENSAJE) {
    return setError('wa-mensaje', 'wa-err-mensaje', T.mensajeLargo);
  }
  const enlaces = (limpio.match(/https?:\/\/|www\./gi) || []).length;
  if (enlaces > MAX_ENLACES) {
    return setError('wa-mensaje', 'wa-err-mensaje', T.mensajeEnlaces);
  }
  return setError('wa-mensaje', 'wa-err-mensaje', '');
}

function validarConsentimiento() {
  if (!_waConfig.requiereConsentimiento) return true;
  const ok = !!$('wa-consent')?.checked;
  return setError('wa-consent', 'wa-err-consent', ok ? '' : T.consentimiento);
}

function validarTurnstile() {
  if (!_waConfig.turnstileSiteKey) return true;
  if (_waTurnstileFallo) {
    $('wa-err-turnstile').textContent = T.verificacionFallo;
    return false;
  }
  if (!_waTurnstileToken) {
    $('wa-err-turnstile').textContent = T.verificacion;
    return false;
  }
  $('wa-err-turnstile').textContent = '';
  return true;
}

function actualizarContador() {
  const $msg = $('wa-mensaje');
  const $cont = $('wa-contador');
  if ($msg && $cont) $cont.textContent = `${$msg.value.length}/${LIMITE_MENSAJE}`;
}

// ============================================================
// TURNSTILE (opcional)
// ============================================================
function cargarTurnstile() {
  if (window.turnstile) return Promise.resolve();
  if (_waTurnstilePromesa) return _waTurnstilePromesa;

  _waTurnstilePromesa = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => { _waTurnstilePromesa = null; reject(new Error('turnstile')); };
    document.head.appendChild(s);
  });
  return _waTurnstilePromesa;
}

async function montarTurnstile() {
  if (!_waConfig.turnstileSiteKey) return;
  const $cont = $('wa-turnstile');
  if (!$cont) return;

  mostrar($cont, true);
  try {
    await cargarTurnstile();
    _waTurnstileFallo = false;
    if (_waTurnstileId == null && window.turnstile) {
      _waTurnstileId = window.turnstile.render($cont, {
        sitekey: _waConfig.turnstileSiteKey,
        callback: (token) => {
          _waTurnstileToken = token;
          const $e = $('wa-err-turnstile');
          if ($e) $e.textContent = '';
        },
        'expired-callback': () => { _waTurnstileToken = null; },
        'error-callback': () => { _waTurnstileToken = null; }
      });
    }
  } catch {
    _waTurnstileFallo = true;
  }
}

function reiniciarTurnstile() {
  _waTurnstileToken = null;
  if (_waTurnstileId != null && window.turnstile) {
    try { window.turnstile.reset(_waTurnstileId); } catch { /* ignorar */ }
  }
}

// ============================================================
// PRODUCTOS (opcional, vienen de GMWhatsApp.abrir)
// ============================================================
function sanitizarProductos(lista) {
  if (!Array.isArray(lista)) return [];
  return lista.slice(0, MAX_PRODUCTOS).map((p) => {
    const nombre = colapsarEspacios(limpiarTexto(p?.producto_nombre)).slice(0, 150);
    const cantidad = Number.parseFloat(p?.cantidad);
    return {
      producto_id: p?.producto_id || null,
      producto_nombre: nombre || 'Producto sin nombre',
      producto_sku: p?.producto_sku ? String(p.producto_sku).slice(0, 60) : null,
      cantidad: Number.isFinite(cantidad) && cantidad > 0 ? cantidad : 1,
      unidad_venta_id: p?.unidad_venta_id || null,
      unidad_simbolo: p?.unidad_simbolo ? String(p.unidad_simbolo).slice(0, 10) : 'und'
    };
  });
}

function actualizarResumenProductos() {
  const $r = $('wa-productos-resumen');
  if (!$r) return;
  if (!_waProductos.length) {
    $r.textContent = '';
    mostrar($r, false);
    return;
  }
  const nombres = _waProductos.slice(0, 3).map((p) => p.producto_nombre);
  $r.textContent = T.productosResumen(nombres, _waProductos.length - nombres.length);
  mostrar($r, true);
}

// ============================================================
// INCENTIVOS (FASE 1): ETIQUETA Y GLOBO DE INVITACIÓN
// ============================================================

// Estilos mínimos para que funcione sin tocar tu CSS. Puedes sobrescribirlos
// o desactivarlos con inyectarEstilos: false. Posición del globo ajustable con
// las variables --wa-teaser-right, --wa-teaser-bottom y --wa-teaser-z.
const ESTILOS_FASE1 = `
.wa-fab.wa-fab--etiqueta{width:auto;min-width:0;height:auto;padding:12px 18px 12px 14px;border-radius:999px;display:inline-flex;align-items:center;gap:8px}
.wa-fab__etiqueta{font-family:inherit;font-size:14px;font-weight:600;line-height:1;white-space:nowrap}
.wa-fab__etiqueta:empty{display:none}
@keyframes wa-pulso{0%{box-shadow:0 0 0 0 rgba(37,211,102,.55)}100%{box-shadow:0 0 0 16px rgba(37,211,102,0)}}
.wa-fab.wa-fab--pulso{animation:wa-pulso 1.4s ease-out 3}
.wa-teaser{position:fixed;right:var(--wa-teaser-right,16px);bottom:var(--wa-teaser-bottom,88px);z-index:var(--wa-teaser-z,9998);display:flex;align-items:flex-start;max-width:min(280px,calc(100vw - 32px));background:#fff;color:#1a1210;border:1px solid rgba(0,0,0,.08);border-radius:14px 14px 4px 14px;box-shadow:0 8px 28px rgba(0,0,0,.18);opacity:0;transform:translateY(8px);transition:opacity .25s ease,transform .25s ease}
.wa-teaser[hidden]{display:none}
.wa-teaser.is-visible{opacity:1;transform:none}
.wa-teaser__cuerpo{flex:1;margin:0;padding:12px 4px 12px 14px;border:0;background:none;color:inherit;font:inherit;font-size:13.5px;line-height:1.4;text-align:left;cursor:pointer}
.wa-teaser__cerrar{flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;margin:6px 6px 0 0;border:0;border-radius:50%;background:transparent;color:#6e6559;cursor:pointer}
.wa-teaser__cerrar:hover{background:rgba(0,0,0,.06)}
.wa-teaser__cuerpo:focus-visible,.wa-teaser__cerrar:focus-visible{outline:2px solid #075e54;outline-offset:2px}
@media (prefers-reduced-motion:reduce){.wa-teaser{transition:none}.wa-fab.wa-fab--pulso{animation:none}}
`;

function inyectarEstilos() {
  if (_waConfig.inyectarEstilos === false || document.getElementById('wa-estilos-fase1')) return;
  const style = document.createElement('style');
  style.id = 'wa-estilos-fase1';
  style.textContent = ESTILOS_FASE1;
  document.head.appendChild(style);
}

// ---------- Textos según la línea ----------
function textosLinea() {
  return TEXTOS_LINEA[_waConfig.linea] || TEXTOS_LINEA.outlet;
}

function etiquetaBoton() {
  if (_waConfig.etiquetaBoton === false) return '';
  return colapsarEspacios(limpiarTexto(_waConfig.etiquetaBoton || textosLinea().etiqueta)).slice(0, 30);
}

/** Textos del globo para la prueba A/B: { A, B }. */
function textosTeaser() {
  const c = _waConfig.teaserTextos;
  if (typeof c === 'string' && c.trim()) return { A: c.trim(), B: c.trim() };
  if (c && typeof c === 'object' && (c.A || c.B)) {
    return { A: String(c.A || c.B), B: String(c.B || c.A) };
  }
  const [a, b] = textosLinea().teaser;
  return { A: a, B: b || a };
}

// ---------- Globo de invitación ----------
function teaserSilenciado() {
  try {
    const marca = Number(localStorage.getItem(TEASER_SILENCIO_KEY));
    if (!Number.isFinite(marca) || marca <= 0) return false;
    const dias = Number(_waConfig.teaserDiasSilencio);
    return Date.now() - marca < (Number.isFinite(dias) ? dias : 7) * 86_400_000;
  } catch {
    return false;
  }
}

/** Evita volver a mostrar el globo durante teaserDiasSilencio días. */
function silenciarTeaser() {
  try { localStorage.setItem(TEASER_SILENCIO_KEY, String(Date.now())); } catch { /* ignorar */ }
}

function teaserYaMostradoEnSesion() {
  try { return sessionStorage.getItem(TEASER_SESION_KEY) === '1'; } catch { return _waTeaserMostrado; }
}

function marcarTeaserMostrado() {
  _waTeaserMostrado = true;
  try { sessionStorage.setItem(TEASER_SESION_KEY, '1'); } catch { /* ignorar */ }
}

function teaserPermitido() {
  return _waConfig.teaser !== false
    && !_waAbierto
    && !_waTeaserVisible
    && !teaserYaMostradoEnSesion()
    && !teaserSilenciado()
    && !!textosTeaser()[obtenerVariante()];
}

function mostrarTeaser(disparador) {
  if (!teaserPermitido()) return;

  const $teaser = $('wa-teaser');
  const $texto = $('wa-teaser-texto');
  if (!$teaser || !$texto) return;

  $texto.textContent = textosTeaser()[obtenerVariante()];
  mostrar($teaser, true);
  requestAnimationFrame(() => $teaser.classList.add('is-visible'));

  _waTeaserVisible = true;
  _waTeaserDesde = Date.now();
  marcarTeaserMostrado();
  $('wa-fab')?.classList.add('wa-fab--pulso');

  const visibleMs = Number(_waConfig.teaserVisibleMs);
  _waTeaserAutoTimer = setTimeout(
    () => cerrarTeaser('auto'),
    Number.isFinite(visibleMs) && visibleMs > 0 ? visibleMs : 15_000
  );

  track('wa_teaser_visto', { disparador });
}

/** Oculta el globo sin registrar eventos (lo usan los demás flujos). */
function ocultarTeaser() {
  clearTimeout(_waTeaserAutoTimer);
  _waTeaserVisible = false;
  $('wa-fab')?.classList.remove('wa-fab--pulso');

  const $teaser = $('wa-teaser');
  if (!$teaser) return;
  $teaser.classList.remove('is-visible');
  setTimeout(() => { if (!_waTeaserVisible) mostrar($teaser, false); }, 250);
}

/** motivo: 'usuario' (silencia por varios días) | 'auto' (se oculta solo). */
function cerrarTeaser(motivo) {
  if (!_waTeaserVisible) return;
  const visibleMs = Date.now() - _waTeaserDesde;
  ocultarTeaser();
  if (motivo === 'usuario') silenciarTeaser();
  track('wa_teaser_cerrado', { motivo, tiempo_visible_ms: visibleMs });
}

function clickTeaser() {
  if (!_waTeaserVisible) return;
  track('wa_teaser_click', { tiempo_visible_ms: Date.now() - _waTeaserDesde });
  abrirWaModal({ desde: 'teaser' });
}

/** Muestra el globo tras teaserRetardoMs o al bajar teaserScrollPct de la página. */
function programarTeaser() {
  if (!teaserPermitido()) return;

  let disparado = false;
  let timer = null;
  let alVolver = null;

  const onScroll = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const pct = Number(_waConfig.teaserScrollPct);
    if (max > 0 && Number.isFinite(pct) && window.scrollY / max >= pct) disparar('scroll');
  };

  const cancelar = () => {
    clearTimeout(timer);
    window.removeEventListener('scroll', onScroll);
    if (alVolver) document.removeEventListener('visibilitychange', alVolver);
  };

  const disparar = (disparador) => {
    if (disparado) return;
    disparado = true;
    clearTimeout(timer);
    window.removeEventListener('scroll', onScroll);

    if (document.visibilityState === 'visible') {
      mostrarTeaser(disparador);
      return;
    }
    // Pestaña en segundo plano: se espera a que el usuario vuelva
    alVolver = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', alVolver);
      alVolver = null;
      mostrarTeaser(disparador);
    };
    document.addEventListener('visibilitychange', alVolver);
  };

  const retardo = Number(_waConfig.teaserRetardoMs);
  timer = setTimeout(() => disparar('tiempo'), Number.isFinite(retardo) ? retardo : 8000);
  window.addEventListener('scroll', onScroll, { passive: true });
  _waTeaserLimpiar = cancelar;
}

function limpiarTeaser() {
  _waTeaserLimpiar?.();
  _waTeaserLimpiar = null;
  clearTimeout(_waTeaserAutoTimer);
  _waTeaserVisible = false;
}

// ============================================================
// TOAST (autocontenido)
// ============================================================
function mostrarToast(mensaje, tipo = 'info') {
  $('gm-toast-solicitud')?.remove();
  clearTimeout(_waToastTimeout);

  const iconos = {
    exito: '<svg class="gm-toast-solicitud__icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
    error: '<svg class="gm-toast-solicitud__icon gm-toast-solicitud__icon--error" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    info: '<svg class="gm-toast-solicitud__icon gm-toast-solicitud__icon--info" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
  };

  const toast = crearEl('div', {
    clase: `gm-toast-solicitud gm-toast-solicitud--${tipo}`,
    atributos: { id: 'gm-toast-solicitud', role: tipo === 'error' ? 'alert' : 'status' }
  });
  toast.insertAdjacentHTML('afterbegin', iconos[tipo] || iconos.info); // marcado estático
  toast.append(crearEl('span', { clase: 'gm-toast-solicitud__text', texto: mensaje }));
  document.body.appendChild(toast);

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    toast.classList.add('is-visible');
  } else {
    requestAnimationFrame(() => toast.classList.add('is-visible'));
  }

  _waToastTimeout = setTimeout(() => {
    toast.classList.remove('is-visible');
    setTimeout(() => toast.remove(), 250);
  }, 4000);
}

// ============================================================
// ESTADO DEL BOTÓN
// ============================================================
function botonCargando() {
  const $btn = $('wa-submit');
  if (!$btn) return;
  $btn.disabled = true;
  $btn.setAttribute('aria-busy', 'true');
  $btn.replaceChildren(
    crearEl('span', { clase: 'wa-spinner', atributos: { 'aria-hidden': 'true' } }),
    document.createTextNode(` ${T.btnEnviando}`)
  );
}

function botonNormal() {
  const $btn = $('wa-submit');
  if (!$btn) return;
  $btn.disabled = false;
  $btn.removeAttribute('aria-busy');
  $btn.innerHTML = BTN_ENVIAR_HTML; // marcado estático
}

// ============================================================
// COOLDOWN TRAS ENVÍO EXITOSO
// ============================================================
function segundosCooldown() {
  try {
    const ultimo = Number(localStorage.getItem(COOLDOWN_KEY));
    if (!Number.isFinite(ultimo) || ultimo <= 0) return 0;
    const restante = COOLDOWN_ENVIO_MS - (Date.now() - ultimo);
    return restante > 0 ? Math.ceil(restante / 1000) : 0;
  } catch {
    return 0;
  }
}

function registrarEnvio() {
  try { localStorage.setItem(COOLDOWN_KEY, String(Date.now())); } catch { /* ignorar */ }
  silenciarTeaser(); // quien ya escribió no necesita más invitaciones
}

// ============================================================
// ENVÍO
// ============================================================
function enfocarPrimerError() {
  const orden = ['wa-nombre', 'wa-apellido', 'wa-telefono', 'wa-mensaje', 'wa-consent'];
  const primero = orden.map($).find((el) => el?.getAttribute('aria-invalid') === 'true');
  primero?.focus();
}

async function enviarWaLead(e) {
  e.preventDefault();
  if (!_waAbierto || _waEnviando) return;

  // 1. Honeypot: se simula éxito para no dar pistas al bot
  if ($('wa-website')?.value) {
    track('wa_honeypot_bot');
    mostrarExito(null, null);
    return;
  }

  // 2. Tiempo mínimo desde la apertura
  const tiempoModal = Date.now() - _waTimestampApertura;
  if (tiempoModal < MIN_APERTURA_MS) {
    mostrarToast(T.esperaUnMomento, 'error');
    return;
  }

  // 3. Cooldown tras un envío exitoso reciente
  if (segundosCooldown() > 0) {
    mostrarToast(T.yaEnviaste, 'error');
    return;
  }

  // 4. Conexión
  if (!navigator.onLine) {
    mostrarToast(T.sinConexion, 'error');
    return;
  }

  // 5. Validación (se ejecutan todas para marcar todos los errores)
  const resultados = [
    validarNombre(),
    validarApellido(),
    validarTelefono(),
    validarMensaje(),
    validarConsentimiento(),
    validarTurnstile()
  ];
  if (!resultados.every(Boolean)) {
    mostrarToast(T.revisaCampos, 'error');
    enfocarPrimerError();
    return;
  }

  const versionActual = _waVersion;
  const inicioEnvio = Date.now();
  let enviado = false;

  _waEnviando = true;
  botonCargando();

  try {
    const nombre = $('wa-nombre').value;
    const apellido = $('wa-apellido')?.value || '';
    const mensajeLimpio = limpiarTexto($('wa-mensaje').value, { multilinea: true }).trim();

    // La IP NO se envía desde el cliente: debe capturarla el servidor.
    const leadData = {
      nombre,
      apellido,
      telefono: _waTelefonoE164,
      mensaje: mensajeLimpio || null,
      origen: _waConfig.origen,
      linea: _waConfig.linea,
      visitor_id: generarVisitorId(),
      productos: _waProductos,
      idempotency_key: _waLeadKey,
      consentimiento: _waConfig.requiereConsentimiento ? true : null,
      turnstile_token: _waTurnstileToken || null
    };

    const resultado = await conTimeout(CatalogoAPI.crearLead(leadData), ENVIO_TIMEOUT_MS);
    if (!resultado) throw new Error('Respuesta vacía');

    enviado = true;
    registrarEnvio();

    const referencia = resultado.referencia || null;
    const vendedor = resultado.vendedor_nombre || null;
    // fusionado: el mensaje se agregó a una consulta anterior (mismo asesor)
    // duplicado: el envío ya estaba registrado (reintento o doble clic)
    const fusionado = !!resultado.fusionado;
    const duplicado = !!resultado.duplicado;

    if (_waAbierto && versionActual === _waVersion) {
      mostrarExito(referencia, {
        nombre: colapsarEspacios(nombre),
        telefono: _waTelefonoDisplay || _waTelefonoE164,
        vendedor,
        fusionado,
        duplicado
      });
    } else {
      // El usuario cerró o reabrió el modal mientras se enviaba
      resetearFormulario();
      mostrarToast(
        fusionado || duplicado ? T.enviadoCerradoFusionado : T.enviadoCerrado,
        'exito'
      );
    }

    track('wa_lead_enviado', {
      referencia,
      apertura: _waAperturaActual,
      desde_teaser: _waAperturaActual === 'teaser',
      fusionado,
      duplicado,
      lead_id: resultado.id,
      tiene_mensaje: !!mensajeLimpio,
      tiene_productos: _waProductos.length > 0,
      tiempo_envio_ms: Date.now() - inicioEnvio,
      tiempo_en_modal_ms: tiempoModal
    });

  } catch (err) {
    console.warn('[wa] error enviando:', err?.code || err?.name || 'desconocido');
    const mensajesError = {
      timeout: T.timeout,
      rate_limit: T.rateLimit,
      datos_invalidos: T.datosInvalidos
    };
    mostrarToast(mensajesError[err?.code] || T.errorEnvio, 'error');
    reiniciarTurnstile();
    track('wa_lead_error', { tipo: err?.code || 'error' });

  } finally {
    _waEnviando = false;
    if (!enviado) botonNormal();
  }
}

function mostrarExito(referencia, datos) {
  const $form = $('wa-form');
  const $success = $('wa-success');
  const $text = $('wa-success-text');
  const $ref = $('wa-success-ref');

  _waExito = true;
  mostrar($form, false);
  mostrar($success, true);

  const yaRegistrada = !!(datos?.fusionado || datos?.duplicado);
  const $titulo = $('wa-success-title');
  if ($titulo) $titulo.textContent = yaRegistrada ? T.exitoTituloFusionado : T.exitoTitulo;

  if ($text) {
    $text.replaceChildren();
    if (datos) {
      const fuerte = (t) => crearEl('strong', { texto: t });
      $text.append('Hola ', fuerte(datos.nombre), ', ');
      $text.append(datos.vendedor ? fuerte(datos.vendedor) : 'un asesor');
      $text.append(' te contactará pronto al ', fuerte(datos.telefono), '.');
      if (datos.fusionado) $text.append(T.exitoNotaFusionado);
      else if (datos.duplicado) $text.append(T.exitoNotaDuplicado);
    } else {
      $text.textContent = T.exitoTextoGenerico;
    }
  }

  if ($ref) {
    if (referencia) {
      $ref.textContent = `Referencia: ${referencia}`;
      mostrar($ref, true);
    } else {
      mostrar($ref, false);
    }
  }

  // El foco pasa al título para que lectores de pantalla anuncien el resultado
  $('wa-success-title')?.focus();
}

// ============================================================
// RESETEO DEL FORMULARIO
// ============================================================
function resetearFormulario() {
  const $form = $('wa-form');
  const $success = $('wa-success');

  if ($form) {
    $form.reset();
    mostrar($form, true);
  }
  mostrar($success, false);

  const $titulo = $('wa-success-title');
  if ($titulo) $titulo.textContent = T.exitoTitulo;

  ['wa-nombre', 'wa-apellido', 'wa-telefono', 'wa-mensaje', 'wa-consent'].forEach((id) => {
    const el = $(id);
    if (el) {
      el.classList.remove('wa-input-error');
      el.removeAttribute('aria-invalid');
      delete el.dataset.tocado;
    }
  });
  ['wa-err-nombre', 'wa-err-apellido', 'wa-err-telefono', 'wa-err-mensaje', 'wa-err-consent', 'wa-err-turnstile']
    .forEach((id) => { const el = $(id); if (el) el.textContent = ''; });

  poblarPaises();
  actualizarContador();

  _waProductos = [];
  actualizarResumenProductos();
  reiniciarTurnstile();

  _waTelefonoE164 = null;
  _waTelefonoDisplay = null;
  _waLeadKey = null;
  _waExito = false;

  if (!_waEnviando) botonNormal();
}

// ============================================================
// FOCO: trampa dentro del modal
// ============================================================
function elementosEnfocables() {
  const $modal = $('wa-modal');
  if (!$modal) return [];
  const selector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return [...$modal.querySelectorAll(selector)].filter((el) =>
    !el.closest('[hidden]') &&
    !el.closest('.wa-hp') &&
    el.tabIndex !== -1 &&
    el.getClientRects().length > 0
  );
}

function atraparFoco(e) {
  const lista = elementosEnfocables();
  if (!lista.length) return;

  const primero = lista[0];
  const ultimo = lista[lista.length - 1];
  const activo = document.activeElement;
  const dentro = $('wa-modal')?.contains(activo);

  if (e.shiftKey && (activo === primero || !dentro)) {
    e.preventDefault();
    ultimo.focus();
  } else if (!e.shiftKey && (activo === ultimo || !dentro)) {
    e.preventDefault();
    primero.focus();
  }
}

// ============================================================
// ABRIR / CERRAR
// ============================================================
function normalizarArgumentos(arg) {
  if (typeof arg === 'string') return { mensaje: arg };
  if (arg && typeof arg === 'object') {
    return {
      mensaje: arg.mensaje ?? arg.mensajePrellenado ?? '',
      productos: arg.productos
    };
  }
  return {};
}

function aplicarContenidoPrellenado({ mensaje, productos }) {
  if (mensaje) {
    const $msg = $('wa-mensaje');
    if ($msg) {
      $msg.value = limpiarTexto(mensaje, { multilinea: true }).slice(0, LIMITE_MENSAJE);
      actualizarContador();
    }
  }
  if (Array.isArray(productos)) {
    _waProductos = sanitizarProductos(productos);
    actualizarResumenProductos();
  }
}

async function abrirWaModal(opciones = {}) {
  const $modal = $('wa-modal');
  if (!$modal) return;

  // Si ya está abierto, solo se actualiza el contenido
  if (_waAbierto) {
    aplicarContenidoPrellenado(opciones);
    return;
  }

  if (_waResetTimeout) {
    clearTimeout(_waResetTimeout);
    _waResetTimeout = null;
  }
  if (_waExito) resetearFormulario();

  _waVersion++;
  _waTimestampApertura = Date.now();
  _waFocoPrevio = document.activeElement;
  if (!_waLeadKey) _waLeadKey = generarUUID();

  aplicarContenidoPrellenado(opciones);

  _waOverflowPrevio = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const $fab = $('wa-fab');
  if ($fab) $fab.style.display = 'none';

  $modal.classList.add('open');
  $modal.setAttribute('aria-hidden', 'false');
  _waAbierto = true;

  if (typeof window.aplicarInert === 'function') window.aplicarInert(true, $modal);

  cargarLibPhone();
  montarTurnstile();

  setTimeout(() => { $('wa-nombre')?.focus(); }, 60);

  // De dónde se abrió el modal y si el globo estaba a la vista (para el embudo)
  const teaserVisible = _waTeaserVisible;
  _waAperturaActual = opciones.desde || 'api';
  ocultarTeaser();

  track('wa_modal_abierto', { apertura: _waAperturaActual, teaser_visible: teaserVisible });
}

function cerrarWaModal() {
  const $modal = $('wa-modal');
  if (!$modal || !_waAbierto) return;

  _waVersion++;
  $modal.classList.remove('open');
  $modal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = _waOverflowPrevio;
  _waAbierto = false;

  if (typeof window.aplicarInert === 'function') window.aplicarInert(false, $modal);

  const $fab = $('wa-fab');
  if ($fab) $fab.style.display = '';

  // Devolver el foco a donde estaba (normalmente el botón flotante)
  const destino = _waFocoPrevio && document.contains(_waFocoPrevio) ? _waFocoPrevio : $fab;
  destino?.focus?.();
  _waFocoPrevio = null;

  // Solo se limpia el formulario tras un envío exitoso;
  // si cierra sin enviar, se conserva lo escrito (solo en memoria).
  _waResetTimeout = setTimeout(() => {
    if (_waExito) resetearFormulario();
    _waResetTimeout = null;
  }, 200);
}

// ============================================================
// INIT / DESTROY
// ============================================================
export function initWhatsApp(config = {}) {
  _waConfigBruta = { ..._waConfigBruta, ...config };
  _waConfig = resolverConfig(_waConfigBruta);

  if (_waInicializado) {
    aplicarConfigUI();
    return;
  }

  const contenedor = document.createElement('div');
  contenedor.id = 'wa-root';
  contenedor.innerHTML = htmlWhatsApp(); // marcado estático, sin datos del usuario
  document.body.appendChild(contenedor);

  const $fab = $('wa-fab');
  const $modal = $('wa-modal');
  if (!$fab || !$modal) {
    console.warn('[wa] No se pudo inicializar: faltan elementos en el DOM');
    contenedor.remove();
    return;
  }

  poblarPaises();
  aplicarConfigUI();

  $fab.addEventListener('click', () => abrirWaModal({ desde: 'boton' }));
  $fab.addEventListener('animationend', () => $fab.classList.remove('wa-fab--pulso'));

  // Globo de invitación
  $('wa-teaser-abrir')?.addEventListener('click', clickTeaser);
  $('wa-teaser-cerrar')?.addEventListener('click', () => cerrarTeaser('usuario'));

  $('wa-modal-backdrop')?.addEventListener('click', cerrarWaModal);
  $('wa-modal-close')?.addEventListener('click', cerrarWaModal);
  $('wa-success-cerrar')?.addEventListener('click', cerrarWaModal);
  $('wa-form')?.addEventListener('submit', enviarWaLead);

  // Teléfono
  $('wa-pais')?.addEventListener('change', () => {
    actualizarPlaceholderTelefono();
    formatearTelefono();
    if ($('wa-telefono')?.dataset.tocado) validarTelefono();
  });
  $('wa-telefono')?.addEventListener('input', onTelefonoInput);

  // Validación al salir del campo (solo si ya escribió) y limpieza mientras escribe
  const campos = [
    ['wa-nombre', 'wa-err-nombre', validarNombre],
    ['wa-apellido', 'wa-err-apellido', validarApellido],
    ['wa-telefono', 'wa-err-telefono', validarTelefono],
    ['wa-mensaje', 'wa-err-mensaje', validarMensaje]
  ];
  campos.forEach(([idInput, idError, validar]) => {
    const el = $(idInput);
    if (!el) return;
    el.addEventListener('input', () => {
      el.dataset.tocado = '1';
      if (el.getAttribute('aria-invalid') === 'true') setError(idInput, idError, '');
    });
    el.addEventListener('blur', () => {
      if (el.dataset.tocado) validar();
    });
  });

  $('wa-mensaje')?.addEventListener('input', actualizarContador);
  $('wa-consent')?.addEventListener('change', () => setError('wa-consent', 'wa-err-consent', ''));

  // Teclado: Escape cierra, Tab queda dentro del modal
  _waHandlerKeydown = (e) => {
    if (!_waAbierto) {
      if (e.key === 'Escape' && _waTeaserVisible) cerrarTeaser('usuario');
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      cerrarWaModal();
    } else if (e.key === 'Tab') {
      atraparFoco(e);
    }
  };
  document.addEventListener('keydown', _waHandlerKeydown);

  // Evento global para abrir desde cualquier parte de la página
  _waHandlerEvento = (e) => abrirWaModal({ ...normalizarArgumentos(e.detail), desde: 'evento' });
  window.addEventListener('wa:abrir', _waHandlerEvento);

  _waInicializado = true;

  // Globo de invitación: tras unos segundos o al hacer scroll
  programarTeaser();

  // Precarga de la librería de teléfonos en segundo plano
  const precargar = () => cargarLibPhone();
  if ('requestIdleCallback' in window) window.requestIdleCallback(precargar, { timeout: 3000 });
  else setTimeout(precargar, 1500);
}

function destruirWhatsApp() {
  if (_waHandlerKeydown) document.removeEventListener('keydown', _waHandlerKeydown);
  if (_waHandlerEvento) window.removeEventListener('wa:abrir', _waHandlerEvento);
  _waHandlerKeydown = null;
  _waHandlerEvento = null;
  limpiarTeaser();
  document.getElementById('wa-estilos-fase1')?.remove();

  if (_waAbierto) document.body.style.overflow = _waOverflowPrevio;
  clearTimeout(_waResetTimeout);
  clearTimeout(_waToastTimeout);
  $('gm-toast-solicitud')?.remove();
  $('wa-root')?.remove();

  _waInicializado = false;
  _waAbierto = false;
  _waEnviando = false;
  _waExito = false;
  _waResetTimeout = null;
  _waTurnstileId = null;
  _waTurnstileToken = null;
  _waProductos = [];
  _waLeadKey = null;
}

// ============================================================
// API PÚBLICA (global)
// ============================================================
window.GMWhatsApp = {
  abrir: (arg) => abrirWaModal(normalizarArgumentos(arg)),
  cerrar: cerrarWaModal,
  destroy: destruirWhatsApp
};

// Alias antiguos (compatibilidad)
window.abrirWaModal = (arg) => abrirWaModal(normalizarArgumentos(arg));
window.cerrarWaModal = cerrarWaModal;
window.initWhatsApp = initWhatsApp;