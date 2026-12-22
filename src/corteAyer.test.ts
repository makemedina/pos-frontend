import { describe, it, expect } from 'vitest';
import { cortePorCompletar } from './corteAyer';

const pendiente = { id: 'a', fecha: '2026-12-19T07:00:00.000Z', bancoPendiente: true };

describe('cortePorCompletar', () => {
  it('ultimo corte pendiente y hoy sin guardar: si, aunque no sea de ayer', () => {
    expect(cortePorCompletar({ corteAnterior: pendiente, corteExistente: null })).toBe(pendiente);
  });
  it('ultimo corte completo: no', () => {
    expect(cortePorCompletar({ corteAnterior: { ...pendiente, bancoPendiente: false }, corteExistente: null })).toBeNull();
  });
  it('hoy ya guardado: no', () => {
    expect(cortePorCompletar({ corteAnterior: pendiente, corteExistente: { id: 'h' } })).toBeNull();
  });
  it('sin corte anterior, o servidor que aun no lo manda: no', () => {
    expect(cortePorCompletar({ corteAnterior: null, corteExistente: null })).toBeNull();
    expect(cortePorCompletar({ corteExistente: null })).toBeNull();
  });
});
