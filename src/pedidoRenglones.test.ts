import { describe, expect, it } from 'vitest';
import { precioSugerido, sinOrigenValido, validarRenglones } from './pedidoRenglones';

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

describe('precioSugerido', () => {
  const v = { id: 'v1', precioVenta: 260 };
  it('usa el último precio del cliente si existe', () => {
    expect(precioSugerido(v, { v1: { precioUnitario: 250, fecha: '2026-12-12T10:00:00Z' } })).toBe(250);
  });
  it('usa el precio de lista si no hay último precio', () => {
    expect(precioSugerido(v, {})).toBe(260);
    expect(precioSugerido(v, { otra: { precioUnitario: 1, fecha: '2026-12-12T10:00:00Z' } })).toBe(260);
  });
});
