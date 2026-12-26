import { useEffect, useRef, useState } from 'react';
import {
  actualizarPedido,
  buscarClientes,
  crearPedido,
  crearVarianteRapida,
  obtenerCatalogoPedidos,
  obtenerProveedoresTodos,
  obtenerUltimosPreciosCliente,
  type Cliente,
  type Pedido,
  type PedidoPayload,
  type Proveedor,
  type UnidadPedido,
  type VarianteCatalogoPedido,
} from './api';
import { coincideBusqueda } from './busqueda';
import { formatoFecha, formatoKg, formatoMoneda, redondearKg } from './formato';
import { ETIQUETA_UNIDAD, precioSugerido, sinOrigenValido, validarRenglones, type UltimosPrecios } from './pedidoRenglones';
import { hoyISO } from './zonaHoraria';

interface Renglon {
  clave: string;
  varianteId: string;
  producto: string;
  marca: string;
  cantidad: string;
  unidad: UnidadPedido;
  precio: string;
  // '' = mi stock
  proveedorId: string;
  // Se conserva si el pedido ya tenia peso capturado.
  pesoReal: number | null;
  nota: string;
}

interface Props {
  pedido?: Pedido | null;
  diaInicial: string;
  onGuardado: (pedido: Pedido) => void;
  onCancelar: () => void;
}

let contadorClaves = 0;
const nuevaClave = () => `r${++contadorClaves}`;

/** Alta y edicion de un pedido (cliente, dia, notas y renglones con su origen). */
export function PedidoFormulario({ pedido, diaInicial, onGuardado, onCancelar }: Props) {
  const [cliente, setCliente] = useState<Cliente | null>(pedido ? pedido.cliente : null);
  const [busquedaCliente, setBusquedaCliente] = useState('');
  const [resultadosCliente, setResultadosCliente] = useState<Cliente[]>([]);
  const [fecha, setFecha] = useState(pedido ? pedido.fechaEntrega.slice(0, 10) : diaInicial || hoyISO());
  const [notas, setNotas] = useState(pedido?.notas ?? '');
  const [renglones, setRenglones] = useState<Renglon[]>(() =>
    (pedido?.items ?? []).map((i) => ({
      clave: nuevaClave(),
      varianteId: i.varianteId,
      producto: i.producto,
      marca: i.marca,
      cantidad: String(Number(i.cantidad)),
      unidad: i.unidad,
      precio: String(Number(i.precioUnitario)),
      proveedorId: i.proveedorId ?? '',
      pesoReal: i.pesoReal != null ? Number(i.pesoReal) : null,
      nota: i.nota ?? '',
    }))
  );
  const [catalogo, setCatalogo] = useState<VarianteCatalogoPedido[]>([]);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    obtenerCatalogoPedidos()
      .then(setCatalogo)
      .catch(() => setError('No se pudo cargar el catálogo de productos.'));
    obtenerProveedoresTodos()
      .then(setProveedores)
      .catch(() => setError('No se pudieron cargar los proveedores; solo podrás elegir "Mi stock".'));
  }, []);

  // Últimos precios del cliente elegido; se recargan al cambiar de cliente.
  const clienteId = cliente?.id ?? null;
  const [ultimos, setUltimos] = useState<UltimosPrecios>({});
  useEffect(() => {
    setUltimos({});
    if (!clienteId) return;
    let vigente = true;
    obtenerUltimosPreciosCliente(clienteId).then((u) => {
      if (vigente) setUltimos(u);
    });
    return () => {
      vigente = false;
    };
  }, [clienteId]);

  async function buscarCliente(valor: string) {
    setBusquedaCliente(valor);
    if (valor.length < 2) {
      setResultadosCliente([]);
      return;
    }
    try {
      setResultadosCliente(await buscarClientes(valor));
    } catch {
      setResultadosCliente([]);
    }
  }

  // Existencia en kg de una variante; null si no está en el catálogo cargado.
  function stockDe(varianteId: string): number | null {
    const v = catalogo.find((x) => x.id === varianteId);
    return v ? Number(v.stockDisponible) : null;
  }

  const invalido = (r: Renglon) => {
    const st = stockDe(r.varianteId);
    return st != null && sinOrigenValido(st, r.proveedorId);
  };

  function cambiar(clave: string, cambios: Partial<Renglon>) {
    setRenglones((prev) => prev.map((r) => (r.clave === clave ? { ...r, ...cambios } : r)));
  }

  async function guardar() {
    if (!cliente) return setError('Elige el cliente.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return setError('Elige el día de entrega.');
    if (renglones.length === 0) return setError('Agrega al menos un producto.');
    const problema = validarRenglones(renglones.map((r) => ({ ...r, stockDisponible: stockDe(r.varianteId) })));
    if (problema) return setError(problema);
    const payload: PedidoPayload = {
      clienteId: cliente.id,
      fechaEntrega: fecha,
      notas: notas.trim() || undefined,
      items: renglones.map((r) => ({
        varianteId: r.varianteId,
        cantidad: redondearKg(Number(r.cantidad)),
        unidad: r.unidad,
        precioUnitario: Math.round(Number(r.precio) * 100) / 100,
        proveedorId: r.proveedorId || null,
        pesoReal: r.pesoReal,
        nota: r.nota.trim() || null,
      })),
    };
    setGuardando(true);
    setError(null);
    try {
      const guardado = pedido ? await actualizarPedido(pedido.id, payload) : await crearPedido(payload);
      onGuardado(guardado);
    } catch (err: any) {
      setError(err.code === 'PEDIDO_YA_RESUELTO' ? 'Este pedido ya se convirtió o canceló desde otro lado.' : err.message || 'No se pudo guardar el pedido.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="pedido-pantalla ancha pedido-formulario">
      <header className="encabezado">
        <button className="boton-secundario pedido-btn-chico" onClick={onCancelar}>
          ← Pedidos
        </button>
        <strong>{pedido ? `Editar pedido #${pedido.folio}` : 'Nuevo pedido'}</strong>
      </header>

      {error && <div className="banner-mensaje" onClick={() => setError(null)}>{error}</div>}

      <label className="pedido-etiqueta">Cliente</label>
      {cliente ? (
        <div className="pedido-cliente-elegido">
          <span>{cliente.nombre} · {cliente.telefono}</span>
          {!pedido && (
            <button className="boton-secundario pedido-btn-chico" onClick={() => setCliente(null)}>Cambiar</button>
          )}
        </div>
      ) : (
        <>
          <input
            className="buscador"
            placeholder="Buscar cliente por nombre o teléfono"
            value={busquedaCliente}
            onChange={(e) => buscarCliente(e.target.value)}
          />
          {resultadosCliente.map((c) => (
            <div
              key={c.id}
              className="resultado-cliente"
              onClick={() => {
                setCliente(c);
                setResultadosCliente([]);
                setBusquedaCliente('');
              }}
            >
              {c.nombre} · {c.telefono}
            </div>
          ))}
        </>
      )}

      <label className="pedido-etiqueta">Día de entrega</label>
      <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />

      <label className="pedido-etiqueta">Notas (opcional)</label>
      <input value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej. entregar antes de las 10" />

      <label className="pedido-etiqueta">Productos</label>
      <CapturaProducto
        catalogo={catalogo}
        proveedores={proveedores}
        ultimos={ultimos}
        onVarianteNueva={(v) => setCatalogo((prev) => [...prev, v])}
        onAgregar={(r) => setRenglones((prev) => [...prev, { ...r, clave: nuevaClave(), pesoReal: null }])}
      />

      {renglones.length > 0 && (
        <div className="pedido-tabla">
          <div className="pedido-fila pedido-fila-titulos">
            <span className="pf-producto">Producto</span>
            <span className="pf-cant">Cantidad</span>
            <span className="pf-unidad">Unidad</span>
            <span className="pf-precio">Precio/kg</span>
            <span className="pf-origen">Origen</span>
            <span className="pf-nota">Nota</span>
            <span className="pf-accion" />
          </div>
          {renglones.map((r) => {
            const sinStock = stockDe(r.varianteId) != null && !(stockDe(r.varianteId)! > 0);
            return (
              <div key={r.clave} className={`pedido-fila pedido-fila-renglon ${invalido(r) ? 'invalido' : ''}`}>
                <div className="pf-producto">
                  <strong>{r.producto}</strong>
                  <div className="detalle-pequenio">{r.marca}</div>
                </div>
                <input
                  className="pf-cant"
                  aria-label="Cantidad"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={r.cantidad}
                  onChange={(e) => cambiar(r.clave, { cantidad: e.target.value, pesoReal: null })}
                />
                <select
                  className="pf-unidad"
                  aria-label="Unidad"
                  value={r.unidad}
                  onChange={(e) => cambiar(r.clave, { unidad: e.target.value as UnidadPedido, pesoReal: null })}
                >
                  {(Object.keys(ETIQUETA_UNIDAD) as UnidadPedido[]).map((u) => (
                    <option key={u} value={u}>{ETIQUETA_UNIDAD[u]}</option>
                  ))}
                </select>
                <input
                  className="pf-precio"
                  aria-label="Precio por kg"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={r.precio}
                  onChange={(e) => cambiar(r.clave, { precio: e.target.value })}
                />
                <select
                  className="pf-origen"
                  aria-label="Origen (interno, no sale en la nota)"
                  value={r.proveedorId}
                  onChange={(e) => cambiar(r.clave, { proveedorId: e.target.value })}
                >
                  <option value="" disabled={sinStock}>Mi stock</option>
                  {proveedores.map((p) => (
                    <option key={p.id} value={p.id}>{p.nombre}</option>
                  ))}
                </select>
                <input
                  className="pf-nota"
                  aria-label="Nota"
                  maxLength={200}
                  placeholder="Nota (opcional)"
                  value={r.nota}
                  onChange={(e) => cambiar(r.clave, { nota: e.target.value })}
                />
                <button
                  className="boton-quitar pf-accion"
                  aria-label="Quitar producto"
                  onClick={() => setRenglones((prev) => prev.filter((x) => x.clave !== r.clave))}
                >
                  ✕
                </button>
                {invalido(r) && (
                  <div className="pedido-aviso-fila">Sin existencia: elige de qué proveedor lo vas a tomar.</div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <button className="boton-primario" onClick={guardar} disabled={guardando || renglones.some(invalido)}>
        {guardando ? 'Guardando...' : pedido ? 'Guardar cambios' : 'Guardar pedido'}
      </button>
    </div>
  );
}

interface CapturaProps {
  catalogo: VarianteCatalogoPedido[];
  proveedores: Proveedor[];
  ultimos: UltimosPrecios;
  onVarianteNueva: (v: VarianteCatalogoPedido) => void;
  onAgregar: (r: Omit<Renglon, 'clave' | 'pesoReal'>) => void;
}

/** Fila única para capturar un producto: buscador, cantidad, unidad, precio, origen y nota. */
function CapturaProducto({ catalogo, proveedores, ultimos, onVarianteNueva, onAgregar }: CapturaProps) {
  const [texto, setTexto] = useState('');
  const [elegido, setElegido] = useState<VarianteCatalogoPedido | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [indice, setIndice] = useState(0);
  const [cantidad, setCantidad] = useState('1');
  const [unidad, setUnidad] = useState<UnidadPedido>('caja');
  const [precio, setPrecio] = useState('');
  const [precioTocado, setPrecioTocado] = useState(false);
  const [proveedorId, setProveedorId] = useState('');
  const [nota, setNota] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [alta, setAlta] = useState<{ producto: string; marca: string; precio: string } | null>(null);
  const [guardandoAlta, setGuardandoAlta] = useState(false);
  const refCantidad = useRef<HTMLInputElement>(null);
  const refProducto = useRef<HTMLInputElement>(null);

  const ultimo = elegido ? ultimos[elegido.id] : undefined;

  // Si los últimos precios llegan tarde y el precio no se ha editado, se actualiza.
  useEffect(() => {
    if (elegido && !precioTocado) setPrecio(String(precioSugerido(elegido, ultimos)));
  }, [ultimos]); // eslint-disable-line react-hooks/exhaustive-deps

  const sinStock = elegido != null && !(Number(elegido.stockDisponible) > 0);

  const encontrados = texto.trim() && !elegido
    ? catalogo
        .filter((v) => coincideBusqueda(texto, [v.producto, v.marca, v.categoria]))
        .slice(0, 8)
    : [];
  // La última opción siempre es dar de alta lo escrito.
  const totalOpciones = encontrados.length + 1;

  function elegir(v: VarianteCatalogoPedido) {
    setElegido(v);
    setTexto(`${v.producto} ${v.marca}`);
    setPrecio(String(precioSugerido(v, ultimos)));
    setPrecioTocado(false);
    setProveedorId('');
    setAbierto(false);
    setAviso(null);
    setAlta(null);
    setTimeout(() => refCantidad.current?.focus(), 0);
  }

  async function guardarAlta() {
    if (!alta) return;
    if (!alta.producto.trim()) return setAviso('Escribe el nombre del producto.');
    if (!alta.marca.trim()) return setAviso('La marca es obligatoria.');
    if (!(Number(alta.precio) > 0)) return setAviso('Escribe el precio por kg.');
    setGuardandoAlta(true);
    try {
      const precioVenta = Math.round(Number(alta.precio) * 100) / 100;
      const v = await crearVarianteRapida(alta.producto.trim(), alta.marca.trim(), precioVenta);
      const nueva: VarianteCatalogoPedido = {
        id: v.id,
        producto: v.producto.nombre,
        marca: v.marca,
        categoria: null,
        precioVenta,
        stockDisponible: 0,
      };
      onVarianteNueva(nueva);
      elegir(nueva);
    } catch (err: any) {
      setAviso(
        err.status === 403
          ? 'No tienes permiso para dar de alta productos; pídeselo a un administrador.'
          : err.message || 'No se pudo dar de alta el producto.'
      );
    } finally {
      setGuardandoAlta(false);
    }
  }

  function abrirAlta() {
    setAlta({ producto: texto.trim(), marca: '', precio: '' });
    setAbierto(false);
    setAviso(null);
  }

  function agregar() {
    if (!elegido) return setAviso('Busca y elige un producto.');
    if (!(Number(cantidad) > 0)) return setAviso('Escribe la cantidad.');
    if (!(Number(precio) > 0)) return setAviso('Escribe el precio por kg.');
    if (sinStock && !proveedorId) return setAviso('Sin existencia: elige de qué proveedor lo vas a tomar.');
    onAgregar({
      varianteId: elegido.id,
      producto: elegido.producto,
      marca: elegido.marca,
      cantidad,
      unidad,
      precio,
      proveedorId,
      nota,
    });
    setTexto('');
    setElegido(null);
    setCantidad('1');
    setPrecio('');
    setPrecioTocado(false);
    setProveedorId('');
    setNota('');
    setAviso(null);
    refProducto.current?.focus();
  }

  function teclaProducto(e: React.KeyboardEvent) {
    if (e.key === 'Escape') return setAbierto(false);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setAbierto(true);
      setIndice((i) => (i + 1) % totalOpciones);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndice((i) => (i - 1 + totalOpciones) % totalOpciones);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (abierto && texto.trim() && !elegido) {
        if (indice < encontrados.length) elegir(encontrados[indice]);
        else abrirAlta();
      } else agregar();
    }
  }

  const enterAgrega = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      agregar();
    }
  };

  return (
    <div className="pedido-captura">
      <div className="pedido-fila pedido-fila-captura">
        <div className="pf-producto pedido-combo">
          <input
            ref={refProducto}
            className="buscador"
            placeholder="Buscar producto, marca o categoría"
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setElegido(null);
              setAbierto(true);
              setIndice(0);
              setAviso(null);
            }}
            onFocus={() => setAbierto(true)}
            onBlur={() => setTimeout(() => setAbierto(false), 150)}
            onKeyDown={teclaProducto}
          />
          {abierto && texto.trim() && !elegido && (
            <div className="pedido-opciones" role="listbox">
              {encontrados.map((v, i) => (
                <div
                  key={v.id}
                  role="option"
                  aria-selected={i === indice}
                  className={`pedido-opcion ${i === indice ? 'activa' : ''}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    elegir(v);
                  }}
                >
                  <span>{v.producto} <span className="detalle-pequenio">{v.marca}</span></span>
                  {Number(v.stockDisponible) > 0 ? (
                    <span className="pedido-existencia">{formatoKg(Number(v.stockDisponible))} kg</span>
                  ) : (
                    <span className="pedido-existencia sin">Sin existencia</span>
                  )}
                </div>
              ))}
              <div
                role="option"
                aria-selected={indice === encontrados.length}
                className={`pedido-opcion alta ${indice === encontrados.length ? 'activa' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  abrirAlta();
                }}
              >
                + Dar de alta «{texto.trim()}»
              </div>
            </div>
          )}
        </div>
        <input
          ref={refCantidad}
          className="pf-cant"
          aria-label="Cantidad"
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={cantidad}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setCantidad(e.target.value)}
          onKeyDown={enterAgrega}
        />
        <select className="pf-unidad" aria-label="Unidad" value={unidad} onChange={(e) => setUnidad(e.target.value as UnidadPedido)} onKeyDown={enterAgrega}>
          {(Object.keys(ETIQUETA_UNIDAD) as UnidadPedido[]).map((u) => (
            <option key={u} value={u}>{ETIQUETA_UNIDAD[u]}</option>
          ))}
        </select>
        <input
          className="pf-precio"
          aria-label="Precio por kg"
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          placeholder="Precio/kg"
          value={precio}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setPrecio(e.target.value);
            setPrecioTocado(true);
          }}
          onKeyDown={enterAgrega}
        />
        <select
          className="pf-origen"
          aria-label="Origen (interno, no sale en la nota)"
          value={proveedorId}
          onChange={(e) => setProveedorId(e.target.value)}
          onKeyDown={enterAgrega}
        >
          <option value="" disabled={sinStock}>Mi stock</option>
          {proveedores.map((p) => (
            <option key={p.id} value={p.id}>{p.nombre}</option>
          ))}
        </select>
        <input
          className="pf-nota"
          aria-label="Nota"
          maxLength={200}
          placeholder="Nota (opcional)"
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          onKeyDown={enterAgrega}
        />
        <button className="boton-primario pf-accion pedido-btn-agregar" onClick={agregar}>Agregar</button>
      </div>

      {sinStock && !proveedorId && (
        <div className="pedido-aviso-fila">Sin existencia: elige de qué proveedor lo vas a tomar.</div>
      )}

      {elegido && ultimo && (
        <div className="detalle-pequenio">
          Último precio a este cliente: {formatoMoneda(ultimo.precioUnitario)}/kg ({formatoFecha(new Date(ultimo.fecha))}) —
          precio de lista: {formatoMoneda(Number(elegido.precioVenta))}
        </div>
      )}

      {alta && (
        <div className="pedido-alta">
          <strong>Dar de alta un producto nuevo</strong>
          <div className="pedido-alta-campos">
            <input placeholder="Producto" value={alta.producto} onChange={(e) => setAlta({ ...alta, producto: e.target.value })} />
            <input placeholder="Marca" value={alta.marca} onChange={(e) => setAlta({ ...alta, marca: e.target.value })} />
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              placeholder="Precio por kg"
              value={alta.precio}
              onChange={(e) => setAlta({ ...alta, precio: e.target.value })}
            />
          </div>
          <div className="fila-gap-8">
            <button className="boton-primario flex-1" onClick={guardarAlta} disabled={guardandoAlta}>
              {guardandoAlta ? 'Guardando...' : 'Guardar'}
            </button>
            <button className="boton-secundario flex-1" onClick={() => setAlta(null)} disabled={guardandoAlta}>Cancelar</button>
          </div>
        </div>
      )}

      {aviso && <div className="pedido-aviso-fila">{aviso}</div>}
    </div>
  );
}
