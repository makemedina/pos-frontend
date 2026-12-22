import { useState, type ReactNode } from 'react';
import { Palomita } from './Palomita';
import { formatoMoneda, formatoFecha, formatoFechaHora, etiquetaMetodoPago, formatoKg, formatoHora, formatearDia } from './formato';
import { obtenerComprobanteFotoDeposito, obtenerComprobanteFotoPago, obtenerComprobanteFotoPagoTarjeta, type ResumenCorteDia, type GastoDetalleCorte } from './api';
import { GastoDetalleModal } from './GastoDetalleModal';
import { ModalFotoComprobante, useVerFotoComprobante } from './pagosCompartidos';
import { BotonCambiarFotoPago } from './BotonCambiarFotoPago';
import { VentaDetalleModal } from './VentaDetalleModal';
import { CompraDetalleModal } from './CompraDetalleModal';
import { diaISO } from './zonaHoraria';

interface Props {
  resumen: ResumenCorteDia;
  elementId: string;
  // Solo se usan si el corte de HOY todavia no se guarda (resumen.corteExistente
  // es null) -- mientras el usuario va escribiendo el conteo. Si ya existe un
  // corte guardado (hoy o un dia pasado), se usan los montos ya capturados.
  efectivoContadoEnVivo?: number;
  // null = todavia no se escribe (o lo captura despues el admin).
  saldoBancoContadoEnVivo?: number | null;
  // Corte de HOY ya guardado con el banco pendiente: lo que el admin va
  // escribiendo para completarlo, para ver banco y balanza en vivo.
  bancoPendienteEnVivo?: number | null;
  // Si es administrador, junto a cada "Ver transferencia" aparece "Cambiar foto".
  esAdmin?: boolean;
}

/**
 * Efectivo que deberia haber: lo calcula el servidor (cuadre.ts). En vivo
 * si el corte no se ha cerrado; si ya se cerro, lo que se guardo ese dia.
 */
export function calcularEfectivoEsperado(resumen: ResumenCorteDia): number | null {
  return resumen.efectivoEsperado;
}

// Convierte una diferencia de cuadre en un texto llano ("falta"/"sobra")
// en vez de un numero con signo -- mas facil de leer de un vistazo que
// "-$120.00". Se usa tanto en el veredicto de arriba como en cada
// seccion de cuadre mas abajo.
function describirDiferencia(diferencia: number | null): { texto: ReactNode; color: string } {
  if (diferencia === null) return { texto: '—', color: 'var(--ios-secondary-label)' };
  if (Math.abs(diferencia) < 0.01) return { texto: <><Palomita /> Cuadra exacto</>, color: 'var(--exito)' };
  if (diferencia < 0) return { texto: `⚠ Falta ${formatoMoneda(Math.abs(diferencia))}`, color: 'var(--peligro)' };
  return { texto: `⚠ Sobra ${formatoMoneda(diferencia)}`, color: 'var(--ambar)' };
}

// Orden fijo al desglosar nota por nota dentro de un cliente/proveedor:
// primero efectivo, luego transferencia, y al final lo que no tiene
// metodo de pago (a credito, sin abono). Mismo criterio que ya usa el
// backend para ordenar las listas completas.
const ORDEN_METODO_PAGO: Record<string, number> = { efectivo: 0, transferencia: 1 };

function ordenarPorMetodo<T>(items: T[], getMetodo: (item: T) => string | null): T[] {
  return [...items].sort((a, b) => {
    const metodoA = getMetodo(a);
    const metodoB = getMetodo(b);
    const ordenA = metodoA ? ORDEN_METODO_PAGO[metodoA] ?? 2 : 3;
    const ordenB = metodoB ? ORDEN_METODO_PAGO[metodoB] ?? 2 : 3;
    return ordenA - ordenB;
  });
}

interface GrupoNombre<T> {
  clave: string;
  subtotal: number;
  items: T[];
}

interface GrupoDia<T> {
  fecha: Date;
  grupos: GrupoNombre<T>[];
}

// Agrupa un detalle plano (ventas, compras, pagos...) primero por día,
// despues por cliente/proveedor (con su subtotal), y adentro de cada uno
// ordena nota por nota segun la forma de pago -- el orden que se pidio
// para hacer el recibo del corte mas facil de revisar.
function agruparPorDiaYNombre<T>(
  items: T[],
  getFecha: (item: T) => string,
  getNombre: (item: T) => string,
  getMetodo: (item: T) => string | null,
  getMonto: (item: T) => number
): GrupoDia<T>[] {
  const porDia = new Map<string, { fecha: Date; items: T[] }>();
  for (const item of items) {
    const f = new Date(getFecha(item));
    const clave = diaISO(f); // dia en la zona de la sucursal
    let dia = porDia.get(clave);
    if (!dia) {
      dia = { fecha: f, items: [] };
      porDia.set(clave, dia);
    }
    dia.items.push(item);
  }

  return Array.from(porDia.values())
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime())
    .map((dia) => {
      const porNombre = new Map<string, T[]>();
      for (const item of dia.items) {
        const nombre = getNombre(item);
        const arr = porNombre.get(nombre) ?? [];
        arr.push(item);
        porNombre.set(nombre, arr);
      }
      const grupos = Array.from(porNombre.entries())
        .map(([clave, itemsNombre]) => ({
          clave,
          subtotal: itemsNombre.reduce((acc, it) => acc + getMonto(it), 0),
          items: ordenarPorMetodo(itemsNombre, getMetodo),
        }))
        .sort((a, b) => a.clave.localeCompare(b.clave));
      return { fecha: dia.fecha, grupos };
    });
}

// Dibuja el desglose ya agrupado: encabezado de día, adentro un renglon
// por cliente/proveedor con su subtotal, y adentro de cada uno una linea
// por nota/pago (renderItem), ya ordenada por forma de pago.
function renderDetalleAgrupado<T>(grupos: GrupoDia<T>[], renderItem: (item: T) => React.ReactNode) {
  return grupos.map((dia) => (
    <div key={diaISO(dia.fecha)} style={{ display: 'grid', gap: 6 }}>
      <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--texto-fuerte)', textTransform: 'capitalize' }}>
        {formatearDia(dia.fecha, { weekday: 'long', day: 'numeric', month: 'long' })}
      </div>
      {dia.grupos.map((g) => (
        <div key={g.clave} style={{ display: 'grid', gap: 4, paddingLeft: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, fontSize: 13 }}>
            <span>{g.clave}</span>
            <span>{formatoMoneda(g.subtotal)}</span>
          </div>
          <div style={{ display: 'grid', gap: 2, paddingLeft: 8 }}>{g.items.map(renderItem)}</div>
        </div>
      ))}
    </div>
  ));
}

/**
 * Cuerpo del reporte de un corte de caja (todo menos la captura/formulario
 * del dia). Arriba de todo va el veredicto (¿cuadra o no?), para verlo sin
 * tener que desplazarse por todo el detalle; despues los saldos contados,
 * ventas, pagos de clientes (cartera anterior), compras, gastos, pagos a
 * proveedores (cartera anterior), depositos a banco, cancelaciones, y
 * hasta el final el desglose completo del cuadre y la utilidad/balanza
 * (solo administracion). El detalle linea por linea de cada seccion viene
 * colapsado por default -- solo se ven los totales, a menos que se pida
 * verlo. Se usa tanto para el corte de HOY (AdminCorteCaja) como para
 * reimprimir un corte de un dia pasado desde el historico
 * (CorteHistoricoModal).
 */
export function ReporteCorte({ resumen, elementId, efectivoContadoEnVivo, saldoBancoContadoEnVivo, bancoPendienteEnVivo, esAdmin = false }: Props) {
  const [detalleAbierto, setDetalleAbierto] = useState<Record<string, boolean>>({});
  const toggleDetalle = (clave: string) =>
    setDetalleAbierto((prev) => ({ ...prev, [clave]: !prev[clave] }));

  // Al hacer click en una venta/compra (o en un pago/deposito que le
  // pertenece), se abre su detalle completo -- mismos modales que ya se
  // usan en el resto de la app.
  const [ventaAbierta, setVentaAbierta] = useState<string | null>(null);
  const [gastoAbierto, setGastoAbierto] = useState<GastoDetalleCorte | null>(null);
  const [mensajeFoto, setMensajeFoto] = useState<string | null>(null);
  const fotoTransferencia = useVerFotoComprobante(obtenerComprobanteFotoPago, setMensajeFoto);
  const [compraAbierta, setCompraAbierta] = useState<string | null>(null);
  const [comprobanteDepositoAbierto, setComprobanteDepositoAbierto] = useState<string | null>(null);
  const [cargandoComprobanteDeposito, setCargandoComprobanteDeposito] = useState(false);
  const [mensajeDeposito, setMensajeDeposito] = useState<string | null>(null);
  const fotoPagoTarjeta = useVerFotoComprobante(obtenerComprobanteFotoPagoTarjeta, setMensajeFoto);

  async function verComprobanteDeposito(depositoId: string) {
    setCargandoComprobanteDeposito(true);
    try {
      const blob = await obtenerComprobanteFotoDeposito(depositoId);
      setComprobanteDepositoAbierto(URL.createObjectURL(blob));
    } catch {
      setMensajeDeposito('Este depósito no tiene foto de comprobante.');
    } finally {
      setCargandoComprobanteDeposito(false);
    }
  }

  function cerrarComprobanteDeposito() {
    if (comprobanteDepositoAbierto) URL.revokeObjectURL(comprobanteDepositoAbierto);
    setComprobanteDepositoAbierto(null);
  }

  const tieneUtilidad = resumen.utilidadDia !== undefined;
  // Si el ultimo corte no fue justo ayer, este corte abarca varios dias
  // (desde el siguiente al ultimo corte hasta hoy) -- se muestra la fecha
  // completa de cada renglon (no solo la hora) para distinguir de que dia
  // es cada quien, y los titulos dicen "del periodo" en vez de "del día".
  const abarcaVariosDias = resumen.abarcaVariosDias;
  const tituloPeriodo = (singular: string, plural: string) => (abarcaVariosDias ? plural : singular);
  const formatoFilaFecha = (fecha: string | Date) =>
    abarcaVariosDias ? formatoFechaHora(new Date(fecha)) : formatoHora(fecha);

  // Si ya existe un corte guardado para esta fecha (hoy o un dia pasado),
  // se muestran EXACTAMENTE los montos con los que se guardo ese dia --
  // no se recalculan con datos de hoy. Si no (el corte de HOY todavia no
  // se guarda), se usa lo que el usuario vaya escribiendo en el formulario.
  const yaGuardado = resumen.corteExistente;
  const efectivoUsado = yaGuardado ? yaGuardado.efectivoContado : efectivoContadoEnVivo ?? 0;
  // El vendedor no ve bancos: el backend no le manda saldoBancoSistema ni
  // lo capturado, ni la balanza (que incluye el banco).
  const ocultarBanco = resumen.saldoBancoSistema === undefined;
  // null = banco pendiente (corte de vendedor que el admin no ha completado).
  // Corte de hoy guardado con banco pendiente y el admin capturandolo: se
  // usa lo que va escribiendo, comparado contra el banco del sistema.
  const bancoPendienteCapturando =
    !!yaGuardado && yaGuardado.saldoBancoContado === null && bancoPendienteEnVivo != null;
  const bancoUsado: number | null = yaGuardado
    ? bancoPendienteCapturando
      ? bancoPendienteEnVivo!
      : yaGuardado.saldoBancoContado ?? null
    : saldoBancoContadoEnVivo ?? null;

  // Para el corte de HOY, el saldo pendiente a proveedores en vivo; para
  // uno ya guardado, la fotografia que se guardo ese dia (no las
  // facturas pendientes de HOY).
  const facturasPendientesMostrar = yaGuardado
    ? yaGuardado.facturasPendientesPorProveedor
    : resumen.facturasPendientesPorProveedor;
  const totalFacturasPendientesMostrar = facturasPendientesMostrar.reduce((acc, g) => acc + g.subtotal, 0);

  // Cuadre de efectivo (distinto de la balanza de abajo, que es todo el
  // negocio). Publico -- no requiere permiso de utilidad. Cuanto debia
  // haber lo manda el servidor (cuadre.ts): en vivo mientras el corte no
  // se guarda, y lo que se guardo al contarlo despues. Solo los cortes
  // guardados antes del 2026-12-15 se cuadran con el desglose de abajo.
  const efectivoAyer = resumen.efectivoAyer ?? null;
  const ventasEfectivo = resumen.ventas.subtotalesPorMetodo.efectivo;
  const pagosClientesEfectivo = resumen.pagosClientes.efectivo;
  const comprasEfectivo = resumen.compras.subtotalesPorMetodo.efectivo;
  const gastosEfectivo = resumen.gastos.subtotalesPorMetodo.efectivo;
  const pagosProveedoresEfectivo = resumen.pagosProveedores.efectivo;
  const depositosEfectivo = Number(resumen.depositosBanco.total ?? 0);
  const efectivoEsperado = calcularEfectivoEsperado(resumen);
  const diferenciaEfectivo = efectivoEsperado !== null ? efectivoUsado - efectivoEsperado : null;

  // Cuadre de banco: tambien lo manda el servidor (en vivo si el banco
  // esta pendiente; lo guardado al capturarlo; null en cortes anteriores
  // al 2026-12-15, que no lo guardaban).
  const bancoEsperado = ocultarBanco ? null : resumen.bancoEsperado ?? null;
  const diferenciaBanco = bancoEsperado !== null && bancoUsado !== null ? bancoUsado - bancoEsperado : null;

  // Balanza (todo el negocio: efectivo + banco + cartera + inventario −
  // cuentas por pagar) -- se calcula aqui arriba (en vez de solo hasta
  // abajo) para poder mostrarla tambien en el veredicto inicial.
  const deudaTarjeta = resumen.deudaTarjetaCredito ?? 0;
  const muestraBalanza = tieneUtilidad && !ocultarBanco;
  const balanzaMostrada = muestraBalanza
    ? yaGuardado
      ? yaGuardado.balanzaTotal! + (bancoPendienteCapturando ? bancoPendienteEnVivo! : 0)
      : efectivoUsado + (bancoUsado ?? 0) + resumen.balanzaSinConteo!
    : null;
  const diferenciaBalanza =
    muestraBalanza && resumen.balanzaEsperada != null && balanzaMostrada !== null
      ? balanzaMostrada - resumen.balanzaEsperada
      : null;

  const veredictoEfectivo = describirDiferencia(diferenciaEfectivo);
  const veredictoBanco = ocultarBanco
    ? null
    : bancoUsado === null
      ? { texto: 'Pendiente de capturar', color: 'var(--ios-secondary-label)' }
      : bancoEsperado !== null
        ? describirDiferencia(diferenciaBanco)
        : null;
  // Con el banco pendiente, la balanza guardada todavia no lo incluye.
  const veredictoBalanza = !muestraBalanza || resumen.balanzaAyer == null
    ? null
    : yaGuardado && bancoUsado === null
      ? { texto: 'Pendiente (falta capturar el banco)', color: 'var(--ios-secondary-label)' }
      // El corte anterior no tiene banco: su balanza lo cuenta en 0 y
      // compararla daria un sobrante falso.
      : resumen.corteAnterior?.bancoPendiente
        ? { texto: `Falta capturar el banco del ${formatoFecha(new Date(resumen.corteAnterior.fecha))}`, color: 'var(--advertencia)' }
        : describirDiferencia(diferenciaBalanza);

  return (
    <div id={elementId} style={{ display: 'grid', gap: '1rem' }}>
      {abarcaVariosDias && (
        <div className="aviso-alerta fw-600">
          ⚠ No se capturó el corte de uno o más días — este corte abarca desde el{' '}
          {formatoFecha(new Date(resumen.desde))} hasta hoy. Cada renglón de abajo indica de qué
          día es.
        </div>
      )}

      {/* Veredicto arriba de todo: para saber si cuadra sin tener que
          desplazarse por todo el detalle de abajo. */}
      <div style={{ display: 'grid', gap: 6, border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '1rem', borderRadius: 14, background: 'var(--fondo-suave)' }}>
        <h3 className="m-0">¿Cuadra el corte?</h3>
        <div className="fila-entre-centro">
          <span>Efectivo</span>
          <strong style={{ color: veredictoEfectivo.color }}>{veredictoEfectivo.texto}</strong>
        </div>
        {veredictoBanco && (
          <div className="fila-entre-centro">
            <span>Banco</span>
            <strong style={{ color: veredictoBanco.color }}>{veredictoBanco.texto}</strong>
          </div>
        )}
        {veredictoBalanza && (
          <div className="fila-entre-centro" data-html2canvas-ignore="true">
            <span>Negocio en general (balanza)</span>
            <strong style={{ color: veredictoBalanza.color }}>{veredictoBalanza.texto}</strong>
          </div>
        )}
        <p style={{ fontSize: 12, color: 'var(--ios-secondary-label)', margin: 0 }}>
          El detalle completo de cada cuadre está más abajo, junto con todo lo que se vendió, compró y
          gastó.
        </p>
      </div>

      <div className="fila-gap-075-wrap">
        <div style={{ border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '0.75rem', borderRadius: 14, flex: 1 }}>
          Efectivo{!yaGuardado && ' (lo que vas escribiendo)'}
          <div style={{ fontWeight: 700, fontSize: 18 }}>{formatoMoneda(efectivoUsado)}</div>
        </div>
        {!ocultarBanco && (
          <div style={{ border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '0.75rem', borderRadius: 14, flex: 1 }}>
            Banco{(!yaGuardado || bancoPendienteCapturando) && ' (lo que vas escribiendo)'}
            <div style={{ fontWeight: 700, fontSize: 18 }}>{bancoUsado === null ? 'Pendiente' : formatoMoneda(bancoUsado)}</div>
          </div>
        )}
      </div>

      {resumen && resumen.ventas.detalle.length > 0 && (
        <div className="tarjeta-grid-05">
          <h3>{tituloPeriodo('Ventas del día', 'Ventas del período')} ({resumen.ventas.detalle.length})</h3>
          <div className="fs-13">
            <div>Efectivo: {formatoMoneda(resumen.ventas.subtotalesPorMetodo.efectivo)}</div>
            <div>Transferencia: {formatoMoneda(resumen.ventas.subtotalesPorMetodo.transferencia)}</div>
            <div>Crédito ({tituloPeriodo('sin abono hoy', 'sin abono en el período')}): {formatoMoneda(resumen.ventas.subtotalesPorMetodo.credito)}</div>
            <div>Kilos vendidos: {formatoKg(resumen.ventas.kilosTotal)} kg</div>
            {(resumen.ventas.kilosPorProducto ?? []).map((k) => (
              <div key={k.productoId} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, paddingLeft: 10 }}>
                <span>{k.nombre}</span>
                <span>{formatoKg(k.kilos)} kg</span>
              </div>
            ))}
          </div>
          <button type="button" className="boton-secundario" onClick={() => toggleDetalle('ventas')} style={{ width: 'auto', justifySelf: 'start' }}>
            {detalleAbierto.ventas ? 'Ocultar detalle' : `Ver detalle (${resumen.ventas.detalle.length})`}
          </button>
          {detalleAbierto.ventas &&
            renderDetalleAgrupado(
              agruparPorDiaYNombre(
                resumen.ventas.detalle,
                (v) => v.fecha,
                (v) => v.cliente,
                (v) => v.metodoPago,
                (v) => v.total
              ),
              (v) => {
                const pagoMixto = v.montoEfectivo > 0 && v.montoTransferencia > 0;
                return (
                  <div
                    key={v.id}
                    onClick={() => setVentaAbierta(v.id)}
                    style={{ fontSize: 13, borderBottom: '1px solid var(--ios-separator)', paddingBottom: 4, cursor: 'pointer' }}
                  >
                    <div className="fila-entre">
                      <span>#{v.folio}{(v.kilos ?? 0) > 0 && ` · ${formatoKg(v.kilos)} kg`} · {v.vendedor} · {v.metodoPago ?? 'crédito'}</span>
                      <span>
                        {formatoMoneda(v.total)}{' '}
                        <small style={{ color: v.estadoPago === 'pagada' ? 'var(--exito)' : 'var(--peligro)' }}>
                          ({v.estadoPago === 'pagada' ? 'pagada' : `saldo ${formatoMoneda(v.saldoPendiente)}`})
                        </small>
                      </span>
                    </div>
                    {pagoMixto && (
                      <div className="t-tenue-12">
                        Efectivo: {formatoMoneda(v.montoEfectivo)} · Transferencia: {formatoMoneda(v.montoTransferencia)}
                      </div>
                    )}
                    {(v.pagosTransferencia ?? []).length > 0 && (
                      <div data-html2canvas-ignore="true" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                        {(v.pagosTransferencia ?? []).map((pt, i, arr) =>
                          pt.tieneFoto ? (
                            <span key={pt.id} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="boton-secundario"
                              style={{ width: 'auto', padding: '2px 8px', fontSize: 12 }}
                              disabled={fotoTransferencia.cargando}
                              onClick={(e) => {
                                e.stopPropagation();
                                fotoTransferencia.ver(pt.id);
                              }}
                            >
                              {arr.length > 1 ? `Ver transferencia ${i + 1}` : 'Ver transferencia'}
                            </button>
                            {esAdmin && <BotonCambiarFotoPago compacto pagoId={pt.id} />}
                            </span>
                          ) : (
                            <small key={pt.id} style={{ color: 'var(--peligro)' }}>Sin foto</small>
                          )
                        )}
                      </div>
                    )}
                  </div>
                );
              }
            )}
        </div>
      )}

      {resumen?.pagosClientes && (
        <div className="tarjeta-grid-05">
          <h3>{tituloPeriodo('Pagos de clientes recibidos hoy', 'Pagos de clientes recibidos en el período')} (cartera anterior)</h3>
          <p style={{ fontSize: 12, color: 'var(--ios-secondary-label)', margin: 0 }}>
            Abonos a notas de antes de {tituloPeriodo('hoy', 'este período')}. No incluye el pago inicial de{' '}
            {tituloPeriodo('ventas de hoy', 'ventas del período')} — ese ya se cuenta arriba, en "
            {tituloPeriodo('Ventas del día', 'Ventas del período')}".
          </p>
          <div>Total: <strong>{formatoMoneda(Number(resumen.pagosClientes.total ?? 0))}</strong></div>
          <div>Efectivo: {formatoMoneda(Number(resumen.pagosClientes.efectivo ?? 0))}</div>
          <div>Transferencia: {formatoMoneda(Number(resumen.pagosClientes.transferencia ?? 0))}</div>

          {resumen.pagosClientes.detalle.length > 0 && (
            <>
              <button type="button" className="boton-secundario" onClick={() => toggleDetalle('pagosClientes')} style={{ width: 'auto', justifySelf: 'start' }}>
                {detalleAbierto.pagosClientes ? 'Ocultar detalle' : `Ver detalle (${resumen.pagosClientes.detalle.length})`}
              </button>
              {detalleAbierto.pagosClientes && (
                <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
                  {renderDetalleAgrupado(
                    agruparPorDiaYNombre(
                      resumen.pagosClientes.detalle,
                      (p) => p.fecha,
                      (p) => p.cliente,
                      (p) => p.metodoPago,
                      (p) => p.monto
                    ),
                    (p) => (
                      <div
                        key={p.id}
                        onClick={() => setVentaAbierta(p.ventaId)}
                        style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, borderBottom: '1px solid var(--ios-separator)', paddingBottom: 4, cursor: 'pointer' }}
                      >
                        <span>
                          Venta #{p.folio} · {p.metodoPago}
                          <br />
                          <small className="t-tenue">
                            {formatoFilaFecha(p.fecha)} · registró: {p.registradoPor}
                          </small>
                          {p.metodoPago === 'transferencia' && (
                            <span data-html2canvas-ignore="true">
                              <br />
                              {p.tieneFoto === true ? (
                                <button
                                  type="button"
                                  className="boton-secundario"
                                  style={{ width: 'auto', padding: '2px 8px', fontSize: 12 }}
                                  disabled={fotoTransferencia.cargando}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    fotoTransferencia.ver(p.id);
                                  }}
                                >
                                  Ver transferencia
                                </button>
                              ) : (
                                <small style={{ color: 'var(--peligro)' }}>Sin foto</small>
                              )}
                              {p.tieneFoto === true && esAdmin && (
                                <>
                                  {' '}
                                  <BotonCambiarFotoPago compacto pagoId={p.id} />
                                </>
                              )}
                            </span>
                          )}
                        </span>
                        <strong>{formatoMoneda(p.monto)}</strong>
                      </div>
                    )
                  )}
                </div>
              )}
            </>
          )}
          {resumen.pagosClientes.detalle.length === 0 && (
            <p className="t-tenue-13">Sin pagos de clientes {tituloPeriodo('hoy', 'en el período')}.</p>
          )}
        </div>
      )}

      {resumen && resumen.compras.detalle.length > 0 && (
        <div className="tarjeta-grid-05">
          <h3>{tituloPeriodo('Compras del día', 'Compras del período')} ({resumen.compras.detalle.length})</h3>
          <div className="fs-13">
            <div>Efectivo: {formatoMoneda(resumen.compras.subtotalesPorMetodo.efectivo)}</div>
            <div>Transferencia: {formatoMoneda(resumen.compras.subtotalesPorMetodo.transferencia)}</div>
            <div>Crédito ({tituloPeriodo('sin abono hoy', 'sin abono en el período')}): {formatoMoneda(resumen.compras.subtotalesPorMetodo.credito)}</div>
          </div>
          <button type="button" className="boton-secundario" onClick={() => toggleDetalle('compras')} style={{ width: 'auto', justifySelf: 'start' }}>
            {detalleAbierto.compras ? 'Ocultar detalle' : `Ver detalle (${resumen.compras.detalle.length})`}
          </button>
          {detalleAbierto.compras &&
            renderDetalleAgrupado(
              agruparPorDiaYNombre(
                resumen.compras.detalle,
                (c) => c.fecha,
                (c) => c.proveedor,
                (c) => c.metodoPago,
                (c) => c.total
              ),
              (c) => (
                <div
                  key={c.id}
                  onClick={() => setCompraAbierta(c.id)}
                  style={{ fontSize: 13, borderBottom: '1px solid var(--ios-separator)', paddingBottom: 4, cursor: 'pointer' }}
                >
                  <div className="fila-entre">
                    <span>{c.numeroFactura || 'sin factura'} · {c.metodoPago ? etiquetaMetodoPago(c.metodoPago) : 'crédito'}</span>
                    <span>
                      {formatoMoneda(c.total)}{' '}
                      <small style={{ color: c.estadoPago === 'pagada' ? 'var(--exito)' : 'var(--peligro)' }}>
                        ({c.estadoPago === 'pagada' ? 'pagada' : `saldo ${formatoMoneda(c.saldoPendiente)}`})
                      </small>
                    </span>
                  </div>
                </div>
              )
            )}
        </div>
      )}

      {resumen && resumen.gastos.detalle.length > 0 && (
        <div className="tarjeta-grid-05">
          <h3>{tituloPeriodo('Gastos del día', 'Gastos del período')} ({resumen.gastos.detalle.length})</h3>
          <div className="fs-13">
            <div>Efectivo: {formatoMoneda(resumen.gastos.subtotalesPorMetodo.efectivo)}</div>
            <div>Transferencia: {formatoMoneda(resumen.gastos.subtotalesPorMetodo.transferencia)}</div>
            {(resumen.gastos.subtotalesPorMetodo.tarjetaCredito ?? 0) > 0 && (
              <div>Tarjeta de crédito (se paga después): {formatoMoneda(resumen.gastos.subtotalesPorMetodo.tarjetaCredito!)}</div>
            )}
          </div>
          <button type="button" className="boton-secundario" onClick={() => toggleDetalle('gastos')} style={{ width: 'auto', justifySelf: 'start' }}>
            {detalleAbierto.gastos ? 'Ocultar detalle' : `Ver detalle (${resumen.gastos.detalle.length})`}
          </button>
          {detalleAbierto.gastos &&
            resumen.gastos.detalle.map((g) => (
              <div key={g.id} onClick={() => setGastoAbierto(g)} style={{ fontSize: 13, borderBottom: '1px solid var(--ios-separator)', paddingBottom: 4, cursor: 'pointer' }}>
                <div className="fila-entre">
                  <span>
                    {g.concepto}
                    {g.tieneFoto === true && <small data-html2canvas-ignore="true" className="t-tenue"> 📎 foto</small>}
                    <br />
                    <small className="t-tenue">
                      {g.categoria}{g.proveedor ? ` · ${g.proveedor}` : ''} · {etiquetaMetodoPago(g.metodoPago)}
                    </small>
                  </span>
                  <strong>{formatoMoneda(g.monto)}</strong>
                </div>
                <small className="t-tenue">
                  {formatoFilaFecha(g.fecha)} · registró: {g.registradoPor}
                </small>
              </div>
            ))}
        </div>
      )}

      {resumen?.pagosProveedores && (
        <div className="tarjeta-grid-05">
          <h3>{tituloPeriodo('Pagos a proveedores hechos hoy', 'Pagos a proveedores hechos en el período')} (cartera anterior)</h3>
          <p style={{ fontSize: 12, color: 'var(--ios-secondary-label)', margin: 0 }}>
            Abonos a facturas de antes de {tituloPeriodo('hoy', 'este período')}. No incluye el pago inicial de{' '}
            {tituloPeriodo('compras de hoy', 'compras del período')} — ese ya se cuenta arriba, en "
            {tituloPeriodo('Compras del día', 'Compras del período')}".
          </p>
          <div>Total: <strong>{formatoMoneda(Number(resumen.pagosProveedores.total ?? 0))}</strong></div>
          <div>Efectivo: {formatoMoneda(Number(resumen.pagosProveedores.efectivo ?? 0))}</div>
          <div>Transferencia: {formatoMoneda(Number(resumen.pagosProveedores.transferencia ?? 0))}</div>

          {resumen.pagosProveedores.detalle.length > 0 && (
            <>
              <button type="button" className="boton-secundario" onClick={() => toggleDetalle('pagosProveedores')} style={{ width: 'auto', justifySelf: 'start' }}>
                {detalleAbierto.pagosProveedores ? 'Ocultar detalle' : `Ver detalle (${resumen.pagosProveedores.detalle.length})`}
              </button>
              {detalleAbierto.pagosProveedores && (
                <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
                  {renderDetalleAgrupado(
                    agruparPorDiaYNombre(
                      resumen.pagosProveedores.detalle,
                      (p) => p.fecha,
                      (p) => p.proveedor,
                      (p) => p.metodoPago,
                      (p) => p.monto
                    ),
                    (p) => (
                      <div
                        key={p.id}
                        onClick={() => setCompraAbierta(p.compraId)}
                        style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, borderBottom: '1px solid var(--ios-separator)', paddingBottom: 4, cursor: 'pointer' }}
                      >
                        <span>
                          Factura {p.numeroFactura || 'sin número'} · {p.metodoPago}
                          <br />
                          <small className="t-tenue">
                            {formatoFilaFecha(p.fecha)} · registró: {p.registradoPor}
                          </small>
                        </span>
                        <strong>{formatoMoneda(p.monto)}</strong>
                      </div>
                    )
                  )}
                </div>
              )}
            </>
          )}
          {resumen.pagosProveedores.detalle.length === 0 && (
            <p className="t-tenue-13">Sin pagos a proveedores {tituloPeriodo('hoy', 'en el período')}.</p>
          )}
        </div>
      )}

      {resumen?.depositosBanco && (
        <div className="tarjeta-grid-05">
          <h3>{tituloPeriodo('Depósitos a banco hoy', 'Depósitos a banco en el período')}</h3>
          <p style={{ fontSize: 12, color: 'var(--ios-secondary-label)', margin: 0 }}>
            Traspaso interno (efectivo → banco): ya está reflejado en los saldos del sistema, no es un gasto ni afecta la utilidad.
          </p>
          <div>Total: <strong>{formatoMoneda(Number(resumen.depositosBanco.total ?? 0))}</strong></div>

          {resumen.depositosBanco.detalle.length > 0 && (
            <>
              <button type="button" className="boton-secundario" onClick={() => toggleDetalle('depositos')} style={{ width: 'auto', justifySelf: 'start' }}>
                {detalleAbierto.depositos ? 'Ocultar detalle' : `Ver detalle (${resumen.depositosBanco.detalle.length})`}
              </button>
              {detalleAbierto.depositos && (
                <div style={{ display: 'grid', gap: 4, marginTop: 8 }}>
                  {resumen.depositosBanco.detalle.map((d) => (
                    <div
                      key={d.id}
                      onClick={() => verComprobanteDeposito(d.id)}
                      style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, borderBottom: '1px solid var(--ios-separator)', paddingBottom: 4, cursor: cargandoComprobanteDeposito ? 'wait' : 'pointer' }}
                    >
                      <span>
                        {d.notas || 'Depósito a banco'}
                        <br />
                        <small className="t-tenue">
                          {formatoFilaFecha(d.fecha)} · registró: {d.registradoPor}
                        </small>
                      </span>
                      <strong>{formatoMoneda(d.monto)}</strong>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {resumen.depositosBanco.detalle.length === 0 && (
            <p className="t-tenue-13">Sin depósitos a banco {tituloPeriodo('hoy', 'en el período')}.</p>
          )}
        </div>
      )}

      {resumen?.pagosTarjetaCredito && resumen.pagosTarjetaCredito.cantidad > 0 && (
        <div className="tarjeta-grid-05" data-html2canvas-ignore="true">
          <h3>{tituloPeriodo('Pagos a tarjeta de crédito hoy', 'Pagos a tarjeta de crédito en el período')}</h3>
          <p style={{ fontSize: 12, color: 'var(--ios-secondary-label)', margin: 0 }}>
            Salen del banco y bajan lo que se debe a la tarjeta. No son un gasto nuevo: la compra ya se contó como gasto cuando se registró.
          </p>
          <div>Total: <strong>{formatoMoneda(Number(resumen.pagosTarjetaCredito.total ?? 0))}</strong></div>
          <button type="button" className="boton-secundario" onClick={() => toggleDetalle('pagosTarjeta')} style={{ width: 'auto', justifySelf: 'start' }}>
            {detalleAbierto.pagosTarjeta ? 'Ocultar detalle' : `Ver detalle (${resumen.pagosTarjetaCredito.detalle.length})`}
          </button>
          {detalleAbierto.pagosTarjeta && (
            <div style={{ display: 'grid', gap: 4, marginTop: 8 }}>
              {resumen.pagosTarjetaCredito.detalle.map((p) => (
                <div
                  key={p.id}
                  onClick={() => p.tieneFoto && fotoPagoTarjeta.ver(p.id)}
                  style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, borderBottom: '1px solid var(--ios-separator)', paddingBottom: 4, cursor: p.tieneFoto ? (fotoPagoTarjeta.cargando ? 'wait' : 'pointer') : 'default' }}
                >
                  <span>
                    {p.notas || 'Pago de tarjeta de crédito'}
                    {p.tieneFoto && <small className="t-tenue"> 📎 foto</small>}
                    <br />
                    <small className="t-tenue">
                      {formatoFilaFecha(p.fecha)} · registró: {p.registradoPor}
                    </small>
                  </span>
                  <strong>{formatoMoneda(p.monto)}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {resumen && (resumen.canceladas.ventas.length > 0 || resumen.canceladas.compras.length > 0) && (
        <div style={{ display: 'grid', gap: '0.5rem', border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '1rem', borderRadius: 14, background: 'var(--peligro-fondo)' }}>
          <h3 style={{ color: 'var(--peligro)' }}>❌ {tituloPeriodo('Cancelado hoy', 'Cancelado en el período')}</h3>
          {resumen.canceladas.ventas.map((v) => (
            <div
              key={v.id}
              onClick={() => setVentaAbierta(v.id)}
              style={{ fontSize: 13, borderBottom: '1px solid var(--peligro-borde)', paddingBottom: 4, cursor: 'pointer' }}
            >
              <div className="fila-entre">
                <span>Venta #{v.folio} · {v.cliente}</span>
                <strong>{formatoMoneda(v.total)}</strong>
              </div>
              <small className="t-tenue">
                Original: {formatoFecha(new Date(v.fechaOriginal))} · Cancelada por {v.canceladaPor} el {formatoFechaHora(new Date(v.canceladaEn))}
              </small>
            </div>
          ))}
          {resumen.canceladas.compras.map((c) => (
            <div
              key={c.id}
              onClick={() => setCompraAbierta(c.id)}
              style={{ fontSize: 13, borderBottom: '1px solid var(--peligro-borde)', paddingBottom: 4, cursor: 'pointer' }}
            >
              <div className="fila-entre">
                <span>Compra {c.numeroFactura || 'sin factura'} · {c.proveedor}</span>
                <strong>{formatoMoneda(c.total)}</strong>
              </div>
              <small className="t-tenue">
                Original: {formatoFecha(new Date(c.fechaOriginal))} · Cancelada por {c.canceladaPor} el {formatoFechaHora(new Date(c.canceladaEn))}
              </small>
            </div>
          ))}
        </div>
      )}

      {/* Para el corte de HOY (todavia no guardado) es el saldo pendiente
          en vivo; para un corte ya guardado es la fotografia de las
          facturas pendientes que se guardo justo ESE dia -- no se
          recalcula con las facturas de hoy. */}
      {facturasPendientesMostrar.length > 0 && (
        <div className="tarjeta-grid-075">
          <div className="fila-entre">
            <h3 className="m-0">Facturas pendientes a proveedores</h3>
            <strong>{formatoMoneda(totalFacturasPendientesMostrar)}</strong>
          </div>
          {facturasPendientesMostrar.map((grupo) => (
            <div key={grupo.proveedorId} style={{ display: 'grid', gap: '0.35rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                <span>{grupo.proveedorNombre}</span>
                <span>{formatoMoneda(grupo.subtotal)}</span>
              </div>
              {grupo.facturas.map((f) => (
                <div
                  key={f.id}
                  style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--ios-secondary-label)', paddingLeft: 8 }}
                >
                  <span>
                    {f.numeroFactura || 'Sin factura'} · {formatoFecha(new Date(f.fecha))} · {f.diasAntiguedad} día{f.diasAntiguedad !== 1 ? 's' : ''}
                  </span>
                  <span>{formatoMoneda(f.saldoPendiente)}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      <div className="tarjeta-grid-05">
        <h3>Detalle del cuadre de efectivo</h3>
        {(!resumen.efectivoEsperadoPorMovimientos || efectivoAyer === null) && efectivoEsperado !== null ? (
          <>
            <div style={{ fontWeight: 700 }}>
              Efectivo que debería haber (según el sistema): {formatoMoneda(efectivoEsperado)}
            </div>
            <div>
              Efectivo que se está reportando{!yaGuardado && ' (lo que vas escribiendo)'}: <strong>{formatoMoneda(efectivoUsado)}</strong>
            </div>
            <div style={{ fontWeight: 600, color: veredictoEfectivo.color }}>{veredictoEfectivo.texto}</div>
          </>
        ) : efectivoAyer === null ? (
          <p className="t-tenue-13-m0">
            No hay un corte anterior contra el cual cuadrar (este sería el primer corte guardado).
          </p>
        ) : (
          <>
            <div>Efectivo del día anterior: {formatoMoneda(efectivoAyer)}</div>
            <div>+ Ventas del día (efectivo): {formatoMoneda(ventasEfectivo)}</div>
            <div>+ Pagos de clientes recibidos (efectivo): {formatoMoneda(pagosClientesEfectivo)}</div>
            <div>− Compras del día (efectivo): {formatoMoneda(comprasEfectivo)}</div>
            <div>− Gastos del día (efectivo): {formatoMoneda(gastosEfectivo)}</div>
            <div>− Pagos a proveedores (efectivo): {formatoMoneda(pagosProveedoresEfectivo)}</div>
            <div>− Depósitos a banco: {formatoMoneda(depositosEfectivo)}</div>
            <div style={{ fontWeight: 700, paddingTop: 4, borderTop: '1px solid var(--borde-suave)' }}>
              Efectivo que debería haber: {formatoMoneda(efectivoEsperado!)}
            </div>
            <div>
              Efectivo que se está reportando: <strong>{formatoMoneda(efectivoUsado)}</strong>
            </div>
            <div style={{ fontWeight: 600, color: veredictoEfectivo.color }}>{veredictoEfectivo.texto}</div>
          </>
        )}
      </div>

      {bancoEsperado !== null && bancoUsado !== null && (
        <div className="tarjeta-grid-05">
          <h3>Detalle del cuadre de banco</h3>
          <div style={{ fontWeight: 700 }}>
            Banco que debería haber (según el sistema): {formatoMoneda(bancoEsperado)}
          </div>
          <div>
            Banco que se está reportando{(!yaGuardado || bancoPendienteCapturando) && ' (lo que vas escribiendo)'}: <strong>{formatoMoneda(bancoUsado)}</strong>
          </div>
          <div style={{ fontWeight: 600, color: veredictoBanco!.color }}>{veredictoBanco!.texto}</div>
        </div>
      )}

      {tieneUtilidad && (
        <div data-html2canvas-ignore="true" style={{ display: 'grid', gap: '0.5rem', border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '1rem', borderRadius: 14, background: 'var(--advertencia-fondo-suave)' }}>
          <h3>Qué tan bien le fue al negocio (solo administración)</h3>
          <div>{tituloPeriodo('Ganancia de lo vendido hoy', 'Ganancia de lo vendido en el período')}: <strong>{formatoMoneda(yaGuardado ? yaGuardado.utilidadDia : resumen.utilidadDia!)}</strong></div>
          {muestraBalanza && (<>
          <div className="t-tenue-13">
            Balanza (todo lo que vale el negocio) = efectivo + banco + lo que te deben (cartera) + valor de
            inventario − lo que debes a proveedores − lo que se debe a la tarjeta de crédito
          </div>
          <div>Efectivo{!yaGuardado && ' (lo que vas escribiendo)'}: {formatoMoneda(efectivoUsado)}</div>
          <div>
            Banco{(!yaGuardado || bancoPendienteCapturando) && ' (lo que vas escribiendo)'}: {bancoUsado === null ? 'pendiente' : formatoMoneda(bancoUsado)}
          </div>
          {!yaGuardado && (
            <div>
              Cartera por cobrar: {formatoMoneda(resumen.cartera)}
              {!!resumen.carteraVencida && (
                <span className="t-tenue"> (de la cual vencida: {formatoMoneda(resumen.carteraVencida)})</span>
              )}
            </div>
          )}
          <div>Valor de inventario: {formatoMoneda(yaGuardado ? yaGuardado.valorInventario! : resumen.valorInventario!)}</div>
          {!yaGuardado && <div>Cuentas por pagar: {formatoMoneda(resumen.cuentasPorPagar)}</div>}
          {!yaGuardado && deudaTarjeta !== 0 && <div>Se debe a la tarjeta de crédito: {formatoMoneda(deudaTarjeta)}</div>}
          <div style={{ fontWeight: 700, fontSize: 16 }}>
            Valor total del negocio (balanza): {formatoMoneda(balanzaMostrada!)}
          </div>
          {yaGuardado && (
            <p style={{ fontSize: 12, color: 'var(--ios-secondary-label)', margin: 0 }}>
              Cartera y cuentas por pagar de ese día ya no se muestran por separado (cambian con el
              tiempo) — la balanza de arriba es la que quedó guardada ese día.
            </p>
          )}

          {resumen.balanzaAyer != null && (
            <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--borde-suave)' }}>
              <div className="t-tenue-13">
                Cuadre: balanza de {tituloPeriodo('ayer', 'antes del período')} ({formatoMoneda(resumen.balanzaAyer)}) +{' '}
                {tituloPeriodo('ganancia de lo vendido hoy − gastos de hoy', 'ganancia de lo vendido en el período − gastos del período')}{' '}
                = {formatoMoneda(resumen.balanzaEsperada!)} esperado
              </div>
              <div style={{ fontWeight: 600, color: veredictoBalanza!.color }}>{veredictoBalanza!.texto}</div>
            </div>
          )}
          </>)}
        </div>
      )}

      {/* la observacion va aparte para que si salga en la imagen (la tarjeta de utilidad no sale) */}
      {tieneUtilidad && yaGuardado?.observacion && (
        <div className="tarjeta-grid-05">
          <h3>Observación</h3>
          <p style={{ fontSize: 13, margin: 0, whiteSpace: 'pre-wrap' }}>{yaGuardado.observacion}</p>
        </div>
      )}

      {ventaAbierta && (
        <VentaDetalleModal ventaId={ventaAbierta} onCerrar={() => setVentaAbierta(null)} />
      )}

      {gastoAbierto && <GastoDetalleModal gasto={gastoAbierto} onCerrar={() => setGastoAbierto(null)} />}

      {fotoTransferencia.foto && (
        <div data-html2canvas-ignore="true">
          <ModalFotoComprobante foto={fotoTransferencia.foto} titulo="Comprobante de la transferencia" onCerrar={fotoTransferencia.cerrar} />
        </div>
      )}

      {fotoPagoTarjeta.foto && (
        <div data-html2canvas-ignore="true">
          <ModalFotoComprobante foto={fotoPagoTarjeta.foto} titulo="Comprobante del pago de tarjeta" onCerrar={fotoPagoTarjeta.cerrar} />
        </div>
      )}

      {mensajeFoto && (
        <div className="modal-fondo" data-html2canvas-ignore="true" onClick={() => setMensajeFoto(null)}>
          <div className="modal-contenido" onClick={(e) => e.stopPropagation()}>
            <p>{mensajeFoto}</p>
            <button type="button" onClick={() => setMensajeFoto(null)}>Entendido</button>
          </div>
        </div>
      )}

      {compraAbierta && (
        <CompraDetalleModal compraId={compraAbierta} onCerrar={() => setCompraAbierta(null)} />
      )}

      {mensajeDeposito && (
        <div className="modal-fondo" onClick={() => setMensajeDeposito(null)}>
          <div className="modal-contenido" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <p className="titulo">Depósito</p>
              <button className="boton-cerrar" onClick={() => setMensajeDeposito(null)} aria-label="Cerrar">✕</button>
            </div>
            <p>{mensajeDeposito}</p>
          </div>
        </div>
      )}

      {comprobanteDepositoAbierto && (
        <div className="modal-fondo" onClick={cerrarComprobanteDeposito}>
          <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <p className="titulo">Comprobante del depósito</p>
              <button className="boton-cerrar" onClick={cerrarComprobanteDeposito} aria-label="Cerrar">✕</button>
            </div>
            <img src={comprobanteDepositoAbierto} alt="Comprobante" style={{ maxWidth: '100%', borderRadius: 8 }} />
          </div>
        </div>
      )}
    </div>
  );
}
