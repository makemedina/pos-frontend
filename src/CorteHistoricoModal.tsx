import { Icono } from './iconos';
import { useEffect, useState } from 'react';
import { obtenerCorteDelDia, type ResumenCorteDia } from './api';
import { generarImagenRecibo, generarPdfRecibo, compartirArchivo, CompartirCanceladoError } from './reciboExport';
import { ReporteCorte } from './ReporteCorte';
import { formatearDia } from './formato';

interface Props {
  fecha: string; // yyyy-mm-dd
  onCerrar: () => void;
  esAdmin?: boolean;
}

const ELEMENT_ID = 'corte-historico-reporte';

export function CorteHistoricoModal({ fecha, onCerrar, esAdmin = false }: Props) {
  const [resumen, setResumen] = useState<ResumenCorteDia | null>(null);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [exportando, setExportando] = useState<'imagen' | 'pdf' | null>(null);
  const [imagenBlob, setImagenBlob] = useState<Blob | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);

  useEffect(() => {
    setCargando(true);
    obtenerCorteDelDia(fecha)
      .then(setResumen)
      .catch((err: any) => setMensaje(err?.message || 'No se pudo cargar el corte de ese día'))
      .finally(() => setCargando(false));
  }, [fecha]);

  // Generar y compartir van separados a proposito: si se comparte justo
  // despues de generar (que tarda un momento en el celular), el
  // navegador ya no lo reconoce como accion directa del usuario.
  async function generarImagen() {
    setExportando('imagen');
    setMensaje(null);
    try {
      const blob = await generarImagenRecibo(ELEMENT_ID);
      setImagenBlob(blob);
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo generar la imagen del corte.');
    } finally {
      setExportando(null);
    }
  }

  async function compartirImagenLista() {
    if (!imagenBlob) return;
    try {
      await compartirArchivo(imagenBlob, `corte-de-caja-${fecha}.png`, 'image/png');
    } catch (err: any) {
      if (!(err instanceof CompartirCanceladoError)) {
        setMensaje(err?.message || 'No se pudo compartir la imagen.');
      }
    }
  }

  async function generarPdf() {
    setExportando('pdf');
    setMensaje(null);
    try {
      const blob = await generarPdfRecibo(ELEMENT_ID);
      setPdfBlob(blob);
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo generar el PDF del corte.');
    } finally {
      setExportando(null);
    }
  }

  async function compartirPdfListo() {
    if (!pdfBlob) return;
    try {
      await compartirArchivo(pdfBlob, `corte-de-caja-${fecha}.pdf`, 'application/pdf');
    } catch (err: any) {
      if (!(err instanceof CompartirCanceladoError)) {
        setMensaje(err?.message || 'No se pudo compartir el PDF.');
      }
    }
  }

  const fechaLegible = formatearDia(fecha, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="modal-fondo" onClick={onCerrar} style={{ zIndex: 30, alignItems: 'center' }}>
      <div
        className="modal-contenido"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 760, maxHeight: '90vh', overflowY: 'auto', display: 'grid', gap: '1rem' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <h2 style={{ textTransform: 'capitalize', margin: 0 }}>Corte del {fechaLegible}</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {resumen && !cargando && (
              <>
                {!imagenBlob ? (
                  <button onClick={generarImagen} disabled={!!exportando}>
                    {exportando === 'imagen' ? 'Generando...' : <><Icono nombre="imagen" size={16} /> Imagen</>}
                  </button>
                ) : (
                  <button onClick={compartirImagenLista}><Icono nombre="compartir" size={16} /> Compartir imagen</button>
                )}
                {!pdfBlob ? (
                  <button onClick={generarPdf} disabled={!!exportando}>
                    {exportando === 'pdf' ? 'Generando...' : <><Icono nombre="documento" size={16} /> PDF</>}
                  </button>
                ) : (
                  <button onClick={compartirPdfListo}><Icono nombre="compartir" size={16} /> Compartir PDF</button>
                )}
              </>
            )}
            <button onClick={onCerrar} aria-label="Cerrar">✕</button>
          </div>
        </div>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

        {cargando ? (
          <p>Cargando...</p>
        ) : !resumen ? null : (
          <ReporteCorte resumen={resumen} elementId={ELEMENT_ID} esAdmin={esAdmin} />
        )}
      </div>
    </div>
  );
}
