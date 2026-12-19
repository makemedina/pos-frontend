// Cobrar una venta: decide si se manda al servidor, si se confirma una
// cotizacion, si se guarda en el celular sin internet, y que error mostrar.
// La pantalla (App.tsx) solo pinta lo que regresa: mensaje, recibo y carrito.
import {
  confirmarCotizacion,
  convertirPedido,
  registrarVentaConAutorizacion,
  subirComprobanteTransferenciaVenta,
  type VarianteCatalogo,
} from './api';
import type { ItemCarrito } from './Carrito';
import { descontarStockLocal, encolarVenta } from './offline';
import { AutorizacionCanceladaError } from './autorizacion';
import { redondearKg } from './formato';

export interface DatosCobro {
  clienteId: string;
  clienteNombre: string;
  clienteTelefono: string;
  esCredito: boolean;
  pagos: { monto: number; metodoPago: string }[];
  cargoDomicilio: number;
  motivoAutorizacion?: string;
  fotoComprobante?: File;
}

export type ResultadoCobro =
  | { tipo: 'vendida'; venta: any; saldoTotalCliente?: unknown; avisoFoto: string }
  | { tipo: 'guardada_sin_internet'; total: number; avisoFoto: string }
  | { tipo: 'error'; mensaje: string; cotizacionYaResuelta?: boolean; pedidoYaResuelto?: boolean };

// Lo que usa cobrarVenta de afuera; las pruebas lo cambian por versiones falsas.
export const dependenciasReales = {
  registrarVenta: registrarVentaConAutorizacion,
  confirmarCotizacion,
  convertirPedido,
  subirComprobanteTransferenciaVenta,
  encolarVenta,
  descontarStockLocal,
};
type Dependencias = typeof dependenciasReales;

/** Un renglon vendido por debajo del costo necesita autorizacion de un administrador. */
export function renglonRequiereAutorizacion(i: ItemCarrito) {
  if (i.bajoCosto !== undefined) return i.bajoCosto;
  return i.costoLote !== null && i.precioUnitario < i.costoLote;
}

export function totalDeVenta(carrito: ItemCarrito[], cargoDomicilio: number) {
  return carrito.reduce((acc, i) => acc + i.cantidad * i.precioUnitario, 0) + cargoDomicilio;
}

/** Sin internet solo se vende lo que alcanza segun la copia del catalogo guardada en el celular. */
export function productoSinStockSuficiente(carrito: ItemCarrito[], catalogo: VarianteCatalogo[]): string | null {
  const pedidoPorVariante = new Map<string, number>();
  for (const i of carrito) {
    pedidoPorVariante.set(i.varianteId, (pedidoPorVariante.get(i.varianteId) ?? 0) + i.cantidad);
  }
  for (const [varianteId, cantidadPedida] of pedidoPorVariante) {
    const variante = catalogo.find((v) => v.id === varianteId);
    if (!variante || redondearKg(cantidadPedida) > redondearKg(variante.stockDisponible)) return variante?.producto ?? 'este producto';
  }
  return null;
}

/**
 * Regla del dueño: un pago por transferencia lleva foto. Sin internet no se
 * puede guardar la foto, asi que ahi no se bloquea (se agrega despues en Cartera).
 */
export function faltaFotoTransferencia({
  montoTransferencia,
  foto,
  enLinea,
}: {
  montoTransferencia: number;
  foto: File | null | undefined;
  enLinea: boolean;
}): boolean {
  return montoTransferencia > 0 && !foto && enLinea;
}

/** El servidor no contesto (sin internet): el error no trae status ni code. */
export function esFalloDeRed(err: any) {
  return !err?.status && !err?.code;
}

export function mensajeDeErrorDelServidor(err: any): string {
  switch (err?.code) {
    case 'STOCK_INSUFICIENTE':
      return 'No hay stock suficiente para completar la venta.';
    case 'REQUIERE_AUTORIZACION':
    case 'AUTORIZACION_RECHAZADA':
    case 'MOTIVO_REQUERIDO':
      return err.message;
    case 'CLIENTE_SIN_CREDITO':
      return 'Este cliente no tiene autorizado comprar a credito.';
    case 'COTIZACION_YA_RESUELTA':
      return 'Esta cotización ya se confirmó o canceló desde otro lado.';
    case 'PEDIDO_YA_RESUELTO':
      return 'Este pedido ya se convirtió o canceló desde otro lado.';
    default:
      return 'Ocurrio un error al registrar la venta.';
  }
}

export async function cobrarVenta(
  entrada: { carrito: ItemCarrito[]; datos: DatosCobro; cotizacionId: string | null; pedidoId?: string | null; catalogo: VarianteCatalogo[] },
  dep: Dependencias = dependenciasReales
): Promise<ResultadoCobro> {
  const { carrito, datos, cotizacionId, catalogo } = entrada;
  const pedidoId = entrada.pedidoId ?? null;
  try {
    // Si ya se envio una cotizacion para este carrito, confirmarla la
    // convierte en venta real (mismo FIFO/autorizacion que una venta
    // normal) en vez de crear una venta suelta y dejarla pendiente.
    // Un pedido se convierte en venta con los kilos reales (misma
    // autorizacion y cobro que una venta normal).
    const resultado = pedidoId
      ? await dep.convertirPedido(pedidoId, {
          clienteId: datos.clienteId,
          items: carrito.map((i) => ({
            varianteId: i.varianteId,
            cantidad: i.cantidad,
            precioUnitario: i.precioUnitario,
          })),
          motivoAutorizacion: datos.motivoAutorizacion,
          esCredito: datos.esCredito,
          pagos: datos.pagos,
          cargoDomicilio: datos.cargoDomicilio,
        })
      : cotizacionId
      ? await dep.confirmarCotizacion(cotizacionId, {
          esCredito: datos.esCredito,
          pagos: datos.pagos,
          cargoDomicilio: datos.cargoDomicilio,
          motivoAutorizacion: datos.motivoAutorizacion,
        })
      : await dep.registrarVenta({
          clienteId: datos.clienteId,
          items: carrito.map((i) => ({
            varianteId: i.varianteId,
            cantidad: i.cantidad,
            precioUnitario: i.precioUnitario,
          })),
          motivoAutorizacion: datos.motivoAutorizacion,
          esCredito: datos.esCredito,
          pagos: datos.pagos,
          cargoDomicilio: datos.cargoDomicilio,
        });
    // La foto de la transferencia se sube aparte, ya con la venta guardada:
    // si falla, la venta no se pierde y la foto se agrega despues en Cartera.
    let avisoFoto = '';
    if (datos.fotoComprobante && datos.pagos.some((p) => p.metodoPago === 'transferencia' && p.monto > 0)) {
      try {
        await dep.subirComprobanteTransferenciaVenta(resultado.venta.id, datos.fotoComprobante);
        avisoFoto = ' Foto de la transferencia guardada.';
      } catch {
        avisoFoto = ' No se pudo subir la foto de la transferencia: agrégala desde Cartera, en el historial de pagos de la nota.';
      }
    }
    return { tipo: 'vendida', venta: resultado.venta, saldoTotalCliente: resultado.saldoTotalCliente, avisoFoto };
  } catch (err: any) {
    if (err instanceof AutorizacionCanceladaError) return { tipo: 'error', mensaje: err.message };
    if (!esFalloDeRed(err)) {
      return {
        tipo: 'error',
        mensaje: mensajeDeErrorDelServidor(err),
        cotizacionYaResuelta: err.code === 'COTIZACION_YA_RESUELTA',
        ...(err.code === 'PEDIDO_YA_RESUELTO' ? { pedidoYaResuelto: true } : {}),
      };
    }
    if (pedidoId) {
      // Convertir un pedido necesita conexion (el pedido vive en el servidor).
      return { tipo: 'error', mensaje: 'No se pudo convertir el pedido sin conexión. Intenta de nuevo cuando vuelva internet.' };
    }
    if (cotizacionId) {
      // Confirmar una cotizacion necesita conexion -- no participa del
      // flujo offline (la cotizacion vive solo en el servidor).
      return { tipo: 'error', mensaje: 'No se pudo confirmar la cotización sin conexión. Intenta de nuevo cuando vuelva internet.' };
    }
    if (carrito.some(renglonRequiereAutorizacion)) {
      // Sin conexion nadie puede aprobarla.
      return {
        tipo: 'error',
        mensaje: 'Esta venta necesita autorización de un administrador y no se puede completar sin conexión a internet.',
      };
    }
    const sinStock = productoSinStockSuficiente(carrito, catalogo);
    if (sinStock) {
      return { tipo: 'error', mensaje: `No hay suficiente stock de "${sinStock}" para completar la venta sin conexión.` };
    }

    // Venta normal sin conexion: se guarda en el celular y se sube sola
    // cuando regrese internet.
    const total = totalDeVenta(carrito, datos.cargoDomicilio);
    dep.encolarVenta(
      {
        clienteId: datos.clienteId,
        items: carrito.map((i) => ({ varianteId: i.varianteId, cantidad: i.cantidad, precioUnitario: i.precioUnitario })),
        esCredito: datos.esCredito,
        pagos: datos.pagos,
        cargoDomicilio: datos.cargoDomicilio,
      },
      { clienteNombre: datos.clienteNombre, totalItems: carrito.length, total, fecha: new Date().toISOString() }
    );
    dep.descontarStockLocal(carrito.map((i) => ({ varianteId: i.varianteId, cantidad: i.cantidad })));
    const avisoFoto = datos.fotoComprobante
      ? ' La foto de la transferencia no se guardó: agrégala desde Cartera cuando la nota ya esté subida.'
      : '';
    return { tipo: 'guardada_sin_internet', total, avisoFoto };
  }
}
