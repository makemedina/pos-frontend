import { describe, expect, it } from 'vitest';
import { totalContado } from './contadorEfectivo';

describe('totalContado', () => {
  it('todo vacio da 0', () => {
    expect(totalContado({})).toBe(0);
    expect(totalContado({ b1000: '', m1: '' })).toBe(0);
  });

  it('suma billetes y monedas con el total exacto', () => {
    // 2x1000 + 1x500 + 3x100 + 4x20(billete) + 5x10 + 2x5 + 3x1 = 2000+500+300+80+50+10+3
    expect(totalContado({ b1000: 2, b500: 1, b100: 3, b20: 4, m10: 5, m5: 2, m1: 3 })).toBe(2943);
  });

  it('las monedas de 50 centavos no acumulan error de decimales', () => {
    expect(totalContado({ m050: 3 })).toBe(1.5);
    expect(totalContado({ m050: 7, m1: 1 })).toBe(4.5);
    expect(totalContado({ m050: '3' })).toBe(1.5);
  });

  it('valores vacios, negativos o no numericos cuentan como 0', () => {
    expect(totalContado({ b500: '', b200: -3, b100: 'abc', m10: NaN, m5: 2 })).toBe(10);
  });

  it('las fracciones se truncan', () => {
    expect(totalContado({ b50: 2.9, m050: 1.5 })).toBe(100.5);
  });
});
