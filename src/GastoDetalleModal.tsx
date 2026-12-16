import { useEffect, useState } from 'react';
import { formatoMoneda, etiquetaMetodoPago, formatoFechaHora } from './formato';
import { obtenerComprobanteFotoGasto, type GastoDetalleCorte } from './api';

interface Props {
  gasto: GastoDetalleCorte;
  onCerrar: () => void;
}

export function GastoDetalleModal({ gasto, onCerrar }: Props) {
  const [foto, setFoto] = useState<string | null>(null);
  const [cargandoFoto, setCargandoFoto] = useState(gasto.tieneFoto === true);
  const [errorFoto, setErrorFoto] = useState<string | null>(null);

  useEffect(() => {
    if (gasto.tieneFoto !== true) return;
    let url: string | null = null;
    let cancelado = false;
    setCargandoFoto(true);
    obtenerComprobanteFotoGasto(gasto.id)
      .then((blob) => {
        if (cancelado) return;
        url = URL.createObjectURL(blob);
        setFoto(url);
      })
      .catch((err) => {
        if (!cancelado) setErrorFoto(err?.message || 'No se pudo cargar la foto del comprobante.');
      })
      .finally(() => {
        if (!cancelado) setCargandoFoto(false);
      });
    return () => {
      cancelado = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [gasto.id, gasto.tieneFoto]);

  return (
    <div className="modal-fondo" data-html2canvas-ignore="true" onClick={onCerrar}>
      <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="modal-header">
          <p className="titulo">Gasto: {gasto.concepto}</p>
          <button className="boton-cerrar" onClick={onCerrar} aria-label="Cerrar">
            ✕
          </button>
        </div>
        <div className="grid-gap-05" style={{ fontSize: 14 }}>
          <div>Concepto: <strong>{gasto.concepto}</strong></div>
          <div>Categoría: {gasto.categoria}</div>
          {gasto.proveedor && <div>Proveedor: {gasto.proveedor}</div>}
          <div>Monto: <strong>{formatoMoneda(gasto.monto)}</strong></div>
          <div>Método de pago: {etiquetaMetodoPago(gasto.metodoPago)}</div>
          <div>Fecha: {formatoFechaHora(new Date(gasto.fecha))}</div>
          <div>Registró: {gasto.registradoPor}</div>
          {gasto.tieneFoto === true ? (
            cargandoFoto ? (
              <p className="t-tenue">Cargando foto...</p>
            ) : errorFoto ? (
              <p style={{ color: 'var(--peligro)' }}>{errorFoto}</p>
            ) : foto ? (
              <img src={foto} alt="Comprobante del gasto" style={{ maxWidth: '100%', borderRadius: 8 }} />
            ) : null
          ) : (
            <p className="t-tenue">Sin foto de comprobante</p>
          )}
        </div>
      </div>
    </div>
  );
}
