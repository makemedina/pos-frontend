import { describe, expect, it } from 'vitest';
import { sinOrigenValido, validarRenglones } from './pedidoRenglones';

const base = { producto: 'Costilla', cantidad: '2', precio: '100', proveedorId: '', stockDisponible: 5 };

describe('pedidoRenglones', () => {
  it('sin existencia y Mi stock no es válido', () => {
    expect(sinOrigenValido(0, '')).toBe(true);
    expect(sinOrigenValido(0, 'p1')).toBe(false);
    expect(sinOrigenValido(3, '')).toBe(false);
  });
  it('valida renglones', () => {
    expect(validarRenglones([base])).toBeNull();
    expect(validarRenglones([{ ...base, stockDisponible: 0 }])).toMatch(/proveedor/);
    expect(validarRenglones([{ ...base, stockDisponible: 0, proveedorId: 'p1' }])).toBeNull();
    expect(validarRenglones([{ ...base, cantidad: '0' }])).toMatch(/cantidad/);
    expect(validarRenglones([{ ...base, precio: '' }])).toMatch(/precio/);
    expect(validarRenglones([{ ...base, stockDisponible: null }])).toBeNull();
  });
});
