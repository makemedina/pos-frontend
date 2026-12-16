// Autorizacion desde el celular de quien pide.
//
// Cuando algo necesita permiso de un administrador (vender bajo costo,
// cancelar algo de otro dia, ajustes, correcciones), el servidor no lo hace:
// contesta REQUIERE_AUTORIZACION con la solicitud que creo. Aqui se abre la
// ventanita de espera (EsperaAutorizacion.tsx) y, cuando aprueban o dictan
// el codigo, se vuelve a mandar EXACTAMENTE lo mismo con la aprobacion.
//
// Quien puede autorizar nunca ve esto: el servidor le aprueba lo suyo.

export interface SolicitudAutorizacion {
  id: string;
  descripcion: string;
  expiraEn: string;
}

/** Lo que se manda de vuelta al servidor junto con la accion. */
export interface CredencialAutorizacion {
  solicitudId: string;
  codigo?: string;
}

/** La ventanita: resuelve con la credencial, o falla si cancelan, rechazan o caduca. */
export type EsperarAutorizacion = (solicitud: SolicitudAutorizacion, aviso?: string) => Promise<CredencialAutorizacion>;

let esperarEnPantalla: EsperarAutorizacion | null = null;

/** App.tsx registra aqui la ventanita de espera. */
export function registrarEsperaAutorizacion(fn: EsperarAutorizacion | null) {
  esperarEnPantalla = fn;
}

export class AutorizacionCanceladaError extends Error {
  constructor(mensaje = 'Se canceló la solicitud de autorización.') {
    super(mensaje);
  }
}

const MAX_VUELTAS = 8;

/**
 * Manda la accion; si el servidor pide autorizacion, espera la aprobacion y
 * la vuelve a mandar con ella. Si cambio algo, el servidor pide una nueva y
 * se vuelve a esperar. Si el codigo estaba mal, se vuelve a pedir el codigo.
 */
export async function conAutorizacion<T>(
  enviar: (autorizacion?: CredencialAutorizacion) => Promise<T>,
  esperar: () => EsperarAutorizacion | null = () => esperarEnPantalla
): Promise<T> {
  let credencial: CredencialAutorizacion | undefined;
  let solicitud: SolicitudAutorizacion | undefined;
  let aviso: string | undefined;

  for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
    try {
      return await enviar(credencial);
    } catch (err: any) {
      if (err?.code === 'REQUIERE_AUTORIZACION' && err.solicitud?.id) {
        // Primera vez: no hace falta aviso, la ventanita ya explica. Despues
        // (cambio algo o todavia no aprueban) se muestra lo que dijo el servidor.
        aviso = vuelta > 0 ? err.message : undefined;
        solicitud = err.solicitud;
      } else if (err?.code === 'AUTORIZACION_RECHAZADA' && credencial?.codigo && solicitud && /código/i.test(err.message)) {
        aviso = err.message; // codigo mal: se vuelve a pedir
      } else {
        throw err;
      }
      const ventanita = esperar();
      if (!ventanita) throw err;
      credencial = await ventanita(solicitud!, aviso);
    }
  }
  throw new Error('No se pudo completar la autorización. Intenta de nuevo.');
}

/** Error de la autorizacion (cancelada, rechazada o caducada): su mensaje ya explica que paso. */
export function esErrorDeAutorizacion(err: any): boolean {
  return (
    err instanceof AutorizacionCanceladaError ||
    err?.code === 'AUTORIZACION_RECHAZADA' ||
    err?.code === 'REQUIERE_AUTORIZACION'
  );
}
