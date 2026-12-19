import type { UnidadPedido } from './api';

export const ETIQUETA_UNIDAD: Record<UnidadPedido, string> = {
  pieza: 'Piezas',
  caja: 'Cajas',
  kg: 'Kg aprox.',
};

/** Un renglón sin existencia no puede salir de "Mi stock" (proveedorId vacío). */
export function sinOrigenValido(stockDisponible: number | null | undefined, proveedorId: string): boolean {
  return !(Number(stockDisponible) > 0) && !proveedorId;
}

/** Primer problema de los renglones al guardar, o null si todo está bien. */
export function validarRenglones(
  renglones: { producto: string; cantidad: string; precio: string; proveedorId: string; stockDisponible: number | null }[]
): string | null {
  for (const r of renglones) {
    if (!(Number(r.cantidad) > 0)) return `Escribe la cantidad de ${r.producto}.`;
    if (!(Number(r.precio) > 0)) return `Escribe el precio por kg de ${r.producto}.`;
    if (r.stockDisponible != null && sinOrigenValido(r.stockDisponible, r.proveedorId))
      return `${r.producto} no tiene existencia: elige de qué proveedor lo vas a tomar.`;
  }
  return null;
}

export type UltimosPrecios = Record<string, { precioUnitario: number; fecha: string }>;

/** Precio a precargar: el último que se le vendió al cliente; si no hay, el de lista. */
export function precioSugerido(variante: { id: string; precioVenta: number | string }, ultimos: UltimosPrecios): number {
  const ultimo = ultimos[variante.id]?.precioUnitario;
  return ultimo != null && Number(ultimo) > 0 ? Number(ultimo) : Number(variante.precioVenta);
}
