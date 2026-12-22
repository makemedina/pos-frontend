import type { Pedido, PedidoItem } from './api';
import { formatearDia, formatoKg } from './formato';
import { sumarDiasISO } from './zonaHoraria';

export interface DiaDePedidos {
  dia: string; // YYYY-MM-DD
  titulo: string; // "Hoy · martes 22 dic"
  atrasado: boolean;
  pedidos: Pedido[];
}

/** Agrupa por dia de entrega, del mas viejo al mas lejano; dentro del dia, por folio. */
export function agruparPedidosPorDia(pedidos: Pedido[], hoy: string): DiaDePedidos[] {
  const porDia = new Map<string, Pedido[]>();
  for (const p of pedidos) {
    const dia = p.fechaEntrega.slice(0, 10);
    porDia.set(dia, [...(porDia.get(dia) ?? []), p]);
  }
  return [...porDia.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dia, lista]) => {
      const fecha = formatearDia(dia, { weekday: 'long', day: 'numeric', month: 'short' }).replace(' de ', ' ');
      const cerca = dia === hoy ? 'Hoy' : dia === sumarDiasISO(hoy, 1) ? 'Mañana' : null;
      return {
        dia,
        titulo: cerca ? `${cerca} · ${fecha}` : fecha.charAt(0).toUpperCase() + fecha.slice(1),
        atrasado: dia < hoy,
        pedidos: [...lista].sort((a, b) => a.folio - b.folio),
      };
    });
}

/** "3 cajas", "1 pieza" o "12.50 kg aprox.". */
export function etiquetaCantidad(item: Pick<PedidoItem, 'cantidad' | 'unidad'>): string {
  const n = Number(item.cantidad);
  if (item.unidad === 'kg') return `${formatoKg(n)} kg aprox.`;
  const nombre = item.unidad === 'caja' ? 'caja' : 'pieza';
  return `${formatoKg(n)} ${n === 1 ? nombre : nombre + 's'}`;
}
