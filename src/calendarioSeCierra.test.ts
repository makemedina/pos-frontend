import { describe, expect, it } from 'vitest';
import { debeCerrarCalendario } from './calendarioSeCierra';

describe('debeCerrarCalendario', () => {
  it('cierra si la fecha se eligio sin teclado', () => {
    expect(debeCerrarCalendario(undefined, 10_000)).toBe(true);
  });

  it('no cierra mientras se escribe la fecha con el teclado', () => {
    expect(debeCerrarCalendario(9_500, 10_000)).toBe(false);
  });

  it('cierra si la ultima tecla fue hace rato', () => {
    expect(debeCerrarCalendario(5_000, 10_000)).toBe(true);
  });
});
