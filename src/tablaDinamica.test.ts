import { describe, it, expect } from 'vitest';
import type { RenglonTablaDinamica } from './api';
import {
  calcularTabla,
  claveDimension,
  medidasDisponibles,
  formatearValor,
  filasParaExcel,
  ordenarPorColumna,
  type ConfigTabla,
} from './tablaDinamica';

function r(extra: Partial<RenglonTablaDinamica>): RenglonTablaDinamica {
  return {
    fecha: '2026-12-01', folio: 1, cliente: 'Ana', ciudad: 'Tijuana', tipoCliente: 'recurrente',
    vendedor: 'Luis', producto: 'Arrachera', categoria: 'Res', marca: 'X', formaPago: 'Contado',
    kilos: 1, venta: 100, costo: 70, utilidad: 30, ...extra,
  };
}

const base: ConfigTabla = { filas: ['cliente'], columna: null, medida: 'venta', filtros: [] };

describe('tablaDinamica', () => {
  it('agrupa por una dimensión y ordena por medida de mayor a menor', () => {
    const t = calcularTabla(
      [r({ cliente: 'Ana', venta: 100 }), r({ cliente: 'Beto', venta: 300, folio: 2 }), r({ cliente: 'Ana', venta: 50, folio: 3 })],
      base
    );
    expect(t.filas.map((f) => f.etiquetas[0])).toEqual(['Beto', 'Ana']);
    expect(t.filas.map((f) => f.total)).toEqual([300, 150]);
    expect(t.granTotal).toBe(450);
  });

  it('con dos dimensiones agrupa y agrega subtotal por la primera', () => {
    const t = calcularTabla(
      [
        r({ cliente: 'Ana', producto: 'A', venta: 10 }),
        r({ cliente: 'Ana', producto: 'B', venta: 30, folio: 2 }),
        r({ cliente: 'Beto', producto: 'A', venta: 5, folio: 3 }),
      ],
      { ...base, filas: ['cliente', 'producto'] }
    );
    expect(t.filas.map((f) => [f.etiquetas.join('|'), f.total, !!f.esSubtotal])).toEqual([
      ['Ana|B', 30, false],
      ['Ana|A', 10, false],
      ['Ana|Subtotal', 40, true],
      ['Beto|A', 5, false],
      ['Beto|Subtotal', 5, true],
    ]);
  });

  it('columna por mes en orden cronológico con totales por columna', () => {
    const t = calcularTabla(
      [r({ fecha: '2026-12-05', venta: 10 }), r({ fecha: '2026-11-20', venta: 20, folio: 2 }), r({ fecha: '2026-12-09', venta: 5, folio: 3 })],
      { ...base, columna: 'mes' }
    );
    expect(t.columnas.map((c) => c.clave)).toEqual(['2026-11', '2026-12']);
    expect(t.columnas[0].etiqueta).toBe('nov 2026');
    expect(t.filas[0].celdas).toEqual({ '2026-11': 20, '2026-12': 15 });
    expect(t.totalesColumna).toEqual({ '2026-11': 20, '2026-12': 15 });
  });

  it('el margen se calcula desde las sumas, no promediando márgenes', () => {
    // 10% de margen sobre 1000 y 50% sobre 100 -> 150/1100 = 13.6%, no 30%.
    const t = calcularTabla(
      [r({ venta: 1000, utilidad: 100, costo: 900 }), r({ venta: 100, utilidad: 50, costo: 50, folio: 2 })],
      { ...base, medida: 'margen' }
    );
    expect(t.granTotal).toBeCloseTo(13.636, 2);
    expect(formatearValor(t.granTotal, 'margen')).toBe('13.6%');
  });

  it('margen y precio por kg son null sin venta o sin kilos', () => {
    const t = calcularTabla([r({ venta: 0, kilos: 0, utilidad: 0 })], { ...base, medida: 'margen' });
    expect(t.granTotal).toBeNull();
    const p = calcularTabla([r({ kilos: 0 })], { ...base, medida: 'precioKg' });
    expect(p.granTotal).toBeNull();
    expect(formatearValor(null, 'venta')).toBe('—');
  });

  it('notas cuenta folios distintos, también en totales', () => {
    const t = calcularTabla(
      [r({ folio: 7, producto: 'A' }), r({ folio: 7, producto: 'B' }), r({ folio: 8, producto: 'A' })],
      { ...base, filas: ['producto'], medida: 'notas' }
    );
    const a = t.filas.find((f) => f.etiquetas[0] === 'A')!;
    const b = t.filas.find((f) => f.etiquetas[0] === 'B')!;
    expect(a.total).toBe(2);
    expect(b.total).toBe(1);
    expect(t.granTotal).toBe(2); // no 3
  });

  it('suma kilos sin errores de punto flotante', () => {
    const t = calcularTabla([r({ kilos: 0.1 }), r({ kilos: 0.2, folio: 2 })], { ...base, medida: 'kilos' });
    expect(t.granTotal).toBe(0.3);
    expect(formatearValor(1234.5, 'kilos')).toBe('1,234.5 kg');
  });

  it('los filtros dejan pasar solo los valores elegidos', () => {
    const t = calcularTabla(
      [r({ cliente: 'Ana', venta: 10 }), r({ cliente: 'Beto', venta: 20, folio: 2 }), r({ cliente: 'Beto', ciudad: 'Tecate', venta: 5, folio: 3 })],
      { ...base, filtros: [{ dimension: 'ciudad', valores: ['Tijuana'] }, { dimension: 'cliente', valores: ['Beto'] }] }
    );
    expect(t.granTotal).toBe(20);
    expect(t.filas).toHaveLength(1);
  });

  it('semana ISO en cambio de año y día sin corrimiento de zona', () => {
    expect(claveDimension(r({ fecha: '2026-12-31' }), 'semana').clave).toBe('2026-S53');
    expect(claveDimension(r({ fecha: '2027-01-01' }), 'semana')).toEqual({ clave: '2026-S53', etiqueta: 'Sem 53 · 2026' });
    expect(claveDimension(r({ fecha: '2027-01-04' }), 'semana').clave).toBe('2027-S01');
    expect(claveDimension(r({ fecha: '2026-12-18' }), 'dia')).toEqual({ clave: '2026-12-18', etiqueta: 'vie 18 dic 2026' });
    expect(claveDimension(r({ fecha: '2026-12-21' }), 'diaSemana')).toEqual({ clave: '1', etiqueta: 'Lunes' });
    expect(claveDimension(r({ fecha: '2026-12-20' }), 'diaSemana')).toEqual({ clave: '7', etiqueta: 'Domingo' });
  });

  it('medidasDisponibles quita utilidad y costo si no vienen', () => {
    const sin = [r({ costo: undefined, utilidad: undefined })];
    const m = medidasDisponibles(sin);
    expect(m).toEqual(['venta', 'kilos', 'notas', 'precioKg']);
    expect(medidasDisponibles([r({ costo: undefined })])).not.toContain('costo');
    expect(medidasDisponibles([r({})])).toHaveLength(8);
  });

  it('con más de 24 columnas junta el resto en Otros (salvo en tiempo)', () => {
    const datos = Array.from({ length: 30 }, (_, i) => r({ cliente: `C${String(i).padStart(2, '0')}`, producto: 'P', venta: 100 + i, folio: i + 1 }));
    const t = calcularTabla(datos, { ...base, filas: ['producto'], columna: 'cliente' });
    expect(t.columnas).toHaveLength(25);
    expect(t.columnas[24].etiqueta).toBe('Otros');
    // Las 6 de menor venta (100..105) suman 615 en Otros.
    expect(t.filas[0].celdas['__otros__']).toBe(615);
    expect(t.granTotal).toBe(datos.reduce((s, x) => s + x.venta, 0));

    const dias = Array.from({ length: 30 }, (_, i) => r({ fecha: `2026-11-${String(i + 1).padStart(2, '0')}`, folio: i + 1 }));
    const td = calcularTabla(dias, { ...base, columna: 'dia' });
    expect(td.columnas).toHaveLength(30);
  });

  it('ordenarPorColumna ordena las filas y filasParaExcel trae números crudos', () => {
    const t = calcularTabla(
      [r({ cliente: 'Ana', venta: 10 }), r({ cliente: 'Beto', venta: 20, folio: 2 })],
      { ...base, columna: 'formaPago' }
    );
    const asc = ordenarPorColumna(t, 'total', false);
    expect(asc.filas.map((f) => f.etiquetas[0])).toEqual(['Ana', 'Beto']);
    const filas = filasParaExcel(t, { ...base, columna: 'formaPago' });
    expect(filas[0]).toEqual({ Cliente: 'Beto', Contado: 20, Total: 20 });
    expect(filas[filas.length - 1]).toEqual({ Cliente: 'Total', Contado: 30, Total: 30 });
  });
});
