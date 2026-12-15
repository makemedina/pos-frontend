import { Icono } from './iconos';
import { useEffect, useState } from 'react';
import { formatoMoneda, formatoFecha, formatoFechaHora } from './formato';
import {
  obtenerDetalleCompra,
  cancelarCompra,
  corregirCompraACredito,
  obtenerPagosDeCompra,
  cancelarPagoCompra,
  corregirRenglonCompra,
  API_URL,
  headerAuth,
  type CompraDetalle,
  type PagoCompraHistorial,
  fetchServidor,
} from './api';
import { CorregirRenglon, ListaCorrecciones } from './CorregirRenglon';
import { generarImagenRecibo, generarPdfRecibo, compartirArchivo, CompartirCanceladoError } from './reciboExport';

interface Props {
  compraId: string;
  onCerrar: () => void;
  onCancelada?: () => void;
}

const ELEMENT_ID = 'compra-recibo-render';

function esHoy(fechaIso: string) {
  const f = new Date(fechaIso);
  const hoy = new Date();
  return f.getFullYear() === hoy.getFullYear() && f.getMonth() === hoy.getMonth() && f.getDate() === hoy.getDate();
}

export function CompraDetalleModal({ compraId, onCerrar, onCancelada }: Props) {
  const [compra, setCompra] = useState<CompraDetalle | null>(null);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [exportando, setExportando] = useState<'imagen' | 'pdf' | null>(null);
  const [imagenBlob, setImagenBlob] = useState<Blob | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [confirmandoCancelacion, setConfirmandoCancelacion] = useState(false);
  const [necesitaAutorizacion, setNecesitaAutorizacion] = useState(false);
  const [autorizadoPorTelefono, setAutorizadoPorTelefono] = useState('');
  const [autorizadoPin, setAutorizadoPin] = useState('');
  const [cancelando, setCancelando] = useState(false);
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [facturaAbierta, setFacturaAbierta] = useState<string | null>(null);
  const [cargandoFactura, setCargandoFactura] = useState(false);

  // Historial de abonos de esta compra, para poder cancelar uno que se
  // haya capturado con el metodo de pago equivocado (p.ej. efectivo en vez
  // de transferencia), aunque la factura ya no sea de hoy.
  const [pagos, setPagos] = useState<PagoCompraHistorial[]>([]);
  const [confirmandoCancelarPagoId, setConfirmandoCancelarPagoId] = useState<string | null>(null);
  const [necesitaAutorizacionPago, setNecesitaAutorizacionPago] = useState(false);
  const [autorizadoPorTelefonoPago, setAutorizadoPorTelefonoPago] = useState('');
  const [autorizadoPinPago, setAutorizadoPinPago] = useState('');
  const [cancelandoPago, setCancelandoPago] = useState(false);

  // Corregir un renglon (producto o costo por kg) sin cancelar la compra.
  const [eligiendoRenglon, setEligiendoRenglon] = useState(false);
  const [loteACorregir, setLoteACorregir] = useState<string | null>(null);

  useEffect(() => {
    obtenerDetalleCompra(compraId)
      .then(setCompra)
      .catch(() => setMensaje('No se pudo cargar el detalle de la compra.'))
      .finally(() => setCargando(false));
    obtenerPagosDeCompra(compraId)
      .then(setPagos)
      .catch(() => {});
  }, [compraId]);

  function pedirCancelarPago(pagoId: string) {
    setConfirmandoCancelarPagoId(pagoId);
    setNecesitaAutorizacionPago(false);
    setAutorizadoPorTelefonoPago('');
    setAutorizadoPinPago('');
  }

  async function confirmarCancelarPago(pagoId: string) {
    setCancelandoPago(true);
    try {
      await cancelarPagoCompra(
        compraId,
        pagoId,
        necesitaAutorizacionPago
          ? { telefono: autorizadoPorTelefonoPago, pin: autorizadoPinPago }
          : undefined
      );
      setMensaje('Pago cancelado.');
      setConfirmandoCancelarPagoId(null);
      setNecesitaAutorizacionPago(false);
      setAutorizadoPorTelefonoPago('');
      setAutorizadoPinPago('');
      const [compraActualizada, pagosData] = await Promise.all([
        obtenerDetalleCompra(compraId),
        obtenerPagosDeCompra(compraId),
      ]);
      setCompra(compraActualizada);
      setPagos(pagosData);
      onCancelada?.();
    } catch (err: any) {
      if (err.code === 'REQUIERE_AUTORIZACION') {
        setNecesitaAutorizacionPago(true);
        setMensaje('Este pago es de un día anterior: se necesita el teléfono y PIN de un administrador para cancelarlo.');
      } else if (err.code === 'PAGO_YA_CANCELADO') {
        setMensaje('Este pago ya estaba cancelado.');
        setConfirmandoCancelarPagoId(null);
      } else {
        setMensaje(err.error || 'No se pudo cancelar el pago.');
      }
    } finally {
      setCancelandoPago(false);
    }
  }

  // Generar y compartir van separados a proposito: en el celular, si se
  // llama a compartir() justo despues de generar la imagen (que tarda un
  // momento), el navegador ya no lo reconoce como accion directa del
  // usuario y lo bloquea.
  async function generarImagen() {
    setExportando('imagen');
    try {
      const blob = await generarImagenRecibo(ELEMENT_ID);
      setImagenBlob(blob);
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo generar la imagen.');
    } finally {
      setExportando(null);
    }
  }

  async function compartirImagenLista() {
    if (!imagenBlob) return;
    try {
      await compartirArchivo(imagenBlob, `compra-${compra?.numeroFactura || compraId}.png`, 'image/png');
    } catch (err: any) {
      if (!(err instanceof CompartirCanceladoError)) {
        setMensaje(err?.message || 'No se pudo compartir la imagen.');
      }
    }
  }

  async function generarPdf() {
    setExportando('pdf');
    try {
      const blob = await generarPdfRecibo(ELEMENT_ID);
      setPdfBlob(blob);
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo generar el PDF.');
    } finally {
      setExportando(null);
    }
  }

  async function compartirPdfListo() {
    if (!pdfBlob) return;
    try {
      await compartirArchivo(pdfBlob, `compra-${compra?.numeroFactura || compraId}.pdf`, 'application/pdf');
    } catch (err: any) {
      if (!(err instanceof CompartirCanceladoError)) {
        setMensaje(err?.message || 'No se pudo compartir el PDF.');
      }
    }
  }

  async function verFactura() {
    setCargandoFactura(true);
    try {
      const res = await fetchServidor(`${API_URL}/compras/${compraId}/factura`, { headers: headerAuth() });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      setFacturaAbierta(URL.createObjectURL(blob));
    } catch {
      setMensaje('No se pudo cargar la foto de la factura.');
    } finally {
      setCargandoFactura(false);
    }
  }

  function cerrarFactura() {
    if (facturaAbierta) URL.revokeObjectURL(facturaAbierta);
    setFacturaAbierta(null);
  }

  async function corregirACredito() {
    setCorrigiendo(true);
    try {
      await corregirCompraACredito(compraId);
      setCompra(await obtenerDetalleCompra(compraId));
      setMensaje('Corregido: esta compra ahora queda a crédito, sin pago registrado.');
    } catch (err: any) {
      if (err.code === 'CORTE_YA_HECHO') {
        setMensaje('Ya se guardó el corte de hoy, así que ya no se puede corregir aquí. Habla con un administrador.');
      } else {
        setMensaje(err.error || 'No se pudo corregir la compra.');
      }
    } finally {
      setCorrigiendo(false);
    }
  }

  async function guardarCorreccion(
    loteId: string,
    cambios: { varianteId?: string; costoUnitario?: number },
    autorizacion: { telefono: string; pin: string }
  ) {
    const r = await corregirRenglonCompra(compraId, loteId, cambios, autorizacion);
    setLoteACorregir(null);
    setEligiendoRenglon(false);
    const partes = ['Corrección guardada.'];
    if (r.saldoAFavorGenerado > 0) partes.push(`Quedó ${formatoMoneda(r.saldoAFavorGenerado)} de saldo a favor con el proveedor.`);
    else if (r.saldoPendienteDespues > 0) partes.push(`La compra quedó con saldo pendiente de ${formatoMoneda(r.saldoPendienteDespues)}.`);
    setMensaje(partes.join(' '));
    const [compraActualizada, pagosData] = await Promise.all([obtenerDetalleCompra(compraId), obtenerPagosDeCompra(compraId)]);
    setCompra(compraActualizada);
    setPagos(pagosData);
    onCancelada?.();
  }

  async function confirmarCancelacion() {
    setCancelando(true);
    try {
      await cancelarCompra(
        compraId,
        necesitaAutorizacion ? { telefono: autorizadoPorTelefono, pin: autorizadoPin } : undefined
      );
      setMensaje('Compra cancelada. El inventario de esa mercancía se puso en cero.');
      setConfirmandoCancelacion(false);
      setNecesitaAutorizacion(false);
      onCancelada?.();
      const actualizada = await obtenerDetalleCompra(compraId);
      setCompra(actualizada);
    } catch (err: any) {
      if (err.code === 'REQUIERE_AUTORIZACION') {
        setNecesitaAutorizacion(true);
        setMensaje('Esta compra es de un día anterior: se necesita el teléfono y PIN de un administrador para cancelarla.');
      } else {
        setMensaje(err.error || 'No se pudo cancelar la compra.');
      }
    } finally {
      setCancelando(false);
    }
  }

  return (
    <div className="modal-fondo" onClick={onCerrar} style={{ zIndex: 30 }}>
      <div className="modal-contenido" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <p className="titulo">{compra ? `Compra a ${compra.proveedor.nombre}` : 'Compra'}</p>
          <button className="boton-cerrar" onClick={onCerrar} aria-label="Cerrar">✕</button>
        </div>

        {mensaje && <div className="banner-mensaje">{mensaje}</div>}
        {cargando && <p className="t-centro-tenue">Cargando...</p>}

        {compra && (
          <div id={ELEMENT_ID}>
            <div className="resumen-nota">
              <div className="linea-resumen">
                <span>Fecha</span>
                <span>{formatoFechaHora(new Date(compra.fecha))}</span>
              </div>
              <div className="linea-resumen">
                <span>Factura</span>
                <span>{compra.numeroFactura || 'Sin factura'}</span>
              </div>
              <div className="linea-resumen">
                <span>Proveedor</span>
                <span>{compra.proveedor.nombre}</span>
              </div>
            </div>

            <div className="resumen-nota">
              {compra.items.map((it, idx) => (
                <div key={idx} className="linea-resumen">
                  <span>
                    {it.producto} {it.marca} · {it.cantidad} kg × {formatoMoneda(it.costoUnitario)}/kg
                  </span>
                  <span>{formatoMoneda(it.subtotal)}</span>
                </div>
              ))}
              <div className="linea-resumen total">
                <span>Total</span>
                <span>{formatoMoneda(compra.total)}</span>
              </div>
            </div>

            <div className="linea-resumen">
              <span>Método(s) de pago</span>
              <span>{compra.metodosPago.join(', ') || 'Sin pago registrado'}</span>
            </div>
            <div className="linea-resumen">
              <span>Estado</span>
              <span className={compra.estadoPago === 'pagada' ? '' : 'texto-alerta'}>
                {compra.estadoPago === 'pagada' ? 'Pagada' : `Saldo: ${formatoMoneda(compra.saldoPendiente)}`}
              </span>
            </div>

            {compra.cancelada && (
              <div className="aviso-alerta mt-8">
                ❌ Esta compra fue cancelada{compra.canceladaEn ? ` el ${formatoFechaHora(new Date(compra.canceladaEn))}` : ''}.
                El inventario que había agregado ya se puso en cero.
              </div>
            )}

            {!compra.cancelada && pagos.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <h3 style={{ fontSize: 15, marginBottom: 6 }}>Historial de abonos</h3>
                <div className="grid-gap-05">
                  {pagos.map((p) => (
                    <div key={p.id} style={{ fontSize: 14, borderBottom: '1px solid var(--ios-separator)', paddingBottom: 6 }}>
                      <div className="fila-entre">
                        <span>
                          {formatoFecha(new Date(p.fecha))} · {new Date(p.fecha).toLocaleTimeString()} · {p.metodoPago}
                          <br />
                          <small className="t-tenue">Registró: {p.registradoPor.nombre}</small>
                        </span>
                        <strong style={p.cancelado ? { textDecoration: 'line-through', color: 'var(--texto-tenue)' } : undefined}>
                          {formatoMoneda(p.monto)}
                        </strong>
                      </div>

                      {p.cancelado && (
                        <div className="aviso-alerta mt-6">
                          ❌ Cancelado{p.canceladoEn ? ` el ${formatoFechaHora(new Date(p.canceladoEn))}` : ''}
                        </div>
                      )}

                      {!p.cancelado &&
                        (confirmandoCancelarPagoId === p.id ? (
                          <div className="bloque-autorizacion mt-6">
                            <p className="texto-alerta fw-600">
                              ¿Seguro que quieres cancelar este pago? No se puede deshacer.
                            </p>
                            {necesitaAutorizacionPago && (
                              <>
                                <input
                                  placeholder="Teléfono del administrador"
                                  value={autorizadoPorTelefonoPago}
                                  onChange={(e) => setAutorizadoPorTelefonoPago(e.target.value)}
                                />
                                <input
                                  placeholder="PIN"
                                  type="password"
                                  value={autorizadoPinPago}
                                  onChange={(e) => setAutorizadoPinPago(e.target.value)}
                                />
                              </>
                            )}
                            <div className="fila-gap-8-mt-8">
                              <button onClick={() => confirmarCancelarPago(p.id)} disabled={cancelandoPago} className="flex-1">
                                {cancelandoPago ? 'Cancelando...' : 'Sí, cancelar'}
                              </button>
                              <button onClick={() => setConfirmandoCancelarPagoId(null)} className="flex-1">
                                No, regresar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            className="boton-secundario"
                            onClick={() => pedirCancelarPago(p.id)}
                            style={{ marginTop: 6, width: '100%', background: 'var(--peligro-fondo)', color: 'var(--peligro)' }}
                          >
                            <Icono nombre="papelera" size={16} /> Cancelar pago
                          </button>
                        ))}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {compra.fotoFacturaKey && (
              <button
                className="boton-secundario"
                onClick={verFactura}
                disabled={cargandoFactura}
                style={{ width: '100%', marginTop: 8 }}
              >
                {cargandoFactura ? 'Cargando...' : <><Icono nombre="recibo" size={16} /> Ver foto de la factura</>}
              </button>
            )}

            {!compra.cancelada && compra.metodosPago.length > 0 && esHoy(compra.fecha) && (
              <button
                className="boton-secundario"
                onClick={corregirACredito}
                disabled={corrigiendo}
                style={{ width: '100%', marginTop: 8 }}
              >
                {corrigiendo ? 'Corrigiendo...' : '↩️ Se capturó mal: cambiar a crédito (sin pago)'}
              </button>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              {!imagenBlob ? (
                <button onClick={generarImagen} disabled={!!exportando} className="flex-1">
                  {exportando === 'imagen' ? 'Generando...' : <><Icono nombre="imagen" size={16} /> Generar imagen</>}
                </button>
              ) : (
                <button onClick={compartirImagenLista} className="flex-1"><Icono nombre="compartir" size={16} /> Compartir imagen</button>
              )}
              {!pdfBlob ? (
                <button onClick={generarPdf} disabled={!!exportando} className="flex-1">
                  {exportando === 'pdf' ? 'Generando...' : <><Icono nombre="documento" size={16} /> Generar PDF</>}
                </button>
              ) : (
                <button onClick={compartirPdfListo} className="flex-1"><Icono nombre="compartir" size={16} /> Compartir PDF</button>
              )}
            </div>

            <ListaCorrecciones correcciones={compra.correcciones} />

            {!compra.cancelada && compra.items.some((it) => it.loteId) && !loteACorregir && !eligiendoRenglon && (
              <button className="boton-secundario" onClick={() => setEligiendoRenglon(true)} style={{ width: '100%', marginTop: 8 }}>
                ✏️ Corregir producto o costo
              </button>
            )}

            {eligiendoRenglon && !loteACorregir && (
              <div className="bloque-autorizacion mt-8">
                <p className="fw-600" style={{ margin: 0 }}>¿Qué renglón quieres corregir?</p>
                {compra.items.filter((it) => it.loteId).map((it) => (
                  <button
                    key={it.loteId}
                    className="boton-secundario"
                    onClick={() => setLoteACorregir(it.loteId!)}
                    style={{ width: '100%', marginTop: 8, justifyContent: 'flex-start', textAlign: 'left' }}
                  >
                    {it.producto} {it.marca} · {it.cantidad} kg × {formatoMoneda(it.costoUnitario)}/kg
                  </button>
                ))}
                <button onClick={() => setEligiendoRenglon(false)} style={{ width: '100%', marginTop: 8 }}>
                  Regresar
                </button>
              </div>
            )}

            {loteACorregir && (() => {
              const it = compra.items.find((i) => i.loteId === loteACorregir);
              if (!it || !it.varianteId) return null;
              return (
                <CorregirRenglon
                  key={loteACorregir}
                  modo="compra"
                  renglon={{
                    varianteId: it.varianteId,
                    producto: it.producto,
                    marca: it.marca,
                    cantidad: it.cantidad,
                    costoUnitario: it.costoUnitario,
                  }}
                  cantidadVendida={it.cantidadVendidaOAjustada}
                  renglonesVenta={it.renglonesVenta}
                  compra={{ total: compra.total, saldoPendiente: compra.saldoPendiente }}
                  onGuardar={(cambios, aut) => guardarCorreccion(loteACorregir, cambios, aut)}
                  onCancelar={() => setLoteACorregir(null)}
                />
              );
            })()}

            {!compra.cancelada && !confirmandoCancelacion && (
              <button
                className="boton-secundario"
                onClick={() => setConfirmandoCancelacion(true)}
                style={{ width: '100%', marginTop: 8, background: 'var(--peligro-fondo)', color: 'var(--peligro)' }}
              >
                <Icono nombre="papelera" size={16} /> Cancelar compra
              </button>
            )}

            {confirmandoCancelacion && (
              <div className="bloque-autorizacion mt-8">
                <p className="texto-alerta fw-600">
                  ¿Seguro que quieres cancelar esta compra? Solo se puede si nada de esa
                  mercancía se ha vendido todavía. Esta acción no se puede deshacer.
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
                    {cancelando ? 'Cancelando...' : 'Sí, cancelar compra'}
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
          </div>
        )}
      </div>

      {facturaAbierta && (
        <div className="modal-fondo" onClick={cerrarFactura} style={{ zIndex: 40 }}>
          <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <p className="titulo">Factura</p>
              <button className="boton-cerrar" onClick={cerrarFactura} aria-label="Cerrar">✕</button>
            </div>
            <img src={facturaAbierta} alt="Factura" style={{ maxWidth: '100%', borderRadius: 8 }} />
          </div>
        </div>
      )}
    </div>
  );
}
