import { useEffect, useRef, useState } from 'react';
import { normalizarTexto } from './busqueda';
import {
  API_URL,
  buscarProveedores,
  crearCategoriaGasto,
  crearProveedorRapido,
  fetchServidor,
  headerAuth,
  nombreAutomovil,
  obtenerProveedoresUsadosEnGastos,
  type Automovil,
  type CategoriaGasto,
  type Proveedor,
} from './api';
import { AreaDeslizable } from './AreaDeslizable';
import { CampoFoto } from './CampoFoto';
import { DEPARTAMENTOS } from './categoriasGasto';
import { faltaEnGasto, METODOS_PAGO } from './gastoNuevo';
import { hoyISO } from './zonaHoraria';

interface Props {
  categorias: CategoriaGasto[];
  automoviles: Automovil[];
  esAdmin: boolean;
  onCategoriaCreada: (c: CategoriaGasto) => void;
  /** corteRecalculado: dia de un corte ya guardado que cambio con este gasto. */
  onGuardado: (corteRecalculado: string | null | undefined) => void;
  onCerrar: () => void;
}

/**
 * Registrar un gasto con todos sus datos en una sola pantalla. Los campos de
 * vehiculo y odometro aparecen solo si la subcategoria (y el vehiculo) los pide.
 * Tocar afuera no la cierra: se perderia lo capturado.
 */
export function RegistrarGasto({ categorias, automoviles, esAdmin, onCategoriaCreada, onGuardado, onCerrar }: Props) {
  const [departamento, setDepartamento] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [mostrarNuevaCategoria, setMostrarNuevaCategoria] = useState(false);
  const [nombreCategoriaNueva, setNombreCategoriaNueva] = useState('');
  // null = todavia no contesta; '' = "No es de un vehículo".
  const [automovilId, setAutomovilId] = useState<string | null>(null);
  const [kilometraje, setKilometraje] = useState('');
  const [fotoKilometraje, setFotoKilometraje] = useState<File | null>(null);
  const [monto, setMonto] = useState('');
  // Solo el administrador elige el dia; a los demas el backend se lo ignora.
  const [fecha, setFecha] = useState(() => hoyISO());
  const [concepto, setConcepto] = useState('');
  const [metodoPago, setMetodoPago] = useState('');
  const [fotoComprobante, setFotoComprobante] = useState<File | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const [busquedaProveedor, setBusquedaProveedor] = useState('');
  const [resultadosProveedor, setResultadosProveedor] = useState<Proveedor[]>([]);
  const [proveedorElegido, setProveedorElegido] = useState<Proveedor | null>(null);
  // Los ya usados en gastos (los mas usados primero) se sugieren en la lista.
  const [proveedoresUsados, setProveedoresUsados] = useState<Proveedor[]>([]);
  const [listaProveedorAbierta, setListaProveedorAbierta] = useState(false);
  const [indiceProveedor, setIndiceProveedor] = useState(0);
  const ultimaBusquedaProveedor = useRef('');

  useEffect(() => {
    obtenerProveedoresUsadosEnGastos().then(setProveedoresUsados).catch(() => {});
  }, []);

  const categoria = categorias.find((c) => c.id === categoriaId);
  // Las subcategorias ocultas (activa = false) no se ofrecen para gastos nuevos.
  const subcategorias = categorias.filter((c) => c.departamento === departamento && c.activa !== false);
  const usoAuto = categoria?.usoAutomovil ?? 'no';
  const automovilesActivos = automoviles.filter((a) => a.activo);
  const automovil = usoAuto === 'no' ? undefined : automoviles.find((a) => a.id === automovilId);
  // Los vehiculos sin odometro (ej. la Tornado) no piden kilometraje ni su foto.
  const pideKm = !!categoria?.exigeKilometraje && !!automovil && !automovil.sinOdometro;

  async function buscarProveedor(valor: string) {
    setBusquedaProveedor(valor);
    setListaProveedorAbierta(true);
    setIndiceProveedor(0);
    if (valor.trim().length < 2) {
      setResultadosProveedor([]);
      return;
    }
    ultimaBusquedaProveedor.current = valor;
    try {
      const encontrados = await buscarProveedores(valor.trim(), 'gastos');
      // Si el usuario siguio tecleando, no pisar con resultados viejos.
      if (ultimaBusquedaProveedor.current === valor) setResultadosProveedor(encontrados);
    } catch {
      setResultadosProveedor([]);
    }
  }

  function elegirProveedor(p: Proveedor) {
    setMensaje(null);
    setProveedorElegido(p);
    setResultadosProveedor([]);
    setBusquedaProveedor('');
    setListaProveedorAbierta(false);
  }

  async function crearProveedorDesdeGasto() {
    if (!busquedaProveedor.trim()) return;
    try {
      const nuevo = await crearProveedorRapido(busquedaProveedor.trim(), undefined, 'gastos');
      setProveedorElegido(nuevo);
      setResultadosProveedor([]);
      setBusquedaProveedor('');
      setListaProveedorAbierta(false);
    } catch {
      setMensaje('No se pudo crear el proveedor.');
    }
  }

  async function crearSubcategoria() {
    if (!nombreCategoriaNueva.trim() || !departamento) return;
    try {
      const nueva = await crearCategoriaGasto(nombreCategoriaNueva.trim(), departamento);
      onCategoriaCreada(nueva);
      setCategoriaId(nueva.id);
      setNombreCategoriaNueva('');
      setMostrarNuevaCategoria(false);
      setMensaje(null);
    } catch {
      setMensaje('No se pudo crear la subcategoría.');
    }
  }

  function elegirDepartamento(d: string) {
    setMensaje(null);
    if (d === departamento) return;
    setDepartamento(d);
    setCategoriaId('');
    setMostrarNuevaCategoria(false);
  }

  function elegirAutomovil(id: string) {
    setMensaje(null);
    if (id === automovilId) return;
    setAutomovilId(id);
    // El odometro capturado era de otro vehiculo.
    setKilometraje('');
    setFotoKilometraje(null);
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (guardando) return;
    const falta = faltaEnGasto({
      departamento,
      categoriaId,
      usoAutomovil: usoAuto,
      automovilId,
      pideKm,
      kilometraje,
      ultimoKm: automovil?.kilometraje ?? 0,
      hayFotoKm: !!fotoKilometraje,
      monto,
      fecha,
      concepto,
      hayProveedor: !!proveedorElegido,
      metodoPago,
      hayComprobante: !!fotoComprobante,
    });
    if (falta || !proveedorElegido || !fotoComprobante) {
      setMensaje(falta);
      return;
    }
    setGuardando(true);
    setMensaje(null);
    try {
      const cuerpo = new FormData();
      cuerpo.append('categoriaId', categoriaId);
      cuerpo.append('proveedorId', proveedorElegido.id);
      if (automovil) cuerpo.append('automovilId', automovil.id);
      cuerpo.append('concepto', concepto.trim());
      cuerpo.append('monto', monto);
      cuerpo.append('metodoPago', metodoPago);
      if (esAdmin) cuerpo.append('fecha', fecha);
      cuerpo.append('foto', fotoComprobante);
      if (pideKm && fotoKilometraje) {
        cuerpo.append('kilometraje', kilometraje);
        cuerpo.append('fotoKilometraje', fotoKilometraje);
      }
      // Sin Content-Type manual: el navegador lo pone solo (con el boundary
      // correcto) al mandar un FormData con multipart/form-data.
      const res = await fetchServidor(`${API_URL}/gastos`, { method: 'POST', headers: headerAuth(), body: cuerpo });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar');
      onGuardado(data.corteRecalculado);
    } catch (err: any) {
      setMensaje(err.message || 'No se pudo registrar el gasto');
      setGuardando(false);
    }
  }

  // Opciones del buscador de proveedor: primero los ya usados en gastos
  // (filtrados por lo que se teclea), luego otros proveedores que
  // coincidan con la busqueda en el servidor.
  const textoProveedor = normalizarTexto(busquedaProveedor.trim());
  const usadosFiltrados = proveedoresUsados.filter((p) => normalizarTexto(p.nombre).includes(textoProveedor));
  const idsUsados = new Set(usadosFiltrados.map((p) => p.id));
  const opcionesProveedor = [
    ...usadosFiltrados.map((proveedor) => ({ proveedor, usado: true })),
    ...(textoProveedor.length >= 2
      ? resultadosProveedor.filter((p) => !idsUsados.has(p.id) && !proveedoresUsados.some((u) => u.id === p.id)).map((proveedor) => ({ proveedor, usado: false }))
      : []),
  ];
  const puedeAgregarProveedor =
    textoProveedor.length >= 2 &&
    ![...proveedoresUsados, ...resultadosProveedor].some((p) => normalizarTexto(p.nombre) === textoProveedor);

  const chip = (clave: string, texto: string, elegido: boolean, onClick: () => void) => (
    <button key={clave} type="button" className={`chip-marca${elegido ? ' chip-elegida' : ''}`} aria-pressed={elegido} onClick={onClick}>
      {texto}
    </button>
  );

  return (
    <div className="modal-fondo modal-fondo-fijo">
      <form className="modal-contenido modal-deslizable registrar-gasto" onSubmit={guardar} onChange={() => setMensaje(null)} noValidate>
        <div className="modal-header">
          <p className="titulo">Registrar gasto</p>
          <button type="button" className="boton-cerrar" onClick={onCerrar} aria-label="Cerrar">X</button>
        </div>

        <AreaDeslizable>
          <label className="etiqueta">Categoría</label>
          <div className="lista-marcas">
            {DEPARTAMENTOS.map((d) => chip(d, d, d === departamento, () => elegirDepartamento(d)))}
          </div>

          {departamento && (
            <>
              <label className="etiqueta">Subcategoría</label>
              <div className="lista-marcas">
                {subcategorias.map((c) =>
                  chip(c.id, c.nombre, !mostrarNuevaCategoria && c.id === categoriaId, () => {
                    setMensaje(null);
                    setCategoriaId(c.id);
                    setMostrarNuevaCategoria(false);
                  })
                )}
                <button
                  type="button"
                  className={`chip-marca chip-nueva${mostrarNuevaCategoria ? ' chip-elegida' : ''}`}
                  aria-pressed={mostrarNuevaCategoria}
                  onClick={() => {
                    setCategoriaId('');
                    setMostrarNuevaCategoria(true);
                  }}
                >
                  + Nueva
                </button>
              </div>
              {mostrarNuevaCategoria && (
                <div className="fila-gap-8">
                  <input
                    className="flex-1"
                    autoFocus
                    placeholder={`Nueva subcategoría de ${departamento}`}
                    value={nombreCategoriaNueva}
                    onChange={(e) => setNombreCategoriaNueva(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        crearSubcategoria();
                      }
                    }}
                  />
                  <button type="button" disabled={!nombreCategoriaNueva.trim()} onClick={crearSubcategoria}>Crear</button>
                </div>
              )}
            </>
          )}

          {usoAuto !== 'no' && (
            <>
              <label className="etiqueta">Vehículo</label>
              <div className="lista-marcas">
                {automovilesActivos.map((a) => chip(a.id, nombreAutomovil(a), a.id === automovilId, () => elegirAutomovil(a.id)))}
                {usoAuto === 'opcional' && chip('ninguno', 'No es de un vehículo', automovilId === '', () => elegirAutomovil(''))}
              </div>
              {automovilesActivos.length === 0 && (
                <p className="t-tenue-13" style={{ margin: 0 }}>
                  No hay vehículos dados de alta.{' '}
                  {esAdmin ? 'Agrégalos en Gastos > Categorías y automóviles.' : 'Pídele al administrador que los agregue.'}
                </p>
              )}
            </>
          )}

          {pideKm && automovil && (
            <>
              <label className="etiqueta" htmlFor="gasto-km">Kilometraje del odómetro</label>
              <input
                id="gasto-km"
                type="number"
                inputMode="numeric"
                value={kilometraje}
                onChange={(e) => setKilometraje(e.target.value)}
                placeholder={`Último: ${automovil.kilometraje.toLocaleString('es-MX')} km`}
              />
              <CampoFoto id="foto-kilometraje-gasto" etiqueta="Foto del odómetro" archivo={fotoKilometraje} onCambio={setFotoKilometraje} />
            </>
          )}

          <div className={esAdmin ? 'fila-dos-columnas' : undefined}>
            <div>
              <label className="etiqueta" htmlFor="gasto-importe" style={esAdmin ? { marginTop: 0 } : undefined}>Importe</label>
              <input id="gasto-importe" type="number" inputMode="decimal" step="any" min="0" placeholder="$0.00" value={monto} onChange={(e) => setMonto(e.target.value)} />
            </div>
            {esAdmin && (
              <div>
                <label className="etiqueta" htmlFor="gasto-fecha" style={{ marginTop: 0 }}>Día del gasto</label>
                <input id="gasto-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
              </div>
            )}
          </div>

          <label className="etiqueta" htmlFor="gasto-concepto">Concepto</label>
          <input id="gasto-concepto" autoComplete="off" value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Ej. Recibo de luz de octubre" />

          <label className="etiqueta" htmlFor="gasto-proveedor">Proveedor</label>
          {proveedorElegido ? (
            <div className="cliente-chip">
              <span>{proveedorElegido.nombre}</span>
              <button type="button" onClick={() => setProveedorElegido(null)}>Cambiar</button>
            </div>
          ) : (
          <div style={{ position: 'relative' }}>
            <input
              id="gasto-proveedor"
              className="buscador"
              placeholder="Escribe o elige un proveedor"
              value={busquedaProveedor}
              autoComplete="off"
              role="combobox"
              aria-expanded={listaProveedorAbierta}
              onFocus={() => setListaProveedorAbierta(true)}
              onBlur={() => setListaProveedorAbierta(false)}
              onChange={(e) => buscarProveedor(e.target.value)}
              onKeyDown={(e) => {
                const total = opcionesProveedor.length + (puedeAgregarProveedor ? 1 : 0);
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setListaProveedorAbierta(true);
                  setIndiceProveedor((i) => Math.min(i + 1, Math.max(total - 1, 0)));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setIndiceProveedor((i) => Math.max(i - 1, 0));
                } else if (e.key === 'Enter') {
                  // Enter elige la opcion resaltada en vez de mandar el formulario.
                  e.preventDefault();
                  if (!listaProveedorAbierta || total === 0) return;
                  if (indiceProveedor < opcionesProveedor.length) elegirProveedor(opcionesProveedor[indiceProveedor].proveedor);
                  else crearProveedorDesdeGasto();
                } else if (e.key === 'Escape') {
                  setListaProveedorAbierta(false);
                }
              }}
            />
            {listaProveedorAbierta && (opcionesProveedor.length > 0 || puedeAgregarProveedor) && (
              <div
                role="listbox"
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  right: 0,
                  zIndex: 20,
                  marginTop: 4,
                  maxHeight: 260,
                  overflowY: 'auto',
                  background: 'var(--superficie)',
                  borderRadius: 12,
                  boxShadow: '0 6px 24px rgba(0,0,0,0.18)',
                }}
              >
                {opcionesProveedor.map((o, i) => (
                  <div key={o.proveedor.id}>
                    {(i === 0 || opcionesProveedor[i - 1].usado !== o.usado) && (
                      <div style={{ padding: '6px 12px 2px', fontSize: 11, opacity: 0.6, textTransform: 'uppercase' }}>
                        {o.usado ? 'Usados anteriormente' : 'Otros proveedores'}
                      </div>
                    )}
                    <div
                      role="option"
                      aria-selected={i === indiceProveedor}
                      className="resultado-cliente"
                      style={i === indiceProveedor ? { background: 'var(--ios-gray-fill)' } : undefined}
                      // onMouseDown para elegir antes de que el blur cierre la lista.
                      onMouseDown={(e) => {
                        e.preventDefault();
                        elegirProveedor(o.proveedor);
                      }}
                      onMouseEnter={() => setIndiceProveedor(i)}
                    >
                      {o.proveedor.nombre}
                    </div>
                  </div>
                ))}
                {puedeAgregarProveedor && (
                  <div
                    role="option"
                    aria-selected={indiceProveedor === opcionesProveedor.length}
                    className="resultado-cliente"
                    style={{
                      fontWeight: 600,
                      ...(indiceProveedor === opcionesProveedor.length ? { background: 'var(--ios-gray-fill)' } : {}),
                    }}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      crearProveedorDesdeGasto();
                    }}
                    onMouseEnter={() => setIndiceProveedor(opcionesProveedor.length)}
                  >
                    + Agregar "{busquedaProveedor.trim()}" como proveedor nuevo
                  </div>
                )}
              </div>
            )}
          </div>
          )}

          <label className="etiqueta">¿Cómo se pagó?</label>
          <div className="lista-marcas">
            {METODOS_PAGO.map((m) =>
              chip(m.valor, m.titulo, m.valor === metodoPago, () => {
                setMensaje(null);
                setMetodoPago(m.valor);
              })
            )}
          </div>
          {metodoPago && (
            <p className="t-tenue-13" style={{ margin: '4px 0 0' }}>{METODOS_PAGO.find((m) => m.valor === metodoPago)?.descripcion}</p>
          )}

          <CampoFoto id="foto-comprobante-gasto" etiqueta="Foto del comprobante" archivo={fotoComprobante} onCambio={setFotoComprobante} />

          {mensaje && <div className="aviso-alerta" role="alert" style={{ margin: '10px 0' }}>{mensaje}</div>}

          <button type="submit" className="boton-primario" disabled={guardando}>
            {guardando ? 'Guardando…' : 'Guardar gasto'}
          </button>
        </AreaDeslizable>
      </form>
    </div>
  );
}
