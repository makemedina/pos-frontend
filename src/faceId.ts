import {
  startAuthentication,
  startRegistration,
  platformAuthenticatorIsAvailable,
  WebAuthnAbortService,
} from '@simplewebauthn/browser';
import {
  faceIdActivar,
  faceIdEntrar,
  faceIdOpcionesActivar,
  faceIdOpcionesEntrar,
  type DispositivoFaceId,
  type UsuarioSesion,
} from './api';

// Logica de "Entrar con Face ID" (passkeys / WebAuthn) sin pantalla.
// Login.tsx y FaceIdModal.tsx solo la usan. Todos los mensajes salen en
// español: nunca se muestran los textos en ingles de la libreria.

// ---------- NOMBRES SEGUN EL DISPOSITIVO ----------

const esIpad = (ua: string, puntos: number) =>
  /iPad/.test(ua) || (/Macintosh/.test(ua) && puntos > 1);

/**
 * Como se llama la biometria del aparato. iPadOS se anuncia como Macintosh,
 * y lo unico que lo delata es que tiene pantalla tactil (una Mac no).
 */
export function nombreBiometria(
  userAgent: string = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  maxTouchPoints: number = typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
): string {
  if (/iPhone|iPod/.test(userAgent) || esIpad(userAgent, maxTouchPoints)) return 'Face ID';
  if (/Macintosh|Mac OS X/.test(userAgent)) return 'Touch ID';
  return 'huella o rostro';
}

/** Igual que nombreBiometria pero con mayuscula inicial, para botones y menus. */
export function etiquetaBiometria(): string {
  const n = nombreBiometria();
  return n.charAt(0).toUpperCase() + n.slice(1);
}

/** Nombre corto del aparato, para reconocerlo en la lista de dispositivos activados. */
export function nombreDispositivo(
  userAgent: string = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  maxTouchPoints: number = typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
): string {
  if (/iPhone|iPod/.test(userAgent)) return 'iPhone';
  if (esIpad(userAgent, maxTouchPoints)) return 'iPad';
  if (/Macintosh|Mac OS X/.test(userAgent)) return 'Mac';
  if (/Android/.test(userAgent)) return 'Android';
  if (/Windows/.test(userAgent)) return 'Windows';
  return 'Dispositivo';
}

// ---------- MARCA "ESTE DISPOSITIVO LO ACTIVO" ----------
// El boton de entrar solo se ve si esta marca existe: sin passkey guardada,
// iOS abre una hoja confusa con un codigo QR. Guarda el id que devolvio el
// servidor al activar (para saber cual de la lista es este aparato); '1' si
// no se conoce. Va en try/catch porque localStorage puede estar bloqueado.

const MARCA = 'pos_faceid_activo';

export function leerMarcaFaceId(): string | null {
  try {
    return localStorage.getItem(MARCA);
  } catch {
    return null;
  }
}

export function ponerMarcaFaceId(id: string = '1'): void {
  try {
    localStorage.setItem(MARCA, id);
  } catch {
    // sin almacenamiento: simplemente no se mostrara el boton
  }
}

export function quitarMarcaFaceId(): void {
  try {
    localStorage.removeItem(MARCA);
  } catch {
    // nada que quitar
  }
}

/** ¿Se debe ofrecer el boton de entrar con Face ID en este aparato? */
export async function puedeEntrarConFaceId(): Promise<boolean> {
  if (!leerMarcaFaceId()) return false;
  return puedeUsarFaceId();
}

/** ¿Tiene este aparato rostro o huella para passkeys? (para ofrecer activarlo) */
export async function puedeUsarFaceId(): Promise<boolean> {
  try {
    return await platformAuthenticatorIsAvailable();
  } catch {
    return false;
  }
}

// Numero del intento de entrar en curso. WebAuthnAbortService solo cancela
// si la hoja del sistema ya esta abierta; si aun se piden las opciones al
// servidor, la hoja aparecería después. Cancelar sube el contador y cada
// paso de entrarConFaceId revisa que su intento siga vigente.
let intentoActual = 0;

/** Cancela el intento pendiente (p. ej. cuando el usuario manda el PIN o se cierra el login). */
export function cancelarFaceId(): void {
  intentoActual++;
  try {
    WebAuthnAbortService.cancelCeremony();
  } catch {
    // no habia ceremonia
  }
}

// ---------- ERRORES ----------

// Cancelar la hoja del sistema (o que el navegador la rechace por no venir
// de un toque) no es un error: no se muestra nada.
function fueCancelado(err: any): boolean {
  const nombres = ['NotAllowedError', 'AbortError'];
  return (
    nombres.includes(err?.name) ||
    nombres.includes(err?.cause?.name) ||
    err?.code === 'ERROR_CEREMONY_ABORTED'
  );
}

function yaTeniaLaPasskey(err: any): boolean {
  return (
    err?.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' ||
    err?.name === 'InvalidStateError' ||
    err?.cause?.name === 'InvalidStateError'
  );
}

// Los errores del servidor y de red ya traen mensaje en español; cualquier
// otro (libreria, navegador) se cambia por uno propio.
function esErrorNuestro(err: any): boolean {
  return typeof err?.status === 'number' || err?.sinConexion === true;
}

function errorEnEspanol(err: any, mensaje: string): Error {
  return esErrorNuestro(err) ? err : new Error(mensaje);
}

export const MENSAJE_FACEID_ENTRAR_FALLO = 'No se pudo entrar con Face ID. Usa tu teléfono y PIN.';
export const MENSAJE_FACEID_ACTIVAR_FALLO = 'No se pudo activar en este dispositivo. Intenta de nuevo.';

// ---------- ENTRAR ----------

/**
 * Entra con rostro o huella. Devuelve el usuario, o null si se canceló
 * (sin error). `alVerificar` avisa que empieza la verificacion final con el
 * servidor (ya no se puede cancelar). Con cualquier otro fallo lanza un Error con mensaje en español.
 */
export async function entrarConFaceId(alVerificar?: () => void): Promise<UsuarioSesion | null> {
  const mio = ++intentoActual;
  try {
    const optionsJSON = await faceIdOpcionesEntrar();
    if (mio !== intentoActual) return null; // cancelado mientras se pedian las opciones
    const respuesta = await startAuthentication({ optionsJSON });
    if (mio !== intentoActual) return null; // cancelado con la hoja abierta
    // Desde aqui ya no se puede cancelar: la pantalla bloquea el PIN para
    // que no se guarden dos sesiones una sobre otra.
    alVerificar?.();
    const { usuario } = await faceIdEntrar(respuesta);
    return usuario;
  } catch (err: any) {
    if (fueCancelado(err)) return null;
    if (err?.code === 'FACEID_NO_ACTIVO') {
      // El servidor ya no conoce este aparato: se esconde el boton.
      quitarMarcaFaceId();
      throw err;
    }
    throw errorEnEspanol(err, MENSAJE_FACEID_ENTRAR_FALLO);
  }
}

// ---------- ACTIVAR ----------

export type ResultadoActivar =
  | { estado: 'activado'; dispositivo: DispositivoFaceId }
  | { estado: 'yaEstaba' };

/**
 * Activa Face ID en este aparato (pide el PIN al servidor). Devuelve null si
 * se canceló. Un PIN incorrecto llega como error 403 del servidor: no cierra
 * la sesion (solo un 401 lo hace).
 * En iOS startRegistration debe correr dentro del toque: entre el clic y la
 * llamada solo va el fetch de las opciones; no se agregan mas esperas.
 */
export async function activarFaceId(pin: string): Promise<ResultadoActivar | null> {
  try {
    const optionsJSON = await faceIdOpcionesActivar(pin);
    const respuesta = await startRegistration({ optionsJSON });
    const dispositivo = await faceIdActivar(respuesta, nombreDispositivo());
    ponerMarcaFaceId(dispositivo.id);
    return { estado: 'activado', dispositivo };
  } catch (err: any) {
    if (yaTeniaLaPasskey(err) && !esErrorNuestro(err)) {
      // La passkey ya estaba guardada en este aparato: basta con la marca.
      if (!leerMarcaFaceId()) ponerMarcaFaceId();
      return { estado: 'yaEstaba' };
    }
    if (fueCancelado(err)) return null;
    throw errorEnEspanol(err, MENSAJE_FACEID_ACTIVAR_FALLO);
  }
}
