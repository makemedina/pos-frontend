import { useEffect, useMemo } from 'react';
import { Icono } from './iconos';

/** Selector de foto (camara o galeria) con vista previa. */
export function CampoFoto({
  id,
  etiqueta,
  archivo,
  onCambio,
}: {
  id: string;
  etiqueta: string;
  archivo: File | null;
  onCambio: (archivo: File | null) => void;
}) {
  const previa = useMemo(() => (archivo ? URL.createObjectURL(archivo) : null), [archivo]);
  useEffect(() => () => { if (previa) URL.revokeObjectURL(previa); }, [previa]);
  return (
    <div className="grid-gap-05" style={{ marginTop: 8 }}>
      <span className="fs-13">{etiqueta}</span>
      <label
        htmlFor={id}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          border: '2px dashed var(--ios-gray-3)',
          borderRadius: 12,
          padding: '0.9rem',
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
      {previa && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <img src={previa} alt="Vista previa" style={{ maxHeight: 120, borderRadius: 8 }} />
          <button type="button" onClick={() => onCambio(null)} style={{ width: 'auto', padding: '0 12px' }}>
            Quitar
          </button>
        </div>
      )}
    </div>
  );
}
