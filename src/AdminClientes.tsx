import { coincideBusqueda } from './busqueda';
import { Icono } from './iconos';
import { useEffect, useState } from 'react';
import { formatoMoneda, formatoDireccion, formatoFecha, formatoFechaHora, haceDias, telefonoValido, MENSAJE_TELEFONO_INVALIDO } from './formato';
import {
  obtenerClientesConSaldo,
  obtenerClienteDetalle,
  crearClienteCompleto,
  importarClientes,
  actualizarCliente,
  eliminarCliente,
  obtenerVentasDeCliente,
  obtenerMovimientosDeCliente,
  obtenerComprobanteFotoPago,
  actualizarDiasLlamadaCliente,
  obtenerBitacoraCliente,
  agregarNotaBitacora,
  eliminarNotaBitacora,
  type NotaCliente,
  type ClienteConSaldo,
  type VentaDeCliente,
  type MovimientoCliente,
  ORIGENES_CLIENTE,
  TIPOS_CLIENTE,
} from './api';
import { VentaDetalleModal } from './VentaDetalleModal';
import { ModalFotoComprobante, useVerFotoComprobante } from './pagosCompartidos';
import { BotonCambiarFotoPago } from './BotonCambiarFotoPago';
import { exportarAExcel } from './exportarExcel';
import { obtenerClientesCache } from './offline';

interface Props {
  onCerrar: () => void;
  onVerPendientes?: () => void;
  esAdmin: boolean;
  usuarioId: string;
}

// No hay forma de "autocompletar" o validar la direccion contra Maps sin
// una API de pago de Google -- esto abre una busqueda de Maps con el
// texto tal cual se escribio, para poder confirmar a simple vista que el
// pin cae donde debe antes de guardar.
function linkGoogleMaps(direccion: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}`;
}

interface CamposDireccion {
  calle: string;
  colonia: string;
  ciudad: string;
  estado: string;
  codigoPostal: string;
}

const DIRECCION_VACIA: CamposDireccion = { calle: '', colonia: '', ciudad: '', estado: '', codigoPostal: '' };

function direccionEstaVacia(d: CamposDireccion) {
  return !d.calle.trim() && !d.colonia.trim() && !d.ciudad.trim() && !d.estado.trim() && !d.codigoPostal.trim();
}

function direccionNegocioDe(c: {
  calle: string | null;
  colonia: string | null;
  ciudad: string | null;
  estado: string | null;
  codigoPostal: string | null;
}): CamposDireccion {
  return {
    calle: c.calle || '',
    colonia: c.colonia || '',
    ciudad: c.ciudad || '',
    estado: c.estado || '',
    codigoPostal: c.codigoPostal || '',
  };
}

function direccionEntregaDe(c: {
  calleEntrega: string | null;
  coloniaEntrega: string | null;
  ciudadEntrega: string | null;
  estadoEntrega: string | null;
  codigoPostalEntrega: string | null;
}): CamposDireccion {
  return {
    calle: c.calleEntrega || '',
    colonia: c.coloniaEntrega || '',
    ciudad: c.ciudadEntrega || '',
    estado: c.estadoEntrega || '',
    codigoPostal: c.codigoPostalEntrega || '',
  };
}

// Formulario de una direccion, separada en partes -- se usa dos veces
// (domicilio del negocio y direccion de entrega) tanto al dar de alta
// como al editar, asi que se factoriza en vez de repetir 5 inputs x 4.
function FormularioDireccion({
  valores,
  onChange,
}: {
  valores: CamposDireccion;
  onChange: (valores: CamposDireccion) => void;
}) {
  function set(campo: keyof CamposDireccion, valor: string) {
    onChange({ ...valores, [campo]: valor });
  }

  return (
    <div className="grid-gap-8">
      <input placeholder="Calle y número" value={valores.calle} onChange={(e) => set('calle', e.target.value)} />
      <input placeholder="Colonia" value={valores.colonia} onChange={(e) => set('colonia', e.target.value)} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <input placeholder="Ciudad" value={valores.ciudad} onChange={(e) => set('ciudad', e.target.value)} />
        <input placeholder="Estado" value={valores.estado} onChange={(e) => set('estado', e.target.value)} />
      </div>
      <input
        placeholder="Código postal"
        value={valores.codigoPostal}
        onChange={(e) => set('codigoPostal', e.target.value)}
      />
      {!direccionEstaVacia(valores) && (
        <a
          href={linkGoogleMaps(formatoDireccion(valores))}
          target="_blank"
          rel="noopener noreferrer"
          style={{ fontSize: 13, justifySelf: 'start' }}
        >
          🗺️ Corroborar en Google Maps
        </a>
      )}
    </div>
  );
}

type Filtro = 'todos' | 'conDeuda' | 'sinDeuda';
type Orden = 'monto' | 'ultimaCompra' | 'nombre';
type Pestana = 'datos' | 'notas' | 'transacciones' | 'movimientos';

// valor = lo que regresa Date.getDay() (0=domingo...6=sabado), mismo
// que usa el backend -- el orden de despliegue aqui es lunes a domingo.
const DIAS_SEMANA = [
  { valor: 1, etiqueta: 'Lun' },
  { valor: 2, etiqueta: 'Mar' },
  { valor: 3, etiqueta: 'Mié' },
  { valor: 4, etiqueta: 'Jue' },
  { valor: 5, etiqueta: 'Vie' },
  { valor: 6, etiqueta: 'Sáb' },
  { valor: 0, etiqueta: 'Dom' },
];

export function AdminClientes({ onCerrar, onVerPendientes, esAdmin, usuarioId }: Props) {
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [busquedaCliente, setBusquedaCliente] = useState('');
  // Switch entre clientes activos (compraron en el ultimo mes) e inactivos.
  const [verActivos, setVerActivos] = useState(true);
  const [orden, setOrden] = useState<Orden>('monto');
  const [clientes, setClientes] = useState<ClienteConSaldo[]>([]);
  const [cargandoLista, setCargandoLista] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const fotoComprobante = useVerFotoComprobante(obtenerComprobanteFotoPago, setMensaje);
  const [mostrarAlta, setMostrarAlta] = useState(false);
  const [mostrarImportar, setMostrarImportar] = useState(false);
  const [textoImportar, setTextoImportar] = useState('');
  const [importando, setImportando] = useState(false);

  const [nombreNuevo, setNombreNuevo] = useState('');
  const [nombreContactoNuevo, setNombreContactoNuevo] = useState('');
  const [telefonoNuevo, setTelefonoNuevo] = useState('');
  const [origenNuevo, setOrigenNuevo] = useState('');
  const [direccionNegocioNueva, setDireccionNegocioNueva] = useState<CamposDireccion>(DIRECCION_VACIA);
  const [direccionEntregaNueva, setDireccionEntregaNueva] = useState<CamposDireccion>(DIRECCION_VACIA);

  const [clienteId, setClienteId] = useState<string | null>(null);
  const [cliente, setCliente] = useState<ClienteConSaldo | null>(null);
  const [pestana, setPestana] = useState<Pestana>('datos');

  // Bitacora de notas (pestana "Notas")
  const [notasBitacora, setNotasBitacora] = useState<NotaCliente[] | null>(null);
  const [textoNotaNueva, setTextoNotaNueva] = useState('');
  const [guardandoNota, setGuardandoNota] = useState(false);

  // Edicion de datos generales
  const [editNombre, setEditNombre] = useState('');
  const [editNombreContacto, setEditNombreContacto] = useState('');
  const [editTelefono, setEditTelefono] = useState('');
  const [editOrigen, setEditOrigen] = useState('');
  const [editTipo, setEditTipo] = useState('');
  const [editDireccionNegocio, setEditDireccionNegocio] = useState<CamposDireccion>(DIRECCION_VACIA);
  const [editDireccionEntrega, setEditDireccionEntrega] = useState<CamposDireccion>(DIRECCION_VACIA);
  const [editGoogleMapsUrl, setEditGoogleMapsUrl] = useState('');
  const [editNotas, setEditNotas] = useState('');
  const [entregaIgualQueNegocio, setEntregaIgualQueNegocio] = useState(true);
  const [editPermiteCredito, setEditPermiteCredito] = useState(true);
  const [editDiasLlamada, setEditDiasLlamada] = useState<number[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [confirmandoEliminar, setConfirmandoEliminar] = useState(false);
  const [eliminando, setEliminando] = useState(false);

  // Transacciones
  const [ventas, setVentas] = useState<VentaDeCliente[]>([]);
  const [busquedaProducto, setBusquedaProducto] = useState('');
  const [cargandoVentas, setCargandoVentas] = useState(false);

  // Movimientos
  const [movimientos, setMovimientos] = useState<MovimientoCliente[]>([]);
  const [cargandoMovimientos, setCargandoMovimientos] = useState(false);

  const [notaAbierta, setNotaAbierta] = useState<string | null>(null);

  useEffect(() => {
    cargarLista();
  }, [filtro]);

  async function cargarLista() {
    setCargandoLista(true);
    try {
      const data = await obtenerClientesConSaldo(filtro);
      setClientes(data);
    } catch {
      // Sin conexion: se usa la copia local guardada la ultima vez que hubo internet.
      const enCache = obtenerClientesCache();
      if (enCache.length > 0) {
        const filtrados =
          filtro === 'conDeuda'
            ? enCache.filter((c) => c.saldoTotal > 0)
            : filtro === 'sinDeuda'
              ? enCache.filter((c) => c.saldoTotal <= 0)
              : enCache;
        setClientes(filtrados);
        setMensaje('Sin conexión: mostrando los clientes guardados la última vez que hubo internet.');
      } else {
        setMensaje('No se pudieron cargar los clientes.');
      }
    } finally {
      setCargandoLista(false);
    }
  }

  async function crearNuevoCliente() {
    if (!nombreNuevo || !telefonoNuevo) return;
    if (!telefonoValido(telefonoNuevo)) {
      setMensaje(MENSAJE_TELEFONO_INVALIDO);
      return;
    }
    if (!origenNuevo) {
      setMensaje('Elige cómo llegó el cliente.');
      return;
    }
    try {
      await crearClienteCompleto({
        nombre: nombreNuevo,
        nombreContacto: nombreContactoNuevo || undefined,
        telefono: telefonoNuevo,
        origen: origenNuevo,
        calle: direccionNegocioNueva.calle || undefined,
        colonia: direccionNegocioNueva.colonia || undefined,
        ciudad: direccionNegocioNueva.ciudad || undefined,
        estado: direccionNegocioNueva.estado || undefined,
        codigoPostal: direccionNegocioNueva.codigoPostal || undefined,
        calleEntrega: direccionEntregaNueva.calle || undefined,
        coloniaEntrega: direccionEntregaNueva.colonia || undefined,
        ciudadEntrega: direccionEntregaNueva.ciudad || undefined,
        estadoEntrega: direccionEntregaNueva.estado || undefined,
        codigoPostalEntrega: direccionEntregaNueva.codigoPostal || undefined,
      });
      setNombreNuevo('');
      setNombreContactoNuevo('');
      setTelefonoNuevo('');
      setOrigenNuevo('');
      setMensaje(null);
      setDireccionNegocioNueva(DIRECCION_VACIA);
      setDireccionEntregaNueva(DIRECCION_VACIA);
      setMostrarAlta(false);
      cargarLista();
    } catch {
      setMensaje('No se pudo crear el cliente.');
    }
  }

  async function importarLista() {
    const nombres = textoImportar.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
    if (nombres.length === 0) return;
    setImportando(true);
    try {
      const { creados } = await importarClientes(nombres);
      setMensaje(`Se importaron ${creados} clientes.`);
      setTextoImportar('');
      setMostrarImportar(false);
      cargarLista();
    } catch (err: any) {
      setMensaje(err.message || 'No se pudo importar la lista.');
    } finally {
      setImportando(false);
    }
  }

  async function abrirCliente(id: string) {
    setClienteId(id);
    setPestana('datos');
    setNotasBitacora(null);
    setTextoNotaNueva('');
    setVentas([]);
    setMovimientos([]);
    setConfirmandoEliminar(false);
    try {
      const data = await obtenerClienteDetalle(id);
      setCliente(data);
      setEditNombre(data.nombre);
      setEditNombreContacto(data.nombreContacto || '');
      setEditTelefono(data.telefono);
      setEditOrigen(data.origen || '');
      setEditTipo(data.tipo || '');
      setEditDireccionNegocio(direccionNegocioDe(data));
      const entregaCargada = direccionEntregaDe(data);
      setEditDireccionEntrega(entregaCargada);
      setEntregaIgualQueNegocio(direccionEstaVacia(entregaCargada));
      setEditGoogleMapsUrl(data.googleMapsUrl || '');
      setEditNotas(data.notas || '');
      setEditPermiteCredito(data.permiteVentaCredito);
      setEditDiasLlamada(data.diasLlamada || []);
    } catch {
      // Sin conexion: usamos lo que ya teniamos de la lista (viene de la
      // caché si estamos offline), en vez de fallar por completo.
      const enLista = clientes.find((c) => c.id === id);
      if (enLista) {
        setCliente(enLista);
        setEditNombre(enLista.nombre);
        setEditNombreContacto(enLista.nombreContacto || '');
        setEditTelefono(enLista.telefono);
        setEditOrigen(enLista.origen || '');
        setEditTipo(enLista.tipo || '');
        setEditDireccionNegocio(direccionNegocioDe(enLista));
        const entregaCache = direccionEntregaDe(enLista);
        setEditDireccionEntrega(entregaCache);
        setEntregaIgualQueNegocio(direccionEstaVacia(entregaCache));
        setEditGoogleMapsUrl(enLista.googleMapsUrl || '');
        setEditNotas(enLista.notas || '');
        setEditPermiteCredito(enLista.permiteVentaCredito);
        setMensaje('Sin conexión: datos guardados localmente. Transacciones y movimientos no están disponibles.');
      } else {
        setMensaje('No se pudo cargar el cliente.');
      }
    }
  }

  function volverALista() {
    setClienteId(null);
    setCliente(null);
    cargarLista();
  }

  async function guardarNotaNueva(e: React.FormEvent) {
    e.preventDefault();
    if (!clienteId || !textoNotaNueva.trim() || guardandoNota) return;
    setGuardandoNota(true);
    try {
      const nota = await agregarNotaBitacora(clienteId, textoNotaNueva.trim());
      setNotasBitacora((prev) => [nota, ...(prev ?? [])]);
      setTextoNotaNueva('');
    } catch {
      setMensaje('No se pudo guardar la nota.');
    } finally {
      setGuardandoNota(false);
    }
  }

  async function borrarNota(nota: NotaCliente) {
    if (!window.confirm('¿Borrar esta nota?')) return;
    try {
      await eliminarNotaBitacora(nota.id);
      setNotasBitacora((prev) => (prev ?? []).filter((n) => n.id !== nota.id));
    } catch {
      setMensaje('No se pudo borrar la nota.');
    }
  }

  function toggleDiaLlamada(dia: number) {
    setEditDiasLlamada((prev) => (prev.includes(dia) ? prev.filter((d) => d !== dia) : [...prev, dia].sort()));
  }

  async function guardarDatosGenerales() {
    if (!clienteId) return;
    if (!telefonoValido(editTelefono)) {
      setMensaje(MENSAJE_TELEFONO_INVALIDO);
      return;
    }
    setGuardando(true);
    try {
      const entregaAGuardar = entregaIgualQueNegocio ? DIRECCION_VACIA : editDireccionEntrega;
      const datos: any = {
        nombre: editNombre,
        nombreContacto: editNombreContacto,
        telefono: editTelefono,
        origen: editOrigen || undefined,
        tipo: editTipo || null,
        calle: editDireccionNegocio.calle,
        colonia: editDireccionNegocio.colonia,
        ciudad: editDireccionNegocio.ciudad,
        estado: editDireccionNegocio.estado,
        codigoPostal: editDireccionNegocio.codigoPostal,
        calleEntrega: entregaAGuardar.calle,
        coloniaEntrega: entregaAGuardar.colonia,
        ciudadEntrega: entregaAGuardar.ciudad,
        estadoEntrega: entregaAGuardar.estado,
        codigoPostalEntrega: entregaAGuardar.codigoPostal,
        googleMapsUrl: editGoogleMapsUrl,
        notas: editNotas,
      };
      if (esAdmin) datos.permiteVentaCredito = editPermiteCredito;
      const [actualizado] = await Promise.all([
        actualizarCliente(clienteId, datos),
        actualizarDiasLlamadaCliente(clienteId, editDiasLlamada),
      ]);
      setCliente((prev) => (prev ? { ...prev, ...actualizado, diasLlamada: editDiasLlamada } : prev));
      setMensaje('Datos guardados.');
    } catch {
      setMensaje('No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  }

  async function confirmarEliminarCliente() {
    if (!clienteId) return;
    setEliminando(true);
    try {
      await eliminarCliente(clienteId);
      setConfirmandoEliminar(false);
      volverALista();
      setMensaje('Cliente eliminado.');
    } catch (err: any) {
      setMensaje(err.error || 'No se pudo eliminar el cliente.');
      setConfirmandoEliminar(false);
    } finally {
      setEliminando(false);
    }
  }

  async function irAPestana(p: Pestana) {
    setPestana(p);
    if (!clienteId) return;
    if (p === 'notas' && notasBitacora === null) {
      try {
        setNotasBitacora(await obtenerBitacoraCliente(clienteId));
      } catch {
        setNotasBitacora([]);
        setMensaje('No se pudieron cargar las notas.');
      }
    }
    if (p === 'transacciones' && ventas.length === 0) {
      setCargandoVentas(true);
      try {
        setVentas(await obtenerVentasDeCliente(clienteId));
      } catch {
        setMensaje('No se pudieron cargar las transacciones.');
      } finally {
        setCargandoVentas(false);
      }
    }
    if (p === 'movimientos' && movimientos.length === 0) {
      setCargandoMovimientos(true);
      try {
        const data = await obtenerMovimientosDeCliente(clienteId);
        setMovimientos(data.movimientos);
      } catch {
        setMensaje('No se pudieron cargar los movimientos.');
      } finally {
        setCargandoMovimientos(false);
      }
    }
  }

  const clientesFiltrados = clientes
    .filter((c) => {
      if (c.activo !== verActivos) return false;
      return coincideBusqueda(busquedaCliente, [c.nombre, c.telefono], [c.saldoTotal]);
    })
    .sort((a, b) => {
      // monto: saldo pendiente de mayor a menor; ultimaCompra: la mas
      // reciente primero (los que nunca han comprado al final); nombre: A-Z.
      if (orden === 'monto') return b.saldoTotal - a.saldoTotal || a.nombre.localeCompare(b.nombre, 'es');
      if (orden === 'ultimaCompra') {
        const fa = a.ultimaCompra ? new Date(a.ultimaCompra).getTime() : -Infinity;
        const fb = b.ultimaCompra ? new Date(b.ultimaCompra).getTime() : -Infinity;
        return fb - fa || a.nombre.localeCompare(b.nombre, 'es');
      }
      return a.nombre.localeCompare(b.nombre, 'es');
    });

  const totalActivos = clientes.filter((c) => c.activo).length;
  const totalInactivos = clientes.length - totalActivos;

  // Folio, producto, marca, codigo o importe (total o saldo), en un solo campo.
  const ventasFiltradas = ventas.filter((v) =>
    coincideBusqueda(
      busquedaProducto,
      [String(v.folio), `#${v.folio}`, ...v.items.flatMap((it) => [it.producto, it.marca, it.productoId])],
      [v.total, v.saldoPendiente]
    )
  );

  async function exportar() {
    try {
      await exportarAExcel(
        clientes.map((c) => ({
          Nombre: c.nombre,
          Telefono: c.telefono,
          Domicilio: formatoDireccion(c),
          'Direccion de entrega': formatoDireccion(direccionEntregaDe(c)) || formatoDireccion(c),
          'Permite credito': c.permiteVentaCredito ? 'Si' : 'No',
          'Saldo total': c.saldoTotal,
        })),
        'clientes'
      );
    } catch {
      setMensaje('No hay clientes para exportar.');
    }
  }

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla contenido-760">
        <div className="fila-entre-centro">
          <h2>{cliente ? cliente.nombre : 'Clientes'}</h2>
          <div className="fila-gap-8">
            {!clienteId && onVerPendientes && <button onClick={onVerPendientes}><Icono nombre="tarea" size={16} /> Pendientes</button>}
            {!clienteId && <button onClick={exportar}><Icono nombre="tabla" size={16} /> Exportar Excel</button>}
            <button onClick={clienteId ? volverALista : onCerrar}>
              {clienteId ? '← Clientes' : 'Cerrar'}
            </button>
          </div>
        </div>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

        {/* ---------- LISTA DE CLIENTES ---------- */}
        {!clienteId && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <select value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)}>
                <option value="todos">Todos los clientes</option>
                <option value="conDeuda">Con deuda</option>
                <option value="sinDeuda">Sin deuda</option>
              </select>
              <div className="fila-gap-8">
                <button onClick={() => setMostrarAlta(true)}>+ Nuevo cliente</button>
                <button onClick={() => setMostrarImportar(true)}><Icono nombre="pendientes" size={16} /> Importar lista</button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', background: 'var(--ios-gray-fill)', borderRadius: 10, padding: 3 }}>
                {[true, false].map((activos) => (
                  <button
                    key={String(activos)}
                    onClick={() => setVerActivos(activos)}
                    style={{
                      padding: '7px 14px',
                      borderRadius: 8,
                      background: verActivos === activos ? 'var(--superficie)' : 'transparent',
                      color: verActivos === activos ? 'var(--ios-label)' : 'var(--ios-secondary-label)',
                      fontWeight: verActivos === activos ? 600 : 500,
                      boxShadow: verActivos === activos ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                    }}
                  >
                    {activos ? `Activos (${totalActivos})` : `Inactivos (${totalInactivos})`}
                  </button>
                ))}
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                Ordenar por
                <select value={orden} onChange={(e) => setOrden(e.target.value as Orden)}>
                  <option value="monto">Monto (saldo)</option>
                  <option value="ultimaCompra">Última compra</option>
                  <option value="nombre">Nombre</option>
                </select>
              </label>
            </div>
            <p style={{ fontSize: 12, color: 'var(--ios-secondary-label)', margin: 0 }}>
              {verActivos ? 'Activos: compraron en el último mes.' : 'Inactivos: no han comprado en el último mes.'}
            </p>

            {mostrarAlta && (
              <div className="tarjeta-grid-05">
                <input placeholder="Nombre del negocio" value={nombreNuevo} onChange={(e) => setNombreNuevo(e.target.value)} />
                <input
                  placeholder="Nombre del contacto (opcional)"
                  value={nombreContactoNuevo}
                  onChange={(e) => setNombreContactoNuevo(e.target.value)}
                />
                <input placeholder="Teléfono" value={telefonoNuevo} onChange={(e) => setTelefonoNuevo(e.target.value)} />
                <select value={origenNuevo} onChange={(e) => setOrigenNuevo(e.target.value)}>
                  <option value="">¿Cómo llegó?</option>
                  {ORIGENES_CLIENTE.map((o) => (
                    <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
                  ))}
                </select>
                <label className="etiqueta">Domicilio del negocio (opcional)</label>
                <FormularioDireccion valores={direccionNegocioNueva} onChange={setDireccionNegocioNueva} />

                <label className="etiqueta">Dirección de entrega de mercancía (si es distinta)</label>
                <FormularioDireccion valores={direccionEntregaNueva} onChange={setDireccionEntregaNueva} />

                <div className="fila-gap-8">
                  <button onClick={crearNuevoCliente}>Guardar</button>
                  <button onClick={() => setMostrarAlta(false)}>Cancelar</button>
                </div>
              </div>
            )}

            {mostrarImportar && (
              <div className="tarjeta-grid-05">
                <p className="t-tenue-13">
                  Pega la lista de nombres, uno por línea. Se crean sin teléfono — lo puedes
                  agregar después desde el detalle de cada cliente.
                </p>
                <textarea
                  rows={10}
                  placeholder={'Luis Valdez\nManuel Garcia\nDavid Erenas\n...'}
                  value={textoImportar}
                  onChange={(e) => setTextoImportar(e.target.value)}
                  style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit' }}
                />
                <div className="fila-gap-8">
                  <button onClick={importarLista} disabled={importando}>
                    {importando ? 'Importando...' : `Importar ${textoImportar.split('\n').filter((l) => l.trim()).length} clientes`}
                  </button>
                  <button onClick={() => setMostrarImportar(false)}>Cancelar</button>
                </div>
              </div>
            )}

            <input
              className="buscador"
              placeholder="Buscar por nombre, teléfono o saldo"
              value={busquedaCliente}
              onChange={(e) => setBusquedaCliente(e.target.value)}
            />

            {cargandoLista ? (
              <p>Cargando...</p>
            ) : (
              <div className="lista-tarjetas grid-gap-05">
                {clientesFiltrados.length === 0 && <p className="t-tenue">No hay clientes que coincidan.</p>}
                {clientesFiltrados.map((c) => (
                  <div
                    key={c.id}
                    style={{ border: 'none', boxShadow: 'var(--sombra-tarjeta)', padding: '0.75rem', borderRadius: 14, cursor: 'pointer', display: 'flex', justifyContent: 'space-between' }}
                    onClick={() => abrirCliente(c.id)}
                  >
                    <div>
                      <strong>{c.nombre}</strong>
                      <div className="t-tenue-13">{c.telefono}</div>
                      <div style={{ fontSize: 12, color: 'var(--texto-tenue)' }}>
                        {c.ultimaCompra
                          ? `Última compra: ${formatoFecha(c.ultimaCompra)} (${haceDias(c.ultimaCompra)})`
                          : 'Sin compras'}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', fontWeight: 700, color: c.saldoTotal > 0 ? 'var(--peligro)' : 'var(--exito)' }}>
                      {formatoMoneda(c.saldoTotal)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* ---------- DETALLE DE UN CLIENTE ---------- */}
        {clienteId && cliente && (
          <>
            <div className="fila-entre-centro">
              <span style={{ fontSize: 14, color: 'var(--ios-secondary-label)' }}>Saldo</span>
              <strong style={{ fontSize: 18, color: cliente.saldoTotal > 0 ? 'var(--peligro)' : 'var(--exito)' }}>
                {formatoMoneda(cliente.saldoTotal)}
              </strong>
            </div>

            <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--borde-suave)' }}>
              {(['datos', 'notas', 'transacciones', 'movimientos'] as Pestana[]).map((p) => (
                <button
                  key={p}
                  onClick={() => irAPestana(p)}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: '8px 4px',
                    borderBottom: pestana === p ? '2px solid var(--acento)' : '2px solid transparent',
                    fontWeight: pestana === p ? 700 : 400,
                    color: pestana === p ? 'var(--acento)' : 'var(--texto-fuerte)',
                  }}
                >
                  {p === 'datos' ? 'Datos generales' : p === 'notas' ? 'Notas' : p === 'transacciones' ? 'Transacciones' : 'Movimientos'}
                </button>
              ))}
            </div>

            {pestana === 'datos' && (
              <div className="tarjeta-grid-075">
                <label>
                  Nombre del negocio
                  <input value={editNombre} onChange={(e) => setEditNombre(e.target.value)} />
                </label>
                <label>
                  Nombre del contacto (opcional)
                  <input value={editNombreContacto} onChange={(e) => setEditNombreContacto(e.target.value)} />
                </label>
                <label>
                  Teléfono
                  <input value={editTelefono} onChange={(e) => setEditTelefono(e.target.value)} />
                </label>
                <label>
                  ¿Cómo llegó?
                  <select value={editOrigen} onChange={(e) => setEditOrigen(e.target.value)}>
                    <option value="">Sin dato</option>
                    {ORIGENES_CLIENTE.map((o) => (
                      <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Tipo de cliente
                  <select value={editTipo} onChange={(e) => setEditTipo(e.target.value)}>
                    <option value="">Sin clasificar</option>
                    {TIPOS_CLIENTE.map((t) => (
                      <option key={t.valor} value={t.valor}>{t.etiqueta}</option>
                    ))}
                  </select>
                </label>
                <label className="etiqueta">Domicilio (dirección del negocio)</label>
                <FormularioDireccion valores={editDireccionNegocio} onChange={setEditDireccionNegocio} />

                <label>
                  Google Maps (link o Plus Code, opcional)
                  <input
                    placeholder="Pega el link del perfil en Maps o un Plus Code"
                    value={editGoogleMapsUrl}
                    onChange={(e) => setEditGoogleMapsUrl(e.target.value)}
                  />
                </label>
                {editGoogleMapsUrl.trim() && (
                  <a
                    href={
                      editGoogleMapsUrl.trim().startsWith('http')
                        ? editGoogleMapsUrl.trim()
                        : linkGoogleMaps(editGoogleMapsUrl.trim())
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: 13, justifySelf: 'start' }}
                  >
                    📍 Abrir en Google Maps
                  </a>
                )}

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                  <input
                    type="checkbox"
                    checked={entregaIgualQueNegocio}
                    onChange={(e) => setEntregaIgualQueNegocio(e.target.checked)}
                  />
                  Recibe la mercancía en el mismo domicilio del negocio
                </label>

                {!entregaIgualQueNegocio && (
                  <>
                    <label className="etiqueta">Dirección de entrega de mercancía</label>
                    <FormularioDireccion valores={editDireccionEntrega} onChange={setEditDireccionEntrega} />
                  </>
                )}

                <label>
                  Notas (opcional)
                  <textarea
                    placeholder="Instrucciones de entrega, preferencias, referencias del lugar, etc."
                    value={editNotas}
                    onChange={(e) => setEditNotas(e.target.value)}
                    rows={3}
                    style={{ resize: 'vertical' }}
                  />
                </label>

                {esAdmin && (
                  <div className="fila-switch">
                    <span>Permitir ventas a crédito</span>
                    <button
                      className={`switch ${editPermiteCredito ? 'on' : ''}`}
                      onClick={() => setEditPermiteCredito(!editPermiteCredito)}
                    >
                      <span className="switch-bola" />
                    </button>
                  </div>
                )}

                <div>
                  <label className="etiqueta">Días para llamarle (ofrecer producto)</label>
                  <p style={{ fontSize: 12, color: 'var(--ios-secondary-label)', margin: '2px 0 4px' }}>
                    Si no eliges ninguno, el sistema los sugiere solo cuando detecta que este cliente compra seguido el mismo día de la semana.
                  </p>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                    {DIAS_SEMANA.map((dia) => (
                      <button
                        key={dia.valor}
                        type="button"
                        onClick={() => toggleDiaLlamada(dia.valor)}
                        style={{
                          width: 'auto',
                          padding: '6px 10px',
                          borderRadius: 20,
                          background: editDiasLlamada.includes(dia.valor) ? 'var(--ios-label)' : 'var(--fondo-gris)',
                          color: editDiasLlamada.includes(dia.valor) ? 'var(--superficie)' : 'var(--ios-label)',
                        }}
                      >
                        {dia.etiqueta}
                      </button>
                    ))}
                  </div>
                </div>

                <button onClick={guardarDatosGenerales} disabled={guardando}>
                  {guardando ? 'Guardando...' : 'Guardar cambios'}
                </button>

                {esAdmin && !confirmandoEliminar && (
                  <button
                    onClick={() => setConfirmandoEliminar(true)}
                    style={{ background: 'var(--peligro-fondo)', color: 'var(--peligro)' }}
                  >
                    Eliminar cliente
                  </button>
                )}

                {confirmandoEliminar && (
                  <div className="bloque-autorizacion">
                    <p className="texto-alerta fw-600">
                      ¿Seguro que quieres eliminar a "{cliente.nombre}"? No se puede deshacer.
                    </p>
                    <div className="fila-gap-8-mt-8">
                      <button onClick={confirmarEliminarCliente} disabled={eliminando} className="flex-1">
                        {eliminando ? 'Eliminando...' : 'Sí, eliminar'}
                      </button>
                      <button onClick={() => setConfirmandoEliminar(false)} className="flex-1">
                        No, regresar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {pestana === 'transacciones' && (
              <div className="grid-gap-05">
                <input
                  className="buscador"
                  placeholder="Buscar por folio, producto o importe"
                  value={busquedaProducto}
                  onChange={(e) => setBusquedaProducto(e.target.value)}
                />
                {cargandoVentas ? (
                  <p>Cargando...</p>
                ) : ventasFiltradas.length === 0 ? (
                  <p className="t-tenue">No hay transacciones que coincidan.</p>
                ) : (
                  ventasFiltradas.map((v) => (
                    <div
                      key={v.id}
                      className="tarjeta-click"
                      onClick={() => setNotaAbierta(v.id)}
                    >
                      <div className="fila-entre">
                        <div>
                          <strong>Venta #{v.folio}</strong>
                          <div className="t-tenue-12">{formatoFecha(new Date(v.fecha))}</div>
                        </div>
                        <div className="t-der">
                          <div>{formatoMoneda(v.total)}</div>
                          <div style={{ fontSize: 12, color: v.estadoPago === 'pagada' ? 'var(--exito)' : 'var(--peligro)' }}>
                            {v.estadoPago === 'pagada' ? 'Pagada' : `Saldo: ${formatoMoneda(v.saldoPendiente)}`}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {pestana === 'notas' && (
              <div className="grid-gap-075">
                <form onSubmit={guardarNotaNueva} className="grid-gap-05">
                  <textarea
                    rows={3}
                    placeholder="Escribe una nota (ej. le interesa la pierna, pidió precio de costilla, paga los viernes...)"
                    value={textoNotaNueva}
                    onChange={(e) => setTextoNotaNueva(e.target.value)}
                  />
                  <button type="submit" className="boton-primario" disabled={guardandoNota || !textoNotaNueva.trim()}>
                    {guardandoNota ? 'Guardando...' : 'Agregar nota'}
                  </button>
                </form>
                {notasBitacora === null ? (
                  <p>Cargando...</p>
                ) : notasBitacora.length === 0 ? (
                  <p className="t-tenue">Todavía no hay notas de este cliente.</p>
                ) : (
                  notasBitacora.map((n) => (
                    <div key={n.id} className="tarjeta-sombra">
                      <div style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{n.texto}</div>
                      <div className="fila-entre-centro" style={{ marginTop: 6 }}>
                        <small className="t-tenue">
                          {formatoFechaHora(new Date(n.creadoEn))} · {n.autorNombre}
                        </small>
                        {(n.autorId === usuarioId || esAdmin) && (
                          <button
                            onClick={() => borrarNota(n)}
                            style={{ background: 'none', border: 'none', color: 'var(--peligro)', fontSize: 13, padding: 0, cursor: 'pointer' }}
                          >
                            Borrar
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {pestana === 'movimientos' && (
              <div className="grid-gap-05">
                {cargandoMovimientos ? (
                  <p>Cargando...</p>
                ) : movimientos.length === 0 ? (
                  <p className="t-tenue">Sin movimientos.</p>
                ) : (
                  movimientos.map((m) => (
                    <div
                      key={`${m.tipo}-${m.id}`}
                      style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, borderBottom: '1px solid var(--ios-separator)', paddingBottom: 6, opacity: m.cancelado ? 0.5 : 1 }}
                    >
                      <span>
                        {m.tipo === 'venta' ? <><Icono nombre="ventas" size={16} /> Venta</> : <><Icono nombre="cobranza" size={16} /> Abono</>} #{m.folio}
                        {m.cancelado && <span style={{ color: 'var(--peligro)', fontWeight: 600 }}> (cancelado)</span>}
                        <br />
                        <small className="t-tenue">{formatoFechaHora(new Date(m.fecha))}</small>
                        {m.tipo === 'abono' && m.metodoPago === 'transferencia' && (
                          <>
                            <small className="t-tenue"> · transferencia </small>
                            {m.tieneFoto ? (
                              <button type="button" className="boton-secundario" style={{ width: 'auto', padding: '2px 8px', fontSize: 12 }} disabled={fotoComprobante.cargando} onClick={() => fotoComprobante.ver(m.id)}>
                                Ver foto
                              </button>
                            ) : (
                              <small style={{ color: 'var(--peligro)' }}>Sin foto</small>
                            )}
                            {esAdmin && m.tieneFoto && !m.cancelado && (
                              <>
                                {' '}
                                <BotonCambiarFotoPago compacto pagoId={m.id} />
                              </>
                            )}
                          </>
                        )}
                      </span>
                      <strong style={{ color: m.tipo === 'venta' ? 'var(--peligro)' : 'var(--exito)', textDecoration: m.cancelado ? 'line-through' : 'none' }}>
                        {m.tipo === 'venta' ? '+' : '-'}{formatoMoneda(m.monto)}
                      </strong>
                    </div>
                  ))
                )}
              </div>
            )}
          </>
        )}
      </div>

      {fotoComprobante.foto && (
        <ModalFotoComprobante foto={fotoComprobante.foto} titulo="Comprobante de la transferencia" onCerrar={fotoComprobante.cerrar} />
      )}

      {notaAbierta && (
        <VentaDetalleModal
          ventaId={notaAbierta}
          esAdmin={esAdmin}
          onCerrar={() => setNotaAbierta(null)}
          onCancelada={() => {
            setVentas([]);
            setMovimientos([]);
            if (pestana === 'transacciones' || pestana === 'movimientos') irAPestana(pestana);
          }}
        />
      )}
    </div>
  );
}
