import { describe, it, expect } from 'vitest';
import { favorParaCompletar, repartirSobrante, totalesCartera } from './totalesCartera';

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

describe('favorParaCompletar', () => {
  it('sin dinero cubre la nota completa si alcanza', () => {
    expect(favorParaCompletar(0.51, 0, [{ asignado: 0.48, saldo: 0.48 }])).toBe(0.48);
  });

  it('solo cubre lo que falta despues del dinero', () => {
    expect(favorParaCompletar(100, 1708.2, [{ asignado: 1708.68, saldo: 1708.68 }])).toBe(0.48);
    expect(favorParaCompletar(100, 500, [{ asignado: 500, saldo: 500 }])).toBe(0);
  });

  it('no pasa de lo disponible ni paga de mas', () => {
    expect(favorParaCompletar(30, 0, [{ asignado: 50, saldo: 50 }])).toBe(30);
    expect(favorParaCompletar(100, 0, [{ asignado: 80, saldo: 50 }])).toBe(50);
  });
});

describe('repartirSobrante', () => {
  it('avisa del excedente ya asignado a la unica nota', () => {
    expect(repartirSobrante(4885, [{ asignado: 4885, saldo: 4883.3 }])).toEqual({ montos: [4885], aFavor: 1.7 });
  });

  it('con todas las notas cubiertas, lo que sobra va a la ultima', () => {
    expect(repartirSobrante(200, [{ asignado: 100, saldo: 100 }, { asignado: 50, saldo: 50 }])).toEqual({
      montos: [100, 100],
      aFavor: 50,
    });
  });

  it('si queda una nota sin cubrir no reparte nada', () => {
    expect(repartirSobrante(200, [{ asignado: 100, saldo: 100 }, { asignado: 0, saldo: 50 }])).toEqual({
      montos: [100, 0],
      aFavor: 0,
    });
  });

  it('pago exacto, incompleto o sin notas: nada a favor', () => {
    expect(repartirSobrante(100, [{ asignado: 100, saldo: 100 }]).aFavor).toBe(0);
    expect(repartirSobrante(40, [{ asignado: 100, saldo: 100 }])).toEqual({ montos: [100], aFavor: 0 });
    expect(repartirSobrante(40, [])).toEqual({ montos: [], aFavor: 0 });
  });
});
