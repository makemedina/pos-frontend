import { describe, it, expect } from 'vitest';
import type { Pendiente } from './api';
import { agruparPendientesPorDia } from './pendientesPorDia';

const pendiente = (id: string, dia: string, hecho = false) => ({ id, fecha: `${dia}T00:00:00.000Z`, hecho }) as Pendiente;

describe('agruparPendientesPorDia', () => {
  it('ordena vencidos, hoy y futuros, y junta los del mismo dia', () => {
    const dias = agruparPendientesPorDia(
      [pendiente('d', '2027-01-15'), pendiente('b', '2026-12-28'), pendiente('a', '2026-12-26'), pendiente('c', '2026-12-29'), pendiente('b2', '2026-12-28')],
      '2026-12-28'
    );
    expect(dias.map((d) => d.pendientes.map((p) => p.id))).toEqual([['a'], ['b', 'b2'], ['c'], ['d']]);
    expect(dias.map((d) => d.vencido)).toEqual([true, false, false, false]);
    expect(dias[1].titulo).toMatch(/^Hoy · /);
    expect(dias[2].titulo).toMatch(/^Mañana · /);
    expect(dias[3].titulo).toContain('2027');
  });

  it('no incluye los ya hechos', () => {
    expect(agruparPendientesPorDia([pendiente('a', '2026-12-28', true)], '2026-12-28')).toEqual([]);
  });
});
