// Autorizaciones: lo que los vendedores estan esperando que alguien apruebe.
// Solo la ven el administrador y quien tiene "puede autorizar". El primero
// que contesta gana; "Generar código" es para dictarlo por telefono.
import { useEffect, useState } from 'react';
import {
  aprobarAutorizacion,
  generarCodigoAutorizacion,
  listarAutorizacionesPendientes,
  rechazarAutorizacion,
  type AutorizacionPendiente,
} from './api';
import { formatoMoneda, formatoKg } from './formato';

interface Props {
  onCerrar: () => void;
  /** Para refrescar el contador del menu. */
  onCambio?: (pendientes: number) => void;
}

const QUE_ES: Record<AutorizacionPendiente['tipo'], string> = {
  venta_bajo_costo: 'Venta bajo costo',
  cancelacion: 'Cancelación',
  ajuste_inventario: 'Ajuste de inventario',
  correccion: 'Corrección',
};

const CARD = { border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '0.75rem', borderRadius: 14 };

function hace(fecha: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(fecha).getTime()) / 60000));
  return min === 0 ? 'hace un momento' : `hace ${min} min`;
}

export function AdminAutorizaciones({ onCerrar, onCambio }: Props) {
  const [lista, setLista] = useState<AutorizacionPendiente[]>([]);
  const [cargando, setCargando] = useState(true);
  const [ocupadoId, setOcupadoId] = useState<string | null>(null);
  const [codigos, setCodigos] = useState<Record<string, string>>({});
  const [mensaje, setMensaje] = useState<string | null>(null);

  async function cargar() {
    try {
      const l = await listarAutorizacionesPendientes();
      setLista(l);
      onCambio?.(l.length);
    } catch (err: any) {
      setMensaje(err.message || 'No se pudieron cargar las autorizaciones.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
    const t = window.setInterval(() => !document.hidden && cargar(), 5000);
    return () => window.clearInterval(t);
  }, []);

  async function contestar(s: AutorizacionPendiente, accion: 'aprobar' | 'rechazar' | 'codigo') {
    setOcupadoId(s.id);
    setMensaje(null);
    try {
      if (accion === 'aprobar') {
        await aprobarAutorizacion(s.id);
        setMensaje(`Aprobada. ${s.solicitadoPor} ya puede continuar.`);
      } else if (accion === 'rechazar') {
        await rechazarAutorizacion(s.id);
        setMensaje('Rechazada.');
      } else {
        const { codigo } = await generarCodigoAutorizacion(s.id);
        setCodigos((c) => ({ ...c, [s.id]: codigo }));
        return; // sigue pendiente hasta que el vendedor use el codigo
      }
      await cargar();
    } catch (err: any) {
      setMensaje(err.message || 'No se pudo.');
      await cargar();
    } finally {
      setOcupadoId(null);
    }
  }

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla" style={{ width: '100%', maxWidth: 620, display: 'grid', gap: '1rem' }}>
        <div className="fila-entre-centro">
          <h2 className="m-0">Autorizaciones</h2>
          <button onClick={onCerrar}>Cerrar</button>
        </div>
        <p className="t-tenue-13-m0">
          Lo que alguien está esperando que apruebes. Cada aprobación sirve una sola vez, solo para eso que se
          pidió, y caduca en 10 minutos.
        </p>

        {mensaje && (
          <div className="banner-mensaje" onClick={() => setMensaje(null)}>
            {mensaje}
          </div>
        )}

        {cargando ? (
          <p>Cargando…</p>
        ) : lista.length === 0 ? (
          <p className="t-tenue-13-m0">No hay nada esperando autorización.</p>
        ) : (
          lista.map((s) => {
            const renglones: any[] = Array.isArray(s.detalle?.renglones) ? s.detalle!.renglones : [];
            const ocupado = ocupadoId === s.id;
            return (
              <div key={s.id} style={CARD}>
                <div className="t-tenue-12">
                  {QUE_ES[s.tipo] ?? s.tipo} · pide <strong>{s.solicitadoPor}</strong> · {hace(s.creadaEn)}
                </div>
                <p style={{ margin: '6px 0' }}>{s.descripcion}</p>

                {renglones.length > 0 && (
                  <table style={{ width: '100%', fontSize: 13, marginBottom: 6 }}>
                    <tbody>
                      {renglones.map((r, i) => (
                        <tr key={i}>
                          <td>{r.producto}</td>
                          <td>{formatoKg(r.cantidad)} kg</td>
                          <td>a {formatoMoneda(r.precioUnitario)}</td>
                          {r.costoLote != null && <td className="texto-alerta">costo {formatoMoneda(r.costoLote)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {s.detalle?.costoAnterior != null && (
                  <div className="t-tenue-12">
                    Costo: {formatoMoneda(s.detalle.costoAnterior)}
                    {s.detalle.costoNuevo != null && ` → ${formatoMoneda(s.detalle.costoNuevo)}`}
                  </div>
                )}
                {s.detalle?.costoLote != null && renglones.length === 0 && (
                  <div className="t-tenue-12">Costo del lote: {formatoMoneda(s.detalle.costoLote)}/kg</div>
                )}

                {codigos[s.id] && (
                  <div className="bloque-autorizacion mt-6" style={{ textAlign: 'center' }}>
                    <div className="t-tenue-12">Díctale este código a {s.solicitadoPor} (sirve una vez, 10 min):</div>
                    <div style={{ fontSize: 32, fontWeight: 700, letterSpacing: 8 }}>{codigos[s.id]}</div>
                  </div>
                )}

                <div className="fila-gap-8-mt-8">
                  <button className="boton-primario flex-1" disabled={ocupado} onClick={() => contestar(s, 'aprobar')}>
                    Aprobar
                  </button>
                  <button
                    className="flex-1"
                    disabled={ocupado}
                    style={{ color: 'var(--peligro)' }}
                    onClick={() => contestar(s, 'rechazar')}
                  >
                    Rechazar
                  </button>
                </div>
                {!codigos[s.id] && (
                  <button
                    className="boton-secundario"
                    style={{ width: '100%', marginTop: 6 }}
                    disabled={ocupado}
                    onClick={() => contestar(s, 'codigo')}
                  >
                    Generar código para dictar
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
