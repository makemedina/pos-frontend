import { describe, it, expect } from 'vitest';
import { faltaEnGasto, type DatosGasto } from './gastoNuevo';

const completo: DatosGasto = {
  departamento: 'Operativos', categoriaId: 'c1', usoAutomovil: 'no', automovilId: null,
  pideKm: false, kilometraje: '', ultimoKm: 0, hayFotoKm: false,
  monto: '500', fecha: '2026-12-22', concepto: 'Luz', hayProveedor: true, metodoPago: 'efectivo', hayComprobante: true,
};

describe('faltaEnGasto', () => {
  it('completo sin vehiculo', () => {
    expect(faltaEnGasto(completo)).toBeNull();
  });

  it('cada dato obligatorio se pide', () => {
    expect(faltaEnGasto({ ...completo, departamento: '' })).toMatch(/categoría/);
    expect(faltaEnGasto({ ...completo, categoriaId: '' })).toMatch(/subcategoría/);
    expect(faltaEnGasto({ ...completo, monto: '0' })).toMatch(/importe/);
    expect(faltaEnGasto({ ...completo, fecha: '' })).toMatch(/día/);
    expect(faltaEnGasto({ ...completo, concepto: '  ' })).toMatch(/concepto/);
    expect(faltaEnGasto({ ...completo, hayProveedor: false })).toMatch(/proveedor/);
    expect(faltaEnGasto({ ...completo, metodoPago: '' })).toMatch(/pagó/);
    expect(faltaEnGasto({ ...completo, hayComprobante: false })).toMatch(/comprobante/);
  });

  it('vehiculo obligatorio u opcional', () => {
    expect(faltaEnGasto({ ...completo, usoAutomovil: 'obligatorio', automovilId: '' })).toMatch(/vehículo/);
    expect(faltaEnGasto({ ...completo, usoAutomovil: 'opcional' })).toMatch(/No es de un vehículo/);
    expect(faltaEnGasto({ ...completo, usoAutomovil: 'opcional', automovilId: '' })).toBeNull();
  });

  it('gasolina: kilometraje entero, no menor al ultimo, y su foto', () => {
    const gas: DatosGasto = { ...completo, usoAutomovil: 'obligatorio', automovilId: 'a1', pideKm: true, kilometraje: '1500', ultimoKm: 1000, hayFotoKm: true };
    expect(faltaEnGasto(gas)).toBeNull();
    expect(faltaEnGasto({ ...gas, kilometraje: '' })).toMatch(/kilometraje/);
    expect(faltaEnGasto({ ...gas, kilometraje: '12.5' })).toMatch(/entero/);
    expect(faltaEnGasto({ ...gas, kilometraje: '999' })).toMatch(/menor/);
    expect(faltaEnGasto({ ...gas, hayFotoKm: false })).toMatch(/foto del odómetro/);
    // La Tornado (sin odometro): pideKm llega en false.
    expect(faltaEnGasto({ ...gas, pideKm: false, kilometraje: '', hayFotoKm: false })).toBeNull();
  });
});
