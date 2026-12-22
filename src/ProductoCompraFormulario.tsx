import { useRef, useState } from 'react';
import { formatoMoneda, redondearKg } from './formato';
import {
  buscarProductos,
  obtenerVariantesDeProducto,
  crearVarianteRapida,
  type Producto,
  type VarianteExistente,
} from './api';
import { AreaDeslizable } from './AreaDeslizable';
import { buscarPorNombre, faltaEnProductoCompra } from './productoCompra';

export interface ItemCompraLocal {
  varianteId: string;
  nombreMostrar: string;
  cantidad: number;
  costoUnitario: number;
}

interface Props {
  onAgregar: (item: ItemCompraLocal) => void;
  onCerrar: () => void;
}

/**
 * Un producto de la compra, con todos sus datos en una sola pantalla:
 * corte, marca, kilos y costo. Al agregarlo se vuelve a la compra, donde
 * "+ Agregar producto" abre otra vez esta pantalla en blanco.
 */
export function ProductoCompraFormulario({ onAgregar, onCerrar }: Props) {
  const [busqueda, setBusqueda] = useState('');
  const [resultados, setResultados] = useState<Producto[]>([]);
  // id null = corte nuevo (se crea junto con su marca al agregar).
  const [corte, setCorte] = useState<{ id: string | null; nombre: string } | null>(null);

  const [marcas, setMarcas] = useState<VarianteExistente[]>([]);
  const [cargandoMarcas, setCargandoMarcas] = useState(false);
  const [marcaId, setMarcaId] = useState<string | null>(null);
  const [capturarMarcaNueva, setCapturarMarcaNueva] = useState(false);
  const [marcaNueva, setMarcaNueva] = useState('');
  const [precioVentaNueva, setPrecioVentaNueva] = useState('');

  const [cantidad, setCantidad] = useState('');
  const [costo, setCosto] = useState('');

  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  // Si una respuesta llega tarde (ya se escribio o se eligio otra cosa), se ignora.
  const consulta = useRef(0);

  const importe = redondearKg(Number(cantidad)) * Number(costo);

  async function buscarCorte(valor: string) {
    setBusqueda(valor);
    const turno = ++consulta.current;
    if (valor.trim().length < 2) {
      setResultados([]);
      return;
    }
    try {
      const lista = await buscarProductos(valor.trim());
      if (turno === consulta.current) setResultados(lista);
    } catch (err: any) {
      if (turno === consulta.current) setMensaje(err?.message || 'No se pudo buscar el corte.');
    }
  }

  function limpiarMarca() {
    setMarcas([]);
    setMarcaId(null);
    setCapturarMarcaNueva(false);
    setMarcaNueva('');
    setPrecioVentaNueva('');
  }

  async function elegirCorte(p: Producto) {
    const turno = ++consulta.current;
    setMensaje(null);
    limpiarMarca();
    setCorte({ id: p.id, nombre: p.nombre });
    setCargandoMarcas(true);
    try {
      const lista = await obtenerVariantesDeProducto(p.id);
      if (turno !== consulta.current) return;
      setMarcas(lista);
      // Con una sola marca ya queda elegida.
      if (lista.length === 1) setMarcaId(lista[0].id);
      if (lista.length === 0) setCapturarMarcaNueva(true);
    } catch (err: any) {
      if (turno !== consulta.current) return;
      setCorte(null);
      setMensaje(err?.message || 'No se pudieron cargar las marcas.');
    } finally {
      if (turno === consulta.current) setCargandoMarcas(false);
    }
  }

  function elegirCorteNuevo() {
    consulta.current++;
    setMensaje(null);
    limpiarMarca();
    setCorte({ id: null, nombre: busqueda.trim() });
    setCapturarMarcaNueva(true);
  }

  // Los kilos y el costo ya escritos se conservan.
  function cambiarCorte() {
    consulta.current++;
    setCargandoMarcas(false);
    setCorte(null);
    limpiarMarca();
  }

  async function agregar(e: React.FormEvent) {
    e.preventDefault();
    if (guardando || cargandoMarcas) return;
    // Si la marca "nueva" ya existe en este corte, se usa esa.
    const existente = capturarMarcaNueva
      ? buscarPorNombre(marcas, marcaNueva, (m) => m.marca)
      : marcas.find((m) => m.id === marcaId);
    const falta = faltaEnProductoCompra({
      hayCorte: !!corte,
      marcaExistenteId: existente?.id ?? null,
      marcaNueva,
      precioVentaNueva,
      cantidad,
      costo,
    });
    if (falta || !corte) {
      setMensaje(falta);
      return;
    }
    setGuardando(true);
    setMensaje(null);
    try {
      const marca = existente?.marca ?? marcaNueva.trim();
      const varianteId =
        existente?.id ?? (await crearVarianteRapida(corte.nombre, marca, Number(precioVentaNueva))).id;
      onAgregar({
        varianteId,
        nombreMostrar: `${corte.nombre} - ${marca}`,
        cantidad: redondearKg(Number(cantidad)),
        costoUnitario: Number(costo),
      });
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo crear la marca.');
      setGuardando(false);
    }
  }

  return (
    // stopPropagation: este modal vive dentro del de la compra; sin esto,
    // tocar afuera cerraba tambien la compra y se perdia todo.
    <div className="modal-fondo modal-fondo-fijo" onClick={(e) => { e.stopPropagation(); onCerrar(); }} style={{ zIndex: 20 }}>
      <form className="modal-contenido modal-deslizable" onClick={(e) => e.stopPropagation()} onSubmit={agregar} onChange={() => setMensaje(null)} noValidate>
        <div className="modal-header">
          <p className="titulo">Agregar producto</p>
          <button type="button" className="boton-cerrar" onClick={onCerrar} aria-label="Cerrar">X</button>
        </div>

        <AreaDeslizable>
        <label className="etiqueta" htmlFor="compra-corte">Corte</label>
        {corte ? (
          <div className="cliente-chip">
            <span>{corte.nombre}{corte.id === null && ' (nuevo)'}</span>
            <button type="button" onClick={cambiarCorte}>Cambiar</button>
          </div>
        ) : (
          <>
            <input
              id="compra-corte"
              className="buscador"
              placeholder="Ej. Pierna de cerdo"
              autoComplete="off"
              autoFocus
              value={busqueda}
              onChange={(e) => buscarCorte(e.target.value)}
            />
            {resultados.map((p) => (
              <div key={p.id} className="resultado-cliente" role="button" tabIndex={0} onClick={() => elegirCorte(p)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); elegirCorte(p); } }}>
                {p.nombre}
              </div>
            ))}
            {busqueda.trim().length >= 2 && !buscarPorNombre(resultados, busqueda, (p) => p.nombre) && (
              <button type="button" className="boton-secundario" onClick={elegirCorteNuevo}>
                + Es un corte nuevo
              </button>
            )}
          </>
        )}

        <label className="etiqueta">Marca</label>
        {!corte ? (
          <p className="t-tenue-13" style={{ margin: 0 }}>Primero elige el corte.</p>
        ) : cargandoMarcas ? (
          <p className="t-tenue-13" style={{ margin: 0 }}>Cargando marcas…</p>
        ) : (
          <>
            {marcas.length > 0 && (
              <div className="lista-marcas">
                {marcas.map((m) => {
                  const elegida = !capturarMarcaNueva && m.id === marcaId;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`chip-marca${elegida ? ' chip-elegida' : ''}`}
                      aria-pressed={elegida}
                      onClick={() => { setMarcaId(m.id); setCapturarMarcaNueva(false); }}
                    >
                      {m.marca}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={`chip-marca chip-nueva${capturarMarcaNueva ? ' chip-elegida' : ''}`}
                  aria-pressed={capturarMarcaNueva}
                  onClick={() => setCapturarMarcaNueva(true)}
                >
                  + Nueva marca
                </button>
              </div>
            )}
            {capturarMarcaNueva && (
              <div className="fila-dos-columnas" style={{ marginTop: 0 }}>
                <div>
                  <label className="etiqueta" htmlFor="compra-marca-nueva" style={{ marginTop: 0 }}>Marca nueva</label>
                  <input id="compra-marca-nueva" placeholder="Ej. Yoreme" autoComplete="off" value={marcaNueva} onChange={(e) => setMarcaNueva(e.target.value)} />
                </div>
                <div>
                  <label className="etiqueta" htmlFor="compra-precio-venta" style={{ marginTop: 0 }}>Precio de venta /kg</label>
                  <input id="compra-precio-venta" type="number" inputMode="decimal" step="any" min="0" placeholder="$" value={precioVentaNueva} onChange={(e) => setPrecioVentaNueva(e.target.value)} />
                </div>
              </div>
            )}
          </>
        )}

        <div className="fila-dos-columnas">
          <div>
            <label className="etiqueta" htmlFor="compra-kilos" style={{ marginTop: 0 }}>Cantidad (kg)</label>
            <input id="compra-kilos" type="number" inputMode="decimal" step="any" min="0" placeholder="0" value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
          </div>
          <div>
            <label className="etiqueta" htmlFor="compra-costo" style={{ marginTop: 0 }}>Costo /kg</label>
            <input id="compra-costo" type="number" inputMode="decimal" step="any" min="0" placeholder="$" value={costo} onChange={(e) => setCosto(e.target.value)} />
          </div>
        </div>

        <div className="subtotal-linea">
          <span>Importe</span>
          <strong>{formatoMoneda(importe > 0 ? importe : 0)}</strong>
        </div>

        {mensaje && <div className="aviso-alerta" role="alert" style={{ marginBottom: 10 }}>{mensaje}</div>}

        <button type="submit" className="boton-primario" disabled={guardando || cargandoMarcas}>
          {guardando ? 'Agregando…' : 'Agregar a la compra'}
        </button>
        </AreaDeslizable>
      </form>
    </div>
  );
}
