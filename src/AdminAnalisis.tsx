import { useEffect, useMemo, useState } from 'react';
import { Icono } from './iconos';
import { obtenerTablaDinamica, type RenglonTablaDinamica } from './api';
import { exportarVariasHojas, SinDatosParaExportarError } from './exportarExcel';
import { formatoMoneda } from './formato';
import {
  DIMENSIONES,
  ETIQUETA_DIMENSION,
  ETIQUETA_MEDIDA,
  MEDIDAS,
  aplicarFiltros,
  calcularTabla,
  filasParaExcel,
  formatearValor,
  medidasDisponibles,
  ordenarPorColumna,
  presetsDisponibles,
  resumenTotales,
  valoresDeDimension,
  type ConfigTabla,
  type Dimension,
  type Filtro,
  type Medida,
} from './tablaDinamica';

type Periodo = 'mes' | 'mesPasado' | 'ultimos30' | 'ultimos90' | 'anio' | 'personalizado';

const PERIODOS: { valor: Periodo; etiqueta: string }[] = [
  { valor: 'mes', etiqueta: 'Este mes' },
  { valor: 'mesPasado', etiqueta: 'Mes pasado' },
  { valor: 'ultimos30', etiqueta: 'Últimos 30 días' },
  { valor: 'ultimos90', etiqueta: 'Últimos 90 días' },
  { valor: 'anio', etiqueta: 'Este año' },
  { valor: 'personalizado', etiqueta: 'Personalizado' },
];

const CLAVE_CONFIG = 'pos_analisis_config';

// Fecha local en YYYY-MM-DD (sin toISOString, que usa UTC y corre el día).
function fechaInput(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function rangoDe(periodo: Periodo, desdeP: string, hastaP: string): { desde: string; hasta: string } {
  const hoy = new Date();
  const a = hoy.getFullYear();
  const m = hoy.getMonth();
  switch (periodo) {
    case 'mes':
      return { desde: fechaInput(new Date(a, m, 1)), hasta: fechaInput(hoy) };
    case 'mesPasado':
      return { desde: fechaInput(new Date(a, m - 1, 1)), hasta: fechaInput(new Date(a, m, 0)) };
    case 'ultimos30':
      return { desde: fechaInput(new Date(a, m, hoy.getDate() - 29)), hasta: fechaInput(hoy) };
    case 'ultimos90':
      return { desde: fechaInput(new Date(a, m, hoy.getDate() - 89)), hasta: fechaInput(hoy) };
    case 'anio':
      return { desde: fechaInput(new Date(a, 0, 1)), hasta: fechaInput(hoy) };
    default:
      return { desde: desdeP, hasta: hastaP };
  }
}

interface ConfigGuardada {
  periodo: Periodo;
  desde: string;
  hasta: string;
  filas: Dimension[];
  columna: Dimension | null;
  medida: Medida;
}

const CONFIG_INICIAL: ConfigGuardada = {
  periodo: 'mes',
  desde: '',
  hasta: '',
  filas: ['cliente'],
  columna: null,
  medida: 'venta',
};

// Lee la última configuración validando que todo siga existiendo.
function leerConfigGuardada(): ConfigGuardada {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE_CONFIG) || 'null');
    if (!g || typeof g !== 'object') return CONFIG_INICIAL;
    const esDim = (x: unknown): x is Dimension => DIMENSIONES.includes(x as Dimension);
    const filas: Dimension[] = Array.isArray(g.filas) ? g.filas.filter(esDim).slice(0, 2) : [];
    if (filas.length === 0 || (filas.length === 2 && filas[0] === filas[1])) return CONFIG_INICIAL;
    const columna: Dimension | null = esDim(g.columna) && !filas.includes(g.columna) ? g.columna : null;
    const medida: Medida = MEDIDAS.includes(g.medida) ? g.medida : 'venta';
    const periodo: Periodo = PERIODOS.some((p) => p.valor === g.periodo) ? g.periodo : 'mes';
    const fechaOk = (s: unknown) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '');
    return { periodo, desde: fechaOk(g.desde), hasta: fechaOk(g.hasta), filas, columna, medida };
  } catch {
    return CONFIG_INICIAL;
  }
}

const estiloTarjeta = {
  border: 'none',
  boxShadow: 'var(--sombra-tarjeta)',
  padding: '0.75rem',
  borderRadius: 14,
  display: 'grid',
  gap: '0.75rem',
} as const;

export function AdminAnalisis({ onCerrar }: { onCerrar: () => void }) {
  const [inicial] = useState(leerConfigGuardada);
  const [periodo, setPeriodo] = useState<Periodo>(inicial.periodo);
  const [desdeP, setDesdeP] = useState(inicial.desde);
  const [hastaP, setHastaP] = useState(inicial.hasta);
  const [filas, setFilas] = useState<Dimension[]>(inicial.filas);
  const [columna, setColumna] = useState<Dimension | null>(inicial.columna);
  const [medida, setMedida] = useState<Medida>(inicial.medida);
  const [filtros, setFiltros] = useState<Filtro[]>([]);
  const [editando, setEditando] = useState<Dimension | null>(null);
  const [busquedaFiltro, setBusquedaFiltro] = useState('');
  const [agregando, setAgregando] = useState(false);
  const [colores, setColores] = useState(false);
  const [orden, setOrden] = useState<{ clave: string; desc: boolean } | null>(null);

  const [renglones, setRenglones] = useState<RenglonTablaDinamica[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const { desde, hasta } = rangoDe(periodo, desdeP, hastaP);
  const rangoValido = /^\d{4}-\d{2}-\d{2}$/.test(desde) && /^\d{4}-\d{2}-\d{2}$/.test(hasta) && desde <= hasta;

  // Solo el periodo se pide al servidor; lo demás se recalcula aquí.
  useEffect(() => {
    if (!rangoValido) {
      setRenglones([]);
      setCargando(false);
      return;
    }
    let vigente = true;
    setCargando(true);
    obtenerTablaDinamica(desde, hasta)
      .then((r) => {
        if (vigente) setRenglones(r.renglones);
      })
      .catch((err) => {
        if (!vigente) return;
        setRenglones([]);
        setMensaje(err.error || err.message || 'No se pudo cargar el análisis de ventas');
      })
      .finally(() => {
        if (vigente) setCargando(false);
      });
    return () => {
      vigente = false;
    };
  }, [desde, hasta, rangoValido]);

  // Recordar la configuración (sin filtros).
  useEffect(() => {
    const g: ConfigGuardada = { periodo, desde: desdeP, hasta: hastaP, filas, columna, medida };
    try {
      localStorage.setItem(CLAVE_CONFIG, JSON.stringify(g));
    } catch {
      /* sin espacio o modo privado: no pasa nada */
    }
  }, [periodo, desdeP, hastaP, filas, columna, medida]);

  const medidasDisp = useMemo(() => (renglones.length ? medidasDisponibles(renglones) : MEDIDAS), [renglones]);
  const medidaEfectiva: Medida = medidasDisp.includes(medida) ? medida : 'venta';
  const presets = useMemo(() => presetsDisponibles(medidasDisp), [medidasDisp]);

  const config: ConfigTabla = useMemo(
    () => ({ filas, columna, medida: medidaEfectiva, filtros }),
    [filas, columna, medidaEfectiva, filtros]
  );
  const filtrados = useMemo(() => aplicarFiltros(renglones, filtros), [renglones, filtros]);
  const base = useMemo(() => calcularTabla(renglones, config), [renglones, config]);
  const tabla = useMemo(() => (orden ? ordenarPorColumna(base, orden.clave, orden.desc) : base), [base, orden]);
  const resumen = useMemo(() => resumenTotales(filtrados), [filtrados]);
  const hayUtilidad = medidasDisp.includes('utilidad');

  // Al cambiar la configuración se vuelve al orden natural.
  useEffect(() => setOrden(null), [filas, columna, medidaEfectiva]);

  // Rango de valores para el mapa de calor (sin subtotales).
  const rangoCalor = useMemo(() => {
    const vals: number[] = [];
    for (const f of tabla.filas) {
      if (f.esSubtotal) continue;
      const celdas = tabla.columnas.length ? tabla.columnas.map((c) => f.celdas[c.clave]) : [f.total];
      for (const v of celdas) if (v !== null && v !== undefined && v > 0) vals.push(v);
    }
    return vals.length ? { min: Math.min(...vals), max: Math.max(...vals) } : null;
  }, [tabla]);

  const estiloCalor = (v: number | null | undefined, esSubtotal?: boolean) => {
    if (!colores || esSubtotal || !rangoCalor || v === null || v === undefined || v <= 0) return undefined;
    const t = rangoCalor.max === rangoCalor.min ? 1 : (v - rangoCalor.min) / (rangoCalor.max - rangoCalor.min);
    return { background: `rgba(var(--acento-rgb), ${(0.05 + t * 0.4).toFixed(2)})` };
  };

  function cambiarFila1(d: Dimension) {
    setFilas((prev) => (prev[1] === d ? [d] : [d, ...prev.slice(1)]));
    if (columna === d) setColumna(null);
  }
  function cambiarFila2(d: Dimension | '') {
    setFilas((prev) => (d === '' ? [prev[0]] : [prev[0], d]));
    if (d && columna === d) setColumna(null);
  }
  function cambiarColumna(d: Dimension | '') {
    setColumna(d === '' ? null : d);
  }

  function aplicarPreset(p: { filas: Dimension[]; columna: Dimension | null; medida: Medida }) {
    setFilas(p.filas);
    setColumna(p.columna);
    setMedida(p.medida);
    setFiltros([]);
    setEditando(null);
    setAgregando(false);
  }

  // ----- filtros -----
  const valoresEditando = useMemo(
    () => (editando ? valoresDeDimension(renglones, editando) : []),
    [renglones, editando]
  );
  const filtroEditando = filtros.find((f) => f.dimension === editando);

  function fijarValores(dimension: Dimension, valores: string[]) {
    setFiltros((prev) =>
      prev.some((f) => f.dimension === dimension)
        ? prev.map((f) => (f.dimension === dimension ? { ...f, valores } : f))
        : [...prev, { dimension, valores }]
    );
  }
  function alternarValor(clave: string) {
    if (!editando) return;
    const actuales = filtroEditando?.valores ?? valoresEditando.map((v) => v.clave);
    fijarValores(editando, actuales.includes(clave) ? actuales.filter((x) => x !== clave) : [...actuales, clave]);
  }
  function empezarFiltro(d: Dimension) {
    setAgregando(false);
    setBusquedaFiltro('');
    setEditando(d);
    if (!filtros.some((f) => f.dimension === d)) {
      fijarValores(d, valoresDeDimension(renglones, d).map((v) => v.clave));
    }
  }
  function quitarFiltro(d: Dimension) {
    setFiltros((prev) => prev.filter((f) => f.dimension !== d));
    if (editando === d) setEditando(null);
  }

  const visiblesEnFiltro = valoresEditando.filter((v) =>
    v.etiqueta.toLowerCase().includes(busquedaFiltro.trim().toLowerCase())
  );

  // ----- exportar -----
  async function exportar() {
    try {
      const hayCosto = filtrados.some((r) => r.costo !== undefined);
      const hayUtil = filtrados.some((r) => r.utilidad !== undefined);
      const datos = filtrados.map((r) => {
        const fila: Record<string, any> = {
          Fecha: r.fecha,
          Folio: r.folio,
          Cliente: r.cliente,
          Ciudad: r.ciudad,
          'Tipo de cliente': r.tipoCliente,
          Vendedor: r.vendedor,
          Producto: r.producto,
          Categoría: r.categoria,
          Marca: r.marca,
          'Forma de pago': r.formaPago,
          Kilos: r.kilos,
          Venta: r.venta,
        };
        if (hayCosto) fila.Costo = r.costo ?? null;
        if (hayUtil) fila.Utilidad = r.utilidad ?? null;
        return fila;
      });
      await exportarVariasHojas(
        [
          { nombre: 'Tabla', filas: filasParaExcel(base, config) },
          { nombre: 'Datos', filas: datos },
        ],
        'analisis-ventas'
      );
    } catch (err) {
      if (err instanceof SinDatosParaExportarError) setMensaje(err.message);
      else setMensaje('No se pudo exportar el archivo');
    }
  }

  // ----- tabla -----
  function tocarEncabezado(clave: string | null) {
    if (clave === null) return setOrden(null);
    setOrden((prev) => (prev?.clave === clave ? { clave, desc: !prev.desc } : { clave, desc: true }));
  }
  const flecha = (clave: string) => (orden?.clave === clave ? (orden.desc ? ' ↓' : ' ↑') : '');

  const nombrePrimeraColumna = filas.map((f) => ETIQUETA_DIMENSION[f]).join(' › ');
  const hayColumnas = tabla.columnas.length > 0;
  const dimsFiltrables = DIMENSIONES.filter((d) => !filtros.some((f) => f.dimension === d));

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla td-contenido">
        <div className="fila-entre-centro">
          <h2>Análisis de ventas</h2>
          <div className="fila-gap-8">
            <button onClick={exportar}>
              <Icono nombre="tabla" size={16} /> Exportar Excel
            </button>
            <button onClick={onCerrar}>Cerrar</button>
          </div>
        </div>

        {mensaje && (
          <div className="banner-mensaje" onClick={() => setMensaje(null)}>
            {mensaje}
          </div>
        )}

        {/* Periodo */}
        <div style={estiloTarjeta}>
          <label className="grid-gap-025">
            <span>Periodo</span>
            <select value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)}>
              {PERIODOS.map((p) => (
                <option key={p.valor} value={p.valor}>
                  {p.etiqueta}
                </option>
              ))}
            </select>
          </label>
          {periodo === 'personalizado' && (
            <div className="td-fila-fechas">
              <label className="grid-gap-025">
                <span>Desde</span>
                <input type="date" value={desdeP} onChange={(e) => setDesdeP(e.target.value)} />
              </label>
              <label className="grid-gap-025">
                <span>Hasta</span>
                <input type="date" value={hastaP} onChange={(e) => setHastaP(e.target.value)} />
              </label>
            </div>
          )}
          {periodo === 'personalizado' && !rangoValido && (
            <small>Elige las dos fechas (la inicial no puede ser después de la final).</small>
          )}
        </div>

        {/* Análisis rápidos */}
        {presets.length > 0 && (
          <div className="grid-gap-025">
            <small>Análisis rápidos</small>
            <div className="td-chips-scroll">
              {presets.map((p) => (
                <button key={p.titulo} className="td-chip" onClick={() => aplicarPreset(p)}>
                  {p.titulo}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Configuración */}
        <div style={estiloTarjeta}>
          <div className="td-rejilla-config">
            <label className="grid-gap-025">
              <span>Filas</span>
              <select value={filas[0]} onChange={(e) => cambiarFila1(e.target.value as Dimension)}>
                {DIMENSIONES.filter((d) => d !== filas[1] && d !== columna).map((d) => (
                  <option key={d} value={d}>
                    {ETIQUETA_DIMENSION[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid-gap-025">
              <span>Luego por</span>
              <select value={filas[1] ?? ''} onChange={(e) => cambiarFila2(e.target.value as Dimension | '')}>
                <option value="">— Ninguna —</option>
                {DIMENSIONES.filter((d) => d !== filas[0] && d !== columna).map((d) => (
                  <option key={d} value={d}>
                    {ETIQUETA_DIMENSION[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid-gap-025">
              <span>Columnas</span>
              <select value={columna ?? ''} onChange={(e) => cambiarColumna(e.target.value as Dimension | '')}>
                <option value="">— Ninguna —</option>
                {DIMENSIONES.filter((d) => !filas.includes(d)).map((d) => (
                  <option key={d} value={d}>
                    {ETIQUETA_DIMENSION[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid-gap-025">
              <span>Medir</span>
              <select value={medidaEfectiva} onChange={(e) => setMedida(e.target.value as Medida)}>
                {medidasDisp.map((m) => (
                  <option key={m} value={m}>
                    {ETIQUETA_MEDIDA[m]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Filtros */}
        <div style={estiloTarjeta}>
          <div className="td-chips-envuelto">
            {filtros.map((f) => (
              <span key={f.dimension} className="td-chip td-chip-filtro">
                <button className="td-chip-texto" onClick={() => setEditando(editando === f.dimension ? null : f.dimension)}>
                  {ETIQUETA_DIMENSION[f.dimension]}: {f.valores.length} de {valoresDeDimension(renglones, f.dimension).length}
                </button>
                <button className="td-chip-x" aria-label="Quitar filtro" onClick={() => quitarFiltro(f.dimension)}>
                  ×
                </button>
              </span>
            ))}
            <button onClick={() => setAgregando((v) => !v)} disabled={renglones.length === 0}>
              Agregar filtro
            </button>
          </div>

          {agregando && (
            <label className="grid-gap-025">
              <span>Filtrar por</span>
              <select value="" onChange={(e) => e.target.value && empezarFiltro(e.target.value as Dimension)}>
                <option value="">Elige…</option>
                {dimsFiltrables.map((d) => (
                  <option key={d} value={d}>
                    {ETIQUETA_DIMENSION[d]}
                  </option>
                ))}
              </select>
            </label>
          )}

          {editando && filtroEditando && (
            <div className="td-editor-filtro">
              <strong>{ETIQUETA_DIMENSION[editando]}</strong>
              {valoresEditando.length > 10 && (
                <input
                  type="search"
                  placeholder="Buscar…"
                  value={busquedaFiltro}
                  onChange={(e) => setBusquedaFiltro(e.target.value)}
                />
              )}
              <div className="fila-gap-8">
                <button onClick={() => fijarValores(editando, valoresEditando.map((v) => v.clave))}>Todos</button>
                <button onClick={() => fijarValores(editando, [])}>Ninguno</button>
                <button onClick={() => setEditando(null)}>Listo</button>
              </div>
              <div className="td-lista-valores">
                {visiblesEnFiltro.map((v) => (
                  <label key={v.clave} className="td-valor">
                    <input
                      type="checkbox"
                      checked={filtroEditando.valores.includes(v.clave)}
                      onChange={() => alternarValor(v.clave)}
                    />
                    <span>{v.etiqueta}</span>
                  </label>
                ))}
                {visiblesEnFiltro.length === 0 && <small>Sin resultados.</small>}
              </div>
            </div>
          )}
        </div>

        {cargando ? (
          <p>Cargando…</p>
        ) : renglones.length === 0 ? (
          <p>{rangoValido ? 'No hay ventas en este periodo.' : 'Elige un rango de fechas.'}</p>
        ) : (
          <>
            {/* Resumen */}
            <div className="td-resumen">
              <div className="td-resumen-item">
                <small>Ventas</small>
                <strong>{formatoMoneda(resumen.venta)}</strong>
              </div>
              <div className="td-resumen-item">
                <small>Kilos</small>
                <strong>{formatearValor(resumen.kilos, 'kilos')}</strong>
              </div>
              <div className="td-resumen-item">
                <small>Notas</small>
                <strong>{formatearValor(resumen.notas, 'notas')}</strong>
              </div>
              {hayUtilidad && (
                <>
                  <div className="td-resumen-item">
                    <small>Utilidad</small>
                    <strong>{formatoMoneda(resumen.utilidad)}</strong>
                  </div>
                  <div className="td-resumen-item">
                    <small>Margen</small>
                    <strong>{formatearValor(resumen.margen, 'margen')}</strong>
                  </div>
                </>
              )}
            </div>

            <div className="fila-entre-centro">
              <small>
                {ETIQUETA_MEDIDA[medidaEfectiva]} · {filtrados.length} renglones
              </small>
              <label className="td-switch">
                <input type="checkbox" checked={colores} onChange={(e) => setColores(e.target.checked)} />
                Colores
              </label>
            </div>

            {tabla.filas.length === 0 ? (
              <p>No hay ventas con estos filtros.</p>
            ) : (
              <div className="td-tabla-envoltura">
                <table className="td-tabla">
                  <thead>
                    <tr>
                      <th className="td-primera" onClick={() => tocarEncabezado(null)}>
                        {nombrePrimeraColumna}
                      </th>
                      {tabla.columnas.map((c) => (
                        <th key={c.clave} className="td-num" onClick={() => tocarEncabezado(c.clave)}>
                          {c.etiqueta}
                          {flecha(c.clave)}
                        </th>
                      ))}
                      <th className="td-num td-total-col" onClick={() => tocarEncabezado('total')}>
                        {hayColumnas ? 'Total' : ETIQUETA_MEDIDA[medidaEfectiva]}
                        {flecha('total')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {tabla.filas.map((f, i) => {
                      const anterior = tabla.filas[i - 1];
                      const primeroDelGrupo = filas.length === 2 && !f.esSubtotal && (!anterior || anterior.esSubtotal);
                      return (
                        <tr key={f.claves.join('|') + (f.esSubtotal ? '#sub' : '')} className={f.esSubtotal ? 'td-subtotal' : undefined}>
                          <td className="td-primera">
                            {primeroDelGrupo && <small className="td-grupo">{f.etiquetas[0]}</small>}
                            {f.esSubtotal ? `Subtotal ${f.etiquetas[0]}` : f.etiquetas[filas.length === 2 ? 1 : 0]}
                          </td>
                          {tabla.columnas.map((c) => (
                            <td key={c.clave} className="td-num" style={estiloCalor(f.celdas[c.clave], f.esSubtotal)}>
                              {formatearValor(f.celdas[c.clave], medidaEfectiva)}
                            </td>
                          ))}
                          <td
                            className="td-num td-total-col"
                            style={hayColumnas ? undefined : estiloCalor(f.total, f.esSubtotal)}
                          >
                            {formatearValor(f.total, medidaEfectiva)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="td-fila-total">
                      <td className="td-primera">Total</td>
                      {tabla.columnas.map((c) => (
                        <td key={c.clave} className="td-num">
                          {formatearValor(tabla.totalesColumna[c.clave], medidaEfectiva)}
                        </td>
                      ))}
                      <td className="td-num td-total-col">{formatearValor(tabla.granTotal, medidaEfectiva)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
