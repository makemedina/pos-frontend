import { describe, it, expect } from 'vitest';
import { debeCompletarCorteDeAyer } from './corteAyer';

describe('debeCompletarCorteDeAyer', () => {
  it('ayer pendiente y hoy sin guardar: si', () => {
    expect(debeCompletarCorteDeAyer({ corteAyer: { id: 'a', saldoBancoContado: null }, corteHoy: null })).toBe(true);
  });
  it('ayer completo: no', () => {
    expect(debeCompletarCorteDeAyer({ corteAyer: { id: 'a', saldoBancoContado: 0 }, corteHoy: null })).toBe(false);
  });
  it('hoy ya guardado: no', () => {
    expect(debeCompletarCorteDeAyer({ corteAyer: { id: 'a', saldoBancoContado: null }, corteHoy: { id: 'h' } })).toBe(false);
  });
  it('sin corte de ayer: no', () => {
    expect(debeCompletarCorteDeAyer({ corteAyer: null, corteHoy: null })).toBe(false);
  });
});
