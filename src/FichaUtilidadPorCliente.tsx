import { useEffect, useRef, useState } from 'react';
import { obtenerUtilidadCliente, type UtilidadCliente, type DetalleUtilidadCliente } from './api';
import { formatoMoneda, formatoKg, formatoFecha } from './formato';
import { hayCampo, margenPorcentaje } from './utilidadCliente';

const ESPACIOS_POR_SECCION = 10;

interface Props {
  clientes: UtilidadCliente[];
  periodo: string;
  desde: string;
  hasta: string;
}

function colorUtilidad(n: number | undefined) {
  return n !== undefined && n < 0 ? 'var(--peligro)' : undefined;
}

export function FichaUtilidadPorCliente({ clientes, periodo, desde, hasta }: Props) {
  const [mostrarTodos, setMostrarTodos] = useState(false);
  const [abierto, setAbierto] = useState<UtilidadCliente | null>(null);
  const [detalle, setDetalle] = useState<DetalleUtilidadCliente | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const peticion = useRef(0);

  // Si cambia el periodo con el modal abierto, se cierra.
  useEffect(() => {
    peticion.current++;
    setAbierto(null);
    setDetalle(null);
    setError('');
    setCargando(false);
  }, [periodo, desde, hasta]);

  async function abrir(c: UtilidadCliente) {
    const mia = ++peticion.current;
    setAbierto(c);
    setDetalle(null);
    setError('');
    setCargando(true);
    try {
      const d = await obtenerUtilidadCliente(c.clienteId, {
        periodo,
        desde: periodo === 'rango' ? desde : undefined,
        hasta: periodo === 'rango' ? hasta : undefined,
      });
      if (mia !== peticion.current) return;
      setDetalle(d);
    } catch (e) {
      if (mia !== peticion.current) return;
      setError(e instanceof Error ? e.message : 'No se pudo cargar la utilidad del cliente');
    } finally {
      if (mia === peticion.current) setCargando(false);
    }
  }

  function cerrar() {
    peticion.current++;
    setAbierto(null);
    setDetalle(null);
    setError('');
    setCargando(false);
  }

  const hayUtilidad = hayCampo(clientes, (c) => c.utilidad);
  const visibles = mostrarTodos ? clientes : clientes.slice(0, ESPACIOS_POR_SECCION);

  const margen = detalle ? margenPorcentaje(detalle.utilidad, detalle.vendido) : null;

  return (
    <>
      <div style={{ border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '1rem', borderRadius: 14 }}>
        <h3>Utilidad por cliente</h3>
        <div className="grid-gap-05">
          {clientes.length === 0 && <p className="t-tenue">Sin datos en este periodo.</p>}
          {visibles.map((c) => (
            <button
              key={c.clienteId}
              type="button"
              className="dash-detalle-fila"
              onClick={() => abrir(c)}
            >
              <span className="dash-detalle-fila-texto">
                <span className="dash-detalle-fila-nombre">{c.nombre}</span>
                <span className="t-tenue-12">{c.ventas} venta{c.ventas === 1 ? '' : 's'}</span>
              </span>
              <span className="t-der">
                {hayUtilidad && c.utilidad !== undefined && (
                  <strong style={{ color: colorUtilidad(c.utilidad) }}>{formatoMoneda(c.utilidad)}</strong>
                )}
                <span className="t-tenue-12" style={{ display: 'block' }}>Vendido {formatoMoneda(c.vendido)}</span>
              </span>
              <span className="dash-detalle-fila-flecha" aria-hidden>›</span>
            </button>
          ))}
        </div>
        {clientes.length > ESPACIOS_POR_SECCION && (
          <button
            className="boton-secundario"
            onClick={() => setMostrarTodos((v) => !v)}
            style={{ width: '100%', marginTop: 8 }}
          >
            {mostrarTodos ? 'Mostrar menos' : `Mostrar todos (${clientes.length})`}
          </button>
        )}
      </div>

      {abierto && (
        <div className="modal-fondo" onClick={cerrar}>
          <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '85vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <p className="titulo">{abierto.nombre} — utilidad</p>
              <button className="boton-cerrar" onClick={cerrar} aria-label="Cerrar">✕</button>
            </div>

            {cargando && <p className="t-tenue">Cargando…</p>}
            {error && <p style={{ color: 'var(--peligro)' }}>{error}</p>}

            {detalle && (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginBottom: 12 }}>
                  <div>
                    <div className="t-tenue-12">Vendido</div>
                    <strong>{formatoMoneda(detalle.vendido)}</strong>
                  </div>
                  {detalle.costo !== undefined && (
                    <div>
                      <div className="t-tenue-12">Costo</div>
                      <strong>{formatoMoneda(detalle.costo)}</strong>
                    </div>
                  )}
                  {detalle.utilidad !== undefined && (
                    <div>
                      <div className="t-tenue-12">Utilidad</div>
                      <strong style={{ color: colorUtilidad(detalle.utilidad) }}>{formatoMoneda(detalle.utilidad)}</strong>
                    </div>
                  )}
                  {margen !== null && (
                    <div>
                      <div className="t-tenue-12">Margen</div>
                      <strong style={{ color: colorUtilidad(margen) }}>{margen.toFixed(1)}%</strong>
                    </div>
                  )}
                </div>

                {detalle.ventas.length === 0 && <p className="t-tenue">Sin ventas en este periodo.</p>}

                <div className="grid-gap-05">
                  {detalle.ventas.map((v) => {
                    const hayCostoItems = hayCampo(v.items, (i) => i.costo);
                    const hayUtilItems = hayCampo(v.items, (i) => i.utilidad);
                    return (
                      <div key={v.id} style={{ border: '1px solid var(--ios-separator)', borderRadius: 10, padding: 10 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                          <span>
                            <strong>Folio {v.folio}</strong>
                            <span className="t-tenue-12" style={{ display: 'block' }}>{formatoFecha(v.fecha)}</span>
                          </span>
                          <span className="t-der">
                            <span style={{ display: 'block' }}>Vendido <strong>{formatoMoneda(v.total)}</strong></span>
                            {v.costo !== undefined && <span className="t-tenue-12" style={{ display: 'block' }}>Costo {formatoMoneda(v.costo)}</span>}
                            {v.utilidad !== undefined && (
                              <span style={{ display: 'block', color: colorUtilidad(v.utilidad) }}>
                                Utilidad <strong>{formatoMoneda(v.utilidad)}</strong>
                              </span>
                            )}
                          </span>
                        </div>
                        <div style={{ overflowX: 'auto', marginTop: 8 }}>
                          <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
                            <thead>
                              <tr className="t-tenue-12">
                                <th style={{ textAlign: 'left' }}>Producto</th>
                                <th style={{ textAlign: 'right' }}>Kg</th>
                                <th style={{ textAlign: 'right' }}>Precio</th>
                                <th style={{ textAlign: 'right' }}>Importe</th>
                                {hayCostoItems && <th style={{ textAlign: 'right' }}>Costo</th>}
                                {hayUtilItems && <th style={{ textAlign: 'right' }}>Utilidad</th>}
                              </tr>
                            </thead>
                            <tbody>
                              {v.items.map((i, idx) => (
                                <tr key={idx}>
                                  <td>
                                    {i.producto}
                                    {i.marca && <span className="t-tenue-12"> · {i.marca}</span>}
                                  </td>
                                  <td style={{ textAlign: 'right' }}>{formatoKg(i.cantidad)}</td>
                                  <td style={{ textAlign: 'right' }}>{formatoMoneda(i.precioUnitario)}</td>
                                  <td style={{ textAlign: 'right' }}>{formatoMoneda(i.importe)}</td>
                                  {hayCostoItems && (
                                    <td style={{ textAlign: 'right' }}>{i.costo !== undefined ? formatoMoneda(i.costo) : ''}</td>
                                  )}
                                  {hayUtilItems && (
                                    <td style={{ textAlign: 'right', color: colorUtilidad(i.utilidad) }}>
                                      {i.utilidad !== undefined ? formatoMoneda(i.utilidad) : ''}
                                    </td>
                                  )}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
