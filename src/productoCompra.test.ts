import { describe, it, expect } from 'vitest';
import { buscarPorNombre, faltaEnProductoCompra } from './productoCompra';

const completo = { hayCorte: true, marcaExistenteId: 'v1', marcaNueva: '', precioVentaNueva: '', cantidad: '20.5', costo: '43' };

describe('faltaEnProductoCompra', () => {
  it('completo con marca existente o con marca nueva', () => {
    expect(faltaEnProductoCompra(completo)).toBeNull();
    expect(faltaEnProductoCompra({ ...completo, marcaExistenteId: null, marcaNueva: 'Yoreme', precioVentaNueva: '60' })).toBeNull();
  });
  it('dice lo primero que falta', () => {
    expect(faltaEnProductoCompra({ ...completo, hayCorte: false })).toMatch(/corte/);
    expect(faltaEnProductoCompra({ ...completo, marcaExistenteId: null, marcaNueva: '  ' })).toMatch(/marca/);
    expect(faltaEnProductoCompra({ ...completo, marcaExistenteId: null, marcaNueva: 'Yoreme' })).toMatch(/precio de venta/);
    expect(faltaEnProductoCompra({ ...completo, cantidad: '' })).toMatch(/kilos/);
    expect(faltaEnProductoCompra({ ...completo, cantidad: '0.001' })).toMatch(/kilos/);
    expect(faltaEnProductoCompra({ ...completo, costo: '-1' })).toMatch(/costo/);
  });
});

it('buscarPorNombre ignora mayusculas y espacios', () => {
  const marcas = [{ id: 'a', marca: 'Bachoco' }];
  expect(buscarPorNombre(marcas, ' bachoco ', (m) => m.marca)?.id).toBe('a');
  expect(buscarPorNombre(marcas, 'Bacho', (m) => m.marca)).toBeUndefined();
});
