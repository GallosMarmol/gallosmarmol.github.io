// shared/js/auth.js
// Capa de autenticación: sesión, roles y permisos.
//
// IMPORTANTE (seguridad): todo lo que hace este archivo en el navegador es
// solo para la interfaz. El control de acceso real debe estar en la base de
// datos (RLS), leyendo el rol desde la tabla `usuarios`/`roles`, nunca desde
// `user_metadata` (el usuario puede editarlo).

import { supabase } from './supabase-client.js';

// ============================================================
// CONFIGURACIÓN
// ============================================================
const LOGIN_URL = '/auth/login.html';
const CACHE_TTL = 30_000;

// Códigos de error de Supabase que indican que la sesión ya no es válida
const CODIGOS_SESION_INVALIDA = new Set([
  'session_not_found',
  'session_expired',
  'user_not_found',
  'bad_jwt',
  'refresh_token_not_found',
  'refresh_token_already_used'
]);

const RUTAS_DASHBOARD = {
  admin:     '/ventas/admin/dashboard.html',
  gerencia:  '/ventas/gerencia/dashboard.html',
  jefe:      '/ventas/jefe/dashboard.html',
  asesor:    '/ventas/asesor/dashboard.html',
  marketing: '/ventas/marketing/dashboard.html',
  cliente:   '/familia/index.html'
};

// ============================================================
// ESTADO INTERNO
// ============================================================
let _cacheUsuario = null;
let _cacheTs = 0;
let _pendiente = null;       // promesa en curso (evita consultas duplicadas)
let _generacion = 0;         // invalida cargas en vuelo si hubo logout
let _cerrandoSesion = false; // distingue un cierre propio de uno externo
let _listenersListos = false;

function _limpiarCache() {
  _cacheUsuario = null;
  _cacheTs = 0;
  _generacion++;
}

function _enPaginaAuth() {
  return typeof window !== 'undefined' && window.location.pathname.startsWith('/auth/');
}

/** Redirige al login. Si `volver` es true, recuerda la página actual. */
function _irALogin({ motivo = null, volver = false } = {}) {
  if (typeof window === 'undefined') return;
  const url = new URL(LOGIN_URL, window.location.origin);
  if (motivo) url.searchParams.set('motivo', motivo);
  if (volver && !_enPaginaAuth()) {
    url.searchParams.set('redirect', window.location.pathname + window.location.search);
  }
  window.location.replace(url.pathname + url.search);
}

/** signOut iniciado por esta misma página (no debe tratarse como expiración). */
async function _signOutPropio() {
  _cerrandoSesion = true;
  try {
    await supabase.auth.signOut();
  } catch (e) {
    console.warn('[auth] signOut:', e?.message || e);
  } finally {
    setTimeout(() => { _cerrandoSesion = false; }, 500);
  }
}

function _esErrorDeSesion(error) {
  if (!error) return false;
  return (
    error.status === 401 ||
    error.status === 403 ||
    error.name === 'AuthSessionMissingError' ||
    CODIGOS_SESION_INVALIDA.has(error.code)
  );
}

// ============================================================
// CARGA DEL USUARIO (perfil, rol, permisos)
// ============================================================
async function _cargarUsuario() {
  const generacion = _generacion;
  Auth.motivoRechazo = null;

  // 1. Sesión local
  const { data: { session } = {}, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    console.warn('[auth] getSession:', sessionError.message);
    Auth.motivoRechazo = 'error';
    return null;
  }
  if (!session) {
    _limpiarCache();
    return null;
  }

  // 2. Validar la sesión contra el servidor (getSession solo lee el almacenamiento local).
  //    Los errores de red no cierran la sesión: solo los de sesión inválida.
  const { error: validacionError } = await supabase.auth.getUser();
  if (_esErrorDeSesion(validacionError)) {
    await _signOutPropio();
    _limpiarCache();
    return null;
  }

  // 3. Usuario + rol + persona
  const { data: usuario, error: userError } = await supabase
    .from('usuarios')
    .select(`
      id,
      activo,
      persona_id,
      rol:roles!rol_id(id, codigo, nombre),
      persona:persona_id(id, nombre, apellido, email, telefono)
    `)
    .eq('auth_id', session.user.id)
    .maybeSingle();

  if (userError) {
    console.warn('[auth] usuarios:', userError.message);
    Auth.motivoRechazo = 'error';
    return null;
  }
  if (!usuario) {
    Auth.motivoRechazo = 'sin_perfil';
    return null;
  }

  // 4. Cuenta activa
  if (usuario.activo === false) {
    Auth.motivoRechazo = 'inactivo';
    await _signOutPropio();
    _limpiarCache();
    return null;
  }

  // 5. Rol asignado
  if (!usuario.rol?.id || !usuario.rol?.codigo) {
    Auth.motivoRechazo = 'sin_rol';
    return null;
  }

  // 6. Permisos del rol y vendedor asociado, en paralelo
  const [permisosRes, vendedorRes] = await Promise.all([
    supabase
      .from('roles_permisos')
      .select('permiso:permisos!permiso_id(codigo)')
      .eq('rol_id', usuario.rol.id),
    usuario.persona_id
      ? supabase
          .from('vw_vendedores')
          .select('id')
          .eq('persona_id', usuario.persona_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null })
  ]);

  const permisosOk = !permisosRes.error;
  if (!permisosOk) {
    console.warn('[auth] permisos:', permisosRes.error.message);
  }

  const permisos = (permisosRes.data || [])
    .map((p) => p.permiso?.codigo)
    .filter(Boolean);

  if (vendedorRes.error) {
    console.warn('[auth] vendedor:', vendedorRes.error.message);
  }
  const vendedorId = vendedorRes.data?.id || null;

  const resultado = {
    user: session.user,
    perfil: {
      id: usuario.id,
      nombre: usuario.persona?.nombre || 'Usuario',
      apellido: usuario.persona?.apellido || '',
      email: usuario.persona?.email || session.user.email,
      telefono: usuario.persona?.telefono || '',
      rol: usuario.rol.codigo,
      rol_nombre: usuario.rol.nombre,
      persona_id: usuario.persona_id,
      vendedor_id: vendedorId
    },
    permisos
  };

  // Solo se cachea si no hubo logout durante la carga y los permisos cargaron bien
  if (generacion === _generacion && permisosOk) {
    _cacheUsuario = resultado;
    _cacheTs = Date.now();
  }

  return resultado;
}

// ============================================================
// API PÚBLICA
// ============================================================
export const Auth = {

  /**
   * Motivo por el que getUsuarioActual() devolvió null:
   * 'inactivo' | 'sin_perfil' | 'sin_rol' | 'error' | null
   */
  motivoRechazo: null,

  /**
   * Inicia sesión con correo y contraseña.
   * Lanza el error de Supabase si las credenciales no son válidas.
   */
  async login(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    _limpiarCache(); // por si había caché de otro usuario
    return data.user;
  },

  /**
   * Cierra sesión y, por defecto, redirige al login.
   */
  async logout({ redirect = true } = {}) {
    await _signOutPropio();
    _limpiarCache();

    if (redirect) {
      // replace() no añade al historial: "atrás" no vuelve a la página protegida
      window.location.replace(LOGIN_URL);
    }
  },

  /**
   * Obtiene el usuario actual con su perfil y permisos.
   * Varias llamadas simultáneas comparten una sola carga.
   * @param {boolean} force  Ignora la caché.
   * @returns {Promise<{user, perfil, permisos}|null>}
   */
  async getUsuarioActual(force = false) {
    if (!force && _cacheUsuario && Date.now() - _cacheTs < CACHE_TTL) {
      return _cacheUsuario;
    }
    if (_pendiente) return _pendiente;

    _pendiente = _cargarUsuario().finally(() => { _pendiente = null; });
    return _pendiente;
  },

  /**
   * Verifica si el usuario tiene un permiso específico.
   * (Solo para la interfaz: la seguridad real está en RLS.)
   */
  async tienePermiso(codigo) {
    const usuario = await Auth.getUsuarioActual();
    if (!usuario) return false;
    if (usuario.perfil.rol === 'admin') return true;
    return usuario.permisos.includes(codigo);
  },

  /**
   * Verifica si el usuario tiene alguno de los roles indicados.
   * @param {string|string[]} codigos
   */
  async tieneRol(codigos) {
    const usuario = await Auth.getUsuarioActual();
    if (!usuario) return false;
    const lista = Array.isArray(codigos) ? codigos : [codigos];
    return lista.includes(usuario.perfil.rol);
  },

  /**
   * Guardia para páginas protegidas. Llamarla al inicio de cada página:
   *
   *   const usuario = await Auth.requerirAcceso({ roles: ['admin', 'gerencia'] });
   *   if (!usuario) return;
   *
   * - Sin sesión: redirige al login recordando la página actual.
   * - Sin el rol o permiso requerido: redirige al dashboard del propio usuario.
   * @returns {Promise<{user, perfil, permisos}|null>}
   */
  async requerirAcceso({ roles = null, permiso = null } = {}) {
    const usuario = await Auth.getUsuarioActual();

    if (!usuario) {
      _irALogin({ volver: true });
      return null;
    }

    const rolOk = !roles || (Array.isArray(roles) ? roles : [roles]).includes(usuario.perfil.rol);
    const permisoOk = !permiso || (await Auth.tienePermiso(permiso));

    if (rolOk && permisoOk) return usuario;

    const destino = Auth.getDashboardUrl(usuario.perfil.rol);
    if (destino && destino !== window.location.pathname) {
      window.location.replace(destino);
    }
    return null;
  },

  /**
   * Devuelve la URL del dashboard según el rol, o null si el rol es desconocido.
   */
  getDashboardUrl(rol) {
    return RUTAS_DASHBOARD[rol] || null;
  }
};

// ============================================================
// SINCRONIZACIÓN DE SESIÓN (entre pestañas y por expiración)
// ============================================================
function _registrarListeners() {
  if (_listenersListos || typeof window === 'undefined') return;
  _listenersListos = true;

  // Importante: este callback no debe hacer llamadas a supabase (puede bloquear).
  supabase.auth.onAuthStateChange((evento, session) => {
    if (evento === 'SIGNED_OUT') {
      _limpiarCache();
      // Cierre hecho en otra pestaña o sesión expirada: volver al login
      if (!_cerrandoSesion && !_enPaginaAuth()) {
        _irALogin({ motivo: 'expirada', volver: true });
      }
      return;
    }

    // Otro usuario inició sesión en otra pestaña
    if (_cacheUsuario && session?.user?.id && session.user.id !== _cacheUsuario.user?.id) {
      _limpiarCache();
    }
  });

  // Protección contra "atrás" del navegador (bfcache):
  // si la página se restaura desde caché sin sesión, vuelve al login.
  window.addEventListener('pageshow', async (e) => {
    if (!e.persisted || _enPaginaAuth()) return;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) window.location.replace(LOGIN_URL);
    } catch {
      /* sin conexión: se deja la página como está */
    }
  });
}

_registrarListeners();
