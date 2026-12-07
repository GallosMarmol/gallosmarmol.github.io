// ============================================================
// GALLOS MÁRMOL — Cliente de Supabase
// APIs: Auth, Leads, Vendedores, Origenes, Productos, Dashboard
// ============================================================

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm';

// ============================================================
// CONFIGURACIÓN - ¡REEMPLAZA CON TUS DATOS!
// ============================================================
const SUPABASE_URL = 'https://qfwhwolehgjomjanvydu.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFmd2h3b2xlaGdqb21qYW52eWR1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgzOTk2NTUsImV4cCI6MjEwMzk3NTY1NX0.zErWxdb561yQlmWwGXhrwCjYurUdZbaXQC7lpXZ5jz0';

// ============================================================
// CLIENTE
// ============================================================
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ============================================================
// UTILIDADES
// ============================================================

/**
 * Convierte URLs de Google Drive a formato lh3.googleusercontent.com
 */
export function convertirUrlGoogleDrive(url) {
  if (!url) return null;
  if (url.includes('lh3.googleusercontent.com')) return url;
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

/**
 * Convierte un array de URLs de Google Drive
 */
export function convertirArrayUrls(arr) {
  if (!arr || !Array.isArray(arr) || arr.length === 0) return [];
  return arr.map(url => convertirUrlGoogleDrive(url)).filter(Boolean);
}

// ============================================================
// AUTH API - Autenticación y usuarios
// ============================================================
export const AuthAPI = {
  /**
   * Iniciar sesión
   */
  async login(email, password) {
    try {
      // 1. Validar credenciales en Supabase Auth
      const { data, error } = await supabase.auth.signInWithPassword({
        email: String(email || '').trim(),
        password
      });

      if (error) throw error;
      if (!data?.user) {
        throw new Error('No se pudo identificar al usuario autenticado.');
      }

      const user = data.user;

      // 2. Consultar el perfil interno
      const { data: userData, error: userError } = await supabase
        .from('usuarios')
        .select(`
          id,
          activo,
          ultimo_acceso,
          rol:roles!rol_id(id, codigo, nombre),
          persona:persona_id(
            id,
            nombre,
            apellido,
            email,
            telefono
          )
        `)
        .eq('auth_id', user.id)
        .maybeSingle();

      // 3. Si no se puede validar el perfil, cerrar la sesión local
      if (userError || !userData) {
        await supabase.auth.signOut({ scope: 'local' });

        if (userError) {
          console.error('Error consultando perfil:', userError);
          throw new Error('No se pudo validar el perfil del usuario.');
        }

        throw new Error(
          'Tu cuenta no tiene un perfil registrado en el sistema.'
        );
      }

      // 4. Comprobar que el usuario esté activo
      if (userData.activo !== true) {
        await supabase.auth.signOut({ scope: 'local' });

        throw new Error(
          'Tu cuenta se encuentra inactiva. Comunícate con el administrador.'
        );
      }

      // 5. Actualizar último acceso
      const { error: accesoError } = await supabase
        .from('usuarios')
        .update({
          ultimo_acceso: new Date().toISOString()
        })
        .eq('id', userData.id);

      // Un fallo al actualizar el acceso no debe invalidar
      // una autenticación que ya fue correctamente validada.
      if (accesoError) {
        console.warn(
          'No se pudo actualizar el último acceso:',
          accesoError
        );
      }

      // 6. Devolver el mismo contrato de respuesta existente
      return {
        user,
        profile: {
          id: userData.id,
          rol: userData.rol?.codigo || null,
          rol_nombre: userData.rol?.nombre || null,
          activo: userData.activo,
          nombre: userData.persona?.nombre || 'Usuario',
          apellido: userData.persona?.apellido || '',
          email: userData.persona?.email || user.email,
          telefono: userData.persona?.telefono || ''
        }
      };

    } catch (error) {
      console.error('Error en login:', error);
      throw error;
    }
  },

  /**
   * Cerrar sesión
   */
  async logout() {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      return true;
    } catch (error) {
      console.error('Error en logout:', error);
      throw error;
    }
  },

  /**
   * Obtener usuario actual
   */
  async getCurrentUser() {
    try {
      const {
        data: { user },
        error
      } = await supabase.auth.getUser();

      if (error) throw error;
      if (!user) return null;

      const { data: userData, error: userError } = await supabase
        .from('usuarios')
        .select(`
          id,
          activo,
          ultimo_acceso,
          rol:roles!rol_id(id, codigo, nombre),
          persona:persona_id(
            id,
            nombre,
            apellido,
            email,
            telefono
          )
        `)
        .eq('auth_id', user.id)
        .maybeSingle();

      if (userError) throw userError;

      // No asignar un rol por defecto si no existe perfil.
      if (!userData) {
        return {
          user,
          profile: null
        };
      }

      return {
        user,
        profile: {
          id: userData.id,
          rol: userData.rol?.codigo || null,
          rol_nombre: userData.rol?.nombre || null,
          activo: userData.activo,
          nombre: userData.persona?.nombre || 'Usuario',
          apellido: userData.persona?.apellido || '',
          email: userData.persona?.email || user.email,
          telefono: userData.persona?.telefono || ''
        }
      };

    } catch (error) {
      console.error('Error obteniendo usuario actual:', error);
      return null;
    }
  },

  /**
   * Verificar si el usuario está autenticado
   */
  async isAuthenticated() {
    try {
      const currentUser = await this.getCurrentUser();

      return Boolean(
        currentUser?.user &&
        currentUser?.profile &&
        currentUser.profile.activo === true
      );

    } catch (error) {
      console.error('Error verificando autenticación:', error);
      return false;
    }
  },

  /**
   * Obtener el rol del usuario actual
   */
  async getUserRol() {
    try {
      const currentUser = await AuthAPI.getCurrentUser();
      const rol = currentUser?.profile?.rol;

      return typeof rol === 'string'
        ? rol.trim().toLowerCase() || null
        : null;

    } catch (error) {
      console.error('Error obteniendo el rol del usuario:', error);
      return null;
    }
  },

  /**
   * Redirigir según el rol
   */
  getDashboardUrl(rol) {
    const dashboards = {
      admin: '../admin/dashboard.html',
      ventas: 'dashboard.html',
      almacen: '../almacen/dashboard.html',
      gerencia: 'dashboard.html',
      ti: '../admin/dashboard.html',
      cliente: '../../familia/index.html'
    };
    return dashboards[rol] || 'dashboard.html';
  }
};

// ============================================================
// LEADS API - CRUD de leads con productos
// ============================================================
export const LeadsAPI = {
  /**
   * Listar leads con filtros y paginación server-side
   */
  async listar(opciones = {}) {
    try {
    const {
      pagina = 1,
      porPagina = 25,
      ordenarPor = 'creado_en',
      orden = 'desc',
      buscar = null,
      estado = null,
      origen_id = null,
      vendedor_id = null,
      fecha_desde = null,
      fecha_hasta = null,
      contar = false,
      proximo_contacto_hoy = false,
      sinAsignar = false,           
      sinContactar3d = false        
    } = opciones;

      let query = supabase
        .from('vw_leads_con_productos')
        .select('*', { count: contar ? 'exact' : null });

      // Filtros
      if (estado) query = query.eq('estado', estado);
      if (origen_id) query = query.eq('origen_id', origen_id);
      if (vendedor_id) query = query.eq('vendedor_id', vendedor_id);
      if (fecha_desde) query = query.gte('fecha', fecha_desde);
      if (fecha_hasta) query = query.lte('fecha', fecha_hasta);

      // Filtro "Seguimiento hoy": leads con proximo_contacto = hoy
      if (proximo_contacto_hoy) {
        const hoy = new Date().toISOString().slice(0, 10);
        query = query.eq('proximo_contacto', hoy);
      }

      // Filtro "Sin asignar": leads sin vendedor
      if (sinAsignar) {
        query = query.is('vendedor_id', null);
      }

      // Filtro "Sin contactar > 3 días": leads nuevos con más de 3 días
      if (sinContactar3d) {
        const hace3dias = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        query = query.in('estado', ['Nuevo', 'Contactado']).lt('fecha', hace3dias);
      }      

      // Búsqueda
      if (buscar) {
        query = query.or(
          `nombre.ilike.%${buscar}%,` +
          `empresa.ilike.%${buscar}%,` +
          `email.ilike.%${buscar}%,` +
          `telefono.ilike.%${buscar}%,` +
          `mensaje.ilike.%${buscar}%`
        );
      }

      // Ordenamiento
      query = query.order(ordenarPor, { ascending: orden === 'asc' });

      // Paginación server-side
      const desde = (pagina - 1) * porPagina;
      const hasta = desde + porPagina - 1;
      query = query.range(desde, hasta);

      if (proximo_contacto_hoy) {
        const hoy = new Date().toISOString().slice(0, 10);
        query = query.eq('proximo_contacto', hoy);
      }      

      const { data, error, count } = await query;

      if (error) throw error;

      return {
        datos: data || [],
        total: count || 0,
        pagina,
        porPagina
      };

    } catch (error) {
      console.error('Error listando leads:', error);
      throw error;
    }
  },

  /**
   * Obtener un lead por ID
   */
  async obtener(id) {
    // 1. Cargar el lead
    const { data: lead, error } = await supabase
      .from('vw_leads_con_productos')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    if (!lead) return null;

    // 2. Cargar los productos del lead con sus medidas (JOIN a productos + unidades)
    const { data: productos, error: errProd } = await supabase
      .from('leads_productos')
      .select(`
        producto_id,
        producto_nombre,
        producto_sku,
        cantidad,
        unidad_venta_id,
        unidad_simbolo,
        producto:productos!producto_id(
          id,
          sku,
          nombre,
          largo,
          ancho,
          espesor,
          unidad_largo_id,
          unidad_ancho_id,
          unidad_espesor_id,
          unidad_largo:unidades_medida!unidad_largo_id(id, simbolo, nombre),
          unidad_ancho:unidades_medida!unidad_ancho_id(id, simbolo, nombre),
          unidad_espesor:unidades_medida!unidad_espesor_id(id, simbolo, nombre)
        )
      `)
      .eq('lead_id', id);

    if (errProd) throw errProd;

    // 3. Normalizar: aplanar el objeto `producto` para que `largo`, `ancho`, etc. sean accesibles directamente
    const productosNormalizados = (productos || []).map(lp => {
      const p = lp.producto || {};
      return {
        producto_id: lp.producto_id,
        nombre: p.nombre || lp.producto_nombre || 'Producto',
        sku: p.sku || lp.producto_sku || null,
        cantidad: lp.cantidad,
        unidad: lp.unidad_simbolo || 'und',
        largo: p.largo ?? null,
        ancho: p.ancho ?? null,
        espesor: p.espesor ?? null,
        unidad_largo_simbolo: p.unidad_largo?.simbolo || 'cm',
        unidad_ancho_simbolo: p.unidad_ancho?.simbolo || 'cm',
        unidad_espesor_simbolo: p.unidad_espesor?.simbolo || 'cm'
      };
    });

    return { ...lead, productos: productosNormalizados };
  },

  /**
   * Crear un nuevo lead con productos
   */
  async crear(lead, productos = []) {
    try {
      const { data: leadData, error: leadError } = await supabase
        .from('leads')
        .insert([{
          nombre: lead.nombre,
          empresa: lead.empresa || null,
          telefono: lead.telefono || null,
          email: lead.email || null,
          fecha: lead.fecha || new Date().toISOString().slice(0, 10),
          vendedor_id: lead.vendedor_id || null,
          origen_id: lead.origen_id || null,
          estado: lead.estado || 'Nuevo',
          mensaje: lead.mensaje || null
        }])
        .select()
        .single();

      if (leadError) throw leadError;

      if (productos.length > 0) {
        const productosData = productos.map(p => ({
          lead_id: leadData.id,
          producto_id: p.producto_id,
          producto_nombre: p.producto_nombre,
          producto_sku: p.producto_sku,
          cantidad: p.cantidad || 1,
          unidad_venta_id: p.unidad_venta_id || null,
          unidad_simbolo: p.unidad_simbolo || null
        }));

        const { error: productosError } = await supabase
          .from('leads_productos')
          .insert(productosData);

        if (productosError) throw productosError;
      }

      return leadData;
    } catch (error) {
      console.error('Error creando lead:', error);
      throw error;
    }
  },

  /**
   * Actualizar un lead
   */
async actualizar(id, datos, productos = null) {
  try {
    const payload = {
      nombre: datos.nombre,
      empresa: datos.empresa || null,
      telefono: datos.telefono || null,
      email: datos.email || null,
      fecha: datos.fecha,
      vendedor_id: datos.vendedor_id || null,
      origen_id: datos.origen_id || null,
      estado: datos.estado,
      mensaje: datos.mensaje || null,
      proximo_contacto: datos.proximo_contacto || null,   
      actualizado_en: new Date().toISOString()
    };

    const { data, error } = await supabase
      .from('leads')
      .update(payload)
      .eq('id', id)
      .select()
      .maybeSingle();

    if (error) throw error;

    // Si se pasan productos, actualizarlos
    if (productos !== null) {
      await supabase.from('leads_productos').delete().eq('lead_id', id);
      if (productos.length > 0) {
        const productosData = productos.map(p => ({
          lead_id: id,
          producto_id: p.producto_id,
          producto_nombre: p.producto_nombre,
          producto_sku: p.producto_sku,
          cantidad: p.cantidad || 1,
          unidad_venta_id: p.unidad_venta_id || null,
          unidad_simbolo: p.unidad_simbolo || null
        }));
        const { error: productosError } = await supabase
          .from('leads_productos')
          .insert(productosData);
        if (productosError) throw productosError;
      }
    }

    return data;
  } catch (error) {
    console.error('Error actualizando lead:', error);
    throw error;
  }
},

  /**
   * Cambiar solo el estado de un lead (para dropdown rápido)
   */
  async cambiarEstado(id, nuevoEstado) {
    try {
      const { data, error } = await supabase
        .from('leads')
        .update({
          estado: nuevoEstado,
          actualizado_en: new Date().toISOString()
        })
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;

      // Si data es null, el UPDATE se ejecutó pero RLS oculta la fila.
      // Puedes devolver un objeto simulado o el id para que leads.js no falle.
      if (!data) {
        console.warn(`[leads] Lead ${id} actualizado pero RLS oculta la fila de vuelta.`);
        return { id, estado: nuevoEstado }; // Devolvemos algo para que el front no rompa
      }

      return data;
    } catch (error) {
      console.error('Error cambiando estado:', error);
      throw error;
    }
  },

  /**
   * Reasignar vendedor (para dropdown rápido)
   */
  async reasignarVendedor(id, vendedorId) {
    try {
      const { data, error } = await supabase
        .from('leads')
        .update({
          vendedor_id: vendedorId,
          actualizado_en: new Date().toISOString()
        })
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Error reasignando vendedor:', error);
      throw error;
    }
  },

  /**
   * Eliminar un lead
   */
  async eliminar(id) {
    try {
      const { error } = await supabase
        .from('leads')
        .delete()
        .eq('id', id);

      if (error) throw error;
      return true;
    } catch (error) {
      console.error('Error eliminando lead:', error);
      throw error;
    }
  },

  /**
   * Eliminar múltiples leads (acciones en lote)
   */
  async eliminarVarios(ids) {
    try {
      const { error } = await supabase
        .from('leads')
        .delete()
        .in('id', ids);

      if (error) throw error;
      return true;
    } catch (error) {
      console.error('Error eliminando leads:', error);
      throw error;
    }
  },

  /**
   * Contar leads por filtros (útil para el dashboard)
   */
  async contar(filtros = {}) {
    try {
      let query = supabase
        .from('leads')
        .select('*', { count: 'exact', head: true });

      if (filtros.estado) query = query.eq('estado', filtros.estado);
      if (filtros.vendedor_id) query = query.eq('vendedor_id', filtros.vendedor_id);
      if (filtros.origen_id) query = query.eq('origen_id', filtros.origen_id);

      const { count, error } = await query;
      if (error) throw error;
      return count || 0;
    } catch (error) {
      console.error('Error contando leads:', error);
      return 0;
    }
  }
};

// ============================================================
// VENDEDORES API
// ============================================================
export const VendedoresAPI = {
  /**
   * Listar vendedores activos
   */
  async listar() {
    try {
      const { data, error } = await supabase
        .from('vw_vendedores')
        .select('*')
        .order('nombre');

      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error('Error listando vendedores:', error);
      return [];
    }
  },

  /**
   * Obtener un vendedor por ID
   */
  async obtener(id) {
    try {
      const { data, error } = await supabase
        .from('vw_vendedores')
        .select('*')
        .eq('id', id)
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Error obteniendo vendedor:', error);
      throw error;
    }
  }
};

// ============================================================
// ORIGENES API
// ============================================================
export const OrigenesAPI = {
  /**
   * Listar orígenes activos
   */
  async listar() {
    try {
      const { data, error } = await supabase
        .from('vw_origenes_activos')
        .select('*');

      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error('Error listando orígenes:', error);
      return [];
    }
  }
};

// ============================================================
// PRODUCTOS API
// ============================================================
export const ProductosAPI = {
  /**
   * Listar productos con familia y unidad (para cache)
   */
  async listar(limite = 200) {
    try {
      const { data, error } = await supabase
        .from('productos')
        .select(`
          id,
          sku,
          nombre,
          precio,
          activo,
          imagen_url,
          imagen_alt,
          familia_id,
          unidad_venta_id,
          familia:familias!familia_id(id, nombre, slug),
          unidad:unidades_medida!unidad_venta_id(id, codigo, nombre, simbolo, tipo)
        `)
        .eq('activo', true)
        .order('nombre')
        .limit(limite);

      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error('Error listando productos:', error);
      return [];
    }
  },

  /**
   * Buscar productos por nombre o SKU
   */
  async buscar(termino, filtros = {}, limite = 20) {
    try {
      let query = supabase
        .from('productos')
        .select(`
          id,
          sku,
          nombre,
          precio,
          activo,
          imagen_url,
          imagen_alt,
          familia_id,
          unidad_venta_id,
          familia:familias!familia_id(id, nombre, slug),
          unidad:unidades_medida!unidad_venta_id(id, codigo, nombre, simbolo, tipo)
        `)
        .eq('activo', true);

      if (termino) {
        query = query.or(`nombre.ilike.%${termino}%,sku.ilike.%${termino}%`);
      }

      if (filtros.familia_id) {
        query = query.eq('familia_id', filtros.familia_id);
      }

      const { data, error } = await query.limit(limite);

      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error('Error buscando productos:', error);
      return [];
    }
  },

  /**
   * Obtener un producto por ID
   */
  async obtener(id) {
    try {
      const { data, error } = await supabase
        .from('productos')
        .select(`
          id,
          sku,
          nombre,
          precio,
          activo,
          imagen_url,
          imagen_alt,
          familia_id,
          unidad_venta_id,
          familia:familias!familia_id(id, nombre, slug),
          unidad:unidades_medida!unidad_venta_id(id, codigo, nombre, simbolo, tipo)
        `)
        .eq('id', id)
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Error obteniendo producto:', error);
      throw error;
    }
  },

  /**
   * Obtener familias para filtros
   */
  async getFamilias() {
    try {
      const { data, error } = await supabase
        .from('familias')
        .select('id, nombre, slug')
        .eq('activo', true)
        .order('orden');

      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error('Error obteniendo familias:', error);
      return [];
    }
  }
};

// ============================================================
// DASHBOARD API
// ============================================================
export const DashboardAPI = {
  /**
   * Resumen de leads
   */
  async getResumenLeads() {
    try {
      const { data: todosLeads, error } = await supabase
        .from('leads')
        .select('estado');

      if (error) throw error;

      const totalLeads = todosLeads?.length || 0;
      const leadsNuevos = todosLeads?.filter(l => l.estado === 'Nuevo').length || 0;
      const convertidos = todosLeads?.filter(l => l.estado === 'Convertido').length || 0;
      const tasaConversion = totalLeads > 0 ? Math.round((convertidos / totalLeads) * 100) : 0;

      return {
        totalLeads,
        leadsNuevos,
        convertidos,
        tasaConversion
      };
    } catch (error) {
      console.error('Error obteniendo resumen de leads:', error);
      throw error;
    }
  },

  /**
   * Distribución de leads por estado
   */
  async getLeadsPorEstado() {
    try {
      const { data, error } = await supabase
        .from('leads')
        .select('estado')
        .not('estado', 'is', null);

      if (error) throw error;

      const estados = ['Nuevo', 'Contactado', 'Calificado', 'Convertido', 'Descartado'];
      return estados.map(estado => ({
        estado,
        cantidad: data.filter(l => l.estado === estado).length
      }));
    } catch (error) {
      console.error('Error obteniendo leads por estado:', error);
      return [];
    }
  },

  /**
   * Leads recientes
   */
  async getLeadsRecientes(limite = 10) {
    try {
      const { data, error } = await supabase
        .from('vw_leads_con_productos')
        .select('*')
        .order('fecha', { ascending: false })
        .limit(limite);

      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error('Error obteniendo leads recientes:', error);
      return [];
    }
  },

  /**
   * Resumen de productos
   */
  async getResumenProductos() {
    try {
      const { data, error } = await supabase
        .from('productos')
        .select('linea, destacado')
        .eq('activo', true);

      if (error) throw error;

      return {
        totalProductos: data?.length || 0,
        productosDestacados: data?.filter(p => p.destacado === true).length || 0,
        productosCatalogo: data?.filter(p => p.linea === 'catalogo').length || 0,
        productosOutlet: data?.filter(p => p.linea === 'outlet').length || 0,
        productosExcedente: data?.filter(p => p.linea === 'excedente').length || 0
      };
    } catch (error) {
      console.error('Error obteniendo resumen de productos:', error);
      throw error;
    }
  }
};

// ============================================================
// REALTIME API - Suscripciones en tiempo real
// ============================================================

export const RealtimeAPI = {
  /**
   * Suscribirse a cambios en la tabla leads
   * @param {Function} onCambio - Callback que recibe ({ tipo, datos, anterior })
   * @returns {Object} Canal de suscripción con método unsubscribe()
   */
  suscribirLeads(onCambio) {
    const canal = supabase
      .channel('leads-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'leads' },
        (payload) => {

          if (onCambio) {
            onCambio({
              tipo: payload.eventType,       // INSERT, UPDATE, DELETE
              datos: payload.new,             // Datos nuevos
              anterior: payload.old           // Datos anteriores
            });
          }
        }
      )
      .subscribe((status) => {

      });

    return {
      unsubscribe: () => supabase.removeChannel(canal),
      canal
    };
  },

  /**
   * Suscribirse a cambios en leads_productos
   */
  suscribirLeadsProductos(onCambio) {
    const canal = supabase
      .channel('leads-productos-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'leads_productos' },
        (payload) => {

          if (onCambio) onCambio(payload);
        }
      )
      .subscribe();

    return {
      unsubscribe: () => supabase.removeChannel(canal),
      canal
    };
  },

  /**
   * Suscribirse a cambios en productos
   */
  suscribirProductos(onCambio) {
    const canal = supabase
      .channel('productos-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'productos' },
        (payload) => {

          if (onCambio) onCambio(payload);
        }
      )
      .subscribe();

    return {
      unsubscribe: () => supabase.removeChannel(canal),
      canal
    };
  },

  /**
   * Cancelar todas las suscripciones activas
   */
  cancelarTodas() {
    supabase.removeAllChannels();
  }
};

// ============================================================
// CACHE API - Caché inteligente en localStorage
// ============================================================

export const CacheAPI = {
  PREFIJO: 'gallos_cache_',

  /**
   * Guardar datos con tiempo de expiración
   */
  guardar(clave, datos, ttlMinutos = 60) {
    try {
      const item = {
        datos,
        timestamp: Date.now(),
        expira: Date.now() + (ttlMinutos * 60 * 1000)
      };
      localStorage.setItem(this.PREFIJO + clave, JSON.stringify(item));
      return true;
    } catch (error) {
      console.warn('Error guardando en caché:', error);
      return false;
    }
  },

  /**
   * Obtener datos si no han expirado
   */
  obtener(clave) {
    try {
      const raw = localStorage.getItem(this.PREFIJO + clave);
      if (!raw) return null;

      const item = JSON.parse(raw);

      if (Date.now() > item.expira) {
        localStorage.removeItem(this.PREFIJO + clave);
        return null;
      }

      return item.datos;
    } catch (error) {
      console.warn('Error leyendo caché:', error);
      return null;
    }
  },

  /**
   * Eliminar un item específico
   */
  eliminar(clave) {
    localStorage.removeItem(this.PREFIJO + clave);
  },

  /**
   * Limpiar todo el caché de la app
   */
  limpiar() {
    const keys = Object.keys(localStorage);
    keys.forEach(k => {
      if (k.startsWith(this.PREFIJO)) {
        localStorage.removeItem(k);
      }
    });
  },

  /**
   * Limpiar items expirados
   */
  limpiarExpirados() {
    const keys = Object.keys(localStorage);
    let limpiados = 0;

    keys.forEach(k => {
      if (k.startsWith(this.PREFIJO)) {
        try {
          const item = JSON.parse(localStorage.getItem(k));
          if (Date.now() > item.expira) {
            localStorage.removeItem(k);
            limpiados++;
          }
        } catch (e) {}
      }
    });

    return limpiados;
  }
};

// ============================================================
// NETWORK API - Estado de conexión
// ============================================================

export const NetworkAPI = {
  /**
   * Suscribirse a cambios de conexión
   */
  suscribir(onCambio) {
    window.addEventListener('online', () => onCambio(true));
    window.addEventListener('offline', () => onCambio(false));
  },

  /**
   * Verificar si hay conexión
   */
  estaOnline() {
    return navigator.onLine;
  }
};

// ============================================================
// NOTIFICACIONES API - Toasts mejoradas
// ============================================================

export const NotificacionesAPI = {
  cola: [],
  activa: null,
  contenedor: null,

  /**
   * Inicializar contenedor de toasts
   */
  init() {
    if (this.contenedor) return;

    const el = document.createElement('div');
    el.id = 'notificaciones-container';
    el.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      z-index: 99999;
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-width: 380px;
      pointer-events: none;
    `;
    document.body.appendChild(el);
    this.contenedor = el;
  },

  /**
   * Mostrar notificación
   */
  mostrar(mensaje, tipo = 'info', duracion = 3500) {
    this.init();

    const colores = {
      success: { bg: '#4d7c53', icono: '✅' },
      error:   { bg: '#a63d33', icono: '❌' },
      warning: { bg: '#b8863b', icono: '⚠️' },
      info:    { bg: '#3d6b7d', icono: 'ℹ️' }
    };

    const config = colores[tipo] || colores.info;

    const toast = document.createElement('div');
    toast.style.cssText = `
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 16px;
      background: ${config.bg};
      color: #fff;
      border-radius: 6px;
      box-shadow: 0 4px 16px rgba(0,0,0,0.2);
      font-size: 13.5px;
      font-family: 'Work Sans', sans-serif;
      pointer-events: auto;
      opacity: 0;
      transform: translateX(100%);
      transition: all 0.3s ease;
      max-width: 100%;
      word-break: break-word;
    `;

    toast.innerHTML = `
      <span style="font-size:16px; flex-shrink:0;">${config.icono}</span>
      <span style="flex:1;">${mensaje}</span>
      <button style="
        background: transparent;
        border: none;
        color: rgba(255,255,255,0.7);
        cursor: pointer;
        font-size: 18px;
        padding: 0 4px;
        flex-shrink:0;
      " onclick="this.parentElement.remove()">✕</button>
    `;

    this.contenedor.appendChild(toast);

    // Animar entrada
    setTimeout(() => {
      toast.style.opacity = '1';
      toast.style.transform = 'translateX(0)';
    }, 10);

    // Auto-eliminar
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(100%)';
      setTimeout(() => toast.remove(), 300);
    }, duracion);

    return toast;
  },

  success(mensaje, duracion) { return this.mostrar(mensaje, 'success', duracion); },
  error(mensaje, duracion) { return this.mostrar(mensaje, 'error', duracion); },
  warning(mensaje, duracion) { return this.mostrar(mensaje, 'warning', duracion); },
  info(mensaje, duracion) { return this.mostrar(mensaje, 'info', duracion); }
};

const LEAD_LINEAS_VALIDAS = ['catalogo', 'outlet', 'saldos'];
const LEAD_MAX_PRODUCTOS = 20;
const LEAD_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function generarUuidLead() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Convierte el error de Supabase en uno con código estable y mensaje seguro. */
function errorCrearLead(error) {
  const mensaje = String(error?.message || '');
  let codigo = 'error';

  if (error?.code === 'PT429' || mensaje.includes('rate_limit')) {
    codigo = 'rate_limit';
  } else if (error?.code === 'PT400' || mensaje.includes('datos_invalidos')) {
    codigo = 'datos_invalidos';
  } else if (error?.code === 'PGRST202' || error?.code === '42883') {
    codigo = 'funcion_no_disponible'; // crear_lead.sql aún no se ejecutó
  }

  const textos = {
    rate_limit: 'Demasiados envíos. Intenta de nuevo más tarde.',
    datos_invalidos: 'Revisa los datos ingresados.',
    funcion_no_disponible: 'El servicio de consultas no está disponible.',
    error: 'No se pudo crear la consulta.'
  };

  const err = new Error(textos[codigo]);
  err.code = codigo;
  err.campo = codigo === 'datos_invalidos' ? (error?.details || null) : null;
  return err;
}

// ============================================================
// CATALOGO API - Para el portal público (familia/)
// ============================================================

export const CatalogoAPI = {
  // ---------- FAMILIAS ----------
  
  async getFamilias() {
    const { data, error } = await supabase
      .from('familias')
      .select('*')
      .eq('activo', true)
      .order('orden', { ascending: true });
    
    if (error) throw error;
    
    // Convertir URLs de Google Drive
    return (data || []).map(f => ({
      ...f,
      imagen_url: f.imagen_url ? convertirUrlGoogleDrive(f.imagen_url) : null
    }));
  },

  // ---------- PRODUCTOS ----------
  
// En supabase-client.js, reemplaza getProductos:

  async getProductos(filtros = {}) {
    // 1. Validar los filtros recibidos
    if (
      !filtros ||
      typeof filtros !== 'object' ||
      Array.isArray(filtros)
    ) {
      throw new TypeError('Los filtros deben ser un objeto válido.');
    }

    const LINEAS_VALIDAS = ['catalogo', 'outlet', 'saldos'];

    // 2. Validar línea comercial
    if (filtros.linea != null && filtros.linea !== '') {
      const linea = String(filtros.linea).trim().toLowerCase();

      if (!LINEAS_VALIDAS.includes(linea)) {
        throw new Error(`Línea comercial no válida: ${linea}`);
      }

      filtros = {
        ...filtros,
        linea
      };
    }

    // 3. Validar filtro destacado
    if (
      filtros.destacado !== undefined &&
      typeof filtros.destacado !== 'boolean'
    ) {
      throw new TypeError(
        'El filtro destacado debe ser true o false.'
      );
    }

    // 4. Validar límite
    let limite = null;

    if (filtros.limit !== undefined && filtros.limit !== null) {
      limite = Number(filtros.limit);

      if (!Number.isInteger(limite) || limite < 1) {
        throw new RangeError(
          'El límite debe ser un número entero mayor que cero.'
        );
      }
    }

    // 5. Consultar la vista comercial
    let query = supabase
      .from('vw_productos_lineas')
      .select('*');

    if (filtros.familia) {
      query = query.eq('familia_id', filtros.familia);
    }

    if (filtros.linea) {
      query = query.eq('linea', filtros.linea);
    }

    if (filtros.destacado !== undefined) {
      query = query.eq('destacado', filtros.destacado);
    }

    if (filtros.excluir) {
      query = query.neq('sku', filtros.excluir);
    }

    if (limite !== null) {
      query = query.limit(limite);
    }

    // 6. Búsqueda
    if (filtros.buscar) {
      const termino = String(filtros.buscar).trim();

      if (termino) {
        const terminoSeguro = termino
          .replace(/\\/g, '\\\\')
          .replace(/"/g, '\\"');

        query = query.or(
          `nombre.ilike."%${terminoSeguro}%",` +
          `sku.ilike."%${terminoSeguro}%",` +
          `descripcion.ilike."%${terminoSeguro}%"`
        );
      }
    }

    // 7. Ejecutar consulta
    const { data, error } = await query;

    if (error) {
      console.error('Error obteniendo productos:', error);
      throw error;
    }

    // 8. Normalizar resultados
    return (data || []).map(p => ({
      ...p,

      precio: p.precio ?? null,
      precio_base: p.precio_base ?? null,
      precio_oferta: p.precio_oferta ?? null,
      precio_anterior: p.precio_anterior ?? null,

      familia_nombre: p.familia_nombre,
      familia_imagen_url: p.familia_imagen_url
        ? convertirUrlGoogleDrive(p.familia_imagen_url)
        : null,

      material_nombre: p.material_nombre,
      acabado_nombre: p.acabado_nombre,
      borde_nombre: p.borde_nombre,
      calidad_nombre: p.calidad_nombre,
      calidad_nivel: p.calidad_nivel,

      unidad_venta_id: p.unidad_venta_id || null,
      unidad_simbolo: p.unidad_simbolo,
      unidad_nombre: p.unidad_nombre,

      unidad_largo_simbolo: p.unidad_largo_simbolo,
      unidad_ancho_simbolo: p.unidad_ancho_simbolo,
      unidad_espesor_simbolo: p.unidad_espesor_simbolo,

      unidad_largo_nombre: p.unidad_largo_nombre,
      unidad_ancho_nombre: p.unidad_ancho_nombre,
      unidad_espesor_nombre: p.unidad_espesor_nombre,

      unidad_largo_factor_cm: p.unidad_largo_factor_cm,
      unidad_ancho_factor_cm: p.unidad_ancho_factor_cm,
      unidad_espesor_factor_cm: p.unidad_espesor_factor_cm,

      dimension_formateada: p.dimension_formateada,
      dimension_completa: p.dimension_completa,

      motivo: p.linea_motivo || null,

      imagen_url: p.imagen_url
        ? convertirUrlGoogleDrive(p.imagen_url)
        : null,

      // imagen_alt es texto alternativo, no una URL.
      imagen_alt: p.imagen_alt ?? null,

      galeria_fotos: parsearGaleriaPublica(p.galeria_fotos),
      galeria_ambientadas: parsearGaleriaPublica(p.galeria_ambientadas),
      galeria_patrones: parsearGaleriaPublica(p.galeria_patrones),
      galeria_rangos: parsearGaleriaPublica(p.galeria_rangos)
    }));
  },

  async getProductoBySku(sku, linea) {
    // 1. Validar SKU
    if (typeof sku !== 'string' || !sku.trim()) {
      throw new TypeError('Debes proporcionar un SKU válido.');
    }

    const skuNormalizado = sku.trim();

    // 2. Validar línea comercial
    const LINEAS_VALIDAS = ['catalogo', 'outlet', 'saldos'];

    if (typeof linea !== 'string') {
      throw new TypeError('Debes especificar la línea comercial.');
    }

    const lineaNormalizada = linea.trim().toLowerCase();

    if (!LINEAS_VALIDAS.includes(lineaNormalizada)) {
      throw new Error(
        `Línea comercial no válida: ${lineaNormalizada}`
      );
    }

    // 3. Consultar el producto dentro de su línea comercial
    const { data, error } = await supabase
      .from('vw_productos_lineas')
      .select('*')
      .eq('sku', skuNormalizado)
      .eq('linea', lineaNormalizada)
      .maybeSingle();

    if (error) {
      console.error('Error obteniendo producto por SKU:', error);
      throw error;
    }

    // 4. Si no existe en esa línea, devolver null
    if (!data) return null;

    const p = data;

    // 5. Normalizar y devolver información
    return {
      ...p,

      precio: p.precio ?? null,
      precio_base: p.precio_base ?? null,
      precio_oferta: p.precio_oferta ?? null,
      precio_anterior: p.precio_anterior ?? null,

      familia_nombre: p.familia_nombre ?? null,
      familia_imagen_url: p.familia_imagen_url
        ? convertirUrlGoogleDrive(p.familia_imagen_url)
        : null,

      material_nombre: p.material_nombre ?? null,
      material_origen: p.material_origen ?? null,

      acabado_nombre: p.acabado_nombre ?? null,
      borde_nombre: p.borde_nombre ?? null,

      calidad_nombre: p.calidad_nombre ?? null,
      calidad_nivel: p.calidad_nivel ?? null,

      unidad_venta_id: p.unidad_venta_id ?? null,
      unidad_simbolo: p.unidad_simbolo ?? null,
      unidad_nombre: p.unidad_nombre ?? null,

      unidad_largo_simbolo: p.unidad_largo_simbolo ?? null,
      unidad_ancho_simbolo: p.unidad_ancho_simbolo ?? null,
      unidad_espesor_simbolo: p.unidad_espesor_simbolo ?? null,

      unidad_largo_nombre: p.unidad_largo_nombre ?? null,
      unidad_ancho_nombre: p.unidad_ancho_nombre ?? null,
      unidad_espesor_nombre: p.unidad_espesor_nombre ?? null,

      unidad_largo_factor_cm: p.unidad_largo_factor_cm ?? null,
      unidad_ancho_factor_cm: p.unidad_ancho_factor_cm ?? null,
      unidad_espesor_factor_cm: p.unidad_espesor_factor_cm ?? null,

      dimension_formateada: p.dimension_formateada ?? null,
      dimension_completa: p.dimension_completa ?? null,

      motivo: p.linea_motivo ?? null,

      imagen_url: p.imagen_url
        ? convertirUrlGoogleDrive(p.imagen_url)
        : null,

      // Es texto alternativo, no una dirección de imagen.
      imagen_alt: p.imagen_alt ?? null,

      galeria_fotos: parsearGaleriaPublica(p.galeria_fotos),
      galeria_ambientadas: parsearGaleriaPublica(p.galeria_ambientadas),
      galeria_patrones: parsearGaleriaPublica(p.galeria_patrones),
      galeria_rangos: parsearGaleriaPublica(p.galeria_rangos)
    };
  },

  async getProductosPorSKUs(skus) {
    if (!skus || !Array.isArray(skus) || skus.length === 0) return [];

    // 1. Productos base
    const { data: productos, error } = await supabase
      .from('productos')
      .select('*')
      .in('sku', skus);
    if (error) throw error;

    // 2. Líneas de esos productos
    const ids = (productos || []).map(p => p.id);
    let lineasPorProducto = {};
    if (ids.length > 0) {
      const { data: lineas, error: errL } = await supabase
        .from('productos_lineas')
        .select('*')
        .in('producto_id', ids);
      if (errL) throw errL;
      (lineas || []).forEach(l => {
        if (!lineasPorProducto[l.producto_id]) lineasPorProducto[l.producto_id] = [];
        lineasPorProducto[l.producto_id].push(l);
      });
    }

    // 3. Catálogos maestros
    const familiaIds  = [...new Set((productos || []).map(p => p.familia_id).filter(Boolean))];
    const materialIds = [...new Set((productos || []).map(p => p.material_id).filter(Boolean))];
    const acabadoIds  = [...new Set((productos || []).map(p => p.acabado_id).filter(Boolean))];
    const bordeIds    = [...new Set((productos || []).map(p => p.borde_id).filter(Boolean))];
    const calidadIds  = [...new Set((productos || []).map(p => p.calidad_id).filter(Boolean))];
    const unidadIds   = [...new Set([
      ...(productos || []).map(p => p.unidad_venta_id),
      ...(productos || []).map(p => p.unidad_largo_id),
      ...(productos || []).map(p => p.unidad_ancho_id),
      ...(productos || []).map(p => p.unidad_espesor_id)
    ].filter(Boolean))];

    const [familias, materiales, acabados, bordes, calidades, unidades] = await Promise.all([
      familiaIds.length  ? supabase.from('familias').select('id, nombre, imagen_url').in('id', familiaIds) : { data: [] },
      materialIds.length ? supabase.from('materiales').select('id, nombre').in('id', materialIds) : { data: [] },
      acabadoIds.length  ? supabase.from('acabados').select('id, nombre').in('id', acabadoIds) : { data: [] },
      bordeIds.length    ? supabase.from('bordes').select('id, nombre').in('id', bordeIds) : { data: [] },
      calidadIds.length  ? supabase.from('calidades').select('id, nombre, nivel').in('id', calidadIds) : { data: [] },
      unidadIds.length   ? supabase
        .from('unidades_medida')
        .select('id, simbolo, nombre, tipo, factor_a_cm')
        .in('id', unidadIds)
        : { data: [] }
    ]);

    const mapFam = new Map((familias.data   || []).map(x => [x.id, x]));
    const mapMat = new Map((materiales.data || []).map(x => [x.id, x]));
    const mapAca = new Map((acabados.data   || []).map(x => [x.id, x]));
    const mapBor = new Map((bordes.data     || []).map(x => [x.id, x]));
    const mapCal = new Map((calidades.data  || []).map(x => [x.id, x]));
    const mapUnd = new Map((unidades.data   || []).map(x => [x.id, x]));

    return (productos || []).map(p => {
      const fam = mapFam.get(p.familia_id);
      const mat = mapMat.get(p.material_id);
      const aca = mapAca.get(p.acabado_id);
      const bor = mapBor.get(p.borde_id);
      const cal = mapCal.get(p.calidad_id);
      const undVenta   = mapUnd.get(p.unidad_venta_id);
      const undLargo   = mapUnd.get(p.unidad_largo_id);
      const undAncho   = mapUnd.get(p.unidad_ancho_id);
      const undEspesor = mapUnd.get(p.unidad_espesor_id);

      const num = (v) => (v == null || isNaN(Number(v)) ? 1 : Number(v));

      return {
        ...p,
        lineas: lineasPorProducto[p.id] || [],
        familia_nombre: fam?.nombre || null,
        familia_imagen_url: fam?.imagen_url ? convertirUrlGoogleDrive(fam.imagen_url) : null,
        material_nombre: mat?.nombre || null,
        acabado_nombre: aca?.nombre || null,
        borde_nombre: bor?.nombre || null,
        calidad_nombre: cal?.nombre || null,
        calidad_nivel: cal?.nivel || null,
        unidad_simbolo: undVenta?.simbolo || null,
        unidad_nombre: undVenta?.nombre || null,
        unidad_largo_simbolo: undLargo?.simbolo || 'cm',
        unidad_ancho_simbolo: undAncho?.simbolo || 'cm',
        unidad_espesor_simbolo: undEspesor?.simbolo || 'cm',
        unidad_largo_factor_cm:   num(undLargo?.factor_a_cm),
        unidad_ancho_factor_cm:   num(undAncho?.factor_a_cm),
        unidad_espesor_factor_cm: num(undEspesor?.factor_a_cm),
        imagen_url: p.imagen_url ? convertirUrlGoogleDrive(p.imagen_url) : null,
        imagen_alt: p.imagen_alt ? convertirUrlGoogleDrive(p.imagen_alt) : null
      };
    });
  },

  async getRelacionados(sku, familiaId, limite = 4) {
    const { data, error } = await supabase
      .from('productos')
      .select(`
        *,
        familia:familias!familia_id(id, nombre, slug, icono)
      `)
      .eq('activo', true)
      .eq('familia_id', familiaId)
      .neq('sku', sku)
      .limit(limite);
    
    if (error) throw error;
    
    return (data || []).map(p => ({
      ...p,
      familia_nombre: p.familia?.nombre,
      imagen_url: p.imagen_url ? convertirUrlGoogleDrive(p.imagen_url) : null
    }));
  },

  async buscarProductos(termino) {
    const { data, error } = await supabase
      .from('productos')
      .select(`
        *,
        familia:familias!familia_id(id, nombre)
      `)
      .eq('activo', true)
      .or(`nombre.ilike.%${termino}%,sku.ilike.%${termino}%,descripcion.ilike.%${termino}%`);
    
    if (error) throw error;
    
    return (data || []).map(p => ({
      ...p,
      familia_nombre: p.familia?.nombre,
      imagen_url: p.imagen_url ? convertirUrlGoogleDrive(p.imagen_url) : null
    }));
  },

  // ---------- LEADS (formulario de cotización pública) ----------
  
  async crearLead(datos) {
      if (!datos || typeof datos !== 'object') {
        throw new TypeError('Datos de consulta no válidos.');
      }

      // 1. Validación mínima en el cliente (la validación real está en el servidor)
      const nombre = String(datos.nombre ?? '').trim();
      const telefono = String(datos.telefono ?? '').trim();

      if (nombre.length < 2) {
        throw new Error('El nombre es obligatorio (mínimo 2 caracteres)');
      }
      if (telefono.replace(/\D/g, '').length < 9) {
        throw new Error('El teléfono es obligatorio (mínimo 9 dígitos)');
      }

      // 2. Origen = línea comercial de la página (catalogo | outlet | saldos)
      const origenSolicitado = String(datos.origen || datos.linea || 'catalogo').trim().toLowerCase();
      const origen = LEAD_LINEAS_VALIDAS.includes(origenSolicitado) ? origenSolicitado : 'catalogo';

      // 3. Productos (opcional)
      const productos = Array.isArray(datos.productos)
        ? datos.productos.slice(0, LEAD_MAX_PRODUCTOS).map((p) => ({
            producto_id: p?.producto_id || null,
            producto_nombre: p?.producto_nombre || 'Producto sin nombre',
            producto_sku: p?.producto_sku || null,
            cantidad: Number.parseFloat(p?.cantidad) || 1,
            unidad_venta_id: p?.unidad_venta_id || null,
            unidad_simbolo: p?.unidad_simbolo || 'und'
          }))
        : [];

      // 4. Clave de idempotencia: un reintento no crea un segundo lead
      const idempotencyKey = LEAD_UUID_REGEX.test(String(datos.idempotency_key || ''))
        ? datos.idempotency_key
        : generarUuidLead();

      // 5. Una sola llamada atómica al servidor.
      //    La IP, el vendedor, la referencia y el rate limit los resuelve la base de datos.
      const { data, error } = await supabase.rpc('crear_lead', {
        p_nombre: nombre,
        p_apellido: datos.apellido ? String(datos.apellido).trim() : null,
        p_telefono: telefono,
        p_mensaje: datos.mensaje ? String(datos.mensaje).trim() : null,
        p_origen: origen,
        p_visitor_id: datos.visitor_id || null,
        p_productos: productos,
        p_idempotency_key: idempotencyKey,
        p_consentimiento: typeof datos.consentimiento === 'boolean' ? datos.consentimiento : null
      });

      if (error) {
        console.warn('[crearLead]', error.code || 'error');
        throw errorCrearLead(error);
      }
      if (!data) {
        throw errorCrearLead(null);
      }

      return {
        id: data.id,
        referencia: data.referencia ?? null,   // null si no hay referencia real
        nombre: data.nombre,
        apellido: data.apellido ?? null,
        telefono: data.telefono,
        origen_codigo: data.origen_codigo,
        origen_nombre: data.origen_nombre,
        productos_count: data.productos_count ?? 0,
        vendedor_id: data.vendedor_id ?? null,
        vendedor_nombre: data.vendedor_nombre ?? null,
        creado_en: data.creado_en,
        // fusionado: el mensaje se sumó a una consulta anterior (mismo asesor)
        // duplicado: el envío ya estaba registrado (reintento o doble clic)
        // Con el SQL actual solo llega `duplicado`; `fusionado` queda en false
        // hasta que crear_lead.sql incorpore la fusión por teléfono.
        fusionado: !!data.fusionado,
        duplicado: !!data.duplicado
      };
    }

};

// Helper para parsear galerías
function parsearGaleriaPublica(valor) {
  if (!valor) return [];
  let arr = valor;
  if (typeof valor === 'string') {
    try {
      arr = JSON.parse(valor);
    } catch (e) {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  return arr.map(url => convertirUrlGoogleDrive(url)).filter(Boolean);
}

// ============================================================
// LINEAS CONFIG API
// ============================================================
export const LineasConfigAPI = {
  /**
   * Obtener la configuración de una línea
   * @param {String} linea - 'catalogo' | 'outlet' | 'saldos'
   */
  async get(linea) {
    const { data, error } = await supabase
      .from('lineas_config')
      .select('*')
      .eq('linea', linea)
      .maybeSingle();

    if (error) throw error;
    return data;
  },

  /**
   * Obtener todas las configuraciones activas
   */
  async getAll() {
    const { data, error } = await supabase
      .from('lineas_config')
      .select('*')
      .eq('activo', true);

    if (error) throw error;
    return data || [];
  },

  /**
   * Actualizar la configuración de una línea (para admin)
   */
  async set(linea, cambios) {
    const { error } = await supabase
      .from('lineas_config')
      .update({
        ...cambios,
        actualizado_en: new Date().toISOString()
      })
      .eq('linea', linea);

    if (error) throw error;
    return true;
  }
};

// ============================================================
// PRODUCTOS CRUD API (para el panel de ventas)
// ============================================================
export const ProductosCRUDAPI = {
  /**
   * Listar productos con filtros y paginación server-side
   */
  async listar(opciones = {}) {
    try {
      const {
        pagina = 1,
        porPagina = 25,
        ordenarPor = 'nombre',
        orden = 'asc',
        buscar = null,
        familia_id = null,
        material_id = null,
        linea = null,
        activo = null,
        destacado = null,
        contar = true
      } = opciones;

      let query = supabase
        .from('productos')
        .select(`
          *,
          familia:familias!familia_id(id, nombre, slug),
          material:materiales!material_id(id, nombre),
          acabado:acabados!acabado_id(id, nombre),
          borde:bordes!borde_id(id, nombre),
          calidad:calidades!calidad_id(id, nombre, nivel),
          unidad:unidades_medida!unidad_venta_id(id, codigo, nombre, simbolo, tipo)
        `, { count: contar ? 'exact' : null });

      if (buscar) {
        query = query.or(`nombre.ilike.%${buscar}%,sku.ilike.%${buscar}%`);
      }
      if (familia_id) query = query.eq('familia_id', familia_id);
      if (material_id) query = query.eq('material_id', material_id);
      if (activo !== null) query = query.eq('activo', activo);
      if (destacado !== null) query = query.eq('destacado', destacado);

      // Filtro por línea: productos que están en esa línea
      if (linea) {
        const { data: lineasIds } = await supabase
          .from('productos_lineas')
          .select('producto_id')
          .eq('linea', linea)
          .eq('activo', true);
        const ids = (lineasIds || []).map(l => l.producto_id);
        if (ids.length === 0) {
          return { datos: [], total: 0, pagina, porPagina };
        }
        query = query.in('id', ids);
      }

      query = query.order(ordenarPor, { ascending: orden === 'asc' });

      const desde = (pagina - 1) * porPagina;
      const hasta = desde + porPagina - 1;
      query = query.range(desde, hasta);

      const { data, error, count } = await query;
      if (error) throw error;

      // Cargar líneas de todos los productos devueltos
      const ids = (data || []).map(p => p.id);
      let lineasPorProducto = {};
      if (ids.length > 0) {
        const { data: lineas } = await supabase
          .from('productos_lineas')
          .select('*')
          .in('producto_id', ids);
        (lineas || []).forEach(l => {
          if (!lineasPorProducto[l.producto_id]) lineasPorProducto[l.producto_id] = [];
          lineasPorProducto[l.producto_id].push(l);
        });
      }

      const datos = (data || []).map(p => ({
        ...p,
        lineas: lineasPorProducto[p.id] || []
      }));

      return { datos, total: count || 0, pagina, porPagina };
    } catch (error) {
      console.error('Error listando productos:', error);
      throw error;
    }
  },

  /**
   * Obtener un producto por ID con sus líneas
   */
  async obtener(id) {
    try {
      const { data, error } = await supabase
        .from('productos')
        .select(`
          *,
          familia:familias!familia_id(id, nombre, slug),
          material:materiales!material_id(id, nombre),
          acabado:acabados!acabado_id(id, nombre),
          borde:bordes!borde_id(id, nombre),
          calidad:calidades!calidad_id(id, nombre, nivel),
          unidad:unidades_medida!unidad_venta_id(id, codigo, nombre, simbolo, tipo)
        `)
        .eq('id', id)
        .maybeSingle();

      if (error) throw error;
      if (!data) return null;

      const { data: lineas } = await supabase
        .from('productos_lineas')
        .select('*')
        .eq('producto_id', id);

      return { ...data, lineas: lineas || [] };
    } catch (error) {
      console.error('Error obteniendo producto:', error);
      throw error;
    }
  },

  /**
   * Crear un producto con sus líneas
   */
  async crear(datos, lineas = []) {
    try {
      // Normalizar arrays de galería
      const payload = {
        sku: datos.sku?.trim(),
        nombre: datos.nombre?.trim(),
        descripcion: datos.descripcion?.trim() || null,
        modelo: datos.modelo?.trim() || null,
        familia_id: datos.familia_id || null,
        material_id: datos.material_id || null,
        acabado_id: datos.acabado_id || null,
        borde_id: datos.borde_id || null,
        calidad_id: datos.calidad_id || null,
        largo: datos.largo ? Number(datos.largo) : null,
        unidad_largo_id: datos.unidad_largo_id || null,
        ancho: datos.ancho ? Number(datos.ancho) : null,
        unidad_ancho_id: datos.unidad_ancho_id || null,
        espesor: datos.espesor ? Number(datos.espesor) : null,
        unidad_espesor_id: datos.unidad_espesor_id || null,
        precio: datos.precio != null && Number(datos.precio) > 0 ? Number(datos.precio) : null,
        moneda: datos.moneda || 'PEN',
        unidad_venta_id: datos.unidad_venta_id || null,
        destacado: !!datos.destacado,
        motivo: datos.motivo?.trim() || null,
        proveedor_id: datos.proveedor_id || null,
        imagen_url: datos.imagen_url?.trim() || null,
        imagen_alt: datos.imagen_alt?.trim() || null,
        activo: datos.activo !== false,
        es_piedra_natural: datos.es_piedra_natural !== false,
        mostrar_caracteristicas: datos.mostrar_caracteristicas !== false,
        mostrar_variabilidad: !!datos.mostrar_variabilidad,
        galeria_fotos: Array.isArray(datos.galeria_fotos) ? datos.galeria_fotos : [],
        galeria_ambientadas: Array.isArray(datos.galeria_ambientadas) ? datos.galeria_ambientadas : [],
        galeria_patrones: Array.isArray(datos.galeria_patrones) ? datos.galeria_patrones : [],
        galeria_rangos: Array.isArray(datos.galeria_rangos) ? datos.galeria_rangos : [],
        especificaciones_tecnicas: datos.especificaciones_tecnicas || null,
        origen: datos.origen?.trim() || null
      };

      const { data: prod, error } = await supabase
        .from('productos')
        .insert([payload])
        .select()
        .single();

      if (error) throw error;

      // Insertar líneas
      if (lineas.length > 0) {
        await LineasAPI.actualizar(prod.id, lineas);
      }

      return prod;
    } catch (error) {
      console.error('Error creando producto:', error);
      throw error;
    }
  },

  /**
   * Actualizar un producto y sus líneas
   */
  async actualizar(id, datos, lineas = null) {
    try {
      const payload = {
        sku: datos.sku?.trim(),
        nombre: datos.nombre?.trim(),
        descripcion: datos.descripcion?.trim() || null,
        modelo: datos.modelo?.trim() || null,
        familia_id: datos.familia_id || null,
        material_id: datos.material_id || null,
        acabado_id: datos.acabado_id || null,
        borde_id: datos.borde_id || null,
        calidad_id: datos.calidad_id || null,
        largo: datos.largo ? Number(datos.largo) : null,
        unidad_largo_id: datos.unidad_largo_id || null,
        ancho: datos.ancho ? Number(datos.ancho) : null,
        unidad_ancho_id: datos.unidad_ancho_id || null,
        espesor: datos.espesor ? Number(datos.espesor) : null,
        unidad_espesor_id: datos.unidad_espesor_id || null,
        precio: datos.precio != null && Number(datos.precio) > 0 ? Number(datos.precio) : null,
        moneda: datos.moneda || 'PEN',
        unidad_venta_id: datos.unidad_venta_id || null,
        destacado: !!datos.destacado,
        motivo: datos.motivo?.trim() || null,
        proveedor_id: datos.proveedor_id || null,
        imagen_url: datos.imagen_url?.trim() || null,
        imagen_alt: datos.imagen_alt?.trim() || null,
        activo: datos.activo !== false,
        es_piedra_natural: datos.es_piedra_natural !== false,
        mostrar_caracteristicas: datos.mostrar_caracteristicas !== false,
        mostrar_variabilidad: !!datos.mostrar_variabilidad,
        galeria_fotos: Array.isArray(datos.galeria_fotos) ? datos.galeria_fotos : [],
        galeria_ambientadas: Array.isArray(datos.galeria_ambientadas) ? datos.galeria_ambientadas : [],
        galeria_patrones: Array.isArray(datos.galeria_patrones) ? datos.galeria_patrones : [],
        galeria_rangos: Array.isArray(datos.galeria_rangos) ? datos.galeria_rangos : [],
        especificaciones_tecnicas: datos.especificaciones_tecnicas || null,
        origen: datos.origen?.trim() || null,
        actualizado_en: new Date().toISOString()
      };

      const { data, error } = await supabase
        .from('productos')
        .update(payload)
        .eq('id', id)
        .select()
        .maybeSingle();

      if (error) throw error;

      // Actualizar líneas si se pasaron
      if (lineas !== null) {
        await LineasAPI.actualizar(id, lineas);
      }

      return data;
    } catch (error) {
      console.error('Error actualizando producto:', error);
      throw error;
    }
  },

  /**
   * Eliminar un producto (y sus líneas en cascada)
   */
  async eliminar(id) {
    try {
      const { error } = await supabase
        .from('productos')
        .delete()
        .eq('id', id);

      if (error) throw error;
      return true;
    } catch (error) {
      console.error('Error eliminando producto:', error);
      throw error;
    }
  },

  /**
   * Cargar todos los catálogos maestros (familias, materiales, etc.)
   */
  async cargarCatalogos() {
    try {
      const [familias, materiales, acabados, bordes, calidades, unidades] = await Promise.all([
        supabase.from('familias').select('id, nombre, slug').eq('activo', true).order('orden', { nullsFirst: false }).order('nombre'),
        supabase.from('materiales').select('id, nombre, origen').eq('activo', true).order('nombre'),
        supabase.from('acabados').select('id, nombre').eq('activo', true).order('nombre'),
        supabase.from('bordes').select('id, nombre').eq('activo', true).order('nombre'),
        supabase.from('calidades').select('id, nombre, nivel').eq('activo', true).order('nombre'),
        supabase.from('unidades_medida').select('id, codigo, nombre, simbolo, tipo').order('nombre')
      ]);

      return {
        familias: familias.data || [],
        materiales: materiales.data || [],
        acabados: acabados.data || [],
        bordes: bordes.data || [],
        calidades: calidades.data || [],
        unidades: unidades.data || []
      };
    } catch (error) {
      console.error('Error cargando catálogos:', error);
      throw error;
    }
  }
};

// ============================================================
// LINEAS API - Gestionar líneas de un producto
// ============================================================
export const LineasAPI = {
  /**
   * Obtener todas las líneas de un producto
   */
  async porProducto(productoId) {
    const { data, error } = await supabase
      .from('productos_lineas')
      .select('*')
      .eq('producto_id', productoId);
    if (error) throw error;
    return data || [];
  },

  async actualizar(productoId, lineas) {
      const { error: delError } = await supabase
          .from('productos_lineas')
          .delete()
          .eq('producto_id', productoId);
      if (delError) throw delError;

      if (!lineas || lineas.length === 0) return [];

      const { data, error } = await supabase
          .from('productos_lineas')
          .insert(lineas.map(l => ({
              producto_id: productoId,
              linea: l.linea,
              activo: l.activo !== false,
              precio_oferta: l.precio_oferta != null ? Number(l.precio_oferta) : null,
              stock: l.stock != null ? Number(l.stock) : null,             // ← NUEVO
              stock_minimo: l.stock_minimo != null ? Number(l.stock_minimo) : null,  // ← NUEVO
              motivo: l.motivo || null
          })))
          .select();
      if (error) throw error;
      return data;
  }

};

// ============================================================
// DASHBOARD VENTAS API - KPIs por rol
// ============================================================
export const DashboardVentasAPI = {
  /**
   * KPIs del asesor: solo sus leads
   */
  async kpisAsesor(vendedorId) {
    if (!vendedorId) {
      return { total: 0, nuevos: 0, contactados: 0, convertidos: 0, tasa: 0 };
    }

    const { data, error } = await supabase
      .from('leads')
      .select('estado, proximo_contacto')
      .eq('vendedor_id', vendedorId);

    if (error) throw error;

    const rows = data || [];
    const total = rows.length;
    const nuevos = rows.filter(l => l.estado === 'Nuevo').length;
    const contactados = rows.filter(l => l.estado === 'Contactado').length;
    const convertidos = rows.filter(l => l.estado === 'Convertido').length;
    const tasa = total > 0 ? Math.round((convertidos / total) * 100) : 0;
    const hoy = new Date().toISOString().slice(0, 10);
    const seguimientoHoy = rows.filter(l => l.proximo_contacto === hoy).length;

    return { total, nuevos, contactados, convertidos, tasa, seguimientoHoy };
  },

  /**
   * Productos destacados (para el dashboard del admin).
   */
  async productosDestacados(limite = 4) {
    const { data, error } = await supabase
      .from('productos')
      .select('id, sku, nombre, precio, imagen_url')
      .eq('activo', true)
      .eq('destacado', true)
      .order('nombre')
      .limit(limite);
    if (error) throw error;
    return data || [];
  },

  /**
   * KPIs del jefe: todos los leads
   */
  async kpisJefe() {
    const { data, error } = await supabase
      .from('leads')
      .select(`
        id, estado, vendedor_id, fecha,
        vendedor:vw_vendedores!vendedor_id(id, nombre_completo)
      `);

    if (error) throw error;

    const rows = data || [];
    const total = rows.length;
    const sinAsignar = rows.filter(l => !l.vendedor_id).length;
    const nuevos = rows.filter(l => l.estado === 'Nuevo').length;
    const convertidos = rows.filter(l => l.estado === 'Convertido').length;
    const tasa = total > 0 ? Math.round((convertidos / total) * 100) : 0;

    const hace7dias = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const hace3dias = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const nuevosEstaSemana = rows.filter(l => l.estado === 'Nuevo' && l.fecha >= hace7dias).length;
    const convertidosSemana = rows.filter(l => l.estado === 'Convertido' && l.fecha >= hace7dias).length;
    const sinContactar3d = rows.filter(l =>
      (!l.estado || l.estado === 'Nuevo' || l.estado === 'Contactado') &&
      l.fecha && l.fecha < hace3dias
    ).length;

    // Top vendedores (por convertidos)
    const porVendedor = {};
    rows.forEach(l => {
      if (!l.vendedor_id) return;
      const nombre = l.vendedor?.nombre_completo || 'Sin nombre';
      if (!porVendedor[l.vendedor_id]) {
        porVendedor[l.vendedor_id] = { nombre, asignados: 0, convertidos: 0 };
      }
      porVendedor[l.vendedor_id].asignados++;
      if (l.estado === 'Convertido') porVendedor[l.vendedor_id].convertidos++;
    });
    const topVendedores = Object.values(porVendedor)
      .sort((a, b) => b.convertidos - a.convertidos || b.asignados - a.asignados)
      .slice(0, 5);

    return {
      total,
      sinAsignar,
      nuevos,
      convertidos,
      tasa,
      nuevosEstaSemana,
      convertidosSemana,
      sinContactar3d,
      topVendedores
    };
  },

  /**
   * KPIs del admin: leads + usuarios + productos
   */
  async kpisAdmin() {
  // Consultas en paralelo
  const [leadsRes, usuariosRes, productosRes, lineasRes] = await Promise.all([
    supabase.from('leads').select('estado'),
    supabase.from('usuarios').select('id', { count: 'exact', head: true }).eq('activo', true),
    supabase.from('productos').select('id, destacado', { count: 'exact' }).eq('activo', true),
    supabase.from('productos_lineas').select('linea').eq('activo', true)
  ]);

  if (leadsRes.error) throw leadsRes.error;
  if (usuariosRes.error) throw usuariosRes.error;
  if (productosRes.error) throw productosRes.error;
  if (lineasRes.error) throw lineasRes.error;

  const leads = leadsRes.data || [];
  const totalLeads = leads.length;
  const convertidos = leads.filter(l => l.estado === 'Convertido').length;
  const tasa = totalLeads > 0 ? Math.round((convertidos / totalLeads) * 100) : 0;

  const productos = productosRes.data || [];
  const totalProductos = productos.length;
  const destacados = productos.filter(p => p.destacado === true).length;

  const porLinea = { catalogo: 0, outlet: 0, saldos: 0 };
  (lineasRes.data || []).forEach(l => {
    if (porLinea[l.linea] !== undefined) porLinea[l.linea]++;
  });

  return {
    totalLeads,
    convertidos,
    tasa,
    usuariosActivos: usuariosRes.count || 0,
    productosActivos: totalProductos,
    productosDestacados: destacados,
    productosCatalogo: porLinea.catalogo,
    productosOutlet: porLinea.outlet,
    productosSaldos: porLinea.saldos
  };
},

  /**
   * KPIs de marketing: leads por origen + productos por línea
   */
  async kpisMarketing() {
    const [leadsRes, lineasRes, productosRes] = await Promise.all([
      supabase.from('leads').select('origen_id, origen:origenes!origen_id(id, nombre, codigo)'),
      supabase.from('productos_lineas').select('linea').eq('activo', true),
      supabase.from('productos').select('id, destacado', { count: 'exact' }).eq('activo', true)
    ]);

    if (leadsRes.error) throw leadsRes.error;
    if (lineasRes.error) throw lineasRes.error;
    if (productosRes.error) throw productosRes.error;

    // Agrupar leads por origen
    const porOrigen = {};
    (leadsRes.data || []).forEach(l => {
      const nombre = l.origen?.nombre || 'Sin origen';
      porOrigen[nombre] = (porOrigen[nombre] || 0) + 1;
    });
    const leadsPorOrigen = Object.entries(porOrigen)
      .map(([nombre, cantidad]) => ({ nombre, cantidad }))
      .sort((a, b) => b.cantidad - a.cantidad);

    // Contar productos por línea
    const porLinea = { catalogo: 0, outlet: 0, saldos: 0 };
    (lineasRes.data || []).forEach(l => {
      if (porLinea[l.linea] !== undefined) porLinea[l.linea]++;
    });

    const productos = productosRes.data || [];
    const destacados = productos.filter(p => p.destacado === true).length;

    return {
      leadsPorOrigen,
      productosCatalogo: porLinea.catalogo,
      productosOutlet: porLinea.outlet,
      productosSaldos: porLinea.saldos,
      productosDestacados: destacados
    };
  },

  /**
   * KPIs de gerencia: leads totales + tasa + top vendedores + por estado
   */
  async kpisGerencia() {
    const { data, error } = await supabase
      .from('leads')
      .select(`
        id, estado, fecha, vendedor_id,
        vendedor:vw_vendedores!vendedor_id(id, nombre_completo)
      `);

    if (error) throw error;

    const rows = data || [];
    const total = rows.length;
    const convertidos = rows.filter(l => l.estado === 'Convertido').length;
    const descartados = rows.filter(l => l.estado === 'Descartado').length;
    const tasa = total > 0 ? Math.round((convertidos / total) * 100) : 0;

    // Rango de fechas
    const ahora = new Date();
    const inicioMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1).toISOString().slice(0, 10);
    const inicioMesAnterior = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1).toISOString().slice(0, 10);
    const finMesAnterior = new Date(ahora.getFullYear(), ahora.getMonth(), 0).toISOString().slice(0, 10);

    const leadsMesActual = rows.filter(l => l.fecha >= inicioMes);
    const leadsMesAnterior = rows.filter(l => l.fecha >= inicioMesAnterior && l.fecha <= finMesAnterior);

    const convertidosMes = leadsMesActual.filter(l => l.estado === 'Convertido').length;
    const tasaMes = leadsMesActual.length > 0 ? Math.round((convertidosMes / leadsMesActual.length) * 100) : 0;

    // Evolución mensual (últimos 6 meses)
    const evolucion = [];
    for (let i = 5; i >= 0; i--) {
      const inicio = new Date(ahora.getFullYear(), ahora.getMonth() - i, 1).toISOString().slice(0, 10);
      const fin = new Date(ahora.getFullYear(), ahora.getMonth() - i + 1, 0).toISOString().slice(0, 10);
      const leadsMes = rows.filter(l => l.fecha >= inicio && l.fecha <= fin);
      const convMes = leadsMes.filter(l => l.estado === 'Convertido').length;
      const fecha = new Date(ahora.getFullYear(), ahora.getMonth() - i, 1);
      const mesLabel = fecha.toLocaleDateString('es-PE', { month: 'short' });
      evolucion.push({
        mes: mesLabel,
        leads: leadsMes.length,
        convertidos: convMes,
        tasa: leadsMes.length > 0 ? Math.round((convMes / leadsMes.length) * 100) : 0
      });
    }

    // Top vendedores (por convertidos)
    const porVendedor = {};
    rows.forEach(l => {
      if (!l.vendedor_id) return;
      const nombre = l.vendedor?.nombre_completo || 'Sin nombre';
      if (!porVendedor[l.vendedor_id]) {
        porVendedor[l.vendedor_id] = { nombre, asignados: 0, convertidos: 0 };
      }
      porVendedor[l.vendedor_id].asignados++;
      if (l.estado === 'Convertido') porVendedor[l.vendedor_id].convertidos++;
    });
    const topVendedores = Object.values(porVendedor)
      .sort((a, b) => b.convertidos - a.convertidos || b.asignados - a.asignados)
      .slice(0, 5);

    // Leads por estado
    const estados = ['Nuevo', 'Contactado', 'Calificado', 'Convertido', 'Descartado'];
    const porEstado = estados.map(e => ({
      estado: e,
      cantidad: rows.filter(l => l.estado === e).length
    }));

    return {
      total,
      convertidos,
      descartados,
      tasa,
      leadsMesActual: leadsMesActual.length,
      leadsMesAnterior: leadsMesAnterior.length,
      convertidosMes,
      tasaMes,
      evolucion,
      topVendedores,
      porEstado
    };
  }
,

  /**
   * Leads recientes (últimos N)
   * @param {string|null} vendedorId - Si es null, devuelve todos
   * @param {number} limite
   */
  async leadsRecientes(vendedorId = null, limite = 5) {
    let query = supabase
      .from('leads')
      .select(`
        id, nombre, empresa, estado, fecha, vendedor_id,
        vendedor:vw_vendedores!vendedor_id(nombre_completo)
      `)
      .order('fecha', { ascending: false })
      .limit(limite);

    if (vendedorId) query = query.eq('vendedor_id', vendedorId);

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  async leadsSinAsignar(limite = 5) {
    const { data, error } = await supabase
      .from('leads')
      .select(`
        id, nombre, empresa, telefono, estado, fecha,
        origen:origenes!origen_id(nombre)
      `)
      .is('vendedor_id', null)
      .order('fecha', { ascending: false })
      .limit(limite);
    if (error) throw error;
    return data || [];
  },

/**
 * Leads con seguimiento pendiente hoy para un vendedor.
 */
  async leadsSeguimientoHoy(vendedorId) {
    if (!vendedorId) return [];
    const hoy = new Date().toISOString().slice(0, 10);
    const { data, error } = await supabase
      .from('leads')
      .select('id, nombre, empresa, telefono, estado, proximo_contacto')
      .eq('vendedor_id', vendedorId)
      .eq('proximo_contacto', hoy)
      .order('estado');
    if (error) throw error;
    return data || [];
  }  
};

// ============================================================
// NOTAS API - Notas por lead
// ============================================================
export const NotasAPI = {
  async listar(leadId) {
    const { data, error } = await supabase
      .from('leads_notas')
      .select(`
        id, contenido, creado_en,
        autor:usuarios!autor_id(
          id,
          persona:persona_id(nombre, apellido)
        )
      `)
      .eq('lead_id', leadId)
      .order('creado_en', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  async crear(leadId, contenido, autorId) {
    const { data, error } = await supabase
      .from('leads_notas')
      .insert([{
        lead_id: leadId,
        contenido: contenido.trim(),
        autor_id: autorId
      }])
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async eliminar(id) {
    const { error } = await supabase
      .from('leads_notas')
      .delete()
      .eq('id', id);
    if (error) throw error;
    return true;
  }
};

// ============================================================
// LEADS SEARCH API - Búsqueda rápida para Ctrl+K
// ============================================================
export const LeadsSearchAPI = {
  /**
   * Búsqueda global por nombre, empresa, email, teléfono.
   * Si vendedorId, filtra a los leads de ese vendedor.
   */
  async buscar(termino, vendedorId = null, limite = 10) {
    if (!termino || termino.trim().length < 2) return [];
    const q = termino.trim();
    let query = supabase
      .from('leads')
      .select('id, nombre, empresa, email, telefono, estado, fecha')
      .or(`nombre.ilike.%${q}%,empresa.ilike.%${q}%,email.ilike.%${q}%,telefono.ilike.%${q}%`)
      .order('fecha', { ascending: false })
      .limit(limite);

    if (vendedorId) query = query.eq('vendedor_id', vendedorId);

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }
};

// ============================================================
// LEADS COUNT API - Contadores para filtros rápidos y sidebar
// ============================================================
export const LeadsCountAPI = {
  /**
   * Devuelve los contadores para los filtros rápidos del asesor
   */
  async contadoresAsesor(vendedorId) {
    if (!vendedorId) return { nuevos: 0, sinContactar: 0, seguimientoHoy: 0, cerradosSemana: 0, descartados: 0 };

    const hoy = new Date().toISOString().slice(0, 10);
    const hace7dias = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const { data, error } = await supabase
      .from('leads')
      .select('estado, proximo_contacto, fecha')
      .eq('vendedor_id', vendedorId);

    if (error) throw error;

    const rows = data || [];
    return {
      nuevos: rows.filter(l => l.estado === 'Nuevo').length,
      sinContactar: rows.filter(l => l.estado === 'Nuevo' || l.estado === 'Contactado').length,
      seguimientoHoy: rows.filter(l => l.proximo_contacto === hoy).length,
      cerradosSemana: rows.filter(l => l.estado === 'Convertido' && l.fecha >= hace7dias).length,
      descartados: rows.filter(l => l.estado === 'Descartado').length
    };
  },

  /**
   * Contadores para jefe/admin/gerencia (todos los leads)
   */
  async contadoresEquipo() {
    const hoy = new Date().toISOString().slice(0, 10);
    const hace7dias = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const hace3dias = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const { data, error } = await supabase
      .from('leads')
      .select('estado, vendedor_id, fecha, proximo_contacto');

    if (error) throw error;

    const rows = data || [];
    return {
      total: rows.length,
      nuevos: rows.filter(l => l.estado === 'Nuevo').length,
      sinAsignar: rows.filter(l => !l.vendedor_id).length,
      nuevosEstaSemana: rows.filter(l => l.estado === 'Nuevo' && l.fecha >= hace7dias).length,
      sinContactar3d: rows.filter(l =>
        (!l.estado || l.estado === 'Nuevo') && l.fecha && l.fecha < hace3dias
      ).length,
      cerradosSemana: rows.filter(l => l.estado === 'Convertido' && l.fecha >= hace7dias).length,
      seguimientoHoy: rows.filter(l => l.proximo_contacto === hoy).length,
      descartados: rows.filter(l => l.estado === 'Descartado').length
    };
  }  

};

// ============================================================
// USUARIOS API (solo admin)
// ============================================================
export const UsuariosAPI = {
  /**
   * Listar todos los usuarios con su persona y rol.
   */
  async listar() {
    const { data, error } = await supabase
      .from('usuarios')
      .select(`
        id, activo, ultimo_acceso, creado_en,
        rol:roles!rol_id(id, codigo, nombre),
        persona:persona_id(id, nombre, apellido, email, telefono)
      `)
      .order('creado_en', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  /**
   * Actualizar un usuario (rol, activo, datos de persona).
   */
  async actualizar(id, datos) {
    const { data, error } = await supabase
      .from('usuarios')
      .update({
        rol_id: datos.rol_id || null,
        activo: datos.activo !== false
      })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw error;
    return data;
  },

  /**
   * Listar todos los roles disponibles.
   */
  async listarRoles() {
    const { data, error } = await supabase
      .from('roles')
      .select('id, codigo, nombre, descripcion')
      .eq('activo', true)
      .order('nombre');
    if (error) throw error;
    return data || [];
  }
};

// ============================================================
// CATALOGO MARKETING API
// Gestión de qué productos aparecen en cada línea pública.
// ============================================================
export const CatalogoMarketingAPI = {
  /**
   * Lista los productos de una línea (catalogo/outlet/saldos) con su info.
   * @param {string} linea - 'catalogo' | 'outlet' | 'saldos'
   * @param {string} buscar - Búsqueda por SKU o nombre
   */
  async listarPorLinea(linea, buscar = null) {
    // 1. Si hay búsqueda, primero buscar productos por SKU/nombre
    let productoIdsFiltrados = null;
    
    if (buscar) {
      const { data: productos, error: prodError } = await supabase
        .from('productos')
        .select('id')
        .or(`sku.ilike.%${buscar}%,nombre.ilike.%${buscar}%`);
      
      if (prodError) throw prodError;
      
      productoIdsFiltrados = (productos || []).map(p => p.id);
      
      // Si no hay productos que coincidan, devolver vacío
      if (productoIdsFiltrados.length === 0) return [];
    }

    // 2. Query principal de productos_lineas
    let query = supabase
      .from('productos_lineas')
      .select(`
        producto_id,
        linea,
        activo,
        precio_oferta,
        orden,
        motivo,
        producto:productos!producto_id(
          id, sku, nombre, precio, moneda, imagen_url, activo, destacado,
          familia:familias!familia_id(nombre)
        )
      `)
      .eq('linea', linea)
      .order('orden', { ascending: true, nullsFirst: false });

    // 3. Si hay IDs filtrados, aplicar el filtro
    if (productoIdsFiltrados !== null) {
      query = query.in('producto_id', productoIdsFiltrados);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  /**
   * Lista los productos que NO están en una línea (para poder añadirlos).
   */
  async listarDisponiblesParaLinea(linea, buscar = null, limite = 20) {
    // Primero, obtener los IDs que ya están en la línea
    const { data: existentes } = await supabase
      .from('productos_lineas')
      .select('producto_id')
      .eq('linea', linea);

    const idsExistentes = (existentes || []).map(e => e.producto_id);

    let query = supabase
      .from('productos')
      .select('id, sku, nombre, precio, moneda, imagen_url, activo')
      .eq('activo', true)
      .order('nombre')
      .limit(limite);

    if (idsExistentes.length > 0) {
      query = query.not('id', 'in', `(${idsExistentes.join(',')})`);
    }

    if (buscar) {
      query = query.or(`sku.ilike.%${buscar}%,nombre.ilike.%${buscar}%`);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  /**
   * Añadir un producto a una línea.
   */
  async agregarALinea(productoId, linea, precioOferta = null) {
    const { data, error } = await supabase
      .from('productos_lineas')
      .insert([{
        producto_id: productoId,
        linea,
        activo: true,
        precio_oferta: precioOferta ? Number(precioOferta) : null
      }])
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  /**
   * Actualizar un producto de una línea (activo, precio oferta, orden).
   */
  async actualizarEnLinea(productoId, linea, cambios) {
    const payload = {};
    if (cambios.activo !== undefined) payload.activo = cambios.activo;
    if (cambios.precio_oferta !== undefined) {
      payload.precio_oferta = cambios.precio_oferta ? Number(cambios.precio_oferta) : null;
    }
    if (cambios.orden !== undefined) payload.orden = cambios.orden;

    const { data, error } = await supabase
      .from('productos_lineas')
      .update(payload)
      .eq('producto_id', productoId)
      .eq('linea', linea)
      .select()
      .maybeSingle();
    if (error) throw error;
    return data;
  },

  /**
   * Quitar un producto de una línea.
   */
  async quitarDeLinea(productoId, linea) {
    const { error } = await supabase
      .from('productos_lineas')
      .delete()
      .eq('producto_id', productoId)
      .eq('linea', linea);
    if (error) throw error;
    return true;
  },

  /**
   * Contadores por línea (para las pestañas).
   */
  async contadores() {
    const { data, error } = await supabase
      .from('productos_lineas')
      .select('linea, activo');
    if (error) throw error;

    const res = { catalogo: 0, outlet: 0, saldos: 0 };
    (data || []).forEach(l => {
      if (res[l.linea] !== undefined && l.activo !== false) res[l.linea]++;
    });
    return res;
  }
};

// ============================================================
// REPORTES API (admin/jefe/gerencia)
// ============================================================
export const ReportesAPI = {
  /**
   * Datos para el reporte: leads por mes, por estado, top vendedores.
   * @param {string} desde - Fecha ISO (YYYY-MM-DD) o null
   * @param {string} hasta - Fecha ISO (YYYY-MM-DD) o null
   */
  async obtenerDatos(desde = null, hasta = null) {
    let query = supabase
      .from('leads')
      .select(`
        id, estado, fecha, vendedor_id,
        vendedor:vw_vendedores!vendedor_id(id, nombre_completo)
      `);

    if (desde) query = query.gte('fecha', desde);
    if (hasta) query = query.lte('fecha', hasta);

    const { data, error } = await query;
    if (error) throw error;

    const rows = data || [];

    // 1. Evolución mensual (últimos 6 meses dentro del rango)
    const ahora = new Date();
    const evolucion = [];
    for (let i = 5; i >= 0; i--) {
      const fecha = new Date(ahora.getFullYear(), ahora.getMonth() - i, 1);
      const inicioMes = fecha.toISOString().slice(0, 10);
      const finMes = new Date(ahora.getFullYear(), ahora.getMonth() - i + 1, 0).toISOString().slice(0, 10);

      const leadsMes = rows.filter(l => l.fecha >= inicioMes && l.fecha <= finMes);
      const convMes = leadsMes.filter(l => l.estado === 'Convertido').length;
      const mesLabel = fecha.toLocaleDateString('es-PE', { month: 'short', year: '2-digit' });

      evolucion.push({
        mes: mesLabel,
        leads: leadsMes.length,
        convertidos: convMes
      });
    }

    // 2. Distribución por estado
    const estados = ['Nuevo', 'Contactado', 'Calificado', 'Convertido', 'Descartado'];
    const porEstado = estados.map(e => ({
      estado: e,
      cantidad: rows.filter(l => l.estado === e).length
    }));

    // 3. Top vendedores
    const porVendedor = {};
    rows.forEach(l => {
      if (!l.vendedor_id) return;
      const nombre = l.vendedor?.nombre_completo || 'Sin nombre';
      if (!porVendedor[l.vendedor_id]) {
        porVendedor[l.vendedor_id] = { nombre, asignados: 0, convertidos: 0 };
      }
      porVendedor[l.vendedor_id].asignados++;
      if (l.estado === 'Convertido') porVendedor[l.vendedor_id].convertidos++;
    });
    const topVendedores = Object.values(porVendedor)
      .sort((a, b) => b.convertidos - a.convertidos)
      .slice(0, 5);

    // 4. Totales
    const total = rows.length;
    const convertidos = rows.filter(l => l.estado === 'Convertido').length;
    const tasa = total > 0 ? Math.round((convertidos / total) * 100) : 0;

    return {
      total,
      convertidos,
      tasa,
      evolucion,
      porEstado,
      topVendedores,
      rows // para exportar
    };
  }
};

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
                   'referrer, utm_source, utm_medium, utm_campaign, fuente, fuente_tipo, dispositivo, primera_visita';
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


export const TrackingConfigAPI = {
  async obtener() {
    const { data, error } = await supabase
      .from('tracking_config')
      .select('activo, activo_eventos, actualizado_en')
      .eq('id', 1)
      .maybeSingle();
    if (error) throw error;
    return data;
  },

  async actualizar(opciones = {}) {
    const payload = { actualizado_en: new Date().toISOString() };
    if (opciones.activo !== undefined) payload.activo = opciones.activo;
    if (opciones.activo_eventos !== undefined) payload.activo_eventos = opciones.activo_eventos;

    const { data, error } = await supabase
      .from('tracking_config')
      .update(payload)
      .eq('id', 1)
      .select()
      .maybeSingle();
    if (error) throw error;
    return data;
  }
};