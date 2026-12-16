// Logica pura del contador de billetes y monedas (pesos mexicanos).
// Solo ayuda a sumar: nada de esto se guarda ni se manda al servidor.

export interface Denominacion {
  id: string;
  tipo: 'billete' | 'moneda';
  valor: number;
  etiqueta: string;
}

export const DENOMINACIONES: Denominacion[] = [
  { id: 'b1000', tipo: 'billete', valor: 1000, etiqueta: '$1,000' },
  { id: 'b500', tipo: 'billete', valor: 500, etiqueta: '$500' },
  { id: 'b200', tipo: 'billete', valor: 200, etiqueta: '$200' },
  { id: 'b100', tipo: 'billete', valor: 100, etiqueta: '$100' },
  { id: 'b50', tipo: 'billete', valor: 50, etiqueta: '$50' },
  { id: 'b20', tipo: 'billete', valor: 20, etiqueta: '$20' },
  { id: 'm20', tipo: 'moneda', valor: 20, etiqueta: '$20' },
  { id: 'm10', tipo: 'moneda', valor: 10, etiqueta: '$10' },
  { id: 'm5', tipo: 'moneda', valor: 5, etiqueta: '$5' },
  { id: 'm2', tipo: 'moneda', valor: 2, etiqueta: '$2' },
  { id: 'm1', tipo: 'moneda', valor: 1, etiqueta: '$1' },
  { id: 'm050', tipo: 'moneda', valor: 0.5, etiqueta: '$0.50' },
];

// Cantidad valida de piezas: vacio, negativo o no numerico cuenta 0;
// las fracciones se truncan porque no hay media pieza.
export function piezasValidas(valor: unknown): number {
  const n = typeof valor === 'number' ? valor : Number(valor);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

// Subtotal de un renglon en pesos (cuenta en centavos enteros).
export function subtotalDenominacion(denominacion: Denominacion, piezas: unknown): number {
  return (Math.round(denominacion.valor * 100) * piezasValidas(piezas)) / 100;
}

// cantidades: piezas por id de denominacion. Devuelve el total en pesos.
export function totalContado(cantidades: Record<string, unknown>): number {
  let centavos = 0;
  for (const d of DENOMINACIONES) {
    centavos += Math.round(d.valor * 100) * piezasValidas(cantidades[d.id]);
  }
  return centavos / 100;
}
