import { coincideBusqueda } from './busqueda';
import { Icono } from './iconos';
import { useEffect, useMemo, useState } from 'react';
import { formatoMoneda, formatoFecha, formatoFechaHora, etiquetaMetodoPago } from './formato';
import {
  obtenerFacturasPendientes,
  obtenerPagosDeCompra,
  registrarPagoCompra,
  registrarPagoMultiCompra,
  cancelarPagoCompra,
  obtenerPagosDeProveedor,
  cancelarGrupoPagoCompra,
  obtenerComprobanteFotoPagoCompra,
  obtenerSaldosAFavorProveedores,
  type FacturaPendiente,
  type SaldoAFavorProveedor,
  type PagoCompraHistorial,
  type GrupoPagoProveedor,
} from './api';
import { ComprobantePagoModal, type DatosComprobantePago } from './ComprobantePagoModal';
import { CampoFotoComprobante, CancelarPago, HistorialPagosAgrupados, ModalFotoComprobante, useCancelarConPin, useVerFotoComprobante } from './pagosCompartidos';

// Campo de foto del comprobante de pago (obligatorio en los pagos a
// proveedor que no son en efectivo). Mismo estilo que el de Gastos: el <input type="file"> queda
// oculto y se dispara desde un recuadro grande facil de tocar; sin
// "capture", para que en celular se pueda elegir camara o galeria.
interface Props {
  onCerrar: () => void;
}

interface ProveedorResumen {
  id: string;
  nombre: string;
  telefono: string | null;
  saldoTotal: number;
  facturasConSaldo: number;
}

// Si un error de cancelacion trae su propio texto (ej. saldo a favor ya
// usado), se muestra tal cual.
const CODIGOS_CON_MENSAJE_PROPIO = ['SALDO_FAVOR_YA_USADO'];

type Nivel = 'proveedores' | 'facturas' | 'pagos' | 'historialPagos';

export function AdminCuentasPorPagar({ onCerrar }: Props) {
  const [nivel, setNivel] = useState<Nivel>('proveedores');
  const [facturas, setFacturas] = useState<FacturaPendiente[]>([]);
  const [saldosAFavor, setSaldosAFavor] = useState<SaldoAFavorProveedor[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const cancelarUnPago = useCancelarConPin(setMensaje);
  const cancelarGrupo = useCancelarConPin(setMensaje);
  const fotoComprobante = useVerFotoComprobante(obtenerComprobanteFotoPagoCompra, setMensaje);

  // Nivel 2: proveedor elegido + sus facturas
  const [proveedorElegido, setProveedorElegido] = useState<ProveedorResumen | null>(null);

  // Pago repartido entre varias facturas del mismo proveedor
  const [mostrarPagoMultiple, setMostrarPagoMultiple] = useState(false);
  const [metodoPagoMultiple, setMetodoPagoMultiple] = useState('efectivo');
  const [montoPagoMultiple, setMontoPagoMultiple] = useState('');
  const [asignacionesPago, setAsignacionesPago] = useState<Record<string, string>>({});
  const [guardandoPagoMultiple, setGuardandoPagoMultiple] = useState(false);
  const [fotoPagoMultiple, setFotoPagoMultiple] = useState<File | null>(null);
  const [usarFavorMultiple, setUsarFavorMultiple] = useState(false);
  const [fotoPago, setFotoPago] = useState<File | null>(null);
  const [usarFavorAbono, setUsarFavorAbono] = useState(false);
  // URL (blob) de la foto de comprobante que se esta viendo, o null.
  const [guardandoPago, setGuardandoPago] = useState(false);

  // Comprobante de cada pago a proveedor, sea parcial o deje la factura
  // en $0 -- mismo criterio que Cartera con los clientes.
  const [comprobanteActivo, setComprobanteActivo] = useState<DatosComprobantePago | null>(null);

  // Nivel 3: historial de abonos de una factura + formulario de abono individual
  const [facturaElegida, setFacturaElegida] = useState<FacturaPendiente | null>(null);
  const [pagos, setPagos] = useState<PagoCompraHistorial[]>([]);
  const [monto, setMonto] = useState('');
  const [metodoPago, setMetodoPago] = useState('efectivo');

  // Cancelar un abono ya registrado (p.ej. se capturo con el metodo de
  // pago equivocado) -- mismo patron que AdminCartera con pagos de clientes.

  // Nivel "historialPagos": TODOS los pagos que se le han entregado a un
  // proveedor, sin importar a que factura(s) hayan cubierto -- para poder
  // cancelar un pago completo (todas las facturas que abarco) desde un
  // solo lugar, en vez de tener que entrar factura por factura.
  const [gruposPago, setGruposPago] = useState<GrupoPagoProveedor[]>([]);

  useEffect(() => {
    cargar();
  }, []);

  async function cargar() {
    setCargando(true);
    try {
      const [data, saldos] = await Promise.all([
        obtenerFacturasPendientes(),
        obtenerSaldosAFavorProveedores().catch(() => [] as SaldoAFavorProveedor[]),
      ]);
      setFacturas(data);
      setSaldosAFavor(saldos);
      return data;
    } catch {
      setMensaje('No se pudieron cargar las cuentas por pagar');
    } finally {
      setCargando(false);
    }
  }

  // Nivel 1: se agrupan las facturas pendientes (ya planas) por proveedor,
  // sin pedirle nada nuevo al backend -- mismo patron que "Cartera" del
  // lado de clientes, pero calculado aqui en vez de con un endpoint aparte.
  const proveedoresResumen: ProveedorResumen[] = useMemo(() => {
    const mapa = new Map<string, ProveedorResumen>();
    for (const f of facturas) {
      const existente = mapa.get(f.proveedor.id);
      if (existente) {
        existente.saldoTotal += f.saldoPendiente;
        existente.facturasConSaldo += 1;
      } else {
        mapa.set(f.proveedor.id, {
          id: f.proveedor.id,
          nombre: f.proveedor.nombre,
          telefono: f.proveedor.telefono,
          saldoTotal: f.saldoPendiente,
          facturasConSaldo: 1,
        });
      }
    }
    // Tambien los proveedores sin facturas pendientes pero con saldo a
    // favor -- si no, ese dinero no se veria en ningun lado.
    for (const s of saldosAFavor) {
      if (!mapa.has(s.id)) {
        mapa.set(s.id, { id: s.id, nombre: s.nombre, telefono: s.telefono, saldoTotal: 0, facturasConSaldo: 0 });
      }
    }
    return Array.from(mapa.values()).sort((a, b) => b.saldoTotal - a.saldoTotal);
  }, [facturas, saldosAFavor]);

  function refrescarSaldosAFavor() {
    obtenerSaldosAFavorProveedores().then(setSaldosAFavor).catch(() => {});
  }

  function saldoAFavorDe(proveedorId: string | undefined) {
    return saldosAFavor.find((s) => s.id === proveedorId)?.saldoAFavor ?? 0;
  }
  const saldoAFavorElegido = saldoAFavorDe(proveedorElegido?.id);

  const proveedoresFiltrados = proveedoresResumen.filter((p) =>
    coincideBusqueda(busqueda, [p.nombre, p.telefono], [p.saldoTotal])
  );
  const totalPorPagar = proveedoresFiltrados.reduce((acc, p) => acc + p.saldoTotal, 0);

  function abrirProveedor(p: ProveedorResumen) {
    setProveedorElegido(p);
    setMostrarPagoMultiple(false);
    setAsignacionesPago({});
    setNivel('facturas');
  }

  function volverAProveedores() {
    setNivel('proveedores');
    setProveedorElegido(null);
    setMostrarPagoMultiple(false);
    setAsignacionesPago({});
    cargar();
  }

  const facturasDelProveedor = proveedorElegido
    ? facturas
        .filter((f) => f.proveedor.id === proveedorElegido.id)
        .sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime())
    : [];

  function abrirPagoMultiple() {
    setAsignacionesPago({});
    setMetodoPagoMultiple('efectivo');
    setMontoPagoMultiple('');
    setUsarFavorMultiple(false);
    setMostrarPagoMultiple(true);
  }

  function cerrarPagoMultiple() {
    setMostrarPagoMultiple(false);
    setAsignacionesPago({});
    setMontoPagoMultiple('');
    setFotoPagoMultiple(null);
  }

  function actualizarAsignacion(facturaId: string, valor: string) {
    setAsignacionesPago((prev) => ({ ...prev, [facturaId]: valor }));
  }

  // Marcar/desmarcar una factura en el checklist: al marcarla se rellena
  // su recuadro con el saldo pendiente de esa factura (editable despues);
  // al desmarcarla se le quita cualquier monto que tuviera asignado.
  function toggleFacturaPago(f: FacturaPendiente) {
    setAsignacionesPago((prev) => {
      if (f.id in prev) {
        const { [f.id]: _omitida, ...resto } = prev;
        return resto;
      }
      return { ...prev, [f.id]: String(f.saldoPendiente) };
    });
  }

  const totalAsignadoPago = facturasDelProveedor.reduce(
    (acc, f) => acc + (Number(asignacionesPago[f.id]) || 0),
    0
  );
  // Con "usar saldo a favor", primero se cubre con ese saldo y solo lo
  // que falte se paga con efectivo/transferencia (el importe entregado).
  const favorAUsarMultiple = usarFavorMultiple ? Math.min(saldoAFavorElegido, totalAsignadoPago) : 0;
  const totalEnDineroMultiple = totalAsignadoPago - favorAUsarMultiple;
  const restantePorDistribuir = Number(montoPagoMultiple || 0) - totalEnDineroMultiple;
  // Lo que se entrego de mas queda como saldo a favor del proveedor.
  const sobranteAFavor = totalAsignadoPago > 0 && restantePorDistribuir > 0.005 ? restantePorDistribuir : 0;
  const pagaConDineroMultiple = totalEnDineroMultiple + sobranteAFavor > 0.005;

  // Texto del metodo para el comprobante cuando se combino con saldo a favor.
  function metodoParaComprobante(metodo: string, favorUsado: number, enDinero: number) {
    if (favorUsado <= 0) return metodo;
    return enDinero > 0.005 ? `saldo a favor + ${metodo}` : 'saldo a favor';
  }

  async function handlePagoMultiple(e: React.FormEvent) {
    e.preventDefault();
    if (!proveedorElegido) return;

    const asignaciones = facturasDelProveedor
      .map((f) => ({ compraId: f.id, monto: Number(asignacionesPago[f.id]) || 0 }))
      .filter((a) => a.monto > 0);

    if (asignaciones.length === 0) {
      setMensaje('Asigna un monto mayor a cero a al menos una factura.');
      return;
    }
    if (metodoPagoMultiple === 'transferencia' && pagaConDineroMultiple && !fotoPagoMultiple) {
      setMensaje('Sube la foto del comprobante del pago antes de registrarlo.');
      return;
    }

    setGuardandoPagoMultiple(true);
    try {
      const resultado = await registrarPagoMultiCompra(
        proveedorElegido.id,
        asignaciones,
        metodoPagoMultiple,
        metodoPagoMultiple === 'transferencia' && pagaConDineroMultiple ? fotoPagoMultiple : null,
        sobranteAFavor > 0 ? Number(montoPagoMultiple) : undefined,
        usarFavorMultiple
      );
      const partesMensaje = [`Pago registrado para ${proveedorElegido.nombre}.`];
      if (resultado.saldoAFavorUsado > 0) partesMensaje.push(`Se usaron ${formatoMoneda(resultado.saldoAFavorUsado)} de saldo a favor.`);
      if (resultado.saldoAFavorGenerado > 0) partesMensaje.push(`Quedan ${formatoMoneda(resultado.saldoAFavorGenerado)} a tu favor.`);
      setMensaje(partesMensaje.join(' '));
      cerrarPagoMultiple();
      const facturasData = await cargar();
      const saldoTotalProveedor = (facturasData ?? facturas)
        .filter((f) => f.proveedor.id === proveedorElegido.id)
        .reduce((acc, f) => acc + f.saldoPendiente, 0);
      setComprobanteActivo({
        folioNota: resultado.detalle.map((d) => d.numeroFactura || 'sin número').join(', '),
        clienteNombre: proveedorElegido.nombre,
        clienteTelefono: proveedorElegido.telefono ?? undefined,
        monto: resultado.totalPagado,
        metodoPago: metodoParaComprobante(
          metodoPagoMultiple,
          resultado.saldoAFavorUsado,
          resultado.totalPagado - resultado.saldoAFavorUsado
        ),
        fecha: formatoFechaHora(new Date()),
        saldoNotaRestante: 0,
        saldoTotalCliente: saldoTotalProveedor,
        detalleNotas:
          resultado.detalle.length > 1
            ? resultado.detalle.map((d) => ({
                folio: d.numeroFactura || 'sin número',
                monto: d.monto,
                saldoRestante: d.saldoFacturaRestante,
              }))
            : undefined,
        entidadLabel: 'Proveedor',
        tituloDocumento: 'Factura',
        etiquetaSaldoTotal: 'Saldo total al proveedor',
        nombreArchivo: 'pago-proveedor',
      });
    } catch (err: any) {
      setMensaje(err.error || 'No se pudo registrar el pago.');
    } finally {
      setGuardandoPagoMultiple(false);
    }
  }

  async function abrirFactura(f: FacturaPendiente) {
    setFacturaElegida(f);
    setUsarFavorAbono(false);
    setMonto('');
    setCargando(true);
    try {
      const data = await obtenerPagosDeCompra(f.id);
      setPagos(data);
    } catch {
      setMensaje('No se pudo cargar el historial de pagos.');
    } finally {
      setCargando(false);
    }
    setNivel('pagos');
  }

  function volverAFacturas() {
    setNivel('facturas');
    setFacturaElegida(null);
    setPagos([]);
    cargar();
  }

  async function abrirHistorialPagos() {
    if (!proveedorElegido) return;
    cancelarGrupo.cerrar();
    setNivel('historialPagos');
    setCargando(true);
    try {
      const data = await obtenerPagosDeProveedor(proveedorElegido.id);
      setGruposPago(data);
    } catch {
      setMensaje('No se pudo cargar el historial de pagos del proveedor.');
    } finally {
      setCargando(false);
    }
  }

  function volverAFacturasDesdeHistorial() {
    setNivel('facturas');
    setGruposPago([]);
    cargar();
  }

  async function confirmarCancelarGrupo(grupoKey: string) {
    if (!proveedorElegido) return;
    await cancelarGrupo.confirmar((autorizacion) => cancelarGrupoPagoCompra(grupoKey, autorizacion), {
      mensajeOk: 'Pago cancelado. Las facturas que cubría vuelven a quedar con saldo pendiente.',
      codigosConMensajePropio: CODIGOS_CON_MENSAJE_PROPIO,
      despues: async () => {
        refrescarSaldosAFavor();
        setGruposPago(await obtenerPagosDeProveedor(proveedorElegido.id));
      },
    });
  }

  const favorDisponibleAbono = facturaElegida ? saldoAFavorDe(facturaElegida.proveedor.id) : 0;
  const favorAbono =
    usarFavorAbono && facturaElegida ? Math.min(favorDisponibleAbono, facturaElegida.saldoPendiente) : 0;

  async function handlePago(e: React.FormEvent) {
    e.preventDefault();
    if (!facturaElegida || guardandoPago) return;

    const enDinero = Number(monto) || 0;
    if (favorAbono + enDinero <= 0) {
      setMensaje('Captura un monto mayor a cero.');
      return;
    }
    if (metodoPago === 'transferencia' && enDinero > 0 && !fotoPago) {
      setMensaje('Sube la foto del comprobante del pago antes de guardarlo.');
      return;
    }

    const montoPagado = favorAbono + enDinero;
    setGuardandoPago(true);
    try {
      const foto = metodoPago === 'transferencia' && enDinero > 0 ? fotoPago : null;
      if (favorAbono > 0) {
        // Mismo endpoint que el pago repartido, con una sola factura: aplica
        // el saldo a favor y el resto con el metodo, en un solo registro.
        await registrarPagoMultiCompra(
          facturaElegida.proveedor.id,
          [{ compraId: facturaElegida.id, monto: montoPagado }],
          metodoPago,
          foto,
          undefined,
          true
        );
      } else {
        await registrarPagoCompra(facturaElegida.id, montoPagado, metodoPago, foto);
      }
      const excedente = montoPagado - facturaElegida.saldoPendiente;
      const partesMensaje = [`Pago registrado para ${facturaElegida.proveedor.nombre}.`];
      if (favorAbono > 0) partesMensaje.push(`Se usaron ${formatoMoneda(favorAbono)} de saldo a favor.`);
      if (excedente > 0.005) partesMensaje.push(`Quedan ${formatoMoneda(excedente)} a tu favor.`);
      setMensaje(partesMensaje.join(' '));
      setMonto('');
      setFotoPago(null);
      setUsarFavorAbono(false);
      // Refresca el saldo de la factura y su historial de pagos
      refrescarSaldosAFavor();
      const [facturasData, pagosData] = await Promise.all([
        obtenerFacturasPendientes(),
        obtenerPagosDeCompra(facturaElegida.id),
      ]);
      const facturaActualizada = facturasData.find((f) => f.id === facturaElegida.id) ?? null;
      setFacturas(facturasData);
      setPagos(pagosData);
      setFacturaElegida(facturaActualizada);

      const saldoTotalProveedor = facturasData
        .filter((f) => f.proveedor.id === facturaElegida.proveedor.id)
        .reduce((acc, f) => acc + f.saldoPendiente, 0);
      setComprobanteActivo({
        folioNota: facturaElegida.numeroFactura || 'sin número',
        clienteNombre: facturaElegida.proveedor.nombre,
        clienteTelefono: facturaElegida.proveedor.telefono ?? undefined,
        monto: montoPagado,
        metodoPago: metodoParaComprobante(metodoPago, favorAbono, enDinero),
        fecha: formatoFechaHora(new Date()),
        saldoNotaRestante: facturaActualizada?.saldoPendiente ?? 0,
        saldoTotalCliente: saldoTotalProveedor,
        entidadLabel: 'Proveedor',
        tituloDocumento: 'Factura',
        etiquetaSaldoTotal: 'Saldo total al proveedor',
        nombreArchivo: 'pago-proveedor',
      });
      if (!facturaActualizada) {
        // Ya quedo saldada, ya no aparece en pendientes -- regresamos a la
        // lista de facturas del proveedor.
        volverAFacturas();
      }
    } catch (err: any) {
      if (err.code === 'MONTO_INVALIDO' || err.code === 'FOTO_REQUERIDA' || err.code === 'FOTO_INVALIDA') {
        setMensaje(err.error || 'El monto del pago no es válido.');
      } else {
        setMensaje('No se pudo registrar el pago');
      }
    } finally {
      setGuardandoPago(false);
    }
  }

  async function confirmarCancelarPago(pagoId: string) {
    if (!facturaElegida) return;
    await cancelarUnPago.confirmar((autorizacion) => cancelarPagoCompra(facturaElegida.id, pagoId, autorizacion), {
      mensajeOk: 'Pago cancelado.',
      codigosConMensajePropio: CODIGOS_CON_MENSAJE_PROPIO,
      despues: async () => {
        refrescarSaldosAFavor();
        const [facturasData, pagosData] = await Promise.all([
          obtenerFacturasPendientes(),
          obtenerPagosDeCompra(facturaElegida.id),
        ]);
        setFacturas(facturasData);
        setPagos(pagosData);
        setFacturaElegida(facturasData.find((f) => f.id === facturaElegida.id) ?? facturaElegida);
      },
    });
  }

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla contenido-760">
        <div className="fila-entre-centro">
          <h2>
            {nivel === 'proveedores' && 'Cuentas por pagar'}
            {nivel === 'facturas' && `Facturas de ${proveedorElegido?.nombre}`}
            {nivel === 'pagos' && `Factura de ${facturaElegida?.proveedor.nombre}`}
            {nivel === 'historialPagos' && `Pagos de ${proveedorElegido?.nombre}`}
          </h2>
          <button onClick={onCerrar}>Cerrar</button>
        </div>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

        {cargando && <p>Cargando...</p>}

        {/* ---------- NIVEL 1: PROVEEDORES ---------- */}
        {!cargando && nivel === 'proveedores' && (
          <>
            <input
              className="buscador"
              placeholder="Buscar por proveedor, teléfono o importe"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
            <div className="lista-tarjetas grid-gap-075">
              {proveedoresFiltrados.length === 0 && <p className="t-tenue">No hay proveedores que coincidan.</p>}
              {proveedoresFiltrados.map((p) => (
                <div
                  key={p.id}
                  className="tarjeta-click"
                  onClick={() => abrirProveedor(p)}
                >
                  <div className="fila-entre-centro">
                    <div>
                      <strong>{p.nombre}</strong>
                      <div className="t-tenue-13">{p.telefono || ''}</div>
                    </div>
                    <div className="t-der">
                      <div style={{ fontWeight: 700, color: 'var(--peligro)' }}>{formatoMoneda(p.saldoTotal)}</div>
                      <div className="t-tenue-12">
                        {p.facturasConSaldo} factura{p.facturasConSaldo !== 1 ? 's' : ''} pendiente{p.facturasConSaldo !== 1 ? 's' : ''}
                      </div>
                      {saldoAFavorDe(p.id) > 0 && (
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--exito)' }}>
                          A tu favor: {formatoMoneda(saldoAFavorDe(p.id))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {proveedoresFiltrados.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '0.75rem',
                  borderRadius: 14,
                  background: 'var(--fondo-suave)',
                  fontWeight: 700,
                }}
              >
                <span>{busqueda.trim() ? 'Total filtrado' : 'Total por pagar'}</span>
                <span>{formatoMoneda(totalPorPagar)}</span>
              </div>
            )}
          </>
        )}

        {/* ---------- NIVEL 2: FACTURAS DE UN PROVEEDOR ---------- */}
        {!cargando && nivel === 'facturas' && (
          <>
            <button onClick={volverAProveedores} className="justify-start">← Todos los proveedores</button>

            {saldoAFavorElegido > 0 && (
              <div className="tarjeta-sombra">
                <div className="fila-entre">
                  <span>Saldo a tu favor</span>
                  <strong style={{ color: 'var(--exito)' }}>{formatoMoneda(saldoAFavorElegido)}</strong>
                </div>
                <div className="t-tenue-12">Se aplica solo a la siguiente factura que captures de este proveedor.</div>
              </div>
            )}

            <div className="fila-gap-8">
              {!mostrarPagoMultiple && facturasDelProveedor.length > 0 && (
                <button onClick={abrirPagoMultiple} className="justify-start">
                  + Agregar pago
                </button>
              )}
              <button onClick={abrirHistorialPagos} className="boton-secundario justify-start">
                <Icono nombre="pendientes" size={16} /> Ver todos los pagos
              </button>
            </div>

            {mostrarPagoMultiple && (
              <form
                onSubmit={handlePagoMultiple}
                className="tarjeta-grid-075"
              >
                <div className="fila-entre-centro">
                  <h3 className="m-0">Agregar pago a {proveedorElegido?.nombre}</h3>
                  <button type="button" onClick={cerrarPagoMultiple}>Cancelar</button>
                </div>

                <label>
                  Metodo de pago
                  <select value={metodoPagoMultiple} onChange={(e) => setMetodoPagoMultiple(e.target.value)}>
                    <option value="efectivo">Efectivo</option>
                    <option value="transferencia">Transferencia</option>
                  </select>
                </label>

                {saldoAFavorElegido > 0 && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={usarFavorMultiple}
                      onChange={(e) => setUsarFavorMultiple(e.target.checked)}
                    />
                    Usar saldo a favor (tienes {formatoMoneda(saldoAFavorElegido)})
                  </label>
                )}

                <label>
                  {usarFavorMultiple ? 'Importe entregado en dinero (lo que falte)' : 'Importe del pago entregado'}
                  <input
                    value={montoPagoMultiple}
                    onChange={(e) => setMontoPagoMultiple(e.target.value)}
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                  />
                </label>

                <p className="t-tenue-13-m0">
                  Marca las facturas que se pagan con este importe — cada una se rellena con su saldo, pero puedes cambiarlo.
                </p>

                <div className="grid-gap-05">
                  {facturasDelProveedor.map((f) => {
                    const seleccionada = f.id in asignacionesPago;
                    return (
                      <div
                        key={f.id}
                        style={{ display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid var(--ios-separator)', paddingBottom: 6 }}
                      >
                        <input
                          type="checkbox"
                          checked={seleccionada}
                          onChange={() => toggleFacturaPago(f)}
                        />
                        <div style={{ flex: 1, cursor: 'pointer' }} onClick={() => toggleFacturaPago(f)}>
                          <strong>{f.numeroFactura || 'Sin numero'}</strong>
                          <div className="t-tenue-12">
                            Compra: {formatoFecha(new Date(f.fecha))} · Saldo: {formatoMoneda(f.saldoPendiente)}
                          </div>
                        </div>
                        {seleccionada && (
                          <input
                            value={asignacionesPago[f.id] ?? ''}
                            onChange={(e) => actualizarAsignacion(f.id, e.target.value)}
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0.00"
                            style={{ width: 110, textAlign: 'right' }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '0.5rem 0.75rem',
                    borderRadius: 10,
                    background: restantePorDistribuir < 0 ? 'var(--peligro-fondo)' : 'var(--fondo-suave)',
                    fontWeight: 700,
                  }}
                >
                  <span>Por distribuir</span>
                  <span style={{ color: restantePorDistribuir < 0 ? 'var(--peligro)' : undefined }}>
                    {formatoMoneda(restantePorDistribuir)}
                  </span>
                </div>
                {restantePorDistribuir < 0 && (
                  <p style={{ fontSize: 12, color: 'var(--peligro)', margin: 0 }}>
                    Asignaste más de lo que dice el importe del pago entregado.
                  </p>
                )}
                {sobranteAFavor > 0 && (
                  <p style={{ fontSize: 12, color: 'var(--exito)', margin: 0 }}>
                    Los {formatoMoneda(sobranteAFavor)} que sobran quedan como saldo a tu favor con {proveedorElegido?.nombre}.
                  </p>
                )}
                {favorAUsarMultiple > 0 && (
                  <div className="t-tenue-13">
                    Con saldo a favor: {formatoMoneda(favorAUsarMultiple)} · Con {metodoPagoMultiple}:{' '}
                    {formatoMoneda(totalEnDineroMultiple + sobranteAFavor)}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, paddingTop: 4 }}>
                  <span>Total a registrar</span>
                  <span>{formatoMoneda(totalAsignadoPago + sobranteAFavor)}</span>
                </div>

                {metodoPagoMultiple === 'transferencia' && pagaConDineroMultiple && (
                  <CampoFotoComprobante id="foto-comprobante-pago-multiple" archivo={fotoPagoMultiple} onCambio={setFotoPagoMultiple} />
                )}

                <button type="submit" disabled={totalAsignadoPago <= 0 || guardandoPagoMultiple}>
                  {guardandoPagoMultiple ? 'Guardando...' : 'Registrar pago'}
                </button>
              </form>
            )}

            <div className="lista-tarjetas grid-gap-075">
              {facturasDelProveedor.length === 0 && <p className="t-tenue">No hay facturas pendientes de este proveedor.</p>}
              {facturasDelProveedor.map((f) => (
                <div
                  key={f.id}
                  className="tarjeta-click"
                  onClick={() => abrirFactura(f)}
                >
                  <div className="fila-entre-centro">
                    <div>
                      <strong>Factura: {f.numeroFactura || 'Sin factura'}</strong>
                      <div className="fs-13">Compra: {formatoFecha(new Date(f.fecha))}</div>
                      <div className="fs-13">
                        Vence: {f.fechaVencimiento ? formatoFecha(new Date(f.fechaVencimiento)) : 'Sin fecha'}
                      </div>
                    </div>
                    <div className="t-der">
                      <div>Total: {formatoMoneda(f.total)}</div>
                      <div style={{ fontSize: 12, color: 'var(--peligro)' }}>Saldo: {formatoMoneda(f.saldoPendiente)}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* ---------- NIVEL 3: HISTORIAL DE ABONOS DE LA FACTURA ---------- */}
        {!cargando && nivel === 'pagos' && facturaElegida && (
          <>
            <button onClick={volverAFacturas} className="justify-start">← Facturas de {facturaElegida.proveedor.nombre}</button>

            <div className="tarjeta-sombra">
              <div className="fila-entre">
                <span>Total de la factura</span>
                <strong>{formatoMoneda(facturaElegida.total)}</strong>
              </div>
              <div className="fila-entre">
                <span>Saldo pendiente</span>
                <strong className={facturaElegida.saldoPendiente > 0 ? 'texto-alerta' : ''}>
                  {formatoMoneda(facturaElegida.saldoPendiente)}
                </strong>
              </div>
            </div>

            <h3>Historial de abonos</h3>
            <div className="grid-gap-05">
              {pagos.length === 0 && <p className="t-tenue">Aún no se ha registrado ningún abono.</p>}
              {pagos.map((p) => (
                <div key={p.id} style={{ fontSize: 14, borderBottom: '1px solid var(--ios-separator)', paddingBottom: 6 }}>
                  <div className="fila-entre">
                    <span>
                      {formatoFecha(new Date(p.fecha))} · {new Date(p.fecha).toLocaleTimeString()} · {etiquetaMetodoPago(p.metodoPago)}
                      {p.excedenteAFavor > 0 && <> · {formatoMoneda(p.excedenteAFavor)} quedaron a tu favor</>}
                      <br />
                      <small className="t-tenue">Registró: {p.registradoPor.nombre}</small>
                    </span>
                    <strong style={p.cancelado ? { textDecoration: 'line-through', color: 'var(--texto-tenue)' } : undefined}>
                      {formatoMoneda(p.monto)}
                    </strong>
                  </div>

                  {p.tieneComprobante && (
                    <button
                      className="boton-secundario mt-6"
                      onClick={() => fotoComprobante.ver(p.id)}
                      disabled={fotoComprobante.cargando}
                    >
                      <Icono nombre="recibo" size={16} /> Ver comprobante
                    </button>
                  )}

                  {p.cancelado && (
                    <div className="aviso-alerta mt-6">
                      ❌ Cancelado{p.canceladoEn ? ` el ${formatoFechaHora(new Date(p.canceladoEn))}` : ''}
                    </div>
                  )}

                  {!p.cancelado && (
                    <CancelarPago
                      cancelar={cancelarUnPago}
                      id={p.id}
                      pregunta="¿Seguro que quieres cancelar este pago? No se puede deshacer."
                      textoBoton="Cancelar pago"
                      onConfirmar={() => confirmarCancelarPago(p.id)}
                    />
                  )}
                </div>
              ))}
            </div>

            {facturaElegida.saldoPendiente > 0 && (
              <form onSubmit={handlePago} className="tarjeta-grid-075">
                <h3>Registrar nuevo abono</h3>
                {favorDisponibleAbono > 0 && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={usarFavorAbono}
                      onChange={(e) => setUsarFavorAbono(e.target.checked)}
                    />
                    Usar saldo a favor (tienes {formatoMoneda(favorDisponibleAbono)})
                  </label>
                )}
                {favorAbono > 0 && (
                  <div className="t-tenue-13">
                    Se cubren {formatoMoneda(favorAbono)} con saldo a favor
                    {favorAbono < facturaElegida.saldoPendiente
                      ? `; faltan ${formatoMoneda(facturaElegida.saldoPendiente - favorAbono)}.`
                      : ' y la factura queda pagada.'}
                  </div>
                )}
                <label>
                  {favorAbono > 0
                    ? 'Monto con efectivo o transferencia (opcional)'
                    : `Monto (saldo pendiente: ${formatoMoneda(facturaElegida.saldoPendiente)})`}
                  <input
                    value={monto}
                    onChange={(e) => setMonto(e.target.value)}
                    type="number"
                    step="0.01"
                    required={favorAbono <= 0}
                  />
                </label>
                {favorAbono + (Number(monto) || 0) > facturaElegida.saldoPendiente + 0.005 && (Number(monto) || 0) > 0 && (
                  <p style={{ fontSize: 12, color: 'var(--exito)', margin: 0 }}>
                    Los {formatoMoneda(favorAbono + Number(monto) - facturaElegida.saldoPendiente)} de más quedan como saldo a
                    tu favor con {facturaElegida.proveedor.nombre}.
                  </p>
                )}
                <label>
                  Método de pago
                  <select value={metodoPago} onChange={(e) => setMetodoPago(e.target.value)}>
                    <option value="efectivo">Efectivo</option>
                    <option value="transferencia">Transferencia</option>
                  </select>
                </label>
                {metodoPago === 'transferencia' && (Number(monto) || 0) > 0 && (
                  <CampoFotoComprobante id="foto-comprobante-pago" archivo={fotoPago} onCambio={setFotoPago} />
                )}
                <button type="submit" disabled={guardandoPago}>
                  {guardandoPago ? 'Guardando...' : 'Guardar pago'}
                </button>
              </form>
            )}
          </>
        )}

        {/* ---------- HISTORIAL DE PAGOS DEL PROVEEDOR (todas las facturas) ---------- */}
        {!cargando && nivel === 'historialPagos' && proveedorElegido && (
          <>
            <button onClick={volverAFacturasDesdeHistorial} className="justify-start">← Facturas de {proveedorElegido.nombre}</button>

            <p className="t-tenue-13-m0">
              Todos los pagos que se le han entregado a {proveedorElegido.nombre}, aunque hayan cubierto varias
              facturas a la vez. Cancelar uno revierte TODAS las facturas que cubrió.
            </p>

            <HistorialPagosAgrupados
              grupos={gruposPago.map((g) => ({
                ...g,
                renglones: g.facturas.map((f) => ({ key: f.compraId, etiqueta: f.numeroFactura || 'sin número', monto: f.monto, cancelado: f.cancelado })),
              }))}
              queCubre={['factura', 'facturas']}
              sinPagos="Aún no se le ha hecho ningún pago a este proveedor."
              cancelar={cancelarGrupo}
              onCancelar={confirmarCancelarGrupo}
              onVerComprobante={fotoComprobante.ver}
              cargandoComprobante={fotoComprobante.cargando}
            />
          </>
        )}
      </div>

      {comprobanteActivo && (
        <ComprobantePagoModal datos={comprobanteActivo} onCerrar={() => setComprobanteActivo(null)} />
      )}

      {fotoComprobante.foto && (
        <ModalFotoComprobante foto={fotoComprobante.foto} titulo="Comprobante" onCerrar={fotoComprobante.cerrar} />
      )}
    </div>
  );
}
