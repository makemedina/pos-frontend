import type { Pedido } from './api';
import { Icono } from './iconos';
import { agruparPedidosPorDia, etiquetaCantidad } from './pedidosPorDia';
import { hoyISO } from './zonaHoraria';

interface Props {
  // null = todavia cargando.
  pedidos: Pedido[] | null;
  error: boolean;
  onAbrirPedido: (p: Pedido) => void;
  onVerTodos: () => void;
}

// Ficha de arriba en Inicio: todos los pedidos pendientes, agrupados por dia
// de entrega. Tocar un pedido abre su detalle.
export function FichaPedidos({ pedidos, error, onAbrirPedido, onVerTodos }: Props) {
  const dias = agruparPedidosPorDia(pedidos ?? [], hoyISO());

  return (
    <section className="inicio-ficha inicio-pedidos" style={{ ['--color-ficha' as string]: '#7a5c9e' }}>
      <div className="inicio-ficha-cabecera">
        <span className="inicio-ficha-icono"><Icono nombre="calendario" size={22} /></span>
        <span className="inicio-ficha-titulo">Pedidos</span>
        <span className="inicio-ficha-total">{pedidos ? pedidos.length : '–'}</span>
      </div>

      {!pedidos ? (
        <span className="inicio-todo-al-dia">{error ? 'No se pudo cargar' : 'Cargando…'}</span>
      ) : dias.length === 0 ? (
        <span className="inicio-todo-al-dia">Sin pedidos pendientes</span>
      ) : (
        dias.map((d) => (
          <div key={d.dia}>
            <div className={`inicio-pedidos-dia${d.atrasado ? ' atrasado' : ''}`}>
              <span>{d.titulo}{d.atrasado && ' · Atrasado'}</span>
              <span>{d.pedidos.length} {d.pedidos.length === 1 ? 'pedido' : 'pedidos'}</span>
            </div>
            {d.pedidos.map((p) => (
              <button key={p.id} type="button" className="inicio-pedidos-fila" onClick={() => onAbrirPedido(p)}>
                <span className="inicio-ficha-fila-texto">
                  <span className="inicio-ficha-principal">{p.cliente.nombre}</span>
                  <span className="inicio-pedidos-productos">
                    {p.items.map((i) => `${etiquetaCantidad(i)} ${i.producto}`).join(' · ')}
                  </span>
                </span>
                <span className="inicio-ficha-derecha">#{p.folio} ›</span>
              </button>
            ))}
          </div>
        ))
      )}

      <button type="button" className="inicio-pedidos-ver" onClick={onVerTodos}>Ver todo ›</button>
    </section>
  );
}
