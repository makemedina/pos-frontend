import { useEffect, useState } from 'react';
import { Icono } from './iconos';
import { formatoMoneda, formatoFecha, formatoFechaHora } from './formato';
import {
  obtenerTarjetaCredito,
  registrarPagoTarjeta,
  cancelarPagoTarjeta,
  obtenerComprobanteFotoPagoTarjeta,
  type ResumenTarjetaCredito,
} from './api';
import { CampoFotoComprobante, CancelarPago, ModalFotoComprobante, useCancelarConPin, useVerFotoComprobante } from './pagosCompartidos';

interface Props {
  onCerrar: () => void;
}

// Solo administrador. La tarjeta de credito es una sola: cada compra se
// registra en Gastos con "Tarjeta de crédito" (suma a lo que se debe) y cada
// pago a la tarjeta se registra aqui (sale del banco y baja lo que se debe).
export function AdminTarjetaCredito({ onCerrar }: Props) {
  const [datos, setDatos] = useState<ResumenTarjetaCredito | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [monto, setMonto] = useState('');
  const [notas, setNotas] = useState('');
  const [foto, setFoto] = useState<File | null>(null);
  const [guardando, setGuardando] = useState(false);

  const fotoComprobante = useVerFotoComprobante(obtenerComprobanteFotoPagoTarjeta, setMensaje);
  const cancelar = useCancelarConPin(setMensaje);

  useEffect(() => {
    cargar();
  }, []);

  async function cargar() {
    try {
      setDatos(await obtenerTarjetaCredito());
    } catch {
      setMensaje('No se pudo cargar la tarjeta de crédito.');
    }
  }

  function abrirFormulario() {
    // Prellena con lo que se debe, si hay deuda.
    setMonto(datos && datos.deuda > 0 ? String(Math.round(datos.deuda * 100) / 100) : '');
    setNotas('');
    setFoto(null);
    setFormularioAbierto(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!foto) {
      setMensaje('Sube una foto del comprobante antes de guardar.');
      return;
    }
    setGuardando(true);
    try {
      await registrarPagoTarjeta(monto, notas, foto);
      setMensaje('Pago registrado: salió del banco y bajó lo que se debe a la tarjeta.');
      setFormularioAbierto(false);
      setMonto('');
      setNotas('');
      setFoto(null);
      await cargar();
    } catch (err: any) {
      setMensaje(err.error || err.message || 'No se pudo registrar el pago.');
    } finally {
      setGuardando(false);
    }
  }

  const deuda = datos?.deuda ?? 0;
  const aFavor = deuda < 0;

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla contenido-760">
        <div className="fila-entre-centro">
          <h2>Tarjeta de crédito</h2>
          <button onClick={onCerrar}>Cerrar</button>
        </div>

        <p className="t-tenue-13-m0">
          Registra cada compra en Gastos con 'Tarjeta de crédito'. Cuando pagues la tarjeta, regístralo aquí.
        </p>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

        {datos && (
          <div className="tarjeta-sombra" style={{ textAlign: 'center' }}>
            <div className="t-tenue-13">{aFavor ? 'Saldo a favor en la tarjeta' : 'Lo que se debe a la tarjeta'}</div>
            <div style={{ fontSize: 32, fontWeight: 700 }}>{formatoMoneda(Math.abs(deuda))}</div>
          </div>
        )}

        {datos && !formularioAbierto && (
          <button onClick={abrirFormulario}>
            <Icono nombre="tarjeta" size={16} /> Pagar tarjeta
          </button>
        )}

        {formularioAbierto && (
          <form onSubmit={handleSubmit} className="tarjeta-grid-075">
            <h3>Pagar tarjeta</h3>
            <p className="t-tenue-13-m0">Sale del banco.</p>
            <input value={monto} onChange={(e) => setMonto(e.target.value)} type="number" step="0.01" min="0" placeholder="Monto pagado" required />
            <input value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Notas (opcional)" />
            <CampoFotoComprobante id="foto-comprobante-tarjeta" archivo={foto} onCambio={setFoto} />
            <div className="fila-gap-8">
              <button type="submit" disabled={guardando} className="flex-1">
                {guardando ? 'Guardando...' : 'Guardar pago'}
              </button>
              <button type="button" onClick={() => setFormularioAbierto(false)} disabled={guardando} className="flex-1">
                Cancelar
              </button>
            </div>
          </form>
        )}

        {datos && (
          <>
            <h3>Pagos a la tarjeta</h3>
            <div className="lista-tarjetas grid-gap-075">
              {datos.pagos.length === 0 && <p className="t-tenue">Todavía no hay pagos.</p>}
              {datos.pagos.map((pago) => (
                <div key={pago.id} className="tarjeta-sombra">
                  <div className="fila-entre">
                    <div>
                      <strong style={pago.cancelado ? { textDecoration: 'line-through' } : undefined}>
                        {formatoMoneda(pago.monto)}
                      </strong>
                      {pago.notas && <div className="t-tenue-13">{pago.notas}</div>}
                      <div className="t-tenue-12">{formatoFechaHora(new Date(pago.fecha))}</div>
                    </div>
                    <div className="t-der">
                      <small>{pago.registradoPor}</small>
                    </div>
                  </div>

                  {pago.tieneFoto && (
                    <button
                      className="boton-secundario"
                      onClick={() => fotoComprobante.ver(pago.id)}
                      disabled={fotoComprobante.cargando}
                      style={{ width: '100%', marginTop: 8 }}
                    >
                      <Icono nombre="recibo" size={16} /> Ver comprobante
                    </button>
                  )}

                  {pago.cancelado ? (
                    <div className="aviso-alerta mt-8">
                      ❌ Cancelado{pago.canceladoEn ? ` el ${formatoFechaHora(new Date(pago.canceladoEn))}` : ''}
                    </div>
                  ) : (
                    <CancelarPago
                      cancelar={cancelar}
                      id={pago.id}
                      pregunta="¿Seguro que quieres cancelar este pago? No se puede deshacer."
                      textoBoton="Cancelar pago"
                      onConfirmar={() =>
                        cancelar.confirmar(() => cancelarPagoTarjeta(pago.id), {
                          mensajeOk: 'Pago cancelado: el dinero regresó al banco y volvió a deberse a la tarjeta.',
                          despues: cargar,
                        })
                      }
                    />
                  )}
                </div>
              ))}
            </div>

            <h3>Compras con la tarjeta</h3>
            <div className="lista-tarjetas grid-gap-075">
              {datos.cargos.length === 0 && <p className="t-tenue">Todavía no hay compras con tarjeta de crédito.</p>}
              {datos.cargos.map((cargo) => (
                <div key={cargo.id} className="tarjeta-sombra">
                  <div className="fila-entre">
                    <div>
                      <strong>{cargo.concepto}</strong>
                      <div className="t-tenue-13">{cargo.categoria}</div>
                      <div className="t-tenue-12">{formatoFecha(new Date(cargo.fecha))} · {cargo.registradoPor}</div>
                    </div>
                    <strong>{formatoMoneda(cargo.monto)}</strong>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {fotoComprobante.foto && (
        <ModalFotoComprobante foto={fotoComprobante.foto} titulo="Comprobante" onCerrar={fotoComprobante.cerrar} />
      )}
    </div>
  );
}
