import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatoKgStock, esFraccionKg, cantidadDeAjuste, formatoDia, formatoFecha, formatoFechaHora, formatoHora, haceDias, nombreDia } from './formato';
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

describe('fracciones de kilo en el inventario', () => {
  it('muestra los gramos que a 2 decimales se verian como 0', () => {
    expect(formatoKgStock(0.004)).toBe('0.004');
    expect(formatoKgStock(-0.004)).toBe('-0.004');
    expect(formatoKgStock(0)).toBe('0');
    expect(formatoKgStock(12.344)).toBe('12.34');
    expect(esFraccionKg(0.009)).toBe(true);
    expect(esFraccionKg(0.01)).toBe(false);
    expect(esFraccionKg(0)).toBe(false);
  });

  it('el ajuste manda la fraccion exacta en vez de 0', () => {
    expect(cantidadDeAjuste(0.004, 0.004, true)).toBe(0.004);
    expect(cantidadDeAjuste(0.005, 0.005, true)).toBe(0.005);
    expect(cantidadDeAjuste(0.01, 0.005, true)).toBe(0.005);
  });

  it('dar de baja todo lo visible no deja una fraccion', () => {
    expect(cantidadDeAjuste(12.34, 12.344, true)).toBe(12.344);
    expect(cantidadDeAjuste(12.35, 12.346, true)).toBe(12.346);
    expect(cantidadDeAjuste(5, 12.344, true)).toBe(5);
    expect(cantidadDeAjuste(12.34, 12.344, false)).toBe(12.34);
    expect(cantidadDeAjuste(0, 0.004, true)).toBe(0);
  });
});
