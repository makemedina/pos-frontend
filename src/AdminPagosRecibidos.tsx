import { useEffect, useState } from 'react';
import { Icono } from './iconos';
import { formatoMoneda, formatoFecha, etiquetaMetodoPago } from './formato';
import { obtenerPagosRecibidos, buscarClientes, type PagoRecibido, type Cliente } from './api';
import { exportarAExcel } from './exportarExcel';
import { coincideBusqueda } from './busqueda';
import { VentaDetalleModal } from './VentaDetalleModal';

/**
 * Detalle de cobranza: cada pago de cliente recibido en el periodo, a que
 * nota (folio) se aplico y cuando. Se filtra por la fecha del PAGO. Un
 * pago repartido entre varias notas sale como un renglon por nota.
 */

interface Props {
  onCerrar: () => void;
  esAdmin?: boolean;
}

type Periodo =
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
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

const tarjeta = { border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '0.75rem', borderRadius: 14, flex: 1 } as const;

export function AdminPagosRecibidos({ onCerrar, esAdmin }: Props) {
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [desde, setDesde] = useState(() => formatDateInput(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [hasta, setHasta] = useState(() => formatDateInput(new Date()));
  const [metodoPago, setMetodoPago] = useState('');
  const [soloNotasAnteriores, setSoloNotasAnteriores] = useState(false);
  const [verCancelados, setVerCancelados] = useState(false);

  const [busquedaCliente, setBusquedaCliente] = useState('');
  const [resultadosCliente, setResultadosCliente] = useState<Cliente[]>([]);
  const [clienteElegido, setClienteElegido] = useState<Cliente | null>(null);

  const [pagosCargados, setPagos] = useState<PagoRecibido[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [notaAbierta, setNotaAbierta] = useState<string | null>(null);

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo, desde, hasta, metodoPago, clienteElegido, verCancelados]);

  async function cargar() {
    setCargando(true);
    try {
      setPagos(
        await obtenerPagosRecibidos({
          periodo,
          desde: periodo === 'rango' ? desde : undefined,
          hasta: periodo === 'rango' ? hasta : undefined,
          clienteId: clienteElegido?.id,
          metodoPago: metodoPago || undefined,
          incluirCancelados: verCancelados,
        })
      );
      setMensaje(null);
    } catch {
      setMensaje('No se pudieron cargar los pagos recibidos.');
    } finally {
      setCargando(false);
    }
  }

  async function buscarCliente(valor: string) {
    setBusquedaCliente(valor);
    if (valor.length < 2) {
      setResultadosCliente([]);
      return;
    }
    setResultadosCliente(await buscarClientes(valor));
  }

  const pagos = pagosCargados.filter(
    (p) =>
      (!soloNotasAnteriores || p.diasDespuesDeLaNota > 0) &&
      coincideBusqueda(
        busqueda,
        [String(p.venta.folio), `#${p.venta.folio}`, p.cliente.nombre, p.cliente.telefono, etiquetaMetodoPago(p.metodoPago), p.registradoPor ?? ''],
        [p.monto]
      )
  );

  const vigentes = pagos.filter((p) => !p.cancelado);
  const totalCobrado = vigentes.reduce((acc, p) => acc + p.monto, 0);
  const porMetodo = vigentes.reduce<Record<string, number>>((acc, p) => {
    acc[p.metodoPago] = (acc[p.metodoPago] || 0) + p.monto;
    return acc;
  }, {});

  async function exportar() {
    try {
      const filas = pagos.map((p) => ({
        'Fecha del pago': formatoFecha(new Date(p.fecha)),
        Hora: new Date(p.fecha).toLocaleTimeString(),
        Cliente: p.cliente.nombre,
        Telefono: p.cliente.telefono,
        Folio: p.venta.folio,
        'Fecha de la nota': formatoFecha(new Date(p.venta.fecha)),
        'Dias despues de la nota': p.diasDespuesDeLaNota,
        Metodo: etiquetaMetodoPago(p.metodoPago),
        Monto: p.monto,
        'Total de la nota': p.venta.total,
        'Saldo actual de la nota': p.venta.saldoPendiente,
        'Estado de la nota': p.venta.estadoPago,
        Registro: p.registradoPor ?? '',
        Cancelado: p.cancelado ? 'Sí' : 'No',
      }));
      await exportarAExcel(filas, 'pagos-recibidos', 'Pagos');
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo exportar.');
    }
  }

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla contenido-760">
        <div className="fila-entre-centro">
          <h2>Pagos recibidos</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={exportar} disabled={cargando || pagos.length === 0} style={{ width: 'auto', padding: '0 12px' }}>
              <Icono nombre="tabla" size={16} /> Excel
            </button>
            <button onClick={onCerrar}>Cerrar</button>
          </div>
        </div>

        <p className="t-tenue-13-m0">
          Cada pago de cliente recibido en el periodo y la nota a la que se aplicó. Se filtra por la fecha del pago.
        </p>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

        <div style={{ ...tarjeta, display: 'grid', gap: '0.75rem' }}>
          <div className="fila-gap-075-wrap">
            <label className="grid-gap-025">
              <span>Periodo</span>
              <select value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)}>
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
              <span>Método de pago</span>
              <select value={metodoPago} onChange={(e) => setMetodoPago(e.target.value)}>
                <option value="">Todos</option>
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
                <option value="saldo_favor">Saldo a favor</option>
              </select>
            </label>
          </div>

          <div>
            <span style={{ display: 'block', marginBottom: 4 }}>Cliente</span>
            {clienteElegido ? (
              <div className="cliente-chip">
                <span>{clienteElegido.nombre}</span>
                <button onClick={() => setClienteElegido(null)}>Quitar filtro</button>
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
                      setClienteElegido(c);
                      setResultadosCliente([]);
                      setBusquedaCliente('');
                    }}
                  >
                    {c.nombre} · {c.telefono}
                  </div>
                ))}
              </>
            )}
          </div>

          <label className="fila-switch">
            <span>Solo abonos a notas de días anteriores</span>
            <button type="button" className={`switch ${soloNotasAnteriores ? 'on' : ''}`} onClick={() => setSoloNotasAnteriores((v) => !v)}>
              <span className="switch-bola" />
            </button>
          </label>
          <label className="fila-switch">
            <span>Mostrar pagos cancelados</span>
            <button type="button" className={`switch ${verCancelados ? 'on' : ''}`} onClick={() => setVerCancelados((v) => !v)}>
              <span className="switch-bola" />
            </button>
          </label>
        </div>

        <input
          className="buscador"
          placeholder="Buscar por folio, cliente, método o importe"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />

        {!cargando && (
          <div className="fila-gap-075-wrap">
            <div style={tarjeta}>
              <strong>{vigentes.length}</strong> pago{vigentes.length !== 1 ? 's' : ''}
            </div>
            <div style={tarjeta}>
              Cobrado: <strong>{formatoMoneda(totalCobrado)}</strong>
            </div>
            {Object.entries(porMetodo).map(([m, monto]) => (
              <div key={m} style={tarjeta}>
                {etiquetaMetodoPago(m)}: <strong>{formatoMoneda(monto)}</strong>
              </div>
            ))}
          </div>
        )}

        {cargando ? (
          <p>Cargando...</p>
        ) : pagos.length === 0 ? (
          <p className="t-tenue">No hay pagos con esos filtros.</p>
        ) : (
          <div className="lista-tarjetas grid-gap-075">
            {pagos.map((p) => (
              <div
                key={p.id}
                className="tarjeta-click"
                onClick={() => setNotaAbierta(p.venta.id)}
                style={{ ...tarjeta, cursor: 'pointer', opacity: p.cancelado ? 0.6 : 1 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <strong>{p.cliente.nombre}</strong>
                    <div className="t-tenue-13">
                      {formatoFecha(new Date(p.fecha))} · {new Date(p.fecha).toLocaleTimeString()} · {etiquetaMetodoPago(p.metodoPago)}
                    </div>
                    <div className="t-tenue-13">
                      Nota #{p.venta.folio} del {formatoFecha(new Date(p.venta.fecha))}
                      {p.diasDespuesDeLaNota > 0 ? ` · ${p.diasDespuesDeLaNota} día${p.diasDespuesDeLaNota !== 1 ? 's' : ''} después` : ' · mismo día'}
                    </div>
                    {p.registradoPor && <div className="t-tenue-12">Registró: {p.registradoPor}</div>}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <strong style={p.cancelado ? { textDecoration: 'line-through' } : undefined}>{formatoMoneda(p.monto)}</strong>
                    <div className="t-tenue-12">Nota: {formatoMoneda(p.venta.total)}</div>
                    {p.venta.saldoPendiente > 0 ? (
                      <div className="t-tenue-12 texto-alerta">Saldo: {formatoMoneda(p.venta.saldoPendiente)}</div>
                    ) : (
                      <div className="t-tenue-12">Liquidada</div>
                    )}
                    {p.cancelado && <div className="t-tenue-12 texto-alerta">Cancelado</div>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {notaAbierta && (
        <VentaDetalleModal ventaId={notaAbierta} esAdmin={esAdmin} onCerrar={() => setNotaAbierta(null)} onCancelada={cargar} />
      )}
    </div>
  );
}
