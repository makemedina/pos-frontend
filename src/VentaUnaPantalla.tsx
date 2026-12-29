import { useEffect, useRef, useState, type ComponentProps } from 'react';
import type { Cliente, VarianteCatalogo } from './api';
import { coincideBusqueda } from './busqueda';
import { renglonRequiereAutorizacion } from './cobrarVenta';
import { useBajoCosto } from './bajoCosto';
import { Checkout } from './Checkout';
import type { ItemCarrito } from './Carrito';
import { formatoFecha, formatoKg, formatoKgStock, formatoMoneda, redondearKg } from './formato';
import { precioSugerido, type UltimosPrecios } from './pedidoRenglones';
import { SeleccionarClienteVenta } from './SeleccionarClienteVenta';
import { disponibleRestante, kilosEnNota, subtotalRenglon, totalRenglones, validarRenglon } from './ventaRenglones';

type PropsCobro = Omit<ComponentProps<typeof Checkout>, 'items' | 'cliente' | 'incrustado' | 'onCerrar' | 'onCambiarCliente' | 'pedidoFolio'>;

interface Props {
  catalogo: VarianteCatalogo[];
  cargandoCatalogo: boolean;
  cliente: Cliente | null;
  ultimosPrecios: UltimosPrecios;
  carrito: ItemCarrito[];
  mensaje: string | null;
  onCerrarMensaje: () => void;
  onSeleccionarCliente: (cliente: Cliente) => void;
  onCambiarCliente: () => void;
  onAgregar: (item: ItemCarrito) => void;
  onCambiarRenglon: (indice: number, item: ItemCarrito) => void;
  onQuitar: (indice: number) => void;
  onVolver: () => void;
  cobro: PropsCobro;
}

/**
 * Crear venta en una sola pantalla: cliente, captura de productos, renglones
 * y cobro. Usa el mismo carrito y el mismo "confirmar venta" que la forma
 * por pasos (cliente -> catálogo -> modal por producto -> checkout).
 */
export function VentaUnaPantalla({
  catalogo,
  cargandoCatalogo,
  cliente,
  ultimosPrecios,
  carrito,
  mensaje,
  onCerrarMensaje,
  onSeleccionarCliente,
  onCambiarCliente,
  onAgregar,
  onCambiarRenglon,
  onQuitar,
  onVolver,
  cobro,
}: Props) {
  const total = totalRenglones(carrito);

  return (
    <div className="venta1-pantalla">
      <header className="encabezado">
        <button className="boton-secundario venta1-btn-chico" onClick={onVolver}>
          ← Inicio
        </button>
      </header>
      <h2 className="m-0">Crear venta</h2>

      {mensaje && (
        <div className="banner-mensaje" style={{ marginBottom: 0 }} onClick={onCerrarMensaje}>
          {mensaje}
        </div>
      )}

      <div className="venta1-contenedor">
        <div className="venta1-grid">
          <div className="venta1-col">
            <section className="venta1-bloque">
              <p className="venta1-etiqueta">Cliente</p>
              {cliente ? (
                <div className="cliente-chip">
                  <span>{cliente.nombre} · {cliente.telefono}</span>
                  <button onClick={onCambiarCliente}>Cambiar</button>
                </div>
              ) : (
                <SeleccionarClienteVenta incrustado onSeleccionar={onSeleccionarCliente} />
              )}
            </section>

            <section className="venta1-bloque">
              <p className="venta1-etiqueta">Productos</p>
              {!cliente && <p className="t-tenue-13-m0">Elige un cliente para capturar productos.</p>}
              <CapturaVenta
                habilitado={!!cliente}
                catalogo={catalogo}
                cargandoCatalogo={cargandoCatalogo}
                ultimosPrecios={ultimosPrecios}
                carrito={carrito}
                onAgregar={onAgregar}
              />

              {carrito.length > 0 && (
                <div className="venta1-renglones">
                  {carrito.map((item, indice) => (
                    <RenglonVenta
                      key={`${item.varianteId}-${indice}`}
                      item={item}
                      indice={indice}
                      variante={catalogo.find((v) => v.id === item.varianteId)}
                      carrito={carrito}
                      onCambiar={onCambiarRenglon}
                      onQuitar={onQuitar}
                    />
                  ))}
                  <div className="venta1-total">
                    <span>{carrito.length} producto{carrito.length !== 1 ? 's' : ''} en la nota</span>
                    <strong>Total: {formatoMoneda(total)}</strong>
                  </div>
                </div>
              )}
            </section>
          </div>

          <div className="venta1-col">
            <section className="venta1-bloque">
              <p className="venta1-etiqueta">Cobro</p>
              {!cliente ? (
                <p className="t-tenue-13-m0">Elige un cliente para cobrar.</p>
              ) : carrito.length === 0 ? (
                <p className="t-tenue-13-m0">Agrega productos para poder cobrar.</p>
              ) : (
                <Checkout incrustado items={carrito} cliente={cliente} onCambiarCliente={onCambiarCliente} {...cobro} />
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

interface CapturaProps {
  habilitado: boolean;
  catalogo: VarianteCatalogo[];
  cargandoCatalogo: boolean;
  ultimosPrecios: UltimosPrecios;
  carrito: ItemCarrito[];
  onAgregar: (item: ItemCarrito) => void;
}

/** Fila única de captura: producto, kilos, precio por kg, subtotal y agregar. */
function CapturaVenta({ habilitado, catalogo, cargandoCatalogo, ultimosPrecios, carrito, onAgregar }: CapturaProps) {
  const [texto, setTexto] = useState('');
  const [elegidoId, setElegidoId] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [indice, setIndice] = useState(0);
  const [kilos, setKilos] = useState('1');
  const [precio, setPrecio] = useState('');
  const [precioTocado, setPrecioTocado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [agregando, setAgregando] = useState(false);
  const refProducto = useRef<HTMLInputElement>(null);
  const refKilos = useRef<HTMLInputElement>(null);

  // Siempre la versión más reciente de la variante (la existencia se refresca).
  const elegido = elegidoId ? catalogo.find((v) => v.id === elegidoId) ?? null : null;
  const ultimo = elegido ? ultimosPrecios[elegido.id] : undefined;
  const disponible = elegido ? disponibleRestante(elegido.stockDisponible, kilosEnNota(carrito, elegido.id)) : 0;

  const kilosNum = Number(kilos);
  const precioNum = Number(precio);
  const { costoVisible, bajoCosto, bajoCostoParaRenglon } = useBajoCosto(elegido, kilosNum > 0 ? kilosNum : 0, precioNum);

  // Al elegir cliente, el foco pasa al buscador de producto.
  useEffect(() => {
    if (habilitado) refProducto.current?.focus();
  }, [habilitado]);

  // Si los últimos precios llegan tarde y el precio no se ha editado, se actualiza.
  useEffect(() => {
    if (elegido && !precioTocado) setPrecio(String(precioSugerido(elegido, ultimosPrecios)));
  }, [ultimosPrecios]); // eslint-disable-line react-hooks/exhaustive-deps

  const encontrados =
    texto.trim() && !elegido
      ? catalogo.filter((v) => coincideBusqueda(texto, [v.producto, v.marca, v.categoria], [v.precioVenta])).slice(0, 8)
      : [];

  function elegir(v: VarianteCatalogo) {
    setElegidoId(v.id);
    setTexto(`${v.producto} ${v.marca}`);
    setPrecio(String(precioSugerido(v, ultimosPrecios)));
    setPrecioTocado(false);
    setKilos('1');
    setAbierto(false);
    setAviso(null);
    setTimeout(() => {
      refKilos.current?.focus();
      refKilos.current?.select();
    }, 0);
  }

  async function agregar() {
    if (!habilitado || agregando) return;
    if (!elegido) return setAviso('Busca y elige un producto.');
    const problema = validarRenglon({ kilos: kilosNum, precio: precioNum, disponible });
    if (problema) return setAviso(problema);
    setAgregando(true);
    try {
      const bajoCostoRenglon = await bajoCostoParaRenglon();
      onAgregar({
        varianteId: elegido.id,
        producto: elegido.producto,
        marca: elegido.marca,
        cantidad: redondearKg(kilosNum),
        precioUnitario: precioNum,
        costoLote: elegido.costoLoteMasViejo ?? null,
        ...(costoVisible ? {} : { bajoCosto: bajoCostoRenglon }),
      });
      setTexto('');
      setElegidoId(null);
      setKilos('1');
      setPrecio('');
      setPrecioTocado(false);
      setAviso(null);
      refProducto.current?.focus();
    } finally {
      setAgregando(false);
    }
  }

  function teclaProducto(e: React.KeyboardEvent) {
    if (e.key === 'Escape') return setAbierto(false);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (encontrados.length) {
        setAbierto(true);
        setIndice((i) => (i + 1) % encontrados.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (encontrados.length) setIndice((i) => (i - 1 + encontrados.length) % encontrados.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (abierto && encontrados.length && !elegido) elegir(encontrados[Math.min(indice, encontrados.length - 1)]);
      else agregar();
    }
  }

  const enterAgrega = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      agregar();
    }
  };

  return (
    <div className="venta1-captura">
      <div className="venta1-fila venta1-fila-captura">
        <div className="v1-producto venta1-combo">
          <span className="venta1-mini">Producto</span>
          <input
            ref={refProducto}
            className="buscador"
            placeholder="Buscar producto, marca o precio"
            disabled={!habilitado}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setElegidoId(null);
              setAbierto(true);
              setIndice(0);
              setAviso(null);
            }}
            onFocus={() => setAbierto(true)}
            onBlur={() => setTimeout(() => setAbierto(false), 150)}
            onKeyDown={teclaProducto}
          />
          {abierto && texto.trim() && !elegido && (
            <div className="venta1-opciones" role="listbox">
              {encontrados.length === 0 && (
                <div className="venta1-opcion sin-clic">
                  {cargandoCatalogo && catalogo.length === 0 ? 'Cargando catálogo...' : 'No hay productos que coincidan.'}
                </div>
              )}
              {encontrados.map((v, i) => {
                const disp = disponibleRestante(v.stockDisponible, kilosEnNota(carrito, v.id));
                return (
                  <div
                    key={v.id}
                    role="option"
                    aria-selected={i === indice}
                    className={`venta1-opcion ${i === indice ? 'activa' : ''}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      elegir(v);
                    }}
                  >
                    <span>{v.producto} <span className="detalle-pequenio">{v.marca}</span></span>
                    {disp > 0 ? (
                      <span className="venta1-existencia">{formatoKg(disp)} kg · {formatoMoneda(v.precioVenta)}/kg</span>
                    ) : (
                      <span className="venta1-existencia sin">Sin existencia</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="v1-kilos">
          <span className="venta1-mini">Kilos</span>
          <input
            ref={refKilos}
            aria-label="Kilos"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            disabled={!habilitado}
            value={kilos}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              setKilos(e.target.value);
              setAviso(null);
            }}
            onKeyDown={enterAgrega}
          />
        </div>
        <div className="v1-precio">
          <span className="venta1-mini">Precio por kg</span>
          <div className={`campo-precio ${bajoCosto ? 'alerta' : ''}`}>
            <span>$</span>
            <input
              aria-label="Precio por kg"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              disabled={!habilitado}
              value={precio}
              onFocus={(e) => e.target.select()}
              onChange={(e) => {
                setPrecio(e.target.value);
                setPrecioTocado(true);
                setAviso(null);
              }}
              onKeyDown={enterAgrega}
            />
          </div>
        </div>
        <div className="v1-subtotal">
          <span className="venta1-mini">Subtotal</span>
          <strong className="venta1-subtotal-valor">{formatoMoneda(elegido ? subtotalRenglon(kilosNum, precioNum) : 0)}</strong>
        </div>
        <div className="v1-agregar">
          <span className="venta1-mini venta1-mini-vacio">&nbsp;</span>
          <button className="boton-primario venta1-btn-agregar" disabled={!habilitado || agregando} onClick={agregar}>
            Agregar
          </button>
        </div>
      </div>

      {elegido && (
        <p className="venta1-nota">
          {disponible > 0 ? `${formatoKgStock(disponible)} kg disponibles` : 'Sin existencia disponible'}
          {kilosEnNota(carrito, elegido.id) > 0 && ` (ya tienes ${formatoKg(kilosEnNota(carrito, elegido.id))} kg en la nota)`}
          {ultimo && (
            <>
              {' · '}Último precio a este cliente: {formatoMoneda(ultimo.precioUnitario)}/kg ({formatoFecha(new Date(ultimo.fecha))}) —
              lista: {formatoMoneda(elegido.precioVenta)}/kg
            </>
          )}
        </p>
      )}
      {bajoCosto && elegido && (
        <div className="aviso-alerta" style={{ marginTop: 0 }}>
          {costoVisible
            ? `Precio por debajo del costo ($${elegido.costoLoteMasViejo}/kg). `
            : 'Este precio está por debajo del costo. '}
          Se necesitará autorización de un administrador para completar esta venta.
        </div>
      )}
      {aviso && <div className="aviso-alerta" style={{ marginTop: 0 }}>{aviso}</div>}
    </div>
  );
}

interface RenglonProps {
  item: ItemCarrito;
  indice: number;
  variante: VarianteCatalogo | undefined;
  carrito: ItemCarrito[];
  onCambiar: (indice: number, item: ItemCarrito) => void;
  onQuitar: (indice: number) => void;
}

/** Renglón de la nota: kilos y precio se editan en su lugar. */
function RenglonVenta({ item, indice, variante, carrito, onCambiar, onQuitar }: RenglonProps) {
  const [kilos, setKilos] = useState(String(item.cantidad));
  const [precio, setPrecio] = useState(String(item.precioUnitario));
  const [problema, setProblema] = useState<string | null>(null);

  const { costoVisible, bajoCosto: bajoCostoCalculado, bajoCostoServidor } = useBajoCosto(variante, item.cantidad, item.precioUnitario, item.bajoCosto);
  // Sin la variante en el catálogo, se usa lo que ya sabe el renglón.
  const bajoCosto = variante ? bajoCostoCalculado : renglonRequiereAutorizacion(item);

  // Quien no ve costos: la respuesta del servidor para los valores nuevos se guarda en el renglón.
  useEffect(() => {
    if (!variante || costoVisible) return;
    if (bajoCostoServidor !== item.bajoCosto) onCambiar(indice, { ...item, bajoCosto: bajoCostoServidor });
  }, [bajoCostoServidor]); // eslint-disable-line react-hooks/exhaustive-deps

  function editar(nuevosKilos: string, nuevoPrecio: string) {
    setKilos(nuevosKilos);
    setPrecio(nuevoPrecio);
    // Sin variante en el catálogo no hay existencia que comparar.
    const disponible = variante
      ? disponibleRestante(variante.stockDisponible, kilosEnNota(carrito, item.varianteId, indice))
      : Number.MAX_SAFE_INTEGER;
    const err = validarRenglon({ kilos: Number(nuevosKilos), precio: Number(nuevoPrecio), disponible });
    setProblema(err);
    if (err) return;
    onCambiar(indice, { ...item, cantidad: redondearKg(Number(nuevosKilos)), precioUnitario: Number(nuevoPrecio) });
  }

  return (
    <div className={`venta1-renglon ${problema ? 'invalido' : ''}`}>
      <div className="venta1-renglon-nombre">
        <strong>{item.producto}</strong>
        <div className="detalle-pequenio">{item.marca}</div>
      </div>
      <input
        className="venta1-renglon-kilos"
        aria-label={`Kilos de ${item.producto}`}
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        value={kilos}
        onFocus={(e) => e.target.select()}
        onChange={(e) => editar(e.target.value, precio)}
      />
      <div className={`campo-precio venta1-renglon-precio ${bajoCosto ? 'alerta' : ''}`}>
        <span>$</span>
        <input
          aria-label={`Precio por kg de ${item.producto}`}
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={precio}
          onFocus={(e) => e.target.select()}
          onChange={(e) => editar(kilos, e.target.value)}
        />
      </div>
      <strong className="venta1-renglon-subtotal">{formatoMoneda(subtotalRenglon(item.cantidad, item.precioUnitario))}</strong>
      <button className="boton-quitar" onClick={() => onQuitar(indice)} aria-label={`Quitar ${item.producto}`}>
        ✕
      </button>
      {problema && <div className="venta1-renglon-aviso">{problema}</div>}
      {bajoCosto && !problema && (
        <div className="venta1-renglon-aviso">Precio por debajo del costo: se necesitará autorización de un administrador.</div>
      )}
    </div>
  );
}
