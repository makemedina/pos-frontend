import { describe, expect, it } from 'vitest';
import {
  diaISO,
  diaSemanaDeISO,
  establecerZonaHoraria,
  finDeMesISO,
  inicioDeMesISO,
  partesEnZona,
  sumarDiasISO,
  zonaHoraria,
} from './zonaHoraria';

describe('diaISO / partesEnZona', () => {
  it('medianoche de Culiacan es el mismo dia en Mazatlan y el anterior en Tijuana', () => {
    const instante = '2026-12-18T07:00:00Z';
    expect(diaISO(instante, 'America/Mazatlan')).toBe('2026-12-18');
    expect(diaISO(instante, 'America/Tijuana')).toBe('2026-12-17');
  });

  it('un instante de madrugada UTC cae en el dia anterior en Mazatlan', () => {
    expect(diaISO('2026-12-18T05:14:47Z', 'America/Mazatlan')).toBe('2026-12-17');
  });

  it('da el dia de la semana y la hora en la zona', () => {
    const p = partesEnZona('2026-12-18T20:36:03Z', 'America/Mazatlan');
    expect(p).toEqual({ anio: 2026, mes: 12, dia: 18, diaSemana: 5, hora: 13, minuto: 36, segundo: 3 });
    expect(partesEnZona('2026-12-18T07:00:00Z', 'America/Tijuana').diaSemana).toBe(4);
  });

  it('medianoche se reporta como hora 0', () => {
    expect(partesEnZona('2026-12-18T07:00:00Z', 'America/Mazatlan').hora).toBe(0);
  });

  it('un texto YYYY-MM-DD es un dia de calendario y se respeta', () => {
    expect(diaISO('2026-12-18', 'America/Tijuana')).toBe('2026-12-18');
    expect(diaISO('2026-12-18', 'Asia/Tokyo')).toBe('2026-12-18');
  });
});

describe('aritmetica de calendario', () => {
  it('cruza mes y anio', () => {
    expect(sumarDiasISO('2026-12-31', 1)).toBe('2027-01-01');
    expect(sumarDiasISO('2027-01-01', -1)).toBe('2026-12-31');
    expect(sumarDiasISO('2026-03-01', -1)).toBe('2026-02-28');
    expect(sumarDiasISO('2026-12-18', -29)).toBe('2026-11-19');
  });

  it('inicio y fin de mes', () => {
    expect(inicioDeMesISO('2026-12-18')).toBe('2026-12-01');
    expect(finDeMesISO('2026-12-18')).toBe('2026-12-31');
    expect(finDeMesISO('2028-02-10')).toBe('2028-02-29');
  });

  it('dia de la semana', () => {
    expect(diaSemanaDeISO('2026-12-18')).toBe(5);
    expect(diaSemanaDeISO('2026-12-20')).toBe(0);
  });
});

describe('establecerZonaHoraria', () => {
  it('ignora zonas invalidas o faltantes y acepta las validas', () => {
    establecerZonaHoraria('America/Mazatlan');
    establecerZonaHoraria('No/Existe');
    establecerZonaHoraria(undefined);
    establecerZonaHoraria(null);
    expect(zonaHoraria()).toBe('America/Mazatlan');
    establecerZonaHoraria('America/Tijuana');
    expect(zonaHoraria()).toBe('America/Tijuana');
  });
});
