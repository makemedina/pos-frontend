import { useEffect, useRef, useState } from 'react';
import { Palomita } from './Palomita';
import { cambiarComprobantePagoVenta } from './api';

interface Props {
  pagoId: string;
  onCambiada?: () => void;
  // Mismo tamano que los botones chicos "Ver transferencia" del corte.
  compacto?: boolean;
}

// Boton (solo para administrador) que reemplaza la foto de la transferencia
// de un pago. El servidor rechaza con 403 a quien no sea administrador.
export function BotonCambiarFotoPago({ pagoId, onCambiada, compacto }: Props) {
  const [cambiando, setCambiando] = useState(false);
  const [exito, setExito] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const temporizador = useRef<number | null>(null);

  useEffect(() => () => {
    if (temporizador.current) window.clearTimeout(temporizador.current);
  }, []);

  async function cambiar(archivo: File) {
    if (!window.confirm('¿Cambiar la foto de esta transferencia? La foto anterior se reemplaza.')) return;
    setCambiando(true);
    setError(null);
    setExito(false);
    try {
      await cambiarComprobantePagoVenta(pagoId, archivo);
      setExito(true);
      if (temporizador.current) window.clearTimeout(temporizador.current);
      temporizador.current = window.setTimeout(() => setExito(false), 4000);
      onCambiada?.();
    } catch (err: any) {
      setError(err?.error || err?.message || 'No se pudo cambiar la foto.');
    } finally {
      setCambiando(false);
    }
  }

  const idInput = `cambiar-foto-pago-${pagoId}`;
  const estiloBoton = compacto
    ? { width: 'auto', padding: '2px 8px', fontSize: 12 }
    : { width: 'auto' };

  return (
    <span data-html2canvas-ignore="true" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <label
        htmlFor={idInput}
        className="boton-secundario"
        style={{ ...estiloBoton, display: 'inline-block', cursor: cambiando ? 'default' : 'pointer', opacity: cambiando ? 0.6 : 1 }}
        onClick={(e) => e.stopPropagation()}
      >
        {cambiando ? 'Cambiando foto...' : 'Cambiar foto'}
      </label>
      <input
        id={idInput}
        type="file"
        accept="image/*"
        disabled={cambiando}
        style={{ display: 'none' }}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const archivo = e.target.files?.[0];
          e.target.value = '';
          if (archivo) cambiar(archivo);
        }}
      />
      {exito && <small style={{ color: 'var(--exito)' }}><Palomita size={14} /> Foto cambiada.</small>}
      {error && <small style={{ color: 'var(--peligro)' }}>{error}</small>}
    </span>
  );
}
