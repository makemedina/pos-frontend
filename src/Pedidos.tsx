import { useEffect, useState } from 'react';
import {
  actualizarPedido,
  cancelarPedido,
  obtenerPedido,
  obtenerPedidos,
  type Pedido,
  type PedidoItem,
  type PedidoPayload,
  type VarianteCatalogo,
} from './api';
import { formatoFecha, formatoKg, formatoMoneda, redondearKg } from './formato';
import { PedidoFormulario } from './PedidoFormulario';
import { hoyISO, sumarDiasISO } from './zonaHoraria';

interface Props {
  catalogo: VarianteCatalogo[];
  onCerrar: () => void;
  // Abre el cobro de la venta con los kilos reales del pedido (ver App.tsx).
  onConvertir: (pedido: Pedido) => void;
  // Cambia cuando una venta de pedido sale bien: se recarga la lista.
  recargarClave: number;
  // Abre directo el formulario de nuevo pedido (botón de Inicio).
  abrirNuevo?: boolean;
}

const redondear2 = (n: number) => Math.round(n * 100) / 100;
const diaDe = (p: Pedido) => p.fechaEntrega.slice(0, 10);
const esAtrasado = (p: Pedido) => p.estado === 'pendiente' && diaDe(p) < hoyISO();

const ETIQUETA_ESTADO: Record<Pedido['estado'], string> = {
  pendiente: 'Pendiente',
  convertido: 'Convertido en venta',
  cancelado: 'Cancelado',
};

/** "3 cajas", "1 pieza" o "12.50 kg aprox.". */
function etiquetaCantidad(item: PedidoItem): string {
  const n = Number(item.cantidad);
  if (item.unidad === 'kg') return `${formatoKg(n)} kg aprox.`;
  const nombre = item.unidad === 'caja' ? 'caja' : 'pieza';
  return `${formatoKg(n)} ${n === 1 ? nombre : nombre + 's'}`;
}

function textoOrigen(item: PedidoItem): string {
  return item.proveedorId ? item.proveedorNombre ?? 'Proveedor' : 'Mi stock';
}

export function Pedidos({ onCerrar, onConvertir, recargarClave, abrirNuevo }: Props) {
  const [dia, setDia] = useState(hoyISO());
  const [soloPendientes, setSoloPendientes] = useState(false);
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const [vista, setVista] = useState<'lista' | 'formulario' | 'detalle'>(abrirNuevo ? 'formulario' : 'lista');
  const [seleccionado, setSeleccionado] = useState<Pedido | null>(null);

  async function cargar() {
    setCargando(true);
    try {
      setPedidos(await obtenerPedidos(soloPendientes ? { estado: 'pendiente' } : { fecha: dia }));
    } catch (err: any) {
      setMensaje(err.message || 'No se pudieron cargar los pedidos.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, [dia, soloPendientes, recargarClave]);

  // Si se estaba viendo un pedido y acaba de convertirse, se refresca su detalle.
  useEffect(() => {
    if (seleccionado && recargarClave > 0) {
      obtenerPedido(seleccionado.id).then(setSeleccionado).catch(() => {});
    }
  }, [recargarClave]);

  if (vista === 'formulario') {
    return (
      <PedidoFormulario
        pedido={seleccionado}
        diaInicial={dia}
        onCancelar={() => setVista(seleccionado ? 'detalle' : 'lista')}
        onGuardado={(p) => {
          setMensaje(`Pedido #${p.folio} guardado.`);
          setSeleccionado(null);
          setVista('lista');
          cargar();
        }}
      />
    );
  }

  if (vista === 'detalle' && seleccionado) {
    return (
      <PedidoDetalle
        key={seleccionado.id}
        pedido={seleccionado}
        onActualizado={setSeleccionado}
        onEditar={() => setVista('formulario')}
        onConvertir={onConvertir}
        onVolver={() => {
          setSeleccionado(null);
          setVista('lista');
          cargar();
        }}
      />
    );
  }

  const esHoy = dia === hoyISO();

  return (
    <div className="pedido-pantalla">
      <header className="encabezado">
        <button className="boton-secundario pedido-btn-chico" onClick={onCerrar}>
          ← Inicio
        </button>
        <strong>Pedidos</strong>
      </header>

      {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

      <button
        className="boton-primario"
        onClick={() => {
          setSeleccionado(null);
          setVista('formulario');
        }}
      >
        + Nuevo pedido
      </button>

      <div className="pedido-selector-dia">
        {!soloPendientes && (
          <>
            <button className="boton-secundario pedido-btn-chico" aria-label="Día anterior" onClick={() => setDia(sumarDiasISO(dia, -1))}>‹</button>
            <input type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
            <button className="boton-secundario pedido-btn-chico" aria-label="Día siguiente" onClick={() => setDia(sumarDiasISO(dia, 1))}>›</button>
          </>
        )}
      </div>
      <div className="pedido-filtros">
        <button
          className={`pedido-chip ${!soloPendientes && esHoy ? 'activo' : ''}`}
          onClick={() => {
            setSoloPendientes(false);
            setDia(hoyISO());
          }}
        >
          Hoy
        </button>
        <button className={`pedido-chip ${soloPendientes ? 'activo' : ''}`} onClick={() => setSoloPendientes(true)}>
          Todos los pendientes
        </button>
      </div>
      <p className="t-tenue-13-m0">{soloPendientes ? 'Todos los pedidos pendientes' : formatoFecha(dia)}</p>

      {cargando ? (
        <p className="sin-resultados">Cargando pedidos...</p>
      ) : pedidos.length === 0 ? (
        <p className="sin-resultados">No hay pedidos {soloPendientes ? 'pendientes' : 'para este día'}.</p>
      ) : (
        pedidos.map((p) => (
          <div
            key={p.id}
            className="pedido-tarjeta"
            onClick={() => {
              setSeleccionado(p);
              setVista('detalle');
            }}
          >
            <div className="pedido-tarjeta-cabeza">
              <strong>#{p.folio} · {p.cliente.nombre}</strong>
              <span className={`pedido-estado ${p.estado}`}>{ETIQUETA_ESTADO[p.estado]}</span>
            </div>
            <div className="t-tenue-13">
              Entrega: {formatoFecha(diaDe(p))}
              {esAtrasado(p) && <span className="pedido-atrasado"> · Atrasado</span>}
            </div>
            <ul className="pedido-resumen">
              {p.items.map((i) => (
                <li key={i.id}>
                  {etiquetaCantidad(i)} · {i.producto} — {textoOrigen(i)}
                  {i.nota && <span className="pedido-nota-renglon"> · {i.nota}</span>}
                </li>
              ))}
            </ul>
            {p.pesosCompletos && <div className="pedido-total">Total: {formatoMoneda(Number(p.totalEstimado))}</div>}
          </div>
        ))
      )}
    </div>
  );
}

interface DetalleProps {
  pedido: Pedido;
  onActualizado: (p: Pedido) => void;
  onEditar: () => void;
  onConvertir: (pedido: Pedido) => void;
  onVolver: () => void;
}

function PedidoDetalle({ pedido, onActualizado, onEditar, onConvertir, onVolver }: DetalleProps) {
  const pendiente = pedido.estado === 'pendiente';
  const [pesos, setPesos] = useState<Record<string, string>>(() =>
    Object.fromEntries(pedido.items.map((i) => [i.id, i.pesoReal != null ? String(Number(i.pesoReal)) : '']))
  );
  const [precios, setPrecios] = useState<Record<string, string>>(() =>
    Object.fromEntries(pedido.items.map((i) => [i.id, String(Number(i.precioUnitario))]))
  );
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const kg = (i: PedidoItem) => redondearKg(Number(pesos[i.id]) || 0);
  const precio = (i: PedidoItem) => Number(precios[i.id]) || 0;
  const subtotal = (i: PedidoItem) => redondear2(kg(i) * precio(i));
  const total = redondear2(pedido.items.reduce((acc, i) => acc + subtotal(i), 0));
  const todosConPeso = pedido.items.length > 0 && pedido.items.every((i) => kg(i) > 0 && precio(i) > 0);

  function armarPayload(): PedidoPayload {
    return {
      clienteId: pedido.cliente.id,
      fechaEntrega: pedido.fechaEntrega.slice(0, 10),
      notas: pedido.notas ?? undefined,
      items: pedido.items.map((i) => ({
        varianteId: i.varianteId,
        cantidad: Number(i.cantidad),
        unidad: i.unidad,
        precioUnitario: precio(i),
        proveedorId: i.proveedorId,
        nota: i.nota,
        pesoReal: kg(i) > 0 ? kg(i) : null,
      })),
    };
  }

  function mensajeDeError(err: any): string {
    return err.code === 'PEDIDO_YA_RESUELTO' ? 'Este pedido ya se convirtió o canceló desde otro lado.' : err.message || 'No se pudo guardar el pedido.';
  }

  async function guardarPesos() {
    setOcupado(true);
    try {
      onActualizado(await actualizarPedido(pedido.id, armarPayload()));
      setMensaje('Pesos guardados.');
    } catch (err: any) {
      setMensaje(mensajeDeError(err));
    } finally {
      setOcupado(false);
    }
  }

  async function convertir() {
    if (!todosConPeso) return;
    setOcupado(true);
    try {
      // Primero se guardan los pesos; el cobro usa lo que quedo en el servidor.
      const guardado = await actualizarPedido(pedido.id, armarPayload());
      onActualizado(guardado);
      onConvertir(guardado);
    } catch (err: any) {
      setMensaje(mensajeDeError(err));
    } finally {
      setOcupado(false);
    }
  }

  async function cancelar() {
    if (!window.confirm(`¿Cancelar el pedido #${pedido.folio}?`)) return;
    setOcupado(true);
    try {
      await cancelarPedido(pedido.id);
      onVolver();
    } catch (err: any) {
      setMensaje(err.message || 'No se pudo cancelar el pedido.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="pedido-pantalla">
      <header className="encabezado">
        <button className="boton-secundario pedido-btn-chico" onClick={onVolver}>
          ← Pedidos
        </button>
        <strong>Pedido #{pedido.folio}</strong>
      </header>

      {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

      <div className="pedido-tarjeta sin-clic">
        <div className="pedido-tarjeta-cabeza">
          <strong>{pedido.cliente.nombre}</strong>
          <span className={`pedido-estado ${pedido.estado}`}>{ETIQUETA_ESTADO[pedido.estado]}</span>
        </div>
        <div className="t-tenue-13">{pedido.cliente.telefono}</div>
        <div className="t-tenue-13">
          Entrega: {formatoFecha(pedido.fechaEntrega.slice(0, 10))}
          {esAtrasado(pedido) && <span className="pedido-atrasado"> · Atrasado</span>}
        </div>
        {pedido.notas && <div className="t-tenue-13">Notas: {pedido.notas}</div>}
        {pedido.estado === 'convertido' && <div className="pedido-aviso-cobro">Este pedido ya es una venta.</div>}
      </div>

      {pedido.items.map((i) => (
        <div key={i.id} className="pedido-renglon">
          <div className="pedido-renglon-cabeza">
            <div>
              <strong>{i.producto}</strong>
              <div className="detalle-pequenio">{i.marca}</div>
            </div>
            <div className="pedido-pedido-cant">{etiquetaCantidad(i)}</div>
          </div>
          <div className="pedido-origen">Origen: {textoOrigen(i)}</div>
          {i.nota && <div className="pedido-nota-renglon">Nota: {i.nota}</div>}
          {pendiente ? (
            <div className="pedido-renglon-campos dos">
              <div>
                <span className="pedido-mini">Kg reales</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={pesos[i.id]}
                  onChange={(e) => setPesos((prev) => ({ ...prev, [i.id]: e.target.value }))}
                />
              </div>
              <div>
                <span className="pedido-mini">Precio por kg</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={precios[i.id]}
                  onChange={(e) => setPrecios((prev) => ({ ...prev, [i.id]: e.target.value }))}
                />
              </div>
            </div>
          ) : (
            <div className="t-tenue-13">
              {i.pesoReal != null ? `${formatoKg(Number(i.pesoReal))} kg` : 'Sin peso'} × {formatoMoneda(Number(i.precioUnitario))}/kg
            </div>
          )}
          {(pendiente ? kg(i) > 0 : i.pesoReal != null) && (
            <div className="pedido-total">
              Subtotal: {formatoMoneda(pendiente ? subtotal(i) : redondear2(Number(i.pesoReal) * Number(i.precioUnitario)))}
            </div>
          )}
        </div>
      ))}

      <div className="pedido-total grande">
        Total: {formatoMoneda(pendiente ? total : Number(pedido.totalEstimado))}
      </div>

      {pendiente && (
        <>
          {!todosConPeso && <p className="t-tenue-13-m0">Captura los kilos reales de todos los renglones para convertir en venta.</p>}
          <button className="boton-primario" onClick={convertir} disabled={!todosConPeso || ocupado}>
            Convertir en venta
          </button>
          <button className="boton-secundario" onClick={guardarPesos} disabled={ocupado}>
            Guardar pesos
          </button>
          <div className="fila-gap-8">
            <button className="boton-secundario flex-1" onClick={onEditar} disabled={ocupado}>Editar</button>
            <button className="boton-secundario flex-1 pedido-peligro" onClick={cancelar} disabled={ocupado}>
              Cancelar pedido
            </button>
          </div>
        </>
      )}
    </div>
  );
}
