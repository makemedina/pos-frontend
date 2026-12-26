import { describe, it, expect } from 'vitest';
import type { Pedido } from './api';
import { agruparPedidosPorDia, ordenarDiasParaLista, pesoInicial } from './pedidosPorDia';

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

describe('ordenarDiasParaLista', () => {
  const con = (folio: number, dia: string, estado: Pedido['estado']) => ({ ...ped(folio, dia), estado });
  const dias = ordenarDiasParaLista(
    [
      con(1, '2026-12-18', 'convertido'),
      con(2, '2026-12-19', 'pendiente'),
      con(3, '2026-12-19', 'convertido'),
      con(4, '2026-12-20', 'cancelado'),
      con(5, '2026-12-22', 'convertido'),
      con(6, '2026-12-23', 'pendiente'),
    ],
    '2026-12-22'
  );

  it('primero lo atrasado, hoy y lo que sigue; luego lo pasado, de reciente a viejo', () => {
    expect(dias.map((d) => d.dia)).toEqual(['2026-12-19', '2026-12-22', '2026-12-23', '2026-12-20', '2026-12-18']);
  });

  it('solo es atrasado un dia pasado con algo pendiente', () => {
    expect(dias.filter((d) => d.atrasado).map((d) => d.dia)).toEqual(['2026-12-19']);
  });
});

describe('pesoInicial', () => {
  it('por kilo jala lo pedido', () => {
    expect(pesoInicial({ cantidad: '12.50', unidad: 'kg', pesoReal: null })).toBe('12.5');
  });

  it('el peso ya guardado manda sobre lo pedido', () => {
    expect(pesoInicial({ cantidad: 12.5, unidad: 'kg', pesoReal: '11.80' })).toBe('11.8');
    expect(pesoInicial({ cantidad: 2, unidad: 'caja', pesoReal: 41.35 })).toBe('41.35');
  });

  it('cajas y piezas sin pesar quedan vacias', () => {
    expect(pesoInicial({ cantidad: 2, unidad: 'caja', pesoReal: null })).toBe('');
    expect(pesoInicial({ cantidad: 3, unidad: 'pieza', pesoReal: null })).toBe('');
  });
});
