import { useEffect, useState } from 'react';
import {
  actualizarPedido,
  buscarClientes,
  crearPedido,
  obtenerProveedoresTodos,
  type Cliente,
  type Pedido,
  type PedidoPayload,
  type Proveedor,
  type UnidadPedido,
  type VarianteCatalogo,
} from './api';
import { coincideBusqueda } from './busqueda';
import { redondearKg } from './formato';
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
}

interface Props {
  pedido?: Pedido | null;
  catalogo: VarianteCatalogo[];
  diaInicial: string;
  onGuardado: (pedido: Pedido) => void;
  onCancelar: () => void;
}

let contadorClaves = 0;
const nuevaClave = () => `r${++contadorClaves}`;

/** Alta y edicion de un pedido (cliente, dia, notas y renglones con su origen). */
export function PedidoFormulario({ pedido, catalogo, diaInicial, onGuardado, onCancelar }: Props) {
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
    }))
  );
  const [busquedaProducto, setBusquedaProducto] = useState('');
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    obtenerProveedoresTodos()
      .then(setProveedores)
      .catch(() => setError('No se pudieron cargar los proveedores; solo podrás elegir "Mi stock".'));
  }, []);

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

  const productosEncontrados = busquedaProducto.trim()
    ? catalogo
        .filter((v) => coincideBusqueda(busquedaProducto, [v.producto, v.marca, v.categoria], [v.precioVenta]))
        .slice(0, 8)
    : [];

  function agregarProducto(v: VarianteCatalogo) {
    setRenglones((prev) => [
      ...prev,
      {
        clave: nuevaClave(),
        varianteId: v.id,
        producto: v.producto,
        marca: v.marca,
        cantidad: '1',
        unidad: 'caja',
        precio: String(Number(v.precioVenta)),
        proveedorId: '',
        pesoReal: null,
      },
    ]);
    setBusquedaProducto('');
  }

  function cambiar(clave: string, cambios: Partial<Renglon>) {
    setRenglones((prev) => prev.map((r) => (r.clave === clave ? { ...r, ...cambios } : r)));
  }

  async function guardar() {
    if (!cliente) return setError('Elige el cliente.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return setError('Elige el día de entrega.');
    if (renglones.length === 0) return setError('Agrega al menos un producto.');
    for (const r of renglones) {
      if (!(Number(r.cantidad) > 0)) return setError(`Escribe la cantidad de ${r.producto}.`);
      if (!(Number(r.precio) > 0)) return setError(`Escribe el precio por kg de ${r.producto}.`);
    }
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
    <div className="pedido-pantalla">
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
      <input
        className="buscador"
        placeholder="Buscar producto, marca o precio"
        value={busquedaProducto}
        onChange={(e) => setBusquedaProducto(e.target.value)}
      />
      {productosEncontrados.length > 0 && (
        <div className="lista-productos">
          {productosEncontrados.map((v) => (
            <div key={v.id} className="fila-producto" onClick={() => agregarProducto(v)}>
              <div>
                <strong>{v.producto}</strong>
                <div className="detalle-pequenio">{v.marca}</div>
              </div>
            </div>
          ))}
        </div>
      )}
      {busquedaProducto.trim() && productosEncontrados.length === 0 && (
        <p className="sin-resultados">No hay productos que coincidan.</p>
      )}

      {renglones.map((r) => (
        <div key={r.clave} className="pedido-renglon">
          <div className="pedido-renglon-cabeza">
            <div>
              <strong>{r.producto}</strong>
              <div className="detalle-pequenio">{r.marca}</div>
            </div>
            <button
              className="boton-quitar"
              aria-label="Quitar producto"
              onClick={() => setRenglones((prev) => prev.filter((x) => x.clave !== r.clave))}
            >
              ✕
            </button>
          </div>
          <div className="pedido-renglon-campos">
            <div>
              <span className="pedido-mini">Cantidad</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={r.cantidad}
                onChange={(e) => cambiar(r.clave, { cantidad: e.target.value })}
              />
            </div>
            <div>
              <span className="pedido-mini">Unidad</span>
              <select value={r.unidad} onChange={(e) => cambiar(r.clave, { unidad: e.target.value as UnidadPedido })}>
                <option value="caja">Cajas</option>
                <option value="pieza">Piezas</option>
                <option value="kg">Kg</option>
              </select>
            </div>
            <div>
              <span className="pedido-mini">Precio por kg</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={r.precio}
                onChange={(e) => cambiar(r.clave, { precio: e.target.value })}
              />
            </div>
          </div>
          <span className="pedido-mini">Origen (solo interno, no sale en la nota)</span>
          <select value={r.proveedorId} onChange={(e) => cambiar(r.clave, { proveedorId: e.target.value })}>
            <option value="">Mi stock</option>
            {proveedores.map((p) => (
              <option key={p.id} value={p.id}>{p.nombre}</option>
            ))}
          </select>
        </div>
      ))}

      <button className="boton-primario" onClick={guardar} disabled={guardando}>
        {guardando ? 'Guardando...' : pedido ? 'Guardar cambios' : 'Guardar pedido'}
      </button>
    </div>
  );
}
