import { describe, it, expect } from 'vitest';
import { hayCampo, margenPorcentaje } from './utilidadCliente';

describe('utilidadCliente', () => {
  it('hayCampo decide por presencia, no por valor', () => {
    expect(hayCampo([{ u: 0 }], (x) => x.u)).toBe(true);
    expect(hayCampo([{ u: undefined }, {}] as Array<{ u?: number }>, (x) => x.u)).toBe(false);
    expect(hayCampo([] as Array<{ u?: number }>, (x) => x.u)).toBe(false);
  });
  it('margenPorcentaje', () => {
    expect(margenPorcentaje(25, 100)).toBe(25);
    expect(margenPorcentaje(-10, 100)).toBe(-10);
    expect(margenPorcentaje(undefined, 100)).toBeNull();
    expect(margenPorcentaje(10, 0)).toBeNull();
  });
});
