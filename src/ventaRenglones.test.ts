import { describe, expect, it } from 'vitest';
import { disponibleRestante, kilosEnNota, redondearMonto, subtotalRenglon, totalRenglones, validarRenglon } from './ventaRenglones';

const items = [
  { varianteId: 'a', cantidad: 1.5, precioUnitario: 100 },
  { varianteId: 'b', cantidad: 2, precioUnitario: 50.5 },
  { varianteId: 'a', cantidad: 0.1, precioUnitario: 90 },
];

describe('ventaRenglones', () => {
  it('suma los kilos del mismo producto sin ruido de punto flotante', () => {
    expect(kilosEnNota(items, 'a')).toBe(1.6);
    expect(kilosEnNota(items, 'a', 0)).toBe(0.1);
    expect(kilosEnNota(items, 'z')).toBe(0);
  });
  it('calcula lo disponible restante', () => {
    expect(disponibleRestante(10, 1.6)).toBe(8.4);
    expect(disponibleRestante(1, 3)).toBe(0);
    expect(disponibleRestante(0.3, 0.1 + 0.1)).toBe(0.1);
  });
  it('calcula subtotal y total a centavos', () => {
    expect(subtotalRenglon(1.333, 10.1)).toBe(13.43);
    expect(totalRenglones(items)).toBe(260);
    expect(totalRenglones([])).toBe(0);
    expect(redondearMonto(136.01000000000002)).toBe(136.01);
  });
  it('valida el renglón', () => {
    expect(validarRenglon({ kilos: 1, precio: 10, disponible: 5 })).toBeNull();
    expect(validarRenglon({ kilos: 5, precio: 10, disponible: 5 })).toBeNull();
    expect(validarRenglon({ kilos: 0, precio: 10, disponible: 5 })).toMatch(/kilos/);
    expect(validarRenglon({ kilos: 1, precio: 0, disponible: 5 })).toMatch(/precio/);
    expect(validarRenglon({ kilos: 1, precio: 10, disponible: 0 })).toMatch(/existencia/);
    expect(validarRenglon({ kilos: 6, precio: 10, disponible: 5 })).toMatch(/5 kg/);
    expect(validarRenglon({ kilos: NaN, precio: 10, disponible: 5 })).toMatch(/kilos/);
  });
});
