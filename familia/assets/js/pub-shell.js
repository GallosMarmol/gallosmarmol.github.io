// /familia/assets/js/pub-shell.js

// Mapa origen → página de destino del logo
const LOGO_HREF = {
  outlet: 'outlet.html',
  catalogo: 'catalogo.html',
  saldos: 'saldos_exportacion.html'
};

// ============================================================
// HELPER: origen actual (URL param → path → default)
// ============================================================
function resolverOrigen(active) {
  const params = new URLSearchParams(location.search);
  const origenParam = params.get('origen');

  // 1. Solo aceptar orígenes conocidos (líneas del catálogo)
  if (origenParam && LOGO_HREF[origenParam]) return origenParam;

  // 2. Por path de la página
  const path = location.pathname;
  if (path.includes('saldos_exportacion')) return 'saldos';
  if (path.includes('outlet')) return 'outlet';
  if (path.includes('catalogo')) return 'catalogo';

  // 3. Fallback por `active`
  const mapeo = {
    'inicio': 'catalogo', 'catalogo': 'catalogo', 'outlet': 'outlet',
    'saldos_exportacion': 'saldos', 'showroom': 'catalogo', 'nosotros': 'catalogo',
    'contacto': 'catalogo', 'comparacion': 'catalogo', 'producto': 'catalogo'
  };
  return mapeo[active] || 'catalogo';
}

// ============================================================
// HEADER
// ============================================================
function pubHeader(active, opciones = {}) {
  const origenParam = resolverOrigen(active);
  const logoHref = LOGO_HREF[origenParam] || 'catalogo.html';

  const el = document.getElementById('pub-header');
  if (!el) return;

  el.innerHTML = `
  <div class="pub-header-in pub-header-in--minimal">
    <a class="pub-logo pub-logo--img" href="${logoHref}" aria-label="Gallos Mármol">
      <img src="../shared/assets/foto_01.png" alt="Gallos Mármol" class="pub-logo-img">
    </a>

    <div class="pub-cta"></div>
  </div>`;

  // Confirmación al retroceder: desactivada por defecto.
  // Solo se activa si explícitamente se pasa { confirmarSalida: true }.
  if (opciones.confirmarSalida === true) {
    initConfirmSalida(opciones.mensajeSalida);
  }
}

// ============================================================
// FOOTER
// ============================================================
function pubFooter() {
  const el = document.getElementById('pub-footer');
  if (!el) return;

  el.innerHTML = `
    <div class="pub-footer-in">
      <div>
        <div class="pub-logo" style="margin-bottom:12px;">Gallos <span>Mármol</span></div>
        <p style="max-width:34ch; font-size:13.5px;">Mármol, granito, cuarzo, travertino y porcelanato para proyectos residenciales, comerciales y de arquitectura, desde 1998.</p>
      </div>

      <div>
        <h5>Catálogo</h5>
        <a href="catalogo.html">Catálogo completo</a>
        <a href="outlet.html">Outlet</a>
        <a href="saldos_exportacion.html">Saldos de exportación</a>
      </div>
      <div>
        <h5>Empresa</h5>
        <a href="nosotros.html">Nosotros</a>
        <a href="showroom.html">Showroom</a>
        <a href="contacto.html">Contacto</a>
      </div>
      <div>
        <h5>Sistema</h5>
        <a href="../../ventas/login.html">Portal de Ventas</a>
        <a href="../../almacen/login.html">Portal de Almacén</a>
        <a href="../../admin/login.html">Portal de Administración</a>
      </div>
    </div>
    <div class="bottom">
      <span>© 2026 Gallos Mármol S.A.C. — Todos los derechos reservados.</span>
      <span>Showroom Miraflores · Planta Lurín · Almacén Callao</span>
    </div>`;
}

// ============================================================
// FAB FILTROS (móvil) + AUTO-HIDE DE LA BARRA (desktop)
// ============================================================
function initFabFiltros() {
  const fab = document.getElementById('saldos-fab-filtros');
  if (!fab) return;

  const btnFiltros =
    document.getElementById('outlet-btn-filtros') ||
    document.getElementById('catalogo-btn-filtros') ||
    document.getElementById('saldos-btn-filtros');
  if (!btnFiltros) return;

  fab.addEventListener('click', () => {
    btnFiltros.click();
  });

  function actualizarBadge() {
    const tieneFiltros = btnFiltros.classList.contains('has-filters');
    const dataCount = btnFiltros.getAttribute('data-count');
    if (tieneFiltros && dataCount) {
      fab.classList.add('has-filters');
      fab.setAttribute('data-count', dataCount);
      fab.setAttribute('aria-label', `Abrir filtros (${dataCount} activos)`);
    } else {
      fab.classList.remove('has-filters');
      fab.removeAttribute('data-count');
      fab.setAttribute('aria-label', 'Abrir filtros');
    }
  }

  const observer = new MutationObserver(actualizarBadge);
  observer.observe(btnFiltros, {
    attributes: true,
    attributeFilter: ['class', 'data-count']
  });
  actualizarBadge();
}

function initAutoHideControls() {
  const controls = document.querySelector('.saldos-controls');
  if (!controls) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  let lastScrollY = window.scrollY;
  let ticking = false;
  const UMBRAL_MOSTRAR = 300;
  const DELTA_MINIMO = 8;

  function onScroll() {
    if (window.innerWidth < 768) {
      controls.classList.remove('is-hidden');
      lastScrollY = window.scrollY;
      return;
    }
    const currentScrollY = window.scrollY;
    const delta = currentScrollY - lastScrollY;
    if (currentScrollY < UMBRAL_MOSTRAR) {
      controls.classList.remove('is-hidden');
      lastScrollY = currentScrollY;
      return;
    }
    if (Math.abs(delta) < DELTA_MINIMO) {
      lastScrollY = currentScrollY;
      return;
    }
    if (delta > 0) {
      controls.classList.add('is-hidden');
    } else {
      controls.classList.remove('is-hidden');
    }
    lastScrollY = currentScrollY;
  }

  window.addEventListener('scroll', () => {
    if (!ticking) {
      requestAnimationFrame(() => {
        onScroll();
        ticking = false;
      });
      ticking = true;
    }
  }, { passive: true });

  window.addEventListener('resize', () => {
    if (window.innerWidth < 768) {
      controls.classList.remove('is-hidden');
    }
    lastScrollY = window.scrollY;
  });
}

// ============================================================
// CONFIRMACIÓN AL RETROCEDER (opt-in)
// ============================================================
function initConfirmSalida(mensaje = '¿Seguro que quieres salir de esta página?') {
  const path = location.pathname;
  const APLICA = /(outlet|catalogo|saldos_exportacion|producto|comparacion)\.html?/i.test(path);
  if (!APLICA) return;

  if (window.__confirmSalidaInit) return;
  window.__confirmSalidaInit = true;

  history.pushState({ __guard: true, href: location.href }, '', location.href);

  window.addEventListener('popstate', (e) => {
    if (window.__salidaConfirmada) return;

    const ok = window.confirm(mensaje);
    if (!ok) {
      history.pushState({ __guard: true, href: location.href }, '', location.href);
      return;
    }

    window.__salidaConfirmada = true;
    // No llamar history.back() aquí: el navegador ya consumió el "Atrás".
  });
}

// ============================================================
// BOOT
// ============================================================
function initBarraResponsiva() {
  initFabFiltros();
  initAutoHideControls();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initBarraResponsiva);
} else {
  initBarraResponsiva();
}

window.initBarraResponsiva = initBarraResponsiva;