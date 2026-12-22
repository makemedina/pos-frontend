// Datos que se capturan de cada producto al registrar una compra, en una
// sola pantalla (ver ProductoCompraFormulario.tsx).
import { redondearKg } from './formato';

export interface DatosProductoCompra {
  hayCorte: boolean;
  marcaExistenteId: string | null;
  marcaNueva: string;
  precioVentaNueva: string;
  cantidad: string;
  costo: string;
}

/** Primer dato que falta para poder agregar el producto; null si esta completo. */
export function faltaEnProductoCompra(d: DatosProductoCompra): string | null {
  if (!d.hayCorte) return 'Elige el corte de la lista (o toca "+ Es un corte nuevo").';
  if (!d.marcaExistenteId) {
    if (!d.marcaNueva.trim()) return 'Elige o escribe la marca.';
    if (!(Number(d.precioVentaNueva) > 0)) return 'Escribe el precio de venta de la marca nueva.';
  }
  if (!(redondearKg(Number(d.cantidad)) > 0)) return 'Escribe los kilos comprados.';
  if (!(Number(d.costo) > 0)) return 'Escribe el costo por kilo.';
  return null;
}

/** El que se llama igual, sin distinguir mayusculas ni espacios de sobra. */
export function buscarPorNombre<T>(lista: T[], nombre: string, de: (x: T) => string): T | undefined {
  const limpio = (s: string) => s.trim().toLocaleLowerCase('es');
  return lista.find((x) => limpio(de(x)) === limpio(nombre));
}
