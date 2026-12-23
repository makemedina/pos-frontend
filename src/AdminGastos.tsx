import { coincideBusqueda } from './busqueda';
import { esErrorDeAutorizacion } from './autorizacion';
import { Icono } from './iconos';
import { useEffect, useState } from 'react';
import { formatoMoneda, formatoFecha, formatoFechaHora, etiquetaMetodoPago, formatoHora } from './formato';
import {
  headerAuth,
  API_URL,
  buscarProveedores,
  obtenerGastos,
  editarGasto,
  listarAutomoviles,
  nombreAutomovil,
  type Automovil,
  type Proveedor,
  type CategoriaGasto,
  type GastoHistorial,
  fetchServidor,
  cancelarGasto,
} from './api';
import { exportarAExcel, numeroSemana } from './exportarExcel';
import { METODOS_PAGO } from './gastoNuevo';
import { RegistrarGasto } from './RegistrarGasto';
import { diaISO, hoyISO, inicioDeMesISO } from './zonaHoraria';

type Gasto = GastoHistorial;

interface Props {
  onCerrar: () => void;
  esAdmin: boolean;
  onAbrirCategorias?: () => void;
}

function nombreMetodo(valor: string) {
  return METODOS_PAGO.find((m) => m.valor === valor)?.titulo ?? valor;
}

type Periodo =
  | 'dia'
  | 'ayer'
  | 'antier'
  | 'semana'
  | 'semana_pasada'
  | 'hace_2_semanas'
  | 'hace_3_semanas'
  | 'mes'
  | 'anio'
  | 'rango'
  | 'todos';

const CARD = { border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '0.75rem', borderRadius: 14 };

export function AdminGastos({ onCerrar, esAdmin, onAbrirCategorias }: Props) {
  const [categorias, setCategorias] = useState<CategoriaGasto[]>([]);
  const [gastos, setGastos] = useState<Gasto[]>([]);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [comprobanteAbierto, setComprobanteAbierto] = useState<string | null>(null);
  const [cargandoComprobante, setCargandoComprobante] = useState(false);

  // 'menu' = los dos botones (Registrar / Histórico) al entrar a Gastos.
  const [pestana, setPestana] = useState<'menu' | 'historico'>('menu');
  const [registrando, setRegistrando] = useState(false);
  const [automoviles, setAutomoviles] = useState<Automovil[]>([]);
  const [automovilFiltro, setAutomovilFiltro] = useState('');
  const [editAutomovilId, setEditAutomovilId] = useState('');
  const [busquedaGasto, setBusquedaGasto] = useState('');

  // Reporte de gastos (pestaña Histórico): mismo patrón de filtros que
  // Historial de compras/ventas.
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [desde, setDesde] = useState(() => inicioDeMesISO(hoyISO()));
  const [hasta, setHasta] = useState(() => hoyISO());
  const [categoriaFiltro, setCategoriaFiltro] = useState('');
  const [metodoPagoFiltro, setMetodoPagoFiltro] = useState('');
  const [busquedaProveedorFiltro, setBusquedaProveedorFiltro] = useState('');
  const [resultadosProveedorFiltro, setResultadosProveedorFiltro] = useState<Proveedor[]>([]);
  const [proveedorFiltro, setProveedorFiltro] = useState<Proveedor | null>(null);
  const [cargandoHistorial, setCargandoHistorial] = useState(true);

  const [confirmandoId, setConfirmandoId] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState(false);

  // Edicion de un gasto ya registrado (solo administrador).
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [editConcepto, setEditConcepto] = useState('');
  const [editMonto, setEditMonto] = useState('');
  // Kilometraje del odometro: obligatorio al editar un gasto de gasolina.
  const [editKilometraje, setEditKilometraje] = useState('');
  const [editMetodoPago, setEditMetodoPago] = useState('efectivo');
  const [editCategoriaId, setEditCategoriaId] = useState('');
  const [editFecha, setEditFecha] = useState('');
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);

  useEffect(() => {
    cargarCategorias();
    listarAutomoviles()
      .then(setAutomoviles)
      .catch(() => setMensaje('No se pudo cargar la lista de automóviles.'));
  }, []);

  useEffect(() => {
    cargarHistorial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo, desde, hasta, categoriaFiltro, metodoPagoFiltro, proveedorFiltro, automovilFiltro]);

  async function cargarCategorias() {
    try {
      const res = await fetchServidor(`${API_URL}/gastos/categorias`, { headers: headerAuth() });
      const categoriasData = await res.json();
      setCategorias(categoriasData);
    } catch {
      setMensaje('No se pudo cargar las categorías de gasto');
    }
  }

  async function cargarHistorial() {
    setCargandoHistorial(true);
    try {
      const data = await obtenerGastos({
        periodo,
        desde: periodo === 'rango' ? desde : undefined,
        hasta: periodo === 'rango' ? hasta : undefined,
        categoriaId: categoriaFiltro || undefined,
        proveedorId: proveedorFiltro?.id,
        metodoPago: metodoPagoFiltro || undefined,
        automovilId: automovilFiltro || undefined,
      });
      setGastos(data);
    } catch {
      setMensaje('No se pudo cargar el reporte de gastos.');
    } finally {
      setCargandoHistorial(false);
    }
  }

  async function buscarProveedorFiltro(valor: string) {
    setBusquedaProveedorFiltro(valor);
    if (valor.length < 2) {
      setResultadosProveedorFiltro([]);
      return;
    }
    setResultadosProveedorFiltro(await buscarProveedores(valor));
  }

  function elegirProveedorFiltro(p: Proveedor) {
    setProveedorFiltro(p);
    setResultadosProveedorFiltro([]);
    setBusquedaProveedorFiltro('');
  }

  // El backend recalcula solo el corte de caja de un dia que ya estaba
  // guardado, si el cambio de un gasto lo afecta (ver corteRecalculado /
  // cortesRecalculados en las respuestas) -- aqui se arma el aviso para
  // que quien edito sepa que un corte cerrado cambio de numeros.
  function avisoCortesRecalculados(fechas: (string | null | undefined)[]) {
    const validas = fechas.filter((f): f is string => !!f);
    if (validas.length === 0) return '';
    const listado = validas.map((f) => formatoFecha(f)).join(', ');
    return ` ⚠️ El corte de caja del ${listado} ya estaba guardado y se recalculó con este cambio.`;
  }

  async function confirmarCancelacion(gastoId: string) {
    setCancelando(true);
    try {
      const data = await cancelarGasto(gastoId);
      setMensaje(`Gasto cancelado.${avisoCortesRecalculados([data.corteRecalculado])}`);
      setConfirmandoId(null);
      cargarHistorial();
    } catch (err: any) {
      setMensaje(esErrorDeAutorizacion(err) ? err.message : err.error || 'No se pudo cancelar el gasto.');
    } finally {
      setCancelando(false);
    }
  }


  function iniciarEdicion(gasto: Gasto) {
    setEditandoId(gasto.id);
    setEditConcepto(gasto.concepto);
    setEditMonto(String(gasto.monto));
    setEditMetodoPago(gasto.metodoPago);
    setEditCategoriaId(gasto.categoria.id);
    setEditAutomovilId(gasto.automovil?.id ?? '');
    setEditKilometraje(gasto.kilometraje != null ? String(gasto.kilometraje) : '');
    setEditFecha(diaISO(gasto.fecha));
  }

  function cancelarEdicion() {
    setEditandoId(null);
  }

  async function guardarEdicion(gastoId: string) {
    if (exigeKmEdicion && !editKilometraje.trim()) {
      setMensaje('Escribe el kilometraje del odómetro: un gasto de gasolina no se guarda sin él.');
      return;
    }
    setGuardandoEdicion(true);
    try {
      const resultado = await editarGasto(gastoId, {
        concepto: editConcepto,
        monto: Number(editMonto),
        metodoPago: editMetodoPago,
        categoriaId: editCategoriaId,
        automovilId: usoAutoEdicion === 'no' ? null : editAutomovilId || null,
        fecha: editFecha,
        ...(exigeKmEdicion ? { kilometraje: Number(editKilometraje) } : {}),
      });
      setMensaje(`Gasto actualizado.${avisoCortesRecalculados(resultado.cortesRecalculados ?? [])}`);
      setEditandoId(null);
      cargarHistorial();
    } catch (err: any) {
      setMensaje(err.message || 'No se pudo editar el gasto.');
    } finally {
      setGuardandoEdicion(false);
    }
  }

  function gastoRegistrado(corteRecalculado: string | null | undefined) {
    setRegistrando(false);
    setMensaje(`Gasto registrado.${avisoCortesRecalculados([corteRecalculado])}`);
    cargarHistorial();
    // El odometro del vehiculo pudo subir: es el minimo de la siguiente captura.
    listarAutomoviles().then(setAutomoviles).catch(() => {});
  }

  function empezarRegistro() {
    setMensaje(null);
    setRegistrando(true);
  }

  async function verComprobante(gastoId: string) {
    setCargandoComprobante(true);
    try {
      const res = await fetchServidor(`${API_URL}/gastos/${gastoId}/comprobante`, { headers: headerAuth() });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      setComprobanteAbierto(URL.createObjectURL(blob));
    } catch {
      setMensaje('No se pudo cargar la foto del comprobante.');
    } finally {
      setCargandoComprobante(false);
    }
  }

  function cerrarComprobante() {
    if (comprobanteAbierto) URL.revokeObjectURL(comprobanteAbierto);
    setComprobanteAbierto(null);
  }

  async function exportar() {
    try {
      await exportarAExcel(
        gastosFiltrados.map((g) => ({
          Fecha: formatoFecha(new Date(g.fecha)),
          Hora: formatoHora(g.fecha),
          Semana: numeroSemana(new Date(g.fecha)),
          Concepto: g.concepto,
          Categoria: g.categoria.nombre,
          Departamento: g.categoria.departamento,
          Proveedor: g.proveedor?.nombre || '',
          Automovil: g.automovil ? nombreAutomovil(g.automovil) : '',
          Monto: Number(g.monto),
          'Metodo de pago': etiquetaMetodoPago(g.metodoPago),
          'Registrado por': g.registradoPor.nombre,
          Cancelado: g.cancelado ? 'Sí' : 'No',
          'Cancelado el': g.canceladoEn ? formatoFechaHora(new Date(g.canceladoEn)) : '',
        })),
        'gastos'
      );
    } catch {
      setMensaje('No hay gastos para exportar.');
    }
  }

  const usoAutoEdicion = categorias.find((c) => c.id === editCategoriaId)?.usoAutomovil ?? 'no';
  const exigeKmEdicion =
    !!categorias.find((c) => c.id === editCategoriaId)?.exigeKilometraje &&
    !automoviles.find((a) => a.id === editAutomovilId)?.sinOdometro;

  const categoriasPorDepartamento = categorias.reduce<Record<string, CategoriaGasto[]>>((acc, c) => {
    (acc[c.departamento] ??= []).push(c);
    return acc;
  }, {});

  // Un solo campo de busqueda para todo: concepto, categoria, departamento,
  // proveedor, automovil, metodo de pago, quien lo registro e importe.
  // El importe se busca sin "$" ni comas: "1500", "1,500" o "$1,500.00"
  // encuentran un gasto de 1500.
  // Un solo campo de busqueda para todo: concepto, categoria, departamento,
  // proveedor, automovil, metodo de pago, quien lo registro e importe.
  const gastosFiltrados = gastos.filter((g) =>
    coincideBusqueda(
      busquedaGasto,
      [
        g.concepto,
        g.categoria.nombre,
        g.categoria.departamento,
        g.proveedor?.nombre,
        g.automovil ? nombreAutomovil(g.automovil) : '',
        nombreMetodo(g.metodoPago),
        g.registradoPor?.nombre,
      ],
      [g.monto]
    )
  );

  // Los totales/subtotales del reporte no cuentan los gastos cancelados
  // -- ese dinero nunca salio de verdad, igual que en el corte de caja.
  const gastosActivos = gastosFiltrados.filter((g) => !g.cancelado);
  const totalPeriodo = gastosActivos.reduce((acc, g) => acc + Number(g.monto), 0);
  const totalPorDepartamento = gastosActivos.reduce<Record<string, number>>((acc, g) => {
    const dep = g.categoria.departamento;
    acc[dep] = (acc[dep] ?? 0) + Number(g.monto);
    return acc;
  }, {});

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla contenido-760">
        <div className="fila-entre-centro">
          <h2>Gastos</h2>
          <div className="fila-gap-8">
            {pestana === 'historico' && (
              <button
                onClick={() => empezarRegistro()}
                title="Registrar un gasto nuevo"
                style={{ background: 'var(--acento-solido)', color: 'var(--sobre-acento)', fontWeight: 600 }}
              >
                + Nuevo gasto
              </button>
            )}
            {pestana === 'historico' && <button onClick={exportar}><Icono nombre="tabla" size={16} /> Exportar Excel</button>}
            <button onClick={onCerrar}>Cerrar</button>
          </div>
        </div>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

        {pestana === 'menu' && (
          <div className="grid-menu">
            <div className="tarjeta-menu" onClick={() => empezarRegistro()}>
              <div className="icono-menu" style={{ background: '#b8892f' }}><Icono nombre="cartera" size={22} /></div>
              <div>
                <p className="titulo-menu">Registrar gasto</p>
                <p className="descripcion-menu">Capturar un gasto nuevo</p>
              </div>
            </div>
            <div className="tarjeta-menu" onClick={() => setPestana('historico')}>
              <div className="icono-menu" style={{ background: '#8a5a6e' }}><Icono nombre="reloj" size={22} /></div>
              <div>
                <p className="titulo-menu">Histórico de gastos</p>
                <p className="descripcion-menu">Ver, filtrar, editar y exportar gastos</p>
              </div>
            </div>
            {esAdmin && onAbrirCategorias && (
              <div className="tarjeta-menu" onClick={onAbrirCategorias}>
                <div className="icono-menu" style={{ background: '#64748b' }}><Icono nombre="etiqueta" size={22} /></div>
                <div>
                  <p className="titulo-menu">Categorías y automóviles</p>
                  <p className="descripcion-menu">Subcategorías de gasto y vehículos del negocio</p>
                </div>
              </div>
            )}
          </div>
        )}

        {pestana === 'historico' && (
          <button type="button" className="boton-secundario" onClick={() => setPestana('menu')} style={{ width: 'auto', marginTop: 0, justifySelf: 'start' }}>
            ← Gastos
          </button>
        )}

        {registrando && (
          <RegistrarGasto
            categorias={categorias}
            automoviles={automoviles}
            esAdmin={esAdmin}
            onCategoriaCreada={(c) => setCategorias((prev) => [...prev, c])}
            onGuardado={gastoRegistrado}
            onCerrar={() => setRegistrando(false)}
          />
        )}

        {pestana === 'historico' && (
          <>
            <div style={{ ...CARD, display: 'grid', gap: '0.75rem' }}>
              <div className="fila-gap-075-wrap">
                <label className="grid-gap-025">
                  <span>Periodo</span>
                  <select value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)}>
                    <option value="dia">Hoy</option>
                    <option value="ayer">Ayer</option>
                    <option value="antier">Antier</option>
                    <option value="semana">Esta semana</option>
                    <option value="semana_pasada">Semana pasada</option>
                    <option value="hace_2_semanas">Hace 2 semanas</option>
                    <option value="hace_3_semanas">Hace 3 semanas</option>
                    <option value="mes">Este mes</option>
                    <option value="anio">Este año</option>
                    <option value="rango">Personalizado</option>
                    <option value="todos">Todos</option>
                  </select>
                </label>

                {periodo === 'rango' && (
                  <>
                    <label className="grid-gap-025">
                      <span>Desde</span>
                      <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
                    </label>
                    <label className="grid-gap-025">
                      <span>Hasta</span>
                      <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
                    </label>
                  </>
                )}

                <label className="grid-gap-025">
                  <span>Categoría</span>
                  <select value={categoriaFiltro} onChange={(e) => setCategoriaFiltro(e.target.value)}>
                    <option value="">Todas</option>
                    {Object.entries(categoriasPorDepartamento).map(([departamento, cats]) => (
                      <optgroup key={departamento} label={departamento}>
                        {cats.map((c) => (
                          <option key={c.id} value={c.id}>{c.nombre}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>

                <label className="grid-gap-025">
                  <span>Método de pago</span>
                  <select value={metodoPagoFiltro} onChange={(e) => setMetodoPagoFiltro(e.target.value)}>
                    <option value="">Todos</option>
                    {METODOS_PAGO.map((m) => (
                      <option key={m.valor} value={m.valor}>{m.titulo}</option>
                    ))}
                  </select>
                </label>

                {automoviles.length > 0 && (
                  <label className="grid-gap-025">
                    <span>Automóvil</span>
                    <select value={automovilFiltro} onChange={(e) => setAutomovilFiltro(e.target.value)}>
                      <option value="">Todos</option>
                      {automoviles.map((a) => (
                        <option key={a.id} value={a.id}>{nombreAutomovil(a)}</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              <div>
                <span style={{ display: 'block', marginBottom: 4 }}>Proveedor</span>
                {proveedorFiltro ? (
                  <div className="cliente-chip">
                    <span>{proveedorFiltro.nombre}</span>
                    <button onClick={() => setProveedorFiltro(null)}>Quitar filtro</button>
                  </div>
                ) : (
                  <>
                    <input
                      className="buscador"
                      placeholder="Buscar proveedor"
                      value={busquedaProveedorFiltro}
                      onChange={(e) => buscarProveedorFiltro(e.target.value)}
                    />
                    {resultadosProveedorFiltro.map((p) => (
                      <div key={p.id} className="resultado-cliente" onClick={() => elegirProveedorFiltro(p)}>
                        {p.nombre}
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>

            {!cargandoHistorial && (
              <div className="fila-gap-075-wrap">
                <div style={{ ...CARD, flex: 1 }}>
                  <strong>{gastosActivos.length}</strong> gasto{gastosActivos.length !== 1 ? 's' : ''}
                </div>
                <div style={{ ...CARD, flex: 1 }}>
                  Total: <strong>{formatoMoneda(totalPeriodo)}</strong>
                </div>
              </div>
            )}

            {!cargandoHistorial && Object.keys(totalPorDepartamento).length > 0 && (
              <div style={{ ...CARD, display: 'grid', gap: 4 }}>
                <strong className="fs-13">Por departamento</strong>
                {Object.entries(totalPorDepartamento)
                  .sort((a, b) => b[1] - a[1])
                  .map(([departamento, monto]) => (
                    <div key={departamento} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <span>{departamento}</span>
                      <span>{formatoMoneda(monto)}</span>
                    </div>
                  ))}
              </div>
            )}

            <input
              className="buscador"
              placeholder="Buscar por concepto, importe, proveedor, categoría…"
              value={busquedaGasto}
              onChange={(e) => setBusquedaGasto(e.target.value)}
            />
            <div className="lista-tarjetas grid-gap-075">
              {cargandoHistorial && <p>Cargando...</p>}
              {!cargandoHistorial && gastosFiltrados.length === 0 && (
                <p className="t-tenue">No hay gastos que coincidan.</p>
              )}
              {!cargandoHistorial && gastosFiltrados.map((gasto) => (
                <div key={gasto.id} className="tarjeta-sombra">
                  {editandoId === gasto.id ? (
                    <div className="grid-gap-8">
                      <label className="etiqueta">Concepto</label>
                      <input value={editConcepto} onChange={(e) => setEditConcepto(e.target.value)} />
                      <label className="etiqueta">Monto</label>
                      <input type="number" step="0.01" value={editMonto} onChange={(e) => setEditMonto(e.target.value)} />
                      <label className="etiqueta">Método de pago</label>
                      <select value={editMetodoPago} onChange={(e) => setEditMetodoPago(e.target.value)}>
                        {METODOS_PAGO.map((m) => (
                          <option key={m.valor} value={m.valor}>{m.titulo}</option>
                        ))}
                      </select>
                      <label className="etiqueta">Categoría</label>
                      <select value={editCategoriaId} onChange={(e) => setEditCategoriaId(e.target.value)}>
                        {Object.entries(categoriasPorDepartamento).map(([departamento, cats]) => (
                          <optgroup key={departamento} label={departamento}>
                            {cats.map((c) => (
                              <option key={c.id} value={c.id}>{c.nombre}</option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      {usoAutoEdicion !== 'no' && (
                        <>
                          <label className="etiqueta">Automóvil</label>
                          <select value={editAutomovilId} onChange={(e) => setEditAutomovilId(e.target.value)}>
                            <option value="">{usoAutoEdicion === 'opcional' ? 'No es de un vehículo' : 'Elige un automóvil'}</option>
                            {automoviles
                              .filter((a) => a.activo || a.id === editAutomovilId)
                              .map((a) => (
                                <option key={a.id} value={a.id}>{nombreAutomovil(a)}</option>
                              ))}
                          </select>
                        </>
                      )}
                      {exigeKmEdicion && (
                        <>
                          <label className="etiqueta">Kilometraje del odómetro (obligatorio)</label>
                          <input
                            type="number"
                            inputMode="numeric"
                            value={editKilometraje}
                            onChange={(e) => setEditKilometraje(e.target.value)}
                            placeholder="Ej. 45210"
                          />
                          {!editKilometraje.trim() && (
                            <div className="t-tenue-12">Escribe el kilometraje para poder guardar.</div>
                          )}
                        </>
                      )}
                      <label className="etiqueta">Día en que se aplica el gasto</label>
                      <input type="date" value={editFecha} onChange={(e) => setEditFecha(e.target.value)} />
                      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                        <button
                          onClick={() => guardarEdicion(gasto.id)}
                          disabled={guardandoEdicion || (exigeKmEdicion && !editKilometraje.trim())}
                          className="flex-1"
                        >
                          {guardandoEdicion ? 'Guardando...' : 'Guardar cambios'}
                        </button>
                        <button className="boton-secundario flex-1" onClick={cancelarEdicion} disabled={guardandoEdicion}>
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="fila-entre">
                        <div>
                          <strong>{gasto.concepto}</strong>
                          <div>{gasto.categoria.nombre}</div>
                          {gasto.proveedor && <div className="t-tenue-12">Proveedor: {gasto.proveedor.nombre}</div>}
                          {gasto.automovil && <div className="t-tenue-12">Automóvil: {nombreAutomovil(gasto.automovil)}</div>}
                          <div className="t-tenue-12">{formatoFecha(new Date(gasto.fecha))}</div>
                        </div>
                        <div className="t-der">
                          <div>{formatoMoneda(Number(gasto.monto))}</div>
                          <small>{gasto.registradoPor.nombre}</small>
                        </div>
                      </div>

                      {esAdmin && !gasto.cancelado && (
                        <button
                          className="boton-secundario"
                          onClick={() => iniciarEdicion(gasto)}
                          style={{ width: '100%', marginTop: 8 }}
                        >
                          <Icono nombre="editar" size={16} /> Editar
                        </button>
                      )}
                    </>
                  )}

                  {editandoId !== gasto.id && gasto.fotoComprobanteKey && (
                    <button
                      className="boton-secundario"
                      onClick={() => verComprobante(gasto.id)}
                      disabled={cargandoComprobante}
                      style={{ width: '100%', marginTop: 8 }}
                    >
                      <Icono nombre="recibo" size={16} /> Ver comprobante
                    </button>
                  )}

                  {editandoId === gasto.id ? null : gasto.cancelado ? (
                    <div className="aviso-alerta mt-8">
                      ❌ Cancelado{gasto.canceladoEn ? ` el ${formatoFechaHora(new Date(gasto.canceladoEn))}` : ''}
                    </div>
                  ) : confirmandoId === gasto.id ? (
                    <div className="bloque-autorizacion mt-8">
                      <p className="texto-alerta fw-600">
                        ¿Seguro que quieres cancelar este gasto? No se puede deshacer.
                      </p>
                      <div className="fila-gap-8-mt-8">
                        <button onClick={() => confirmarCancelacion(gasto.id)} disabled={cancelando} className="flex-1">
                          {cancelando ? 'Cancelando...' : 'Sí, cancelar'}
                        </button>
                        <button onClick={() => setConfirmandoId(null)} className="flex-1">
                          No, regresar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      className="boton-secundario"
                      onClick={() => setConfirmandoId(gasto.id)}
                      style={{ width: '100%', marginTop: 8, background: 'var(--peligro-fondo)', color: 'var(--peligro)' }}
                    >
                      <Icono nombre="papelera" size={16} /> Cancelar gasto
                    </button>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {comprobanteAbierto && (
        <div className="modal-fondo" onClick={cerrarComprobante} style={{ zIndex: 40 }}>
          <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <p className="titulo">Comprobante</p>
              <button className="boton-cerrar" onClick={cerrarComprobante} aria-label="Cerrar">✕</button>
            </div>
            <img src={comprobanteAbierto} alt="Comprobante" style={{ maxWidth: '100%', borderRadius: 8 }} />
          </div>
        </div>
      )}
    </div>
  );
}
