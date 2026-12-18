import { Icono } from './iconos';
import { useEffect, useMemo, useState } from 'react';
import { formatoMoneda, formatoKg, formatoFecha, etiquetaMetodoPago, redondearKg } from './formato';
import { headerAuth, API_URL, obtenerPendientesDeHoy, actualizarPendiente, type Pendiente, ORIGENES_CLIENTE, obtenerHistorialVentas, type VentaHistorial, type FiltrosHistorial, fetchServidor, type UtilidadCliente } from './api';
import { FichaUtilidadPorCliente } from './FichaUtilidadPorCliente';
import { VentaDetalleModal } from './VentaDetalleModal';
import { exportarVariasHojas } from './exportarExcel';
import { intentarActivarNotificacionesAutomatico } from './push';

interface DiaResumen {
  fecha: string;
  facturacion: number;
  ventasCantidad: number;
  ticketMedio: number;
  ganancia: number;
  utilidadCobrada: number;
  kgVendidos: number;
  totalCobrado: number;
  gastos: number;
  utilidadNeta: number;
  utilidadNetaCobrada: number;
  porcentajeEfectivo: number;
}

interface GastoDetalle {
  id: string;
  fecha: string;
  concepto: string;
  monto: number;
  metodoPago: string;
  proveedor: string | null;
}

interface GastosCategoria {
  categoria: string;
  departamento: string;
  total: number;
  gastos: GastoDetalle[];
}

interface VentasOrigen {
  origen: string;
  totalVentas: number;
  utilidadBruta: number;
  ventasCantidad: number;
  clientesConCompra: number;
  clientesNuevos: number;
  clientesNuevosQueCompraron: number;
  clientes: Array<[string, number]>;
}

function etiquetaOrigen(origen: string) {
  if (origen === 'sin_dato') return 'Sin dato';
  return ORIGENES_CLIENTE.find((o) => o.valor === origen)?.etiqueta ?? origen;
}

interface PagoConUtilidad {
  pagoId: string;
  fecha: string;
  metodoPago: string;
  monto: number;
  utilidad: number;
  ventaId: string;
  folio: number;
  fechaVenta: string;
  cliente: string;
}

interface DashboardData {
  totalVentas: number;
  totalCobrado: number;
  utilidadBruta: number;
  utilidadCobrada: number;
  kgVendidos: number;
  totalGastos: number;
  gastosCantidad: number;
  gastosPorCategoria: GastosCategoria[];
  utilidadNeta: number;
  utilidadNetaCobrada: number;
  ventasCantidad: number;
  ticketMedio: number;
  porcentajeEfectivo: number;
  productosMasVendidos: Array<[string, number]>;
  productosMasVendidosPorValor: Array<[string, number]>;
  mejoresClientesPorValor: Array<[string, number]>;
  // Opcional: un backend anterior no lo manda; costo/utilidad según permisos.
  utilidadPorCliente?: UtilidadCliente[];
  detalleProductosPorValor: Record<string, Array<[string, number]>>;
  detalleClientesPorValor: Record<string, Array<[string, number]>>;
  detalleClientesPorVolumen: Record<string, Array<[string, number]>>;
  ventasPorVendedor: Array<[string, number]>;
  // Opcional: un backend anterior a este reporte no lo manda.
  ventasPorOrigen?: VentasOrigen[];
  // Utilidad por fecha de pago (opcional: backend anterior no la manda).
  utilidadPorPagos?: number;
  utilidadNetaPorPagos?: number;
  pagosConUtilidad?: PagoConUtilidad[];
  detallePorDia: DiaResumen[];
}

interface Props {
  esAdmin?: boolean;
  onCerrar: () => void;
}

type MetricaClave =
  | 'facturacion'
  | 'ventas'
  | 'ticketMedio'
  | 'ganancia'
  | 'utilidadCobrada'
  | 'kgVendidos'
  | 'totalCobrado'
  | 'gastos'
  | 'utilidadNeta'
  | 'utilidadNetaCobrada'
  | 'utilidadPorPagos'
  | 'utilidadNetaPorPagos'
  | 'medioDePago';

const METRICAS_INFO: Record<MetricaClave, { titulo: string; obtenerValor: (d: DiaResumen) => string }> = {
  facturacion: { titulo: 'Facturación por día', obtenerValor: (d) => formatoMoneda(d.facturacion) },
  ventas: { titulo: 'Ventas por día', obtenerValor: (d) => String(d.ventasCantidad) },
  ticketMedio: { titulo: 'Ticket medio por día', obtenerValor: (d) => formatoMoneda(d.ticketMedio) },
  ganancia: { titulo: 'Ganancia de lo vendido por día', obtenerValor: (d) => formatoMoneda(d.ganancia) },
  utilidadCobrada: { titulo: 'Utilidad cobrada por día', obtenerValor: (d) => formatoMoneda(d.utilidadCobrada) },
  kgVendidos: { titulo: 'Kg vendidos por día', obtenerValor: (d) => `${formatoKg(d.kgVendidos)} kg` },
  totalCobrado: { titulo: 'Total cobrado por día', obtenerValor: (d) => formatoMoneda(d.totalCobrado) },
  gastos: { titulo: 'Gastos por día', obtenerValor: (d) => formatoMoneda(d.gastos) },
  utilidadNeta: { titulo: 'Utilidad neta por día', obtenerValor: (d) => formatoMoneda(d.utilidadNeta) },
  utilidadNetaCobrada: { titulo: 'Utilidad neta cobrada por día', obtenerValor: (d) => formatoMoneda(d.utilidadNetaCobrada) },
  utilidadPorPagos: { titulo: 'Ganancia de lo cobrado por día', obtenerValor: () => '' },
  utilidadNetaPorPagos: { titulo: 'Utilidad neta de lo cobrado por día', obtenerValor: () => '' },
  medioDePago: { titulo: 'Medio de pago por día', obtenerValor: (d) => `${d.porcentajeEfectivo.toFixed(1)}% efectivo` },
};

function formatearFechaDia(fecha: string) {
  const texto = new Date(`${fecha}T00:00:00`).toLocaleDateString('es-MX', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function formatDateInput(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const ESPACIOS_POR_SECCION = 10;

// ---- Detallado de una tarjeta: las ventas (y/o gastos) que la forman ----

interface GastoDelPeriodo extends GastoDetalle {
  categoria: string;
}

const METRICAS_CON_GASTOS: MetricaClave[] = ['gastos', 'utilidadNeta', 'utilidadNetaCobrada', 'utilidadNetaPorPagos'];
// Estas se arman con los PAGOS del periodo (por fecha de pago), no con las ventas.
const METRICAS_POR_PAGOS: MetricaClave[] = ['utilidadPorPagos', 'utilidadNetaPorPagos'];

// La ganancia de cada nota viene calculada del servidor (cuentas.ts):
// la pantalla solo la muestra, para que el detalle cuadre con la tarjeta.
function utilidadDeVenta(v: VentaHistorial) {
  return v.utilidad ?? 0;
}

function utilidadCobradaDeVenta(v: VentaHistorial) {
  return v.utilidadCobrada ?? 0;
}

function cobradoDeVenta(v: VentaHistorial) {
  return v.total - v.saldoPendiente;
}

function proporcionCobrada(v: VentaHistorial) {
  return v.total > 0 ? cobradoDeVenta(v) / v.total : 0;
}

function kgDeVenta(v: VentaHistorial) {
  return v.items.reduce((acc, i) => acc + i.cantidad, 0);
}

function claveDiaLocal(fecha: string) {
  return formatDateInput(new Date(fecha));
}

function horaDe(fecha: string) {
  return new Date(fecha).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
}

// Lo que aporta UNA venta a la tarjeta abierta (en $ o en kg).
function valorDeVenta(metrica: MetricaClave, v: VentaHistorial) {
  switch (metrica) {
    case 'kgVendidos': return kgDeVenta(v);
    case 'ganancia':
    case 'utilidadNeta': return utilidadDeVenta(v);
    case 'utilidadCobrada':
    case 'utilidadNetaCobrada': return utilidadCobradaDeVenta(v);
    case 'totalCobrado': return cobradoDeVenta(v);
    default: return v.total;
  }
}

function coincideFiltro(v: VentaHistorial, f: { cliente?: string; producto?: string }) {
  if (f.cliente && v.cliente.nombre !== f.cliente) return false;
  if (f.producto && !v.items.some((i) => i.producto === f.producto)) return false;
  return true;
}

function importeProducto(v: VentaHistorial, producto: string) {
  return v.items.filter((i) => i.producto === producto).reduce((acc, i) => acc + i.cantidad * i.precioUnitario, 0);
}

function kgProducto(v: VentaHistorial, producto: string) {
  return v.items.filter((i) => i.producto === producto).reduce((acc, i) => acc + i.cantidad, 0);
}

// Kg de un producto por cliente, a partir del detalle cliente -> producto
// (volumen) que ya manda el backend.
function clientesPorVolumenDeProducto(d: DashboardData, producto: string): Array<[string, number]> {
  return Object.entries(d.detalleClientesPorVolumen)
    .flatMap(([cliente, lista]) => lista.filter(([p]) => p === producto).map(([, kg]) => [cliente, kg] as [string, number]))
    .sort((a, b) => b[1] - a[1]);
}

function formatoValor(metrica: MetricaClave, valor: number) {
  return metrica === 'kgVendidos' ? `${formatoKg(valor)} kg` : formatoMoneda(valor);
}

// Resumen de un dia del detallado, calculado con las mismas ventas y
// gastos que se listan debajo (asi siempre cuadra con lo que se ve).
function resumenDia(metrica: MetricaClave, ventas: VentaHistorial[], gastos: GastoDelPeriodo[], pagos: PagoConUtilidad[]) {
  const sumaVentas = ventas.reduce((acc, v) => acc + valorDeVenta(metrica, v), 0);
  const sumaGastos = gastos.reduce((acc, g) => acc + g.monto, 0);
  const sumaPagos = pagos.reduce((acc, p) => acc + p.utilidad, 0);
  switch (metrica) {
    case 'utilidadPorPagos': return formatoMoneda(sumaPagos);
    case 'utilidadNetaPorPagos': return formatoMoneda(sumaPagos - sumaGastos);
    case 'ventas': return `${ventas.length} venta${ventas.length === 1 ? '' : 's'}`;
    case 'ticketMedio': return formatoMoneda(ventas.length > 0 ? sumaVentas / ventas.length : 0);
    case 'gastos': return formatoMoneda(sumaGastos);
    case 'utilidadNeta':
    case 'utilidadNetaCobrada': return formatoMoneda(sumaVentas - sumaGastos);
    case 'medioDePago': {
      const efectivo = ventas.filter((v) => v.metodosPago.includes('efectivo')).length;
      return `${efectivo} de ${ventas.length} con efectivo`;
    }
    default: return formatoValor(metrica, sumaVentas);
  }
}

function valorTarjeta(metrica: MetricaClave, d: DashboardData) {
  switch (metrica) {
    case 'facturacion': return formatoMoneda(d.totalVentas);
    case 'ventas': return `${d.ventasCantidad} venta${d.ventasCantidad === 1 ? '' : 's'}`;
    case 'ticketMedio': return formatoMoneda(d.ticketMedio);
    case 'ganancia': return formatoMoneda(d.utilidadBruta);
    case 'utilidadCobrada': return formatoMoneda(d.utilidadCobrada);
    case 'kgVendidos': return `${formatoKg(d.kgVendidos)} kg`;
    case 'totalCobrado': return formatoMoneda(d.totalCobrado);
    case 'gastos': return formatoMoneda(d.totalGastos);
    case 'utilidadNeta': return formatoMoneda(d.utilidadNeta);
    case 'utilidadNetaCobrada': return formatoMoneda(d.utilidadNetaCobrada);
    case 'utilidadPorPagos': return formatoMoneda(d.utilidadPorPagos ?? 0);
    case 'utilidadNetaPorPagos': return formatoMoneda(d.utilidadNetaPorPagos ?? 0);
    case 'medioDePago': return `${d.porcentajeEfectivo.toFixed(1)}% efectivo`;
  }
}

export function AdminDashboard({ esAdmin, onCerrar }: Props) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState('dia');
  const [desde, setDesde] = useState(() => formatDateInput(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [hasta, setHasta] = useState(() => formatDateInput(new Date()));
  const [metricaExpandida, setMetricaExpandida] = useState<MetricaClave | null>(null);
  // Las ventas del periodo, para el detallado de cada tarjeta: se piden
  // la primera vez que se abre una y se tiran cuando cambia el filtro.
  const [ventasPeriodo, setVentasPeriodo] = useState<VentaHistorial[] | null>(null);
  const [cargandoVentas, setCargandoVentas] = useState(false);
  const [errorVentas, setErrorVentas] = useState<string | null>(null);
  const [ventaAbierta, setVentaAbierta] = useState<string | null>(null);
  // Notas detras de un renglon de "por cliente"/"por producto"/origen: si
  // es una sola se abre directo, si son varias se listan.
  const [notasFiltro, setNotasFiltro] = useState<{ titulo: string; cliente?: string; producto?: string; enKg?: boolean } | null>(null);
  // Detalle al hacer click en un producto de "Productos mas vendidos por
  // valor" (quien se lo compro) o en un cliente de "Mejores clientes por
  // valor" (que le compro) -- viene precalculado del backend, sin pedir
  // nada nuevo al servidor.
  const [detalleProducto, setDetalleProducto] = useState<string | null>(null);
  const [detalleCliente, setDetalleCliente] = useState<string | null>(null);
  // El detalle de un cliente se puede ver por valor ($) o por volumen
  // (kg) -- se reinicia a "valor" cada vez que se abre un cliente nuevo.
  const [detalleClientePestana, setDetalleClientePestana] = useState<'valor' | 'volumen'>('valor');
  // Igual para el detalle de un producto: por valor ($) o por volumen (kg),
  // segun de que lista se abrio.
  const [detalleProductoPestana, setDetalleProductoPestana] = useState<'valor' | 'volumen'>('valor');
  // Cada lista del dashboard (productos, clientes, vendedores) muestra
  // solo los primeros ESPACIOS_POR_SECCION por default, con un boton
  // "Mostrar todos" para desplegar el resto -- el backend ya manda la
  // lista completa ordenada, esto es solo un recorte visual.
  const [mostrarTodosProductosVolumen, setMostrarTodosProductosVolumen] = useState(false);
  const [mostrarTodosProductos, setMostrarTodosProductos] = useState(false);
  const [mostrarTodosClientes, setMostrarTodosClientes] = useState(false);
  const [mostrarTodosVendedores, setMostrarTodosVendedores] = useState(false);
  const [mostrarTodosGastos, setMostrarTodosGastos] = useState(false);
  // Detalle al hacer click en una categoria de la seccion Gastos: los
  // gastos individuales de esa categoria en el periodo.
  const [detalleGastos, setDetalleGastos] = useState<GastosCategoria | null>(null);
  const [detalleOrigen, setDetalleOrigen] = useState<VentasOrigen | null>(null);
  const [pendientesHoy, setPendientesHoy] = useState<Pendiente[]>([]);
  const [guardandoPendienteId, setGuardandoPendienteId] = useState<string | null>(null);

  const filtroLabel = useMemo(() => {
    switch (periodo) {
      case 'dia': return 'Hoy';
      case 'ayer': return 'Ayer';
      case 'semana': return 'Esta semana (lun-dom)';
      case 'semana_pasada': return 'Semana pasada (lun-dom)';
      case 'mes': return 'Mes actual';
      case 'anio': return 'Año actual';
      case 'rango': return `Rango ${desde || '—'} / ${hasta || '—'}`;
      default: return 'Periodo';
    }
  }, [periodo, desde, hasta]);

  // Se recarga automaticamente cada vez que cambia cualquier filtro --
  // ya no hace falta un boton de "Aplicar filtros".
  useEffect(() => {
    cargar({ periodo, desde, hasta });
    setVentasPeriodo(null);
    setErrorVentas(null);
    setMostrarTodosProductosVolumen(false);
    setMostrarTodosProductos(false);
    setMostrarTodosClientes(false);
    setMostrarTodosVendedores(false);
    setMostrarTodosGastos(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo, desde, hasta]);

  // Independiente del filtro de periodo de arriba -- "hoy" siempre es hoy.
  useEffect(() => {
    obtenerPendientesDeHoy()
      .then(setPendientesHoy)
      .catch(() => {});
  }, []);

  // Pide permiso de notificaciones al entrar aqui (sin que el usuario
  // tenga que ir a buscar el boton en Pendientes) -- si todavia no se ha
  // decidido, se lo vuelve a preguntar cada vez que entra al Dashboard.
  useEffect(() => {
    intentarActivarNotificacionesAutomatico();
  }, []);

  async function toggleHechoPendiente(p: Pendiente) {
    setPendientesHoy((prev) => prev.map((x) => (x.id === p.id ? { ...x, hecho: !p.hecho } : x)));
    setGuardandoPendienteId(p.id);
    try {
      await actualizarPendiente(p.id, { hecho: !p.hecho });
    } catch {
      obtenerPendientesDeHoy().then(setPendientesHoy).catch(() => {});
    } finally {
      setGuardandoPendienteId(null);
    }
  }

  useEffect(() => {
    if (!metricaExpandida || metricaExpandida === 'gastos' || METRICAS_POR_PAGOS.includes(metricaExpandida) || ventasPeriodo || cargandoVentas) return;
    cargarVentasPeriodo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metricaExpandida, ventasPeriodo]);

  async function cargarVentasPeriodo() {
    setCargandoVentas(true);
    setErrorVentas(null);
    try {
      const lista = await obtenerHistorialVentas({
        periodo: periodo as FiltrosHistorial['periodo'],
        desde: periodo === 'rango' ? desde : undefined,
        hasta: periodo === 'rango' ? hasta : undefined,
      });
      setVentasPeriodo(lista);
      return lista;
    } catch {
      setErrorVentas('No se pudieron cargar las ventas del periodo.');
      return null;
    } finally {
      setCargandoVentas(false);
    }
  }

  async function abrirNotasDe(filtro: { titulo: string; cliente?: string; producto?: string; enKg?: boolean }) {
    const lista = ventasPeriodo ?? (await cargarVentasPeriodo());
    if (lista) {
      const coinciden = lista.filter((v) => coincideFiltro(v, filtro));
      if (coinciden.length === 1) {
        setVentaAbierta(coinciden[0].id);
        return;
      }
    }
    setNotasFiltro(filtro);
  }

  async function cargar(filtro: { periodo: string; desde: string; hasta: string }) {
    try {
      const params = new URLSearchParams({ periodo: filtro.periodo });
      if (filtro.periodo === 'rango') {
        if (filtro.desde) params.set('desde', filtro.desde);
        if (filtro.hasta) params.set('hasta', filtro.hasta);
      }
      const res = await fetchServidor(`${API_URL}/dashboard?${params.toString()}`, { headers: headerAuth() });
      if (!res.ok) throw new Error('No se pudo cargar');
      setData(await res.json());
      setMensaje(null);
    } catch {
      setMensaje('No se pudo cargar el dashboard');
    }
  }

  async function exportar() {
    if (!data) return;
    try {
      await exportarVariasHojas(
        [
          {
            nombre: 'Resumen',
            filas: [
              {
                Periodo: filtroLabel,
                Facturación: data.totalVentas,
                Ventas: data.ventasCantidad,
                'Ticket medio': data.ticketMedio,
                'Kg vendidos': redondearKg(data.kgVendidos),
                'Ganancia de lo vendido': data.utilidadBruta,
                'Utilidad cobrada': data.utilidadCobrada,
                'Total cobrado': data.totalCobrado,
                'Total gastos': data.totalGastos,
                'Utilidad neta': data.utilidadNeta,
                'Utilidad neta cobrada': data.utilidadNetaCobrada,
                'Ganancia de lo cobrado (por fecha de pago)': data.utilidadPorPagos ?? '',
                'Utilidad neta de lo cobrado': data.utilidadNetaPorPagos ?? '',
                '% pagos en efectivo': data.porcentajeEfectivo,
              },
            ],
          },
          {
            nombre: 'Productos mas vendidos (valor)',
            filas: data.productosMasVendidosPorValor.map(([nombre, valor]) => ({
              Producto: nombre,
              Valor: valor,
            })),
          },
          {
            nombre: 'Mejores clientes (valor)',
            filas: data.mejoresClientesPorValor.map(([nombre, valor]) => ({
              Cliente: nombre,
              Valor: valor,
            })),
          },
          {
            nombre: 'Gastos',
            filas: data.gastosPorCategoria.flatMap((c) =>
              c.gastos.map((g) => ({
                Fecha: formatoFecha(g.fecha),
                Categoría: c.categoria,
                Departamento: c.departamento,
                Concepto: g.concepto,
                Proveedor: g.proveedor ?? '',
                'Método de pago': etiquetaMetodoPago(g.metodoPago),
                Monto: g.monto,
              }))
            ),
          },
          {
            nombre: 'Ventas por origen',
            filas: (data.ventasPorOrigen ?? []).map((o) => ({
              Origen: etiquetaOrigen(o.origen),
              Facturación: o.totalVentas,
              'Ganancia de lo vendido': o.utilidadBruta,
              Ventas: o.ventasCantidad,
              'Clientes que compraron': o.clientesConCompra,
              'Clientes nuevos': o.clientesNuevos,
              'Clientes nuevos que ya compraron': o.clientesNuevosQueCompraron,
            })),
          },
          {
            nombre: 'Ventas por vendedor',
            filas: data.ventasPorVendedor.map(([nombre, valor]) => ({
              Vendedor: nombre,
              Valor: valor,
            })),
          },
        ],
        'dashboard'
      );
    } catch {
      setMensaje('No hay datos para exportar.');
    }
  }

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla" style={{ width: '100%', maxWidth: 860, display: 'grid', gap: '1rem' }}>
        <div className="fila-entre-centro">
          <div>
            <h2 className="m-0">Dashboard</h2>
            <small style={{ color: 'var(--ios-secondary-label)' }}>{filtroLabel}</small>
          </div>
          <div className="fila-gap-8">
            <button onClick={exportar}><Icono nombre="tabla" size={16} /> Exportar Excel</button>
            <button onClick={onCerrar}>Cerrar</button>
          </div>
        </div>

        <div style={{ border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '0.75rem', borderRadius: 14, display: 'grid', gap: '0.75rem' }}>
          <div className="fila-gap-075-wrap">
            <label className="grid-gap-025">
              <span>Periodo</span>
              <select value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
                <option value="dia">Hoy</option>
                <option value="ayer">Ayer</option>
                <option value="antier">Antier</option>
                <option value="semana">Esta semana</option>
                <option value="semana_pasada">Semana pasada</option>
                <option value="hace_2_semanas">Hace 2 semanas</option>
                <option value="hace_3_semanas">Hace 3 semanas</option>
                <option value="mes">Este mes</option>
                <option value="anio">Este año</option>
                <option value="rango">Personalizado</option>
              </select>
            </label>

            {periodo === 'rango' && (
              <>
                <label className="grid-gap-025">
                  <span>Desde</span>
                  <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
                </label>
                <label className="grid-gap-025">
                  <span>Hasta</span>
                  <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
                </label>
              </>
            )}

          </div>
        </div>

        {mensaje && <div className="banner-mensaje">{mensaje}</div>}

        {pendientesHoy.length > 0 && (
          <div style={{ border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '1rem', borderRadius: 14, display: 'grid', gap: '0.5rem' }}>
            <h3 className="m-0"><Icono nombre="tarea" size={16} /> Pendientes de hoy</h3>
            {pendientesHoy.map((p) => (
              <label
                key={p.id}
                style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', opacity: p.hecho ? 0.6 : 1 }}
              >
                <input
                  type="checkbox"
                  checked={p.hecho}
                  disabled={guardandoPendienteId === p.id}
                  onChange={() => toggleHechoPendiente(p)}
                  style={{ marginTop: 3 }}
                />
                <span>
                  <span style={{ textDecoration: p.hecho ? 'line-through' : 'none' }}>{p.concepto}</span>
                  {p.cliente && <div className="t-tenue-13"><Icono nombre="clientes" size={16} /> {p.cliente.nombre}</div>}
                  {p.notas && <div className="t-tenue-13">{p.notas}</div>}
                </span>
              </label>
            ))}
          </div>
        )}

        {data && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
              <div
                className="tarjeta-click"
                onClick={() => setMetricaExpandida('facturacion')}
              >
                <strong>Facturación</strong>
                <div>{formatoMoneda(data.totalVentas)}</div>
              </div>
              <div
                className="tarjeta-click"
                onClick={() => setMetricaExpandida('ventas')}
              >
                <strong>Ventas</strong>
                <div>{data.ventasCantidad}</div>
              </div>
              <div
                className="tarjeta-click"
                onClick={() => setMetricaExpandida('ticketMedio')}
              >
                <strong>Ticket medio</strong>
                <div>{formatoMoneda(data.ticketMedio)}</div>
              </div>
              <div
                className="tarjeta-click"
                onClick={() => setMetricaExpandida('kgVendidos')}
              >
                <strong>Kg vendidos</strong>
                <div>{formatoKg(data.kgVendidos)} kg</div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
              <div
                className="tarjeta-click"
                onClick={() => setMetricaExpandida('ganancia')}
              >
                <strong>Ganancia de lo vendido</strong>
                <div>{formatoMoneda(data.utilidadBruta)}</div>
                <div className="t-tenue-12">Por fecha de venta, cobrado o no</div>
              </div>
              <div
                className="tarjeta-click"
                onClick={() => setMetricaExpandida('utilidadCobrada')}
              >
                <strong>Utilidad cobrada</strong>
                <div>{formatoMoneda(data.utilidadCobrada)}</div>
              </div>
              <div
                className="tarjeta-click"
                onClick={() => setMetricaExpandida('totalCobrado')}
              >
                <strong>Total cobrado</strong>
                <div>{formatoMoneda(data.totalCobrado)}</div>
              </div>
              <div
                className="tarjeta-click"
                onClick={() => setMetricaExpandida('utilidadNeta')}
              >
                <strong>Utilidad neta</strong>
                <div>{formatoMoneda(data.utilidadNeta)}</div>
              </div>
              <div
                className="tarjeta-click"
                onClick={() => setMetricaExpandida('utilidadNetaCobrada')}
              >
                <strong>Utilidad neta cobrada</strong>
                <div>{formatoMoneda(data.utilidadNetaCobrada)}</div>
              </div>
              <div
                className="tarjeta-click"
                onClick={() => setMetricaExpandida('medioDePago')}
              >
                <strong>Medio de pago</strong>
                <div>{data.porcentajeEfectivo.toFixed(1)}% efectivo</div>
                <div className="t-tenue-12">{(100 - data.porcentajeEfectivo).toFixed(1)}% transferencia</div>
              </div>
            </div>

            {data.utilidadPorPagos !== undefined && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                <div className="tarjeta-click" onClick={() => setMetricaExpandida('utilidadPorPagos')}>
                  <strong>Ganancia de lo cobrado</strong>
                  <div>{formatoMoneda(data.utilidadPorPagos)}</div>
                  <div className="t-tenue-12">Por fecha de pago, incluye notas viejas</div>
                </div>
                <div className="tarjeta-click" onClick={() => setMetricaExpandida('utilidadNetaPorPagos')}>
                  <strong>Utilidad neta de lo cobrado</strong>
                  <div>{formatoMoneda(data.utilidadNetaPorPagos ?? 0)}</div>
                  <div className="t-tenue-12">Menos gastos del periodo</div>
                </div>
              </div>
            )}

            <div className="secciones-dashboard" style={{ display: 'grid', gap: '1rem' }}>
              <div style={{ border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '1rem', borderRadius: 14 }}>
                <div
                  onClick={() => setMetricaExpandida('gastos')}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', cursor: 'pointer', marginBottom: 8 }}
                >
                  <h3 className="m-0">Gastos</h3>
                  <div className="t-der">
                    <strong style={{ color: 'var(--peligro)' }}>{formatoMoneda(data.totalGastos)}</strong>
                    <div className="t-tenue-12">
                      {data.gastosCantidad} gasto{data.gastosCantidad === 1 ? '' : 's'} · ver por día
                    </div>
                  </div>
                </div>
                <div className="grid-gap-05">
                  {data.gastosPorCategoria.length === 0 && <p className="t-tenue">Sin gastos en este periodo.</p>}
                  {(mostrarTodosGastos ? data.gastosPorCategoria : data.gastosPorCategoria.slice(0, ESPACIOS_POR_SECCION)).map((c) => (
                    <div
                      key={`${c.departamento}-${c.categoria}`}
                      onClick={() => setDetalleGastos(c)}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
                    >
                      <span>
                        {c.categoria}
                        <div className="t-tenue-12">
                          {c.departamento} · {data.totalGastos > 0 ? ((c.total / data.totalGastos) * 100).toFixed(1) : '0.0'}%
                        </div>
                      </span>
                      <strong>{formatoMoneda(c.total)}</strong>
                    </div>
                  ))}
                </div>
                {data.gastosPorCategoria.length > ESPACIOS_POR_SECCION && (
                  <button
                    className="boton-secundario"
                    onClick={() => setMostrarTodosGastos((v) => !v)}
                    style={{ width: '100%', marginTop: 8 }}
                  >
                    {mostrarTodosGastos ? 'Mostrar menos' : `Mostrar todos (${data.gastosPorCategoria.length})`}
                  </button>
                )}
              </div>

              <div style={{ border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '1rem', borderRadius: 14 }}>
                <h3>Productos más vendidos por volumen</h3>
                <div className="grid-gap-05">
                  {data.productosMasVendidos.length === 0 && <p className="t-tenue">Sin datos en este periodo.</p>}
                  {(mostrarTodosProductosVolumen ? data.productosMasVendidos : data.productosMasVendidos.slice(0, ESPACIOS_POR_SECCION)).map(([nombre, cantidad]) => (
                    <div
                      key={nombre}
                      onClick={() => {
                        setDetalleProducto(nombre);
                        setDetalleProductoPestana('volumen');
                      }}
                      style={{ display: 'flex', justifyContent: 'space-between', cursor: 'pointer' }}
                    >
                      <span>{nombre}</span>
                      <strong>{formatoKg(cantidad)} kg</strong>
                    </div>
                  ))}
                </div>
                {data.productosMasVendidos.length > ESPACIOS_POR_SECCION && (
                  <button
                    className="boton-secundario"
                    onClick={() => setMostrarTodosProductosVolumen((v) => !v)}
                    style={{ width: '100%', marginTop: 8 }}
                  >
                    {mostrarTodosProductosVolumen ? 'Mostrar menos' : `Mostrar todos (${data.productosMasVendidos.length})`}
                  </button>
                )}
              </div>

              <div style={{ border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '1rem', borderRadius: 14 }}>
                <h3>Productos más vendidos por valor</h3>
                <div className="grid-gap-05">
                  {data.productosMasVendidosPorValor.length === 0 && <p className="t-tenue">Sin datos en este periodo.</p>}
                  {(mostrarTodosProductos ? data.productosMasVendidosPorValor : data.productosMasVendidosPorValor.slice(0, ESPACIOS_POR_SECCION)).map(([nombre, valor]) => (
                    <div
                      key={nombre}
                      onClick={() => {
                        setDetalleProducto(nombre);
                        setDetalleProductoPestana('valor');
                      }}
                      style={{ display: 'flex', justifyContent: 'space-between', cursor: 'pointer' }}
                    >
                      <span>{nombre}</span>
                      <strong>{formatoMoneda(valor)}</strong>
                    </div>
                  ))}
                </div>
                {data.productosMasVendidosPorValor.length > ESPACIOS_POR_SECCION && (
                  <button
                    className="boton-secundario"
                    onClick={() => setMostrarTodosProductos((v) => !v)}
                    style={{ width: '100%', marginTop: 8 }}
                  >
                    {mostrarTodosProductos ? 'Mostrar menos' : `Mostrar todos (${data.productosMasVendidosPorValor.length})`}
                  </button>
                )}
              </div>

              <div style={{ border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '1rem', borderRadius: 14 }}>
                <h3>Mejores clientes por valor</h3>
                <div className="grid-gap-05">
                  {data.mejoresClientesPorValor.length === 0 && <p className="t-tenue">Sin datos en este periodo.</p>}
                  {(mostrarTodosClientes ? data.mejoresClientesPorValor : data.mejoresClientesPorValor.slice(0, ESPACIOS_POR_SECCION)).map(([nombre, valor]) => (
                    <div
                      key={nombre}
                      onClick={() => {
                        setDetalleCliente(nombre);
                        setDetalleClientePestana('valor');
                      }}
                      style={{ display: 'flex', justifyContent: 'space-between', cursor: 'pointer' }}
                    >
                      <span>{nombre}</span>
                      <strong>{formatoMoneda(valor)}</strong>
                    </div>
                  ))}
                </div>
                {data.mejoresClientesPorValor.length > ESPACIOS_POR_SECCION && (
                  <button
                    className="boton-secundario"
                    onClick={() => setMostrarTodosClientes((v) => !v)}
                    style={{ width: '100%', marginTop: 8 }}
                  >
                    {mostrarTodosClientes ? 'Mostrar menos' : `Mostrar todos (${data.mejoresClientesPorValor.length})`}
                  </button>
                )}
              </div>

              {data.utilidadPorCliente && (
                <FichaUtilidadPorCliente clientes={data.utilidadPorCliente} periodo={periodo} desde={desde} hasta={hasta} />
              )}

              {data.ventasPorOrigen && (
              <div style={{ border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '1rem', borderRadius: 14 }}>
                <h3 style={{ marginBottom: 4 }}>Ventas por origen del cliente</h3>
                <p style={{ fontSize: 12, color: 'var(--ios-secondary-label)', margin: '0 0 8px' }}>
                  Cómo llegaron los clientes que compraron. "Nuevos" son los dados de alta en este periodo.
                </p>
                <div className="grid-gap-05">
                  {data.ventasPorOrigen.length === 0 && <p className="t-tenue">Sin datos en este periodo.</p>}
                  {data.ventasPorOrigen.map((o) => (
                    <div
                      key={o.origen}
                      onClick={() => setDetalleOrigen(o)}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, cursor: 'pointer' }}
                    >
                      <span>
                        {etiquetaOrigen(o.origen)}
                        <div className="t-tenue-12">
                          {o.ventasCantidad} venta{o.ventasCantidad === 1 ? '' : 's'} · {o.clientesConCompra} cliente
                          {o.clientesConCompra === 1 ? '' : 's'}
                          {o.clientesNuevos > 0 &&
                            ` · ${o.clientesNuevos} nuevo${o.clientesNuevos === 1 ? '' : 's'} (${o.clientesNuevosQueCompraron} ya compr${o.clientesNuevosQueCompraron === 1 ? 'ó' : 'aron'})`}
                        </div>
                      </span>
                      <div className="t-der">
                        <strong>{formatoMoneda(o.totalVentas)}</strong>
                        <div className="t-tenue-12">
                          {data.totalVentas > 0 ? ((o.totalVentas / data.totalVentas) * 100).toFixed(1) : '0.0'}%
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              )}

              <div style={{ border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '1rem', borderRadius: 14 }}>
                <h3>Ventas por vendedor</h3>
                <div className="grid-gap-05">
                  {data.ventasPorVendedor.length === 0 && <p className="t-tenue">Sin datos en este periodo.</p>}
                  {(mostrarTodosVendedores ? data.ventasPorVendedor : data.ventasPorVendedor.slice(0, ESPACIOS_POR_SECCION)).map(([nombre, valor]) => (
                    <div key={nombre} className="fila-entre">
                      <span>{nombre}</span>
                      <strong>{formatoMoneda(valor)}</strong>
                    </div>
                  ))}
                </div>
                {data.ventasPorVendedor.length > ESPACIOS_POR_SECCION && (
                  <button
                    className="boton-secundario"
                    onClick={() => setMostrarTodosVendedores((v) => !v)}
                    style={{ width: '100%', marginTop: 8 }}
                  >
                    {mostrarTodosVendedores ? 'Mostrar menos' : `Mostrar todos (${data.ventasPorVendedor.length})`}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {metricaExpandida && data && (() => {
        const metrica = metricaExpandida;
        const usaPagos = METRICAS_POR_PAGOS.includes(metrica);
        const usaVentas = metrica !== 'gastos' && !usaPagos;
        const pagosPeriodo = usaPagos ? data.pagosConUtilidad ?? [] : [];
        const usaGastos = METRICAS_CON_GASTOS.includes(metrica);
        const gastosPeriodo: GastoDelPeriodo[] = usaGastos
          ? data.gastosPorCategoria.flatMap((c) => c.gastos.map((g) => ({ ...g, categoria: c.categoria })))
          : [];
        const ventas = usaVentas ? ventasPeriodo ?? [] : [];
        const dias = new Map<string, { ventas: VentaHistorial[]; gastos: GastoDelPeriodo[]; pagos: PagoConUtilidad[] }>();
        const diaDe = (clave: string) => {
          let dia = dias.get(clave);
          if (!dia) {
            dia = { ventas: [], gastos: [], pagos: [] };
            dias.set(clave, dia);
          }
          return dia;
        };
        ventas.forEach((v) => diaDe(claveDiaLocal(v.fecha)).ventas.push(v));
        gastosPeriodo.forEach((g) => diaDe(claveDiaLocal(g.fecha)).gastos.push(g));
        pagosPeriodo.forEach((p) => diaDe(claveDiaLocal(p.fecha)).pagos.push(p));
        const clavesDias = [...dias.keys()].sort((a, b) => b.localeCompare(a));
        dias.forEach((d) => {
          d.ventas.sort((a, b) => b.fecha.localeCompare(a.fecha));
          d.gastos.sort((a, b) => b.fecha.localeCompare(a.fecha));
        });
        const esperandoVentas = usaVentas && !ventasPeriodo;

        return (
          <div className="modal-fondo" onClick={() => setMetricaExpandida(null)}>
            <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '85vh', overflowY: 'auto' }}>
              <div className="modal-header">
                <p className="titulo">{METRICAS_INFO[metrica].titulo.replace(' por día', '')}</p>
                <button className="boton-cerrar" onClick={() => setMetricaExpandida(null)} aria-label="Cerrar">✕</button>
              </div>
              <div className="dash-detalle-total">
                <strong>{valorTarjeta(metrica, data)}</strong>
                <span className="t-tenue-12">
                  {filtroLabel}
                  {usaVentas && ventasPeriodo && ` · ${ventasPeriodo.length} venta${ventasPeriodo.length === 1 ? '' : 's'} · toca una para abrirla`}
                  {usaPagos && ` · ${pagosPeriodo.length} pago${pagosPeriodo.length === 1 ? '' : 's'} · toca uno para abrir su nota`}
                </span>
              </div>
              {usaPagos && (
                <p className="t-tenue-12" style={{ margin: '0 0 8px' }}>
                  Utilidad de los pagos recibidos en el periodo, de notas de cualquier fecha (también notas viejas). Un abono de hoy
                  cuenta hoy, aunque la venta sea de otro mes.
                  {metrica === 'utilidadNetaPorPagos' && ' Se le restan los gastos del periodo.'}
                </p>
              )}

              {esperandoVentas && cargandoVentas && <p className="t-tenue">Cargando ventas…</p>}
              {esperandoVentas && errorVentas && (
                <div className="grid-gap-05">
                  <p className="t-tenue">{errorVentas}</p>
                  <button className="boton-secundario" onClick={cargarVentasPeriodo}>Reintentar</button>
                </div>
              )}
              {!esperandoVentas && clavesDias.length === 0 && <p className="t-tenue">Sin datos en este periodo.</p>}

              {!esperandoVentas && clavesDias.map((clave) => {
                const dia = dias.get(clave)!;
                return (
                  <div key={clave} className="dash-detalle-dia">
                    <div className="dash-detalle-dia-titulo">
                      <span>{formatearFechaDia(clave)}</span>
                      <strong>{resumenDia(metrica, dia.ventas, dia.gastos, dia.pagos)}</strong>
                    </div>
                    {dia.ventas.map((v) => {
                      const parcial = (metrica === 'utilidadCobrada' || metrica === 'utilidadNetaCobrada' || metrica === 'totalCobrado') && v.saldoPendiente > 0;
                      return (
                        <button key={v.id} type="button" className="dash-detalle-fila" onClick={() => setVentaAbierta(v.id)}>
                          <span className="dash-detalle-fila-texto">
                            <span className="dash-detalle-fila-nombre">#{v.folio} · {v.cliente.nombre}</span>
                            <span className="t-tenue-12">
                              {horaDe(v.fecha)}
                              {v.metodosPago.length > 0 && ` · ${v.metodosPago.map(etiquetaMetodoPago).join(', ')}`}
                              {v.esCredito && v.saldoPendiente > 0 && ` · debe ${formatoMoneda(v.saldoPendiente)}`}
                              {parcial && metrica !== 'totalCobrado' && ` · cobrado ${(proporcionCobrada(v) * 100).toFixed(0)}%`}
                            </span>
                          </span>
                          <span className="dash-detalle-fila-valor">
                            <strong>{formatoValor(metrica, valorDeVenta(metrica, v))}</strong>
                            {metrica !== 'facturacion' && metrica !== 'ventas' && metrica !== 'ticketMedio' && metrica !== 'medioDePago' && (
                              <span className="t-tenue-12">de {formatoMoneda(v.total)}</span>
                            )}
                          </span>
                          <span className="dash-detalle-fila-flecha" aria-hidden>›</span>
                        </button>
                      );
                    })}
                    {dia.pagos.map((p) => (
                      <button key={p.pagoId} type="button" className="dash-detalle-fila" onClick={() => setVentaAbierta(p.ventaId)}>
                        <span className="dash-detalle-fila-texto">
                          <span className="dash-detalle-fila-nombre">#{p.folio} · {p.cliente}</span>
                          <span className="t-tenue-12">
                            {horaDe(p.fecha)} · {etiquetaMetodoPago(p.metodoPago)}
                            {claveDiaLocal(p.fechaVenta) !== clave && ` · nota del ${formatoFecha(p.fechaVenta)}`}
                          </span>
                        </span>
                        <span className="dash-detalle-fila-valor">
                          <strong>{formatoMoneda(p.utilidad)}</strong>
                          <span className="t-tenue-12">de {formatoMoneda(p.monto)} cobrado</span>
                        </span>
                        <span className="dash-detalle-fila-flecha" aria-hidden>›</span>
                      </button>
                    ))}
                    {dia.gastos.map((g) => (
                      <div key={g.id} className="dash-detalle-fila dash-detalle-fila-gasto">
                        <span className="dash-detalle-fila-texto">
                          <span className="dash-detalle-fila-nombre">{g.concepto}</span>
                          <span className="t-tenue-12">
                            Gasto · {g.categoria} · {etiquetaMetodoPago(g.metodoPago)}
                            {g.proveedor ? ` · ${g.proveedor}` : ''}
                          </span>
                        </span>
                        <span className="dash-detalle-fila-valor">
                          <strong style={{ color: 'var(--peligro)' }}>
                            {metrica === 'gastos' ? '' : '−'}{formatoMoneda(g.monto)}
                          </strong>
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {detalleGastos && (
        <div className="modal-fondo" onClick={() => setDetalleGastos(null)}>
          <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '80vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <p className="titulo">
                {detalleGastos.categoria} — {formatoMoneda(detalleGastos.total)}
              </p>
              <button className="boton-cerrar" onClick={() => setDetalleGastos(null)} aria-label="Cerrar">✕</button>
            </div>
            <div className="grid-gap-05">
              {detalleGastos.gastos.map((g) => (
                <div key={g.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, borderBottom: '1px solid var(--ios-separator)', paddingBottom: 6 }}>
                  <span>
                    {g.concepto}
                    <div className="t-tenue-12">
                      {formatoFecha(g.fecha)} · {etiquetaMetodoPago(g.metodoPago)}
                      {g.proveedor ? ` · ${g.proveedor}` : ''}
                    </div>
                  </span>
                  <strong>{formatoMoneda(g.monto)}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {detalleOrigen && (
        <div className="modal-fondo" onClick={() => setDetalleOrigen(null)}>
          <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '80vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <p className="titulo">
                {etiquetaOrigen(detalleOrigen.origen)} — {formatoMoneda(detalleOrigen.totalVentas)}
              </p>
              <button className="boton-cerrar" onClick={() => setDetalleOrigen(null)} aria-label="Cerrar">✕</button>
            </div>
            <div style={{ fontSize: 13, color: 'var(--ios-secondary-label)', marginBottom: 8 }}>
              Ganancia de lo vendido: {formatoMoneda(detalleOrigen.utilidadBruta)} · Clientes nuevos en el periodo:{' '}
              {detalleOrigen.clientesNuevos} ({detalleOrigen.clientesNuevosQueCompraron} ya compraron)
            </div>
            {detalleOrigen.clientes.length === 0 ? (
              <p className="t-tenue">Ningún cliente de este origen compró en el periodo.</p>
            ) : (
              <div className="grid-gap-05">
                {detalleOrigen.clientes.map(([cliente, valor]) => (
                  <button
                    key={cliente}
                    type="button"
                    className="dash-detalle-fila"
                    onClick={() => abrirNotasDe({ titulo: `Notas de ${cliente}`, cliente })}
                  >
                    <span className="dash-detalle-fila-texto"><span className="dash-detalle-fila-nombre">{cliente}</span></span>
                    <strong>{formatoMoneda(valor)}</strong>
                    <span className="dash-detalle-fila-flecha" aria-hidden>›</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {detalleProducto && data && (() => {
        const filas = detalleProductoPestana === 'valor'
          ? data.detalleProductosPorValor[detalleProducto] ?? []
          : clientesPorVolumenDeProducto(data, detalleProducto);
        const enKg = detalleProductoPestana === 'volumen';
        return (
          <div className="modal-fondo" onClick={() => setDetalleProducto(null)}>
            <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '80vh', overflowY: 'auto' }}>
              <div className="modal-header">
                <p className="titulo">{detalleProducto} — por cliente</p>
                <button className="boton-cerrar" onClick={() => setDetalleProducto(null)} aria-label="Cerrar">✕</button>
              </div>

              <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--ios-separator)', marginBottom: 8 }}>
                {(['valor', 'volumen'] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => setDetalleProductoPestana(p)}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: '8px 4px',
                      borderRadius: 0,
                      borderBottom: detalleProductoPestana === p ? '2px solid var(--acento)' : '2px solid transparent',
                      fontWeight: detalleProductoPestana === p ? 700 : 400,
                      color: detalleProductoPestana === p ? 'var(--acento)' : 'var(--texto-fuerte)',
                    }}
                  >
                    {p === 'valor' ? 'Por valor' : 'Por volumen'}
                  </button>
                ))}
              </div>

              {filas.length === 0 ? (
                <p className="t-tenue">Sin datos en este periodo.</p>
              ) : (
                <div className="grid-gap-05">
                  {filas.map(([cliente, valor]) => (
                    <button
                      key={cliente}
                      type="button"
                      className="dash-detalle-fila"
                      onClick={() => abrirNotasDe({ titulo: `${detalleProducto} — ${cliente}`, cliente, producto: detalleProducto, enKg })}
                    >
                      <span className="dash-detalle-fila-texto"><span className="dash-detalle-fila-nombre">{cliente}</span></span>
                      <strong>{enKg ? `${formatoKg(valor)} kg` : formatoMoneda(valor)}</strong>
                      <span className="dash-detalle-fila-flecha" aria-hidden>›</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {detalleCliente && data && (
        <div className="modal-fondo" onClick={() => setDetalleCliente(null)}>
          <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '80vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <p className="titulo">{detalleCliente} — por producto</p>
              <button className="boton-cerrar" onClick={() => setDetalleCliente(null)} aria-label="Cerrar">✕</button>
            </div>

            <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--ios-separator)', marginBottom: 8 }}>
              {(['valor', 'volumen'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setDetalleClientePestana(p)}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: '8px 4px',
                    borderRadius: 0,
                    borderBottom: detalleClientePestana === p ? '2px solid var(--acento)' : '2px solid transparent',
                    fontWeight: detalleClientePestana === p ? 700 : 400,
                    color: detalleClientePestana === p ? 'var(--acento)' : 'var(--texto-fuerte)',
                  }}
                >
                  {p === 'valor' ? 'Por valor' : 'Por volumen'}
                </button>
              ))}
            </div>

            {detalleClientePestana === 'valor' ? (
              (data.detalleClientesPorValor[detalleCliente] ?? []).length === 0 ? (
                <p className="t-tenue">Sin datos en este periodo.</p>
              ) : (
                <div className="grid-gap-05">
                  {data.detalleClientesPorValor[detalleCliente].map(([producto, valor]) => (
                    <button
                      key={producto}
                      type="button"
                      className="dash-detalle-fila"
                      onClick={() => abrirNotasDe({ titulo: `${detalleCliente} — ${producto}`, cliente: detalleCliente, producto })}
                    >
                      <span className="dash-detalle-fila-texto"><span className="dash-detalle-fila-nombre">{producto}</span></span>
                      <strong>{formatoMoneda(valor)}</strong>
                      <span className="dash-detalle-fila-flecha" aria-hidden>›</span>
                    </button>
                  ))}
                </div>
              )
            ) : (data.detalleClientesPorVolumen[detalleCliente] ?? []).length === 0 ? (
              <p className="t-tenue">Sin datos en este periodo.</p>
            ) : (
              <div className="grid-gap-05">
                {data.detalleClientesPorVolumen[detalleCliente].map(([producto, cantidad]) => (
                  <button
                    key={producto}
                    type="button"
                    className="dash-detalle-fila"
                    onClick={() => abrirNotasDe({ titulo: `${detalleCliente} — ${producto}`, cliente: detalleCliente, producto, enKg: true })}
                  >
                    <span className="dash-detalle-fila-texto"><span className="dash-detalle-fila-nombre">{producto}</span></span>
                    <strong>{formatoKg(cantidad)} kg</strong>
                    <span className="dash-detalle-fila-flecha" aria-hidden>›</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {notasFiltro && (() => {
        const coinciden = (ventasPeriodo ?? []).filter((v) => coincideFiltro(v, notasFiltro));
        return (
          <div className="modal-fondo" onClick={() => setNotasFiltro(null)}>
            <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '85vh', overflowY: 'auto' }}>
              <div className="modal-header">
                <p className="titulo">{notasFiltro.titulo}</p>
                <button className="boton-cerrar" onClick={() => setNotasFiltro(null)} aria-label="Cerrar">✕</button>
              </div>
              {!ventasPeriodo && cargandoVentas && <p className="t-tenue">Cargando notas…</p>}
              {!ventasPeriodo && errorVentas && (
                <div className="grid-gap-05">
                  <p className="t-tenue">{errorVentas}</p>
                  <button className="boton-secundario" onClick={cargarVentasPeriodo}>Reintentar</button>
                </div>
              )}
              {ventasPeriodo && coinciden.length === 0 && <p className="t-tenue">No se encontraron notas en este periodo.</p>}
              {ventasPeriodo && coinciden.length > 0 && (
                <span className="t-tenue-12" style={{ marginBottom: 4 }}>
                  {coinciden.length} notas · toca una para abrirla
                </span>
              )}
              {coinciden.map((v) => (
                <button key={v.id} type="button" className="dash-detalle-fila" onClick={() => setVentaAbierta(v.id)}>
                  <span className="dash-detalle-fila-texto">
                    <span className="dash-detalle-fila-nombre">#{v.folio} · {v.cliente.nombre}</span>
                    <span className="t-tenue-12">
                      {formatearFechaDia(claveDiaLocal(v.fecha))} · {horaDe(v.fecha)}
                      {v.metodosPago.length > 0 && ` · ${v.metodosPago.map(etiquetaMetodoPago).join(', ')}`}
                    </span>
                  </span>
                  <span className="dash-detalle-fila-valor">
                    <strong>
                      {notasFiltro.producto && notasFiltro.enKg
                        ? `${formatoKg(kgProducto(v, notasFiltro.producto))} kg`
                        : formatoMoneda(notasFiltro.producto ? importeProducto(v, notasFiltro.producto) : v.total)}
                    </strong>
                    {notasFiltro.producto && (
                      <span className="t-tenue-12">
                        {notasFiltro.enKg ? formatoMoneda(importeProducto(v, notasFiltro.producto)) + ' · ' : ''}de {formatoMoneda(v.total)}
                      </span>
                    )}
                  </span>
                  <span className="dash-detalle-fila-flecha" aria-hidden>›</span>
                </button>
              ))}
            </div>
          </div>
        );
      })()}

      {ventaAbierta && (
        <VentaDetalleModal
          ventaId={ventaAbierta}
          esAdmin={esAdmin}
          onCerrar={() => setVentaAbierta(null)}
          onCancelada={() => {
            cargar({ periodo, desde, hasta });
            cargarVentasPeriodo();
          }}
        />
      )}
    </div>
  );
}
