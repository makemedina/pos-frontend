import { describe, it, expect } from 'vitest';
import type { Pedido } from './api';
import { agruparPedidosPorDia } from './pedidosPorDia';

const ped = (folio: number, dia: string) => ({ id: `p${folio}`, folio, fechaEntrega: `${dia}T00:00:00.000Z` }) as Pedido;

describe('agruparPedidosPorDia', () => {
  const dias = agruparPedidosPorDia(
    [ped(5, '2026-12-23'), ped(4, '2026-12-22'), ped(2, '2026-12-20'), ped(3, '2026-12-22'), ped(6, '2027-01-02')],
    '2026-12-22'
  );

  it('un grupo por dia, en orden, con sus pedidos por folio', () => {
    expect(dias.map((d) => [d.dia, d.pedidos.map((p) => p.folio)])).toEqual([
      ['2026-12-20', [2]],
      ['2026-12-22', [3, 4]],
      ['2026-12-23', [5]],
      ['2027-01-02', [6]],
    ]);
  });

  it('marca atrasados solo los dias anteriores a hoy', () => {
    expect(dias.map((d) => d.atrasado)).toEqual([true, false, false, false]);
  });

  it('nombra hoy y mañana', () => {
    expect(dias[1].titulo).toMatch(/^Hoy · martes/);
    expect(dias[2].titulo).toMatch(/^Mañana · /);
    expect(dias[0].titulo).toMatch(/^Domingo/);
  });

  it('sin pedidos no hay grupos', () => {
    expect(agruparPedidosPorDia([], '2026-12-22')).toEqual([]);
  });
});
