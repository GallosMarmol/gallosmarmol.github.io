// ============================================================
// assets/js/public.js
// Lógica del catálogo público
// ============================================================

import { CatalogoAPI } from '../../../shared/js/supabase-client.js';

// ============================================================
// TEMAS DE PIEDRA (para generar vetas por CSS)
// ============================================================
const STONE_THEME = {
  "Mármol":        { base: "#efece4", vein: "#c9c2b2", deep: "#a9a08a" },
  "Granito":       { base: "#2b2a28", vein: "#54514c", deep: "#0f0e0d" },
  "Cuarzo":        { base: "#f2f0ec", vein: "#d7cdb8", deep: "#b6a97e" },
  "Travertino":    { base: "#e4d3b8", vein: "#c9b28a", deep: "#a9895c" },
  "Porcelanato":   { base: "#8f8d89", vein: "#a9a7a2", deep: "#6b6966" },
  "Revestimientos":{ base: "#c7b9a3", vein: "#a08d6d", deep: "#7c6947" },
  "Molduras":      { base: "#efece4", vein: "#d8d0bd", deep: "#b8ac8e" },
  "Baldosas":      { base: "#b5573f", vein: "#8f3f2c", deep: "#622a1d" }
};

// ============================================================
// MODAL DE IMÁGENES
// ============================================================
let modalImagenes = [];
let modalIndex = 0;
let modalZoom = 1;
let modalRotation = 0;

export function abrirModalImagen(url, todasLasFotos, index = 0) {
  modalImagenes = todasLasFotos.map(f => convertirUrlGoogleDrive(f) || f);
  modalIndex = index;
  modalZoom = 1;
  modalRotation = 0;

  const modal = document.getElementById('modal-imagenes');
  const img = document.getElementById('modal-img');
  const contador = document.getElementById('modal-contador');
  const prevBtn = document.getElementById('modal-prev');
  const nextBtn = document.getElementById('modal-next');

  if (!modal) return;

  const imgUrl = modalImagenes[modalIndex] || url;
  img.src = imgUrl;
  img.alt = `Imagen ${modalIndex + 1} de ${modalImagenes.length}`;
  img.style.transform = `scale(${modalZoom}) rotate(${modalRotation}deg)`;
  img.style.transition = 'transform 0.3s ease';

  contador.textContent = `${modalIndex + 1} / ${modalImagenes.length}`;

  if (modalImagenes.length <= 1) {
    prevBtn.style.display = 'none';
    nextBtn.style.display = 'none';
  } else {
    prevBtn.style.display = 'flex';
    nextBtn.style.display = 'flex';
  }

  modal.classList.add('open');
  document.body.style.overflow = 'hidden';

  img.style.left = '0';
  img.style.top = '0';

  modal.focus();
}

export function cerrarModalImagen() {
  const modal = document.getElementById('modal-imagenes');
  if (!modal) return;
  modal.classList.remove('open');
  document.body.style.overflow = '';
  modalZoom = 1;
  modalRotation = 0;
}

export function navegarModal(direccion) {
  const nuevaIndex = modalIndex + direccion;
  if (nuevaIndex < 0 || nuevaIndex >= modalImagenes.length) return;
  modalIndex = nuevaIndex;

  const img = document.getElementById('modal-img');
  const contador = document.getElementById('modal-contador');

  modalZoom = 1;
  modalRotation = 0;

  img.src = modalImagenes[modalIndex];
  img.alt = `Imagen ${modalIndex + 1} de ${modalImagenes.length}`;
  img.style.transform = `scale(${modalZoom}) rotate(${modalRotation}deg)`;
  img.style.left = '0';
  img.style.top = '0';

  contador.textContent = `${modalIndex + 1} / ${modalImagenes.length}`;
}

export function cambiarZoom(direccion) {
  modalZoom = Math.min(Math.max(modalZoom + direccion * 0.25, 0.5), 3);
  const img = document.getElementById('modal-img');
  if (img) {
    img.style.transform = `scale(${modalZoom}) rotate(${modalRotation}deg)`;
  }
}

export function rotarImagen() {
  modalRotation = (modalRotation + 90) % 360;
  const img = document.getElementById('modal-img');
  if (img) {
    img.style.transform = `scale(${modalZoom}) rotate(${modalRotation}deg)`;
  }
}

// ============================================================
// UTILIDADES
// ============================================================
function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function stoneSwatchStyle(categoria, seedKey) {
  const t = STONE_THEME[categoria] || STONE_THEME["Mármol"];
  const h = hashStr(seedKey || categoria);
  const a1 = 15 + (h % 140);
  const a2 = (a1 + 70 + (h >> 3) % 50) % 360;
  const a3 = (a1 + 140 + (h >> 5) % 40) % 360;
  const p1 = 20 + (h % 60);
  const p2 = 30 + ((h >> 4) % 50);

  return `background:
    linear-gradient(${a1}deg, transparent 0%, ${t.vein}55 ${p1}%, transparent ${p1+2}%, transparent 100%),
    linear-gradient(${a2}deg, transparent 0%, ${t.deep}44 ${p2}%, transparent ${p2+3}%, transparent 100%),
    linear-gradient(${a3}deg, transparent 40%, ${t.vein}33 46%, transparent 52%),
    linear-gradient(160deg, ${t.base}, ${t.deep}33);`;
}

// ============================================================
// HELPERS DE LA CARD
// ============================================================
function renderMedidasProducto(p) {
  const largo   = formatMedida(p.largo,   p.unidad_largo_simbolo);
  const ancho   = formatMedida(p.ancho,   p.unidad_ancho_simbolo);
  const espesor = formatMedida(p.espesor, p.unidad_espesor_simbolo);

  if (!largo && !ancho && !espesor) return '';

  const conEspesor = Boolean(espesor);
  const clase = conEspesor
    ? 'product-medidas product-medidas--tres'
    : 'product-medidas';

  return `<ul class="${clase}">
    ${largo   ? `<li><span class="k">Largo</span><span class="v">${escapeHtml(largo)}</span></li>` : ''}
    ${ancho   ? `<li><span class="k">Ancho</span><span class="v">${escapeHtml(ancho)}</span></li>` : ''}
    ${espesor ? `<li><span class="k">Espesor</span><span class="v">${escapeHtml(espesor)}</span></li>` : ''}
  </ul>`;
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);
}

export function escapeAttr(s) {
  return escapeHtml(s).replace(/\n/g, ' ');
}

export function formatMedida(valor, unidadSimbolo) {
  if (valor === null || valor === undefined || valor === '') return null;
  const unidad = unidadSimbolo || 'cm';
  return `${valor} ${unidad}`;
}

export function textoStock(stock, unidadSimbolo = '') {
  if (stock === null || stock === undefined) {
    return 'Consultar stock';
  }
  const num = Number(stock);
  if (isNaN(num)) return 'Consultar stock';
  if (num === 0) return 'Agotado';
  const unidad = unidadSimbolo ? ` ${unidadSimbolo}` : '';
  return `${num.toLocaleString('es-PE')}${unidad}`;
}

export function resaltarCoincidencias(textoYaEscapado, query) {
  if (!query || String(query).length < 2) return textoYaEscapado;
  if (!textoYaEscapado) return textoYaEscapado;

  const norm = String(query)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = norm.split(' ').filter(t => t.length >= 2);
  if (tokens.length === 0) return textoYaEscapado;

  const pattern = tokens
    .map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .sort((a, b) => b.length - a.length)
    .join('|');

  const re = new RegExp(`(${pattern})`, 'gi');
  return textoYaEscapado.replace(re, '<mark class="srch-hl">$1</mark>');
}

// ============================================================
// HELPERS ESPECÍFICOS DE LA CARD
// ============================================================

/**
 * Formatea el stock como "206.82 m²" para la etiqueta sobre la imagen.
 * Devuelve null si no hay stock numérico.
 */
function formatoSuperficie(p) {
  const stock = p.stock;
  if (stock === null || stock === undefined) return null;
  const num = Number(stock);
  if (isNaN(num) || num <= 0) return null;
  const unidad = p.unidad_simbolo || 'm²';
  return `${num.toLocaleString('es-PE', { maximumFractionDigits: 2 })} ${unidad}`;
}

/**
 * Devuelve el bloque de badges superpuestos sobre la imagen.
 * "Outlet" (rojo) + "Oferta" (verde claro) según corresponda.
 */
function renderBadgesSuperpuestos(p, opts = {}) {
  const badges = [];

  if (!opts.ocultarBadgeLinea && p.linea === 'outlet') {
    badges.push(`<span class="badge badge--outlet">Outlet</span>`);
  }

  if (p.linea === 'saldos' && !opts.ocultarBadgeLinea) {
    badges.push(`<span class="badge badge--outlet">Saldo</span>`);
  }

  if (p.destacado && p.linea === 'catalogo' && !opts.ocultarBadgeLinea) {
    badges.push(`<span class="badge badge--destacado">Destacado</span>`);
  }

  const precioBase = p.precio_base != null ? Number(p.precio_base) : null;
  const precioOferta = p.precio_oferta != null ? Number(p.precio_oferta) : null;
  const hayOferta = precioOferta != null
    && precioBase != null
    && precioOferta < precioBase;

  if (hayOferta && opts.mostrarBadgeOferta !== false) {
    badges.push(`<span class="badge badge--oferta">Oferta</span>`);
  }

  if (p.stock === 0) {
    badges.push(`<span class="badge badge--agotado">Agotado</span>`);
  }

  if (badges.length === 0) return '';

  return `<div class="product-badges product-badges--overlay">${badges.join('')}</div>`;
}

/**
 * Devuelve la etiqueta de superficie ("206.82 m²") para abajo-izquierda.
 */
function renderEtiquetaSuperficie(p) {
  const superficie = formatoSuperficie(p);
  if (!superficie) return '';
  return `<span class="product-surface-tag">${escapeHtml(superficie)}</span>`;
}

/**
 * Devuelve la etiqueta de descuento ("-68%") para abajo-derecha.
 */
function renderEtiquetaDescuento(p) {
  const precioBase = p.precio_base != null ? Number(p.precio_base) : null;
  const precioOferta = p.precio_oferta != null ? Number(p.precio_oferta) : null;
  if (!(precioOferta > 0 && precioBase > 0 && precioOferta < precioBase)) return '';
  const descuento = Math.round(((precioBase - precioOferta) / precioBase) * 100);
  return `<span class="product-discount-tag">-${descuento}%</span>`;
}

/**
 * Devuelve el bloque de precio con la estructura del prompt maestro.
 */
function renderPrecio(p) {
  const precioBase   = p.precio_base   != null ? Number(p.precio_base)   : null;
  const precioOferta = p.precio_oferta != null ? Number(p.precio_oferta) : null;
  const precioFinal  = p.precio        != null ? Number(p.precio)        : null;

  const hayOferta = precioOferta != null
    && precioBase != null
    && precioOferta < precioBase;

  const precioTachado = hayOferta ? precioBase : null;

  if (precioFinal == null || precioFinal <= 0) {
    return `<div class="product-price">
      <span class="price price--consultar">Consultar precio</span>
    </div>`;
  }

  return `<div class="product-price">
    ${precioTachado ? `<span class="price-old">${GM.soles(precioTachado)}</span>` : ''}
    <span class="price">${GM.soles(precioFinal)}</span>
    <span class="unit">/ ${escapeHtml(p.unidad_simbolo || 'm²')}</span>
    <span class="price-igv">Precio referencial · incl. IGV</span>
  </div>`;
}

// ============================================================
// RENDERIZADO PRINCIPAL DE LA CARD
// ============================================================
export function productCardHtml(
  p,
  mostrarBotones = true,
  variant = 'grid',
  origen = 'catalogo',
  opts = {}
) {
  // ------------------------------------------------------------
  // Imagen principal
  // ------------------------------------------------------------
  let imagenPrincipal = null;
  if (p.imagen_url) {
    imagenPrincipal = convertirUrlGoogleDrive(p.imagen_url);
  } else if (p.imagen_alt) {
    imagenPrincipal = convertirUrlGoogleDrive(p.imagen_alt);
  }

  const isActive = p.activo !== false;
  const esSaldo = variant === 'saldo';

  // Query para resaltar coincidencias
  const hlQuery = opts.highlight && String(opts.highlight).length >= 2
    ? String(opts.highlight)
    : null;

  // Nombre con resaltado
  const nombreEscapado = escapeHtml(p.nombre);
  const nombreConHl = hlQuery
    ? resaltarCoincidencias(nombreEscapado, hlQuery)
    : nombreEscapado;

  // SKU con resaltado
  const skuEscapado = escapeHtml(p.sku || '—');
  const skuConHl = hlQuery
    ? resaltarCoincidencias(skuEscapado, hlQuery)
    : skuEscapado;

  // URL del producto
  const skuEnc = encodeURIComponent(p.sku);
  const origenEnc = encodeURIComponent(origen);
  const urlProducto = `producto.html?sku=${skuEnc}&origen=${origenEnc}`;

  // Media: imagen o swatch
  const categoriaSwatch = p.familia_nombre || 'Mármol';
  const mediaHtml = imagenPrincipal
    ? `<img src="${imagenPrincipal}" alt="${escapeAttr(p.nombre)}" loading="lazy" class="product-media-img">`
    : `<div class="product-media-swatch" style="${stoneSwatchStyle(categoriaSwatch, p.sku)}"></div>`;

  // Componentes de la card
  const medidasHtml = renderMedidasProducto(p);
  const precioHtml = renderPrecio(p);
  const badgesHtml = renderBadgesSuperpuestos(p, opts);
  const superficieHtml = renderEtiquetaSuperficie(p);
  const descuentoHtml = renderEtiquetaDescuento(p);

  // Botón "Ver detalle"
  const botonDetalle = mostrarBotones ? `
    <div class="card-acciones">
      <a
        href="${urlProducto}"
        class="btn-ver-detalle"
        data-action="detalle"
        data-sku="${escapeAttr(p.sku)}"
        data-origen="${escapeAttr(origen)}"
        title="Ver detalle de ${escapeAttr(p.nombre)}"
        aria-label="Ver detalle de ${escapeAttr(p.nombre)}"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="8"/>
          <line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <span>Ver detalle</span>
      </a>
    </div>
  ` : '';

  // Flag "No disponible"
  const inactiveHtml = !isActive
    ? `<span class="product-flag">No disponible</span>`
    : '';

  // Clases de la card
  const cardClass = [
    'product-card',
    esSaldo ? 'product-card--saldo' : '',
    !isActive ? 'is-inactive' : ''
  ].filter(Boolean).join(' ');

  // ------------------------------------------------------------
  // HTML FINAL (solo grid; sin modo lista)
  // ------------------------------------------------------------
  return `<div
    class="${cardClass}"
    data-sku="${escapeAttr(p.sku)}"
    data-origen="${escapeAttr(origen)}"
  >
    ${inactiveHtml}

    <a
      class="product-media"
      href="${urlProducto}"
      aria-label="Ver detalle de ${escapeAttr(p.nombre)}"
      title="Ver detalle de ${escapeAttr(p.nombre)}"
    >
      ${mediaHtml}
      ${badgesHtml}
      ${superficieHtml}
      ${descuentoHtml}
    </a>

    <div class="product-body">
      <div class="product-head">
        <div class="eyebrow">${escapeHtml(p.familia_nombre || 'Piedra Natural')}${p.origen ? ` <span class="dot-sep">·</span> ${escapeHtml(p.origen)}` : ''}</div>
        <h4 class="product-title">${nombreConHl}</h4>
        <div class="product-sku">SKU: ${skuConHl}</div>
      </div>

      ${medidasHtml}

      ${precioHtml}

      ${botonDetalle}
    </div>
  </div>`;
}

// ============================================================
// RENDER DE GRID COMPLETO
// ============================================================
export async function renderProductGrid(
  containerId,
  filtros = {},
  variant = 'grid',
  origen = 'catalogo'
) {
  const el = document.getElementById(containerId);
  if (!el) return;

  // Solo soportamos grid. Si llega 'lista' u otro, caemos a grid.
  const variantNormalizado = 'grid';

  const tieneClasePropia = el.classList.contains('product-grid') ||
                           el.classList.contains('saldos-productos--grid');

  try {
    const productos = await CatalogoAPI.getProductos(filtros);

    if (!productos || productos.length === 0) {
      if (!tieneClasePropia) el.classList.add('saldos-productos--grid');
      el.innerHTML = `
        <div class="saldos-empty" style="grid-column: 1 / -1;">
          <div class="saldos-empty__icon">◇</div>
          <h3 class="saldos-empty__title">Sin resultados</h3>
          <p class="saldos-empty__text">No hay productos en esta categoría.</p>
        </div>`;
      return;
    }

    if (!el.classList.contains('product-grid')) {
      el.classList.add('saldos-productos--grid');
    }

    el.innerHTML = productos
      .map(p => productCardHtml(p, true, variantNormalizado, origen))
      .join('');
  } catch (error) {
    console.error('Error cargando productos:', error);
    el.innerHTML = `
      <div class="saldos-empty" style="grid-column: 1 / -1;">
        <div class="saldos-empty__icon">⚠️</div>
        <h3 class="saldos-empty__title">Error al cargar</h3>
        <p class="saldos-empty__text">${escapeHtml(error.message || 'Error desconocido')}</p>
      </div>`;
  }
}

// ============================================================
// GALERÍAS
// ============================================================
export function renderGaleria(containerId, fotos, titulo, subtitulo = '') {
  const el = document.getElementById(containerId);
  if (!el) return;

  const fotosConvertidas = convertirArrayUrls(fotos);

  if (!fotosConvertidas || fotosConvertidas.length === 0) {
    el.innerHTML = '';
    return;
  }

  const totalFotos = fotosConvertidas.length;
  const mostrarVerMas = totalFotos > 2;
  const fotosMostrar = mostrarVerMas ? fotosConvertidas.slice(0, 2) : fotosConvertidas;

  let html = `
    <div class="galeria-container">
      <div style="display:flex; justify-content:space-between; align-items:flex-end; margin-bottom:16px; flex-wrap:wrap; gap:10px;">
        <div>
          <h3 style="font-size:20px; margin:0;">${titulo}</h3>
          ${subtitulo ? `<p style="color:var(--text-muted); font-size:13px; margin:4px 0 0;">${subtitulo}</p>` : ''}
        </div>
        ${mostrarVerMas ? `<span style="font-size:12px; color:var(--text-muted); cursor:pointer; text-decoration:underline;" onclick="window.abrirModalConTodasLasFotos(${JSON.stringify(fotosConvertidas).replace(/"/g, '&quot;')}, '${titulo}')"></span>` : ''}
      </div>
      <div class="galeria-grid">
        ${fotosMostrar.map((url, idx) => `
          <div class="galeria-item" onclick="window.abrirModalImagenDesdeGaleria('${url}', ${JSON.stringify(fotosConvertidas).replace(/"/g, '&quot;')}, ${idx})">
            <img src="${url}" alt="${titulo} - ${idx + 1}" loading="lazy">
          </div>
        `).join('')}
        ${mostrarVerMas ? `
          <div class="galeria-item ver-mas" onclick="window.abrirModalConTodasLasFotos(${JSON.stringify(fotosConvertidas).replace(/"/g, '&quot;')}, '${titulo}')" style="display:flex; align-items:center; justify-content:center; background:var(--brand-primary); color:white; font-size:18px; font-weight:bold; border-color:var(--brand-primary);">
            +${totalFotos - 3}
          </div>
        ` : ''}
      </div>
    </div>
  `;

  el.innerHTML = html;
}

export function renderSeccionesProducto(containerId, producto) {
  const el = document.getElementById(containerId);
  if (!el) return;

  let html = '';

  // 1. GALERÍAS
  const galerias = [];

  if (producto.galeria_fotos && producto.galeria_fotos.length > 0) {
    galerias.push({ id: 'galeria-producto', fotos: producto.galeria_fotos, titulo: '📸 Fotos del producto' });
  }

  if (producto.galeria_ambientadas && producto.galeria_ambientadas.length > 0) {
    galerias.push({ id: 'galeria-ambientadas', fotos: producto.galeria_ambientadas, titulo: '🏠 Fotos ambientadas' });
  }

  if (producto.galeria_patrones && producto.galeria_patrones.length > 0) {
    galerias.push({ id: 'galeria-patrones', fotos: producto.galeria_patrones, titulo: '📐 Patrones de instalación' });
  }

  if (producto.es_piedra_natural && producto.galeria_rangos && producto.galeria_rangos.length > 0) {
    galerias.push({ id: 'galeria-rangos', fotos: producto.galeria_rangos, titulo: '🎨 Rangos del producto' });
  }

  galerias.forEach(g => {
    html += `<div id="${g.id}" style="margin-top:30px;"></div>`;
  });

  // 2. SECCIONES ADICIONALES

  if (producto.especificaciones_tecnicas) {
    html += `
      <div style="margin:30px 0 20px; background:white; border:1px solid var(--border-soft); border-radius:var(--radius-md); padding:20px 24px;">
        <h3 style="font-size:18px; margin:0 0 8px;">📋 Especificaciones Técnicas</h3>
        <p style="color:var(--text-muted); font-size:14px; line-height:1.7; margin:0;">${producto.especificaciones_tecnicas}</p>
      </div>
    `;
  }

  html += `
    <div class="info-compra">
      <h3 style="font-size:18px; margin:0 0 4px;">🛒 Lo que debes saber antes de comprar</h3>
      <p style="color:var(--text-muted); font-size:13px; margin:0 0 12px;">Información clave para tu decisión de compra</p>
      <ul>
        <li><span class="dot">●</span> Las imágenes son REFERENCIALES, no contractuales</li>
        <li><span class="dot">●</span> La piedra natural presenta variabilidad en vetas y tonos</li>
        <li><span class="dot">●</span> No se puede seleccionar una veta o tonalidad específica</li>
        <li><span class="dot">●</span> Solicita una muestra física antes de tu pedido</li>
        <li><span class="dot">●</span> El producto final puede diferir de las muestras mostradas</li>
        <li><span class="dot">●</span> Las variaciones son características de calidad, no defectos</li>
      </ul>
    </div>
  `;

  if (producto.mostrar_variabilidad) {
    html += `
      <div class="variabilidad-natural">
        <h4 style="font-size:16px; margin:0 0 6px;">📋 Nota sobre la variabilidad natural de la piedra</h4>
        <p>
          Debido a su naturaleza, las piedras naturales como mármoles, travertinos, granitos y otras, poseen grados de variación en tono y color, diferencias en la formación de vetas y distintos niveles de porosidad. Por este motivo, los tonos y características de las muestras exhibidas y/o entregadas, son referenciales y pueden variar.
        </p>
        <p>
          <strong>Características del material comercial:</strong> Las piezas pueden presentar esquinas postilladas, marcas del disco de corte, cangrejera superficial en la cara de la baldosa, y rango de color variado (más pronunciado entre lotes). Estas son características normales de los materiales pétreos y no constituyen defectos.
        </p>
        <p class="destacado">
          ⚠️ Las imágenes de rangos y variaciones mostradas son EJEMPLOS de la variabilidad natural que PUEDE presentar el producto. NO es posible seleccionar una veta o tonalidad específica al momento de la compra.
        </p>
        <p style="margin-top:10px;">
          Para mayor certeza, recomendamos solicitar una <strong>muestra física</strong> antes de realizar su pedido.
        </p>
      </div>
    `;
  }

  if (producto.calidad_nivel === 3 || producto.mostrar_caracteristicas) {
    html += `
      <div class="caracteristicas-comerciales">
        <h4 style="font-size:16px; margin:0 0 4px;">🔧 Características del Material Comercial</h4>
        <p style="color:var(--text-muted); font-size:13px; margin:0 0 12px;">Información importante sobre las particularidades de la piedra natural</p>
        <div class="caracteristicas-comerciales-grid">
          <div class="item">
            <h6>Esquinas Postilladas</h6>
            <p>Las piezas pueden presentar esquinas postilladas o desportilladuras leves en los bordes, lo cual es normal en materiales pétreos.</p>
          </div>
          <div class="item">
            <h6>Marcas del Disco</h6>
            <p>Es posible encontrar marcas del disco de corte en la superficie durante el procesamiento del material.</p>
          </div>
          <div class="item">
            <h6>Cangrejera Superficial</h6>
            <p>La cara de las baldosas puede presentar cangrejera (pequeñas imperfecciones superficiales) características del material.</p>
          </div>
          <div class="item">
            <h6>Rango de Color Variado</h6>
            <p>El rango de color es variado y puede ser más pronunciado entre diferentes lotes de producción.</p>
          </div>
        </div>
      </div>
    `;
  }

  el.innerHTML = html;

  setTimeout(() => {
    galerias.forEach(g => {
      renderGaleria(g.id, g.fotos, g.titulo);
    });
  }, 100);
}

// ============================================================
// COMPARTIR (sin cotización)
// ============================================================
export function compartirWhatsApp(sku, nombre, origen = 'catalogo') {
  const url = `${window.location.origin}${window.location.pathname}?sku=${encodeURIComponent(sku)}&origen=${encodeURIComponent(origen)}`;
  const mensaje = encodeURIComponent(
    `*${nombre}*\n\n` +
    `SKU: ${sku}\n` +
    `Ver producto: ${url}\n\n` +
    `Escríbenos por WhatsApp para más información.`
  );
  window.open(`https://wa.me/?text=${mensaje}`, '_blank', 'noopener,noreferrer');
}

// ============================================================
// CONTRASTE / CACHÉ
// ============================================================
export function ajustarContraste() {
  const body = document.body;
  const isContrast = body.classList.toggle('alto-contraste');
  localStorage.setItem('alto-contraste', isContrast);
  GM.toast(isContrast ? '🔆 Contraste alto activado' : '🔆 Contraste normal');
}

export function guardarEnCache(sku, data) {
  try {
    const cache = JSON.parse(localStorage.getItem('productos_cache') || '{}');
    cache[sku] = {
      data: data,
      timestamp: Date.now()
    };
    localStorage.setItem('productos_cache', JSON.stringify(cache));
  } catch (e) {
    console.warn('Error guardando en cache:', e);
  }
}

export function obtenerDeCache(sku) {
  try {
    const cache = JSON.parse(localStorage.getItem('productos_cache') || '{}');
    const item = cache[sku];
    if (!item) return null;

    const expiracion = 60 * 60 * 1000;
    if (Date.now() - item.timestamp > expiracion) {
      delete cache[sku];
      localStorage.setItem('productos_cache', JSON.stringify(cache));
      return null;
    }

    return item.data;
  } catch (e) {
    console.warn('Error obteniendo cache:', e);
    return null;
  }
}

// ============================================================
// FUNCIONES GLOBALES PARA EL MODAL
// ============================================================
window.abrirModalImagen = abrirModalImagen;
window.cerrarModalImagen = cerrarModalImagen;
window.navegarModal = navegarModal;
window.cambiarZoom = cambiarZoom;
window.rotarImagen = rotarImagen;

window.abrirModalImagenDesdeGaleria = function(url, todasLasFotos, index) {
  abrirModalImagen(url, todasLasFotos, index);
};

window.compartirWhatsApp = compartirWhatsApp;
window.ajustarContraste = ajustarContraste;

// ============================================================
// FAMILIAS (para index.html)
// ============================================================
export async function renderFamilias(containerId) {
  const el = document.getElementById(containerId);
  if (!el) return;

  try {
    const familias = await CatalogoAPI.getFamilias();
    const productos = await CatalogoAPI.getProductos({ linea: 'catalogo' });

    el.innerHTML = familias.map(fam => {
      const count = productos.filter(p => p.familia_id === fam.id).length;
      const swatchStyle = stoneSwatchStyle(fam.nombre, fam.slug);

      const imagenHtml = fam.imagen_url ?
        `<img class="family-image" src="${fam.imagen_url}" alt="${fam.nombre}" loading="lazy">` : '';

      return `<a class="material-cell" href="catalogo.html?familia=${encodeURIComponent(fam.id)}">
        <div class="swatch" style="${swatchStyle}">
          ${imagenHtml}
        </div>
        <h4>${fam.nombre}</h4>
        <span>${count} referencia${count !== 1 ? 's' : ''} en catálogo</span>
      </a>`;
    }).join('');
  } catch (error) {
    console.error('Error cargando familias:', error);
    el.innerHTML = `<p style="color:var(--danger);">Error al cargar familias.</p>`;
  }
}

// ============================================================
// UTILIDADES DE URL
// ============================================================
export function convertirUrlGoogleDrive(url) {
  if (!url) return null;

  if (url.includes('lh3.googleusercontent.com')) {
    return url;
  }

  if (url.includes('drive.google.com')) {
    const patterns = [
      /\/d\/([a-zA-Z0-9_-]+)/,
      /id=([a-zA-Z0-9_-]+)/,
      /uc\?id=([a-zA-Z0-9_-]+)/,
      /open\?id=([a-zA-Z0-9_-]+)/
    ];

    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match && match[1]) {
        return `https://lh3.googleusercontent.com/d/${match[1]}`;
      }
    }
  }

  return url;
}

export function convertirArrayUrls(arr) {
  if (!arr || !Array.isArray(arr) || arr.length === 0) return [];
  return arr.map(url => convertirUrlGoogleDrive(url)).filter(Boolean);
}