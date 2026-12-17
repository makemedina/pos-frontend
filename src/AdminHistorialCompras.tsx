import { coincideBusqueda } from './busqueda';
import { Icono } from './iconos';
import { useEffect, useMemo, useState } from 'react';
import { formatoMoneda, formatoFecha, formatoFechaHora, etiquetaMetodoPago, formatoKg, redondearKg } from './formato';
import {
  obtenerHistorialCompras,
  buscarProveedores,
  buscarProductos,
  type CompraHistorial,
  type Proveedor,
  type Producto,
} from './api';
import { exportarAExcel, numeroSemana } from './exportarExcel';
import { CompraDetalleModal } from './CompraDetalleModal';

interface Props {
  onCerrar: () => void;
  // Si viene, el historial queda fijo a este proveedor (se abre desde
  // Proveedores al dar click en uno): sin filtro de proveedor y con todo
  // su historial por default.
  proveedor?: Proveedor;
}

type Periodo =
  | 'todos'
  | 'dia'
  | 'ayer'
  | 'antier'
  | 'semana'
  | 'semana_pasada'
  | 'hace_2_semanas'
  | 'hace_3_semanas'
  | 'mes'
  | 'anio'
  | 'rango';

function formatDateInput(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

type Orden = 'fecha_desc' | 'fecha_asc' | 'total_desc' | 'total_asc' | 'saldo_desc';

const ORDENADORES: Record<Orden, (a: CompraHistorial, b: CompraHistorial) => number> = {
  fecha_desc: (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime(),
  fecha_asc: (a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime(),
  total_desc: (a, b) => b.total - a.total,
  total_asc: (a, b) => a.total - b.total,
  saldo_desc: (a, b) => b.saldoPendiente - a.saldoPendiente,
};

const CARD = { border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '0.75rem', borderRadius: 14 };

export function AdminHistorialCompras({ onCerrar, proveedor }: Props) {
  const [periodo, setPeriodo] = useState<Periodo>(proveedor ? 'todos' : 'mes');
  const [orden, setOrden] = useState<Orden>('fecha_desc');
  const [desde, setDesde] = useState(() => formatDateInput(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [hasta, setHasta] = useState(() => formatDateInput(new Date()));
  const [estadoPago, setEstadoPago] = useState('');

  const [busquedaProveedor, setBusquedaProveedor] = useState('');
  const [resultadosProveedor, setResultadosProveedor] = useState<Proveedor[]>([]);
  const [proveedorElegido, setProveedorElegido] = useState<Proveedor | null>(proveedor ?? null);

  const [busquedaProducto, setBusquedaProducto] = useState('');
  const [resultadosProducto, setResultadosProducto] = useState<Producto[]>([]);
  const [productoElegido, setProductoElegido] = useState<Producto | null>(null);

  const [comprasCargadas, setCompras] = useState<CompraHistorial[]>([]);
  // Buscador de un solo campo sobre las compras ya cargadas: factura,
  // proveedor, metodo de pago, productos o importe.
  const [busquedaCompra, setBusquedaCompra] = useState('');
  const compras = comprasCargadas.filter((c) =>
    coincideBusqueda(
      busquedaCompra,
      [
        c.numeroFactura,
        c.proveedor.nombre,
        c.proveedor.telefono,
        ...c.metodosPago.map(etiquetaMetodoPago),
        ...c.items.flatMap((it) => [it.producto, it.marca]),
      ],
      [c.total, c.saldoPendiente]
    )
  );
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [compraAbierta, setCompraAbierta] = useState<string | null>(null);

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo, desde, hasta, estadoPago, proveedorElegido, productoElegido]);

  async function cargar() {
    setCargando(true);
    try {
      const data = await obtenerHistorialCompras({
        periodo,
        desde: periodo === 'rango' ? desde : undefined,
        hasta: periodo === 'rango' ? hasta : undefined,
        proveedorId: proveedorElegido?.id,
        estadoPago: estadoPago || undefined,
        productoId: productoElegido?.id,
      });
      setCompras(data);
      setMensaje(null);
    } catch {
      setMensaje('No se pudo cargar el historial de compras.');
    } finally {
      setCargando(false);
    }
  }

  async function buscarProveedor(valor: string) {
    setBusquedaProveedor(valor);
    if (valor.length < 2) {
      setResultadosProveedor([]);
      return;
    }
    setResultadosProveedor(await buscarProveedores(valor));
  }

  function elegirProveedor(p: Proveedor) {
    setProveedorElegido(p);
    setResultadosProveedor([]);
    setBusquedaProveedor('');
  }

  async function buscarProducto(valor: string) {
    setBusquedaProducto(valor);
    if (valor.length < 2) {
      setResultadosProducto([]);
      return;
    }
    setResultadosProducto(await buscarProductos(valor));
  }

  function elegirProducto(p: Producto) {
    setProductoElegido(p);
    setResultadosProducto([]);
    setBusquedaProducto('');
  }

  async function exportar() {
    try {
      const filas = compras.flatMap((c) =>
        c.items.map((it) => ({
          Fecha: formatoFecha(new Date(c.fecha)),
          Hora: new Date(c.fecha).toLocaleTimeString(),
          Semana: numeroSemana(new Date(c.fecha)),
          Proveedor: c.proveedor.nombre,
          Factura: c.numeroFactura || '',
          Producto: it.producto,
          Marca: it.marca,
          'Cantidad (kg)': redondearKg(it.cantidad),
          Costo: it.costoUnitario,
          Subtotal: it.cantidad * it.costoUnitario,
          'Total de la compra': c.total,
          'Saldo pendiente': c.saldoPendiente,
          Estado: c.estadoPago,
          'Metodo(s) de pago': c.metodosPago.join(', '),
          Cancelada: c.cancelada ? 'Sí' : 'No',
          'Cancelada el': c.canceladaEn ? formatoFechaHora(new Date(c.canceladaEn)) : '',
        }))
      );
      await exportarAExcel(filas, proveedor ? `compras-${proveedor.nombre}` : 'historial-compras');
    } catch {
      setMensaje('No hay compras para exportar con estos filtros.');
    }
  }

  const comprasOrdenadas = useMemo(() => [...compras].sort(ORDENADORES[orden]), [compras, orden]);

  const totalPeriodo = compras.reduce((acc, c) => acc + c.total, 0);
  const pendientePeriodo = compras.reduce((acc, c) => acc + c.saldoPendiente, 0);

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla contenido-760">
        <div className="fila-entre-centro">
          <h2>{proveedor ? `Compras — ${proveedor.nombre}` : 'Historial de compras'}</h2>
          <div className="fila-gap-8">
            <button onClick={exportar}><Icono nombre="tabla" size={16} /> Exportar Excel</button>
            <button onClick={onCerrar}>Cerrar</button>
          </div>
        </div>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

        <div style={{ ...CARD, display: 'grid', gap: '0.75rem' }}>
          <div className="fila-gap-075-wrap">
            <label className="grid-gap-025">
              <span>Periodo</span>
              <select value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)}>
                <option value="todos">Todo el historial</option>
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

            <label className="grid-gap-025">
              <span>Estado</span>
              <select value={estadoPago} onChange={(e) => setEstadoPago(e.target.value)}>
                <option value="">Todos</option>
                <option value="pagada">Pagada</option>
                <option value="parcial">Parcial</option>
                <option value="pendiente">Pendiente</option>
              </select>
            </label>

            <label className="grid-gap-025">
              <span>Ordenar por</span>
              <select value={orden} onChange={(e) => setOrden(e.target.value as Orden)}>
                <option value="fecha_desc">Más recientes</option>
                <option value="fecha_asc">Más antiguas</option>
                <option value="total_desc">Mayor monto</option>
                <option value="total_asc">Menor monto</option>
                <option value="saldo_desc">Mayor saldo pendiente</option>
              </select>
            </label>
          </div>

          {!proveedor && (
          <div>
            <span style={{ display: 'block', marginBottom: 4 }}>Proveedor</span>
            {proveedorElegido ? (
              <div className="cliente-chip">
                <span>{proveedorElegido.nombre}</span>
                <button onClick={() => setProveedorElegido(null)}>Quitar filtro</button>
              </div>
            ) : (
              <>
                <input
                  className="buscador"
                  placeholder="Buscar proveedor"
                  value={busquedaProveedor}
                  onChange={(e) => buscarProveedor(e.target.value)}
                />
                {resultadosProveedor.map((p) => (
                  <div key={p.id} className="resultado-cliente" onClick={() => elegirProveedor(p)}>
                    {p.nombre}
                  </div>
                ))}
              </>
            )}
          </div>
          )}

          <div>
            <span style={{ display: 'block', marginBottom: 4 }}>Producto</span>
            {productoElegido ? (
              <div className="cliente-chip">
                <span>{productoElegido.nombre}</span>
                <button onClick={() => setProductoElegido(null)}>Quitar filtro</button>
              </div>
            ) : (
              <>
                <input
                  className="buscador"
                  placeholder="Buscar producto"
                  value={busquedaProducto}
                  onChange={(e) => buscarProducto(e.target.value)}
                />
                {resultadosProducto.map((p) => (
                  <div key={p.id} className="resultado-cliente" onClick={() => elegirProducto(p)}>
                    {p.nombre}
                  </div>
                ))}
              </>
            )}
          </div>
        </div>

        <input
          className="buscador"
          placeholder="Buscar por factura, proveedor, producto o importe"
          value={busquedaCompra}
          onChange={(e) => setBusquedaCompra(e.target.value)}
        />

        {!cargando && (
          <div className="fila-gap-075-wrap">
            <div style={{ ...CARD, flex: 1 }}>
              <strong>{compras.length}</strong> compra{compras.length !== 1 ? 's' : ''}
            </div>
            <div style={{ ...CARD, flex: 1 }}>
              Total: <strong>{formatoMoneda(totalPeriodo)}</strong>
            </div>
            <div style={{ ...CARD, flex: 1 }}>
              Pendiente: <strong>{formatoMoneda(pendientePeriodo)}</strong>
            </div>
          </div>
        )}

        {cargando ? (
          <p>Cargando...</p>
        ) : compras.length === 0 ? (
          <p className="t-tenue">No hay compras con esos filtros.</p>
        ) : (
          <div className="lista-tarjetas grid-gap-075">
            {comprasOrdenadas.map((c) => (
              <div key={c.id} style={{ ...CARD, cursor: 'pointer' }} onClick={() => setCompraAbierta(c.id)}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <strong>{proveedor ? formatoFecha(new Date(c.fecha)) : c.proveedor.nombre}</strong>
                    <div className="t-tenue-13">
                      {proveedor ? '' : `${formatoFecha(new Date(c.fecha))} · `}Factura: {c.numeroFactura || 'sin número'}
                    </div>
                    {proveedor && c.items.length > 0 && (
                      <div style={{ fontSize: 12, color: 'var(--texto-fuerte)' }}>
                        {c.items.map((it) => `${it.producto} ${formatoKg(it.cantidad)} kg`).join(' · ')}
                      </div>
                    )}
                    <div className="t-tenue-12">
                      {c.metodosPago.join(', ') || 'Sin pago registrado'}
                    </div>
                  </div>
                  <div className="t-der">
                    <div><strong>{formatoMoneda(c.total)}</strong></div>
                    {c.cancelada ? (
                      <div style={{ fontSize: 12, color: 'var(--peligro)', fontWeight: 700 }}>❌ Cancelada</div>
                    ) : (
                      <div style={{ fontSize: 12, color: c.estadoPago === 'pagada' ? 'var(--exito)' : 'var(--peligro)' }}>
                        {c.estadoPago === 'pagada' ? 'Pagada' : `Saldo: ${formatoMoneda(c.saldoPendiente)}`}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {compraAbierta && (
        <CompraDetalleModal compraId={compraAbierta} onCerrar={() => setCompraAbierta(null)} onCancelada={cargar} />
      )}
    </div>
  );
}
