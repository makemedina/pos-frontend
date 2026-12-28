import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { VentaHistorial } from './api';
import { agruparVentasPorDia } from './ventasPorDia';
import { establecerZonaHoraria } from './zonaHoraria';

const venta = (folio: number, fecha: string, total: number, cancelada = false) =>
  ({ id: `v${folio}`, folio, fecha, total, cancelada }) as VentaHistorial;

describe('agruparVentasPorDia', () => {
  beforeAll(() => establecerZonaHoraria('America/Tijuana'));
  afterAll(() => establecerZonaHoraria(null));

  it('agrupa por dia de la sucursal (no UTC), del mas reciente al mas viejo', () => {
    const dias = agruparVentasPorDia(
      // 05:00 UTC del 28 todavia es 27 en Tijuana.
      [venta(1, '2026-12-27T18:00:00Z', 10.1), venta(2, '2026-12-28T05:00:00Z', 20.2), venta(3, '2026-12-28T18:00:00Z', 5)],
      '2026-12-28'
    );
    expect(dias.map((d) => [d.dia, d.ventas.map((v) => v.folio), d.total])).toEqual([
      ['2026-12-28', [3], 5],
      ['2026-12-27', [2, 1], 30.3],
    ]);
    expect(dias[0].titulo).toMatch(/^Hoy · lunes/);
    expect(dias[1].titulo).toMatch(/^Ayer · domingo/);
  });

  it('las canceladas se listan pero no suman', () => {
    const [d] = agruparVentasPorDia([venta(1, '2026-12-28T18:00:00Z', 100), venta(2, '2026-12-28T19:00:00Z', 50, true)], '2026-12-28');
    expect([d.ventas.length, d.total]).toEqual([2, 100]);
  });

  it('un dia de otro año lleva el año', () => {
    expect(agruparVentasPorDia([venta(1, '2025-12-20T18:00:00Z', 1)], '2026-12-28')[0].titulo).toContain('2025');
  });
});
