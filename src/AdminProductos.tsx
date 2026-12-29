import { coincideBusqueda } from './busqueda';
import { Icono } from './iconos';
import { useEffect, useState } from 'react';
import { formatoMoneda, formatoKg, formatoKgStock, esFraccionKg, formatoFecha, formatoFechaHora } from './formato';
import {
  obtenerProductosGestion,
  obtenerHistorialVariante,
  actualizarProducto,
  actualizarMarcaVariante,
  type ProductoGestion,
  type MovimientoVariante,
} from './api';
import { VentaDetalleModal } from './VentaDetalleModal';
import { CompraDetalleModal } from './CompraDetalleModal';

interface Props {
  onCerrar: () => void;
  onIrAjusteGeneral: () => void;
  onRegistrarAjuste: (variante: { id: string; producto: string; marca: string }) => void;
  esAdmin: boolean;
}

const ETIQUETAS_TIPO: Record<MovimientoVariante['tipo'], { texto: string; color: string }> = {
  entrada: { texto: 'Entrada (compra)', color: 'var(--exito)' },
  salida: { texto: 'Salida (venta)', color: 'var(--peligro)' },
  merma: { texto: 'Merma', color: 'var(--peligro)' },
  correccion_positiva: { texto: 'Corrección +', color: 'var(--exito)' },
  correccion_negativa: { texto: 'Corrección −', color: 'var(--peligro)' },
};

export function AdminProductos({ onCerrar, onIrAjusteGeneral, onRegistrarAjuste, esAdmin }: Props) {
  const [productos, setProductos] = useState<ProductoGestion[]>([]);
  const [verSinStock, setVerSinStock] = useState(true);
  const [busquedaProducto, setBusquedaProducto] = useState('');
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const [productoElegido, setProductoElegido] = useState<ProductoGestion | null>(null);
  const [historial, setHistorial] = useState<MovimientoVariante[]>([]);
  const [cargandoHistorial, setCargandoHistorial] = useState(false);

  const [ventaAbierta, setVentaAbierta] = useState<string | null>(null);
  const [compraAbierta, setCompraAbierta] = useState<string | null>(null);

  const [editandoNombre, setEditandoNombre] = useState(false);
  const [nombreEdicion, setNombreEdicion] = useState('');
  const [guardandoNombre, setGuardandoNombre] = useState(false);

  const [editandoMarca, setEditandoMarca] = useState(false);
  const [marcaEdicion, setMarcaEdicion] = useState('');
  const [guardandoMarca, setGuardandoMarca] = useState(false);

  useEffect(() => {
    cargar();
  }, []);

  async function cargar() {
    setCargando(true);
    try {
      const data = await obtenerProductosGestion();
      setProductos(data);
    } catch {
      setMensaje('No se pudieron cargar los productos.');
    } finally {
      setCargando(false);
    }
  }

  async function abrirProducto(p: ProductoGestion) {
    setProductoElegido(p);
    setEditandoNombre(false);
    setEditandoMarca(false);
    setCargandoHistorial(true);
    try {
      setHistorial(await obtenerHistorialVariante(p.id));
    } catch {
      setMensaje('No se pudo cargar el historial de este producto.');
    } finally {
      setCargandoHistorial(false);
    }
  }

  function volverALista() {
    setProductoElegido(null);
    setHistorial([]);
    setEditandoNombre(false);
    setEditandoMarca(false);
  }

  function empezarEdicionNombre() {
    if (!productoElegido) return;
    setNombreEdicion(productoElegido.producto);
    setEditandoNombre(true);
  }

  async function guardarNombre() {
    if (!productoElegido) return;
    const nombre = nombreEdicion.trim();
    if (!nombre) return;
    setGuardandoNombre(true);
    try {
      await actualizarProducto(productoElegido.productoId, nombre);
      setProductoElegido((prev) => (prev ? { ...prev, producto: nombre } : prev));
      setProductos((prev) =>
        prev.map((p) => (p.productoId === productoElegido.productoId ? { ...p, producto: nombre } : p))
      );
      setEditandoNombre(false);
      setMensaje('Nombre actualizado.');
    } catch (err: any) {
      setMensaje(err.error || 'No se pudo actualizar el nombre.');
    } finally {
      setGuardandoNombre(false);
    }
  }

  function empezarEdicionMarca() {
    if (!productoElegido) return;
    setMarcaEdicion(productoElegido.marca);
    setEditandoMarca(true);
  }

  async function guardarMarca() {
    if (!productoElegido) return;
    const marca = marcaEdicion.trim();
    if (!marca) return;
    setGuardandoMarca(true);
    try {
      await actualizarMarcaVariante(productoElegido.id, marca);
      setProductoElegido((prev) => (prev ? { ...prev, marca } : prev));
      setProductos((prev) => prev.map((p) => (p.id === productoElegido.id ? { ...p, marca } : p)));
      setEditandoMarca(false);
      setMensaje('Marca actualizada.');
    } catch (err: any) {
      setMensaje(err.error || 'No se pudo actualizar la marca.');
    } finally {
      setGuardandoMarca(false);
    }
  }

  function clickMovimiento(m: MovimientoVariante) {
    if (!m.navegarA) return;
    if (m.navegarA.tipo === 'venta') setVentaAbierta(m.navegarA.id);
    else setCompraAbierta(m.navegarA.id);
  }

  const productosVisibles = (verSinStock ? productos : productos.filter((p) => p.stockDisponible > 0)).filter((p) => {
    return coincideBusqueda(busquedaProducto, [p.producto, p.marca]);
  });

  // Valor del stock que se ve en la lista (segun filtros activos), valuado
  // a costo de compra -- suma cantidad disponible x costo de cada lote.
  const valorInventarioCosto = productosVisibles.reduce(
    (acc, p) => acc + p.lotes.reduce((accLote, l) => accLote + l.cantidadDisponible * l.costoUnitario, 0),
    0
  );
  // Kilos totales de la misma lista (misma base que el valor de arriba).
  const totalKgInventario = productosVisibles.reduce((acc, p) => acc + p.stockDisponible, 0);

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla contenido-760">
        <div className="fila-entre-centro">
          <h2>{productoElegido ? `${productoElegido.producto} · ${productoElegido.marca}` : 'Productos'}</h2>
          <div className="fila-gap-8">
            {!productoElegido && <button onClick={onIrAjusteGeneral}>⚖️ Ajuste de inventario</button>}
            <button onClick={productoElegido ? volverALista : onCerrar}>
              {productoElegido ? '← Productos' : 'Cerrar'}
            </button>
          </div>
        </div>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

        {/* ---------- LISTA DE PRODUCTOS ---------- */}
        {!productoElegido && (
          <>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
              <input type="checkbox" checked={verSinStock} onChange={(e) => setVerSinStock(e.target.checked)} />
              Ver también productos sin stock
            </label>

            <input
              className="buscador"
              placeholder="Buscar producto o marca"
              value={busquedaProducto}
              onChange={(e) => setBusquedaProducto(e.target.value)}
            />

            {!cargando && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '0.5rem 0.75rem',
                  borderRadius: 10,
                  background: 'var(--fondo-suave)',
                  fontWeight: 700,
                }}
              >
                <span>Valor de inventario (costo)</span>
                <span>
                  {formatoKg(totalKgInventario)} kg · {formatoMoneda(valorInventarioCosto)}
                </span>
              </div>
            )}

            {cargando ? (
              <p>Cargando...</p>
            ) : (
              <div className="lista-tarjetas grid-gap-05">
                {productosVisibles.length === 0 && <p className="t-tenue">No hay productos que coincidan.</p>}
                {productosVisibles.map((p) => (
                  <div
                    key={p.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      border: 'none', boxShadow: 'var(--sombra-tarjeta)',
                      padding: '0.6rem 0.75rem',
                      borderRadius: 14,
                      cursor: 'pointer',
                      background: p.stockDisponible === 0 ? 'var(--peligro-fondo)' : undefined,
                    }}
                    onClick={() => abrirProducto(p)}
                  >
                    <div>
                      <strong>{p.producto}</strong> {p.marca}
                      {p.pocoStock && <span style={{ color: 'var(--peligro)', fontSize: 12 }}> · poco stock</span>}
                      {p.lotes.map((l, i) => (
                        <div key={i} className="t-tenue-12">
                          {formatoKgStock(l.cantidadDisponible)} kg a {formatoMoneda(l.costoUnitario)}/kg
                          {esFraccionKg(l.cantidadDisponible) && (
                            <span style={{ color: 'var(--peligro)' }}> · fracción, lote del {formatoFecha(new Date(l.fechaIngreso))}</span>
                          )}
                        </div>
                      ))}
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: 8 }}>
                      <div style={{ fontWeight: 700 }}>{formatoKgStock(p.stockDisponible)} kg</div>
                      {/* Costo total del inventario de esta ficha: cada lote
                          a su propio costo (kg disponibles x costo/kg). */}
                      {p.lotes.length > 0 && (
                        <div className="t-tenue-12">
                          Costo total {formatoMoneda(p.lotes.reduce((acc, l) => acc + l.cantidadDisponible * l.costoUnitario, 0))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* ---------- DETALLE + HISTORIAL DE UN PRODUCTO ---------- */}
        {productoElegido && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '0.75rem', borderRadius: 14 }}>
              <div>
                {editandoNombre ? (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
                    <input
                      value={nombreEdicion}
                      onChange={(e) => setNombreEdicion(e.target.value)}
                      className="flex-1"
                      autoFocus
                    />
                    <button onClick={guardarNombre} disabled={guardandoNombre || !nombreEdicion.trim()}>
                      {guardandoNombre ? 'Guardando...' : 'Guardar'}
                    </button>
                    <button onClick={() => setEditandoNombre(false)} disabled={guardandoNombre}>
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                    <strong>{productoElegido.producto}</strong>
                    <button onClick={empezarEdicionNombre} style={{ padding: '2px 10px', fontSize: 12 }}>
                      <Icono nombre="editar" size={16} /> Editar nombre
                    </button>
                  </div>
                )}
                {editandoMarca ? (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
                    <input
                      value={marcaEdicion}
                      onChange={(e) => setMarcaEdicion(e.target.value)}
                      className="flex-1"
                      autoFocus
                    />
                    <button onClick={guardarMarca} disabled={guardandoMarca || !marcaEdicion.trim()}>
                      {guardandoMarca ? 'Guardando...' : 'Guardar'}
                    </button>
                    <button onClick={() => setEditandoMarca(false)} disabled={guardandoMarca}>
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                    <span>Marca: {productoElegido.marca}</span>
                    <button onClick={empezarEdicionMarca} style={{ padding: '2px 10px', fontSize: 12 }}>
                      <Icono nombre="editar" size={16} /> Editar marca
                    </button>
                  </div>
                )}
                <div>Stock disponible: <strong>{formatoKgStock(productoElegido.stockDisponible)} kg</strong></div>
                <div className="t-tenue-13">Precio de venta: {formatoMoneda(productoElegido.precioVenta)}/kg</div>
                {productoElegido.lotes.length > 0 && (
                  <div style={{ marginTop: 4 }}>
                    <div className="t-tenue-13">Lotes en stock (costo de compra):</div>
                    {productoElegido.lotes.map((l, i) => (
                      <div key={i} className="t-tenue-13">
                        {formatoKgStock(l.cantidadDisponible)} kg a {formatoMoneda(l.costoUnitario)}/kg · ingresó {formatoFecha(new Date(l.fechaIngreso))}
                        {esFraccionKg(l.cantidadDisponible) && <strong style={{ color: 'var(--peligro)' }}> · fracción</strong>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <button
                onClick={() =>
                  onRegistrarAjuste({ id: productoElegido.id, producto: productoElegido.producto, marca: productoElegido.marca })
                }
              >
                ⚖️ Registrar ajuste
              </button>
            </div>

            <h3>Historial de movimientos</h3>
            {cargandoHistorial ? (
              <p>Cargando...</p>
            ) : historial.length === 0 ? (
              <p className="t-tenue">Sin movimientos registrados.</p>
            ) : (
              <div className="grid-gap-05">
                {historial.map((m) => {
                  const info = ETIQUETAS_TIPO[m.tipo];
                  const clickeable = !!m.navegarA;
                  return (
                    <div
                      key={`${m.tipo}-${m.id}`}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        border: 'none', boxShadow: 'var(--sombra-tarjeta)',
                        padding: '0.6rem 0.75rem',
                        borderRadius: 14,
                        cursor: clickeable ? 'pointer' : 'default',
                      }}
                      onClick={() => clickMovimiento(m)}
                    >
                      <div>
                        <div style={{ fontSize: 12, color: info.color, fontWeight: 600 }}>{info.texto}</div>
                        <div className="fs-13">{m.referencia}</div>
                        <div style={{ fontSize: 11, color: 'var(--texto-tenue)' }}>{formatoFechaHora(new Date(m.fecha))}</div>
                      </div>
                      <div className="t-der">
                        <div style={{ fontWeight: 700, color: m.cantidad >= 0 ? 'var(--exito)' : 'var(--peligro)' }}>
                          {m.cantidad >= 0 ? '+' : ''}{formatoKgStock(m.cantidad)} kg
                        </div>
                        {clickeable && <div style={{ fontSize: 11, color: 'var(--acento)' }}>Ver detalle →</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {ventaAbierta && (
        <VentaDetalleModal
          ventaId={ventaAbierta}
          esAdmin={esAdmin}
          onCerrar={() => setVentaAbierta(null)}
          onCancelada={() => {
            if (productoElegido) abrirProducto(productoElegido);
          }}
        />
      )}
      {compraAbierta && (
        <CompraDetalleModal
          compraId={compraAbierta}
          onCerrar={() => setCompraAbierta(null)}
          onCancelada={() => {
            if (productoElegido) abrirProducto(productoElegido);
          }}
        />
      )}
    </div>
  );
}
