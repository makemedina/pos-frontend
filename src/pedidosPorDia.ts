import type { Pedido, PedidoItem } from './api';
import { formatearDia, formatoKg } from './formato';
import { sumarDiasISO } from './zonaHoraria';

export interface DiaDePedidos {
  dia: string; // YYYY-MM-DD
  titulo: string; // "Hoy · martes 22 dic"
  atrasado: boolean;
  pedidos: Pedido[];
}

/** "Hoy · martes 22 dic", "Ayer · ...", "Mañana · ..." o "Domingo 20 dic" (con año si no es el actual). */
export function tituloDia(dia: string, hoy: string): string {
  const otroAnio = dia.slice(0, 4) !== hoy.slice(0, 4);
  const fecha = formatearDia(dia, { weekday: 'long', day: 'numeric', month: 'short', ...(otroAnio && { year: 'numeric' as const }) }).replace(/ de /g, ' ');
  const cerca = dia === hoy ? 'Hoy' : dia === sumarDiasISO(hoy, 1) ? 'Mañana' : dia === sumarDiasISO(hoy, -1) ? 'Ayer' : null;
  return cerca ? `${cerca} · ${fecha}` : fecha.charAt(0).toUpperCase() + fecha.slice(1);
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
      return {
        dia,
        titulo: tituloDia(dia, hoy),
        atrasado: dia < hoy,
        pedidos: [...lista].sort((a, b) => a.folio - b.folio),
      };
    });
}

/**
 * Para la lista de Pedidos: primero lo que falta (dias con pendientes atrasados,
 * hoy y lo que sigue) y al final los dias pasados ya resueltos, del mas reciente
 * al mas viejo. Un dia pasado solo cuenta como atrasado si le queda un pendiente.
 */
export function ordenarDiasParaLista(pedidos: Pedido[], hoy: string): DiaDePedidos[] {
  const dias = agruparPedidosPorDia(pedidos, hoy).map((d) => ({
    ...d,
    atrasado: d.atrasado && d.pedidos.some((p) => p.estado === 'pendiente'),
  }));
  const resuelto = (d: DiaDePedidos) => d.dia < hoy && !d.atrasado;
  return [...dias.filter((d) => !resuelto(d)), ...dias.filter(resuelto).reverse()];
}

/**
 * Kg con los que abre cada renglon: el peso ya guardado o, si se pidio por kilo,
 * lo pedido. Cajas y piezas quedan vacias: 2 cajas no son 2 kg, hay que pesarlas.
 */
export function pesoInicial(item: Pick<PedidoItem, 'cantidad' | 'unidad' | 'pesoReal'>): string {
  if (item.pesoReal != null) return String(Number(item.pesoReal));
  return item.unidad === 'kg' ? String(Number(item.cantidad)) : '';
}

/** "3 cajas", "1 pieza" o "12.50 kg aprox.". */
export function etiquetaCantidad(item: Pick<PedidoItem, 'cantidad' | 'unidad'>): string {
  const n = Number(item.cantidad);
  if (item.unidad === 'kg') return `${formatoKg(n)} kg aprox.`;
  const nombre = item.unidad === 'caja' ? 'caja' : 'pieza';
  return `${formatoKg(n)} ${n === 1 ? nombre : nombre + 's'}`;
}
