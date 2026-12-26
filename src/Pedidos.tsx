import { useEffect, useRef, useState } from 'react';
import {
  actualizarPedido,
  cancelarPedido,
  obtenerPedido,
  obtenerPedidos,
  obtenerTodosLosPedidos,
  type Pedido,
  type PedidoItem,
  type PedidoPayload,
  type VarianteCatalogo,
} from './api';
import { formatoFecha, formatoKg, formatoMoneda, redondearKg } from './formato';
import { etiquetaCantidad, ordenarDiasParaLista, pesoInicial } from './pedidosPorDia';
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
  // Desde la ficha de Inicio: abre directo en un pedido.
  pedidoInicial?: Pedido | null;
}

const redondear2 = (n: number) => Math.round(n * 100) / 100;
const diaDe = (p: Pedido) => p.fechaEntrega.slice(0, 10);
const esAtrasado = (p: Pedido) => p.estado === 'pendiente' && diaDe(p) < hoyISO();

const ETIQUETA_ESTADO: Record<Pedido['estado'], string> = {
  pendiente: 'Pendiente',
  convertido: 'Convertido en venta',
  cancelado: 'Cancelado',
};

function textoOrigen(item: PedidoItem): string {
  return item.proveedorId ? item.proveedorNombre ?? 'Proveedor' : 'Mi stock';
}

export function Pedidos({ onCerrar, onConvertir, recargarClave, abrirNuevo, pedidoInicial }: Props) {
  const [dia, setDia] = useState(hoyISO());
  const [filtro, setFiltro] = useState<'todos' | 'pendientes' | 'dia'>('todos');
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const [vista, setVista] = useState<'lista' | 'formulario' | 'detalle'>(
    abrirNuevo ? 'formulario' : pedidoInicial ? 'detalle' : 'lista'
  );
  const [seleccionado, setSeleccionado] = useState<Pedido | null>(pedidoInicial ?? null);

  // Si se cambia de filtro antes de que responda el anterior, solo cuenta el ultimo.
  const ultimaCarga = useRef(0);

  async function cargar() {
    const carga = ++ultimaCarga.current;
    setCargando(true);
    try {
      const lista =
        filtro === 'todos'
          ? await obtenerTodosLosPedidos()
          : await obtenerPedidos(filtro === 'pendientes' ? { estado: 'pendiente' } : { fecha: dia });
      if (carga === ultimaCarga.current) setPedidos(lista);
    } catch (err: any) {
      if (carga !== ultimaCarga.current) return;
      setMensaje(err.message || 'No se pudieron cargar los pedidos.');
    } finally {
      if (carga === ultimaCarga.current) setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, [dia, filtro, recargarClave]);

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

      {filtro === 'dia' && (
        <div className="pedido-selector-dia">
          <button className="boton-secundario pedido-btn-chico" aria-label="Día anterior" onClick={() => setDia(sumarDiasISO(dia, -1))}>‹</button>
          <input type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
          <button className="boton-secundario pedido-btn-chico" aria-label="Día siguiente" onClick={() => setDia(sumarDiasISO(dia, 1))}>›</button>
        </div>
      )}
      <div className="pedido-filtros">
        <button className={`pedido-chip ${filtro === 'todos' ? 'activo' : ''}`} onClick={() => setFiltro('todos')}>
          Todos
        </button>
        <button className={`pedido-chip ${filtro === 'pendientes' ? 'activo' : ''}`} onClick={() => setFiltro('pendientes')}>
          Pendientes
        </button>
        <button
          className={`pedido-chip ${filtro === 'dia' && esHoy ? 'activo' : ''}`}
          onClick={() => {
            setFiltro('dia');
            setDia(hoyISO());
          }}
        >
          Hoy
        </button>
      </div>

      {cargando ? (
        <p className="sin-resultados">Cargando pedidos...</p>
      ) : pedidos.length === 0 ? (
        <p className="sin-resultados">{filtro === 'todos' ? 'Todavía no hay pedidos' : filtro === 'pendientes' ? 'No hay pedidos pendientes' : 'No hay pedidos para este día'}.</p>
      ) : (
        ordenarDiasParaLista(pedidos, hoyISO()).map((d) => (
          <section key={d.dia} className="pedido-dia">
            <h2 className={`pedido-dia-titulo${d.atrasado ? ' atrasado' : ''}`}>
              <span>{d.titulo}{d.atrasado && ' · Atrasado'}</span>
              <span>{d.pedidos.length} {d.pedidos.length === 1 ? 'pedido' : 'pedidos'}</span>
            </h2>
            {d.pedidos.map((p) => (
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
            ))}
          </section>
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
    Object.fromEntries(pedido.items.map((i) => [i.id, pesoInicial(i)]))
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
                  placeholder="Falta pesar"
                  value={pesos[i.id]}
                  onFocus={(e) => e.target.select()}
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
