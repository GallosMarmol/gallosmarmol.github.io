// ventas/assets/js/visitas.js  ·  v3.1
// Panel de analítica de visitas: pestañas, filtros cruzados, comparación con el periodo
// anterior, contacto por WhatsApp, productos con nombre y stock, fuentes claras,
// audiencia (mapa de calor), ficha por visitante (gm_visitor_id) y exportación CSV.
//
// Se descarga UN dataset por rango (VisitasAPI.dataset) y todo lo demás (filtros,
// pestañas, comparación) se calcula en memoria con visitas-metricas.js.

import { renderVentasShell } from './ventas-shell.js';
import * as SB from '../../../shared/js/supabase-client.js';
import {
  fechaLima, sumarDias, periodoAnterior, delta,
  aplicarFiltros, calcular, generarInsights, dedupSalidas,
  fuenteDe, fuenteLabel, TIPO_LABELS, skuDe, lineaDe
} from './visitas-metricas.js';

const VisitasAPI = SB.VisitasAPI;

// ============================================================
// CONFIGURACIÓN QUE PUEDES EDITAR
// ============================================================
// Nombres de asesores por número de WhatsApp (solo dígitos, con código de país).
// Ejemplo: { '51987654321': 'María', '51912345678': 'Carlos' }
const ASESORES = {};

// ============================================================
// CONSTANTES
// ============================================================
const COLORES = { desktop: '#6b0000', movil: '#b08d57', tablet: '#4d7c53', otro: '#8c8478' };
const DISP = [
  { key: 'desktop', label: 'Desktop' }, { key: 'movil', label: 'Móvil' },
  { key: 'tablet', label: 'Tablet' }, { key: 'otro', label: 'Otro' }
];
const TABS = [
  ['resumen', 'Resumen'], ['productos', 'Productos'], ['contacto', 'Contacto WhatsApp'],
  ['fuentes', 'Fuentes'], ['audiencia', 'Audiencia'], ['visitantes', 'Visitantes'],
  ['embudo', 'Embudo'], ['actividad', 'Actividad']
];
const PRESETS = [
  ['hoy', 'Hoy'], ['ayer', 'Ayer'], ['7d', '7 días'], ['30d', '30 días'],
  ['mes', 'Este mes'], ['mes-ant', 'Mes anterior']
];
const FILTRO_LABEL = { linea: 'Línea', dispositivo: 'Dispositivo', fuente: 'Fuente', sku: 'Producto' };
const DIAS_CORTO = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const BOTON_LABEL = { fab: 'Botón flotante', barra_movil: 'Barra móvil (producto)', no_encuentro: 'Enlace “¿No encuentras lo que buscas?”', otro: 'Otro botón', sin_dato: 'Sin dato' };
// Eventos que el panel espera recibir (para la tabla "Estado del tracking")
const EVENTOS_ESPERADOS = [
  ['pagina_salida', 'Tiempo en página y scroll'],
  ['busqueda', 'Búsquedas en el catálogo'],
  ['wa_abrir', 'Toque en el botón de WhatsApp'],
  ['wa_form_inicio', 'Empezó a llenar el formulario'],
  ['wa_form_enviado', 'Envió sus datos (lead creado)'],
  ['wa_chat_abierto', 'Se abrió el chat con el asesor'],
  ['info_como_llegar', 'Abrió “¿Cómo llegar?” (intención de visitar la tienda)'],
  ['faq_abrir', 'Abrió las preguntas frecuentes'],
  ['abrir_filtros', 'Abrió los filtros'],
  ['abrir_producto', 'Clic en un producto del listado']
];

// ============================================================
// ESTADO
// ============================================================
const ui = {
  preset: '7d', desde: '', hasta: '',
  comparar: true, linea: '',
  filtros: { dispositivo: '', fuente: '', sku: '' },
  tab: 'resumen',
  ds: null, dsPrev: null, prevR: null,
  M: null, Mprev: null,
  tablaDef: {}, tablaState: {},
  charts: {}, cache: new Map(), fichaId: null,
  cat: null, catCargando: false
};
let loadId = 0;

// ============================================================
// HELPERS
// ============================================================
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n || 0).toLocaleString('es-PE');
const corto = (id) => String(id || '').slice(0, 8) + '…';

function formatearFecha(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('es-PE', {
      timeZone: 'America/Lima', day: '2-digit', month: 'short', year: '2-digit',
      hour: '2-digit', minute: '2-digit'
    });
  } catch { return '—'; }
}
function formatearHora(iso) {
  try { return new Date(iso).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' }); }
  catch { return ''; }
}
function diaCorto(iso) {
  try { return new Date(iso + 'T12:00:00Z').toLocaleDateString('es-PE', { timeZone: 'UTC', day: '2-digit', month: 'short' }); }
  catch { return iso; }
}
function acortarPagina(p) {
  if (!p) return '—';
  const s = String(p).split('?')[0].replace('/familia/', '').replace('.html', '');
  return s === '' || s === '/' ? 'Inicio' : s;
}
function formatDuracion(seg) {
  if (!seg || seg < 1) return '0s';
  if (seg < 60) return `${Math.round(seg)}s`;
  const m = Math.floor(seg / 60), s = Math.round(seg % 60);
  if (m < 60) return `${m}m ${s}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}
function formatMin(min) {
  if (min == null) return '—';
  if (min < 1) return '< 1 min';
  if (min < 60) return `${Math.round(min)} min`;
  if (min < 1440) return `${(min / 60).toFixed(1)} h`;
  return `${(min / 1440).toFixed(1)} días`;
}
const FILTRO_NOMBRE = { material: 'Material', acabado: 'Acabado', familia: 'Familia', descuento: 'Descuento', calidad: 'Calidad', borde: 'Borde', largo: 'Largo', ancho: 'Ancho', espesor: 'Espesor', medida: 'Medida' };
const lineaLabel = (l) => ({ catalogo: 'Catálogo', outlet: 'Outlet', saldos: 'Saldos', 'sin-linea': 'Sin línea' }[l] || l || '—');
const asesorLabel = (a) => (a === 'sin_dato' ? 'Sin dato' : (ASESORES[a] || `+${a}`));
const cmp = (a, b) => (typeof a === 'number' && typeof b === 'number')
  ? a - b : String(a ?? '').localeCompare(String(b ?? ''), 'es');

function rangoPreset(p) {
  const hoy = fechaLima();
  if (p === 'hoy') return [hoy, hoy];
  if (p === 'ayer') { const a = sumarDias(hoy, -1); return [a, a]; }
  if (p === '7d') return [sumarDias(hoy, -6), hoy];
  if (p === '30d') return [sumarDias(hoy, -29), hoy];
  if (p === 'mes') return [hoy.slice(0, 8) + '01', hoy];
  if (p === 'mes-ant') {
    const [y, m] = hoy.split('-').map(Number);
    return [new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10), new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10)];
  }
  return [hoy, hoy];
}

// ============================================================
// ESTILOS
// ============================================================
function inyectarEstilos() {
  if ($('#vx-style')) return;
  const st = document.createElement('style');
  st.id = 'vx-style';
  st.textContent = `
  .vx{--p:var(--v-primary,#6b0000);--m:var(--v-muted,#6b6b6b);--l:var(--v-primary-15,rgba(107,0,0,.15));--ok:var(--success,#4d7c53);--bad:var(--danger,#a63d33)}
  .vx-toolbar{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;margin-bottom:12px}
  .vx-presets{display:flex;flex-wrap:wrap;gap:6px}
  .vx-btn{border:1px solid var(--l);background:#fff;color:var(--p);border-radius:999px;padding:6px 13px;font-size:.8rem;font-weight:600;cursor:pointer;font-family:inherit}
  .vx-btn:hover{border-color:var(--p)}.vx-btn[disabled]{opacity:.4;cursor:default}
  .vx-btn.activo{background:var(--p);color:#fff;border-color:var(--p)}
  .vx-btn:focus-visible,.vx-tab:focus-visible,.vx-th:focus-visible,.vx-link:focus-visible{outline:2px solid var(--p);outline-offset:2px}
  .vx-fechas{display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap}
  .vx-fechas label,.vx-check{font-size:.75rem;color:var(--m);display:flex;flex-direction:column;gap:2px}
  .vx-check{flex-direction:row;align-items:center;gap:6px;cursor:pointer}
  .vx-input,.vx-select{border:1px solid var(--l);border-radius:8px;padding:6px 10px;font-size:.82rem;font-family:inherit;background:#fff}
  .vx-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;min-height:4px}
  .vx-chip{background:rgba(107,0,0,.08);color:var(--p);border-radius:999px;padding:4px 6px 4px 12px;font-size:.78rem;display:inline-flex;gap:6px;align-items:center}
  .vx-chip button{border:0;background:transparent;color:var(--p);cursor:pointer;font-size:1rem;line-height:1;padding:0 6px}
  .vx-tabs{display:flex;gap:2px;border-bottom:1px solid var(--l);margin-bottom:18px;overflow-x:auto}
  .vx-tab{border:0;background:transparent;padding:10px 15px;font-size:.86rem;font-weight:600;color:var(--m);cursor:pointer;border-bottom:3px solid transparent;font-family:inherit;white-space:nowrap}
  .vx-tab.activo{color:var(--p);border-bottom-color:var(--p)}
  .vx-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:12px;margin-bottom:16px}
  .vx-kpi{background:#fff;border:1px solid var(--l);border-radius:8px;padding:14px 16px;position:relative;overflow:hidden}
  .vx-kpi:before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--p)}
  .vx-kpi-l{font-size:.78rem;color:var(--m);cursor:help}
  .vx-kpi-v{font-family:var(--font-display,serif);font-size:1.75rem;font-weight:600;color:var(--p);margin-top:2px}
  .vx-kpi-n{font-size:.72rem;color:var(--m);margin-top:4px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  .vx-delta{font-weight:700}.vx-delta.bien{color:var(--ok)}.vx-delta.mal{color:var(--bad)}.vx-delta.neutro{color:var(--m)}
  .vx-panel{background:#fff;border:1px solid var(--l);border-radius:8px;padding:18px;margin-bottom:16px}
  .vx-h{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 12px}
  .vx-h h3{font-family:var(--font-display,serif);font-size:1.02rem;color:var(--p);margin:0}
  .vx-h-tools{display:flex;gap:6px;align-items:center}
  .vx-cols{display:grid;gap:16px;margin-bottom:16px}
  .vx-cols.c12{grid-template-columns:1fr 2fr}.vx-cols.c11{grid-template-columns:1fr 1fr}
  @media(max-width:900px){.vx-cols.c12,.vx-cols.c11{grid-template-columns:1fr}}
  .vx-cols>.vx-panel{margin-bottom:0}
  .vx-chart{position:relative;height:230px;width:100%}
  .vx-table-wrap{overflow-x:auto}
  .vx-table-wrap td.num,.vx-table-wrap th.num{text-align:right}
  .vx-th{border:0;background:transparent;font:inherit;font-weight:700;color:inherit;cursor:pointer;padding:0}
  .vx-pager{display:flex;justify-content:space-between;align-items:center;margin-top:10px;font-size:.78rem;color:var(--m)}
  .vx-link{border:0;background:transparent;padding:0;font:inherit;color:var(--p);cursor:pointer;text-decoration:underline;text-underline-offset:2px;text-align:left}
  .vx-mono{font-family:ui-monospace,Menlo,monospace;font-size:.78rem}
  .vx-vacio{padding:22px;text-align:center;color:var(--m);font-size:.85rem}
  .vx-disp{display:flex;flex-direction:column;gap:4px;margin-top:12px;font-size:.82rem}
  .vx-disp button{display:flex;align-items:center;gap:8px;border:1px solid transparent;background:transparent;padding:4px 6px;border-radius:6px;cursor:pointer;font:inherit;text-align:left}
  .vx-disp button:hover,.vx-disp button.activo{background:rgba(107,0,0,.07);border-color:var(--l)}
  .vx-dot{width:10px;height:10px;border-radius:50%;display:inline-block}
  .vx-funnel{display:flex;flex-direction:column;gap:10px}
  .vx-fstep-top{display:flex;justify-content:space-between;font-size:.84rem;margin-bottom:3px;gap:8px}
  .vx-fbar{height:26px;border-radius:5px;background:rgba(107,0,0,.08);overflow:hidden}
  .vx-fbar>div{height:100%;background:var(--p);min-width:2px;transition:width .3s}
  .vx-fnote{font-size:.72rem;color:var(--m);margin-top:2px}
  .vx-nota{font-size:.75rem;color:var(--m);margin:0 0 10px}
  .vx-ins{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
  .vx-ins li{display:flex;gap:10px;font-size:.85rem;padding:8px 12px;border-radius:6px;background:#faf9f6;border-left:3px solid var(--m)}
  .vx-ins li.alerta{border-left-color:var(--bad);background:rgba(166,61,51,.06)}
  .vx-ins li.ok{border-left-color:var(--ok);background:rgba(77,124,83,.07)}
  .vx-aviso{border:1px dashed var(--bad);background:rgba(166,61,51,.04);border-radius:8px;padding:14px 16px;margin-bottom:16px;font-size:.84rem}
  .vx-aviso pre{background:#fff;border:1px solid var(--l);border-radius:6px;padding:10px;overflow-x:auto;font-size:.76rem;margin:8px 0 0}
  .vx-heat{border-collapse:separate;border-spacing:2px;font-size:.7rem;width:100%;min-width:560px}
  .vx-heat th{font-weight:600;color:var(--m);text-align:center;padding:0}
  .vx-heat th:first-child{text-align:right;padding-right:6px}
  .vx-heat td{height:22px;border-radius:3px;background:rgba(107,0,0,.04)}
  .vx-agotado{background:rgba(166,61,51,.12);color:var(--bad);border-radius:4px;padding:1px 7px;font-size:.72rem;font-weight:700}
  .vx-overlay{position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:900;display:none}
  .vx-overlay.open{display:block}
  .vx-drawer{position:fixed;top:0;right:0;bottom:0;width:min(520px,100%);background:#fff;z-index:901;box-shadow:-8px 0 30px rgba(0,0,0,.18);transform:translateX(100%);transition:transform .22s;display:flex;flex-direction:column}
  .vx-drawer.open{transform:none}
  .vx-drawer-h{padding:16px 18px;border-bottom:1px solid var(--l);display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
  .vx-drawer-b{padding:16px 18px;overflow-y:auto;flex:1}
  .vx-resumen{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px}
  .vx-resumen div{background:#faf9f6;border-radius:6px;padding:8px 10px;font-size:.78rem;color:var(--m)}
  .vx-resumen b{display:block;color:#171717;font-size:.9rem;margin-top:2px}
  .vx-ses{border:1px solid var(--l);border-radius:8px;margin-bottom:12px;overflow:hidden}
  .vx-ses-h{background:#faf9f6;padding:8px 12px;font-size:.78rem;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
  .vx-item{display:flex;gap:10px;padding:6px 12px;font-size:.8rem;border-top:1px solid rgba(0,0,0,.04)}
  .vx-item time{color:var(--m);min-width:42px}
  .vx-sp{display:inline-block;width:14px;height:14px;border:2px solid var(--l);border-top-color:var(--p);border-radius:50%;animation:vxs .7s linear infinite;vertical-align:-2px}
  @keyframes vxs{to{transform:rotate(360deg)}}
  @media(prefers-reduced-motion:reduce){.vx-drawer,.vx-fbar>div{transition:none}.vx-sp{animation:none}}
  `;
  document.head.appendChild(st);
}

// ============================================================
// INIT
// ============================================================
(async function init() {
  let usuario;
  try {
    usuario = await renderVentasShell({
      active: 'visitas', title: 'Visitas', crumb: 'Analítica / Visitas',
      roles: ['marketing', 'admin', 'gerencia'], permisos: ['dashboard.ver']
    });
  } catch (e) {
    console.error('[visitas] shell:', e);
    document.body.innerHTML = '<div style="padding:40px;text-align:center;color:#a63d33;">Error al cargar la página. Recarga o contacta al administrador.</div>';
    return;
  }
  if (!usuario) return;

  const content = $('#v-content');
  if (!content) return;

  inyectarEstilos();
  [ui.desde, ui.hasta] = rangoPreset(ui.preset);

  content.innerHTML = `
  <div class="vx" id="vx-root">
    <div class="vx-toolbar">
      <div class="vx-presets" role="group" aria-label="Rango de fechas">
        ${PRESETS.map(([k, l]) => `<button type="button" class="vx-btn" data-act="preset" data-v="${k}">${l}</button>`).join('')}
      </div>
      <div class="vx-fechas">
        <label>Desde<input type="date" id="vx-desde" class="vx-input"></label>
        <label>Hasta<input type="date" id="vx-hasta" class="vx-input"></label>
        <button type="button" class="vx-btn" data-act="aplicar">Aplicar</button>
      </div>
      <select id="vx-linea" class="vx-select" aria-label="Filtrar por línea">
        <option value="">Todas las líneas</option>
        <option value="catalogo">Catálogo</option>
        <option value="outlet">Outlet</option>
        <option value="saldos">Saldos de exportación</option>
      </select>
      <label class="vx-check"><input type="checkbox" id="vx-comparar" checked> Comparar con periodo anterior</label>
      <label class="vx-check"><input type="checkbox" id="vx-internos"> Incluir tráfico interno</label>
      <button type="button" class="vx-btn" data-act="recargar" title="Volver a descargar los datos">↻ Actualizar</button>
      <input type="search" id="vx-buscar-id" class="vx-input" style="min-width:220px" placeholder="Buscar visitor_id…" aria-label="Buscar visitor_id">
    </div>
    <div class="vx-chips" id="vx-chips" aria-live="polite"></div>
    <div class="vx-tabs" role="tablist" aria-label="Secciones">
      ${TABS.map(([k, l]) => `<button type="button" class="vx-tab" role="tab" data-act="tab" data-v="${k}">${l}</button>`).join('')}
    </div>
    <div id="vx-body" aria-live="polite" aria-busy="true"></div>
    <div class="vx-overlay" id="vx-overlay" data-act="cerrar-ficha"></div>
    <aside class="vx-drawer" id="vx-drawer" role="dialog" aria-modal="true" aria-label="Ficha del visitante"></aside>
  </div>`;

  const root = $('#vx-root');
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'vx-buscar-id') buscarId(e.target.value);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.fichaId) cerrarFicha(); });

  pintarControles();
  if (!apiLista()) { mostrarApiAntigua(); return; }
  await cargar();
})();

// La API nueva trae `config`, `dataset()` y `ficha()`. Si faltan, supabase-client.js sigue con la versión antigua.
function apiLista() {
  return !!(VisitasAPI && VisitasAPI.config && typeof VisitasAPI.dataset === 'function' && typeof VisitasAPI.ficha === 'function');
}

function mostrarApiAntigua() {
  const b = $('#vx-body');
  if (!b) return;
  b.setAttribute('aria-busy', 'false');
  const falta = [
    !VisitasAPI?.config && 'config',
    typeof VisitasAPI?.dataset !== 'function' && 'dataset()',
    typeof VisitasAPI?.ficha !== 'function' && 'ficha()'
  ].filter(Boolean).join(', ');
  b.innerHTML = `<div class="vx-panel" style="border-color:var(--danger,#a63d33)">
    <div class="vx-h"><h3 style="color:var(--danger,#a63d33)">Falta actualizar VisitasAPI</h3></div>
    <p class="vx-nota" style="font-size:.85rem">Este panel necesita la versión nueva de <code>VisitasAPI</code> en
    <code>shared/js/supabase-client.js</code>. Lo que falta: <b>${esc(falta)}</b>.</p>
    <ol style="font-size:.85rem;line-height:1.7;margin:0 0 10px 18px">
      <li>Abre <code>visitas_api.js</code> (archivo nuevo) y copia <b>todo</b> su contenido.</li>
      <li>En <code>supabase-client.js</code> borra el bloque <code>export const VisitasAPI = { ... };</code> completo y pega ahí lo copiado.</li>
      <li>Deja <code>TrackingConfigAPI</code> como está y recarga con Ctrl + F5.</li>
    </ol></div>`;
}

// ============================================================
// EVENTOS DE LA INTERFAZ
// ============================================================
function onClick(e) {
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'INPUT') return;
  const act = el.dataset.act, v = el.dataset.v;

  if (act === 'preset') { ui.preset = v; [ui.desde, ui.hasta] = rangoPreset(v); pintarControles(); cargar(); }
  else if (act === 'aplicar') {
    const d = $('#vx-desde').value, h = $('#vx-hasta').value;
    if (!d || !h) return toast('Elige las dos fechas');
    ui.preset = 'custom';
    ui.desde = d <= h ? d : h; ui.hasta = d <= h ? h : d;
    pintarControles(); cargar();
  }
  else if (act === 'recargar') { ui.cache.clear(); ui.cat = null; cargar(); }
  else if (act === 'tab' || act === 'ir-tab') { ui.tab = v; pintarControles(); pintarTab(); }
  else if (act === 'filtro') toggleFiltro(el.dataset.k, v);
  else if (act === 'quitar-filtro') quitarFiltro(el.dataset.k);
  else if (act === 'orden') {
    const st = ui.tablaState[el.dataset.t];
    if (st.orden === el.dataset.c) st.dir = st.dir === 'asc' ? 'desc' : 'asc';
    else { st.orden = el.dataset.c; st.dir = 'desc'; }
    st.pagina = 0; pintarCuerpoTabla(el.dataset.t);
  }
  else if (act === 'pag') { ui.tablaState[el.dataset.t].pagina += Number(v); pintarCuerpoTabla(el.dataset.t); }
  else if (act === 'csv') exportarCSV(el.dataset.t);
  else if (act === 'visitante') abrirFicha(v);
  else if (act === 'cerrar-ficha') cerrarFicha();
  else if (act === 'copiar-id') copiar(v);
}

function onChange(e) {
  const t = e.target;
  if (t.id === 'vx-linea') { ui.linea = t.value; recalcular(); }
  else if (t.id === 'vx-comparar') { ui.comparar = t.checked; if (t.checked && !ui.dsPrev) cargar(); else if (!t.checked) { ui.dsPrev = null; recalcular(); } }
  else if (t.id === 'vx-internos') { if (!apiLista()) return; VisitasAPI.config.incluirInternos = t.checked; ui.cache.clear(); cargar(); }
}

function onInput(e) {
  const t = e.target;
  if (t.dataset.act === 'buscar-tabla') {
    const st = ui.tablaState[t.dataset.t];
    st.q = t.value; st.pagina = 0; pintarCuerpoTabla(t.dataset.t);
  }
}

function buscarId(valor) {
  const v = String(valor || '').trim();
  if (!v) return;
  if (v.length >= 30) { abrirFicha(v); return; }
  ui.tab = 'visitantes';
  ui.tablaState['t-visitantes'] = Object.assign(ui.tablaState['t-visitantes'] || { orden: 'score', dir: 'desc' }, { q: v, pagina: 0 });
  pintarControles(); pintarTab();
}

function toggleFiltro(k, v) {
  if (k === 'linea') { ui.linea = ui.linea === v ? '' : v; $('#vx-linea').value = ui.linea; }
  else ui.filtros[k] = ui.filtros[k] === v ? '' : v;
  recalcular();
}
function quitarFiltro(k) {
  if (k === 'linea') { ui.linea = ''; $('#vx-linea').value = ''; } else ui.filtros[k] = '';
  recalcular();
}

function toast(msg) {
  const b = $('#vx-body'); if (!b) return;
  const d = document.createElement('div');
  d.className = 'vx-chip'; d.style.margin = '0 0 10px'; d.textContent = msg;
  b.prepend(d); setTimeout(() => d.remove(), 2500);
}
async function copiar(txt) {
  try { await navigator.clipboard.writeText(txt); toast('ID copiado'); } catch { toast('No se pudo copiar'); }
}

// ============================================================
// CARGA Y CÁLCULO
// ============================================================
function getDataset(desde, hasta) {
  const key = `${desde}|${hasta}|${VisitasAPI.config?.incluirInternos ? 1 : 0}`;
  if (!ui.cache.has(key)) {
    const p = VisitasAPI.dataset(desde, hasta);
    ui.cache.set(key, p);
    p.catch(() => ui.cache.delete(key));
  }
  return ui.cache.get(key);
}

// Catálogo (nombre, familia, stock) para enriquecer la tabla de productos. Es opcional y no bloquea.
async function cargarCatalogo() {
  if (ui.cat || ui.catCargando) return;
  const api = SB.CatalogoAPI;
  if (!api || typeof api.getProductos !== 'function') return;
  ui.catCargando = true;
  try {
    const lista = await api.getProductos({});
    const m = new Map();
    (lista || []).forEach((p) => {
      if (!p || !p.sku) return;
      m.set(p.sku, {
        nombre: p.nombre || null, familia: p.familia_nombre || null, linea: p.linea || null,
        stock: p.stock != null && p.stock !== '' ? Number(p.stock) : null, activo: p.activo !== false
      });
    });
    if (m.size) { ui.cat = m; recalcular(); }
  } catch (e) {
    console.warn('[visitas] catálogo no disponible:', e);
  } finally { ui.catCargando = false; }
}

async function cargar() {
  const id = ++loadId;
  const body = $('#vx-body');
  if (!body) return;
  body.setAttribute('aria-busy', 'true');
  body.innerHTML = `<div class="vx-vacio"><span class="vx-sp"></span> Cargando datos…</div>`;
  try {
    const prevR = periodoAnterior(ui.desde, ui.hasta);
    const [ds, dsPrev] = await Promise.all([
      getDataset(ui.desde, ui.hasta),
      ui.comparar ? getDataset(prevR.desde, prevR.hasta).catch(() => null) : Promise.resolve(null)
    ]);
    if (id !== loadId) return;
    ui.ds = ds; ui.dsPrev = dsPrev; ui.prevR = prevR;
    recalcular();
    cargarCatalogo();
  } catch (e) {
    if (id !== loadId) return;
    console.error('[visitas] error:', e);
    body.innerHTML = `<div class="vx-vacio" style="color:var(--danger,#a63d33)">
      Error al cargar visitas: ${esc(e?.message || 'desconocido')}<br><br>
      <button type="button" class="vx-btn" data-act="recargar">Reintentar</button></div>`;
  } finally {
    if (id === loadId) body.setAttribute('aria-busy', 'false');
  }
}

const filtrosActivos = () => ({ linea: ui.linea, ...ui.filtros });

function recalcular() {
  if (!ui.ds) return;
  const f = filtrosActivos();
  ui.M = calcular(aplicarFiltros(ui.ds, f), ui.cat);
  ui.Mprev = ui.dsPrev ? calcular(aplicarFiltros(ui.dsPrev, f), ui.cat) : null;
  Object.values(ui.tablaState).forEach((s) => { s.pagina = 0; });
  pintarControles();
  pintarTab();
}

// ============================================================
// CONTROLES, CHIPS, TABS
// ============================================================
function pintarControles() {
  document.querySelectorAll('[data-act="preset"]').forEach((b) => b.classList.toggle('activo', b.dataset.v === ui.preset));
  document.querySelectorAll('[data-act="tab"]').forEach((b) => {
    const on = b.dataset.v === ui.tab;
    b.classList.toggle('activo', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const d = $('#vx-desde'), h = $('#vx-hasta');
  if (d) d.value = ui.desde;
  if (h) h.value = ui.hasta;

  const chips = [];
  const f = filtrosActivos();
  Object.keys(FILTRO_LABEL).forEach((k) => {
    if (!f[k]) return;
    const val = k === 'linea' ? lineaLabel(f[k]) : k === 'dispositivo' ? (DISP.find((x) => x.key === f[k])?.label || f[k]) : k === 'fuente' ? fuenteLabel(f[k]) : f[k];
    chips.push(`<span class="vx-chip">${FILTRO_LABEL[k]}: <b>${esc(val)}</b>
      <button type="button" data-act="quitar-filtro" data-k="${k}" aria-label="Quitar filtro ${FILTRO_LABEL[k]}">×</button></span>`);
  });
  const c = $('#vx-chips');
  if (c) c.innerHTML = chips.join('');
}

function pintarTab() {
  const body = $('#vx-body');
  if (!body || !ui.M) return;
  destruirCharts();
  const vistas = {
    resumen: tabResumen, productos: tabProductos, contacto: tabContacto, fuentes: tabFuentes,
    audiencia: tabAudiencia, visitantes: tabVisitantes, embudo: tabEmbudo, actividad: tabActividad
  };
  body.innerHTML = (vistas[ui.tab] || tabResumen)();
  if (typeof Chart === 'undefined') return;
  const post = { resumen: () => { chartDisp(); chartEvol(); }, fuentes: chartFuentes, embudo: chartConvDia };
  post[ui.tab]?.();
}

function destruirCharts() {
  Object.values(ui.charts).forEach((c) => { try { c.destroy(); } catch {} });
  ui.charts = {};
}

// ============================================================
// COMPONENTES
// ============================================================
function kpi(label, valor, nota, d, invertir, ayuda) {
  let dh = '';
  if (d != null && ui.Mprev) {
    const bueno = invertir ? d < 0 : d > 0;
    const cls = Math.round(d) === 0 ? 'neutro' : (bueno ? 'bien' : 'mal');
    const flecha = Math.round(d) === 0 ? '•' : d > 0 ? '▲' : '▼';
    dh = `<span class="vx-delta ${cls}" title="vs. periodo anterior">${flecha} ${Math.abs(Math.round(d))}%</span>`;
  }
  return `<div class="vx-kpi"><div class="vx-kpi-l" ${ayuda ? `title="${esc(ayuda)}"` : ''}>${esc(label)}${ayuda ? ' ⓘ' : ''}</div>
    <div class="vx-kpi-v">${esc(valor)}</div>
    <div class="vx-kpi-n">${dh}${nota ? `<span>${esc(nota)}</span>` : ''}</div></div>`;
}

const cmpNota = () => (ui.Mprev && ui.prevR
  ? `<p class="vx-nota">Comparando con ${esc(diaCorto(ui.prevR.desde))} – ${esc(diaCorto(ui.prevR.hasta))}. Pasa el mouse sobre cada indicador (ⓘ) para ver cómo se calcula.</p>`
  : `<p class="vx-nota">Pasa el mouse sobre cada indicador (ⓘ) para ver cómo se calcula.</p>`);

function idBtn(id) {
  return `<button type="button" class="vx-link vx-mono" data-act="visitante" data-v="${esc(id)}" title="Ver ficha de ${esc(id)}">${esc(corto(id))}</button>`;
}
function filtroBtn(k, v, texto) {
  const on = (k === 'linea' ? ui.linea : ui.filtros[k]) === v;
  return `<button type="button" class="vx-link" data-act="filtro" data-k="${k}" data-v="${esc(v)}" title="${on ? 'Quitar filtro' : 'Filtrar el panel por esto'}" ${on ? 'style="font-weight:700"' : ''}>${esc(texto ?? v)}</button>`;
}

function funnelHtml(pasos) {
  const base = pasos[0].n || 1;
  return `<div class="vx-funnel">${pasos.map((s, i) => {
    const pBase = Math.round((s.n / base) * 100);
    const pPrev = i > 0 && pasos[i - 1].n ? Math.round((s.n / pasos[i - 1].n) * 100) : null;
    return `<div><div class="vx-fstep-top"><span>${esc(s.label)}</span><b>${fmt(s.n)} <span style="color:var(--v-muted);font-weight:400">(${pBase}%)</span></b></div>
      <div class="vx-fbar"><div style="width:${Math.max(pBase, 0.5)}%"></div></div>
      ${pPrev != null ? `<div class="vx-fnote">${pPrev}% del paso anterior · se pierden ${fmt(Math.max(0, pasos[i - 1].n - s.n))}</div>` : ''}</div>`;
  }).join('')}</div>`;
}

// ---------- tablas genéricas (búsqueda, orden, paginación, CSV) ----------
const valorCsv = (c, r) => (c.csv ? c.csv(r) : (r[c.k] ?? ''));

function tabla(id, titulo, cols, rows, opt = {}) {
  ui.tablaDef[id] = { titulo, cols, rows, opt, data: rows };
  if (!ui.tablaState[id]) {
    ui.tablaState[id] = { orden: opt.orden ? opt.orden[0] : null, dir: opt.orden ? opt.orden[1] : 'desc', pagina: 0, q: '' };
  }
  const st = ui.tablaState[id];
  const size = opt.pageSize || 10;
  const buscar = opt.buscar === true || (opt.buscar !== false && rows.length > size);
  return `<div class="vx-panel" id="tbl-${id}">
    <div class="vx-h"><h3>${esc(titulo)}</h3>
      <div class="vx-h-tools">
        ${buscar ? `<input type="search" class="vx-input" style="width:170px" placeholder="Buscar…" aria-label="Buscar en ${esc(titulo)}" data-act="buscar-tabla" data-t="${id}" value="${esc(st.q)}">` : ''}
        ${opt.csv !== false && rows.length ? `<button type="button" class="vx-btn" data-act="csv" data-t="${id}" title="Descargar CSV">⬇ CSV</button>` : ''}
      </div></div>
    ${opt.nota ? `<p class="vx-nota">${opt.nota}</p>` : ''}
    <div id="tbl-${id}-body">${cuerpoTabla(id)}</div></div>`;
}

function cuerpoTabla(id) {
  const def = ui.tablaDef[id], st = ui.tablaState[id];
  const { cols, rows, opt } = def;
  const size = opt.pageSize || 10;
  let data = rows;
  const q = st.q.trim().toLowerCase();
  if (q) data = data.filter((r) => cols.some((c) => String(valorCsv(c, r)).toLowerCase().includes(q)));
  if (st.orden) {
    const c = cols.find((x) => x.k === st.orden);
    if (c) {
      const val = c.sort || ((r) => r[c.k]);
      const dir = st.dir === 'asc' ? 1 : -1;
      data = data.slice().sort((a, b) => cmp(val(a), val(b)) * dir);
    }
  }
  def.data = data;
  if (!data.length) return `<div class="vx-vacio">${q ? 'Sin resultados para la búsqueda' : (opt.vacio || 'Sin datos')}</div>`;

  const pages = Math.max(1, Math.ceil(data.length / size));
  st.pagina = Math.min(Math.max(0, st.pagina), pages - 1);
  const slice = data.slice(st.pagina * size, (st.pagina + 1) * size);

  return `<div class="vx-table-wrap"><table class="v-table" style="width:100%">
    <thead><tr>${cols.map((c) => {
      const act = st.orden === c.k;
      const flecha = act ? (st.dir === 'asc' ? ' ▲' : ' ▼') : '';
      return `<th class="${c.num ? 'num' : ''}" aria-sort="${act ? (st.dir === 'asc' ? 'ascending' : 'descending') : 'none'}">
        <button type="button" class="vx-th" data-act="orden" data-t="${id}" data-c="${c.k}">${esc(c.label)}${flecha}</button></th>`;
    }).join('')}</tr></thead>
    <tbody>${slice.map((r) => `<tr>${cols.map((c) =>
      `<td class="${c.num ? 'num' : ''}">${c.fmt ? c.fmt(r) : esc(r[c.k] ?? '—')}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>
  ${pages > 1 ? `<div class="vx-pager"><span>${fmt(data.length)} filas</span><span>
    <button type="button" class="vx-btn" data-act="pag" data-t="${id}" data-v="-1" ${st.pagina === 0 ? 'disabled' : ''}>‹</button>
    ${st.pagina + 1} / ${pages}
    <button type="button" class="vx-btn" data-act="pag" data-t="${id}" data-v="1" ${st.pagina >= pages - 1 ? 'disabled' : ''}>›</button></span></div>` : ''}`;
}

function pintarCuerpoTabla(id) {
  const el = $(`#tbl-${id}-body`);
  if (el) el.innerHTML = cuerpoTabla(id);
}

function exportarCSV(id) {
  const def = ui.tablaDef[id];
  if (!def) return;
  const celda = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // evita inyección de fórmulas en Excel
    return `"${s.replace(/"/g, '""')}"`;
  };
  const filas = [def.cols.map((c) => c.label)].concat(def.data.map((r) => def.cols.map((c) => valorCsv(c, r))));
  const csv = '\ufeff' + filas.map((f) => f.map(celda).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `${id.replace(/^t-/, '')}_${ui.desde}_${ui.hasta}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- definiciones de tablas ----------
function tablaProductos(id, size, titulo, rows = ui.M.productos, nota) {
  return tabla(id, titulo, [
    { k: 'sku', label: 'SKU', fmt: (r) => `<span class="vx-mono">${filtroBtn('sku', r.sku)}</span>`, csv: (r) => r.sku },
    { k: 'nombre', label: 'Producto', fmt: (r) => esc(r.nombre || '—'), csv: (r) => r.nombre || '' },
    { k: 'familia', label: 'Familia', fmt: (r) => esc(r.familia || '—'), csv: (r) => r.familia || '' },
    { k: 'linea', label: 'Línea', fmt: (r) => `<span class="v-badge v-badge-nuevo">${esc(lineaLabel(r.linea))}</span>`, csv: (r) => lineaLabel(r.linea) },
    { k: 'stock', label: 'Stock', num: true, sort: (r) => (r.sinStock ? -1 : (r.stock ?? -2)),
      fmt: (r) => (r.sinStock ? '<span class="vx-agotado">Agotado</span>' : (r.stock != null ? fmt(r.stock) : '—')),
      csv: (r) => (r.sinStock ? 'agotado' : (r.stock ?? '')) },
    { k: 'vistas', label: 'Vistas', num: true },
    { k: 'visitantes', label: 'Visitantes', num: true },
    { k: 'clics', label: 'Clics en tarjeta', num: true },
    { k: 'contactos', label: 'Contactos', num: true },
    { k: 'tasaContacto', label: '% Contacto', num: true, fmt: (r) => `${r.tasaContacto}%` }
  ], rows, { orden: ['vistas', 'desc'], pageSize: size,
    nota: nota || 'La línea sale del enlace real (?origen=outlet/saldos/catalogo). Contactos = visitantes que usaron WhatsApp estando en ese producto. Clic en un SKU para filtrar todo el panel.' });
}

function tablaFuentes() {
  return tabla('t-fuentes', 'Calidad por fuente de tráfico', [
    { k: 'fuente', label: 'Fuente', fmt: (r) => filtroBtn('fuente', r.fuente, fuenteLabel(r.fuente)), csv: (r) => fuenteLabel(r.fuente) },
    { k: 'tipo', label: 'Cómo se detectó', fmt: (r) => esc(TIPO_LABELS[r.tipo] || r.tipo), csv: (r) => TIPO_LABELS[r.tipo] || r.tipo },
    { k: 'sesiones', label: 'Sesiones', num: true },
    { k: 'visitantes', label: 'Visitantes', num: true },
    { k: 'rebote', label: 'Rebote', num: true, fmt: (r) => `${r.rebote}%` },
    { k: 'paginasPorSesion', label: 'Págs/sesión', num: true },
    { k: 'tasaContacto', label: '% Contacto', num: true, fmt: (r) => `${r.tasaContacto}%` },
    { k: 'convertidos', label: 'Leads', num: true },
    { k: 'tasaLead', label: '% Lead', num: true, fmt: (r) => `${r.tasaLead}%` }
  ], ui.M.fuentes, { orden: ['sesiones', 'desc'], pageSize: 10,
    nota: '“Enlace etiquetado” = viene con ?origen= o utm_source. “Sitio de origen” = lo envió otra web (Google, Facebook…). “App del celular” = abierto desde Instagram/Facebook/TikTok. “Directo” = sin ninguna pista (escribieron la dirección, QR sin etiqueta o WhatsApp).' });
}

function tablaSimple(id, titulo, rows, kName, label, nota) {
  return tabla(id, titulo, [
    { k: kName, label, fmt: (r) => `<strong>${esc(r[kName])}</strong>`, csv: (r) => r[kName] },
    { k: 'visitas', label: 'Visitas', num: true }
  ], rows, { orden: ['visitas', 'desc'], pageSize: 8, nota });
}

function tablaVisitantes(id, titulo, rows, opt = {}) {
  return tabla(id, titulo, [
    { k: 'id', label: 'Visitante', fmt: (r) => idBtn(r.id), csv: (r) => r.id },
    { k: 'visitas', label: 'Visitas', num: true },
    { k: 'sesiones', label: 'Sesiones', num: true },
    { k: 'productos', label: 'Productos', num: true },
    { k: 'intencion', label: 'Contacto', num: true },
    { k: 'dwell', label: 'Tiempo', num: true, fmt: (r) => formatDuracion(r.dwell) },
    { k: 'ultima', label: 'Última visita', fmt: (r) => `<span style="font-size:.78rem">${esc(formatearFecha(r.ultima))}</span>`, csv: (r) => r.ultima },
    { k: 'dispositivo', label: 'Disp.' },
    { k: 'fuente', label: 'Fuente', fmt: (r) => esc(fuenteLabel(r.fuente)), csv: (r) => fuenteLabel(r.fuente) },
    { k: 'lead', label: 'Lead', fmt: (r) => (r.lead ? '<span class="v-badge v-badge-calificado">Sí</span>' : '—'), csv: (r) => (r.lead ? 'si' : 'no'), sort: (r) => (r.lead ? 1 : 0) },
    { k: 'score', label: 'Puntaje', num: true }
  ], rows, Object.assign({ orden: ['score', 'desc'], pageSize: 10 }, opt));
}

// ============================================================
// TABS
// ============================================================
function insightsHtml() {
  const ins = generarInsights(ui.M, ui.Mprev);
  if (!ins.length) return '';
  const ic = { alerta: '⚠', ok: '✓', info: 'ℹ' };
  return `<div class="vx-panel"><div class="vx-h"><h3>Hallazgos del periodo</h3></div>
    <ul class="vx-ins">${ins.map((i) => `<li class="${i.tipo}"><span>${ic[i.tipo]}</span><span>${esc(i.texto)}</span></li>`).join('')}</ul></div>`;
}

function tabResumen() {
  const M = ui.M, k = M.kpis, kp = ui.Mprev && ui.Mprev.kpis;
  const d = (x) => (kp ? delta(k[x], kp[x]) : null);
  const pctNuevos = k.visitantes ? Math.round((k.nuevos / k.visitantes) * 100) : 0;
  const pctWa = k.visitantes ? Math.round((k.waAbrieron / k.visitantes) * 100) : 0;
  const notaBusq = k.busquedas === 0 ? 'Sin búsquedas registradas'
    : (k.busquedasSinMedir >= k.busquedas ? 'Resultados sin medir' : `${k.busquedasSinRes} sin resultados`);

  return `${cmpNota()}
  ${insightsHtml()}
  <div class="vx-grid">
    ${kpi('Visitas', fmt(k.visitas), 'Páginas vistas', d('visitas'), false, 'Cada vez que se carga una página. Una persona puede sumar varias.')}
    ${kpi('Visitantes únicos', fmt(k.visitantes), 'Navegadores distintos', d('visitantes'), false, 'Navegadores distintos (gm_visitor_id). Una persona con celular y computadora cuenta como 2.')}
    ${kpi('Sesiones', fmt(k.sesiones), 'Termina a los 30 min sin actividad', d('sesiones'), false, 'Una visita continua. Si el visitante deja de interactuar 30 minutos, la siguiente visita es otra sesión.')}
    ${kpi('Nuevos', fmt(k.nuevos), `${pctNuevos}% de los visitantes`, d('nuevos'), false, 'Visitantes cuya primera sesión ocurrió dentro de este rango.')}
    ${kpi('Recurrentes', fmt(k.recurrentes), 'Ya habían visitado antes', d('recurrentes'), false, 'Visitantes que ya habían estado antes del rango.')}
  </div>
  <div class="vx-grid">
    ${kpi('Páginas por sesión', k.paginasPorSesion, k.paginasPorSesion >= 2 ? 'El contenido engancha' : 'Visitan pocas páginas', d('paginasPorSesion'), false, 'Páginas vistas / sesiones.')}
    ${kpi('Tasa de rebote', `${k.tasaRebote}%`, `${fmt(k.rebotadores)} de ${fmt(k.sesiones)} sesiones`, d('tasaRebote'), true, 'Sesiones de 1 sola página, sin ninguna interacción (búsqueda, galería, WhatsApp…) y de menos de 10 segundos.')}
    ${kpi('Tiempo en página', formatDuracion(k.dwell), 'Solo con la pestaña visible', d('dwell'), false, 'Promedio de tiempo real con la pestaña a la vista, medido en páginas donde se registró la salida (2 s o más).')}
    ${kpi('Scroll promedio', `${k.scroll}%`, 'Profundidad de lectura', d('scroll'), false, 'Qué tan abajo llegan en promedio.')}
    ${kpi('Visitas por día', k.visitasPorDia, 'Promedio del rango', d('visitasPorDia'), false, 'Páginas vistas / días del rango.')}
  </div>
  <div class="vx-grid">
    ${kpi('Búsquedas', fmt(k.busquedas), notaBusq, d('busquedas'), false, 'Búsquedas hechas en el catálogo. “Sin resultados” solo se mide si la página informa cuántos resultados hubo.')}
    ${kpi('Abrieron WhatsApp', fmt(k.waAbrieron), `${pctWa}% de los visitantes`, d('waAbrieron'), false, 'Visitantes únicos que tocaron el botón flotante de WhatsApp (o la barra móvil).')}
    ${kpi('Enviaron sus datos', fmt(k.enviaron), 'Leads generados', d('enviaron'), false, 'Visitantes que completaron el formulario y generaron un lead (se asigna asesor automático).')}
    ${kpi('Chat con asesor', fmt(k.chats), 'Se abrió el chat', d('chats'), false, 'Visitantes a los que se les abrió el chat de WhatsApp con su asesor.')}
    ${kpi('Abandono del formulario', `${k.tasaAbandono}%`, `${fmt(k.abandono)} abrieron y no enviaron`, d('tasaAbandono'), true, 'De los que abrieron WhatsApp, cuántos no terminaron de enviar sus datos.')}
    ${kpi('Conversión', `${k.tasaConversion}%`, `${fmt(k.enviaron)} de ${fmt(k.visitantes)} visitantes`, d('tasaConversion'), false, 'Visitantes que dejaron sus datos / visitantes únicos.')}
  </div>

  <div class="vx-cols c12">
    <div class="vx-panel">
      <div class="vx-h"><h3>Dispositivos</h3></div>
      <div class="vx-chart" style="height:190px"><canvas id="ch-disp" aria-label="Gráfico de dispositivos"></canvas></div>
      <div class="vx-disp">${DISP.map((i) => {
        const val = M.dispositivos[i.key] || 0;
        const tot = Object.values(M.dispositivos).reduce((a, b) => a + b, 0) || 1;
        return `<button type="button" data-act="filtro" data-k="dispositivo" data-v="${i.key}" class="${ui.filtros.dispositivo === i.key ? 'activo' : ''}">
          <span class="vx-dot" style="background:${COLORES[i.key]}"></span><span style="flex:1">${i.label}</span>
          <b>${fmt(val)}</b><span style="color:var(--v-muted);min-width:38px;text-align:right">${Math.round((val / tot) * 100)}%</span></button>`;
      }).join('')}</div>
    </div>
    <div class="vx-panel">
      <div class="vx-h"><h3>Evolución diaria</h3></div>
      <div class="vx-chart"><canvas id="ch-evol" aria-label="Evolución diaria de visitas"></canvas></div>
    </div>
  </div>

  <div class="vx-cols c11">
    ${tabla('t-top-paginas', 'Páginas más visitadas', [
      { k: 'pagina', label: 'Página', fmt: (r) => `<strong>${esc(acortarPagina(r.pagina))}</strong>`, csv: (r) => r.pagina },
      { k: 'visitas', label: 'Visitas', num: true }], M.topPaginas, { orden: ['visitas', 'desc'], pageSize: 6, buscar: false })}
    ${tablaProductos('t-prod-resumen', 6, 'Productos más vistos')}
  </div>

  ${tablaVisitantes('t-calientes-resumen', 'Visitantes calientes sin lead', M.calientes.slice(0, 5), { pageSize: 5, buscar: false,
    nota: 'Volvieron, vieron varios productos o abrieron WhatsApp, pero aún no dejaron datos. <button type="button" class="vx-link" data-act="ir-tab" data-v="visitantes">Ver todos →</button>' })}`;
}

function usoHtml() {
  const M = ui.M;
  return `<div class="vx-cols c11">
    ${tabla('t-uso', 'Cómo usan el catálogo', [
      { k: 'label', label: 'Acción', fmt: (r) => esc(r.label), csv: (r) => r.label },
      { k: 'eventos', label: 'Veces', num: true }, { k: 'visitantes', label: 'Visitantes', num: true }
    ], M.uso, { orden: ['eventos', 'desc'], pageSize: 12, buscar: false,
      nota: 'Si una acción sale en 0, o nadie la usa o ese botón aún no envía el evento (ver Actividad → Estado del tracking).' })}
    <div>
      ${tabla('t-faqs', 'Preguntas frecuentes más leídas', [
        { k: 'pregunta', label: 'Pregunta', fmt: (r) => esc(r.pregunta), csv: (r) => r.pregunta }, { k: 'veces', label: 'Veces', num: true }
      ], M.faqs, { orden: ['veces', 'desc'], pageSize: 6, buscar: false, vacio: 'Aún nadie abrió una pregunta frecuente.' })}
      ${tabla('t-ordenes', 'Orden elegido', [
        { k: 'orden', label: 'Orden', fmt: (r) => esc(r.orden), csv: (r) => r.orden }, { k: 'veces', label: 'Veces', num: true }
      ], M.ordenes, { orden: ['veces', 'desc'], pageSize: 6, buscar: false, vacio: 'Aún nadie cambió el orden.' })}
    </div>
  </div>
  <div class="vx-cols c11">
    ${tabla('t-filtros-usados', 'Filtros más usados', [
      { k: 'filtro', label: 'Filtro', fmt: (r) => esc(FILTRO_NOMBRE[r.filtro] || r.filtro), csv: (r) => FILTRO_NOMBRE[r.filtro] || r.filtro },
      { k: 'veces', label: 'Veces', num: true }
    ], M.filtrosUsados, { orden: ['veces', 'desc'], pageSize: 8, buscar: false, vacio: 'Aún no se registran filtros usados.' })}
    ${tabla('t-familias-filtradas', 'Familias más filtradas', [
      { k: 'familia', label: 'Familia', fmt: (r) => `<strong>${esc(r.familia)}</strong>`, csv: (r) => r.familia }, { k: 'veces', label: 'Veces', num: true }
    ], M.familiasFiltradas, { orden: ['veces', 'desc'], pageSize: 8, buscar: false, vacio: 'Aún nadie filtró por familia.',
      nota: 'Lo que la gente busca activamente, aunque luego no abra el producto.' })}
  </div>`;
}

function tabProductos() {
  const M = ui.M;
  const aviso = ui.cat ? '' : `<p class="vx-nota">Cargando nombre, familia y stock desde el catálogo…</p>`;
  return `${aviso}
  ${M.demandaSinStock.length ? tablaProductos('t-sin-stock', 8, '⚠ Demanda sin stock (agotados que la gente sigue viendo)', M.demandaSinStock,
      'Productos agotados o inactivos que recibieron visitas: clientes interesados en algo que hoy no se puede vender.') : ''}
  ${tablaProductos('t-productos', 15, 'Rendimiento por producto')}
  <div class="vx-cols c11">
    ${M.familias.length ? tabla('t-familias', 'Familias de piedra más vistas', [
      { k: 'familia', label: 'Familia', fmt: (r) => `<strong>${esc(r.familia)}</strong>`, csv: (r) => r.familia },
      { k: 'productos', label: 'Productos', num: true }, { k: 'vistas', label: 'Vistas', num: true },
      { k: 'visitantes', label: 'Visitantes', num: true }, { k: 'contactos', label: 'Contactos', num: true },
      { k: 'tasaContacto', label: '% Contacto', num: true, fmt: (r) => `${r.tasaContacto}%` }
    ], M.familias, { orden: ['vistas', 'desc'], pageSize: 8, buscar: false }) : `<div class="vx-panel"><div class="vx-h"><h3>Familias de piedra más vistas</h3></div><div class="vx-vacio">Disponible cuando se cargue el catálogo.</div></div>`}
    ${tabla('t-lineas', 'Visitantes y conversión por línea', [
      { k: 'linea', label: 'Línea', fmt: (r) => filtroBtn('linea', r.linea, lineaLabel(r.linea)), csv: (r) => lineaLabel(r.linea) },
      { k: 'visitantes', label: 'Visitantes', num: true },
      { k: 'convertidos', label: 'Dejaron datos', num: true },
      { k: 'tasa', label: 'Tasa', num: true, fmt: (r) => `${r.tasa}%` }
    ], M.convPorLinea, { pageSize: 5, buscar: false })}
  </div>
  ${tabla('t-busquedas', 'Términos buscados', [
    { k: 'termino', label: 'Término', fmt: (r) => `<strong>${esc(r.termino)}</strong>`, csv: (r) => r.termino },
    { k: 'busquedas', label: 'Búsquedas', num: true },
    { k: 'sinRes', label: 'Sin resultados', num: true, fmt: (r) => (r.sinRes ? `<span style="color:var(--danger,#a63d33);font-weight:600">${r.sinRes}</span>` : '0') },
    { k: 'sinMedir', label: 'Resultados sin medir', num: true }
  ], M.busquedas, { orden: ['busquedas', 'desc'], pageSize: 10,
    vacio: 'Aún no se registran búsquedas. tracking.js v2.1 detecta solo los campos <input type="search"> o con data-track-search; si tu buscador es otro, ver Actividad → Estado del tracking.',
    nota: 'Lo que pide la gente. En rojo, lo que no encontró (oportunidad de stock o de nombres alternativos). “Sin medir” = la página no informó cuántos resultados hubo.' })}
  ${usoHtml()}`;
}

function tabContacto() {
  const M = ui.M, k = M.kpis, c = M.contacto, kp = ui.Mprev && ui.Mprev.kpis;
  const d = (x) => (kp ? delta(k[x], kp[x]) : null);
  const sinWa = k.waTotal === 0;   // no llega ningún evento wa_*: los pasos del embudo salen solo de la tabla de leads
  const aviso = sinWa ? `<div class="vx-aviso"><b>Aún no llegan eventos del proceso de WhatsApp.</b> Los pasos “abrieron” y “empezaron a llenar” aparecen iguales a los leads porque no se están midiendo.<br>
    <code>tracking.js</code> v2.1 detecta solo el toque del botón flotante (<code>.wa-fab</code>) y la apertura del chat (<code>wa.me</code>).
    Para medir “empezó a llenar” y “envió sus datos”, agrega en <code>whatsapp.js</code>:
    <pre>GMTrack.evento('wa_form_inicio');                       // al primer foco/escritura en el formulario
GMTrack.evento('wa_form_enviado', { asesor: '51987654321' }); // al crearse el lead; asesor = su número de WhatsApp</pre></div>` : '';

  return `${cmpNota()}${aviso}
  <div class="vx-grid">
    ${kpi('Abrieron WhatsApp', fmt(k.waAbrieron), 'Visitantes únicos', d('waAbrieron'), false, 'Visitantes únicos que tocaron el botón de WhatsApp.')}
    ${kpi('Empezaron a llenar datos', fmt(k.waForm), 'Iniciaron el formulario', d('waForm'), false, 'Visitantes que escribieron en el formulario.')}
    ${kpi('Enviaron sus datos', fmt(k.enviaron), 'Lead creado', d('enviaron'), false, 'Visitantes que generaron un lead.')}
    ${kpi('Chat con asesor', fmt(k.chats), 'Chat abierto', d('chats'), false, 'Visitantes a los que se les abrió el chat con su asesor.')}
    ${kpi('Abandono', `${k.tasaAbandono}%`, `${fmt(k.abandono)} no enviaron`, d('tasaAbandono'), true, 'Abrieron WhatsApp pero no enviaron sus datos.')}
    ${kpi('Tiempo hasta dejar datos', formatMin(k.tiempoLeadMin), 'Mediana desde su 1ª visita', null, false, 'Mediana del tiempo entre la primera visita del rango y la creación del lead.')}
  </div>
  <div class="vx-panel"><div class="vx-h"><h3>Proceso de contacto por WhatsApp</h3></div>
    <p class="vx-nota">Visitantes únicos. Cada paso incluye a los del siguiente. Úsalo con los filtros (línea, dispositivo, fuente, producto).</p>
    ${funnelHtml(c.pasos)}</div>
  <div class="vx-panel"><div class="vx-h"><h3>Intención de visitar la tienda</h3></div>
    <p class="vx-nota">Visitantes únicos que mostraron interés en ir al local. Es un contacto que no pasa por WhatsApp.</p>
    <div class="vx-grid" style="margin-bottom:0">
      ${kpi('Intención de visitar', fmt(k.visitaFisica), 'Cualquiera de las 3 acciones', d('visitaFisica'), false, 'Visitantes que abrieron “¿Cómo llegar?”, Google Maps o copiaron la dirección.')}
      ${M.visitaTienda.map((x) => kpi(x.label.replace(/[“”]/g, ''), fmt(x.visitantes), `${fmt(x.eventos)} veces`)).join('')}
    </div></div>
  <div class="vx-cols c11">
    ${tabla('t-wa-boton', 'Desde qué botón abren WhatsApp', [
      { k: 'boton', label: 'Botón', fmt: (r) => esc(BOTON_LABEL[r.boton] || r.boton), csv: (r) => BOTON_LABEL[r.boton] || r.boton },
      { k: 'cantidad', label: 'Toques', num: true }], c.porBoton, { pageSize: 6, buscar: false })}
    ${tabla('t-wa-asesor', 'Chats y leads por asesor', [
      { k: 'asesor', label: 'Asesor', fmt: (r) => esc(asesorLabel(r.asesor)), csv: (r) => asesorLabel(r.asesor) },
      { k: 'enviados', label: 'Leads asignados', num: true }, { k: 'chats', label: 'Chats abiertos', num: true }
    ], c.porAsesor, { orden: ['chats', 'desc'], pageSize: 8, buscar: false,
      nota: 'El asesor se identifica por su número de WhatsApp. Para ver nombres, completa <code>ASESORES</code> al inicio de visitas.js.' })}
  </div>
  <div class="vx-cols c11">
    ${tabla('t-wa-linea', 'Contactos por línea', [
      { k: 'linea', label: 'Línea', fmt: (r) => esc(lineaLabel(r.linea)), csv: (r) => lineaLabel(r.linea) },
      { k: 'cantidad', label: 'Toques', num: true }], c.porLinea, { pageSize: 6, buscar: false })}
    ${tabla('t-wa-pagina', 'Desde qué página contactan', [
      { k: 'pagina', label: 'Página', fmt: (r) => `<strong>${esc(acortarPagina(r.pagina))}</strong>`, csv: (r) => r.pagina },
      { k: 'cantidad', label: 'Toques', num: true }], c.porPagina, { pageSize: 8, buscar: false })}
  </div>
  ${tablaProductos('t-wa-productos', 10, 'Productos que más generan contacto',
    M.productos.filter((p) => p.contactos > 0).sort((a, b) => b.contactos - a.contactos), 'Productos desde cuya página se usó WhatsApp. “% Contacto” = contactos / visitantes de ese producto.')}`;
}

function tabFuentes() {
  const M = ui.M;
  return `<div class="vx-panel">
      <div class="vx-h"><h3>Sesiones por fuente</h3></div>
      <p class="vx-nota">Clic en una barra para filtrar todo el panel por esa fuente.</p>
      <div class="vx-chart" style="height:${Math.max(160, Math.min(M.fuentes.length, 10) * 30 + 40)}px"><canvas id="ch-fuentes" aria-label="Sesiones por fuente"></canvas></div>
    </div>
    ${tablaFuentes()}
    <div class="vx-cols c11">
      ${tablaSimple('t-origenes', 'Enlaces etiquetados (origen= / utm_source)', M.topOrigenes, 'origen', 'Etiqueta',
        `Solo cuenta visitas con una etiqueta real en el enlace (ej. <code>outlet.html?origen=volante</code>). ${fmt(M.sinEtiqueta)} visitas llegaron sin etiqueta.`)}
      ${tablaSimple('t-campanas', 'Campañas (utm_campaign)', M.topCampanas, 'campaign', 'Campaña')}
    </div>
    ${tablaSimple('t-referrers', 'Sitios de origen (referrer)', M.topReferrers, 'referrer', 'Referrer')}`;
}

function heatHtml(h) {
  if (!h.max) return '<div class="vx-vacio">Sin datos</div>';
  return `<div class="vx-table-wrap"><table class="vx-heat" aria-label="Sesiones por día y hora"><thead><tr><th></th>
    ${Array.from({ length: 24 }, (_, i) => `<th>${i % 3 === 0 ? i : ''}</th>`).join('')}</tr></thead>
    <tbody>${DIAS_CORTO.map((dia, i) => `<tr><th>${dia}</th>${h.matriz[i].map((n, hr) =>
      `<td title="${dia} ${hr}:00 — ${n} ${n === 1 ? 'sesión' : 'sesiones'}" style="background:rgba(107,0,0,${n ? (0.14 + 0.86 * n / h.max).toFixed(2) : 0.04})"></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function tabAudiencia() {
  const M = ui.M;
  const dispTxt = { desktop: 'Computadora', movil: 'Celular', tablet: 'Tablet', otro: 'Otro' };
  return `<div class="vx-panel"><div class="vx-h"><h3>¿Cuándo te visitan?</h3></div>
    <p class="vx-nota">Inicio de sesiones por día de la semana y hora (hora de Lima). Más oscuro = más sesiones. Úsalo para elegir cuándo publicar o repartir volantes.</p>
    ${heatHtml(M.heat)}</div>
  ${tabla('t-disp-ses', 'Comportamiento por dispositivo', [
    { k: 'dispositivo', label: 'Dispositivo', fmt: (r) => filtroBtn('dispositivo', r.dispositivo, dispTxt[r.dispositivo] || r.dispositivo), csv: (r) => dispTxt[r.dispositivo] || r.dispositivo },
    { k: 'sesiones', label: 'Sesiones', num: true }, { k: 'visitantes', label: 'Visitantes', num: true },
    { k: 'rebote', label: 'Rebote', num: true, fmt: (r) => `${r.rebote}%` },
    { k: 'paginasPorSesion', label: 'Págs/sesión', num: true },
    { k: 'tasaContacto', label: '% Contacto', num: true, fmt: (r) => `${r.tasaContacto}%` },
    { k: 'tasaLead', label: '% Lead', num: true, fmt: (r) => `${r.tasaLead}%` }
  ], M.dispSes, { orden: ['sesiones', 'desc'], pageSize: 5, buscar: false })}
  ${tabla('t-landings', 'Páginas de entrada', [
    { k: 'pagina', label: 'Primera página de la sesión', fmt: (r) => `<strong>${esc(acortarPagina(r.pagina))}</strong>`, csv: (r) => r.pagina },
    { k: 'sesiones', label: 'Sesiones', num: true },
    { k: 'rebote', label: 'Rebote', num: true, fmt: (r) => `${r.rebote}%` },
    { k: 'tasaContacto', label: '% Contacto', num: true, fmt: (r) => `${r.tasaContacto}%` },
    { k: 'convertidos', label: 'Leads', num: true }
  ], M.landings, { orden: ['sesiones', 'desc'], pageSize: 10,
    nota: 'Por dónde entra la gente. Una página con muchas sesiones y mucho rebote es una oportunidad de mejora.' })}`;
}

function tabVisitantes() {
  const M = ui.M;
  return `<p class="vx-nota">Cada visitante es un navegador anónimo (<span class="vx-mono">gm_visitor_id</span>). Clic en un ID para ver su historial completo.
    El puntaje suma: contacto por WhatsApp ×5, productos distintos (máx. 5), sesiones extra ×2, tiempo ≥ 2 min e interacciones.</p>
  ${tablaVisitantes('t-calientes', 'Visitantes calientes sin lead', M.calientes, { pageSize: 10, buscar: true })}
  ${tablaVisitantes('t-visitantes', 'Todos los visitantes', M.visitantes, { pageSize: 15, buscar: true })}`;
}

function tabEmbudo() {
  const M = ui.M;
  return `${cmpNota()}
  <div class="vx-panel"><div class="vx-h"><h3>Embudo de conversión</h3></div>
    <p class="vx-nota">Visitantes únicos. Cada paso incluye a los del siguiente. Usa los filtros (línea, dispositivo, fuente, producto) para ver dónde se pierde cada grupo.</p>
    ${funnelHtml(M.funnel)}</div>
  <div class="vx-panel"><div class="vx-h"><h3>Conversión por día</h3></div>
    <div class="vx-chart" id="ch-conv-wrap"><canvas id="ch-conv"></canvas></div></div>
  ${tabla('t-embudo-lineas', 'Conversión por línea', [
    { k: 'linea', label: 'Línea', fmt: (r) => esc(lineaLabel(r.linea)), csv: (r) => lineaLabel(r.linea) },
    { k: 'visitantes', label: 'Visitantes', num: true }, { k: 'convertidos', label: 'Dejaron datos', num: true },
    { k: 'tasa', label: 'Tasa', num: true, fmt: (r) => `${r.tasa}%` }], M.convPorLinea, { pageSize: 5, buscar: false })}`;
}

function detalleEvento(e) {
  const d = e.datos || {};
  if (e.tipo === 'pagina_salida') return `${formatDuracion(e.duracion_seg)} · scroll ${e.scroll_max ?? 0}%`;
  if (e.tipo === 'busqueda') return `"${d.termino || ''}" → ${typeof d.resultados === 'number' ? d.resultados + ' resultados' : 'resultados sin medir'}`;
  if (e.tipo === 'wa_abrir') return `Botón: ${BOTON_LABEL[d.boton] || d.boton || 'sin dato'}`;
  if (e.tipo === 'wa_chat_abierto') return `Asesor: ${d.asesor ? asesorLabel(d.asesor) : 'sin dato'}`;
  if (e.tipo === 'wa_form_enviado') return `Asesor: ${d.asesor ? asesorLabel(d.asesor) : 'sin dato'}${d.referencia ? ' · ref ' + d.referencia : ''}`;
  if (e.tipo === 'lead_creado') return `Ref: ${d.referencia || '—'}`;
  return skuDe(e) ? `SKU ${skuDe(e)}` : '—';
}

function tabActividad() {
  const M = ui.M, F = aplicarFiltros(ui.ds, filtrosActivos());
  const evs = F.E.slice(-200).reverse();
  const vis = F.V.slice(-200).reverse();
  const conteo = new Map(M.tiposEvento.map((t) => [t.tipo, t.cantidad]));
  const estado = EVENTOS_ESPERADOS.map(([tipo, desc]) => ({ tipo, desc, cantidad: conteo.get(tipo) || 0 }));

  return `${tabla('t-estado', 'Estado del tracking (con los filtros actuales)', [
    { k: 'tipo', label: 'Evento', fmt: (r) => `<span class="v-badge v-badge-nuevo">${esc(r.tipo)}</span>`, csv: (r) => r.tipo },
    { k: 'desc', label: 'Qué mide' },
    { k: 'cantidad', label: 'Recibidos', num: true },
    { k: 'estado', label: 'Estado', sort: (r) => r.cantidad,
      fmt: (r) => (r.cantidad > 0 ? '<span style="color:var(--success,#4d7c53);font-weight:600">✓ Recibiendo</span>' : '<span style="color:var(--danger,#a63d33);font-weight:600">⚠ Sin datos</span>'),
      csv: (r) => (r.cantidad > 0 ? 'recibiendo' : 'sin datos') }
  ], estado, { pageSize: 10, buscar: false, csv: false,
    nota: 'Si un evento aparece “Sin datos” aunque la función se use, ese punto aún no está enviando el evento. Sirve para saber qué métricas son confiables.' })}
  <div class="vx-cols c11">
    ${tabla('t-tipos', 'Eventos por tipo', [
      { k: 'tipo', label: 'Tipo', fmt: (r) => `<span class="v-badge v-badge-nuevo">${esc(r.tipo)}</span>`, csv: (r) => r.tipo },
      { k: 'cantidad', label: 'Cantidad', num: true }], M.tiposEvento, { orden: ['cantidad', 'desc'], pageSize: 10, buscar: false })}
    ${tabla('t-engagement', 'Engagement por página', [
      { k: 'pagina', label: 'Página', fmt: (r) => `<strong>${esc(acortarPagina(r.pagina))}</strong>`, csv: (r) => r.pagina },
      { k: 'visitas', label: 'Visitas', num: true },
      { k: 'dwellPromedio', label: 'Tiempo', num: true, fmt: (r) => formatDuracion(r.dwellPromedio) },
      { k: 'scrollPromedio', label: 'Scroll', num: true, fmt: (r) => `${r.scrollPromedio}%` }
    ], M.engagement, { orden: ['visitas', 'desc'], pageSize: 8, buscar: false })}
  </div>
  ${tabla('t-eventos', 'Eventos recientes', [
    { k: 'recibido_en', label: 'Fecha', fmt: (r) => `<span style="font-size:.78rem">${esc(formatearFecha(r.recibido_en))}</span>`, csv: (r) => r.recibido_en },
    { k: 'tipo', label: 'Tipo', fmt: (r) => `<span class="v-badge v-badge-nuevo">${esc(r.tipo)}</span>`, csv: (r) => r.tipo },
    { k: 'pagina', label: 'Página', fmt: (r) => `<strong>${esc(acortarPagina(r.pagina))}</strong>`, csv: (r) => r.pagina },
    { k: 'linea', label: 'Línea', fmt: (r) => esc(lineaLabel(r.linea)), csv: (r) => lineaLabel(r.linea) },
    { k: 'detalle', label: 'Detalle', fmt: (r) => `<span style="font-size:.8rem">${esc(r.detalle)}</span>`, csv: (r) => r.detalle },
    { k: 'visitor_id', label: 'Visitante', fmt: (r) => idBtn(r.visitor_id), csv: (r) => r.visitor_id }
  ], evs.map((e) => ({ ...e, linea: lineaDe(e), detalle: detalleEvento(e) })), { pageSize: 10, buscar: true })}
  ${tabla('t-visitas', 'Visitas recientes', [
    { k: 'recibido_en', label: 'Fecha', fmt: (r) => `<span style="font-size:.78rem">${esc(formatearFecha(r.recibido_en))}</span>`, csv: (r) => r.recibido_en },
    { k: 'pagina', label: 'Página', fmt: (r) => `<strong>${esc(acortarPagina(r.pagina))}</strong>`, csv: (r) => r.pagina },
    { k: 'producto_sku', label: 'SKU', fmt: (r) => (r.producto_sku ? `<span class="vx-mono">${esc(r.producto_sku)}</span>` : '—'), csv: (r) => r.producto_sku || '' },
    { k: 'linea', label: 'Línea', fmt: (r) => esc(lineaLabel(r.linea)), csv: (r) => lineaLabel(r.linea) },
    { k: 'fuente', label: 'Fuente', fmt: (r) => esc(fuenteLabel(r.fuente)), csv: (r) => fuenteLabel(r.fuente) },
    { k: 'dispositivo', label: 'Disp.' },
    { k: 'visitor_id', label: 'Visitante', fmt: (r) => idBtn(r.visitor_id), csv: (r) => r.visitor_id }
  ], vis.map((v) => ({ ...v, linea: lineaDe(v), fuente: fuenteDe(v) })), { pageSize: 10, buscar: true })}`;
}

// ============================================================
// GRÁFICOS
// ============================================================
function chartDisp() {
  const ctx = $('#ch-disp'); if (!ctx) return;
  ui.charts.disp = new Chart(ctx, {
    type: 'doughnut',
    data: { labels: DISP.map((i) => i.label), datasets: [{ data: DISP.map((i) => ui.M.dispositivos[i.key] || 0), backgroundColor: DISP.map((i) => COLORES[i.key]), borderWidth: 0 }] },
    options: {
      responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
      onClick: (_e, els) => { if (els.length) toggleFiltro('dispositivo', DISP[els[0].index].key); },
      onHover: (e, els) => { if (e.native) e.native.target.style.cursor = els.length ? 'pointer' : 'default'; }
    }
  });
}

function chartEvol() {
  const ctx = $('#ch-evol'); if (!ctx) return;
  const M = ui.M, P = ui.Mprev;
  const datasets = [
    { label: 'Visitas', data: M.porDia.map((d) => d.visitas), borderColor: COLORES.desktop, backgroundColor: 'rgba(107,0,0,.1)', tension: .3, fill: true, pointRadius: 3 },
    { label: 'Visitantes únicos', data: M.porDia.map((d) => d.visitantes), borderColor: COLORES.movil, tension: .3, borderDash: [5, 5], pointRadius: 3 }
  ];
  if (P) {
    datasets.push({ label: 'Visitas (periodo anterior)', data: M.porDia.map((_, i) => (P.porDia[i] ? P.porDia[i].visitas : null)),
      borderColor: '#9b9b9b', borderDash: [2, 4], tension: .3, pointRadius: 0, fill: false });
  }
  ui.charts.evol = new Chart(ctx, {
    type: 'line',
    data: { labels: M.porDia.map((d) => diaCorto(d.dia)), datasets },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
    }
  });
}

function chartFuentes() {
  const ctx = $('#ch-fuentes'); if (!ctx) return;
  const f = ui.M.fuentes.slice(0, 10);
  if (!f.length) { ctx.parentElement.innerHTML = '<div class="vx-vacio">Sin datos</div>'; return; }
  ui.charts.fuentes = new Chart(ctx, {
    type: 'bar',
    data: { labels: f.map((x) => fuenteLabel(x.fuente)), datasets: [{ label: 'Sesiones', data: f.map((x) => x.sesiones), backgroundColor: f.map((x) => (ui.filtros.fuente === x.fuente ? '#b08d57' : '#6b0000')), borderRadius: 4 }] },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
      onClick: (_e, els) => { if (els.length) toggleFiltro('fuente', f[els[0].index].fuente); },
      onHover: (e, els) => { if (e.native) e.native.target.style.cursor = els.length ? 'pointer' : 'default'; }
    }
  });
}

function chartConvDia() {
  const ctx = $('#ch-conv'); if (!ctx) return;
  const dias = ui.M.porDia.filter((d) => d.visitantes > 0);
  if (!dias.length) { $('#ch-conv-wrap').innerHTML = '<div class="vx-vacio">Sin datos de conversión</div>'; return; }
  ui.charts.conv = new Chart(ctx, {
    type: 'line',
    data: { labels: dias.map((d) => diaCorto(d.dia)), datasets: [
      { label: 'Conversión (%)', data: dias.map((d) => d.tasa), borderColor: '#6b0000', backgroundColor: 'rgba(107,0,0,.08)', fill: true, tension: .3, yAxisID: 'y' },
      { label: 'Visitantes', data: dias.map((d) => d.visitantes), borderColor: '#b08d57', borderDash: [5, 5], tension: .3, yAxisID: 'y1' }
    ] },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } },
        tooltip: { callbacks: { afterBody: (it) => `Dejaron datos: ${dias[it[0].dataIndex].convertidos}` } } },
      scales: {
        y: { beginAtZero: true, position: 'left', ticks: { callback: (v) => v + '%' } },
        y1: { beginAtZero: true, position: 'right', grid: { drawOnChartArea: false }, ticks: { precision: 0 } }
      }
    }
  });
}

// ============================================================
// FICHA DE VISITANTE
// ============================================================
async function abrirFicha(id) {
  const dr = $('#vx-drawer'), ov = $('#vx-overlay');
  if (!dr) return;
  ui.fichaId = id;
  ui.fichaReturn = document.activeElement;
  ov.classList.add('open'); dr.classList.add('open');
  dr.innerHTML = `<div class="vx-drawer-h"><div><b>Visitante</b><div class="vx-mono" style="word-break:break-all">${esc(id)}</div></div>
    <button type="button" class="vx-btn" data-act="cerrar-ficha" aria-label="Cerrar ficha">✕</button></div>
    <div class="vx-drawer-b"><div class="vx-vacio"><span class="vx-sp"></span> Cargando historial…</div></div>`;
  $('[data-act="cerrar-ficha"]', dr)?.focus();
  try {
    const f = await VisitasAPI.ficha(id);
    if (ui.fichaId !== id) return;
    dr.innerHTML = fichaHtml(f);
  } catch (e) {
    if (ui.fichaId !== id) return;
    $('.vx-drawer-b', dr).innerHTML = `<div class="vx-vacio" style="color:var(--danger,#a63d33)">No se pudo cargar: ${esc(e?.message || 'ID no válido')}</div>`;
  }
}

function cerrarFicha() {
  ui.fichaId = null;
  $('#vx-overlay')?.classList.remove('open');
  $('#vx-drawer')?.classList.remove('open');
  if (ui.fichaReturn && ui.fichaReturn.focus) { try { ui.fichaReturn.focus(); } catch {} }
}

function fichaHtml(f) {
  const vis = f.visitas, evs = f.eventos;
  if (!vis.length && !evs.length) {
    return `<div class="vx-drawer-h"><div><b>Visitante</b><div class="vx-mono" style="word-break:break-all">${esc(f.id)}</div></div>
      <button type="button" class="vx-btn" data-act="cerrar-ficha">✕</button></div>
      <div class="vx-drawer-b"><div class="vx-vacio">No hay registros para este ID.</div></div>`;
  }

  const salidasDedup = dedupSalidas(evs.filter((e) => e.tipo === 'pagina_salida'));
  const otros = evs.filter((e) => e.tipo !== 'pagina_salida');
  const dwellTotal = salidasDedup.reduce((t, s) => t + (s.duracion_seg || 0), 0);

  const items = [];
  vis.forEach((v) => items.push({ t: v.recibido_en, s: v.session_id || `h-${String(v.recibido_en).slice(0, 13)}`, k: 'v', v }));
  otros.concat(salidasDedup).forEach((e) => items.push({ t: e.recibido_en, s: e.session_id || `h-${String(e.recibido_en).slice(0, 13)}`, k: 'e', e }));
  items.sort((a, b) => String(a.t).localeCompare(String(b.t)));

  const sesiones = new Map();
  items.forEach((it) => {
    if (!sesiones.has(it.s)) sesiones.set(it.s, { id: it.s, items: [], inicio: it.t });
    sesiones.get(it.s).items.push(it);
  });
  const listaSes = [...sesiones.values()].reverse();

  const primera = vis[0];
  const skus = new Set(vis.map((v) => v.producto_sku).filter(Boolean));
  const disp = new Set(vis.map((v) => v.dispositivo).filter(Boolean));
  const intencion = otros.filter((e) => ['wa_abrir', 'wa_form_inicio', 'wa_form_enviado', 'wa_chat_abierto', 'click_whatsapp', 'click_cotizar', 'lead_creado'].includes(e.tipo)).length;

  const linea = (it) => {
    if (it.k === 'v') {
      const v = it.v, lin = lineaDe(v);
      return `Vio <b>${esc(acortarPagina(v.pagina))}</b>${v.producto_sku ? ` · <span class="vx-mono">${esc(v.producto_sku)}</span>` : ''}${lin ? ` · ${esc(lineaLabel(lin))}` : ''}`;
    }
    const e = it.e, d = e.datos || {};
    if (e.tipo === 'pagina_salida') return `Salió de <b>${esc(acortarPagina(e.pagina))}</b> · ${formatDuracion(e.duracion_seg)} · scroll ${e.scroll_max ?? 0}%`;
    if (e.tipo === 'busqueda') return `Buscó “${esc(d.termino || '')}” → ${typeof d.resultados === 'number' ? d.resultados + ' resultados' : 'resultados sin medir'}`;
    if (e.tipo === 'wa_abrir') return `<b>Abrió WhatsApp</b> (${esc(BOTON_LABEL[d.boton] || 'botón')})${skuDe(e) ? ` · <span class="vx-mono">${esc(skuDe(e))}</span>` : ''}`;
    if (e.tipo === 'wa_form_inicio') return `Empezó a llenar sus datos`;
    if (e.tipo === 'wa_form_enviado') return `<b>Envió sus datos</b>${d.asesor ? ` · asesor ${esc(asesorLabel(d.asesor))}` : ''}`;
    if (e.tipo === 'wa_chat_abierto') return `<b>Se abrió el chat con su asesor</b>${d.asesor ? ` · ${esc(asesorLabel(d.asesor))}` : ''}`;
    if (e.tipo === 'click_cotizar' || e.tipo === 'click_whatsapp') return `<b>Contacto (botón anterior)</b>${skuDe(e) ? ` · <span class="vx-mono">${esc(skuDe(e))}</span>` : ''}`;
    if (e.tipo === 'lead_creado') return `<b>Creó un lead</b>`;
    return `<span class="v-badge v-badge-nuevo">${esc(e.tipo)}</span>${skuDe(e) ? ` <span class="vx-mono">${esc(skuDe(e))}</span>` : ''}`;
  };

  const sesHtml = listaSes.slice(0, 30).map((s) => {
    const pv = s.items.find((i) => i.k === 'v');
    const info = pv ? `${esc(fuenteLabel(fuenteDe(pv.v)))} · ${esc(pv.v.dispositivo || '—')}` : '';
    return `<div class="vx-ses"><div class="vx-ses-h"><b>${esc(formatearFecha(s.inicio))}</b><span>${info}</span></div>
      ${s.items.slice(0, 80).map((it) => `<div class="vx-item"><time>${esc(formatearHora(it.t))}</time><div>${linea(it)}</div></div>`).join('')}
      ${s.items.length > 80 ? `<div class="vx-item"><div style="color:var(--v-muted)">… ${s.items.length - 80} más</div></div>` : ''}</div>`;
  }).join('');

  const badges = [
    f.interno ? '<span class="v-badge">Interno</span>' : '',
    f.leads.length ? '<span class="v-badge v-badge-calificado">Ya es lead</span>' : '<span class="v-badge v-badge-nuevo">Sin lead</span>'
  ].join(' ');

  return `<div class="vx-drawer-h"><div><b>Visitante</b>
      <div class="vx-mono" style="word-break:break-all">${esc(f.id)}</div>
      <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">${badges}
        <button type="button" class="vx-link" style="font-size:.78rem" data-act="copiar-id" data-v="${esc(f.id)}">Copiar ID</button></div></div>
    <button type="button" class="vx-btn" data-act="cerrar-ficha" aria-label="Cerrar ficha">✕</button></div>
  <div class="vx-drawer-b">
    <div class="vx-resumen">
      <div>Primera visita<b>${esc(formatearFecha(primera ? primera.recibido_en : evs[0]?.recibido_en))}</b></div>
      <div>Última actividad<b>${esc(formatearFecha(items[items.length - 1]?.t))}</b></div>
      <div>Visitas / sesiones<b>${vis.length} / ${sesiones.size}</b></div>
      <div>Productos distintos<b>${skus.size}</b></div>
      <div>Tiempo total<b>${formatDuracion(dwellTotal)}</b></div>
      <div>Acciones de contacto<b>${intencion}</b></div>
      <div>Dispositivos<b>${esc([...disp].join(', ') || '—')}</b></div>
      <div>Primera fuente<b>${esc(primera ? fuenteLabel(fuenteDe(primera)) : '—')}</b></div>
    </div>
    ${f.leads.length ? `<p class="vx-nota"><b>Leads vinculados:</b> ${f.leads.map((l) => `#${esc(l.id)} (${esc(formatearFecha(l.creado_en))}${l.estado ? ' · ' + esc(l.estado) : ''})`).join(', ')}</p>` : ''}
    ${skus.size ? `<p class="vx-nota"><b>Productos vistos:</b> ${[...skus].slice(0, 20).map((s) => `<span class="vx-mono">${esc(s)}</span>`).join(', ')}</p>` : ''}
    <h4 style="margin:6px 0 10px;font-family:var(--font-display,serif);color:var(--v-primary)">Línea de tiempo</h4>
    ${sesHtml}
    ${listaSes.length > 30 ? `<p class="vx-nota">Se muestran las 30 sesiones más recientes de ${listaSes.length}.</p>` : ''}
  </div>`;
}