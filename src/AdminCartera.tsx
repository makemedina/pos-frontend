import { coincideBusqueda } from './busqueda';
import { Icono } from './iconos';
import { useEffect, useState } from 'react';
import { formatoMoneda, etiquetaMetodoPago, formatoFecha, formatoFechaHora } from './formato';
import { exportarAExcel } from './exportarExcel';
import {
  generarImagenRecibo,
  generarPdfRecibo,
  compartirArchivo,
  CompartirCanceladoError,
  puedeCopiarImagen,
  copiarImagen,
  MENSAJE_IMAGEN_COPIADA,
} from './reciboExport';
import { ComprobantePagoModal, type DatosComprobantePago } from './ComprobantePagoModal';
import { CancelarPago, HistorialPagosAgrupados, ModalFotoComprobante, useCancelarConPin, useVerFotoComprobante } from './pagosCompartidos';
import {
  obtenerResumenCartera,
  cambiarNotaVencida,
  obtenerNotasCliente,
  obtenerPagosDeNota,
  obtenerPagosDeCliente,
  cancelarGrupoPago,
  registrarPagoVenta,
  registrarPagoMultiNota,
  cancelarPagoVenta,
  obtenerSaldoAFavor,
  obtenerComprobantePagoPorGrupo,
  obtenerComprobanteFotoPago,
  obtenerFotoAnteriorCambio,
  subirComprobantePagoVenta,
  cambiarComprobantePagoVenta,
  type ClienteCartera,
  type NotaCartera,
  type PagoNota,
  type GrupoPagoCliente,
} from './api';
import { favorParaCompletar, repartirSobrante, totalesCartera } from './totalesCartera';

interface Props {
  onCerrar: () => void;
  // Cartera vencida: misma pantalla, pero solo notas de +1 año o saldo heredado.
  vencida?: boolean;
  // Solo el administrador puede cambiar la foto de una transferencia.
  esAdmin?: boolean;
}

type Nivel = 'clientes' | 'notas' | 'pagos' | 'historialPagos';

const ELEMENT_ID_REPORTE_CARTERA = 'cartera-reporte';
const ELEMENT_ID_REPORTE_NOTAS_CLIENTE = 'cartera-notas-cliente-reporte';

export function AdminCartera({ onCerrar, vencida = false, esAdmin = false }: Props) {
  // Cada modo muestra solo sus notas: Cartera las vigentes (y pagadas) y
  // Cartera vencida solo las vencidas (ver whereNotaVencida en el backend).
  async function notasDelCliente(clienteId: string, incluirPagadas: boolean) {
    const lista = await obtenerNotasCliente(clienteId, incluirPagadas);
    return lista.filter((n) => !!n.vencida === vencida);
  }

  const [nivel, setNivel] = useState<Nivel>('clientes');
  const [mensaje, setMensaje] = useState<string | null>(null);
  const cancelarUnPago = useCancelarConPin(setMensaje);
  const cancelarGrupo = useCancelarConPin(setMensaje);
  const fotoComprobante = useVerFotoComprobante(obtenerComprobanteFotoPago, setMensaje);
  const fotoAnterior = useVerFotoComprobante(obtenerFotoAnteriorCambio, setMensaje);
  const [busquedaCartera, setBusquedaCartera] = useState('');
  const [ocultarSinSaldo, setOcultarSinSaldo] = useState(false);
  const [comprobanteActivo, setComprobanteActivo] = useState<DatosComprobantePago | null>(null);
  const [exportando, setExportando] = useState(false);
  const [cargando, setCargando] = useState(true);

  // Reporte de cartera (nivel 1) como imagen o PDF -- mismo patron que el
  // corte de caja (AdminCorteCaja.tsx): generar y compartir van separados
  // a proposito, porque si se comparte justo despues de generar (que
  // tarda un momento en el celular), el navegador ya no lo reconoce como
  // accion directa del usuario.
  const [exportandoFormato, setExportandoFormato] = useState<'imagen' | 'pdf' | null>(null);
  const [imagenCarteraBlob, setImagenCarteraBlob] = useState<Blob | null>(null);
  const [pdfCarteraBlob, setPdfCarteraBlob] = useState<Blob | null>(null);

  // Mismo patron, pero para el reporte de UN cliente (nivel 2) -- estado
  // separado para que cambiar de cliente o volver al nivel 1 no deje un
  // boton de "Compartir" apuntando a un archivo de otro cliente.
  const [exportandoFormatoNotas, setExportandoFormatoNotas] = useState<'imagen' | 'pdf' | null>(null);
  const [imagenNotasBlob, setImagenNotasBlob] = useState<Blob | null>(null);
  const [pdfNotasBlob, setPdfNotasBlob] = useState<Blob | null>(null);

  // Nivel 1: clientes
  const [clientes, setClientes] = useState<ClienteCartera[]>([]);
  // Si no cargo, no se muestra un total de $0 que seria falso.
  const [errorClientes, setErrorClientes] = useState(false);
  // Solo en Cartera: lo vencido, para sumar toda la cartera. null = no se pudo cargar.
  const [clientesVencida, setClientesVencida] = useState<ClienteCartera[] | null>(null);

  // Nivel 2: notas de un cliente
  const [clienteElegido, setClienteElegido] = useState<ClienteCartera | null>(null);
  const [notas, setNotas] = useState<NotaCartera[]>([]);
  const [verPagadas, setVerPagadas] = useState(false);
  // Sacar una nota de cartera vencida a mano (o regresarla).
  const [confirmandoCambioVencida, setConfirmandoCambioVencida] = useState(false);
  const [cambiandoVencida, setCambiandoVencida] = useState(false);

  // Pago repartido entre varias notas (desde el nivel de notas). El
  // importe recibido tambien se puede repartir entre efectivo y
  // transferencia, igual que el abono a una sola nota.
  const [mostrarPagoMultiple, setMostrarPagoMultiple] = useState(false);
  const [efectivoPagoMultiple, setEfectivoPagoMultiple] = useState('');
  const [transferenciaPagoMultiple, setTransferenciaPagoMultiple] = useState('');
  // Completar el pago con el saldo a favor del cliente (saldoFavorDisponible).
  const [usarFavorMultiple, setUsarFavorMultiple] = useState(false);
  const [asignacionesPago, setAsignacionesPago] = useState<Record<string, string>>({});
  const [guardandoPagoMultiple, setGuardandoPagoMultiple] = useState(false);
  const [guardandoPago, setGuardandoPago] = useState(false);
  // Foto del comprobante -- obligatoria solo si hay monto en transferencia
  // (ver validacion en el backend). Un estado para cada formulario, para
  // que no se mezclen entre el pago multiple y el de una sola nota.
  const [fotoComprobantePagoMultiple, setFotoComprobantePagoMultiple] = useState<File | null>(null);
  const [fotoComprobantePago, setFotoComprobantePago] = useState<File | null>(null);
  const [subiendoFotoPagoId, setSubiendoFotoPagoId] = useState<string | null>(null);

  // Nivel 3: pagos de una nota + formulario de abono
  const [notaElegida, setNotaElegida] = useState<NotaCartera | null>(null);
  const [saldoFavorDisponible, setSaldoFavorDisponible] = useState(0);
  const [pagos, setPagos] = useState<PagoNota[]>([]);
  // El abono se puede repartir entre efectivo y transferencia (ej. $300
  // en efectivo + $200 por transferencia), igual que el pago inicial de
  // una venta nueva en Checkout.
  const [montoEfectivo, setMontoEfectivo] = useState('');
  const [montoTransferencia, setMontoTransferencia] = useState('');
  const [montoSaldoFavor, setMontoSaldoFavor] = useState('');

  // Cancelar un pago ya registrado

  // Nivel "historialPagos": TODOS los pagos que ha hecho el cliente, sin
  // importar a que nota(s) hayan cubierto -- para poder cancelar un pago
  // completo (todas las notas que abarco) desde un solo lugar, en vez de
  // tener que entrar nota por nota.
  const [gruposPago, setGruposPago] = useState<GrupoPagoCliente[]>([]);

  useEffect(() => {
    cargarClientes();
  }, []);

  useEffect(() => {
    if (nivel === 'notas' && clienteElegido) cargarNotas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verPagadas]);

  // Si cambia el filtro o se recargan los clientes, la imagen/PDF ya
  // generados quedaron desactualizados -- hay que generarlos de nuevo.
  useEffect(() => {
    setImagenCarteraBlob(null);
    setPdfCarteraBlob(null);
  }, [busquedaCartera, ocultarSinSaldo, clientes]);

  // Mismo criterio para el reporte de un cliente especifico: si cambian
  // sus notas (otro cliente, se prendio/apago "ver pagadas", se registro
  // un pago) la imagen/PDF ya generados quedaron desactualizados.
  useEffect(() => {
    setImagenNotasBlob(null);
    setPdfNotasBlob(null);
  }, [clienteElegido, notas]);

  async function cargarClientes() {
    setCargando(true);
    try {
      const [data, dataVencida] = await Promise.all([
        obtenerResumenCartera(vencida),
        vencida ? null : obtenerResumenCartera(true).catch(() => null),
      ]);
      setClientes(data);
      setClientesVencida(dataVencida);
      setErrorClientes(false);
    } catch {
      setErrorClientes(true);
      setMensaje('No se pudo cargar la cartera.');
    } finally {
      setCargando(false);
    }
  }

  async function abrirCliente(c: ClienteCartera) {
    setClienteElegido(c);
    setVerPagadas(false);
    setMostrarPagoMultiple(false);
    setAsignacionesPago({});
    setNivel('notas');
    setCargando(true);
    try {
      const data = await notasDelCliente(c.id, false);
      setNotas(data);
    } catch {
      setMensaje('No se pudieron cargar las notas de este cliente.');
    } finally {
      setCargando(false);
    }
  }

  async function cargarNotas() {
    if (!clienteElegido) return;
    setCargando(true);
    try {
      const data = await notasDelCliente(clienteElegido.id, verPagadas);
      setNotas(data);
    } catch {
      setMensaje('No se pudieron cargar las notas de este cliente.');
    } finally {
      setCargando(false);
    }
  }

  async function abrirNota(n: NotaCartera) {
    setNotaElegida(n);
    setConfirmandoCambioVencida(false);
    setMontoEfectivo('');
    setMontoTransferencia('');
    setMontoSaldoFavor('');
    setMostrarPagoMultiple(false);
    cancelarUnPago.cerrar();
    setNivel('pagos');
    setCargando(true);
    if (clienteElegido) obtenerSaldoAFavor(clienteElegido.id).then(setSaldoFavorDisponible);
    try {
      const data = await obtenerPagosDeNota(n.id);
      setPagos(data);
    } catch {
      setMensaje('No se pudo cargar el historial de pagos.');
    } finally {
      setCargando(false);
    }
  }

  function volverAClientes() {
    setNivel('clientes');
    setClienteElegido(null);
    setNotas([]);
    setMostrarPagoMultiple(false);
    setAsignacionesPago({});
    cargarClientes();
  }

  function abrirPagoMultiple() {
    setAsignacionesPago({});
    setEfectivoPagoMultiple('');
    setTransferenciaPagoMultiple('');
    setFotoComprobantePagoMultiple(null);
    setUsarFavorMultiple(false);
    setSaldoFavorDisponible(0);
    if (clienteElegido) obtenerSaldoAFavor(clienteElegido.id).then(setSaldoFavorDisponible).catch(() => {});
    setMostrarPagoMultiple(true);
  }

  function cerrarPagoMultiple() {
    setMostrarPagoMultiple(false);
    setAsignacionesPago({});
    setEfectivoPagoMultiple('');
    setTransferenciaPagoMultiple('');
    setFotoComprobantePagoMultiple(null);
  }

  function actualizarAsignacion(notaId: string, valor: string) {
    setAsignacionesPago((prev) => ({ ...prev, [notaId]: valor }));
  }

  // Marcar/desmarcar una nota en el checklist: al marcarla se rellena su
  // recuadro con el saldo pendiente de esa nota (editable despues); al
  // desmarcarla se le quita cualquier monto que tuviera asignado.
  //
  // Excepcion: si esta es la ULTIMA nota que faltaba marcar y el importe
  // del pago alcanza para mas de lo que esta nota debe, se le asigna TODO
  // lo que sobra (no solo su saldo) -- asi el excedente queda registrado
  // como saldo a favor en esa nota, en vez de quedarse sin aplicar. Sin
  // esto, marcar la unica nota pendiente con un pago de $3,016 sobre una
  // deuda de $3,015.89 dejaba los 11 centavos "por distribuir" pero
  // nunca se guardaban en ningun lado.
  function toggleNotaPago(n: NotaCartera) {
    setAsignacionesPago((prev) => {
      if (n.id in prev) {
        const { [n.id]: _omitida, ...resto } = prev;
        return resto;
      }
      const quedanSinMarcar = notasPendientesPago.some((m) => m.id !== n.id && !(m.id in prev));
      const restante = Math.round((dineroPagoMultiple - totalCapturadoPago) * 100) / 100;
      const monto = !quedanSinMarcar && restante > n.saldoPendiente ? restante : n.saldoPendiente;
      return { ...prev, [n.id]: String(monto) };
    });
  }

  const notasPendientesPago = notas.filter((n) => n.saldoPendiente > 0);
  const totalCapturadoPago = notasPendientesPago.reduce(
    (acc, n) => acc + (Number(asignacionesPago[n.id]) || 0),
    0
  );
  const dineroPagoMultiple = (Number(efectivoPagoMultiple) || 0) + (Number(transferenciaPagoMultiple) || 0);
  // El saldo a favor solo cubre lo que el dinero no alcanza a pagar.
  const favorPagoMultiple = usarFavorMultiple
    ? favorParaCompletar(
        saldoFavorDisponible,
        dineroPagoMultiple,
        notasPendientesPago.map((n) => ({ asignado: Number(asignacionesPago[n.id]) || 0, saldo: n.saldoPendiente }))
      )
    : 0;
  // Con todas las notas cubiertas, lo que sobra queda como saldo a favor.
  const { montos: montosPagoMultiple, aFavor: quedaAFavorMultiple } = repartirSobrante(
    dineroPagoMultiple + favorPagoMultiple,
    notasPendientesPago.map((n) => ({ asignado: Number(asignacionesPago[n.id]) || 0, saldo: n.saldoPendiente }))
  );
  const totalAsignadoPago = montosPagoMultiple.reduce((acc, m) => acc + m, 0);
  const quedanNotasSinCubrir = notasPendientesPago.some((n, i) => montosPagoMultiple[i] < n.saldoPendiente);
  const restantePorDistribuir = Math.round((dineroPagoMultiple + favorPagoMultiple - totalAsignadoPago) * 100) / 100;

  async function handlePagoMultiple(e: React.FormEvent) {
    e.preventDefault();
    if (!clienteElegido) return;

    const asignaciones = notasPendientesPago
      .map((n, i) => ({ ventaId: n.id, monto: montosPagoMultiple[i] }))
      .filter((a) => a.monto > 0);

    if (asignaciones.length === 0) {
      setMensaje('Asigna un monto mayor a cero a al menos una nota.');
      return;
    }

    const pagos = [
      { monto: favorPagoMultiple, metodoPago: 'saldo_favor' },
      { monto: Number(efectivoPagoMultiple) || 0, metodoPago: 'efectivo' },
      { monto: Number(transferenciaPagoMultiple) || 0, metodoPago: 'transferencia' },
    ].filter((p) => p.monto > 0);

    if (pagos.length === 0) {
      setMensaje('Captura un monto en efectivo o transferencia, o usa el saldo a favor.');
      return;
    }
    if (Number(transferenciaPagoMultiple) > 0 && !fotoComprobantePagoMultiple) {
      setMensaje('Sube la foto del comprobante de la transferencia antes de guardar.');
      return;
    }

    setGuardandoPagoMultiple(true);
    try {
      const resultado = await registrarPagoMultiNota(clienteElegido.id, asignaciones, pagos, fotoComprobantePagoMultiple ?? undefined);
      setComprobanteActivo({
        folioNota: resultado.detalle.map((d) => d.folio).join(', '),
        clienteNombre: clienteElegido.nombre,
        clienteTelefono: clienteElegido.telefono,
        monto: resultado.totalPagado,
        metodoPago: pagos.map((p) => etiquetaMetodoPago(p.metodoPago)).join(', '),
        fecha: formatoFechaHora(new Date()),
        saldoNotaRestante: 0,
        saldoTotalCliente: resultado.saldoTotalCliente,
        detalleNotas: resultado.detalle.map((d) => ({
          folio: d.folio,
          monto: d.monto,
          saldoRestante: d.saldoNotaRestante,
        })),
      });
      cerrarPagoMultiple();
      await cargarNotas();
    } catch (err: any) {
      if (err.code === 'MONTO_INVALIDO' || err.code === 'SALDO_A_FAVOR_INSUFICIENTE') {
        setMensaje(err.error || 'El monto del pago no es valido.');
      } else if (err.code === 'FOTO_REQUERIDA' || err.code === 'FOTO_INVALIDA' || err.code === 'ALMACENAMIENTO_NO_CONFIGURADO') {
        setMensaje(err.error || 'No se pudo subir la foto del comprobante.');
      } else {
        setMensaje('No se pudo registrar el pago.');
      }
    } finally {
      setGuardandoPagoMultiple(false);
    }
  }

  async function moverNotaVencida(n: NotaCartera, aVencida: boolean) {
    setCambiandoVencida(true);
    try {
      await cambiarNotaVencida(n.id, aVencida);
      setConfirmandoCambioVencida(false);
      setMensaje(
        aVencida
          ? `La venta #${n.folio} regresó a Cartera vencida.`
          : `La venta #${n.folio} salió de Cartera vencida y ya aparece en Cartera.`
      );
      volverANotas();
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo cambiar la nota.');
    } finally {
      setCambiandoVencida(false);
    }
  }

  function volverANotas() {
    setConfirmandoCambioVencida(false);
    setNivel('notas');
    setNotaElegida(null);
    setPagos([]);
    cargarNotas();
  }

  async function abrirHistorialPagos() {
    if (!clienteElegido) return;
    cancelarGrupo.cerrar();
    setNivel('historialPagos');
    setCargando(true);
    try {
      const data = await obtenerPagosDeCliente(clienteElegido.id);
      setGruposPago(data);
    } catch {
      setMensaje('No se pudo cargar el historial de pagos del cliente.');
    } finally {
      setCargando(false);
    }
  }

  function volverANotasDesdeHistorial() {
    setNivel('notas');
    setGruposPago([]);
    cargarNotas();
  }

  async function confirmarCancelarGrupo(grupoKey: string) {
    if (!clienteElegido) return;
    await cancelarGrupo.confirmar(() => cancelarGrupoPago(grupoKey), {
      mensajeOk: 'Pago cancelado. Las notas que cubría vuelven a quedar con saldo pendiente.',
      despues: async () => setGruposPago(await obtenerPagosDeCliente(clienteElegido.id)),
    });
  }

  // Reimprime el comprobante tal como se genero la primera vez -- si el
  // pago se repartio entre varias notas, se reconstruye ese desglose
  // completo (no solo la parte de la nota que se esta viendo). Los pagos
  // de antes de que existiera grupoPagoId no tienen ese dato, asi que
  // caen al comportamiento viejo: solo la parte de esta nota.
  // Pega la foto a un pago por transferencia que no la tenia (cobrado al
  // hacer la venta, o sin conexion). Si el pago se repartio entre varias
  // notas, la foto queda en todas.
  async function agregarFotoAPago(pagoId: string, archivo: File) {
    setSubiendoFotoPagoId(pagoId);
    setMensaje(null);
    try {
      await subirComprobantePagoVenta(pagoId, archivo);
      if (notaElegida) setPagos(await obtenerPagosDeNota(notaElegida.id));
      setMensaje('Foto de la transferencia guardada.');
    } catch (err: any) {
      setMensaje(err?.error || 'No se pudo guardar la foto de la transferencia.');
    } finally {
      setSubiendoFotoPagoId(null);
    }
  }

  // Reemplaza la foto de un pago que ya la tenia (solo administrador).
  async function cambiarFotoDePago(pagoId: string, archivo: File) {
    if (!window.confirm('¿Cambiar la foto de esta transferencia? La foto anterior se reemplaza.')) return;
    setSubiendoFotoPagoId(pagoId);
    setMensaje(null);
    try {
      await cambiarComprobantePagoVenta(pagoId, archivo);
      if (notaElegida) setPagos(await obtenerPagosDeNota(notaElegida.id));
      setMensaje('Foto de la transferencia cambiada.');
    } catch (err: any) {
      setMensaje(err?.error || err?.message || 'No se pudo cambiar la foto de la transferencia.');
    } finally {
      setSubiendoFotoPagoId(null);
    }
  }

  async function reimprimirComprobante(p: PagoNota) {
    if (p.grupoPagoId) {
      try {
        const reconstruido = await obtenerComprobantePagoPorGrupo(p.grupoPagoId);
        setComprobanteActivo({
          ...reconstruido,
          clienteTelefono: reconstruido.clienteTelefono ?? undefined,
          fecha: formatoFechaHora(new Date(reconstruido.fecha)),
        });
        return;
      } catch {
        setMensaje('No se pudo reconstruir el comprobante completo, se muestra solo esta nota.');
      }
    }
    if (!notaElegida || !clienteElegido) return;
    setComprobanteActivo({
      folioNota: notaElegida.folio,
      clienteNombre: clienteElegido.nombre,
      clienteTelefono: clienteElegido.telefono,
      monto: p.monto,
      metodoPago: p.metodoPago,
      fecha: formatoFechaHora(new Date(p.fecha)),
      saldoNotaRestante: notaElegida.saldoPendiente,
      saldoTotalCliente: clienteElegido.saldoTotal,
    });
  }

  const totalAbono = (Number(montoEfectivo) || 0) + (Number(montoTransferencia) || 0) + (Number(montoSaldoFavor) || 0);
  const quedaAFavorAbono = notaElegida
    ? repartirSobrante(totalAbono, [{ asignado: totalAbono, saldo: Math.max(0, notaElegida.saldoPendiente) }]).aFavor
    : 0;

  async function handlePago(e: React.FormEvent) {
    e.preventDefault();
    if (!notaElegida || guardandoPago) return;

    const partes: { monto: number; metodoPago: string }[] = [];
    if (Number(montoEfectivo) > 0) partes.push({ monto: Number(montoEfectivo), metodoPago: 'efectivo' });
    if (Number(montoTransferencia) > 0) partes.push({ monto: Number(montoTransferencia), metodoPago: 'transferencia' });
    if (Number(montoSaldoFavor) > 0) partes.push({ monto: Number(montoSaldoFavor), metodoPago: 'saldo_favor' });
    if (partes.length === 0) {
      setMensaje('Captura al menos un monto mayor a cero.');
      return;
    }
    if (Number(montoTransferencia) > 0 && !fotoComprobantePago) {
      setMensaje('Sube la foto del comprobante de la transferencia antes de guardar.');
      return;
    }
    const montoTotal = partes.reduce((acc, p) => acc + p.monto, 0);

    setGuardandoPago(true);
    try {
      const resultado = await registrarPagoVenta(notaElegida.id, partes, fotoComprobantePago ?? undefined);
      setMensaje(`Pago registrado para la venta #${notaElegida.folio}`);
      setComprobanteActivo({
        folioNota: notaElegida.folio,
        clienteNombre: clienteElegido!.nombre,
        clienteTelefono: clienteElegido!.telefono,
        monto: montoTotal,
        metodoPago: partes.map((p) => etiquetaMetodoPago(p.metodoPago)).join(', '),
        fecha: formatoFechaHora(new Date()),
        saldoNotaRestante: Number(resultado.saldoNotaRestante ?? 0),
        saldoTotalCliente: Number(resultado.saldoTotalCliente ?? 0),
      });
      setMontoEfectivo('');
      setMontoTransferencia('');
      setMontoSaldoFavor('');
      setFotoComprobantePago(null);
      // Refresca la nota (saldo actualizado) y su historial de pagos. Si la
      // nota quedo pagada (o con saldo a favor) y "ver tambien pagadas" esta
      // apagado, ya no viene en notaData -- se usa el saldo que ya sabemos
      // por el resultado del pago en vez de dejar la nota en null (eso
      // rompia la pantalla mostrando "Venta #undefined").
      const [notaData, pagosData] = await Promise.all([
        notasDelCliente(clienteElegido!.id, verPagadas),
        obtenerPagosDeNota(notaElegida.id),
      ]);
      const saldoNotaRestante = Number(resultado.saldoNotaRestante ?? 0);
      const notaActualizada = notaData.find((n) => n.id === notaElegida.id) ?? {
        ...notaElegida,
        saldoPendiente: saldoNotaRestante,
        estadoPago: saldoNotaRestante <= 0 ? 'pagada' : 'parcial',
      };
      setNotaElegida(notaActualizada);
      setNotas(notaData);
      setPagos(pagosData);
    } catch (err: any) {
      if (err.code === 'MONTO_INVALIDO' || err.code === 'SALDO_A_FAVOR_INSUFICIENTE') {
        setMensaje(err.error || 'El monto del pago no es valido.');
      } else if (err.code === 'FOTO_REQUERIDA' || err.code === 'FOTO_INVALIDA' || err.code === 'ALMACENAMIENTO_NO_CONFIGURADO') {
        setMensaje(err.error || 'No se pudo subir la foto del comprobante.');
      } else {
        setMensaje('No se pudo registrar el pago.');
      }
    } finally {
      setGuardandoPago(false);
    }
  }

  async function confirmarCancelarPago(pagoId: string) {
    if (!notaElegida || !clienteElegido) return;
    await cancelarUnPago.confirmar(() => cancelarPagoVenta(notaElegida.id, pagoId), {
      mensajeOk: 'Pago cancelado.',
      despues: async () => {
        const [notaData, pagosData] = await Promise.all([
          notasDelCliente(clienteElegido.id, verPagadas),
          obtenerPagosDeNota(notaElegida.id),
        ]);
        setNotaElegida(notaData.find((n) => n.id === notaElegida.id) ?? null);
        setNotas(notaData);
        setPagos(pagosData);
      },
    });
  }

  const clientesFiltrados = clientes.filter((c) => {
    if (ocultarSinSaldo && c.saldoTotal === 0) return false;
    return coincideBusqueda(busquedaCartera, [c.nombre, c.telefono], [c.saldoTotal]);
  });
  const totalCartera = clientesFiltrados.reduce((acc, c) => acc + c.saldoTotal, 0);
  // El de arriba es de toda la cartera: no cambia con la busqueda.
  const totales = totalesCartera(clientes);
  const totalVencida = clientesVencida && totalesCartera(clientesVencida).porCobrar;

  async function exportar() {
    setExportando(true);
    setMensaje(null);
    try {
      // Una fila por NOTA pendiente (no un total por cliente): se trae
      // cada cliente con deuda y se piden sus notas una por una.
      const clientesConDeuda = clientes.filter((c) => c.saldoTotal > 0);
      const listasDeNotas = await Promise.all(
        clientesConDeuda.map((c) => notasDelCliente(c.id, false))
      );

      const filas = clientesConDeuda.flatMap((c, idx) =>
        listasDeNotas[idx].map((n) => ({
          Cliente: c.nombre,
          Telefono: c.telefono,
          Folio: n.folio,
          Fecha: formatoFecha(new Date(n.fecha)),
          Total: n.total,
          'Saldo pendiente': n.saldoPendiente,
          Estado: n.estadoPago,
        }))
      );

      await exportarAExcel(filas, vencida ? 'cartera-vencida-notas' : 'cartera-notas-pendientes');
    } catch {
      setMensaje('No se pudo generar el reporte de cartera.');
    } finally {
      setExportando(false);
    }
  }

  async function generarImagenCartera() {
    setExportandoFormato('imagen');
    setMensaje(null);
    try {
      setImagenCarteraBlob(await generarImagenRecibo(ELEMENT_ID_REPORTE_CARTERA));
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo generar la imagen de la cartera.');
    } finally {
      setExportandoFormato(null);
    }
  }

  async function compartirImagenCartera() {
    if (!imagenCarteraBlob) return;
    try {
      await compartirArchivo(imagenCarteraBlob, 'cartera.png', 'image/png');
    } catch (err: any) {
      if (!(err instanceof CompartirCanceladoError)) {
        setMensaje(err?.message || 'No se pudo compartir la imagen.');
      }
    }
  }

  async function copiarImagenCartera() {
    if (!imagenCarteraBlob) return;
    try {
      await copiarImagen(imagenCarteraBlob);
      setMensaje(MENSAJE_IMAGEN_COPIADA);
    } catch {
      setMensaje('No se pudo copiar la imagen. Usa "Compartir imagen".');
    }
  }

  async function generarPdfCartera() {
    setExportandoFormato('pdf');
    setMensaje(null);
    try {
      setPdfCarteraBlob(await generarPdfRecibo(ELEMENT_ID_REPORTE_CARTERA));
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo generar el PDF de la cartera.');
    } finally {
      setExportandoFormato(null);
    }
  }

  async function compartirPdfCartera() {
    if (!pdfCarteraBlob) return;
    try {
      await compartirArchivo(pdfCarteraBlob, 'cartera.pdf', 'application/pdf');
    } catch (err: any) {
      if (!(err instanceof CompartirCanceladoError)) {
        setMensaje(err?.message || 'No se pudo compartir el PDF.');
      }
    }
  }

  async function generarImagenNotas() {
    if (!clienteElegido) return;
    setExportandoFormatoNotas('imagen');
    setMensaje(null);
    try {
      setImagenNotasBlob(await generarImagenRecibo(ELEMENT_ID_REPORTE_NOTAS_CLIENTE));
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo generar la imagen.');
    } finally {
      setExportandoFormatoNotas(null);
    }
  }

  async function compartirImagenNotas() {
    if (!imagenNotasBlob || !clienteElegido) return;
    try {
      await compartirArchivo(imagenNotasBlob, `cartera-${clienteElegido.nombre}.png`, 'image/png');
    } catch (err: any) {
      if (!(err instanceof CompartirCanceladoError)) {
        setMensaje(err?.message || 'No se pudo compartir la imagen.');
      }
    }
  }

  async function copiarImagenNotas() {
    if (!imagenNotasBlob) return;
    try {
      await copiarImagen(imagenNotasBlob);
      setMensaje(MENSAJE_IMAGEN_COPIADA);
    } catch {
      setMensaje('No se pudo copiar la imagen. Usa "Compartir imagen".');
    }
  }

  async function generarPdfNotas() {
    if (!clienteElegido) return;
    setExportandoFormatoNotas('pdf');
    setMensaje(null);
    try {
      setPdfNotasBlob(await generarPdfRecibo(ELEMENT_ID_REPORTE_NOTAS_CLIENTE));
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo generar el PDF.');
    } finally {
      setExportandoFormatoNotas(null);
    }
  }

  async function compartirPdfNotas() {
    if (!pdfNotasBlob || !clienteElegido) return;
    try {
      await compartirArchivo(pdfNotasBlob, `cartera-${clienteElegido.nombre}.pdf`, 'application/pdf');
    } catch (err: any) {
      if (!(err instanceof CompartirCanceladoError)) {
        setMensaje(err?.message || 'No se pudo compartir el PDF.');
      }
    }
  }

  // Exporta las notas del cliente que se esta viendo (nivel 2). Usa lo
  // que ya esta cargado en pantalla -- si "Ver tambien las notas ya
  // pagadas" esta prendido, el reporte tambien las incluye; si no, solo
  // salen las pendientes.
  async function exportarNotasCliente() {
    if (!clienteElegido) return;
    setExportando(true);
    setMensaje(null);
    try {
      const filas = notas.map((n) => ({
        Cliente: clienteElegido.nombre,
        Telefono: clienteElegido.telefono,
        Folio: n.folio,
        Fecha: formatoFecha(new Date(n.fecha)),
        Total: n.total,
        'Saldo pendiente': n.saldoPendiente,
        Estado: n.estadoPago,
      }));
      const nombreArchivo = `cartera-${clienteElegido.nombre.trim().toLowerCase().replace(/\s+/g, '-')}`;
      await exportarAExcel(filas, nombreArchivo);
    } catch {
      setMensaje('No se pudo generar el reporte de este cliente.');
    } finally {
      setExportando(false);
    }
  }

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla contenido-760">
        <div className="fila-entre-centro cartera-encabezado">
          <h2>
            {nivel === 'clientes' && (vencida ? 'Cartera vencida' : 'Cartera')}
            {nivel === 'notas' && `Notas de ${clienteElegido?.nombre}`}
            {nivel === 'pagos' && `Venta #${notaElegida?.folio}`}
            {nivel === 'historialPagos' && `Pagos de ${clienteElegido?.nombre}`}
          </h2>
          <div className="fila-gap-8">
            {nivel === 'clientes' && clientesFiltrados.length > 0 && (
              <>
                <button onClick={exportar} disabled={exportando}>
                  {exportando ? 'Generando...' : <><Icono nombre="tabla" size={16} /> Excel</>}
                </button>
                {!imagenCarteraBlob ? (
                  <button onClick={generarImagenCartera} disabled={!!exportandoFormato}>
                    {exportandoFormato === 'imagen' ? 'Generando...' : <><Icono nombre="imagen" size={16} /> Imagen</>}
                  </button>
                ) : (
                  <>
                    <button onClick={compartirImagenCartera}><Icono nombre="compartir" size={16} /> Compartir imagen</button>
                    {puedeCopiarImagen() && <button onClick={copiarImagenCartera}><Icono nombre="copiar" size={16} /> Copiar imagen</button>}
                  </>
                )}
                {!pdfCarteraBlob ? (
                  <button onClick={generarPdfCartera} disabled={!!exportandoFormato}>
                    {exportandoFormato === 'pdf' ? 'Generando...' : <><Icono nombre="documento" size={16} /> PDF</>}
                  </button>
                ) : (
                  <button onClick={compartirPdfCartera}><Icono nombre="compartir" size={16} /> Compartir PDF</button>
                )}
              </>
            )}
            {nivel === 'notas' && notas.length > 0 && (
              <>
                <button onClick={exportarNotasCliente} disabled={exportando}>
                  {exportando ? 'Generando...' : <><Icono nombre="tabla" size={16} /> Excel</>}
                </button>
                {!imagenNotasBlob ? (
                  <button onClick={generarImagenNotas} disabled={!!exportandoFormatoNotas}>
                    {exportandoFormatoNotas === 'imagen' ? 'Generando...' : <><Icono nombre="imagen" size={16} /> Imagen</>}
                  </button>
                ) : (
                  <>
                    <button onClick={compartirImagenNotas}><Icono nombre="compartir" size={16} /> Compartir imagen</button>
                    {puedeCopiarImagen() && <button onClick={copiarImagenNotas}><Icono nombre="copiar" size={16} /> Copiar imagen</button>}
                  </>
                )}
                {!pdfNotasBlob ? (
                  <button onClick={generarPdfNotas} disabled={!!exportandoFormatoNotas}>
                    {exportandoFormatoNotas === 'pdf' ? 'Generando...' : <><Icono nombre="documento" size={16} /> PDF</>}
                  </button>
                ) : (
                  <button onClick={compartirPdfNotas}><Icono nombre="compartir" size={16} /> Compartir PDF</button>
                )}
              </>
            )}
            <button onClick={onCerrar}>Cerrar</button>
          </div>
        </div>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

        {cargando && <p>Cargando...</p>}

        {/* ---------- NIVEL 1: CLIENTES ---------- */}
        {!cargando && nivel === 'clientes' && (
          <>
            {!errorClientes && (
              <div className="cartera-total">
                {vencida ? (
                  <div className="cartera-total-suma">
                    <span>Total vencido</span>
                    <strong>{formatoMoneda(totales.porCobrar)}</strong>
                  </div>
                ) : (
                  <>
                    <div>
                      <span>Cartera</span>
                      <span>{formatoMoneda(totales.porCobrar)}</span>
                    </div>
                    <div>
                      <span>Cartera vencida</span>
                      <span>{totalVencida === null ? 'No se pudo cargar' : formatoMoneda(totalVencida)}</span>
                    </div>
                    {totalVencida !== null && (
                      <div className="cartera-total-suma">
                        <span>Toda la cartera</span>
                        <strong>{formatoMoneda(Math.round((totales.porCobrar + totalVencida) * 100) / 100)}</strong>
                      </div>
                    )}
                  </>
                )}
                {totales.aFavor > 0 && (
                  <span className="t-tenue-13">
                    No se restan saldos a favor de clientes: {formatoMoneda(totales.aFavor)}
                  </span>
                )}
              </div>
            )}
            {vencida && (
              <p className="t-tenue-13-m0">
                Notas a crédito con más de 1 año sin liquidarse y saldos heredados de antes del sistema. Se les
                puede seguir abonando; siguen contando en el saldo del cliente y en el corte.
              </p>
            )}
            <input
              className="buscador"
              placeholder="Buscar por cliente, teléfono o importe"
              value={busquedaCartera}
              onChange={(e) => setBusquedaCartera(e.target.value)}
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
              <input
                type="checkbox"
                checked={ocultarSinSaldo}
                onChange={(e) => setOcultarSinSaldo(e.target.checked)}
              />
              Ocultar clientes sin saldo en cartera
            </label>
            <div id={ELEMENT_ID_REPORTE_CARTERA} style={{ display: 'grid', gap: '0.75rem' }}>
              <div className="lista-tarjetas grid-gap-075">
                {clientesFiltrados.length === 0 && <p className="t-tenue">No hay clientes que coincidan.</p>}
                {clientesFiltrados.map((c) => (
                  <div
                    key={c.id}
                    className="tarjeta-click"
                    onClick={() => abrirCliente(c)}
                  >
                    <div className="fila-entre-centro">
                      <div>
                        <strong>{c.nombre}</strong>
                        <div className="t-tenue-13">{c.telefono}</div>
                      </div>
                      <div className="t-der">
                        <div style={{ fontWeight: 700, color: c.saldoTotal > 0 ? 'var(--peligro)' : 'var(--exito)' }}>
                          {formatoMoneda(Math.abs(c.saldoTotal))}
                        </div>
                        <div style={{ fontSize: 12, color: c.saldoTotal < 0 ? 'var(--exito)' : 'var(--ios-secondary-label)' }}>
                          {c.saldoTotal < 0
                            ? 'Saldo a favor'
                            : `${c.notasConSaldo} nota${c.notasConSaldo !== 1 ? 's' : ''} pendiente${c.notasConSaldo !== 1 ? 's' : ''}`}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {clientesFiltrados.length > 0 && (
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
                  <span>{busquedaCartera.trim() || ocultarSinSaldo ? 'Total filtrado' : vencida ? 'Total vencido' : 'Total en cartera'}</span>
                  <span>{formatoMoneda(totalCartera)}</span>
                </div>
              )}
            </div>
          </>
        )}

        {/* ---------- NIVEL 2: NOTAS DE UN CLIENTE ---------- */}
        {!cargando && nivel === 'notas' && (
          <>
            <button onClick={volverAClientes} className="justify-start">← Todos los clientes</button>

            <div className="fila-gap-8">
              {!mostrarPagoMultiple && notasPendientesPago.length > 0 && (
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
                  <h3 className="m-0">Agregar pago de {clienteElegido?.nombre}</h3>
                  <button type="button" onClick={cerrarPagoMultiple}>Cancelar</button>
                </div>

                <p className="t-tenue-13-m0">
                  Importe del pago recibido — se puede repartir entre efectivo y transferencia si el cliente paga con ambos.
                </p>

                <label>
                  Efectivo
                  <input
                    value={efectivoPagoMultiple}
                    onChange={(e) => setEfectivoPagoMultiple(e.target.value)}
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                  />
                </label>

                <label>
                  Transferencia
                  <input
                    value={transferenciaPagoMultiple}
                    onChange={(e) => {
                      setTransferenciaPagoMultiple(e.target.value);
                      if (Number(e.target.value) <= 0) setFotoComprobantePagoMultiple(null);
                    }}
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                  />
                </label>

                {Number(transferenciaPagoMultiple) > 0 && (
                  <label>
                    Foto del comprobante de la transferencia (obligatoria)
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setFotoComprobantePagoMultiple(e.target.files?.[0] ?? null)}
                    />
                    {fotoComprobantePagoMultiple && (
                      <small style={{ color: 'var(--exito)' }}><Icono nombre="adjunto" size={16} /> {fotoComprobantePagoMultiple.name}</small>
                    )}
                  </label>
                )}

                {saldoFavorDisponible > 0 && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={usarFavorMultiple}
                      onChange={(e) => setUsarFavorMultiple(e.target.checked)}
                    />
                    Usar saldo a favor (tiene {formatoMoneda(saldoFavorDisponible)})
                  </label>
                )}

                <p className="t-tenue-13-m0">
                  Marca las notas que se pagan con este importe — cada una se rellena con su saldo, pero puedes cambiarlo.
                </p>

                <div className="grid-gap-05">
                  {notasPendientesPago.map((n) => {
                    const seleccionada = n.id in asignacionesPago;
                    return (
                      <div
                        key={n.id}
                        style={{ display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid var(--ios-separator)', paddingBottom: 6 }}
                      >
                        <input
                          type="checkbox"
                          checked={seleccionada}
                          onChange={() => toggleNotaPago(n)}
                        />
                        <div style={{ flex: 1, cursor: 'pointer' }} onClick={() => toggleNotaPago(n)}>
                          <strong>Venta #{n.folio}</strong>
                          <div className="t-tenue-12">
                            Saldo: {formatoMoneda(n.saldoPendiente)}
                          </div>
                        </div>
                        {seleccionada && (
                          <input
                            value={asignacionesPago[n.id] ?? ''}
                            onChange={(e) => actualizarAsignacion(n.id, e.target.value)}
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

                {favorPagoMultiple > 0 && (
                  <div className="fila-entre-centro">
                    <span>Con saldo a favor</span>
                    <span style={{ color: 'var(--exito)', fontWeight: 700 }}>{formatoMoneda(favorPagoMultiple)}</span>
                  </div>
                )}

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
                    Asignaste más de lo que dice el importe del pago recibido (efectivo + transferencia{usarFavorMultiple ? ' + saldo a favor' : ''}).
                  </p>
                )}
                {restantePorDistribuir > 0 && (
                  <p style={{ fontSize: 12, color: 'var(--peligro)', margin: 0 }}>
                    Falta repartir este importe entre efectivo y transferencia, o asignarlo a alguna nota — el efectivo + transferencia debe cuadrar con el total asignado.
                  </p>
                )}

                {quedaAFavorMultiple > 0 && Math.abs(restantePorDistribuir) <= 0.01 && (
                  <div className="banner-mensaje" role="status" style={{ margin: 0, cursor: 'default' }}>
                    El pago es mayor al saldo de las notas marcadas: {formatoMoneda(quedaAFavorMultiple)} quedarán como saldo a favor de{' '}
                    {clienteElegido?.nombre}.
                    {quedanNotasSinCubrir && ' Todavía tiene otras notas pendientes a las que puedes asignarlo.'}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, paddingTop: 4 }}>
                  <span>Total a registrar</span>
                  <span>{formatoMoneda(totalAsignadoPago)}</span>
                </div>

                <button
                  type="submit"
                  disabled={totalAsignadoPago <= 0 || Math.abs(restantePorDistribuir) > 0.01 || guardandoPagoMultiple}
                >
                  {guardandoPagoMultiple ? 'Guardando...' : 'Registrar pago'}
                </button>
              </form>
            )}

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
              <input type="checkbox" checked={verPagadas} onChange={(e) => setVerPagadas(e.target.checked)} />
              Ver tambien las notas ya pagadas
            </label>
            <p style={{ fontSize: 12, color: 'var(--ios-secondary-label)', margin: '-0.5rem 0 0' }}>
              "Exportar Excel" (arriba) exporta lo que esté marcado aquí: solo pendientes, o pendientes y pagadas.
            </p>

            <div id={ELEMENT_ID_REPORTE_NOTAS_CLIENTE} style={{ display: 'grid', gap: '0.75rem' }}>
              <div className="tarjeta-sombra">
                <strong>{clienteElegido?.nombre}</strong>
                <div className="t-tenue-13">{clienteElegido?.telefono}</div>
              </div>

              <div className="lista-tarjetas grid-gap-075">
                {notas.length === 0 && <p className="t-tenue">No hay notas para mostrar.</p>}
                {notas.map((n) => (
                  <div
                    key={n.id}
                    className="tarjeta-click"
                    onClick={() => abrirNota(n)}
                  >
                    <div className="fila-entre-centro">
                      <div>
                        <strong>Venta #{n.folio}</strong>
                        <div className="t-tenue-13">{formatoFecha(new Date(n.fecha))}</div>
                        {!vencida && n.sacadaDeVencida && <div className="t-tenue-12">Sacada de cartera vencida</div>}
                      </div>
                      <div className="t-der">
                        <div>Total: {formatoMoneda(n.total)}</div>
                        <div style={{ fontSize: 12, color: n.estadoPago === 'pagada' ? 'var(--exito)' : 'var(--peligro)' }}>
                          {n.estadoPago === 'pagada'
                            ? n.saldoPendiente < 0
                              ? `Pagada · saldo a favor ${formatoMoneda(Math.abs(n.saldoPendiente))}`
                              : 'Pagada'
                            : `Saldo: ${formatoMoneda(n.saldoPendiente)}`}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ---------- NIVEL 3: PAGOS DE UNA NOTA ---------- */}
        {!cargando && nivel === 'pagos' && notaElegida && (
          <>
            <button onClick={volverANotas} className="justify-start">← Notas de {clienteElegido?.nombre}</button>

            <div className="tarjeta-sombra">
              <div className="fila-entre">
                <span>Total de la nota</span>
                <strong>{formatoMoneda(notaElegida.total)}</strong>
              </div>
              <div className="fila-entre">
                <span>Saldo pendiente</span>
                <strong className={notaElegida.saldoPendiente > 0 ? 'texto-alerta' : ''}>
                  {formatoMoneda(notaElegida.saldoPendiente)}
                </strong>
              </div>
            </div>

            {(vencida || notaElegida.sacadaDeVencida) && (
              <div className="tarjeta-sombra grid-gap-05">
                {!confirmandoCambioVencida ? (
                  <>
                    <span className="t-tenue-13">
                      {vencida
                        ? 'Si esta nota no debería estar aquí, sácala y regresará a Cartera.'
                        : 'Esta nota se sacó a mano de Cartera vencida.'}
                    </span>
                    <button className="boton-secundario" onClick={() => setConfirmandoCambioVencida(true)}>
                      {vencida ? 'Sacar de cartera vencida' : 'Regresar a cartera vencida'}
                    </button>
                  </>
                ) : (
                  <>
                    <strong>
                      {vencida
                        ? `¿Sacar la venta #${notaElegida.folio} de Cartera vencida?`
                        : `¿Regresar la venta #${notaElegida.folio} a Cartera vencida?`}
                    </strong>
                    <span className="t-tenue-13">
                      {vencida
                        ? 'Se va a ver en Cartera y en Notas antiguas como una nota normal. Puedes regresarla después.'
                        : 'Va a salir de Cartera y Notas antiguas y se verá otra vez en Cartera vencida.'}
                    </span>
                    <div className="fila-gap-8">
                      <button
                        className="flex-1"
                        disabled={cambiandoVencida}
                        onClick={() => moverNotaVencida(notaElegida, !vencida)}
                      >
                        {cambiandoVencida ? 'Guardando...' : vencida ? 'Sí, sacarla' : 'Sí, regresarla'}
                      </button>
                      <button className="flex-1" disabled={cambiandoVencida} onClick={() => setConfirmandoCambioVencida(false)}>
                        Cancelar
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            <h3>Historial de pagos</h3>
            <div className="grid-gap-05">
              {pagos.length === 0 && <p className="t-tenue">Aun no se ha registrado ningun pago.</p>}
              {pagos.map((p) => (
                <div key={p.id} style={{ fontSize: 14, borderBottom: '1px solid var(--ios-separator)', paddingBottom: 6 }}>
                  <div className="fila-entre">
                    <span>
                      {formatoFechaHora(new Date(p.fecha))} · {etiquetaMetodoPago(p.metodoPago)}
                      <br />
                      <small className="t-tenue">Registro: {p.registradoPor.nombre}</small>
                    </span>
                    <strong style={p.cancelado ? { textDecoration: 'line-through', color: 'var(--texto-tenue)' } : undefined}>
                      {formatoMoneda(p.monto)}
                    </strong>
                  </div>

                  {p.cancelado ? (
                    <div className="aviso-alerta mt-6">
                      ❌ Cancelado{p.canceladoEn ? ` el ${formatoFechaHora(new Date(p.canceladoEn))}` : ''}
                    </div>
                  ) : (
                    <>
                      <button
                        className="boton-secundario"
                        onClick={() => reimprimirComprobante(p)}
                        style={{ marginTop: 6, width: '100%' }}
                      >
                        <Icono nombre="recibo" size={16} /> Reimprimir comprobante
                      </button>
                      {p.fotoComprobanteKey && (
                        <button
                          className="boton-secundario"
                          onClick={() => fotoComprobante.ver(p.id)}
                          disabled={fotoComprobante.cargando}
                          style={{ marginTop: 6, width: '100%' }}
                        >
                          <Icono nombre="camara" size={16} /> Ver foto de la transferencia
                        </button>
                      )}
                      {esAdmin && p.fotoComprobanteKey && !p.cancelado && (
                        <>
                          <label
                            htmlFor={`cambiar-foto-${p.id}`}
                            className="boton-secundario"
                            style={{ marginTop: 6, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, cursor: 'pointer', opacity: subiendoFotoPagoId ? 0.6 : 1 }}
                          >
                            <Icono nombre="camara" size={16} />{' '}
                            {subiendoFotoPagoId === p.id ? 'Cambiando foto...' : 'Cambiar foto'}
                          </label>
                          <input
                            id={`cambiar-foto-${p.id}`}
                            type="file"
                            accept="image/*"
                            disabled={!!subiendoFotoPagoId}
                            onChange={(e) => {
                              const archivo = e.target.files?.[0];
                              e.target.value = '';
                              if (archivo) cambiarFotoDePago(p.id, archivo);
                            }}
                            style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
                          />
                        </>
                      )}
                      {(p.cambiosFoto ?? []).map((c) => (
                        <div key={c.id} style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <small className="t-tenue">
                            Foto cambiada por {c.usuarioNombre} el {formatoFechaHora(new Date(c.fecha))}
                          </small>
                          {esAdmin && (
                            <button
                              type="button"
                              className="boton-secundario"
                              style={{ width: 'auto', padding: '2px 8px', fontSize: 12 }}
                              disabled={fotoAnterior.cargando}
                              onClick={() => fotoAnterior.ver(c.id)}
                            >
                              Ver foto anterior
                            </button>
                          )}
                        </div>
                      ))}
                      {!p.fotoComprobanteKey && p.metodoPago === 'transferencia' && (
                        <>
                          <label
                            htmlFor={`agregar-foto-${p.id}`}
                            className="boton-secundario"
                            style={{ marginTop: 6, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, cursor: 'pointer', opacity: subiendoFotoPagoId ? 0.6 : 1 }}
                          >
                            <Icono nombre="camara" size={16} />{' '}
                            {subiendoFotoPagoId === p.id ? 'Subiendo foto...' : 'Agregar foto de la transferencia'}
                          </label>
                          <input
                            id={`agregar-foto-${p.id}`}
                            type="file"
                            accept="image/*"
                            disabled={!!subiendoFotoPagoId}
                            onChange={(e) => {
                              const archivo = e.target.files?.[0];
                              e.target.value = '';
                              if (archivo) agregarFotoAPago(p.id, archivo);
                            }}
                            style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
                          />
                        </>
                      )}
                    </>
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

            {notaElegida.saldoPendiente > 0 && (
              <form onSubmit={handlePago} className="tarjeta-grid-075">
                <h3>Registrar nuevo abono</h3>
                <p className="t-tenue-13-m0">
                  Saldo pendiente: {formatoMoneda(notaElegida.saldoPendiente)}. Se puede repartir entre efectivo
                  y transferencia si el cliente paga con ambos.
                </p>
                <label>
                  Efectivo
                  <input
                    value={montoEfectivo}
                    onChange={(e) => setMontoEfectivo(e.target.value)}
                    type="number"
                    step="0.01"
                  />
                </label>
                <label>
                  Transferencia
                  <input
                    value={montoTransferencia}
                    onChange={(e) => {
                      setMontoTransferencia(e.target.value);
                      if (Number(e.target.value) <= 0) setFotoComprobantePago(null);
                    }}
                    type="number"
                    step="0.01"
                  />
                </label>
                {Number(montoTransferencia) > 0 && (
                  <label>
                    Foto del comprobante de la transferencia (obligatoria)
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setFotoComprobantePago(e.target.files?.[0] ?? null)}
                    />
                    {fotoComprobantePago && (
                      <small style={{ color: 'var(--exito)' }}><Icono nombre="adjunto" size={16} /> {fotoComprobantePago.name}</small>
                    )}
                  </label>
                )}
                {saldoFavorDisponible > 0 && (
                  <label>
                    Saldo a favor del cliente ({formatoMoneda(saldoFavorDisponible)} disponible)
                    <input
                      value={montoSaldoFavor}
                      onChange={(e) => setMontoSaldoFavor(e.target.value)}
                      type="number"
                      step="0.01"
                    />
                  </label>
                )}
                <div className="subtotal-linea">
                  <span>Total a abonar</span>
                  <strong>
                    {formatoMoneda(totalAbono)}
                  </strong>
                </div>
                {quedaAFavorAbono > 0 && (
                  <div className="banner-mensaje" role="status" style={{ margin: 0, cursor: 'default' }}>
                    El abono es mayor al saldo de la nota: {formatoMoneda(quedaAFavorAbono)} quedarán como saldo a favor de{' '}
                    {clienteElegido?.nombre}.
                  </div>
                )}
                <button type="submit" disabled={guardandoPago}>
                  {guardandoPago ? 'Guardando...' : 'Guardar pago'}
                </button>
              </form>
            )}
          </>
        )}

        {/* ---------- HISTORIAL DE PAGOS DEL CLIENTE (todas las notas) ---------- */}
        {!cargando && nivel === 'historialPagos' && clienteElegido && (
          <>
            <button onClick={volverANotasDesdeHistorial} className="justify-start">← Notas de {clienteElegido.nombre}</button>

            <p className="t-tenue-13-m0">
              Todos los pagos que {clienteElegido.nombre} ha entregado, aunque hayan cubierto varias notas a la
              vez. Cancelar uno revierte TODAS las notas que cubrió.
            </p>

            <HistorialPagosAgrupados
              grupos={gruposPago.map((g) => ({
                ...g,
                renglones: g.notas.map((n) => ({ key: n.ventaId, etiqueta: `#${n.folio}`, monto: n.monto, cancelado: n.cancelado })),
              }))}
              queCubre={['nota', 'notas']}
              sinPagos="Este cliente aún no ha hecho ningún pago."
              cancelar={cancelarGrupo}
              onCancelar={confirmarCancelarGrupo}
            />
          </>
        )}
      </div>

      {comprobanteActivo && (
        <ComprobantePagoModal datos={comprobanteActivo} onCerrar={() => setComprobanteActivo(null)} />
      )}

      {fotoAnterior.foto && (
        <ModalFotoComprobante foto={fotoAnterior.foto} titulo="Foto anterior de la transferencia" onCerrar={fotoAnterior.cerrar} />
      )}

      {fotoComprobante.foto && (
        <ModalFotoComprobante foto={fotoComprobante.foto} titulo="Comprobante de la transferencia" onCerrar={fotoComprobante.cerrar} />
      )}
    </div>
  );
}
