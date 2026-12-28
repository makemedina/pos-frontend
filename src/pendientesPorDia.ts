import type { Pendiente } from './api';
import { tituloDia } from './pedidosPorDia';

export interface DiaDePendientes {
  dia: string; // YYYY-MM-DD
  titulo: string; // "Hoy · martes 22 dic"
  vencido: boolean;
  pendientes: Pendiente[];
}

/** Pendientes sin hacer por dia: vencidos primero, luego hoy y del mas proximo al mas lejano. */
export function agruparPendientesPorDia(pendientes: Pendiente[], hoy: string): DiaDePendientes[] {
  const porDia = new Map<string, Pendiente[]>();
  for (const p of pendientes) {
    if (p.hecho) continue;
    const dia = p.fecha.slice(0, 10);
    porDia.set(dia, [...(porDia.get(dia) ?? []), p]);
  }
  return [...porDia.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dia, lista]) => ({ dia, titulo: tituloDia(dia, hoy), vencido: dia < hoy, pendientes: lista }));
}
