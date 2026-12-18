import { Icono } from './iconos';
import { Palomita } from './Palomita';
import { useEffect, useState } from 'react';
import { formatoMoneda } from './formato';
import { obtenerCorteDelDia, guardarCorte, modificarConteoCorte, completarCorte, type ResumenCorteDia } from './api';
import { formatoFechaHora } from './formato';
import {
  generarImagenRecibo,
  generarPdfRecibo,
  compartirArchivo,
  CompartirCanceladoError,
  puedeCopiarImagen,
  copiarImagen,
  MENSAJE_IMAGEN_COPIADA,
} from './reciboExport';
import { debeCompletarCorteDeAyer } from './corteAyer';
import { ReporteCorte, calcularEfectivoEsperado } from './ReporteCorte';
import { ContadorEfectivo } from './ContadorBilletes';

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
  // Paso 2 (solo admin): banco para completar un corte ya guardado.
  const [bancoPendiente, setBancoPendiente] = useState('');
  const [guardandoBanco, setGuardandoBanco] = useState(false);
  const [guardando, setGuardando] = useState(false);
  // Paso 1 (corregir): modificar el conteo mientras no este completado.
  const [modificando, setModificando] = useState(false);
  const [efectivoEdit, setEfectivoEdit] = useState('');
  const [cuadraEdit, setCuadraEdit] = useState(false);
  const [observacionEdit, setObservacionEdit] = useState('');
  const [guardandoEdit, setGuardandoEdit] = useState(false);
  // Contador de billetes y monedas: solo ayuda a sumar, no se guarda.
  const [contadorAbierto, setContadorAbierto] = useState(false);
  const [contadorEditAbierto, setContadorEditAbierto] = useState(false);
  const [contadorKey, setContadorKey] = useState(0);
  const [usarFechaPersonalizada, setUsarFechaPersonalizada] = useState(false);
  const [fechaPersonalizada, setFechaPersonalizada] = useState(() => {
    const ayer = new Date();
    ayer.setDate(ayer.getDate() - 1);
    // fecha local (no UTC) para que en la tarde no salte al dia siguiente
    const mes = String(ayer.getMonth() + 1).padStart(2, '0');
    const dia = String(ayer.getDate()).padStart(2, '0');
    return `${ayer.getFullYear()}-${mes}-${dia}`;
  });
  // Corte de ayer con banco pendiente (solo admin): se ofrece completarlo primero.
  const [corteAyerPendiente, setCorteAyerPendiente] = useState<{ id: string; etiqueta: string } | null>(null);
  const [bancoAyer, setBancoAyer] = useState('');
  const [guardandoBancoAyer, setGuardandoBancoAyer] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [resumen, setResumen] = useState<ResumenCorteDia | null>(null);
  const [cargando, setCargando] = useState(true);
  const [exportando, setExportando] = useState<'imagen' | 'pdf' | null>(null);
  const [imagenBlob, setImagenBlob] = useState<Blob | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);

  useEffect(() => {
    cargarResumen(true);
  }, []);

  async function revisarCorteDeAyer(hoy: ResumenCorteDia) {
    try {
      const ayer = new Date();
      ayer.setDate(ayer.getDate() - 1);
      // fecha local, igual que fechaPersonalizada
      const fechaAyer = `${ayer.getFullYear()}-${String(ayer.getMonth() + 1).padStart(2, '0')}-${String(ayer.getDate()).padStart(2, '0')}`;
      const resAyer = await obtenerCorteDelDia(fechaAyer);
      const corteAyer = resAyer.corteExistente;
      if (debeCompletarCorteDeAyer({ corteAyer, corteHoy: hoy.corteExistente })) {
        const dia = ayer.toLocaleDateString('es-MX', { weekday: 'long' });
        const dd = String(ayer.getDate()).padStart(2, '0');
        const mm = String(ayer.getMonth() + 1).padStart(2, '0');
        setCorteAyerPendiente({ id: corteAyer!.id, etiqueta: `${dia} ${dd}/${mm}` });
      }
    } catch {
      // si no se puede revisar, la pantalla funciona como siempre
    }
  }

  async function completarCorteDeAyer(e: React.FormEvent) {
    e.preventDefault();
    if (!corteAyerPendiente || bancoAyer.trim() === '') return;
    setGuardandoBancoAyer(true);
    try {
      await completarCorte(corteAyerPendiente.id, Number(bancoAyer));
      setMensaje('Corte de ayer completado.');
      setCorteAyerPendiente(null);
      setBancoAyer('');
    } catch (err: any) {
      setMensaje(err?.error || err?.message || 'No se pudo completar el corte de ayer.');
    } finally {
      setGuardandoBancoAyer(false);
    }
  }

  async function cargarResumen(revisarAyer = false) {
    setCargando(true);
    // el resumen cambio: la imagen y el PDF generados ya quedaron viejos
    setImagenBlob(null);
    setPdfBlob(null);
    try {
      const data = await obtenerCorteDelDia();
      setResumen(data);
      if (revisarAyer && esAdmin) await revisarCorteDeAyer(data);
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
    setGuardando(true);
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
      setContadorKey((k) => k + 1);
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
    } finally {
      setGuardando(false);
    }
  }

  async function completarCorteDelDia(e: React.FormEvent) {
    e.preventDefault();
    const corte = resumen?.corteExistente;
    if (!corte || bancoPendiente.trim() === '') return;
    setGuardandoBanco(true);
    try {
      await completarCorte(corte.id, Number(bancoPendiente));
      setMensaje('Corte completado. Ya no se puede modificar el conteo de efectivo.');
      setBancoPendiente('');
      cargarResumen();
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo completar el corte.');
    } finally {
      setGuardandoBanco(false);
    }
  }

  function empezarModificacion() {
    const corte = resumen?.corteExistente;
    if (!corte) return;
    setEfectivoEdit(String(corte.efectivoContado));
    setCuadraEdit(corte.efectivoCuadra === true);
    setObservacionEdit(corte.observacion ?? '');
    setModificando(true);
  }

  async function guardarModificacion(e: React.FormEvent) {
    e.preventDefault();
    const corte = resumen?.corteExistente;
    if (!corte) return;
    if (!cuadraEdit && !observacionEdit.trim()) {
      setMensaje('Si el efectivo no cuadra, escribe en la observación por qué.');
      return;
    }
    setGuardandoEdit(true);
    try {
      await modificarConteoCorte(corte.id, Number(efectivoEdit), cuadraEdit, observacionEdit);
      setMensaje('Conteo de efectivo actualizado.');
      setModificando(false);
      cargarResumen();
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo modificar el corte.');
      cargarResumen();
    } finally {
      setGuardandoEdit(false);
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
              (() => {
                const corte = resumen.corteExistente!;
                const completado = !!corte.completadoEn;
                const efectivoEsperado = calcularEfectivoEsperado(resumen);
                const esperadoParaEditar = efectivoEsperado ?? resumen.saldoEfectivoSistema;
                const diferenciaEdit = Number(efectivoEdit || 0) - esperadoParaEditar;
                const diferenciaGuardada = efectivoEsperado === null ? null : corte.efectivoContado - efectivoEsperado;
                return (
                  <div className="grid-gap-075">
                    {/* Paso 1: conteo de efectivo */}
                    <div className="tarjeta-grid-05" style={{ background: completado ? 'var(--exito-fondo-suave)' : undefined }}>
                      <div className="fila-entre-centro">
                        <strong>Paso 1 · Efectivo</strong>
                        <span className="t-tenue-12">
                          {corte.registradoPor ?? ''}{corte.creadoEn ? ` · ${formatoFechaHora(new Date(corte.creadoEn))}` : ''}
                        </span>
                      </div>

                      {!modificando ? (
                        <>
                          {efectivoEsperado !== null && (
                            <div>Efectivo que debía haber: <strong>{formatoMoneda(efectivoEsperado)}</strong></div>
                          )}
                          <div>Efectivo contado: <strong>{formatoMoneda(corte.efectivoContado)}</strong></div>
                          {diferenciaGuardada !== null && (
                            Math.abs(diferenciaGuardada) < 0.01 ? (
                              <div className="t-tenue-13">Diferencia: $0.00</div>
                            ) : (
                              <div className="texto-alerta">
                                Diferencia: {diferenciaGuardada < 0 ? `faltan ${formatoMoneda(-diferenciaGuardada)}` : `sobran ${formatoMoneda(diferenciaGuardada)}`}
                              </div>
                            )
                          )}
                          {corte.efectivoCuadra === true && <div style={{ color: 'var(--exito)' }}><Palomita animar={false} /> Confirmó que el efectivo de la liquidación cuadra</div>}
                          {corte.efectivoCuadra === false && <div className="texto-alerta">⚠ Reportó que el efectivo no cuadra</div>}
                          {corte.observacion && <div className="t-tenue-13" style={{ whiteSpace: 'pre-wrap' }}>{corte.observacion}</div>}
                          {!completado && (
                            <button type="button" className="boton-secundario" onClick={empezarModificacion} data-html2canvas-ignore="true">
                              Modificar conteo
                            </button>
                          )}
                        </>
                      ) : (
                        <form onSubmit={guardarModificacion} data-html2canvas-ignore="true" className="grid-gap-05">
                          <span style={{ fontSize: 12, color: 'var(--ios-secondary-label)' }}>
                            Efectivo que debe haber: <strong>{formatoMoneda(esperadoParaEditar)}</strong>
                          </span>
                          <input value={efectivoEdit} onChange={(e) => setEfectivoEdit(e.target.value)} type="number" step="0.01" placeholder="Efectivo contado" required />
                          <button type="button" className="boton-secundario" onClick={() => setContadorEditAbierto((a) => !a)}>
                            {contadorEditAbierto ? 'Ocultar contador' : 'Contar billetes y monedas'}
                          </button>
                          <div style={{ display: contadorEditAbierto ? undefined : 'none' }}>
                            <ContadorEfectivo onTotal={(t) => setEfectivoEdit(t ? String(t) : '')} />
                          </div>
                          {efectivoEdit !== '' && Math.abs(diferenciaEdit) >= 0.01 && (
                            <span className="texto-alerta" style={{ fontSize: 13 }}>
                              {diferenciaEdit < 0 ? `Faltan ${formatoMoneda(-diferenciaEdit)}` : `Sobran ${formatoMoneda(diferenciaEdit)}`}
                            </span>
                          )}
                          <label className={`corte-casilla-cuadra${cuadraEdit ? ' marcada' : ''}`}>
                            <input type="checkbox" checked={cuadraEdit} onChange={(e) => setCuadraEdit(e.target.checked)} />
                            <span>
                              <strong>El efectivo de la liquidación cuadra</strong>
                              <span className="t-tenue-12">Confirmo que conté el efectivo y coincide con la liquidación de hoy.</span>
                            </span>
                          </label>
                          <textarea
                            value={observacionEdit}
                            onChange={(e) => setObservacionEdit(e.target.value)}
                            placeholder={cuadraEdit ? 'Observación (opcional)' : 'Observación (obligatoria si el efectivo no cuadra)'}
                            required={!cuadraEdit}
                            rows={2}
                            style={{ width: '100%', resize: 'vertical' }}
                          />
                          <div className="fila-gap-8">
                            <button type="submit" className="flex-1" disabled={guardandoEdit}>{guardandoEdit ? 'Guardando...' : 'Guardar cambios'}</button>
                            <button type="button" className="flex-1" onClick={() => setModificando(false)} disabled={guardandoEdit}>Cancelar</button>
                          </div>
                        </form>
                      )}
                    </div>

                    {/* Paso 2: el administrador revisa, captura banco y completa */}
                    {completado ? (
                      <div className="tarjeta-grid-05" style={{ background: 'var(--exito-fondo-suave)' }}>
                        <strong>Paso 2 · Corte completado</strong>
                        <span className="t-tenue-13">
                          {corte.completadoPorNombre ? `Por ${corte.completadoPorNombre} · ` : ''}{formatoFechaHora(new Date(corte.completadoEn!))}
                        </span>
                        {esAdmin && corte.saldoBancoContado != null && <div>Saldo en banco: {formatoMoneda(corte.saldoBancoContado)}</div>}
                        {onVerHistorial && (
                          <span className="t-tenue-12">Si hay que corregir algo, hazlo desde el botón "Histórico".</span>
                        )}
                      </div>
                    ) : esAdmin ? (
                      <form onSubmit={completarCorteDelDia} data-html2canvas-ignore="true" className="tarjeta-grid-05" style={{ background: 'var(--advertencia-fondo-suave)' }}>
                        <strong>Paso 2 · Revisar y completar el corte</strong>
                        <span className="t-tenue-13">
                          Revisa el reporte de abajo. Al completar el corte, el vendedor ya no podrá modificar su conteo.
                        </span>
                        {resumen.saldoBancoSistema !== undefined && (
                          <span style={{ fontSize: 12, color: 'var(--ios-secondary-label)' }}>
                            El sistema lleva {formatoMoneda(resumen.saldoBancoSistema)} en bancos — compáralo contra tu banco real:
                          </span>
                        )}
                        <input
                          value={bancoPendiente}
                          onChange={(e) => setBancoPendiente(e.target.value)}
                          type="number"
                          step="0.01"
                          placeholder="Saldo en banco"
                          required
                        />
                        <button type="submit" disabled={guardandoBanco}>{guardandoBanco ? 'Guardando...' : 'Completar corte'}</button>
                      </form>
                    ) : (
                      <div className="tarjeta-grid-05">
                        <strong>Paso 2 · Pendiente del administrador</strong>
                        <span className="t-tenue-13">
                          El administrador revisará y completará el corte. Mientras tanto puedes modificar tu conteo si te equivocaste.
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()
            ) : corteAyerPendiente ? (
              <div data-html2canvas-ignore="true" className="aviso-alerta grid-gap-05">
                <form onSubmit={completarCorteDeAyer} className="grid-gap-05">
                  <span>
                    El corte de ayer ({corteAyerPendiente.etiqueta}) quedó con el banco pendiente. Captura el saldo del banco para completarlo antes de hacer el corte de hoy.
                  </span>
                  <input
                    value={bancoAyer}
                    onChange={(e) => setBancoAyer(e.target.value)}
                    type="number"
                    step="0.01"
                    placeholder="Saldo en banco"
                    required
                  />
                  <button type="submit" disabled={guardandoBancoAyer}>{guardandoBancoAyer ? 'Guardando...' : 'Completar corte de ayer'}</button>
                </form>
                <button type="button" className="boton-secundario" onClick={() => setCorteAyerPendiente(null)}>
                  Hacer el corte de hoy de todos modos
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} data-html2canvas-ignore="true" className="tarjeta-grid-075">
                <h3>Paso 1 · Efectivo</h3>
                {resumen && (
                  <p style={{ margin: 0 }}>
                    Efectivo que debe haber: <strong>{formatoMoneda(resumen.saldoEfectivoSistema)}</strong>
                  </p>
                )}
                <input value={efectivoContado} onChange={(e) => setEfectivoContado(e.target.value)} type="number" step="0.01" placeholder="Efectivo contado" required />
                <button type="button" className="boton-secundario" onClick={() => setContadorAbierto((a) => !a)}>
                  {contadorAbierto ? 'Ocultar contador' : 'Contar billetes y monedas'}
                </button>
                <div style={{ display: contadorAbierto ? undefined : 'none' }}>
                  <ContadorEfectivo key={contadorKey} onTotal={(t) => setEfectivoContado(t ? String(t) : '')} />
                </div>
                {resumen && efectivoContado !== '' && Math.abs(Number(efectivoContado) - resumen.saldoEfectivoSistema) >= 0.01 && (
                  <span className="texto-alerta" style={{ fontSize: 13 }}>
                    {Number(efectivoContado) < resumen.saldoEfectivoSistema
                      ? `Faltan ${formatoMoneda(resumen.saldoEfectivoSistema - Number(efectivoContado))}`
                      : `Sobran ${formatoMoneda(Number(efectivoContado) - resumen.saldoEfectivoSistema)}`}
                  </span>
                )}
                {esAdmin && (
                  <>
                    {resumen?.saldoBancoSistema !== undefined && (
                      <p style={{ fontSize: 12, color: 'var(--ios-secondary-label)', margin: 0 }}>
                        El sistema lleva {formatoMoneda(resumen.saldoBancoSistema)} en bancos (por transferencias) — compáralo contra tu banco real:
                      </p>
                    )}
                    <input value={saldoBancoContado} onChange={(e) => setSaldoBancoContado(e.target.value)} type="number" step="0.01" placeholder="Saldo en banco (vacío = capturarlo después)" />
                    <span className="t-tenue-12">Si capturas el banco aquí, el corte queda completado al guardarlo.</span>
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

                <button type="submit" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar corte'}</button>
              </form>
            )}

            {resumen && (
              <ReporteCorte
                resumen={resumen}
                elementId="corte-reporte-cuerpo"
                efectivoContadoEnVivo={Number(efectivoContado) || 0}
                saldoBancoContadoEnVivo={saldoBancoContado.trim() === '' ? null : Number(saldoBancoContado)}
                esAdmin={esAdmin}
                bancoPendienteEnVivo={esAdmin && bancoPendiente.trim() !== '' ? Number(bancoPendiente) : null}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
