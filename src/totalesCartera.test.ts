import { describe, it, expect } from 'vitest';
import { totalesCartera } from './totalesCartera';

describe('totalesCartera', () => {
  it('separa lo que deben de los saldos a favor', () => {
    expect(totalesCartera([{ saldoTotal: 1000.1 }, { saldoTotal: 500.2 }, { saldoTotal: 0 }, { saldoTotal: -200 }])).toEqual({
      porCobrar: 1500.3,
      aFavor: 200,
      neto: 1300.3,
      deudores: 2,
    });
  });

  it('sin clientes todo es cero', () => {
    expect(totalesCartera([])).toEqual({ porCobrar: 0, aFavor: 0, neto: 0, deudores: 0 });
  });
});
