import { Icono, type NombreIcono } from './iconos';
import { formatoMoneda, formatoKgStock, formatearDia, formatoFecha } from './formato';
import type {
  LlamadaHoy,
  ProspectoResumen,
  NotaAntigua,
  Pendiente,
  ClienteCartera,
  ClienteEnRiesgo,
  LoteAntiguo,
  Pedido,
} from './api';
import type { VentaPendiente } from './offline';
import { hoyISO, partesEnZona } from './zonaHoraria';
import { FichaPedidos } from './FichaPedidos';
import { agruparPendientesPorDia } from './pendientesPorDia';
import { totalesCartera } from './totalesCartera';
import { etiquetaMotivo } from './AdminAnaliticaVentas';

// Listas completas de cada ficha, para la vista previa.
// App.tsx ya las descarga para contarlas; aqui solo se muestran las primeras.
// cartera/criticos/riesgo en null = todavia cargando; *Error = fallo la carga.
export interface PreviasInicio {
  ventasOffline: VentaPendiente[];
  llamadas: LlamadaHoy[];
  prospectosHoy: ProspectoResumen[];
  notas: NotaAntigua[];
  pendientes: Pendiente[];
  cartera: ClienteCartera[] | null;
  carteraError: boolean;
  criticos: LoteAntiguo[] | null;
  criticosError: boolean;
  riesgo: ClienteEnRiesgo[] | null;
  riesgoError: boolean;
  pedidos: Pedido[] | null; // todos los pendientes de entregar
  pedidosError: boolean;
}

export const PREVIAS_VACIAS: PreviasInicio = {
  ventasOffline: [],
  llamadas: [],
  prospectosHoy: [],
  notas: [],
  pendientes: [],
  cartera: null,
  carteraError: false,
  criticos: null,
  criticosError: false,
  riesgo: null,
  riesgoError: false,
  pedidos: null,
  pedidosError: false,
};

interface FilaPrevia {
  clave: string;
  principal: string;
  secundario?: string;
  derecha?: string;
}

interface Ficha {
  clave: string;
  icono: NombreIcono;
  titulo: string;
  total: string | number;
  color: string;
  filas: FilaPrevia[];
  // Con esto se muestran TODAS las filas, agrupadas por dia y a todo lo ancho.
  dias?: { clave: string; titulo: string; vencido: boolean; filas: FilaPrevia[] }[];
  vacio: string; // texto cuando no hay nada
  cargando?: boolean;
  error?: boolean;
  onAbrir?: () => void; // sin esto la ficha es solo informativa
}

const FILAS_POR_FICHA = 3;

// Pantalla principal (landing) del POS: saludo, pedidos por dia, botones de accion y
// las fichas de seguimiento. A proposito NO muestra el historial de
// ventas -- ese vive en su propia pantalla ("Ventas").

// Que botones y fichas puede usar el usuario (lo decide App.tsx con puedeVer).
export interface PermisosInicio {
  pedidos: boolean;
  compra: boolean;
  pagoFactura: boolean;
  gastos: boolean;
  corte: boolean;
  inventario: boolean;
  cartera: boolean;
  notas: boolean;
  clientesEnRiesgo: boolean;
  antiguedadStock: boolean;
}

interface Props {
  nombreUsuario: string;
  previas: PreviasInicio;
  puede: PermisosInicio;
  onNuevaVenta: () => void;
  onNuevoPedido: () => void;
  onAbrirPedido: (p: Pedido) => void;
  onVerPedidos: () => void;
  onAgregarCompra: () => void;
  onPagarFactura: () => void;
  onAgregarGasto: () => void;
  onCorteCaja: () => void;
  onVerInventario: () => void;
  onVerCartera: () => void;
  onVerPendientes: () => void;
  onNuevoPendiente: () => void;
  onVerSinSincronizar: () => void;
  ventasPendientesCount: number;
  onVerLlamadasHoy: () => void;
  llamadasPendientesHoyCount: number;
  onVerNotasAntiguas: () => void;
  notasAntiguasCount: number;
  onVerClientesEnRiesgo: () => void;
  onVerAntiguedadStock: () => void;
  mensajeGlobal: string | null;
  onCerrarMensajeGlobal: () => void;
}

function saludo(hora: number) {
  if (hora < 12) return 'Buenos días';
  if (hora < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

function plural(n: number, singular: string, pluralTexto = `${singular}s`) {
  return `${n} ${n === 1 ? singular : pluralTexto}`;
}

function FilasDeFicha({ filas }: { filas: FilaPrevia[] }) {
  return (
    <>
      {filas.map((r) => (
        <span key={r.clave} className="inicio-ficha-fila">
          <span className="inicio-ficha-fila-texto">
            <span className="inicio-ficha-principal">{r.principal}</span>
            {r.secundario && <span className="inicio-ficha-secundario">{r.secundario}</span>}
          </span>
          {r.derecha && <span className="inicio-ficha-derecha">{r.derecha}</span>}
        </span>
      ))}
    </>
  );
}

export function Inicio(props: Props) {
  const ahora = new Date();
  const fechaTexto = formatearDia(ahora, { weekday: 'long', day: 'numeric', month: 'long' });
  const fecha = fechaTexto.charAt(0).toUpperCase() + fechaTexto.slice(1);
  const primerNombre = props.nombreUsuario.trim().split(/\s+/)[0] || props.nombreUsuario;

  const p = props.previas;
  const fichas: Ficha[] = [];

  fichas.push({
    clave: 'pendientes', icono: 'tarea', titulo: 'Pendientes', total: p.pendientes.length, color: '#5b6b9a',
    vacio: 'Todo al día',
    onAbrir: props.onVerPendientes,
    filas: [],
    dias: agruparPendientesPorDia(p.pendientes, hoyISO()).map((d) => ({
      clave: d.dia,
      titulo: d.vencido ? `${d.titulo} · Vencido` : d.titulo,
      vencido: d.vencido,
      filas: d.pendientes.map((t) => ({
        clave: t.id,
        principal: t.concepto,
        secundario: [t.cliente?.nombre, t.notas].filter(Boolean).join(' · ') || undefined,
      })),
    })),
  });

  if (props.puede.cartera) {
    // Solo saldos positivos: un saldo a favor no es deuda.
    const deudores = (p.cartera ?? []).filter((c) => Number(c.saldoTotal) > 0);
    fichas.push({
      clave: 'cartera', icono: 'cartera', titulo: 'Cartera por cobrar', total: formatoMoneda(totalesCartera(deudores).porCobrar), color: '#b45309',
      vacio: 'Sin saldos por cobrar',
      cargando: p.cartera === null && !p.carteraError,
      error: p.carteraError,
      onAbrir: props.onVerCartera,
      filas: [...deudores].sort((a, b) => Number(b.saldoTotal) - Number(a.saldoTotal)).map((c) => ({
        clave: c.id,
        principal: c.nombre,
        secundario: `${c.notasConSaldo} ${c.notasConSaldo === 1 ? 'nota' : 'notas'}`,
        derecha: formatoMoneda(Number(c.saldoTotal)),
      })),
    });
  }

  fichas.push({
    clave: 'llamadas', icono: 'telefono', titulo: 'Llamadas hoy', total: props.llamadasPendientesHoyCount, color: '#ab6f47',
    vacio: 'Sin llamadas pendientes',
    onAbrir: props.onVerLlamadasHoy,
    filas: [
      ...p.llamadas.filter((l) => !l.hecha).map((l) => ({ clave: `c-${l.id}`, principal: l.nombre, secundario: 'Cliente', derecha: l.telefono })),
      ...p.prospectosHoy.map((pr) => ({
        clave: `p-${pr.id}`,
        principal: pr.nombre,
        secundario: pr.motivoContacto ? `Prospecto · ${pr.motivoContacto}` : 'Prospecto',
        derecha: pr.telefono || undefined,
      })),
    ],
  });

  if (props.puede.notas)
    fichas.push({
      clave: 'notas', icono: 'calendario', titulo: 'Notas con más de 7 días', total: props.notasAntiguasCount, color: '#4f7a5f',
      vacio: 'Sin notas atrasadas',
      onAbrir: props.onVerNotasAntiguas,
      filas: [...p.notas].sort((a, b) => b.diasAntiguedad - a.diasAntiguedad).map((n) => ({
        clave: n.id,
        principal: n.clienteNombre,
        secundario: `Folio ${n.folio} · ${n.diasAntiguedad} días`,
        derecha: formatoMoneda(n.saldoPendiente),
      })),
    });

  // Dejaron de comprar o compran menos de lo normal para ellos. El servidor ya
  // los manda del más urgente al menos.
  if (props.puede.clientesEnRiesgo) {
    const riesgo = p.riesgo ?? [];
    fichas.push({
      clave: 'riesgo', icono: 'objetivo', titulo: 'Clientes en riesgo', total: riesgo.length, color: '#a3375f',
      vacio: 'Sin clientes en riesgo',
      cargando: p.riesgo === null && !p.riesgoError,
      error: p.riesgoError,
      onAbrir: props.onVerClientesEnRiesgo,
      filas: riesgo.map((c) => ({
        clave: c.id,
        principal: c.nombre,
        secundario: etiquetaMotivo(c.motivo),
        derecha: `Hace ${plural(c.diasSinComprar, 'día')}`, // de su última compra
      })),
    });
  }

  // Lotes con más de 15 días en stock (solo quien puede ver costos/antigüedad).
  if (props.puede.antiguedadStock) {
    const viejos = (p.criticos ?? []).filter((l) => l.critico);
    fichas.push({
      clave: 'critico', icono: 'inventario', titulo: 'Inventario crítico', total: viejos.length, color: '#b91c1c',
      vacio: 'Sin lotes con más de 15 días',
      cargando: p.criticos === null && !p.criticosError,
      error: p.criticosError,
      onAbrir: props.onVerAntiguedadStock,
      filas: [...viejos].sort((a, b) => b.diasEnStock - a.diasEnStock).map((l) => ({
        clave: l.id,
        principal: `${l.producto} · ${l.marca}`,
        secundario: `${l.proveedor} · entró el ${formatoFecha(l.fechaIngreso)}`,
        derecha: `${l.diasEnStock} días · ${formatoKgStock(l.cantidadDisponible)} kg`,
      })),
    });
  }

  const botones: { clave: string; icono: NombreIcono; titulo: string; onClick: () => void; principal?: boolean }[] = [
    { clave: 'venta', icono: 'ventas', titulo: 'Crear venta', onClick: props.onNuevaVenta, principal: true },
    ...(props.puede.pedidos ? [{ clave: 'pedido', icono: 'calendario' as NombreIcono, titulo: 'Crear pedido', onClick: props.onNuevoPedido }] : []),
    { clave: 'pendiente', icono: 'tarea', titulo: 'Nuevo pendiente', onClick: props.onNuevoPendiente },
    ...(props.puede.compra ? [{ clave: 'compra', icono: 'bolsa' as NombreIcono, titulo: 'Agregar compra', onClick: props.onAgregarCompra }] : []),
    ...(props.puede.pagoFactura ? [{ clave: 'pagoFactura', icono: 'tarjeta' as NombreIcono, titulo: 'Registrar pago a factura', onClick: props.onPagarFactura }] : []),
    ...(props.puede.gastos ? [{ clave: 'gasto', icono: 'recibo' as NombreIcono, titulo: 'Agregar gasto', onClick: props.onAgregarGasto }] : []),
    ...(props.puede.cartera ? [{ clave: 'cartera', icono: 'cartera' as NombreIcono, titulo: 'Cartera', onClick: props.onVerCartera }] : []),
    ...(props.puede.inventario ? [{ clave: 'inventario', icono: 'inventario' as NombreIcono, titulo: 'Inventario', onClick: props.onVerInventario }] : []),
    ...(props.puede.corte ? [{ clave: 'corte', icono: 'calculadora' as NombreIcono, titulo: 'Corte de caja', onClick: props.onCorteCaja }] : []),
  ];

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla contenido-760 inicio">
        <div className="inicio-encabezado">
          <div>
            <p className="inicio-fecha">{fecha}</p>
            <h2 className="m-0">{saludo(partesEnZona(ahora).hora)}, {primerNombre}</h2>
          </div>
        </div>

        {props.mensajeGlobal && (
          <div className="banner-mensaje" onClick={props.onCerrarMensajeGlobal}>
            {props.mensajeGlobal}
          </div>
        )}

        {props.puede.pedidos && (
          <FichaPedidos
            pedidos={p.pedidos}
            error={p.pedidosError}
            onAbrirPedido={props.onAbrirPedido}
            onVerTodos={props.onVerPedidos}
          />
        )}

        <div className="inicio-acciones">
          {botones.map((b) => (
            <button
              key={b.clave}
              type="button"
              className={`inicio-accion${b.principal ? ' inicio-accion-principal' : ''}`}
              onClick={b.onClick}
            >
              <span className="inicio-accion-icono"><Icono nombre={b.icono} size={26} /></span>
              <span className="inicio-accion-titulo">{b.titulo}</span>
            </button>
          ))}
        </div>

        {props.ventasPendientesCount > 0 && (
          <button type="button" className="inicio-aviso-sync" onClick={props.onVerSinSincronizar}>
            <span className="inicio-aviso-sync-icono"><Icono nombre="sinconexion" size={22} /></span>
            <span className="inicio-aviso-sync-texto">
              <strong>{plural(props.ventasPendientesCount, 'venta')} sin sincronizar</strong>
              <small>Guardadas en este equipo; aún no suben al servidor</small>
            </span>
            <span className="inicio-ficha-ver">Ver ›</span>
          </button>
        )}

        <section>
          <div className="inicio-fichas">
            {fichas.map((f) => {
              const visibles = f.filas.slice(0, FILAS_POR_FICHA);
              const restantes = f.filas.length - visibles.length;
              const contenido = (
                <>
                  <span className="inicio-ficha-cabecera">
                    <span className="inicio-ficha-icono"><Icono nombre={f.icono} size={22} /></span>
                    <span className="inicio-ficha-titulo">{f.titulo}</span>
                    <span className="inicio-ficha-total">{f.cargando || f.error ? '–' : f.total}</span>
                  </span>
                  {f.error ? (
                    <span className="inicio-todo-al-dia">No se pudo cargar</span>
                  ) : f.cargando ? (
                    <span className="inicio-todo-al-dia">Cargando…</span>
                  ) : f.dias && f.dias.length > 0 ? (
                    f.dias.map((d) => (
                      <span key={d.clave} className="inicio-ficha-dia">
                        <span className={`inicio-pedidos-dia${d.vencido ? ' atrasado' : ''}`}>
                          <span>{d.titulo}</span>
                          <span>{plural(d.filas.length, 'pendiente')}</span>
                        </span>
                        <FilasDeFicha filas={d.filas} />
                      </span>
                    ))
                  ) : visibles.length === 0 ? (
                    <span className="inicio-todo-al-dia">{f.vacio}</span>
                  ) : (
                    <span className="inicio-ficha-filas">
                      <FilasDeFicha filas={visibles} />
                    </span>
                  )}
                  <span className="inicio-ficha-pie">
                    {restantes > 0 ? `y ${restantes} más` : ''}
                    {f.onAbrir && <span className="inicio-ficha-ver">Ver todo ›</span>}
                  </span>
                </>
              );
              const estilo = { ['--color-ficha' as string]: f.color };
              return f.onAbrir ? (
                <button key={f.clave} type="button" className={`inicio-ficha${f.dias ? ' inicio-ficha-ancha' : ''}`} style={estilo} onClick={f.onAbrir}>
                  {contenido}
                </button>
              ) : (
                <div key={f.clave} className="inicio-ficha" style={estilo}>{contenido}</div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
