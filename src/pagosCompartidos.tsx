// Piezas que comparten Cartera (lo que te deben los clientes) y Cuentas por
// pagar (lo que debes a los proveedores): son la misma cuenta vista desde
// los dos lados, asi que se ven y funcionan igual.
import { useEffect, useMemo, useState } from 'react';
import { Icono } from './iconos';
import { AutorizacionCanceladaError } from './autorizacion';
import { formatoMoneda, formatoFechaHora, etiquetaMetodoPago } from './formato';

// ---------- Cancelar un pago ----------

/**
 * Estado y pasos para cancelar un pago: preguntar "¿seguro?" y cancelar. Si
 * el servidor pide autorizacion (dia anterior o corte cerrado), api.ts abre
 * la espera de autorizacion y la cancelacion sigue sola cuando la aprueban.
 */
export function useCancelarConPin(setMensaje: (mensaje: string) => void) {
  const [confirmandoId, setConfirmandoId] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState(false);

  async function confirmar(
    accion: () => Promise<unknown>,
    opciones: {
      mensajeOk: string;
      /** Recargar lo que cambio (saldos, lista de pagos...). */
      despues?: () => Promise<void> | void;
      /** Codigos del servidor cuyo mensaje se muestra tal cual. */
      codigosConMensajePropio?: string[];
    }
  ) {
    setCancelando(true);
    try {
      await accion();
      setMensaje(opciones.mensajeOk);
      setConfirmandoId(null);
      await opciones.despues?.();
    } catch (err: any) {
      if (err instanceof AutorizacionCanceladaError || err.code === 'AUTORIZACION_RECHAZADA' || err.code === 'REQUIERE_AUTORIZACION') {
        setMensaje(err.message);
      } else if (err.code === 'PAGO_YA_CANCELADO') {
        setMensaje('Este pago ya estaba cancelado.');
        setConfirmandoId(null);
      } else if (opciones.codigosConMensajePropio?.includes(err.code)) {
        setMensaje(err.error);
        setConfirmandoId(null);
      } else {
        setMensaje('No se pudo cancelar el pago.');
      }
    } finally {
      setCancelando(false);
    }
  }

  return {
    confirmandoId,
    cancelando,
    pedir: (id: string) => setConfirmandoId(id),
    cerrar: () => setConfirmandoId(null),
    confirmar,
  };
}

export type CancelarConPin = ReturnType<typeof useCancelarConPin>;

/** Boton "Cancelar pago" y, al tocarlo, el "¿seguro?". */
export function CancelarPago({
  cancelar,
  id,
  pregunta,
  textoBoton,
  onConfirmar,
}: {
  cancelar: CancelarConPin;
  id: string;
  pregunta: string;
  textoBoton: string;
  onConfirmar: () => void;
}) {
  if (cancelar.confirmandoId !== id) {
    return (
      <button
        className="boton-secundario"
        onClick={() => cancelar.pedir(id)}
        style={{ marginTop: 6, width: '100%', background: 'var(--peligro-fondo)', color: 'var(--peligro)' }}
      >
        <Icono nombre="papelera" size={16} /> {textoBoton}
      </button>
    );
  }
  return (
    <div className="bloque-autorizacion mt-6">
      <p className="texto-alerta fw-600">{pregunta}</p>
      <div className="fila-gap-8-mt-8">
        <button onClick={onConfirmar} disabled={cancelar.cancelando} className="flex-1">
          {cancelar.cancelando ? 'Cancelando...' : 'Sí, cancelar'}
        </button>
        <button onClick={cancelar.cerrar} className="flex-1">
          No, regresar
        </button>
      </div>
    </div>
  );
}

// ---------- Historial de pagos (un pago puede cubrir varias notas/facturas) ----------

export interface GrupoDePagos {
  grupoKey: string;
  fecha: string | Date;
  metodosPago: string[];
  montoTotal: number;
  registradoPor: string;
  cancelado: boolean;
  /** Las notas o facturas que cubrio este pago. */
  renglones: { key: string; etiqueta: string; monto: number; cancelado: boolean }[];
  /** Id de un pago del grupo con foto del comprobante, si hay. */
  comprobantePagoId?: string | null;
}

export function HistorialPagosAgrupados({
  grupos,
  queCubre,
  sinPagos,
  cancelar,
  onCancelar,
  onVerComprobante,
  cargandoComprobante,
}: {
  grupos: GrupoDePagos[];
  /** Como se llama lo que cubre un pago: ['nota', 'notas'] o ['factura', 'facturas']. */
  queCubre: [string, string];
  sinPagos: string;
  cancelar: CancelarConPin;
  onCancelar: (grupoKey: string) => void;
  onVerComprobante?: (pagoId: string) => void;
  cargandoComprobante?: boolean;
}) {
  const [uno, varios] = queCubre;
  return (
    <div className="grid-gap-05">
      {grupos.length === 0 && <p className="t-tenue">{sinPagos}</p>}
      {grupos.map((g) => (
        <div key={g.grupoKey} style={{ fontSize: 14, border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '0.75rem', borderRadius: 14 }}>
          <div className="fila-entre">
            <span>
              {formatoFechaHora(new Date(g.fecha))} · {g.metodosPago.map(etiquetaMetodoPago).join(' + ') || '—'}
              <br />
              <small className="t-tenue">Registró: {g.registradoPor}</small>
            </span>
            <strong style={g.cancelado ? { textDecoration: 'line-through', color: 'var(--texto-tenue)' } : undefined}>
              {formatoMoneda(g.montoTotal)}
            </strong>
          </div>

          <div style={{ marginTop: 6, fontSize: 13, color: 'var(--ios-secondary-label)' }}>
            Cubrió{g.renglones.length > 1 ? ` ${g.renglones.length} ${varios}` : ` 1 ${uno}`}:{' '}
            {g.renglones.map((r, idx) => (
              <span key={r.key + idx} style={r.cancelado ? { textDecoration: 'line-through' } : undefined}>
                {r.etiqueta} ({formatoMoneda(r.monto)}){idx < g.renglones.length - 1 ? ', ' : ''}
              </span>
            ))}
          </div>

          {g.comprobantePagoId && onVerComprobante && (
            <button className="boton-secundario mt-6" onClick={() => onVerComprobante(g.comprobantePagoId!)} disabled={cargandoComprobante}>
              <Icono nombre="recibo" size={16} /> Ver comprobante
            </button>
          )}

          {g.cancelado && <div className="aviso-alerta mt-6">❌ Cancelado</div>}

          {!g.cancelado && (
            <CancelarPago
              cancelar={cancelar}
              id={g.grupoKey}
              pregunta={`¿Seguro que quieres cancelar este pago? Se revertirán TODAS las ${varios} que cubrió. No se puede deshacer.`}
              textoBoton="Cancelar este pago"
              onConfirmar={() => onCancelar(g.grupoKey)}
            />
          )}
        </div>
      ))}
    </div>
  );
}

// ---------- Foto del comprobante ----------

/** Abre la foto de un comprobante (la baja del servidor) y la cierra liberando memoria. */
export function useVerFotoComprobante(obtenerFoto: (pagoId: string) => Promise<Blob>, setMensaje: (m: string) => void) {
  const [foto, setFoto] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  async function ver(pagoId: string) {
    setCargando(true);
    try {
      const blob = await obtenerFoto(pagoId);
      setFoto(URL.createObjectURL(blob));
    } catch {
      setMensaje('No se pudo cargar la foto del comprobante.');
    } finally {
      setCargando(false);
    }
  }
  function cerrar() {
    if (foto) URL.revokeObjectURL(foto);
    setFoto(null);
  }
  return { foto, cargando, ver, cerrar };
}

export function ModalFotoComprobante({ foto, titulo, onCerrar }: { foto: string; titulo: string; onCerrar: () => void }) {
  return (
    <div className="modal-fondo" onClick={onCerrar} style={{ zIndex: 40 }}>
      <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="modal-header">
          <p className="titulo">{titulo}</p>
          <button className="boton-cerrar" onClick={onCerrar} aria-label="Cerrar">
            ✕
          </button>
        </div>
        <img src={foto} alt="Comprobante" style={{ maxWidth: '100%', borderRadius: 8 }} />
      </div>
    </div>
  );
}

/** Campo para elegir o tomar la foto del comprobante, con vista previa. */
export function CampoFotoComprobante({ id, archivo, onCambio }: { id: string; archivo: File | null; onCambio: (archivo: File | null) => void }) {
  const previa = useMemo(() => (archivo ? URL.createObjectURL(archivo) : null), [archivo]);
  useEffect(() => () => { if (previa) URL.revokeObjectURL(previa); }, [previa]);
  return (
    <div className="grid-gap-05">
      <span>Foto del comprobante (obligatoria)</span>
      <label
        htmlFor={id}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          border: '2px dashed var(--ios-gray-3)',
          borderRadius: 12,
          padding: '1.25rem',
          cursor: 'pointer',
          color: 'var(--acento)',
          fontWeight: 600,
          textAlign: 'center',
        }}
      >
        {archivo ? <><Icono nombre="adjunto" size={16} /> {archivo.name} (toca para cambiarla)</> : <><Icono nombre="camara" size={16} /> Toca para elegir o tomar la foto</>}
      </label>
      <input
        id={id}
        type="file"
        accept="image/*"
        onChange={(e) => onCambio(e.target.files?.[0] ?? null)}
        style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
      />
      {previa && <img src={previa} alt="Comprobante" style={{ maxWidth: '100%', maxHeight: 200, borderRadius: 8, objectFit: 'contain' }} />}
    </div>
  );
}
