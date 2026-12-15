import { Icono } from './iconos';
import { useEffect, useState } from 'react';
import { formatoMoneda } from './formato';
import { obtenerCorteDelDia, guardarCorte, actualizarCorte, type ResumenCorteDia } from './api';
import {
  generarImagenRecibo,
  generarPdfRecibo,
  compartirArchivo,
  CompartirCanceladoError,
  puedeCopiarImagen,
  copiarImagen,
  MENSAJE_IMAGEN_COPIADA,
} from './reciboExport';
import { ReporteCorte } from './ReporteCorte';

interface Props {
  // Solo el administrador ve y captura bancos; el vendedor solo efectivo.
  esAdmin: boolean;
  onCerrar: () => void;
  onVerHistorial?: () => void;
}

export function AdminCorteCaja({ esAdmin, onCerrar, onVerHistorial }: Props) {
  const [efectivoContado, setEfectivoContado] = useState('');
  const [saldoBancoContado, setSaldoBancoContado] = useState('');
  const [observacion, setObservacion] = useState('');
  const [efectivoCuadra, setEfectivoCuadra] = useState(false);
  // Banco pendiente de un corte ya guardado por un vendedor (solo admin).
  const [bancoPendiente, setBancoPendiente] = useState('');
  const [guardandoBanco, setGuardandoBanco] = useState(false);
  const [usarFechaPersonalizada, setUsarFechaPersonalizada] = useState(false);
  const [fechaPersonalizada, setFechaPersonalizada] = useState(() => {
    const ayer = new Date();
    ayer.setDate(ayer.getDate() - 1);
    return ayer.toISOString().slice(0, 10);
  });
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [resumen, setResumen] = useState<ResumenCorteDia | null>(null);
  const [cargando, setCargando] = useState(true);
  const [exportando, setExportando] = useState<'imagen' | 'pdf' | null>(null);
  const [imagenBlob, setImagenBlob] = useState<Blob | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);

  useEffect(() => {
    cargarResumen();
  }, []);

  async function cargarResumen() {
    setCargando(true);
    try {
      const data = await obtenerCorteDelDia();
      setResumen(data);
    } catch {
      setMensaje('No se pudo cargar el resumen del día');
    } finally {
      setCargando(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!efectivoCuadra && !observacion.trim()) {
      setMensaje('Si el efectivo no cuadra, escribe en la observación por qué.');
      return;
    }
    try {
      await guardarCorte(
        Number(efectivoContado),
        esAdmin && saldoBancoContado.trim() !== '' ? Number(saldoBancoContado) : null,
        usarFechaPersonalizada ? fechaPersonalizada : undefined,
        observacion,
        efectivoCuadra
      );
      setMensaje(esAdmin && saldoBancoContado.trim() !== '' ? 'Corte de caja guardado' : 'Corte de caja guardado. El saldo en banco queda pendiente para el administrador.');
      setEfectivoContado('');
      setSaldoBancoContado('');
      setObservacion('');
      setEfectivoCuadra(false);
      setUsarFechaPersonalizada(false);
      cargarResumen();
    } catch (err: any) {
      if (err.code === 'CORTE_YA_EXISTE') {
        setMensaje(err.error || 'Ya existe un corte de caja para hoy.');
        cargarResumen();
      } else {
        setMensaje(err.error || 'No se pudo guardar el corte');
      }
    }
  }

  async function capturarBancoPendiente(e: React.FormEvent) {
    e.preventDefault();
    const corte = resumen?.corteExistente;
    if (!corte || bancoPendiente.trim() === '') return;
    setGuardandoBanco(true);
    try {
      await actualizarCorte(corte.id, corte.efectivoContado, Number(bancoPendiente), corte.observacion ?? undefined);
      setMensaje('Saldo en banco capturado.');
      setBancoPendiente('');
      cargarResumen();
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo guardar el saldo en banco.');
    } finally {
      setGuardandoBanco(false);
    }
  }

  // Generar y compartir van separados a proposito: si se comparte justo
  // despues de generar (que tarda un momento en el celular), el
  // navegador ya no lo reconoce como accion directa del usuario.
  async function generarImagen() {
    setExportando('imagen');
    setMensaje(null);
    try {
      const blob = await generarImagenRecibo('corte-reporte');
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
      await compartirArchivo(imagenBlob, 'corte-de-caja.png', 'image/png');
    } catch (err: any) {
      if (!(err instanceof CompartirCanceladoError)) {
        setMensaje(err?.message || 'No se pudo compartir la imagen.');
      }
    }
  }

  async function copiarImagenLista() {
    if (!imagenBlob) return;
    try {
      await copiarImagen(imagenBlob);
      setMensaje(MENSAJE_IMAGEN_COPIADA);
    } catch {
      setMensaje('No se pudo copiar la imagen. Usa "Compartir imagen".');
    }
  }

  async function generarPdf() {
    setExportando('pdf');
    setMensaje(null);
    try {
      const blob = await generarPdfRecibo('corte-reporte');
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
      await compartirArchivo(pdfBlob, 'corte-de-caja.pdf', 'application/pdf');
    } catch (err: any) {
      if (!(err instanceof CompartirCanceladoError)) {
        setMensaje(err?.message || 'No se pudo compartir el PDF.');
      }
    }
  }

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-760">
        <div className="fila-entre-centro">
          <h2>Corte de caja</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {resumen && !cargando && (
              <>
                {!imagenBlob ? (
                  <button onClick={generarImagen} disabled={!!exportando}>
                    {exportando === 'imagen' ? 'Generando...' : <><Icono nombre="imagen" size={16} /> Imagen</>}
                  </button>
                ) : (
                  <>
                    <button onClick={compartirImagenLista}><Icono nombre="compartir" size={16} /> Compartir imagen</button>
                    {puedeCopiarImagen() && <button onClick={copiarImagenLista}><Icono nombre="copiar" size={16} /> Copiar imagen</button>}
                  </>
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
            {onVerHistorial && <button onClick={onVerHistorial}>Histórico</button>}
            <button onClick={onCerrar}>Cerrar</button>
          </div>
        </div>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

        {cargando ? (
          <p>Cargando...</p>
        ) : (
          <div id="corte-reporte" style={{ display: 'grid', gap: '1rem' }}>            {resumen?.yaExisteCorteHoy ? (
              <div style={{ border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '1rem', borderRadius: 14, background: 'var(--exito-fondo-suave)' }}>
                <strong>El corte de hoy ya se realizó.</strong>
                <div className="mt-6">
                  Efectivo contado: {formatoMoneda(resumen.corteExistente?.efectivoContado)}
                </div>
                {resumen.corteExistente?.efectivoCuadra === true && <div>✓ Se confirmó que el efectivo cuadra</div>}
                {resumen.corteExistente?.efectivoCuadra === false && (
                  <div className="texto-alerta">⚠ Se reportó que el efectivo no cuadra</div>
                )}
                {resumen.corteExistente?.observacion && <div className="t-tenue-13">{resumen.corteExistente.observacion}</div>}
                {esAdmin && resumen.corteExistente?.saldoBancoContado != null && (
                  <div>Saldo en banco: {formatoMoneda(resumen.corteExistente.saldoBancoContado)}</div>
                )}
                {esAdmin && resumen.corteExistente?.saldoBancoContado === null && (
                  <form onSubmit={capturarBancoPendiente} className="grid-gap-05 mt-6">
                    <span className="texto-alerta">El saldo en banco está pendiente (el corte lo hizo un vendedor).</span>
                    {resumen.saldoBancoSistema !== undefined && (
                      <span style={{ fontSize: 12, color: 'var(--ios-secondary-label)' }}>
                        El sistema lleva {formatoMoneda(resumen.saldoBancoSistema)} en bancos — compáralo contra tu banco real:
                      </span>
                    )}
                    <div className="fila-gap-8">
                      <input
                        value={bancoPendiente}
                        onChange={(e) => setBancoPendiente(e.target.value)}
                        type="number"
                        step="0.01"
                        placeholder="Saldo en banco"
                        required
                        className="flex-1"
                      />
                      <button type="submit" disabled={guardandoBanco}>{guardandoBanco ? 'Guardando...' : 'Guardar banco'}</button>
                    </div>
                  </form>
                )}
                {onVerHistorial && (
                  <p style={{ fontSize: 13, color: 'var(--ios-secondary-label)', marginTop: 8 }}>
                    Si te equivocaste al capturarlo, corrígelo desde el botón "Histórico".
                  </p>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="tarjeta-grid-075">
                <h3>Captura del día</h3>
                {resumen && (
                  <p style={{ fontSize: 12, color: 'var(--ios-secondary-label)', margin: 0 }}>
                    El sistema lleva {formatoMoneda(resumen.saldoEfectivoSistema)} en efectivo — compáralo contra lo que cuentes:
                  </p>
                )}
                <input value={efectivoContado} onChange={(e) => setEfectivoContado(e.target.value)} type="number" step="0.01" placeholder="Efectivo contado" required />
                {esAdmin && (
                  <>
                    {resumen?.saldoBancoSistema !== undefined && (
                      <p style={{ fontSize: 12, color: 'var(--ios-secondary-label)', margin: 0 }}>
                        El sistema lleva {formatoMoneda(resumen.saldoBancoSistema)} en bancos (por transferencias) — compáralo contra tu banco real:
                      </p>
                    )}
                    <input value={saldoBancoContado} onChange={(e) => setSaldoBancoContado(e.target.value)} type="number" step="0.01" placeholder="Saldo en banco (vacío = capturarlo después)" />
                  </>
                )}

                <label className={`corte-casilla-cuadra${efectivoCuadra ? ' marcada' : ''}`}>
                  <input type="checkbox" checked={efectivoCuadra} onChange={(e) => setEfectivoCuadra(e.target.checked)} />
                  <span>
                    <strong>El efectivo de la liquidación cuadra</strong>
                    <span className="t-tenue-12">Confirmo que conté el efectivo y coincide con la liquidación de hoy.</span>
                  </span>
                </label>

                <label>
                  {efectivoCuadra ? 'Observación (opcional)' : 'Observación (obligatoria si el efectivo no cuadra)'}
                  <textarea
                    value={observacion}
                    onChange={(e) => setObservacion(e.target.value)}
                    placeholder="Ej. faltaron $50 porque se le regalaron a un cliente"
                    required={!efectivoCuadra}
                    rows={2}
                    style={{ width: '100%', resize: 'vertical' }}
                  />
                </label>

                {onVerHistorial && (
                  <div style={{ fontSize: 12 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={usarFechaPersonalizada}
                        onChange={(e) => setUsarFechaPersonalizada(e.target.checked)}
                        style={{ width: 'auto' }}
                      />
                      Capturar con otra fecha (ej. el día de ayer, como punto de partida)
                    </label>
                    {usarFechaPersonalizada && (
                      <input
                        type="date"
                        value={fechaPersonalizada}
                        onChange={(e) => setFechaPersonalizada(e.target.value)}
                        className="mt-6"
                      />
                    )}
                  </div>
                )}

                <button type="submit">Guardar corte</button>
              </form>
            )}

            {resumen && (
              <ReporteCorte
                resumen={resumen}
                elementId="corte-reporte-cuerpo"
                efectivoContadoEnVivo={Number(efectivoContado) || 0}
                saldoBancoContadoEnVivo={saldoBancoContado.trim() === '' ? null : Number(saldoBancoContado)}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
