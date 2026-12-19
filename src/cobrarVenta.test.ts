import { describe, expect, it, vi } from 'vitest';

// api.ts y offline.ts usan el navegador al cargarse; aqui no hacen falta
// porque cada prueba manda sus propias versiones falsas.
vi.mock('./api', () => ({ registrarVentaConAutorizacion: vi.fn(), confirmarCotizacion: vi.fn(), convertirPedido: vi.fn(), subirComprobanteTransferenciaVenta: vi.fn() }));
vi.mock('./offline', () => ({ encolarVenta: vi.fn(), descontarStockLocal: vi.fn() }));

import { AutorizacionCanceladaError } from './autorizacion';
import { cobrarVenta, faltaFotoTransferencia, productoSinStockSuficiente, renglonRequiereAutorizacion, type DatosCobro } from './cobrarVenta';
import type { ItemCarrito } from './Carrito';

const arrachera: ItemCarrito = { varianteId: 'v1', producto: 'Arrachera', marca: 'MR', cantidad: 2, precioUnitario: 300, costoLote: 200 };
const bajoCosto: ItemCarrito = { ...arrachera, precioUnitario: 150 };
const catalogo: any[] = [{ id: 'v1', producto: 'Arrachera', stockDisponible: 5 }];
const datos: DatosCobro = {
  clienteId: 'c1', clienteNombre: 'Cliente', clienteTelefono: '', esCredito: false,
  pagos: [{ monto: 650, metodoPago: 'efectivo' }], cargoDomicilio: 50,
};
const sinRed = Object.assign(new Error('Sin conexión a internet.'), { sinConexion: true });

function falsas(extra: Partial<Record<string, any>> = {}) {
  return {
    registrarVenta: vi.fn().mockResolvedValue({ venta: { id: 'x', folio: 7, total: 650 } }),
    confirmarCotizacion: vi.fn().mockResolvedValue({ venta: { id: 'x', folio: 8, total: 650 } }),
    convertirPedido: vi.fn().mockResolvedValue({ venta: { id: 'x', folio: 9, total: 650 } }),
    subirComprobanteTransferenciaVenta: vi.fn().mockResolvedValue(undefined),
    encolarVenta: vi.fn(),
    descontarStockLocal: vi.fn(),
    ...extra,
  } as any;
}

describe('cobrarVenta', () => {
  it('pedido: se convierte con los kilos reales del carrito', async () => {
    const dep = falsas();
    const r = await cobrarVenta({ carrito: [arrachera], datos, cotizacionId: null, pedidoId: 'p1', catalogo }, dep);
    expect(r).toMatchObject({ tipo: 'vendida', venta: { folio: 9 } });
    expect(dep.convertirPedido).toHaveBeenCalledWith('p1', expect.objectContaining({
      clienteId: 'c1',
      items: [{ varianteId: 'v1', cantidad: 2, precioUnitario: 300 }],
      cargoDomicilio: 50,
    }));
    expect(dep.registrarVenta).not.toHaveBeenCalled();
  });

  it('pedido sin internet: no se guarda en el celular', async () => {
    const dep = falsas({ convertirPedido: vi.fn().mockRejectedValue(sinRed) });
    const r = await cobrarVenta({ carrito: [arrachera], datos, cotizacionId: null, pedidoId: 'p1', catalogo }, dep);
    expect(r).toEqual({ tipo: 'error', mensaje: 'No se pudo convertir el pedido sin conexión. Intenta de nuevo cuando vuelva internet.' });
    expect(dep.encolarVenta).not.toHaveBeenCalled();
  });

  it('pedido ya resuelto: avisa y marca el pedido como resuelto', async () => {
    const dep = falsas({ convertirPedido: vi.fn().mockRejectedValue(Object.assign(new Error('x'), { status: 409, code: 'PEDIDO_YA_RESUELTO' })) });
    const r = await cobrarVenta({ carrito: [arrachera], datos, cotizacionId: null, pedidoId: 'p1', catalogo }, dep);
    expect(r).toEqual({ tipo: 'error', mensaje: 'Este pedido ya se convirtió o canceló desde otro lado.', cotizacionYaResuelta: false, pedidoYaResuelto: true });
  });

  it('con internet: queda vendida', async () => {
    const dep = falsas();
    const r = await cobrarVenta({ carrito: [arrachera], datos, cotizacionId: null, catalogo }, dep);
    expect(r).toMatchObject({ tipo: 'vendida', venta: { folio: 7 } });
    expect(dep.encolarVenta).not.toHaveBeenCalled();
  });

  it('el motivo va una vez con la nota; ningun renglon lleva PIN', async () => {
    const dep = falsas();
    await cobrarVenta({ carrito: [arrachera, bajoCosto], datos: { ...datos, motivoAutorizacion: 'cliente mayorista' }, cotizacionId: null, catalogo }, dep);
    const payload = dep.registrarVenta.mock.calls[0][0];
    expect(payload.motivoAutorizacion).toBe('cliente mayorista');
    expect(JSON.stringify(payload.items)).not.toMatch(/autorizado|Pin|telefono/);
  });

  it('si cancelan la espera de autorizacion, se muestra el aviso y no se guarda sin internet', async () => {
    const dep = falsas({ registrarVenta: vi.fn().mockRejectedValue(new AutorizacionCanceladaError()) });
    const r = await cobrarVenta({ carrito: [bajoCosto], datos, cotizacionId: null, catalogo }, dep);
    expect(r).toEqual({ tipo: 'error', mensaje: 'Se canceló la solicitud de autorización.' });
    expect(dep.encolarVenta).not.toHaveBeenCalled();
  });

  it('sin internet: se guarda en el celular con su total y descuenta el stock local', async () => {
    const dep = falsas({ registrarVenta: vi.fn().mockRejectedValue(sinRed) });
    const r = await cobrarVenta({ carrito: [arrachera], datos, cotizacionId: null, catalogo }, dep);
    expect(r).toEqual({ tipo: 'guardada_sin_internet', total: 650, avisoFoto: '' });
    expect(dep.encolarVenta).toHaveBeenCalledOnce();
    expect(dep.descontarStockLocal).toHaveBeenCalledWith([{ varianteId: 'v1', cantidad: 2 }]);
  });

  it('sin internet y sin stock suficiente: no se guarda', async () => {
    const dep = falsas({ registrarVenta: vi.fn().mockRejectedValue(sinRed) });
    const r = await cobrarVenta({ carrito: [{ ...arrachera, cantidad: 9 }], datos, cotizacionId: null, catalogo }, dep);
    expect(r).toEqual({ tipo: 'error', mensaje: 'No hay suficiente stock de "Arrachera" para completar la venta sin conexión.' });
    expect(dep.encolarVenta).not.toHaveBeenCalled();
  });

  it('sin internet y con precio bajo costo: no se guarda (nadie la puede aprobar)', async () => {
    const dep = falsas({ registrarVenta: vi.fn().mockRejectedValue(sinRed) });
    const r = await cobrarVenta({ carrito: [bajoCosto], datos, cotizacionId: null, catalogo }, dep);
    expect(r.tipo).toBe('error');
    expect(dep.encolarVenta).not.toHaveBeenCalled();
  });

  it('sin internet confirmando una cotizacion: no se guarda', async () => {
    const dep = falsas({ confirmarCotizacion: vi.fn().mockRejectedValue(sinRed) });
    const r = await cobrarVenta({ carrito: [arrachera], datos, cotizacionId: 'q1', catalogo }, dep);
    expect(r).toMatchObject({ tipo: 'error', mensaje: expect.stringMatching(/cotización sin conexión/) });
    expect(dep.encolarVenta).not.toHaveBeenCalled();
  });

  it('el servidor rechaza: mensaje claro y la venta NO se guarda en el celular', async () => {
    const rechazo = Object.assign(new Error('x'), { status: 409, code: 'STOCK_INSUFICIENTE' });
    const dep = falsas({ registrarVenta: vi.fn().mockRejectedValue(rechazo) });
    const r = await cobrarVenta({ carrito: [arrachera], datos, cotizacionId: null, catalogo }, dep);
    expect(r).toEqual({ tipo: 'error', mensaje: 'No hay stock suficiente para completar la venta.', cotizacionYaResuelta: false });
    expect(dep.encolarVenta).not.toHaveBeenCalled();
  });

  it('cotizacion ya cerrada desde otro lado: avisa para soltarla', async () => {
    const rechazo = Object.assign(new Error('x'), { status: 409, code: 'COTIZACION_YA_RESUELTA' });
    const dep = falsas({ confirmarCotizacion: vi.fn().mockRejectedValue(rechazo) });
    const r = await cobrarVenta({ carrito: [arrachera], datos, cotizacionId: 'q1', catalogo }, dep);
    expect(r).toMatchObject({ tipo: 'error', cotizacionYaResuelta: true });
  });

  it('si la foto de la transferencia falla, la venta sigue hecha', async () => {
    const dep = falsas({ subirComprobanteTransferenciaVenta: vi.fn().mockRejectedValue(new Error('x')) });
    const conFoto = { ...datos, pagos: [{ monto: 650, metodoPago: 'transferencia' }], fotoComprobante: {} as File };
    const r = await cobrarVenta({ carrito: [arrachera], datos: conFoto, cotizacionId: null, catalogo }, dep);
    expect(r).toMatchObject({ tipo: 'vendida', avisoFoto: expect.stringMatching(/No se pudo subir la foto/) });
  });
});

describe('faltaFotoTransferencia', () => {
  const foto = {} as File;
  it('con transferencia y sin foto, en linea: falta', () => {
    expect(faltaFotoTransferencia({ montoTransferencia: 300, foto: null, enLinea: true })).toBe(true);
  });
  it('con foto o sin transferencia: no falta', () => {
    expect(faltaFotoTransferencia({ montoTransferencia: 300, foto, enLinea: true })).toBe(false);
    expect(faltaFotoTransferencia({ montoTransferencia: 0, foto: null, enLinea: true })).toBe(false);
  });
  it('sin internet: no bloquea aunque no haya foto', () => {
    expect(faltaFotoTransferencia({ montoTransferencia: 300, foto: undefined, enLinea: false })).toBe(false);
  });
});

describe('productoSinStockSuficiente', () => {
  it('suma el mismo producto en varios renglones', () => {
    expect(productoSinStockSuficiente([{ ...arrachera, cantidad: 3 }, { ...arrachera, cantidad: 3 }], catalogo)).toBe('Arrachera');
    expect(productoSinStockSuficiente([{ ...arrachera, cantidad: 3 }], catalogo)).toBeNull();
  });
});

describe('renglonRequiereAutorizacion', () => {
  const base: ItemCarrito = { varianteId: 'v1', producto: 'Arrachera', marca: 'MR', cantidad: 1, precioUnitario: 180, costoLote: null };

  it('quien ve costos: compara contra el costo del lote', () => {
    expect(renglonRequiereAutorizacion({ ...base, costoLote: 200 })).toBe(true);
    expect(renglonRequiereAutorizacion({ ...base, costoLote: 150 })).toBe(false);
  });

  it('quien no ve costos: usa lo que contesto el servidor', () => {
    expect(renglonRequiereAutorizacion({ ...base, bajoCosto: true })).toBe(true);
    expect(renglonRequiereAutorizacion({ ...base, bajoCosto: false })).toBe(false);
  });

  it('sin internet y sin costo: no se sabe, el servidor lo revisa al subir la venta', () => {
    expect(renglonRequiereAutorizacion({ ...base, bajoCosto: undefined })).toBe(false);
  });
});
