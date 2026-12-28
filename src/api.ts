// PRIORIDAD 1: si existe VITE_API_URL (configurada en Cloudflare Pages / .env
// para produccion), se usa esa -- apunta directo al backend real en Railway.
// PRIORIDAD 2 (respaldo, solo para pruebas locales en la misma red sin esa
// variable configurada): se usa el mismo host con el que se abrio la app,
// cambiando el puerto al 3000 del backend local.
export const API_URL =
  (import.meta.env as any).VITE_API_URL || `${window.location.protocol}//${window.location.hostname}:3000/api`;

// ---------- MANEJO DE SESION ----------
// El backend ahora exige un token en cada llamada (Authorization: Bearer <token>).
// Se guarda en localStorage (no solo en memoria) porque en iOS, cuando la
// PWA pasa a segundo plano (cambias de app/ventana), el sistema mata el
// proceso agresivamente para liberar memoria -- al volver, el JS arranca
// de cero y una variable en memoria se pierde, pidiendo iniciar sesion de
// nuevo aunque el token siga siendo valido en el servidor. localStorage
// sobrevive a eso. App.tsx valida este token guardado contra /auth/me al
// arrancar (obtenerSesionActual), en vez de confiar en el ciegamente.
const TOKEN_STORAGE_KEY = 'pos_token';

let tokenActual: string | null = localStorage.getItem(TOKEN_STORAGE_KEY);

export function guardarToken(token: string) {
  tokenActual = token;
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function limpiarToken() {
  tokenActual = null;
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

export function hayTokenGuardado(): boolean {
  return !!tokenActual;
}

export function headerAuth(): Record<string, string> {
  return tokenActual ? { Authorization: `Bearer ${tokenActual}` } : {};
}

// ---------- EL CAMINO UNICO AL SERVIDOR ----------
// Todas las llamadas al servidor pasan por fetchServidor (en este archivo,
// "fetch" es fetchServidor). Aqui se resuelve en un solo lugar:
//  - Sin internet: un mensaje claro en español. El error NO trae status
//    ni code, que es como App.tsx y offline.ts reconocen una falla de red
//    para guardar la venta en el celular.
//  - Sesion vencida (401 con sesion abierta): se borra el token y se avisa
//    a App.tsx para regresar al login.
// Los errores del servidor se lanzan con errorDelServidor: conservan el
// mensaje (error), el motivo (code) y el status que mando el servidor.

export const MENSAJE_SIN_CONEXION = 'Sin conexión a internet. Revisa la señal e intenta de nuevo.';
export const MENSAJE_SESION_EXPIRADA = 'Tu sesión expiró, vuelve a entrar.';

let avisarSesionExpirada: (() => void) | null = null;

/** App.tsx registra aqui que hacer cuando la sesion vence (regresar al login). */
export function alExpirarLaSesion(accion: () => void) {
  avisarSesionExpirada = accion;
}

let avisarConexion: ((hayConexion: boolean) => void) | null = null;

/**
 * App.tsx registra aqui el aviso de "sin conexion" de arriba: se prende
 * cuando una llamada no llega al servidor y se apaga cuando otra si llega.
 * Asi todas las pantallas avisan, aunque su propio mensaje sea otro.
 */
export function alCambiarLaConexion(accion: (hayConexion: boolean) => void) {
  avisarConexion = accion;
}

export async function fetchServidor(url: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await window.fetch(url, init);
  } catch {
    avisarConexion?.(false);
    // .error tambien: las pantallas muestran err.error cuando existe.
    const error = Object.assign(new Error(MENSAJE_SIN_CONEXION), { sinConexion: true, error: MENSAJE_SIN_CONEXION });
    throw error;
  }
  avisarConexion?.(true);
  // Las rutas publicas de entrada (PIN y Face ID) contestan 401 cuando los
  // datos no sirven: eso es un intento fallido, no una sesion vencida.
  const rutaEntrada = String(url);
  const esLogin =
    rutaEntrada.endsWith('/auth/login') ||
    rutaEntrada.endsWith('/auth/faceid/entrar') ||
    rutaEntrada.endsWith('/auth/faceid/entrar/opciones');
  if (res.status === 401 && tokenActual && !esLogin) {
    limpiarToken();
    avisarSesionExpirada?.();
  }
  return res;
}

const fetch = fetchServidor;
import { conAutorizacion } from './autorizacion';
import { establecerZonaHoraria, hoyISO } from './zonaHoraria';

export type ErrorServidor = Error & { status: number; code?: string; error?: string; [extra: string]: unknown };

/** Error con el mensaje, motivo (code) y status que mando el servidor. */
export function errorDelServidor(status: number, data: any, mensajePorDefecto: string): ErrorServidor {
  return Object.assign(new Error(data?.error || mensajePorDefecto), data, { status }) as ErrorServidor;
}

async function manejarRespuesta(res: Response) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw errorDelServidor(res.status, data, 'Error del servidor');
  }
  return data;
}

// ---------- AUTENTICACION ----------

export interface Permisos {
  puedeVerCostos: boolean;
  puedeRegistrarCompras: boolean;
  puedeVerUtilidad: boolean;
  puedeVerCarteraGeneral: boolean;
  puedeVerGastosTodos: boolean;
  puedeAutorizar: boolean;
  puedeRegistrarPagos: boolean;
}

export interface UsuarioSesion {
  id: string;
  nombre: string;
  telefono: string;
  rolBase: string;
  permisos: Permisos | null;
}

export async function login(telefono: string, pin: string): Promise<{ token: string; usuario: UsuarioSesion; zonaHoraria?: string }> {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ telefono, pin }),
  });
  const data = await manejarRespuesta(res);
  guardarToken(data.token);
  // Zona horaria de la sucursal: toda la app muestra y calcula fechas con ella.
  establecerZonaHoraria(data.zonaHoraria);
  return data;
}

// ---------- FACE ID (PASSKEYS) ----------
// El servidor da las "opciones" de WebAuthn y el celular las firma con el
// rostro o la huella. Las pantallas no llaman esto directo: usan faceId.ts.
// "opciones" y "respuesta" son JSON de WebAuthn que solo entiende la libreria.

export interface DispositivoFaceId {
  id: string;
  dispositivo: string;
  creadaEn: string;
  ultimoUsoEn: string | null;
}

/** Pide el reto para entrar con Face ID (publica: aun no hay sesion). */
export async function faceIdOpcionesEntrar(): Promise<any> {
  const res = await fetch(`${API_URL}/auth/faceid/entrar/opciones`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  return manejarRespuesta(res);
}

/** Termina la entrada con Face ID: misma respuesta y mismo manejo de sesion que login. */
export async function faceIdEntrar(respuesta: unknown): Promise<{ token: string; usuario: UsuarioSesion; zonaHoraria?: string }> {
  const res = await fetch(`${API_URL}/auth/faceid/entrar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ respuesta }),
  });
  const data = await manejarRespuesta(res);
  guardarToken(data.token);
  establecerZonaHoraria(data.zonaHoraria);
  return data;
}

export async function listarFaceId(): Promise<DispositivoFaceId[]> {
  const res = await fetch(`${API_URL}/auth/faceid`, { headers: headerAuth() });
  return manejarRespuesta(res);
}

/** Pide el reto para activar Face ID; el PIN confirma que es el dueño quien lo activa. */
export async function faceIdOpcionesActivar(pin: string): Promise<any> {
  const res = await fetch(`${API_URL}/auth/faceid/activar/opciones`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ pin }),
  });
  return manejarRespuesta(res);
}

export async function faceIdActivar(respuesta: unknown, dispositivo: string): Promise<DispositivoFaceId> {
  const res = await fetch(`${API_URL}/auth/faceid/activar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ respuesta, dispositivo }),
  });
  return manejarRespuesta(res);
}

export async function quitarFaceId(id: string): Promise<void> {
  const res = await fetch(`${API_URL}/auth/faceid/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: headerAuth(),
  });
  if (!res.ok) await manejarRespuesta(res); // el 204 no trae cuerpo
}

export async function logout() {
  try {
    await fetch(`${API_URL}/auth/logout`, {
      method: 'POST',
      headers: headerAuth(),
    });
  } finally {
    limpiarToken();
  }
}

/**
 * Valida el token guardado en localStorage contra el servidor y regresa
 * el usuario con sus permisos ACTUALES (por si cambiaron desde el ultimo
 * login). Si el token ya no es valido (sesion expirada, token borrado a
 * mano en el servidor, etc.), limpia el token guardado y lanza -- quien
 * llame debe mostrar el login normal en ese caso.
 */
export async function obtenerSesionActual(): Promise<UsuarioSesion> {
  const res = await fetch(`${API_URL}/auth/me`, { headers: headerAuth() });
  if (!res.ok) {
    limpiarToken();
    throw new Error('Sesion invalida o expirada');
  }
  const data: { usuario: UsuarioSesion; zonaHoraria?: string } = await res.json();
  establecerZonaHoraria(data.zonaHoraria);
  return data.usuario;
}

// ---------- CATALOGO ----------

export interface VarianteCatalogo {
  id: string;
  producto: string;
  marca: string;
  categoria: string | null;
  precioVenta: number;
  stockMinimo: number;
  stockDisponible: number;
  // No viene si el usuario no tiene permiso de ver costos: en ese caso
  // el aviso de "precio bajo costo" se le pregunta al servidor.
  costoLoteMasViejo?: number | null;
  pocoStock: boolean;
}

export async function obtenerCatalogo(): Promise<VarianteCatalogo[]> {
  const res = await fetch(`${API_URL}/catalogo`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el catalogo');
  }
  return res.json();
}

export interface VarianteBusqueda {
  id: string;
  marca: string;
  producto: { id: string; nombre: string };
}

export async function buscarVariantes(query: string): Promise<VarianteBusqueda[]> {
  if (query.length < 2) return [];
  const res = await fetch(`${API_URL}/catalogo/buscar?q=${encodeURIComponent(query)}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo buscar productos');
  }
  return res.json();
}

export async function crearVarianteRapida(
  nombreProducto: string,
  marca: string,
  precioVenta: number
): Promise<VarianteBusqueda> {
  const res = await fetch(`${API_URL}/catalogo/variantes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ nombreProducto, marca, precioVenta }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo crear la variante');
  }
  return res.json();
}

export interface Producto {
  id: string;
  nombre: string;
}

export async function buscarProductos(query: string): Promise<Producto[]> {
  if (query.length < 2) return [];
  const res = await fetch(`${API_URL}/catalogo/productos?q=${encodeURIComponent(query)}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo buscar productos');
  }
  return res.json();
}

export interface VarianteExistente {
  id: string;
  marca: string;
  precioVenta: string;
}

export async function obtenerVariantesDeProducto(productoId: string): Promise<VarianteExistente[]> {
  const res = await fetch(`${API_URL}/catalogo/productos/${productoId}/variantes`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron obtener las variantes');
  }
  return res.json();
}

// ---------- GESTION DE PRODUCTOS (pantalla Productos) ----------

export interface LoteStockGestion {
  cantidadDisponible: number;
  costoUnitario: number;
  fechaIngreso: string;
}

export interface ProductoGestion {
  id: string;
  producto: string;
  productoId: string;
  marca: string;
  categoria: string | null;
  precioVenta: number;
  lotes: LoteStockGestion[];
  stockMinimo: number;
  stockDisponible: number;
  pocoStock: boolean;
}

export async function obtenerProductosGestion(): Promise<ProductoGestion[]> {
  const res = await fetch(`${API_URL}/catalogo/gestion`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar los productos');
  }
  return res.json();
}

export async function actualizarProducto(id: string, nombre: string): Promise<{ id: string; nombre: string }> {
  const res = await fetch(`${API_URL}/catalogo/productos/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ nombre }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export async function actualizarMarcaVariante(id: string, marca: string): Promise<{ id: string; marca: string }> {
  const res = await fetch(`${API_URL}/catalogo/variantes/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ marca }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export interface MovimientoVariante {
  tipo: 'entrada' | 'salida' | 'merma' | 'correccion_positiva' | 'correccion_negativa';
  id: string;
  fecha: string;
  cantidad: number;
  valor: number;
  referencia: string;
  navegarA?: { tipo: 'compra' | 'venta'; id: string };
}

export async function obtenerHistorialVariante(varianteId: string): Promise<MovimientoVariante[]> {
  const res = await fetch(`${API_URL}/catalogo/variantes/${varianteId}/historial`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el historial del producto');
  }
  return res.json();
}

// ---------- CLIENTES ----------

export interface Cliente {
  id: string;
  nombre: string;
  telefono: string;
}

export async function buscarClientes(query: string): Promise<Cliente[]> {
  if (query.length < 2) return [];
  const res = await fetch(`${API_URL}/clientes?q=${encodeURIComponent(query)}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo buscar clientes');
  }
  return res.json();
}

export async function obtenerSaldoAFavor(clienteId: string): Promise<number> {
  const res = await fetch(`${API_URL}/clientes/${clienteId}/saldo-a-favor`, { headers: headerAuth() });
  if (!res.ok) return 0;
  const data = await res.json().catch(() => ({ disponible: 0 }));
  return Number(data.disponible ?? 0);
}

// Como llego el cliente. Solo los de "anuncio" se le reportan a Meta como
// cliente potencial (ver pos-backend metaCapi.service.ts).
export const ORIGENES_CLIENTE = [
  { valor: 'anuncio', etiqueta: 'Anuncio (Facebook / Instagram)' },
  { valor: 'vendedor', etiqueta: 'Lo consiguió un vendedor' },
  { valor: 'recomendacion', etiqueta: 'Recomendación' },
  { valor: 'ya_cliente', etiqueta: 'Ya era cliente' },
  { valor: 'pagina_web', etiqueta: 'Página web' },
  { valor: 'otro', etiqueta: 'Otro' },
] as const;

export const TIPOS_CLIENTE = [
  { valor: 'recurrente', etiqueta: 'Recurrente' },
  { valor: 'ocasional', etiqueta: 'Ocasional' },
  { valor: 'cerrado', etiqueta: 'Cerró su negocio' },
] as const;

export async function crearClienteRapido(nombre: string, telefono: string, origen?: string): Promise<Cliente> {
  const res = await fetch(`${API_URL}/clientes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ nombre, telefono, origen }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo crear el cliente');
  }
  return res.json();
}

export interface DireccionCampos {
  calle: string | null;
  colonia: string | null;
  ciudad: string | null;
  estado: string | null;
  codigoPostal: string | null;
}

export interface ClienteConSaldo extends DireccionCampos {
  id: string;
  nombre: string;
  nombreContacto: string | null;
  telefono: string;
  origen?: string | null;
  // recurrente | ocasional | cerrado; null = sin clasificar.
  tipo?: string | null;
  // Adonde se le entrega la mercancia -- si esta vacia, se asume que es
  // la misma que la de arriba (algunos clientes reciben en su negocio).
  calleEntrega: string | null;
  coloniaEntrega: string | null;
  ciudadEntrega: string | null;
  estadoEntrega: string | null;
  codigoPostalEntrega: string | null;
  // Link al perfil/pin en Google Maps (o un Plus Code) -- texto libre.
  googleMapsUrl: string | null;
  notas: string | null;
  permiteVentaCredito: boolean;
  saldoInicial: number;
  saldoTotal: number;
  diasLlamada?: number[];
  // Compro algo (con al menos un producto, no cancelada) en los ultimos
  // 30 dias -- no cuenta la carga inicial de saldo heredado.
  ultimaCompra: string | null;
  activo: boolean;
}

export async function obtenerClientesConSaldo(filtro: 'todos' | 'conDeuda' | 'sinDeuda'): Promise<ClienteConSaldo[]> {
  const res = await fetch(`${API_URL}/clientes/todos?filtro=${filtro}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar los clientes');
  }
  return res.json();
}

export async function obtenerClienteDetalle(id: string): Promise<ClienteConSaldo> {
  const res = await fetch(`${API_URL}/clientes/${id}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el cliente');
  }
  return res.json();
}

export interface NotaCliente {
  id: string;
  texto: string;
  creadoEn: string;
  autorId: string;
  autorNombre: string;
}

export async function obtenerBitacoraCliente(clienteId: string): Promise<NotaCliente[]> {
  const res = await fetch(`${API_URL}/clientes/${clienteId}/notas`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar las notas');
  }
  return res.json();
}

export async function agregarNotaBitacora(clienteId: string, texto: string): Promise<NotaCliente> {
  const res = await fetch(`${API_URL}/clientes/${clienteId}/notas`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ texto }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo guardar la nota');
  }
  return res.json();
}

export async function eliminarNotaBitacora(notaId: string): Promise<void> {
  const res = await fetch(`${API_URL}/clientes/notas/${notaId}`, { method: 'DELETE', headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo borrar la nota');
  }
}

export async function actualizarDiasLlamadaCliente(id: string, dias: number[]): Promise<number[]> {
  const res = await fetch(`${API_URL}/clientes/${id}/dias-llamada`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ dias }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron guardar los días de llamada');
  }
  const data = await res.json();
  return data.diasLlamada;
}

export interface LlamadaHoy {
  id: string;
  nombre: string;
  telefono: string;
  notasCliente: string | null;
  hecha: boolean;
  notas: string;
  hizoPedido: boolean;
}

export async function obtenerLlamadasDeHoy(): Promise<LlamadaHoy[]> {
  const res = await fetch(`${API_URL}/clientes/llamadas/hoy`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar las llamadas de hoy');
  }
  return res.json();
}

export async function actualizarLlamadaCliente(
  id: string,
  datos: { hecha?: boolean; notas?: string; hizoPedido?: boolean }
): Promise<void> {
  const res = await fetch(`${API_URL}/clientes/${id}/llamadas/hoy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(datos),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo registrar la llamada');
  }
}

export interface Pendiente {
  id: string;
  concepto: string;
  fecha: string;
  hecho: boolean;
  notas: string | null;
  cliente: { id: string; nombre: string; telefono: string } | null;
  registradoPor: { nombre: string };
  creadoEn: string;
}

export async function obtenerPendientes(incluirHechos = false): Promise<Pendiente[]> {
  const res = await fetch(`${API_URL}/pendientes?incluirHechos=${incluirHechos}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar los pendientes');
  }
  return res.json();
}

export async function obtenerPendientesDeHoy(): Promise<Pendiente[]> {
  const hoy = hoyISO();
  const res = await fetch(`${API_URL}/pendientes/hoy?fecha=${hoy}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar los pendientes de hoy');
  }
  return res.json();
}

export async function crearPendiente(datos: { concepto: string; fecha: string; notas?: string; clienteId?: string }): Promise<Pendiente> {
  const res = await fetch(`${API_URL}/pendientes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(datos),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo crear el pendiente');
  }
  return res.json();
}

export async function actualizarPendiente(
  id: string,
  datos: { hecho?: boolean; concepto?: string; fecha?: string; notas?: string; clienteId?: string | null }
): Promise<void> {
  const res = await fetch(`${API_URL}/pendientes/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(datos),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo actualizar el pendiente');
  }
}

export async function eliminarPendiente(id: string): Promise<void> {
  const res = await fetch(`${API_URL}/pendientes/${id}`, { method: 'DELETE', headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo eliminar el pendiente');
  }
}

export interface DireccionInput {
  calle?: string;
  colonia?: string;
  ciudad?: string;
  estado?: string;
  codigoPostal?: string;
  calleEntrega?: string;
  coloniaEntrega?: string;
  ciudadEntrega?: string;
  estadoEntrega?: string;
  codigoPostalEntrega?: string;
  googleMapsUrl?: string;
  notas?: string;
}

export async function crearClienteCompleto(
  datos: { nombre: string; telefono: string; nombreContacto?: string; origen?: string } & DireccionInput
): Promise<Cliente> {
  const res = await fetch(`${API_URL}/clientes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(datos),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo crear el cliente');
  }
  return res.json();
}

export async function importarClientes(nombres: string[]): Promise<{ creados: number }> {
  const res = await fetch(`${API_URL}/clientes/importar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ nombres }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron importar los clientes');
  }
  return res.json();
}

export async function cargarSaldosIniciales(
  filas: { nombre: string; saldo: number }[],
  fecha?: string
): Promise<{ actualizados: string[]; noEncontrados: string[] }> {
  const res = await fetch(`${API_URL}/clientes/saldos-iniciales`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ filas, fecha }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar los saldos iniciales');
  }
  return res.json();
}

export async function migrarSaldoInicialANotas(fecha?: string): Promise<{ migrados: string[] }> {
  const res = await fetch(`${API_URL}/clientes/migrar-saldo-inicial`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ fecha }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo migrar el saldo inicial');
  }
  return res.json();
}

export async function cargarFacturasIniciales(
  filas: { proveedor: string; telefono?: string; factura: string; importe: number }[],
  fecha?: string
): Promise<{ creadas: number }> {
  const res = await fetch(`${API_URL}/admin/cargar-facturas-iniciales`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ filas, fecha }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar las facturas iniciales');
  }
  return res.json();
}

export async function actualizarCliente(
  id: string,
  datos: {
    nombre?: string;
    nombreContacto?: string;
    telefono?: string;
    origen?: string;
    tipo?: string | null;
    permiteVentaCredito?: boolean;
  } & DireccionInput
): Promise<ClienteConSaldo> {
  const res = await fetch(`${API_URL}/clientes/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(datos),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo actualizar el cliente');
  }
  return res.json();
}

// Solo administradores. Si el cliente tiene ventas, cotizaciones o saldo
// inicial de cartera, el backend rechaza con 409 y code TIENE_INFORMACION_LIGADA.
export async function eliminarCliente(id: string): Promise<void> {
  const res = await fetch(`${API_URL}/clientes/${id}`, {
    method: 'DELETE',
    headers: headerAuth(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'Error del servidor');
  }
}

export interface ItemVentaCliente {
  producto: string;
  productoId: string;
  marca: string;
  cantidad: number;
  precioUnitario: number;
}

export interface VentaDeCliente {
  id: string;
  folio: number;
  fecha: string;
  total: number;
  saldoPendiente: number;
  esCredito: boolean;
  estadoPago: string;
  items: ItemVentaCliente[];
}

export async function obtenerVentasDeCliente(clienteId: string): Promise<VentaDeCliente[]> {
  const res = await fetch(`${API_URL}/clientes/${clienteId}/ventas`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar las transacciones del cliente');
  }
  return res.json();
}

export interface MovimientoCliente {
  tipo: 'venta' | 'abono';
  id: string;
  folio: number;
  fecha: string;
  monto: number;
  cancelado?: boolean;
  metodoPago?: string;
  tieneFoto?: boolean;
}

export async function obtenerMovimientosDeCliente(
  clienteId: string
): Promise<{ saldoTotal: number; movimientos: MovimientoCliente[] }> {
  const res = await fetch(`${API_URL}/clientes/${clienteId}/movimientos`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar los movimientos del cliente');
  }
  return res.json();
}

export interface ItemVentaDetalle {
  // id y varianteId faltan en respuestas de un servidor anterior.
  id?: string;
  varianteId?: string;
  producto: string;
  marca: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

// Una correccion de captura (cambio de producto o costo de un renglon).
export interface Correccion {
  fecha: string;
  hizo: string;
  autorizo: string;
  productoAntes: string | null;
  productoDespues: string | null;
  costoAntes: number | null;
  costoDespues: number | null;
  cantidad: number | null;
}

async function postCorreccion(url: string, body: unknown) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

// Cambia el producto y/o el costo por kg de un renglon de compra.
export function corregirRenglonCompra(
  compraId: string,
  loteId: string,
  cambios: { varianteId?: string; costoUnitario?: number }
) {
  return conAutorizacion((autorizacion) =>
    postCorreccion(`${API_URL}/compras/${compraId}/renglones/${loteId}/corregir`, { ...cambios, autorizacion })
  );
}

// Cambia el producto de un renglon de una nota (precio y total no cambian).
export function corregirRenglonVenta(
  ventaId: string,
  itemId: string,
  varianteId: string
) {
  return conAutorizacion((autorizacion) =>
    postCorreccion(`${API_URL}/ventas/${ventaId}/renglones/${itemId}/corregir`, { varianteId, autorizacion })
  );
}

export interface VentaDetalle {
  id: string;
  folio: number;
  fecha: string;
  total: number;
  // Servicio a domicilio (ya incluido en total). Puede faltar en
  // respuestas de un servidor anterior a este campo.
  cargoDomicilio?: number;
  saldoPendiente: number;
  esCredito: boolean;
  estadoPago: string;
  cancelada: boolean;
  canceladaEn: string | null;
  cliente: { id: string; nombre: string; telefono: string };
  vendedor: { id: string; nombre: string };
  metodosPago: string[];
  pagos: { metodoPago: string; monto: number }[];
  items: ItemVentaDetalle[];
  correcciones?: Correccion[];
}

export async function obtenerDetalleVenta(ventaId: string): Promise<VentaDetalle> {
  const res = await fetch(`${API_URL}/ventas/${ventaId}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el detalle de la venta');
  }
  return res.json();
}

export interface ItemUtilidadVenta {
  producto: string;
  marca: string;
  cantidad: number;
  precioUnitario: number;
  costoUnitario: number;
  utilidad: number;
}

export interface UtilidadVenta {
  utilidadDevengada: number;
  utilidadCobrada: number;
  items: ItemUtilidadVenta[];
}

// Solo administradores (o un vendedor con el permiso puedeVerUtilidad) --
// el backend responde 403 para cualquier otro usuario.
export async function obtenerUtilidadVenta(ventaId: string): Promise<UtilidadVenta> {
  const res = await fetch(`${API_URL}/ventas/${ventaId}/utilidad`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar la utilidad de la venta');
  }
  return res.json();
}

export async function cancelarVenta(
  ventaId: string
): Promise<VentaDetalle> {
  return conAutorizacion(async (autorizacion) => {
    const res = await fetch(`${API_URL}/ventas/${ventaId}/cancelar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headerAuth() },
      body: JSON.stringify({ autorizacion }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
    return data;
  });
}

// ---------- PROVEEDORES ----------

// Para que se usa el proveedor: compras de producto o gastos.
export const TIPOS_PROVEEDOR = [
  { valor: 'mercancia', etiqueta: 'Mercancía' },
  { valor: 'gastos', etiqueta: 'Gastos' },
] as const;

export type TipoProveedor = (typeof TIPOS_PROVEEDOR)[number]['valor'];

export interface Proveedor {
  id: string;
  nombre: string;
  telefono: string | null;
  // null = sin clasificar.
  tipo?: TipoProveedor | null;
  // Decimal de Prisma: llega como texto. Lo que se le pago de mas.
  saldoAFavor?: string | number;
}

// `preferir` solo ordena: los de ese tipo salen primero, sin ocultar los demas.
export async function buscarProveedores(query: string, preferir?: TipoProveedor): Promise<Proveedor[]> {
  const orden = preferir ? `&preferir=${preferir}` : '';
  const res = await fetch(`${API_URL}/proveedores?q=${encodeURIComponent(query)}${orden}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo buscar proveedores');
  }
  return res.json();
}

// Proveedores ya usados en gastos, del mas usado al menos usado.
export async function obtenerProveedoresUsadosEnGastos(): Promise<Proveedor[]> {
  const res = await fetch(`${API_URL}/gastos/proveedores-usados`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar los proveedores usados');
  }
  return res.json();
}

export async function crearProveedorRapido(nombre: string, telefono?: string, tipo?: TipoProveedor): Promise<Proveedor> {
  const res = await fetch(`${API_URL}/proveedores`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ nombre, telefono, tipo }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo crear el proveedor');
  }
  return res.json();
}

export async function obtenerProveedoresTodos(): Promise<Proveedor[]> {
  const res = await fetch(`${API_URL}/proveedores/todos`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar los proveedores');
  }
  return res.json();
}

export async function actualizarProveedor(
  id: string,
  datos: { nombre?: string; telefono?: string; tipo?: TipoProveedor | null }
): Promise<Proveedor> {
  const res = await fetch(`${API_URL}/proveedores/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(datos),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo actualizar el proveedor');
  }
  return res.json();
}

// Solo administradores. Si el proveedor tiene compras o gastos, el
// backend rechaza con 409 y code TIENE_INFORMACION_LIGADA.
export async function eliminarProveedor(id: string): Promise<void> {
  const res = await fetch(`${API_URL}/proveedores/${id}`, {
    method: 'DELETE',
    headers: headerAuth(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'Error del servidor');
  }
}

export async function importarProveedores(nombres: string[]): Promise<{ creados: number }> {
  const res = await fetch(`${API_URL}/proveedores/importar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ nombres }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron importar los proveedores');
  }
  return res.json();
}

export interface CostoProveedorProducto {
  varianteId: string;
  producto: string;
  marca: string;
  costo: number;
  actualizadoEn: string;
}

export async function obtenerCostosProveedor(proveedorId: string): Promise<CostoProveedorProducto[]> {
  const res = await fetch(`${API_URL}/proveedores/${proveedorId}/costos`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar los costos del proveedor');
  }
  return res.json();
}

export async function guardarCostoProveedor(
  proveedorId: string,
  varianteId: string,
  costo: number
): Promise<CostoProveedorProducto> {
  const res = await fetch(`${API_URL}/proveedores/${proveedorId}/costos/${varianteId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ costo }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo guardar el costo');
  }
  return res.json();
}

export interface PrecioProveedor {
  costo: number;
  actualizadoEn: string;
  // 'compra' = es el mismo costo de la ultima compra; 'manual' = alguien
  // lo capturo distinto (el proveedor aviso de un precio nuevo).
  origen: 'compra' | 'manual';
  ultimaCompra: { costo: number; fecha: string } | null;
}

export interface FilaTablaPrecios {
  varianteId: string;
  producto: string;
  marca: string;
  precios: Record<string, PrecioProveedor>; // por proveedorId
}

export interface TablaPrecios {
  proveedores: { id: string; nombre: string }[];
  filas: FilaTablaPrecios[];
}

export async function obtenerTablaPrecios(): Promise<TablaPrecios> {
  const res = await fetch(`${API_URL}/costos-proveedores/tabla`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar la tabla de precios');
  }
  return res.json();
}

export async function eliminarCostoProveedor(proveedorId: string, varianteId: string): Promise<void> {
  const res = await fetch(`${API_URL}/proveedores/${proveedorId}/costos/${varianteId}`, {
    method: 'DELETE',
    headers: headerAuth(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo eliminar el costo');
  }
}

export interface UltimoCostoCompra {
  costo: number;
  fecha: string;
}

// El costo con el que se compro por ultima vez esta variante a este
// proveedor, segun el historial real de Compras -- para sugerirlo como
// punto de partida al agregar/actualizar el costo de referencia. null si
// nunca se le ha comprado esta variante a este proveedor.
export async function obtenerUltimoCostoCompra(
  proveedorId: string,
  varianteId: string
): Promise<UltimoCostoCompra | null> {
  const res = await fetch(`${API_URL}/proveedores/${proveedorId}/costos/${varianteId}/ultima-compra`, {
    headers: headerAuth(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo consultar el último costo de compra');
  }
  return res.json();
}

// ---------- COMPRAS ----------

export interface ItemCompraPayload {
  varianteId: string;
  cantidad: number;
  costoUnitario: number;
}

export interface CrearCompraPayload {
  proveedorId: string;
  numeroFactura?: string;
  fechaVencimiento?: string;
  items: ItemCompraPayload[];
  pagoInicial?: number;
  metodoPagoInicial?: string;
}

// La foto de la factura es obligatoria -- se manda como multipart/form-data
// en vez de JSON. "items" viaja como un campo de texto con JSON.stringify.
export async function registrarCompra(payload: CrearCompraPayload, fotoFactura: File) {
  const cuerpo = new FormData();
  cuerpo.append('proveedorId', payload.proveedorId);
  if (payload.numeroFactura) cuerpo.append('numeroFactura', payload.numeroFactura);
  if (payload.fechaVencimiento) cuerpo.append('fechaVencimiento', payload.fechaVencimiento);
  cuerpo.append('items', JSON.stringify(payload.items));
  if (payload.pagoInicial !== undefined) cuerpo.append('pagoInicial', String(payload.pagoInicial));
  if (payload.metodoPagoInicial) cuerpo.append('metodoPagoInicial', payload.metodoPagoInicial);
  cuerpo.append('foto', fotoFactura);

  // Sin Content-Type manual: el navegador lo pone solo (con el boundary
  // correcto) al mandar un FormData con multipart/form-data.
  const res = await fetch(`${API_URL}/compras`, {
    method: 'POST',
    headers: headerAuth(),
    body: cuerpo,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo registrar la compra');
  }
  return res.json();
}

// La foto del comprobante del pago es obligatoria en todos los pagos a
// proveedor (el backend regresa FOTO_REQUERIDA si falta).
export async function registrarPagoCompra(compraId: string, monto: number, metodoPago: string, fotoComprobante: File | null) {
  const cuerpo = new FormData();
  cuerpo.append('monto', String(monto));
  cuerpo.append('metodoPago', metodoPago);
  if (fotoComprobante) cuerpo.append('foto', fotoComprobante);
  const res = await fetch(`${API_URL}/compras/${compraId}/pagos`, {
    method: 'POST',
    headers: headerAuth(),
    body: cuerpo,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export interface AsignacionPagoMultipleCompra {
  compraId: string;
  monto: number;
}

export interface DetallePagoMultiCompra {
  compraId: string;
  numeroFactura: string | null;
  monto: number;
  saldoFacturaRestante: number;
}

export interface ResultadoPagoMultiCompra {
  detalle: DetallePagoMultiCompra[];
  totalPagado: number;
  // Sobrante del importe entregado que quedo como saldo a favor del proveedor.
  saldoAFavorGenerado: number;
  // Cuanto del saldo a favor que ya se tenia se uso en este pago.
  saldoAFavorUsado: number;
}

export async function registrarPagoMultiCompra(
  proveedorId: string,
  asignaciones: AsignacionPagoMultipleCompra[],
  metodoPago: string,
  fotoComprobante: File | null,
  montoEntregado?: number,
  usarSaldoAFavor = false
): Promise<ResultadoPagoMultiCompra> {
  const cuerpo = new FormData();
  cuerpo.append('asignaciones', JSON.stringify(asignaciones));
  cuerpo.append('metodoPago', metodoPago);
  if (montoEntregado !== undefined) cuerpo.append('montoEntregado', String(montoEntregado));
  if (usarSaldoAFavor) cuerpo.append('usarSaldoAFavor', 'true');
  if (fotoComprobante) cuerpo.append('foto', fotoComprobante);
  const res = await fetch(`${API_URL}/proveedores/${proveedorId}/pagos`, {
    method: 'POST',
    headers: headerAuth(),
    body: cuerpo,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export interface FacturaPendiente {
  id: string;
  numeroFactura: string | null;
  saldoPendiente: number;
  total: number;
  fechaVencimiento: string | null;
  fecha: string;
  proveedor: { id: string; nombre: string; telefono: string | null };
}

export async function obtenerFacturasPendientes(): Promise<FacturaPendiente[]> {
  const res = await fetch(`${API_URL}/compras/pendientes`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar las facturas pendientes');
  }
  return res.json();
}

export interface SaldoAFavorProveedor {
  id: string;
  nombre: string;
  telefono: string | null;
  saldoAFavor: number;
}

// Proveedores a los que se les pago de mas -- ese saldo se aplica solo a
// su siguiente factura.
export async function obtenerSaldosAFavorProveedores(): Promise<SaldoAFavorProveedor[]> {
  const res = await fetch(`${API_URL}/proveedores/saldos-a-favor`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar los saldos a favor de proveedores');
  }
  return res.json();
}

export interface PagoCompraHistorial {
  id: string;
  monto: number;
  metodoPago: string;
  // Parte de monto que no cubrio la factura y quedo como saldo a favor.
  excedenteAFavor: number;
  fecha: string;
  cancelado: boolean;
  canceladoEn: string | null;
  tieneComprobante: boolean;
  registradoPor: { nombre: string };
}

export async function obtenerPagosDeCompra(compraId: string): Promise<PagoCompraHistorial[]> {
  const res = await fetch(`${API_URL}/compras/${compraId}/pagos`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el historial de pagos');
  }
  return res.json();
}

export async function cancelarPagoCompra(
  compraId: string,
  pagoId: string
) {
  return conAutorizacion(async (autorizacion) => {
    const res = await fetch(`${API_URL}/compras/${compraId}/pagos/${pagoId}/cancelar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headerAuth() },
      body: JSON.stringify({ autorizacion }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
    return data;
  });
}

export interface FacturaDeGrupoPago {
  compraId: string;
  numeroFactura: string | null;
  monto: number;
  cancelado: boolean;
}

export interface GrupoPagoProveedor {
  grupoKey: string;
  fecha: string;
  metodosPago: string[];
  montoTotal: number;
  facturas: FacturaDeGrupoPago[];
  registradoPor: string;
  cancelado: boolean;
  // Id del pago cuya foto de comprobante se puede ver (null en pagos
  // registrados antes de que el comprobante fuera obligatorio).
  comprobantePagoId: string | null;
}

// Todos los pagos que se le han entregado a un proveedor, sin importar a
// que factura(s) hayan cubierto -- un solo pago puede aparecer repartido
// entre varias facturas, agrupado por grupoKey.
export async function obtenerPagosDeProveedor(proveedorId: string): Promise<GrupoPagoProveedor[]> {
  const res = await fetch(`${API_URL}/proveedores/${proveedorId}/pagos`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar los pagos del proveedor');
  }
  return res.json();
}

// Cancela TODOS los renglones de un mismo pago (grupoKey), aunque hayan
// cubierto varias facturas -- revierte cada una.
export async function cancelarGrupoPagoCompra(
  grupoKey: string
) {
  return conAutorizacion(async (autorizacion) => {
    const res = await fetch(`${API_URL}/compras/grupos-pago/${grupoKey}/cancelar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headerAuth() },
      body: JSON.stringify({ autorizacion }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
    return data;
  });
}

// ---------- INVENTARIO (ajustes/merma) ----------

export interface LoteInventario {
  id: string;
  costoUnitario: number;
  cantidadInicial: number;
  cantidadDisponible: number;
  fechaIngreso: string;
}

export async function obtenerLotesDeVariante(varianteId: string): Promise<LoteInventario[]> {
  const res = await fetch(`${API_URL}/inventario/lotes/${varianteId}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron obtener los lotes');
  }
  return res.json();
}

export interface AjusteInventarioPayload {
  loteId: string;
  tipo: 'merma' | 'correccion_positiva' | 'correccion_negativa';
  cantidad: number;
  motivo: string;
}

/** Un ajuste siempre necesita autorizacion (si quien lo hace no puede autorizar, se espera la aprobacion). */
export async function registrarAjusteInventario(payload: AjusteInventarioPayload) {
  return conAutorizacion(async (autorizacion) => {
    const res = await fetch(`${API_URL}/inventario/ajustes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headerAuth() },
      body: JSON.stringify({ ...payload, autorizacion }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
    return data;
  });
}

// ---------- VENTAS ----------

export interface ItemVentaPayload {
  varianteId: string;
  cantidad: number;
  precioUnitario: number;
}

export interface PagoInicialPayload {
  monto: number;
  metodoPago: string;
}

export interface CrearVentaPayload {
  clienteId: string;
  items: ItemVentaPayload[];
  esCredito: boolean;
  // El pago inicial se puede repartir entre varios metodos (ej. parte en
  // efectivo y parte por transferencia).
  pagos?: PagoInicialPayload[];
  // Cargo por servicio a domicilio, se suma al total de la nota.
  cargoDomicilio?: number;
  // Obligatorio si algun precio queda bajo costo (la venta pide autorizacion).
  motivoAutorizacion?: string;
  // Solo para ventas capturadas sin conexion: el id de la cola local. Si
  // la misma venta se sube dos veces, el servidor regresa la que ya tenia.
  idLocal?: string;
}

/** Solo si/no: el servidor nunca le dice el costo a quien no puede verlo. */
export async function revisarPrecioBajoCosto(varianteId: string, cantidad: number, precioUnitario: number): Promise<boolean> {
  const res = await fetch(`${API_URL}/ventas/revisar-precio`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ varianteId, cantidad, precioUnitario }),
  });
  const data = await manejarRespuesta(res);
  return !!data.bajoCosto;
}

/** Venta desde la pantalla: si hay precio bajo costo, espera la autorizacion. */
export async function registrarVentaConAutorizacion(payload: CrearVentaPayload) {
  return conAutorizacion(async (autorizacion) => {
    const res = await fetch(`${API_URL}/ventas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headerAuth() },
      body: JSON.stringify({ ...payload, autorizacion }),
    });
    return manejarRespuesta(res);
  });
}

/** Sin esperar autorizacion (la usa la cola de ventas sin internet). */
export async function registrarVenta(payload: CrearVentaPayload) {
  const res = await fetch(`${API_URL}/ventas`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(payload),
  });
  return manejarRespuesta(res);
}

export async function obtenerUltimosPreciosCliente(
  clienteId: string
): Promise<Record<string, { precioUnitario: number; fecha: string }>> {
  const res = await fetch(`${API_URL}/clientes/${clienteId}/ultimos-precios`, { headers: headerAuth() });
  if (!res.ok) return {};
  return res.json();
}

// ---------- COTIZACIONES ----------
// Carrito + cliente guardado para compartir con el cliente ANTES de
// confirmar la venta. No toca inventario ni saldos hasta que se confirma.

export interface ItemCotizacionPayload {
  varianteId: string;
  cantidad: number;
  precioUnitario: number;
}

export interface CotizacionItemDetalle {
  id: string;
  varianteId: string;
  producto: string;
  marca: string;
  cantidad: number;
  precioUnitario: number;
}

export interface CotizacionResumen {
  id: string;
  folio: number;
  fecha: string;
  total: number;
  estado: string;
  cliente: { id: string; nombre: string; telefono: string };
  vendedor: { nombre: string };
  items: { varianteId: string; cantidad: number; precioUnitario: number }[];
}

export interface CotizacionDetalle extends Omit<CotizacionResumen, 'items'> {
  items: CotizacionItemDetalle[];
}

export async function crearCotizacion(payload: {
  clienteId: string;
  items: ItemCotizacionPayload[];
}): Promise<CotizacionResumen> {
  const res = await fetch(`${API_URL}/cotizaciones`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(payload),
  });
  return manejarRespuesta(res);
}

export async function obtenerCotizacionesPendientes(): Promise<CotizacionResumen[]> {
  const res = await fetch(`${API_URL}/cotizaciones`, { headers: headerAuth() });
  if (!res.ok) return [];
  return res.json();
}

export async function obtenerCotizacion(id: string): Promise<CotizacionDetalle> {
  const res = await fetch(`${API_URL}/cotizaciones/${id}`, { headers: headerAuth() });
  return manejarRespuesta(res);
}

export async function confirmarCotizacion(
  id: string,
  datos: {
    esCredito: boolean;
    pagos?: PagoInicialPayload[];
    motivoAutorizacion?: string;
    cargoDomicilio?: number;
  }
) {
  return conAutorizacion(async (autorizacion) => {
    const res = await fetch(`${API_URL}/cotizaciones/${id}/confirmar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headerAuth() },
      body: JSON.stringify({ ...datos, autorizacion }),
    });
    return manejarRespuesta(res);
  });
}

export async function cancelarCotizacion(id: string) {
  const res = await fetch(`${API_URL}/cotizaciones/${id}/cancelar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
  });
  return manejarRespuesta(res);
}

// ---------- PEDIDOS ----------
// Pedidos de clientes (cajas, piezas o kg) agendados para un dia. El origen
// de cada renglon (mi stock o un proveedor) es interno: nunca va a la nota.

export type UnidadPedido = 'caja' | 'pieza' | 'kg';
export type EstadoPedido = 'pendiente' | 'convertido' | 'cancelado';

export interface PedidoItem {
  id: string;
  varianteId: string;
  producto: string;
  marca: string;
  cantidad: number | string;
  unidad: UnidadPedido;
  pesoReal: number | string | null;
  precioUnitario: number | string;
  proveedorId: string | null;
  proveedorNombre: string | null;
  nota: string | null;
  orden: number;
}

export interface Pedido {
  id: string;
  folio: number;
  fechaEntrega: string;
  estado: EstadoPedido;
  notas: string | null;
  ventaId: string | null;
  cliente: { id: string; nombre: string; telefono: string };
  vendedor: { id: string; nombre: string };
  items: PedidoItem[];
  totalEstimado: number | string;
  pesosCompletos: boolean;
}

export interface PedidoPayload {
  clienteId: string;
  fechaEntrega: string; // YYYY-MM-DD
  notas?: string;
  items: {
    varianteId: string;
    cantidad: number;
    unidad: UnidadPedido;
    precioUnitario: number;
    proveedorId: string | null;
    pesoReal?: number | null;
    nota?: string | null;
  }[];
}

export interface VarianteCatalogoPedido {
  id: string;
  producto: string;
  marca: string;
  categoria: string | null;
  precioVenta: number;
  // Kilos disponibles; 0 si no hay existencia.
  stockDisponible: number;
}

/** Todas las variantes activas (con o sin existencia), sin costos. */
export async function obtenerCatalogoPedidos(): Promise<VarianteCatalogoPedido[]> {
  const res = await fetch(`${API_URL}/pedidos/catalogo`, { headers: headerAuth() });
  return manejarRespuesta(res);
}

/** Pedidos de un dia (si es hoy incluye los pendientes atrasados) o todos los de un estado. */
export async function obtenerPedidos(filtro: { fecha: string } | { estado: EstadoPedido }): Promise<Pedido[]> {
  const q = 'fecha' in filtro ? `fecha=${encodeURIComponent(filtro.fecha)}` : `estado=${filtro.estado}`;
  const res = await fetch(`${API_URL}/pedidos?${q}`, { headers: headerAuth() });
  return manejarRespuesta(res);
}

/** Todos los pedidos, en cualquier estado (el servidor filtra de a un estado). */
export async function obtenerTodosLosPedidos(): Promise<Pedido[]> {
  const estados: EstadoPedido[] = ['pendiente', 'convertido', 'cancelado'];
  const listas = await Promise.all(estados.map((estado) => obtenerPedidos({ estado })));
  // Si uno cambio de estado entre consultas podria venir dos veces.
  return [...new Map(listas.flat().map((p) => [p.id, p])).values()];
}

export async function obtenerPedido(id: string): Promise<Pedido> {
  const res = await fetch(`${API_URL}/pedidos/${id}`, { headers: headerAuth() });
  return manejarRespuesta(res);
}

export async function crearPedido(payload: PedidoPayload): Promise<Pedido> {
  const res = await fetch(`${API_URL}/pedidos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(payload),
  });
  return manejarRespuesta(res);
}

export async function actualizarPedido(id: string, payload: PedidoPayload): Promise<Pedido> {
  const res = await fetch(`${API_URL}/pedidos/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(payload),
  });
  return manejarRespuesta(res);
}

/** Convierte el pedido en venta: mismo cobro y autorizacion que una venta normal. */
export async function convertirPedido(id: string, payload: CrearVentaPayload) {
  return conAutorizacion(async (autorizacion) => {
    const res = await fetch(`${API_URL}/pedidos/${id}/convertir`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headerAuth() },
      body: JSON.stringify({ ...payload, autorizacion }),
    });
    return manejarRespuesta(res);
  });
}

export async function cancelarPedido(id: string) {
  const res = await fetch(`${API_URL}/pedidos/${id}/cancelar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
  });
  return manejarRespuesta(res);
}

// ---------- CONFIGURACION (negocio, recibo, impresora) ----------

export interface Configuracion {
  id: string;
  nombreNegocio: string;
  logoBase64: string | null;
  telefono: string;
  direccion: string;
  notasNegocio: string;
  mostrarDatosCliente: boolean;
  encabezadoRecibo: string;
  piePaginaRecibo: string;
  anchoPapelMm: number;
  imprimirDosVeces: boolean;
  saldoBancoActual: number;
  saldoEfectivoActual: number;
}

export async function obtenerConfiguracion(): Promise<Configuracion> {
  const res = await fetch(`${API_URL}/configuracion`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar la configuracion');
  }
  return res.json();
}

export async function guardarConfiguracion(datos: Partial<Configuracion>): Promise<Configuracion> {
  const res = await fetch(`${API_URL}/configuracion`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(datos),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo guardar la configuracion');
  }
  return res.json();
}

// ---------- CORTE DE CAJA ----------

export interface PagoDetalleCorte {
  id: string;
  ventaId: string;
  folio: number;
  cliente: string;
  monto: number;
  metodoPago: string;
  fecha: string;
  registradoPor: string;
  tieneFoto?: boolean;
}

export interface PagoProveedorDetalleCorte {
  id: string;
  compraId: string;
  proveedor: string;
  numeroFactura: string | null;
  monto: number;
  metodoPago: string;
  fecha: string;
  registradoPor: string;
}

export interface GastoDetalleCorte {
  id: string;
  concepto: string;
  categoria: string;
  proveedor: string | null;
  monto: number;
  metodoPago: string;
  fecha: string;
  registradoPor: string;
  tieneFoto?: boolean;
}

export interface DepositoDetalleCorte {
  id: string;
  monto: number;
  notas: string | null;
  fecha: string;
  registradoPor: string;
}

export interface PagoTarjetaDetalleCorte {
  id: string;
  fecha: string;
  monto: number;
  notas: string | null;
  tieneFoto: boolean;
  registradoPor: string;
}

export interface VentaDetalleCorte {
  id: string;
  folio: number;
  cliente: string;
  vendedor: string;
  total: number;
  saldoPendiente: number;
  estadoPago: string;
  metodoPago: string | null;
  montoEfectivo: number;
  montoTransferencia: number;
  fecha: string;
  kilos?: number;
  pagosTransferencia?: { id: string; monto: number; tieneFoto: boolean }[];
}

export interface CompraDetalleCorte {
  id: string;
  numeroFactura: string | null;
  proveedor: string;
  total: number;
  saldoPendiente: number;
  estadoPago: string;
  metodoPago: string | null;
  fecha: string;
}

export interface SubtotalesPorMetodo {
  efectivo: number;
  transferencia: number;
  credito: number;
  // Gastos pagados con tarjeta de credito (no salen de caja ni banco; se
  // pagan despues). Solo lo manda el servidor al administrador.
  tarjetaCredito?: number;
}

export interface VentaCanceladaCorte {
  id: string;
  folio: number;
  cliente: string;
  total: number;
  fechaOriginal: string;
  canceladaEn: string;
  canceladaPor: string;
}

export interface CompraCanceladaCorte {
  id: string;
  numeroFactura: string | null;
  proveedor: string;
  total: number;
  fechaOriginal: string;
  canceladaEn: string;
  canceladaPor: string;
}

export interface FacturaPendientePorProveedor {
  proveedorId: string;
  proveedorNombre: string;
  subtotal: number;
  facturas: {
    id: string;
    numeroFactura: string | null;
    fecha: string;
    fechaVencimiento: string | null;
    total: number;
    saldoPendiente: number;
    diasAntiguedad: number;
  }[];
}

export interface ResumenCorteDia {
  yaExisteCorteHoy: boolean;
  // Si el ultimo corte no fue justo ayer, este corte abarca varios dias
  // (desde el siguiente al ultimo corte hasta hoy) -- cada renglon del
  // detalle ya trae su propia fecha para distinguir de que dia es.
  desde: string;
  abarcaVariosDias: boolean;
  // Ultimo corte antes de este. bancoPendiente: su balanza cuenta el banco en 0.
  corteAnterior?: { id: string; fecha: string; bancoPendiente: boolean } | null;
  corteExistente: {
    id: string;
    efectivoContado: number;
    // null = pendiente (lo captura el admin); ausente = el usuario no ve bancos.
    saldoBancoContado?: number | null;
    // Casilla "el efectivo cuadra" (null = corte anterior a la casilla).
    efectivoCuadra?: boolean | null;
    registradoPor?: string;
    creadoEn?: string;
    // Paso 2: el administrador lo completo. Mientras sea null, quien lo
    // guardo puede modificar su conteo.
    completadoEn?: string | null;
    completadoPorNombre?: string | null;
    // Tal como quedaron capturados ESE dia (no se recalculan con datos de hoy).
    // Ausentes si el usuario no es administrador.
    utilidadDia?: number;
    valorInventario?: number;
    balanzaTotal?: number;
    observacion: string | null;
    facturasPendientesPorProveedor: FacturaPendientePorProveedor[];
  } | null;
  ventas: {
    total: number;
    cobrado: number;
    cantidad: number;
    kilosTotal?: number;
    kilosPorProducto?: { productoId: string; nombre: string; kilos: number }[];
    subtotalesPorMetodo: SubtotalesPorMetodo;
    detalle: VentaDetalleCorte[];
  };
  compras: {
    total: number;
    cantidad: number;
    subtotalesPorMetodo: SubtotalesPorMetodo;
    detalle: CompraDetalleCorte[];
  };
  gastos: {
    total: number;
    cantidad: number;
    subtotalesPorMetodo: SubtotalesPorMetodo;
    detalle: GastoDetalleCorte[];
  };
  pagosClientes: {
    total: number;
    efectivo: number;
    transferencia: number;
    cantidad: number;
    detalle: PagoDetalleCorte[];
  };
  pagosProveedores: {
    total: number;
    efectivo: number;
    transferencia: number;
    cantidad: number;
    detalle: PagoProveedorDetalleCorte[];
  };
  depositosBanco: {
    total: number;
    cantidad: number;
    detalle: DepositoDetalleCorte[];
  };
  // Solo administrador: lo que se debe a la tarjeta de credito y los pagos
  // que se le hicieron en el periodo (salen del banco).
  deudaTarjetaCredito?: number;
  pagosTarjetaCredito?: {
    total: number;
    cantidad: number;
    detalle: PagoTarjetaDetalleCorte[];
  };
  cartera: number;
  // Parte de cartera que ya es vencida (sigue sumando en la balanza).
  carteraVencida?: number;
  cuentasPorPagar: number;
  facturasPendientesPorProveedor: FacturaPendientePorProveedor[];
  // Ausente si el usuario no es administrador (el vendedor no ve bancos).
  saldoBancoSistema?: number;
  saldoEfectivoSistema: number;
  // Cuanto debia haber, calculado en el servidor (cuadre.ts). La pantalla
  // solo le resta lo que se va contando.
  efectivoEsperado: number | null;
  // true en cortes guardados antes del 2026-12-15: lo esperado sale del corte anterior + movimientos
  efectivoEsperadoPorMovimientos?: boolean;
  bancoEsperado?: number | null; // solo admin
  balanzaSinConteo?: number; // cartera + inventario − por pagar (admin con permiso de utilidad)
  canceladas: { ventas: VentaCanceladaCorte[]; compras: CompraCanceladaCorte[] };
  // Solo presentes si el usuario tiene permiso de ver utilidad. Nota:
  // balanzaTotal/diferenciaCuadre de HOY no vienen del backend -- todavia
  // no se sabe cuanto hay en efectivo/banco hasta que se cuenten, asi que
  // se calculan en vivo en la pantalla con lo que se vaya escribiendo.
  utilidadDia?: number;
  valorInventario?: number;
  balanzaAyer?: number | null;
  balanzaEsperada?: number | null;
  // A diferencia de los de arriba, este es visible para cualquiera (no
  // solo quien puede ver utilidad) -- punto de partida del cuadre de
  // efectivo del dia, que tambien es publico.
  efectivoAyer?: number | null;
}

export async function obtenerCorteDelDia(fecha?: string): Promise<ResumenCorteDia> {
  const url = fecha ? `${API_URL}/corte?fecha=${fecha}` : `${API_URL}/corte`;
  const res = await fetch(url, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el resumen del dia');
  }
  return res.json();
}

export async function guardarCorte(
  efectivoContado: number,
  // null = el banco lo captura despues el administrador.
  saldoBancoContado: number | null,
  fecha: string | undefined,
  observacion: string,
  efectivoCuadra: boolean
) {
  const res = await fetch(`${API_URL}/corte/caja`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ efectivoContado, saldoBancoContado, fecha, observacion, efectivoCuadra }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export interface CorteHistorico {
  id: string;
  fecha: string;
  efectivoContado: number;
  saldoBancoContado?: number | null;
  efectivoCuadra?: boolean | null;
  completadoEn?: string | null;
  completadoPorNombre?: string | null;
  registradoPor: string;
  actualizadoEn: string;
  utilidadDia?: number;
  gastosDia?: number;
  valorInventario?: number;
  balanzaTotal?: number;
  balanzaEsperada?: number | null;
  diferenciaCuadre?: number | null;
  observacion: string | null;
}

export async function obtenerHistorialCortes(): Promise<CorteHistorico[]> {
  const res = await fetch(`${API_URL}/corte/historial`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el historico de cortes');
  }
  return res.json();
}

export async function actualizarCorte(
  id: string,
  efectivoContado: number,
  saldoBancoContado: number | null,
  observacion?: string
) {
  const res = await fetch(`${API_URL}/corte/caja/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ efectivoContado, saldoBancoContado, observacion }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo actualizar el corte');
  }
  return res.json();
}

// Paso 1 (corregir): mientras el admin no complete el corte.
export async function modificarConteoCorte(id: string, efectivoContado: number, efectivoCuadra: boolean, observacion: string) {
  const res = await fetch(`${API_URL}/corte/caja/${id}/conteo`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ efectivoContado, efectivoCuadra, observacion }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo modificar el corte');
  }
}

// Paso 2: el administrador captura el banco y completa el corte.
export async function completarCorte(id: string, saldoBancoContado: number) {
  const res = await fetch(`${API_URL}/corte/caja/${id}/completar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ saldoBancoContado }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo completar el corte');
  }
}

export async function eliminarCorte(id: string): Promise<void> {
  const res = await fetch(`${API_URL}/corte/caja/${id}`, {
    method: 'DELETE',
    headers: headerAuth(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo eliminar el corte');
  }
}

export interface ItemCompraDetalle {
  // Faltan en respuestas de un servidor anterior a "Corregir".
  loteId?: string;
  varianteId?: string;
  cantidadVendidaOAjustada?: number;
  renglonesVenta?: number;
  producto: string;
  marca: string;
  cantidad: number;
  costoUnitario: number;
  subtotal: number;
}

export interface CompraDetalle {
  id: string;
  numeroFactura: string | null;
  fecha: string;
  fechaVencimiento: string | null;
  total: number;
  saldoPendiente: number;
  estadoPago: string;
  cancelada: boolean;
  canceladaEn: string | null;
  fotoFacturaKey: string | null;
  proveedor: { id: string; nombre: string; telefono: string | null };
  metodosPago: string[];
  items: ItemCompraDetalle[];
  correcciones?: Correccion[];
}

export async function cancelarCompra(
  compraId: string
): Promise<CompraDetalle> {
  return conAutorizacion(async (autorizacion) => {
    const res = await fetch(`${API_URL}/compras/${compraId}/cancelar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headerAuth() },
      body: JSON.stringify({ autorizacion }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
    return data;
  });
}

// Devuelve la Compra "plana" (sin proveedor/items/metodosPago) -- despues
// de llamar esto, recarga el detalle completo con obtenerDetalleCompra().
export async function corregirCompraACredito(compraId: string): Promise<void> {
  const res = await fetch(`${API_URL}/compras/${compraId}/corregir-a-credito`, {
    method: 'POST',
    headers: headerAuth(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'Error del servidor');
  }
}

export async function obtenerDetalleCompra(compraId: string): Promise<CompraDetalle> {
  const res = await fetch(`${API_URL}/compras/${compraId}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el detalle de la compra');
  }
  return res.json();
}

export interface ItemCompraHistorial {
  producto: string;
  marca: string;
  cantidad: number;
  costoUnitario: number;
}

export interface CompraHistorial {
  id: string;
  numeroFactura: string | null;
  fecha: string;
  fechaVencimiento: string | null;
  total: number;
  saldoPendiente: number;
  estadoPago: string;
  cancelada: boolean;
  canceladaEn: string | null;
  proveedor: { id: string; nombre: string; telefono: string | null };
  metodosPago: string[];
  items: ItemCompraHistorial[];
}

export interface FiltrosHistorialCompras {
  periodo?: 'todos' | 'dia' | 'ayer' | 'antier' | 'semana' | 'semana_pasada' | 'hace_2_semanas' | 'hace_3_semanas' | 'mes' | 'anio' | 'rango';
  desde?: string;
  hasta?: string;
  proveedorId?: string;
  estadoPago?: string;
  productoId?: string;
}

export async function obtenerHistorialCompras(filtros: FiltrosHistorialCompras): Promise<CompraHistorial[]> {
  const params = new URLSearchParams();
  if (filtros.periodo) params.set('periodo', filtros.periodo);
  if (filtros.desde) params.set('desde', filtros.desde);
  if (filtros.hasta) params.set('hasta', filtros.hasta);
  if (filtros.proveedorId) params.set('proveedorId', filtros.proveedorId);
  if (filtros.estadoPago) params.set('estadoPago', filtros.estadoPago);
  if (filtros.productoId) params.set('productoId', filtros.productoId);

  const res = await fetch(`${API_URL}/compras/historial?${params.toString()}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el historial de compras');
  }
  return res.json();
}

// ---------- GASTOS (reporte) ----------

export type UsoAutomovil = 'no' | 'opcional' | 'obligatorio';

export interface CategoriaGasto {
  id: string;
  nombre: string;
  departamento: string;
  activa?: boolean;
  // Si al registrar un gasto en esta subcategoria se pide el automovil.
  usoAutomovil?: UsoAutomovil;
  // Si al registrar un gasto hay que pedir kilometraje y foto del odometro (ej. Gasolina).
  exigeKilometraje?: boolean;
  _count?: { gastos: number };
}

export interface Automovil {
  id: string;
  nombre: string;
  placas: string | null;
  activo: boolean;
  kilometraje: number;
  // No tiene odometro: no se le pide kilometraje en gasolina ni servicios.
  sinOdometro?: boolean;
  _count?: { gastos: number };
}

export function nombreAutomovil(a: { nombre: string; placas: string | null }) {
  return a.placas ? `${a.nombre} (${a.placas})` : a.nombre;
}

export async function listarAutomoviles(): Promise<Automovil[]> {
  const res = await fetch(`${API_URL}/automoviles`, { headers: headerAuth() });
  return manejarRespuesta(res);
}

export async function crearAutomovil(nombre: string, placas: string, sinOdometro = false): Promise<Automovil> {
  const res = await fetch(`${API_URL}/automoviles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ nombre, placas, sinOdometro }),
  });
  return manejarRespuesta(res);
}

export async function actualizarAutomovil(
  id: string,
  cambios: { nombre?: string; placas?: string; activo?: boolean; sinOdometro?: boolean }
): Promise<Automovil> {
  const res = await fetch(`${API_URL}/automoviles/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(cambios),
  });
  return manejarRespuesta(res);
}

// ---------- MANTENIMIENTO DE VEHICULOS ----------

export type TipoMantenimiento = 'menor' | 'mayor' | 'correctivo';
export type EstadoServicio = 'critico' | 'proximo' | 'al_dia' | 'sin_historial';

export interface ServicioCalendario {
  tipo: 'menor' | 'mayor';
  ultimoKm: number | null;
  proximoKm: number;
  restanteKm: number;
  estado: EstadoServicio;
}

export interface TallerServicio {
  id: string;
  nombre: string;
  telefono: string | null;
  direccion: string | null;
  activo: boolean;
}

export interface RegistroMantenimiento {
  id: string;
  automovilId: string;
  fecha: string;
  tipo: TipoMantenimiento;
  descripcion: string;
  kilometraje: number | null;
  costo?: string;
  proveedor: string | null;
  taller?: TallerServicio | null;
  notas: string | null;
  registradoPor?: { id: string; nombre: string };
}

export interface EstadoVehiculo {
  id: string;
  nombre: string;
  placas: string | null;
  kilometraje: number;
  sinOdometro?: boolean;
  estado: EstadoServicio;
  menor: ServicioCalendario;
  mayor: ServicioCalendario;
  ultimoServicio: RegistroMantenimiento | null;
}

export interface NuevoMantenimiento {
  automovilId: string;
  fecha?: string;
  tipo: TipoMantenimiento;
  descripcion: string;
  kilometraje?: number | null;
  costo: number;
  tallerId: string;
  notas?: string;
}

export async function resumenMantenimiento(): Promise<EstadoVehiculo[]> {
  const res = await fetch(`${API_URL}/mantenimiento/resumen`, { headers: headerAuth() });
  return manejarRespuesta(res);
}

export async function listarMantenimientosAutomovil(automovilId: string): Promise<RegistroMantenimiento[]> {
  const res = await fetch(`${API_URL}/automoviles/${automovilId}/mantenimientos`, { headers: headerAuth() });
  return manejarRespuesta(res);
}

export async function registrarMantenimiento(datos: NuevoMantenimiento): Promise<RegistroMantenimiento> {
  const res = await fetch(`${API_URL}/mantenimientos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(datos),
  });
  return manejarRespuesta(res);
}

export async function registrarKilometrajeAutomovil(automovilId: string, kilometraje: number) {
  const res = await fetch(`${API_URL}/automoviles/${automovilId}/kilometraje`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ kilometraje }),
  });
  return manejarRespuesta(res);
}

// Catalogo de talleres y proveedores de servicio.
export async function listarTalleres(todos = false): Promise<TallerServicio[]> {
  const res = await fetch(`${API_URL}/talleres${todos ? '?todos=1' : ''}`, { headers: headerAuth() });
  return manejarRespuesta(res);
}

export async function crearTallerServicio(datos: { nombre: string; telefono?: string; direccion?: string }): Promise<TallerServicio> {
  const res = await fetch(`${API_URL}/talleres`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(datos),
  });
  return manejarRespuesta(res);
}

export async function actualizarTallerServicio(
  id: string,
  cambios: { nombre?: string; telefono?: string; direccion?: string; activo?: boolean }
): Promise<TallerServicio> {
  const res = await fetch(`${API_URL}/talleres/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(cambios),
  });
  return manejarRespuesta(res);
}

export async function listarCategoriasGasto(): Promise<CategoriaGasto[]> {
  const res = await fetch(`${API_URL}/gastos/categorias`, { headers: headerAuth() });
  return manejarRespuesta(res);
}

export async function crearCategoriaGasto(nombre: string, departamento: string): Promise<CategoriaGasto> {
  const res = await fetch(`${API_URL}/gastos/categorias`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ nombre, departamento }),
  });
  return manejarRespuesta(res);
}

export async function actualizarCategoriaGasto(
  id: string,
  cambios: { nombre?: string; departamento?: string; activa?: boolean; usoAutomovil?: UsoAutomovil }
): Promise<CategoriaGasto> {
  const res = await fetch(`${API_URL}/gastos/categorias/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(cambios),
  });
  return manejarRespuesta(res);
}

export interface GastoHistorial {
  id: string;
  concepto: string;
  monto: number;
  metodoPago: string;
  fecha: string;
  categoria: CategoriaGasto;
  proveedor: { id: string; nombre: string } | null;
  automovil: { id: string; nombre: string; placas: string | null } | null;
  registradoPor: { nombre: string };
  cancelado: boolean;
  canceladoEn: string | null;
  fotoComprobanteKey: string | null;
  // Odometro al cargar gasolina (null en gastos que no lo piden).
  kilometraje?: number | null;
}

export interface FiltrosHistorialGastos {
  periodo?: 'todos' | 'dia' | 'ayer' | 'antier' | 'semana' | 'semana_pasada' | 'hace_2_semanas' | 'hace_3_semanas' | 'mes' | 'anio' | 'rango';
  desde?: string;
  hasta?: string;
  categoriaId?: string;
  proveedorId?: string;
  metodoPago?: string;
  automovilId?: string;
}

export async function obtenerGastos(filtros: FiltrosHistorialGastos = {}): Promise<GastoHistorial[]> {
  const params = new URLSearchParams();
  if (filtros.periodo) params.set('periodo', filtros.periodo);
  if (filtros.desde) params.set('desde', filtros.desde);
  if (filtros.hasta) params.set('hasta', filtros.hasta);
  if (filtros.categoriaId) params.set('categoriaId', filtros.categoriaId);
  if (filtros.proveedorId) params.set('proveedorId', filtros.proveedorId);
  if (filtros.metodoPago) params.set('metodoPago', filtros.metodoPago);
  if (filtros.automovilId) params.set('automovilId', filtros.automovilId);

  const res = await fetch(`${API_URL}/gastos?${params.toString()}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el reporte de gastos');
  }
  return res.json();
}

// Fechas (ISO) de los cortes de caja ya guardados que el backend tuvo que
// recalcular porque este cambio movio o modifico un gasto de un dia que
// ya estaba cerrado -- ver recalcularCorteSiExiste en corte.service.ts.
export interface RespuestaGastoConCortes extends GastoHistorial {
  corteRecalculado?: string | null;
  cortesRecalculados?: string[];
}

// Solo el administrador puede editar un gasto ya registrado (ver ruta en
// el backend) -- cualquier campo es opcional, se manda solo lo que cambio.
export async function editarGasto(
  gastoId: string,
  cambios: {
    categoriaId?: string;
    proveedorId?: string | null;
    automovilId?: string | null;
    concepto?: string;
    monto?: number;
    metodoPago?: string;
    fecha?: string;
    kilometraje?: number | null;
  }
): Promise<RespuestaGastoConCortes> {
  const res = await fetch(`${API_URL}/gastos/${gastoId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(cambios),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'No se pudo editar el gasto');
  return data;
}

// ---------- MOVIMIENTOS DE INVENTARIO (reporte) ----------

export interface MovimientoInventario {
  tipo: 'entrada' | 'salida' | 'merma' | 'correccion_positiva' | 'correccion_negativa';
  id: string;
  fecha: string;
  producto: string;
  marca: string;
  cantidad: number;
  valor: number;
  referencia: string;
  // Id de la compra/venta/ajuste de origen -- para abrir ese movimiento
  // (distinto de "id" arriba, que es el lote o el item de venta).
  idReferencia: string;
}

export interface AjusteDetalle {
  id: string;
  tipo: 'merma' | 'correccion_positiva' | 'correccion_negativa';
  fecha: string;
  producto: string;
  marca: string;
  cantidad: number;
  motivo: string;
  impactoUtilidad: number;
  solicitadoPor: string;
  autorizadoPor: string | null;
}

export async function obtenerAjuste(id: string): Promise<AjusteDetalle> {
  const res = await fetch(`${API_URL}/inventario/ajustes/${id}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el ajuste');
  }
  return res.json();
}

export interface ResumenMovimientosInventario {
  entradasKg: number;
  entradasValor: number;
  salidasKg: number;
  salidasValor: number;
  mermaKg: number;
  mermaValor: number;
  correccionNetaKg: number;
  correccionNetaValor: number;
}

export interface FiltrosMovimientosInventario {
  periodo?: 'todos' | 'dia' | 'ayer' | 'antier' | 'semana' | 'semana_pasada' | 'hace_2_semanas' | 'hace_3_semanas' | 'mes' | 'anio' | 'rango';
  desde?: string;
  hasta?: string;
  productoId?: string;
}

export async function obtenerMovimientosInventario(
  filtros: FiltrosMovimientosInventario
): Promise<{ resumen: ResumenMovimientosInventario; movimientos: MovimientoInventario[] }> {
  const params = new URLSearchParams();
  if (filtros.periodo) params.set('periodo', filtros.periodo);
  if (filtros.desde) params.set('desde', filtros.desde);
  if (filtros.hasta) params.set('hasta', filtros.hasta);
  if (filtros.productoId) params.set('productoId', filtros.productoId);

  const res = await fetch(`${API_URL}/inventario/movimientos?${params.toString()}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el reporte de movimientos');
  }
  return res.json();
}

// ---------- ANTIGÜEDAD DE STOCK ----------

export interface LoteAntiguo {
  id: string;
  producto: string;
  marca: string;
  proveedor: string;
  cantidadDisponible: number;
  costoUnitario: number;
  valorEnStock: number;
  fechaIngreso: string;
  diasEnStock: number;
  critico: boolean;
}

export async function obtenerAntiguedadStock(): Promise<LoteAntiguo[]> {
  const res = await fetch(`${API_URL}/inventario/antiguedad-stock`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar la antigüedad del stock');
  }
  return res.json();
}

// ---------- ANALÍTICA DE VENTAS (clientes en riesgo) ----------

export type MotivoRiesgoCliente = 'dejo_de_comprar' | 'compra_menos' | 'ambos';

export interface ClienteEnRiesgo {
  id: string;
  nombre: string;
  telefono: string;
  ultimaCompra: string;
  diasSinComprar: number;
  intervaloPromedioDias: number;
  ritmoPct: number;
  gastoRecientePct: number | null;
  motivo: MotivoRiesgoCliente;
  prioridadPct: number;
}

export async function obtenerClientesEnRiesgo(): Promise<ClienteEnRiesgo[]> {
  const res = await fetch(`${API_URL}/analitica/clientes-en-riesgo`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar la analítica de ventas');
  }
  return res.json();
}

export interface ClienteParaClasificar {
  id: string;
  nombre: string;
  telefono: string;
  tipo: string | null;
  sugerencia: 'recurrente' | 'ocasional' | null;
  compras: number;
  intervaloPromedioDias: number | null;
  diasSinComprar: number;
  posibleCerrado: boolean;
}

export interface ClasificacionClientes {
  resumen: { recurrente: number; ocasional: number; cerrado: number; sinClasificar: number };
  porRevisar: ClienteParaClasificar[];
}

export async function obtenerClasificacionClientes(): Promise<ClasificacionClientes> {
  const res = await fetch(`${API_URL}/analitica/clasificacion-clientes`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar la clasificación de clientes');
  }
  return res.json();
}

// ---------- HISTORIAL DE VENTAS ----------

export interface ItemVentaHistorial {
  productoId: string;
  producto: string;
  marca: string;
  cantidad: number;
  precioUnitario: number;
  // Solo presentes si el usuario tiene permiso de ver utilidad:
  costoUnitario?: number;
  utilidad?: number;
}

export interface VentaHistorial {
  id: string;
  folio: number;
  fecha: string;
  total: number;
  saldoPendiente: number;
  esCredito: boolean;
  estadoPago: string;
  cancelada: boolean;
  canceladaEn: string | null;
  cliente: { id: string; nombre: string; telefono: string };
  vendedor: { id: string; nombre: string };
  metodosPago: string[];
  // Solo si el usuario puede ver utilidad. Calculadas en el servidor (cuentas.ts).
  utilidad?: number;
  utilidadCobrada?: number;
  items: ItemVentaHistorial[];
}

export interface FiltrosHistorial {
  periodo?: 'todos' | 'dia' | 'ayer' | 'antier' | 'semana' | 'semana_pasada' | 'hace_2_semanas' | 'hace_3_semanas' | 'mes' | 'anio' | 'rango';
  desde?: string;
  hasta?: string;
  clienteId?: string;
  productoId?: string;
  metodoPago?: string;
  incluirCanceladas?: boolean;
}

export async function obtenerHistorialVentas(filtros: FiltrosHistorial): Promise<VentaHistorial[]> {
  const params = new URLSearchParams();
  if (filtros.periodo) params.set('periodo', filtros.periodo);
  if (filtros.desde) params.set('desde', filtros.desde);
  if (filtros.hasta) params.set('hasta', filtros.hasta);
  if (filtros.clienteId) params.set('clienteId', filtros.clienteId);
  if (filtros.productoId) params.set('productoId', filtros.productoId);
  if (filtros.metodoPago) params.set('metodoPago', filtros.metodoPago);
  if (filtros.incluirCanceladas) params.set('incluirCanceladas', 'true');

  const res = await fetch(`${API_URL}/historial/ventas?${params.toString()}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el historial de ventas');
  }
  return res.json();
}

// ---------- ANALISIS DE VENTAS (tabla dinamica) ----------
// El servidor quita `costo` y `utilidad` a quien no puede verlos: son opcionales.

export interface RenglonTablaDinamica {
  fecha: string; // 'YYYY-MM-DD' local
  folio: number;
  cliente: string;
  ciudad: string;
  tipoCliente: string;
  vendedor: string;
  producto: string;
  categoria: string;
  marca: string;
  formaPago: string;
  kilos: number;
  venta: number;
  costo?: number;
  utilidad?: number;
}

export interface RespuestaTablaDinamica {
  desde: string;
  hasta: string;
  renglones: RenglonTablaDinamica[];
}

export async function obtenerTablaDinamica(desde: string, hasta: string): Promise<RespuestaTablaDinamica> {
  const params = new URLSearchParams({ desde, hasta });
  const res = await fetch(`${API_URL}/reportes/tabla-dinamica?${params.toString()}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el análisis de ventas');
  }
  return res.json();
}

// ---------- UTILIDAD POR CLIENTE (dashboard) ----------
// El servidor quita `costo*` a quien no puede ver costos y `utilidad*` a quien
// no puede ver utilidad: por eso son opcionales.

export interface UtilidadCliente {
  clienteId: string;
  nombre: string;
  ventas: number;
  vendido: number;
  costo?: number;
  utilidad?: number;
}

export interface ItemUtilidadCliente {
  producto: string;
  marca: string | null;
  cantidad: number;
  precioUnitario: number;
  importe: number;
  costoUnitario?: number;
  costo?: number;
  utilidad?: number;
}

export interface VentaUtilidadCliente {
  id: string;
  folio: number | string;
  fecha: string;
  total: number;
  costo?: number;
  utilidad?: number;
  items: ItemUtilidadCliente[];
}

export interface DetalleUtilidadCliente {
  cliente: { id: string; nombre: string };
  vendido: number;
  costo?: number;
  utilidad?: number;
  ventas: VentaUtilidadCliente[];
}

export async function obtenerUtilidadCliente(
  clienteId: string,
  filtros: { periodo?: string; desde?: string; hasta?: string },
): Promise<DetalleUtilidadCliente> {
  const params = new URLSearchParams();
  if (filtros.periodo) params.set('periodo', filtros.periodo);
  if (filtros.desde) params.set('desde', filtros.desde);
  if (filtros.hasta) params.set('hasta', filtros.hasta);

  const res = await fetch(`${API_URL}/dashboard/clientes/${encodeURIComponent(clienteId)}/utilidad?${params.toString()}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar la utilidad del cliente');
  }
  return res.json();
}

// ---------- COBRANZA: PAGOS RECIBIDOS ----------

export interface PagoRecibido {
  id: string;
  fecha: string;
  monto: number;
  metodoPago: string;
  cancelado: boolean;
  canceladoEn: string | null;
  grupoPagoId: string | null;
  registradoPor: string | null;
  diasDespuesDeLaNota: number;
  venta: { id: string; folio: number; fecha: string; total: number; saldoPendiente: number; estadoPago: string };
  cliente: { id: string; nombre: string; telefono: string };
}

export async function obtenerPagosRecibidos(filtros: {
  periodo?: string;
  desde?: string;
  hasta?: string;
  clienteId?: string;
  metodoPago?: string;
  incluirCancelados?: boolean;
}): Promise<PagoRecibido[]> {
  const params = new URLSearchParams();
  if (filtros.periodo) params.set('periodo', filtros.periodo);
  if (filtros.desde) params.set('desde', filtros.desde);
  if (filtros.hasta) params.set('hasta', filtros.hasta);
  if (filtros.clienteId) params.set('clienteId', filtros.clienteId);
  if (filtros.metodoPago) params.set('metodoPago', filtros.metodoPago);
  if (filtros.incluirCancelados) params.set('incluirCancelados', 'true');
  const res = await fetch(`${API_URL}/cobranza/pagos?${params.toString()}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar los pagos recibidos');
  }
  return res.json();
}

// ---------- CARTERA ----------

export interface ClienteCartera {
  id: string;
  nombre: string;
  telefono: string;
  saldoInicial: number;
  saldoTotal: number;
  notasConSaldo: number;
}

export interface NotaCartera {
  id: string;
  folio: number;
  fecha: string;
  total: number;
  saldoPendiente: number;
  estadoPago: string;
  // Cartera vencida: +1 año o saldo heredado (sin productos).
  vencida?: boolean;
  // Calificaria como vencida, pero se saco a mano (se puede regresar).
  sacadaDeVencida?: boolean;
}

export interface PagoNota {
  id: string;
  monto: number;
  metodoPago: string;
  fecha: string;
  cancelado: boolean;
  canceladoEn: string | null;
  registradoPor: { nombre: string };
  grupoPagoId: string | null;
  fotoComprobanteKey: string | null;
  cambiosFoto?: { id: string; fecha: string; usuarioNombre: string }[];
}

export interface ComprobantePagoReconstruido {
  folioNota: number | string;
  clienteNombre: string;
  clienteTelefono: string | null;
  monto: number;
  metodoPago: string;
  fecha: string;
  saldoNotaRestante: number;
  saldoTotalCliente: number;
  detalleNotas?: { folio: number; monto: number; saldoRestante: number }[];
}

// Reconstruye el comprobante COMPLETO tal como se genero la primera vez
// (un abono a una sola nota repartido en varios metodos, o un pago
// repartido entre varias notas) -- a diferencia de reimprimir solo la
// parte de una nota individual.
export async function obtenerComprobantePagoPorGrupo(grupoPagoId: string): Promise<ComprobantePagoReconstruido> {
  const res = await fetch(`${API_URL}/cartera/comprobante-pago/${grupoPagoId}`, { headers: headerAuth() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

// Saca una nota de cartera vencida (vencida=false) o la regresa (vencida=true).
export async function cambiarNotaVencida(ventaId: string, vencida: boolean): Promise<void> {
  const res = await fetch(`${API_URL}/cartera/notas/${ventaId}/vencida`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ vencida }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cambiar la nota');
  }
}

export async function obtenerResumenCartera(vencida = false): Promise<ClienteCartera[]> {
  const res = await fetch(`${API_URL}/cartera/${vencida ? 'vencida' : 'clientes'}`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar la cartera');
  }
  return res.json();
}

export interface NotaAntigua {
  id: string;
  folio: number;
  clienteId: string;
  clienteNombre: string;
  clienteTelefono: string;
  saldoPendiente: number;
  fecha: string;
  diasAntiguedad: number;
}

export async function obtenerNotasAntiguas(): Promise<NotaAntigua[]> {
  const res = await fetch(`${API_URL}/cartera/notas-antiguas`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar las notas antiguas');
  }
  return res.json();
}

export async function obtenerNotasCliente(clienteId: string, incluirPagadas: boolean): Promise<NotaCartera[]> {
  const res = await fetch(
    `${API_URL}/cartera/clientes/${clienteId}/notas?incluirPagadas=${incluirPagadas}`,
    { headers: headerAuth() }
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar las notas del cliente');
  }
  return res.json();
}

export async function obtenerPagosDeNota(ventaId: string): Promise<PagoNota[]> {
  const res = await fetch(`${API_URL}/ventas/${ventaId}/pagos`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar el historial de pagos');
  }
  return res.json();
}

// pagos: uno o mas {monto, metodoPago} -- permite repartir un abono
// entre varios metodos (ej. parte en efectivo y parte por transferencia).
// fotoComprobante: obligatoria si alguno de los pagos es por transferencia
// (el backend la exige y regresa FOTO_REQUERIDA si falta).
export async function registrarPagoVenta(
  ventaId: string,
  pagos: { monto: number; metodoPago: string }[],
  fotoComprobante?: File
) {
  const cuerpo = new FormData();
  cuerpo.append('pagos', JSON.stringify(pagos));
  if (fotoComprobante) cuerpo.append('foto', fotoComprobante);

  const res = await fetch(`${API_URL}/ventas/${ventaId}/pagos`, {
    method: 'POST',
    headers: headerAuth(),
    body: cuerpo,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export async function obtenerComprobanteFotoPago(pagoId: string): Promise<Blob> {
  const res = await fetch(`${API_URL}/ventas/pagos/${pagoId}/comprobante`, { headers: headerAuth() });
  if (!res.ok) throw new Error('No se pudo cargar la foto del comprobante.');
  return res.blob();
}

export async function obtenerFotoAnteriorCambio(cambioId: string): Promise<Blob> {
  const res = await fetch(`${API_URL}/ventas/pagos/cambios-foto/${cambioId}/foto-anterior`, { headers: headerAuth() });
  if (!res.ok) throw new Error('No se pudo cargar la foto anterior.');
  return res.blob();
}

export async function obtenerComprobanteFotoGasto(gastoId: string): Promise<Blob> {
  const res = await fetch(`${API_URL}/gastos/${gastoId}/comprobante`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo cargar la foto del comprobante.');
  }
  return res.blob();
}

async function subirFotoA(url: string, foto: File): Promise<{ actualizados: number }> {
  const cuerpo = new FormData();
  cuerpo.append('foto', foto);
  const res = await fetch(url, { method: 'POST', headers: headerAuth(), body: cuerpo });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

// Foto de la transferencia cobrada al hacer la venta (se sube despues de guardarla).
export function subirComprobanteTransferenciaVenta(ventaId: string, foto: File) {
  return subirFotoA(`${API_URL}/ventas/${ventaId}/comprobante-transferencia`, foto);
}

// Agregar la foto a un pago por transferencia que no la tiene.
export function subirComprobantePagoVenta(pagoId: string, foto: File) {
  return subirFotoA(`${API_URL}/ventas/pagos/${pagoId}/comprobante`, foto);
}

// Cambiar la foto de un pago que ya la tiene (solo administrador).
export async function cambiarComprobantePagoVenta(pagoId: string, foto: File): Promise<{ actualizados: number }> {
  const cuerpo = new FormData();
  cuerpo.append('foto', foto);
  const res = await fetch(`${API_URL}/ventas/pagos/${pagoId}/comprobante`, { method: 'PUT', headers: headerAuth(), body: cuerpo });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export async function obtenerComprobanteFotoPagoCompra(pagoId: string): Promise<Blob> {
  const res = await fetch(`${API_URL}/compras/pagos/${pagoId}/comprobante`, { headers: headerAuth() });
  if (!res.ok) throw new Error('No se pudo cargar la foto del comprobante.');
  return res.blob();
}

export async function obtenerComprobanteFotoDeposito(depositoId: string): Promise<Blob> {
  const res = await fetch(`${API_URL}/depositos/${depositoId}/comprobante`, { headers: headerAuth() });
  if (!res.ok) throw new Error('No se pudo cargar la foto del comprobante.');
  return res.blob();
}

export async function cancelarPagoVenta(
  ventaId: string,
  pagoId: string
) {
  return conAutorizacion(async (autorizacion) => {
    const res = await fetch(`${API_URL}/ventas/${ventaId}/pagos/${pagoId}/cancelar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headerAuth() },
      body: JSON.stringify({ autorizacion }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
    return data;
  });
}

export interface NotaDeGrupoPago {
  ventaId: string;
  folio: number;
  monto: number;
  cancelado: boolean;
}

export interface GrupoPagoCliente {
  grupoKey: string;
  fecha: string;
  metodosPago: string[];
  montoTotal: number;
  notas: NotaDeGrupoPago[];
  registradoPor: string;
  cancelado: boolean;
}

// Todos los pagos que un cliente ha hecho, sin importar a que nota(s)
// hayan cubierto -- un solo pago puede aparecer repartido entre varias
// notas, agrupado por grupoKey.
export async function obtenerPagosDeCliente(clienteId: string): Promise<GrupoPagoCliente[]> {
  const res = await fetch(`${API_URL}/cartera/clientes/${clienteId}/pagos`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudieron cargar los pagos del cliente');
  }
  return res.json();
}

// Cancela TODOS los renglones de un mismo pago (grupoKey), aunque hayan
// cubierto varias notas -- revierte cada una.
export async function cancelarGrupoPago(
  grupoKey: string
) {
  return conAutorizacion(async (autorizacion) => {
    const res = await fetch(`${API_URL}/cartera/grupos-pago/${grupoKey}/cancelar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headerAuth() },
      body: JSON.stringify({ autorizacion }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
    return data;
  });
}

export interface AsignacionPagoMultiple {
  ventaId: string;
  monto: number;
}

export interface DetallePagoMultiNota {
  ventaId: string;
  folio: number;
  monto: number;
  saldoNotaRestante: number;
}

export interface ResultadoPagoMultiNota {
  detalle: DetallePagoMultiNota[];
  totalPagado: number;
  saldoTotalCliente: number;
}

// pagos: uno o mas {monto, metodoPago} -- el pago recibido tambien se
// puede repartir entre efectivo y transferencia, igual que un abono a una
// sola nota. fotoComprobante: obligatoria si alguno es por transferencia.
export async function registrarPagoMultiNota(
  clienteId: string,
  asignaciones: AsignacionPagoMultiple[],
  pagos: { monto: number; metodoPago: string }[],
  fotoComprobante?: File
): Promise<ResultadoPagoMultiNota> {
  const cuerpo = new FormData();
  cuerpo.append('asignaciones', JSON.stringify(asignaciones));
  cuerpo.append('pagos', JSON.stringify(pagos));
  if (fotoComprobante) cuerpo.append('foto', fotoComprobante);

  const res = await fetch(`${API_URL}/cartera/clientes/${clienteId}/pagos`, {
    method: 'POST',
    headers: headerAuth(),
    body: cuerpo,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

// ---------- RESPALDOS (solo administradores) ----------

export interface BackupInfo {
  key: string;
  fecha: string;
  tamano: number;
  tipo: 'manual' | 'automatico' | 'pre-restauracion';
}

export async function obtenerBackups(): Promise<BackupInfo[]> {
  const res = await fetch(`${API_URL}/admin/backups`, { headers: headerAuth() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export async function crearBackupManual(): Promise<BackupInfo> {
  const res = await fetch(`${API_URL}/admin/backups`, { method: 'POST', headers: headerAuth() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export async function eliminarBackup(key: string): Promise<void> {
  const res = await fetch(`${API_URL}/admin/backups?key=${encodeURIComponent(key)}`, {
    method: 'DELETE',
    headers: headerAuth(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'Error del servidor');
  }
}

export async function restaurarBackup(key: string, confirmacion: string): Promise<void> {
  const res = await fetch(`${API_URL}/admin/backups/restaurar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ key, confirmacion }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
}

/** Descarga el respaldo directo al dispositivo (no se puede usar un link normal porque la ruta exige el token de sesion). */
export async function descargarBackup(key: string): Promise<void> {
  const res = await fetch(`${API_URL}/admin/backups/descargar?key=${encodeURIComponent(key)}`, {
    headers: headerAuth(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo descargar el respaldo');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = key.split('/').pop() || 'respaldo.dump';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ---------- NOTIFICACIONES PUSH ----------

export async function obtenerVapidPublicKey(): Promise<string> {
  const res = await fetch(`${API_URL}/push/vapid-public-key`, { headers: headerAuth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'Las notificaciones push no estan disponibles');
  }
  const data = await res.json();
  return data.publicKey;
}

export async function suscribirsePush(suscripcion: PushSubscription): Promise<void> {
  const res = await fetch(`${API_URL}/push/suscribirse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(suscripcion.toJSON()),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, 'No se pudo activar las notificaciones');
  }
}

export async function desuscribirsePush(endpoint: string): Promise<void> {
  await fetch(`${API_URL}/push/desuscribirse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ endpoint }),
  });
}

// ---------- PROSPECTOS ----------

export const ORIGENES_PROSPECTO = [
  { valor: 'visita', etiqueta: 'Visita en persona' },
  { valor: 'anuncio', etiqueta: 'Anuncio (Facebook / Instagram)' },
  { valor: 'redes', etiqueta: 'Redes / WhatsApp (sin anuncio)' },
  { valor: 'recomendacion', etiqueta: 'Recomendación' },
  { valor: 'otro', etiqueta: 'Otro' },
] as const;

export const NIVELES_INTERES = [
  { valor: 'alto', etiqueta: 'Alto' },
  { valor: 'medio', etiqueta: 'Medio' },
  { valor: 'bajo', etiqueta: 'Bajo' },
] as const;

export const TIPOS_NOTA_PROSPECTO = [
  { valor: 'visita', etiqueta: 'Visita' },
  { valor: 'llamada', etiqueta: 'Llamada' },
  { valor: 'whatsapp', etiqueta: 'WhatsApp' },
  { valor: 'redes', etiqueta: 'Redes' },
  { valor: 'nota', etiqueta: 'Nota' },
] as const;

export type EstadoProspecto = 'activo' | 'convertido' | 'descartado';

interface ProspectoBase {
  id: string;
  nombre: string;
  nombreContacto: string | null;
  telefono: string | null;
  colonia: string | null;
  ciudad: string | null;
  googleMapsUrl: string | null;
  origen: string;
  interes: string | null;
  nivelInteres: string;
  estado: EstadoProspecto;
  // ISO a medianoche local del dia agendado; null = sin seguimiento.
  proximoContacto: string | null;
  motivoContacto: string | null;
  motivoDescarte: string | null;
  clienteId: string | null;
  cliente: { id: string; nombre: string } | null;
  convertidoEn: string | null;
  registradoPorNombre: string;
  creadoEn: string;
  actualizadoEn: string;
}

export interface ProspectoResumen extends ProspectoBase {
  ultimoContacto: { tipo: string; texto: string; creadoEn: string } | null;
  totalNotas: number;
}

export interface NotaProspecto {
  id: string;
  tipo: string;
  texto: string;
  creadoEn: string;
  autorId: string;
  autorNombre: string;
}

export interface ProspectoDetalle extends ProspectoBase {
  notas: NotaProspecto[];
}

// Lo que manda el formulario: proximoContacto como "YYYY-MM-DD" o null.
export interface DatosProspectoForm {
  nombre?: string;
  nombreContacto?: string | null;
  telefono?: string | null;
  colonia?: string | null;
  ciudad?: string | null;
  googleMapsUrl?: string | null;
  origen?: string;
  interes?: string | null;
  nivelInteres?: string;
  estado?: EstadoProspecto;
  proximoContacto?: string | null;
  motivoContacto?: string | null;
  motivoDescarte?: string | null;
}

async function pedirProspectos<T>(ruta: string, mensajeError: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${ruta}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...headerAuth(), ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw errorDelServidor(res.status, data, mensajeError);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export function obtenerProspectos(estado: EstadoProspecto | 'todos' = 'activo'): Promise<ProspectoResumen[]> {
  return pedirProspectos(`/prospectos?estado=${estado}`, 'No se pudieron cargar los prospectos');
}

export function obtenerProspectosDeHoy(): Promise<ProspectoResumen[]> {
  return pedirProspectos('/prospectos/hoy', 'No se pudieron cargar los seguimientos de hoy');
}

export function obtenerProspecto(id: string): Promise<ProspectoDetalle> {
  return pedirProspectos(`/prospectos/${id}`, 'No se pudo cargar el prospecto');
}

export function crearProspecto(datos: DatosProspectoForm & { notaInicial?: string }): Promise<ProspectoDetalle> {
  return pedirProspectos('/prospectos', 'No se pudo guardar el prospecto', { method: 'POST', body: JSON.stringify(datos) });
}

export function actualizarProspecto(id: string, datos: DatosProspectoForm): Promise<ProspectoDetalle> {
  return pedirProspectos(`/prospectos/${id}`, 'No se pudo actualizar el prospecto', { method: 'PUT', body: JSON.stringify(datos) });
}

export function agregarNotaProspecto(
  id: string,
  datos: { tipo: string; texto: string; proximoContacto?: string | null; motivoContacto?: string | null }
): Promise<ProspectoDetalle> {
  return pedirProspectos(`/prospectos/${id}/notas`, 'No se pudo guardar la nota', { method: 'POST', body: JSON.stringify(datos) });
}

export function eliminarNotaProspecto(notaId: string): Promise<void> {
  return pedirProspectos(`/prospectos/notas/${notaId}`, 'No se pudo borrar la nota', { method: 'DELETE' });
}

export function convertirProspectoEnCliente(
  id: string,
  telefono?: string
): Promise<{ clienteId: string; clienteNombre: string; yaExistia: boolean }> {
  return pedirProspectos(`/prospectos/${id}/convertir`, 'No se pudo convertir en cliente', {
    method: 'POST',
    body: JSON.stringify({ telefono }),
  });
}

export function eliminarProspecto(id: string): Promise<void> {
  return pedirProspectos(`/prospectos/${id}`, 'No se pudo eliminar el prospecto', { method: 'DELETE' });
}

// ---------- CONEXION DE WHATSAPP (solo administradores) ----------

export interface ConexionWhatsapp {
  wabaId: string;
  phoneNumberId: string;
  datasetId: string | null;
  conectadoEn: string;
  sincronizadoEn: string | null;
  ultimoError: string | null;
  // false = numero dado de alta directo en la API (sin app del celular).
  coexistencia: boolean;
}

export interface EstadoWhatsapp {
  // null = falta configurar la app de Meta en el servidor.
  configurado: { appId: string; configId: string; apiVersion: string } | null;
  conexion: ConexionWhatsapp | null;
}

export async function obtenerEstadoWhatsapp(): Promise<EstadoWhatsapp> {
  const res = await fetch(`${API_URL}/admin/whatsapp`, { headers: headerAuth() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export async function conectarWhatsapp(codigo: string, wabaId: string, phoneNumberId: string): Promise<ConexionWhatsapp> {
  const res = await fetch(`${API_URL}/admin/whatsapp/conectar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ codigo, wabaId, phoneNumberId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export async function conectarWhatsappConToken(token: string, wabaId: string, phoneNumberId: string): Promise<ConexionWhatsapp> {
  const res = await fetch(`${API_URL}/admin/whatsapp/conectar-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ token, wabaId, phoneNumberId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export async function completarConexionWhatsapp(): Promise<ConexionWhatsapp> {
  const res = await fetch(`${API_URL}/admin/whatsapp/completar`, { method: 'POST', headers: headerAuth() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

// Como ve Meta el numero conectado (campos de Graph API).
export interface EstadoNumeroWhatsapp {
  display_phone_number?: string;
  verified_name?: string;
  name_status?: string;
  status?: string;
  platform_type?: string;
  quality_rating?: string;
  code_verification_status?: string;
}

export async function obtenerEstadoNumeroWhatsapp(): Promise<EstadoNumeroWhatsapp | null> {
  const res = await fetch(`${API_URL}/admin/whatsapp/numero`, { headers: headerAuth() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export async function registrarNumeroWhatsapp(pin: string): Promise<EstadoNumeroWhatsapp | null> {
  const res = await fetch(`${API_URL}/admin/whatsapp/registrar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ pin }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

// ---------- CHATS DE WHATSAPP (numero de los anuncios) ----------

export interface ResumenChat {
  id: string;
  telefono: string;
  nombre: string | null;
  // Nombre de perfil de WhatsApp (nombre es el guardado por nosotros, si hay).
  nombrePerfil?: string | null;
  cliente: { id: string; nombre: string } | null;
  ultimoMensajeEn: string;
  ultimoTexto: string | null;
  noLeidos: number;
  anuncio: string | null;
  // null = pasaron mas de 24 h desde el ultimo mensaje del cliente.
  ventanaHasta: string | null;
}

export interface MensajeChat {
  id: string;
  entrante: boolean;
  tipo: string;
  texto: string | null;
  mediaId: string | null;
  mediaMime: string | null;
  nombreArchivo: string | null;
  estado: string | null;
  error: string | null;
  usuarioNombre: string | null;
  waId: string | null;
  // wamid del mensaje al que responde (para mostrar la cita).
  contextoWaId: string | null;
  reaccionCliente: string | null;
  reaccionNegocio: string | null;
  // Solo en el POS: fijado arriba del chat y destacado con estrella.
  fijadoEn: string | null;
  destacado: boolean;
  enviadoEn: string;
}

export interface ChatAbierto {
  chat: Omit<ResumenChat, 'ultimoMensajeEn' | 'ultimoTexto' | 'noLeidos'>;
  mensajes: MensajeChat[];
}

export async function listarChatsWhatsapp(): Promise<ResumenChat[]> {
  const res = await fetch(`${API_URL}/whatsapp/chats`, { headers: headerAuth() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export async function chatsNoLeidosWhatsapp(): Promise<number> {
  const res = await fetch(`${API_URL}/whatsapp/no-leidos`, { headers: headerAuth() });
  const data = await res.json().catch(() => ({}));
  return res.ok ? Number(data.total) || 0 : 0;
}

export async function abrirChatWhatsapp(id: string): Promise<ChatAbierto> {
  const res = await fetch(`${API_URL}/whatsapp/chats/${encodeURIComponent(id)}`, { headers: headerAuth() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export async function enviarMensajeWhatsapp(id: string, texto: string, respondeA?: string | null): Promise<MensajeChat> {
  const res = await fetch(`${API_URL}/whatsapp/chats/${encodeURIComponent(id)}/mensajes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ texto, respondeA: respondeA ?? null }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

/** Foto/audio/documento de un mensaje como URL local (blob:), porque necesita el token. */
export async function mediaWhatsappUrl(mediaId: string): Promise<string> {
  const res = await fetch(`${API_URL}/whatsapp/media/${encodeURIComponent(mediaId)}`, { headers: headerAuth() });
  if (!res.ok) throw new Error('No se pudo cargar el archivo.');
  return URL.createObjectURL(await res.blob());
}

/** Foto, video, documento o nota de voz. */
export async function enviarArchivoWhatsapp(
  id: string,
  archivo: Blob,
  nombre: string,
  opciones: { texto?: string; respondeA?: string | null; notaDeVoz?: boolean } = {},
): Promise<MensajeChat> {
  const form = new FormData();
  form.append('archivo', archivo, nombre);
  if (opciones.texto) form.append('texto', opciones.texto);
  if (opciones.respondeA) form.append('respondeA', opciones.respondeA);
  if (opciones.notaDeVoz) form.append('notaDeVoz', '1');
  const res = await fetch(`${API_URL}/whatsapp/chats/${encodeURIComponent(id)}/archivo`, {
    method: 'POST',
    headers: headerAuth(),
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

/** Pone una reaccion (emoji) a un mensaje; con '' se quita. */
export async function reaccionarWhatsapp(chatId: string, mensajeId: string, emoji: string): Promise<void> {
  const res = await fetch(
    `${API_URL}/whatsapp/chats/${encodeURIComponent(chatId)}/mensajes/${encodeURIComponent(mensajeId)}/reaccion`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headerAuth() },
      body: JSON.stringify({ emoji }),
    },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
}

/** Fijar, destacar o eliminar (solo en el POS) un mensaje. */
export async function marcarMensajeWhatsapp(
  chatId: string,
  mensajeId: string,
  cambios: { fijado?: boolean; destacado?: boolean; eliminado?: boolean },
): Promise<void> {
  const res = await fetch(`${API_URL}/whatsapp/chats/${encodeURIComponent(chatId)}/mensajes/${encodeURIComponent(mensajeId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(cambios),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
}

export async function reenviarMensajeWhatsapp(chatId: string, mensajeId: string, destinoChatId: string): Promise<void> {
  const res = await fetch(
    `${API_URL}/whatsapp/chats/${encodeURIComponent(chatId)}/mensajes/${encodeURIComponent(mensajeId)}/reenviar`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headerAuth() },
      body: JSON.stringify({ destinoChatId }),
    },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
}

// ---------- CONTACTOS Y PLANTILLAS DE WHATSAPP ----------

/** Agrega un contacto (o renombra uno existente) y devuelve el id de su chat. */
export async function agregarContactoWhatsapp(telefono: string, nombre: string): Promise<{ id: string }> {
  const res = await fetch(`${API_URL}/whatsapp/contactos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ telefono, nombre }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export async function renombrarChatWhatsapp(id: string, nombre: string): Promise<void> {
  const res = await fetch(`${API_URL}/whatsapp/chats/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ nombre }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
}

export interface PlantillaWhatsapp {
  nombre: string;
  idioma: string;
  // APPROVED | PENDING | REJECTED | PAUSED | DISABLED ...
  estado: string;
  categoria: string;
  encabezado: string | null;
  cuerpo: string;
  pie: string | null;
  botones: string[];
  variables: number;
  soportada: boolean;
  motivoRechazo: string | null;
}

export async function listarPlantillasWhatsapp(): Promise<PlantillaWhatsapp[]> {
  const res = await fetch(`${API_URL}/whatsapp/plantillas`, { headers: headerAuth() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export async function crearPlantillaWhatsapp(datos: {
  nombre: string;
  categoria: 'MARKETING' | 'UTILITY';
  cuerpo: string;
  ejemplos: string[];
}): Promise<{ nombre: string; estado: string }> {
  const res = await fetch(`${API_URL}/whatsapp/plantillas`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify(datos),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
  return data;
}

export async function enviarPlantillaWhatsapp(chatId: string, nombre: string, idioma: string, parametros: string[]): Promise<void> {
  const res = await fetch(`${API_URL}/whatsapp/chats/${encodeURIComponent(chatId)}/plantilla`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
    body: JSON.stringify({ nombre, idioma, parametros }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw errorDelServidor(res.status, data, 'Error del servidor');
}

// ---------- CANCELAR GASTOS Y DEPOSITOS ----------

async function postCancelar(url: string) {
  return conAutorizacion(async (autorizacion) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headerAuth() },
      body: JSON.stringify({ autorizacion }),
    });
    return manejarRespuesta(res);
  });
}

export const cancelarGasto = (gastoId: string): Promise<{ corteRecalculado?: string | null }> =>
  postCancelar(`${API_URL}/gastos/${gastoId}/cancelar`);
export const cancelarDeposito = (depositoId: string) => postCancelar(`${API_URL}/depositos/${depositoId}/cancelar`);

// ---------- TARJETA DE CREDITO (solo administrador) ----------

export interface CargoTarjetaCredito {
  id: string;
  fecha: string;
  concepto: string;
  monto: number;
  categoria: string;
  tieneFoto: boolean;
  registradoPor: string;
}

export interface PagoTarjetaCredito {
  id: string;
  fecha: string;
  monto: number;
  notas: string | null;
  tieneFoto: boolean;
  registradoPor: string;
  cancelado: boolean;
  canceladoEn: string | null;
}

export interface ResumenTarjetaCredito {
  // Puede ser negativo (saldo a favor en la tarjeta).
  deuda: number;
  cargos: CargoTarjetaCredito[];
  pagos: PagoTarjetaCredito[];
}

export async function obtenerTarjetaCredito(): Promise<ResumenTarjetaCredito> {
  const res = await fetchServidor(`${API_URL}/tarjeta-credito`, { headers: headerAuth() });
  return manejarRespuesta(res);
}

// El servidor responde 400 con `error` (mensaje listo para mostrar) y `code`
// (FOTO_REQUERIDA, MONTO_INVALIDO, PAGO_MAYOR_QUE_DEUDA, SALDO_BANCO_INSUFICIENTE).
export async function registrarPagoTarjeta(monto: string, notas: string, foto: File): Promise<PagoTarjetaCredito> {
  const cuerpo = new FormData();
  cuerpo.append('monto', monto);
  if (notas.trim()) cuerpo.append('notas', notas.trim());
  cuerpo.append('foto', foto);
  const res = await fetchServidor(`${API_URL}/tarjeta-credito/pagos`, {
    method: 'POST',
    headers: headerAuth(),
    body: cuerpo,
  });
  return manejarRespuesta(res);
}

export async function obtenerComprobanteFotoPagoTarjeta(pagoId: string): Promise<Blob> {
  const res = await fetchServidor(`${API_URL}/tarjeta-credito/pagos/${pagoId}/comprobante`, { headers: headerAuth() });
  if (!res.ok) throw new Error('No se pudo cargar la foto del comprobante.');
  return res.blob();
}

export const cancelarPagoTarjeta = (pagoId: string) => postCancelar(`${API_URL}/tarjeta-credito/pagos/${pagoId}/cancelar`);

// ---------- AUTORIZACIONES ----------

export interface AutorizacionPendiente {
  id: string;
  tipo: 'venta_bajo_costo' | 'cancelacion' | 'ajuste_inventario' | 'correccion';
  descripcion: string;
  detalle: Record<string, any> | null;
  solicitadoPor: string;
  creadaEn: string;
  expiraEn: string;
  tieneCodigo: boolean;
}

export async function listarAutorizacionesPendientes(): Promise<AutorizacionPendiente[]> {
  const res = await fetch(`${API_URL}/autorizaciones/pendientes`, { headers: headerAuth() });
  return manejarRespuesta(res);
}

async function postAutorizacion(id: string, accion: 'aprobar' | 'rechazar' | 'codigo' | 'cancelar') {
  const res = await fetch(`${API_URL}/autorizaciones/${id}/${accion}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headerAuth() },
  });
  return manejarRespuesta(res);
}

export const aprobarAutorizacion = (id: string) => postAutorizacion(id, 'aprobar');
export const rechazarAutorizacion = (id: string) => postAutorizacion(id, 'rechazar');
export const generarCodigoAutorizacion = (id: string): Promise<{ codigo: string; expiraEn: string }> =>
  postAutorizacion(id, 'codigo');
export const cancelarSolicitudAutorizacion = (id: string) => postAutorizacion(id, 'cancelar');

export async function estadoSolicitudAutorizacion(
  id: string
): Promise<{ id: string; estado: 'pendiente' | 'aprobada' | 'rechazada' | 'usada' | 'caducada' | 'cancelada'; resueltaPor: string | null }> {
  const res = await fetch(`${API_URL}/autorizaciones/${id}`, { headers: headerAuth() });
  return manejarRespuesta(res);
}
