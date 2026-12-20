import { redondearKg } from './formato';
import type { ItemCarrito } from './Carrito';

// Lógica pura de la venta en una sola pantalla (sin React).

/** Redondea un monto a centavos. */
export function redondearMonto(n: number): number {
  const numero = Number.isFinite(n) ? n : 0;
  const r = Math.round(numero * 100) / 100;
  return r === 0 ? 0 : r;
}

/** Kilos de un producto que ya están en la nota (se puede excluir un renglón al editarlo). */
export function kilosEnNota(items: Pick<ItemCarrito, 'varianteId' | 'cantidad'>[], varianteId: string, excluirIndice?: number): number {
  return redondearKg(
    items.reduce((acc, i, idx) => (i.varianteId === varianteId && idx !== excluirIndice ? acc + i.cantidad : acc), 0)
  );
}

/** Kilos que todavía se pueden capturar: existencia menos lo ya capturado (nunca negativo). */
export function disponibleRestante(stockDisponible: number, yaEnNota: number): number {
  return Math.max(0, redondearKg(redondearKg(stockDisponible) - redondearKg(yaEnNota)));
}

/** Subtotal de un renglón, a centavos. */
export function subtotalRenglon(kilos: number, precio: number): number {
  return redondearMonto(redondearKg(kilos) * precio);
}

/** Total de la nota (sin domicilio), a centavos. */
export function totalRenglones(items: Pick<ItemCarrito, 'cantidad' | 'precioUnitario'>[]): number {
  return redondearMonto(items.reduce((acc, i) => acc + i.cantidad * i.precioUnitario, 0));
}

/** Primer problema al capturar o editar un renglón, o null si es válido. */
export function validarRenglon(datos: { kilos: number; precio: number; disponible: number }): string | null {
  const kilos = redondearKg(datos.kilos);
  if (!(kilos > 0)) return 'Escribe los kilos.';
  if (!(datos.precio > 0)) return 'Escribe el precio por kg.';
  if (datos.disponible <= 0) return 'No hay existencia disponible de este producto.';
  if (kilos > datos.disponible) return `Solo hay ${redondearKg(datos.disponible)} kg disponibles de este producto.`;
  return null;
}
