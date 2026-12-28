import type { VentaHistorial } from './api';
import { tituloDia } from './pedidosPorDia';
import { diaISO } from './zonaHoraria';

export interface DiaDeVentas {
  dia: string; // YYYY-MM-DD en la zona de la sucursal
  titulo: string;
  total: number; // sin las canceladas, igual que el resumen del periodo
  ventas: VentaHistorial[];
}

/** Agrupa por dia de la venta, del mas reciente al mas viejo; dentro del dia, la mas nueva primero. */
export function agruparVentasPorDia(ventas: VentaHistorial[], hoy: string): DiaDeVentas[] {
  const porDia = new Map<string, VentaHistorial[]>();
  for (const v of ventas) {
    const dia = diaISO(v.fecha);
    const lista = porDia.get(dia);
    if (lista) lista.push(v);
    else porDia.set(dia, [v]);
  }
  return [...porDia.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dia, lista]) => ({
      dia,
      titulo: tituloDia(dia, hoy),
      total: Math.round(lista.reduce((acc, v) => (v.cancelada ? acc : acc + Number(v.total)), 0) * 100) / 100,
      ventas: lista.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()),
    }));
}
