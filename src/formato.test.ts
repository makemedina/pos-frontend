import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatoDia, formatoFecha, formatoFechaHora, formatoHora, haceDias, nombreDia } from './formato';
import { establecerZonaHoraria } from './zonaHoraria';

// Gasto del 18/12 guardado por el servidor de Culiacan (medianoche UTC-7).
const GASTO = '2026-12-18T07:00:00.000Z';

describe('fechas en la zona de la sucursal', () => {
  afterEach(() => vi.useRealTimers());

  it('Culiacan ve el 18/12 y Tijuana el 17/12 para el mismo instante', () => {
    establecerZonaHoraria('America/Mazatlan');
    expect(formatoFecha(GASTO)).toBe('viernes, 18/12/2026');
    expect(nombreDia(GASTO)).toBe('viernes');
    establecerZonaHoraria('America/Tijuana');
    expect(formatoFecha(GASTO)).toBe('jueves, 17/12/2026');
  });

  it('un texto YYYY-MM-DD se muestra como ese dia', () => {
    establecerZonaHoraria('America/Tijuana');
    expect(formatoFecha('2026-12-18')).toBe('viernes, 18/12/2026');
    expect(formatoDia('2026-12-18T00:00:00.000Z')).toBe('viernes, 18/12/2026');
    expect(formatoDia(new Date('2026-12-18T00:00:00.000Z'))).toBe('viernes, 18/12/2026');
  });

  it('fecha con hora y hora sueltas respetan la zona', () => {
    establecerZonaHoraria('America/Mazatlan');
    const instante = '2026-12-18T20:36:03Z';
    expect(formatoFechaHora(instante)).toMatch(/^viernes, 18\/12\/2026, 1:36:03\s+p\.\s?m\.$/);
    expect(formatoHora(instante)).toMatch(/^1:36:03\s+p\.\s?m\.$/);
  });

  it('haceDias cuenta dias de calendario de la sucursal', () => {
    establecerZonaHoraria('America/Mazatlan');
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-18T20:00:00Z')); // 18/12 1:00 p.m. en Culiacan
    expect(haceDias('2026-12-18T07:00:00Z')).toBe('hoy');
    expect(haceDias('2026-12-17T20:00:00Z')).toBe('hace 1 día');
    expect(haceDias('2026-12-15T20:00:00Z')).toBe('hace 3 días');
  });
});
