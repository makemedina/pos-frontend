import { Icono } from './iconos';
import { useEffect, useState } from 'react';
import { formatoMoneda, etiquetaMetodoPago, formatoFechaHora } from './formato';
import { obtenerDetalleVenta, cancelarVenta, obtenerUtilidadVenta, corregirRenglonVenta, type VentaDetalle, type UtilidadVenta } from './api';
import { CorregirRenglon, ListaCorrecciones } from './CorregirRenglon';
import { ReciboModal } from './ReciboModal';
import type { DatosRecibo } from './construirRecibo';

interface Props {
  ventaId: string;
  esAdmin?: boolean;
  onCerrar: () => void;
  onCancelada?: () => void;
}

export function VentaDetalleModal({ ventaId, esAdmin, onCerrar, onCancelada }: Props) {
  const [venta, setVenta] = useState<VentaDetalle | null>(null);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [mostrarRecibo, setMostrarRecibo] = useState(false);
  const [confirmandoCancelacion, setConfirmandoCancelacion] = useState(false);
  const [necesitaAutorizacion, setNecesitaAutorizacion] = useState(false);
  const [autorizadoPorTelefono, setAutorizadoPorTelefono] = useState('');
  const [autorizadoPin, setAutorizadoPin] = useState('');
  const [cancelando, setCancelando] = useState(false);
  const [pestana, setPestana] = useState<'detalle' | 'utilidad'>('detalle');
  const [utilidad, setUtilidad] = useState<UtilidadVenta | null>(null);
  const [cargandoUtilidad, setCargandoUtilidad] = useState(false);

  // Corregir el producto de un renglon (se capturo uno por otro).
  const [eligiendoRenglon, setEligiendoRenglon] = useState(false);
  const [itemACorregir, setItemACorregir] = useState<string | null>(null);

  useEffect(() => {
    obtenerDetalleVenta(ventaId)
      .then(setVenta)
      .catch(() => setMensaje('No se pudo cargar el detalle de la nota.'))
      .finally(() => setCargando(false));
  }, [ventaId]);

  useEffect(() => {
    if (!esAdmin) return;
    setCargandoUtilidad(true);
    obtenerUtilidadVenta(ventaId)
      .then(setUtilidad)
      .catch(() => {})
      .finally(() => setCargandoUtilidad(false));
  }, [ventaId, esAdmin]);

  async function guardarCorreccion(itemId: string, varianteId: string, autorizacion: { telefono: string; pin: string }) {
    await corregirRenglonVenta(ventaId, itemId, varianteId, autorizacion);
    setItemACorregir(null);
    setEligiendoRenglon(false);
    setMensaje('Corrección guardada. El inventario de los dos productos ya quedó ajustado.');
    setVenta(await obtenerDetalleVenta(ventaId));
    if (esAdmin) obtenerUtilidadVenta(ventaId).then(setUtilidad).catch(() => {});
    onCancelada?.();
  }

  async function confirmarCancelacion() {
    setCancelando(true);
    try {
      await cancelarVenta(
        ventaId,
        necesitaAutorizacion ? { telefono: autorizadoPorTelefono, pin: autorizadoPin } : undefined
      );
      setMensaje('Venta cancelada. El stock se regresó al inventario.');
      setConfirmandoCancelacion(false);
      setNecesitaAutorizacion(false);
      onCancelada?.();
      const actualizada = await obtenerDetalleVenta(ventaId);
      setVenta(actualizada);
    } catch (err: any) {
      if (err.code === 'REQUIERE_AUTORIZACION') {
        setNecesitaAutorizacion(true);
        setMensaje('Esta venta es de un día anterior: se necesita el teléfono y PIN de un administrador para cancelarla.');
      } else {
        setMensaje(err.error || 'No se pudo cancelar la venta.');
      }
    } finally {
      setCancelando(false);
    }
  }

  const datosRecibo: DatosRecibo | null = venta
    ? {
        folio: venta.folio,
        fecha: formatoFechaHora(new Date(venta.fecha)),
        vendedor: venta.vendedor.nombre,
        cliente: { nombre: venta.cliente.nombre, telefono: venta.cliente.telefono },
        items: venta.items.map((it) => ({
          producto: it.producto,
          marca: it.marca,
          cantidad: it.cantidad,
          precioUnitario: it.precioUnitario,
        })),
        cargoDomicilio: venta.cargoDomicilio,
        total: venta.total,
        // Un pago se pudo haber repartido entre efectivo y transferencia, o
        // la nota pudo recibir varios abonos con el mismo metodo -- se
        // agrupa por metodo para no repetir renglones.
        pagos: Object.entries(
          venta.pagos.reduce<Record<string, number>>((acc, p) => {
            acc[p.metodoPago] = (acc[p.metodoPago] || 0) + p.monto;
            return acc;
          }, {})
        ).map(([metodoPago, monto]) => ({ metodoPago, monto })),
        esCredito: venta.esCredito,
        saldoPendiente: venta.saldoPendiente,
      }
    : null;

  return (
    <div className="modal-fondo" onClick={onCerrar} style={{ zIndex: 30 }}>
      <div className="modal-contenido" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <p className="titulo">{venta ? `Venta #${venta.folio}` : 'Nota'}</p>
          <button className="boton-cerrar" onClick={onCerrar} aria-label="Cerrar">✕</button>
        </div>

        {mensaje && <div className="banner-mensaje">{mensaje}</div>}

        {cargando && <p className="t-centro-tenue">Cargando...</p>}

        {venta && esAdmin && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <button
              onClick={() => setPestana('detalle')}
              style={pestana === 'detalle' ? {} : { background: 'transparent', color: 'var(--ios-secondary-label)' }}
            >
              Detalle
            </button>
            <button
              onClick={() => setPestana('utilidad')}
              style={pestana === 'utilidad' ? {} : { background: 'transparent', color: 'var(--ios-secondary-label)' }}
            >
              📈 Utilidad
            </button>
          </div>
        )}

        {venta && pestana === 'utilidad' && esAdmin && (
          <div className="grid-gap-8">
            {cargandoUtilidad && <p className="t-centro-tenue">Cargando utilidad...</p>}
            {!cargandoUtilidad && !utilidad && (
              <p className="t-centro-tenue">No se pudo cargar la utilidad de esta venta.</p>
            )}
            {utilidad && (
              <>
                <div className="resumen-nota">
                  {utilidad.items.map((it, idx) => (
                    <div key={idx} className="linea-resumen">
                      <span>
                        {it.producto} {it.marca} · {it.cantidad} kg
                        <br />
                        <small className="t-tenue">
                          Costo {formatoMoneda(it.costoUnitario)} · Precio {formatoMoneda(it.precioUnitario)}
                        </small>
                      </span>
                      <span>{formatoMoneda(it.utilidad)}</span>
                    </div>
                  ))}
                  <div className="linea-resumen total">
                    <span>Utilidad total (en papel)</span>
                    <span>{formatoMoneda(utilidad.utilidadDevengada)}</span>
                  </div>
                </div>
                {Math.abs(utilidad.utilidadCobrada - utilidad.utilidadDevengada) > 0.01 && (
                  <div className="linea-resumen">
                    <span>Utilidad ya cobrada</span>
                    <span>{formatoMoneda(utilidad.utilidadCobrada)}</span>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {venta && pestana === 'detalle' && (
          <>
            <div className="resumen-nota">
              <div className="linea-resumen">
                <span>Fecha</span>
                <span>{formatoFechaHora(new Date(venta.fecha))}</span>
              </div>
              <div className="linea-resumen">
                <span>Cliente</span>
                <span>{venta.cliente.nombre}</span>
              </div>
              <div className="linea-resumen">
                <span>Atendió</span>
                <span>{venta.vendedor.nombre}</span>
              </div>
            </div>

            <div className="resumen-nota">
              {venta.items.map((it, idx) => (
                <div key={idx} className="linea-resumen">
                  <span>
                    {it.producto} {it.marca} · {it.cantidad} kg × {formatoMoneda(it.precioUnitario)}/kg
                  </span>
                  <span>{formatoMoneda(it.subtotal)}</span>
                </div>
              ))}
              {!!venta.cargoDomicilio && venta.cargoDomicilio > 0 && (
                <div className="linea-resumen">
                  <span>Servicio a domicilio</span>
                  <span>{formatoMoneda(venta.cargoDomicilio)}</span>
                </div>
              )}
              <div className="linea-resumen total">
                <span>Total</span>
                <span>{formatoMoneda(venta.total)}</span>
              </div>
            </div>

            <div className="linea-resumen">
              <span>Método(s) de pago</span>
              <span>{venta.metodosPago.map(etiquetaMetodoPago).join(', ') || 'Sin pago registrado'}</span>
            </div>
            <div className="linea-resumen">
              <span>Estado</span>
              <span className={venta.estadoPago === 'pagada' ? '' : 'texto-alerta'}>
                {venta.estadoPago === 'pagada' ? 'Pagada' : `Saldo: ${formatoMoneda(venta.saldoPendiente)}`}
              </span>
            </div>

            {venta.cancelada && (
              <div className="aviso-alerta mt-8">
                ❌ Esta venta fue cancelada{venta.canceladaEn ? ` el ${formatoFechaHora(new Date(venta.canceladaEn))}` : ''}.
                El stock ya fue regresado al inventario.
              </div>
            )}

            <button className="boton-primario" onClick={() => setMostrarRecibo(true)} style={{ marginTop: 12 }}>
              <Icono nombre="recibo" size={16} /> Generar recibo
            </button>

            <ListaCorrecciones correcciones={venta.correcciones} />

            {!venta.cancelada && venta.items.some((it) => it.id) && !itemACorregir && !eligiendoRenglon && (
              <button className="boton-secundario" onClick={() => setEligiendoRenglon(true)} style={{ width: '100%', marginTop: 8 }}>
                ✏️ Corregir producto
              </button>
            )}

            {eligiendoRenglon && !itemACorregir && (
              <div className="bloque-autorizacion mt-8">
                <p className="fw-600" style={{ margin: 0 }}>¿Qué renglón se capturó mal?</p>
                {venta.items.filter((it) => it.id).map((it) => (
                  <button
                    key={it.id}
                    className="boton-secundario"
                    onClick={() => setItemACorregir(it.id!)}
                    style={{ width: '100%', marginTop: 8, justifyContent: 'flex-start', textAlign: 'left' }}
                  >
                    {it.producto} {it.marca} · {it.cantidad} kg × {formatoMoneda(it.precioUnitario)}/kg
                  </button>
                ))}
                <button onClick={() => setEligiendoRenglon(false)} style={{ width: '100%', marginTop: 8 }}>
                  Regresar
                </button>
              </div>
            )}

            {itemACorregir && (() => {
              const it = venta.items.find((i) => i.id === itemACorregir);
              if (!it || !it.varianteId) return null;
              return (
                <CorregirRenglon
                  key={itemACorregir}
                  modo="venta"
                  renglon={{ varianteId: it.varianteId, producto: it.producto, marca: it.marca, cantidad: it.cantidad }}
                  onGuardar={(cambios, aut) => guardarCorreccion(itemACorregir, cambios.varianteId!, aut)}
                  onCancelar={() => setItemACorregir(null)}
                />
              );
            })()}

            {!venta.cancelada && !confirmandoCancelacion && (
              <button
                className="boton-secundario"
                onClick={() => setConfirmandoCancelacion(true)}
                style={{ width: '100%', marginTop: 8, background: 'var(--peligro-fondo)', color: 'var(--peligro)' }}
              >
                <Icono nombre="papelera" size={16} /> Cancelar venta
              </button>
            )}

            {confirmandoCancelacion && (
              <div className="bloque-autorizacion mt-8">
                <p className="texto-alerta fw-600">
                  ¿Seguro que quieres cancelar esta venta? El stock se regresará al inventario
                  y el saldo pendiente quedará en cero. Esta acción no se puede deshacer.
                </p>

                {necesitaAutorizacion && (
                  <>
                    <input
                      placeholder="Teléfono del administrador"
                      value={autorizadoPorTelefono}
                      onChange={(e) => setAutorizadoPorTelefono(e.target.value)}
                    />
                    <input
                      placeholder="PIN"
                      type="password"
                      value={autorizadoPin}
                      onChange={(e) => setAutorizadoPin(e.target.value)}
                    />
                  </>
                )}

                <div className="fila-gap-8-mt-8">
                  <button onClick={confirmarCancelacion} disabled={cancelando} className="flex-1">
                    {cancelando ? 'Cancelando...' : 'Sí, cancelar venta'}
                  </button>
                  <button
                    onClick={() => {
                      setConfirmandoCancelacion(false);
                      setNecesitaAutorizacion(false);
                    }}
                    className="flex-1"
                  >
                    No, regresar
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {mostrarRecibo && datosRecibo && (
        <ReciboModal datos={datosRecibo} onCerrar={() => setMostrarRecibo(false)} />
      )}
    </div>
  );
}
