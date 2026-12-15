import { coincideBusqueda } from './busqueda';
import { useEffect, useState } from 'react';
import { Icono, type NombreIcono } from './iconos';
import SelectorTema from './SelectorTema';
import {
  obtenerCatalogo,
  registrarVenta,
  subirComprobanteTransferenciaVenta,
  logout,
  obtenerUltimosPreciosCliente,
  crearCotizacion,
  obtenerCotizacionesPendientes,
  confirmarCotizacion,
  obtenerAntiguedadStock,
  obtenerClientesEnRiesgo,
  obtenerNotasAntiguas,
  obtenerLlamadasDeHoy,
  obtenerProspectosDeHoy,
  obtenerPendientes,
  chatsNoLeidosWhatsapp,
  listarChatsWhatsapp,
  obtenerSesionActual,
  alExpirarLaSesion,
  MENSAJE_SESION_EXPIRADA,
  hayTokenGuardado,
  type VarianteCatalogo,
  type UsuarioSesion,
  type Cliente,
} from './api';
import { Carrito, type ItemCarrito } from './Carrito';
import logoMrCarnes from './logo-mrcarnes.png';
import { ModalAgregarProducto } from './ModalAgregarProducto';
import { Checkout } from './Checkout';
import { SeleccionarClienteVenta } from './SeleccionarClienteVenta';
import { CotizacionModal } from './CotizacionModal';
import type { DatosCotizacion } from './construirCotizacion';
import { CotizacionesPendientes } from './CotizacionesPendientes';
import { PantallaCompra } from './PantallaCompra';
import { Login } from './Login';
import { AdminCartera } from './AdminCartera';
import { AdminCuentasPorPagar } from './AdminCuentasPorPagar';
import { AdminFacturasPendientes } from './AdminFacturasPendientes';
import { AdminHistorialCompras } from './AdminHistorialCompras';
import { AdminUsuarios } from './AdminUsuarios';
import { AdminCategoriasGasto } from './AdminCategoriasGasto';
import { AdminHerramientas } from './AdminHerramientas';
import { AdminBackups } from './AdminBackups';
import { AdminWhatsapp } from './AdminWhatsapp';
import { ChatsWhatsapp } from './ChatsWhatsapp';
import { AdminGastos } from './AdminGastos';
import { AdminDepositos } from './AdminDepositos';
import { AdminCorteCaja } from './AdminCorteCaja';
import { AdminDashboard } from './AdminDashboard';
import { AdminAjusteInventario } from './AdminAjusteInventario';
import { AdminProductos } from './AdminProductos';
import { AdminClientes } from './AdminClientes';
import { AdminLlamadasHoy } from './AdminLlamadasHoy';
import { AdminPendientes } from './AdminPendientes';
import { AdminProveedores } from './AdminProveedores';
import { AdminTablaPrecios } from './AdminTablaPrecios';
import { AdminMovimientosInventario } from './AdminMovimientosInventario';
import { AdminAntiguedadStock } from './AdminAntiguedadStock';
import { AdminNotasAntiguas } from './AdminNotasAntiguas';
import { AdminPagosRecibidos } from './AdminPagosRecibidos';
import { AdminAnaliticaVentas } from './AdminAnaliticaVentas';
import { AdminHistorialVentas } from './AdminHistorialVentas';
import { Inicio, PREVIAS_VACIAS, type PreviasInicio } from './Inicio';
import { AdminHistorialCortes } from './AdminHistorialCortes';
import { AdminConfiguracion } from './AdminConfiguracion';
import { AdminProspeccion } from './AdminProspeccion';
import { AdminProspectos } from './AdminProspectos';
import { ConfiguracionRecibo } from './ConfiguracionRecibo';
import { ConfiguracionImpresora } from './ConfiguracionImpresora';
import { ReciboModal } from './ReciboModal';
import type { DatosRecibo } from './construirRecibo';
import { formatoMoneda, formatoFechaHora } from './formato';
import {
  guardarCatalogoCache,
  obtenerCatalogoCache,
  encolarVenta,
  descontarStockLocal,
  refrescarCacheOffline,
  sincronizarVentasPendientes,
  contarVentasPendientes,
  obtenerVentasPendientes,
} from './offline';
import { VentasOffline } from './VentasOffline';

type Pantalla =
  | 'inicio'
  | 'ventas'
  | 'seleccionarClienteVenta'
  | 'catalogo'
  | 'cotizacionesPendientes'
  | 'compra'
  | 'cartera'
  | 'carteraVencida'
  | 'notasAntiguas'
  | 'pagosRecibidos'
  | 'cuentas'
  | 'proveedoresMenu'
  | 'usuarios'
  | 'gastos'
  | 'categoriasGasto'
  | 'depositos'
  | 'corte'
  | 'dashboard'
  | 'ajuste'
  | 'clientes'
  | 'llamadasHoy'
  | 'pendientes'
  | 'movimientosInventario'
  | 'productos'
  | 'antiguedadStock'
  | 'analiticaVentas'
  | 'historialCortes'
  | 'facturasPendientes'
  | 'historialCompras'
  | 'tablaPrecios'
  | 'ventasOffline'
  | 'configuracion'
  | 'configuracionRecibo'
  | 'configuracionImpresora'
  | 'clientesMenu'
  | 'proveedores'
  | 'inventarioMenu'
  | 'finanzasMenu'
  | 'configuracionMenu'
  | 'herramientas'
  | 'respaldos'
  | 'whatsapp'
  | 'chats'
  | 'prospeccion'
  | 'prospectos';

interface OpcionMenu {
  pantalla: Pantalla;
  icono: NombreIcono;
  titulo: string;
  descripcion: string;
  // Color de fondo del icono en el menu ☰ (icono blanco encima).
  color: string;
}

// Estas opciones alimentan el menu desplegable (☰), la barra lateral de
// escritorio y los accesos de la pantalla de inicio. Inicio es la landing
// (sin historial); el historial de ventas vive en 'ventas'. Cada una se
// filtra segun los permisos reales del usuario.
const OPCIONES_MENU: OpcionMenu[] = [
  { pantalla: 'inicio', icono: 'casa', titulo: 'Inicio', descripcion: 'Pantalla principal: nueva venta y pendientes', color: '#475569' },
  { pantalla: 'ventas', icono: 'ventas', titulo: 'Ventas', descripcion: 'Historial de ventas y exportar a Excel', color: 'var(--acento-solido)' },
  { pantalla: 'clientes', icono: 'clientes', titulo: 'Clientes', descripcion: 'Lista de clientes: alta, edición y datos', color: '#ab6f47' },
  { pantalla: 'chats', icono: 'telefono', titulo: 'Chats de WhatsApp', descripcion: 'Mensajes del número de los anuncios', color: '#1f8f4e' },
  { pantalla: 'prospectos', icono: 'objetivo', titulo: 'Prospectos', descripcion: 'Posibles clientes: bitácora y seguimientos', color: '#8a5a6e' },
  { pantalla: 'clientesMenu', icono: 'cobranza', titulo: 'Cobranza', descripcion: 'Cartera, cartera vencida, notas antiguas y llamadas', color: '#4f7a5f' },
  { pantalla: 'proveedoresMenu', icono: 'proveedores', titulo: 'Proveedores', descripcion: 'Compras, facturas y cuentas por pagar', color: '#3f6b73' },
  { pantalla: 'inventarioMenu', icono: 'inventario', titulo: 'Inventario', descripcion: 'Productos, stock y movimientos', color: '#6b7f4e' },
  { pantalla: 'finanzasMenu', icono: 'finanzas', titulo: 'Finanzas', descripcion: 'Corte, gastos y estadísticas', color: '#b8892f' },
  { pantalla: 'configuracionMenu', icono: 'configuracion', titulo: 'Configuración', descripcion: 'Negocio, usuarios y herramientas', color: '#64748b' },
  { pantalla: 'prospeccion', icono: 'prospeccion', titulo: 'Ruta de prospección', descripcion: 'Ruta de prospección y ventas en campo', color: '#5b6b9a' },
];

// A que seccion de OPCIONES_MENU pertenece cada pantalla de detalle -- solo
// para resaltar el item correcto en la barra lateral de escritorio (ver
// sidebar-desktop) cuando se esta en una pantalla "hija" de esa seccion.
const SECCION_DE_PANTALLA: Partial<Record<Pantalla, Pantalla>> = {
  catalogo: 'inicio',
  cartera: 'clientesMenu',
  carteraVencida: 'clientesMenu',
  notasAntiguas: 'clientesMenu',
  pagosRecibidos: 'clientesMenu',
  llamadasHoy: 'clientesMenu',
  pendientes: 'clientes',
  proveedores: 'proveedoresMenu',
  compra: 'proveedoresMenu',
  historialCompras: 'proveedoresMenu',
  tablaPrecios: 'proveedoresMenu',
  cuentas: 'proveedoresMenu',
  facturasPendientes: 'proveedoresMenu',
  productos: 'inventarioMenu',
  movimientosInventario: 'inventarioMenu',
  antiguedadStock: 'inventarioMenu',
  ajuste: 'inventarioMenu',
  corte: 'finanzasMenu',
  historialCortes: 'finanzasMenu',
  gastos: 'finanzasMenu',
  depositos: 'finanzasMenu',
  dashboard: 'finanzasMenu',
  analiticaVentas: 'finanzasMenu',
  configuracion: 'configuracionMenu',
  configuracionRecibo: 'configuracionMenu',
  configuracionImpresora: 'configuracionMenu',
  usuarios: 'configuracionMenu',
  herramientas: 'configuracionMenu',
  respaldos: 'configuracionMenu',
  whatsapp: 'configuracionMenu',
  categoriasGasto: 'configuracionMenu',
};

function puedeVer(pantalla: Pantalla, usuario: UsuarioSesion): boolean {
  if (usuario.rolBase === 'administrador') return true;
  switch (pantalla) {
    case 'compra':
      return !!usuario.permisos?.puedeRegistrarCompras;
    case 'cartera':
    case 'carteraVencida':
    case 'notasAntiguas':
    case 'pagosRecibidos':
    case 'cuentas':
    case 'facturasPendientes':
      return !!usuario.permisos?.puedeVerCarteraGeneral;
    case 'proveedores':
      return !!usuario.permisos?.puedeRegistrarCompras;
    case 'historialCompras':
    case 'tablaPrecios':
      return !!usuario.permisos?.puedeVerCostos;
    case 'ventasOffline':
      return true; // cualquiera puede ver y reintentar sus ventas guardadas sin conexion
    case 'usuarios':
      return false; // solo administrador
    case 'configuracion':
    case 'herramientas':
    case 'categoriasGasto':
      return false; // solo administrador
    case 'configuracionRecibo':
    case 'configuracionImpresora':
      return true; // cualquiera puede configurar el recibo/impresora (lo usan al vender)
    case 'gastos':
      return true; // cualquiera puede registrar/ver sus propios gastos
    case 'depositos':
      return true; // cualquiera puede registrar/ver sus propios depositos a banco
    case 'corte':
      return true; // cualquiera captura su conteo diario; utilidad/balanza se ocultan sin permiso
    case 'dashboard':
      return !!usuario.permisos?.puedeVerUtilidad;
    case 'ajuste':
      return true; // cualquiera puede solicitar un ajuste; la autorizacion se exige al confirmar
    case 'clientes':
      return true; // cualquiera puede ver clientes; el switch de credito se oculta si no es admin
    case 'llamadasHoy':
      return true; // cualquiera puede ver a quien llamarle hoy
    case 'prospectos':
      return true; // cualquiera puede registrar y dar seguimiento a prospectos
    case 'pendientes':
      return true; // cualquiera puede ver y agregar recordatorios
    case 'movimientosInventario':
      return !!usuario.permisos?.puedeVerCostos;
    case 'productos':
      return !!usuario.permisos?.puedeVerCostos;
    case 'antiguedadStock':
      return !!usuario.permisos?.puedeVerCostos;
    case 'analiticaVentas':
      return !!usuario.permisos?.puedeVerCarteraGeneral;
    case 'historialCortes':
      return false; // solo administrador puede editar cortes pasados
    case 'prospeccion':
      return false; // solo administrador
    case 'clientesMenu':
      return (
        puedeVer('clientes', usuario) ||
        puedeVer('cartera', usuario) ||
        puedeVer('notasAntiguas', usuario) ||
        puedeVer('llamadasHoy', usuario)
      );
    case 'proveedoresMenu':
      return (
        puedeVer('compra', usuario) ||
        puedeVer('proveedores', usuario) ||
        puedeVer('historialCompras', usuario) ||
        puedeVer('tablaPrecios', usuario) ||
        puedeVer('cuentas', usuario) ||
        puedeVer('facturasPendientes', usuario)
      );
    case 'inventarioMenu':
      return puedeVer('productos', usuario) || puedeVer('movimientosInventario', usuario) || puedeVer('antiguedadStock', usuario);
    case 'finanzasMenu':
      return (
        puedeVer('gastos', usuario) ||
        puedeVer('depositos', usuario) ||
        puedeVer('corte', usuario) ||
        puedeVer('dashboard', usuario) ||
        puedeVer('analiticaVentas', usuario)
      );
    case 'configuracionMenu':
      return puedeVer('configuracion', usuario) || puedeVer('usuarios', usuario) || puedeVer('configuracionRecibo', usuario);
    default:
      return true;
  }
}

export default function App() {
  const [catalogo, setCatalogo] = useState<VarianteCatalogo[]>([]);
  const [carrito, setCarrito] = useState<ItemCarrito[]>([]);
  const [varianteSeleccionada, setVarianteSeleccionada] = useState<VarianteCatalogo | null>(
    null
  );
  const [mostrarCheckout, setMostrarCheckout] = useState(false);
  const [pantallaActiva, setPantallaActiva] = useState<Pantalla>('inicio');
  const [cargando, setCargando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [errorVenta, setErrorVenta] = useState<string | null>(null);
  const [guardandoVenta, setGuardandoVenta] = useState(false);
  const [reciboActivo, setReciboActivo] = useState<DatosRecibo | null>(null);
  const [busquedaProducto, setBusquedaProducto] = useState('');
  const [varianteParaAjuste, setVarianteParaAjuste] = useState<{ id: string; producto: string; marca: string } | null>(null);
  const [enLinea, setEnLinea] = useState(navigator.onLine);
  const [ventasPendientesCount, setVentasPendientesCount] = useState(0);
  const [usuario, setUsuario] = useState<UsuarioSesion | null>(null);
  // Mientras se valida un token guardado en localStorage contra el
  // servidor (ver useEffect de abajo), no se sabe todavia si mostrar el
  // login o la app -- sin esto se ve un parpadeo del login antes de
  // entrar directo, cada vez que se abre la PWA con sesion guardada.
  const [validandoSesion, setValidandoSesion] = useState(hayTokenGuardado());
  const [menuAbierto, setMenuAbierto] = useState(false);

  // Cliente elegido ANTES de armar el carrito (ver SeleccionarClienteVenta),
  // para poder sugerir el ultimo precio que se le dio en cada producto.
  const [clienteVenta, setClienteVenta] = useState<Cliente | null>(null);
  const [ultimosPrecios, setUltimosPrecios] = useState<Record<string, { precioUnitario: number; fecha: string }>>({});

  // Cotizaciones: si se envio una para el carrito actual, se guarda su id
  // para que "Confirmar venta" la convierta en vez de crear una venta
  // suelta y dejar la cotizacion pendiente duplicada.
  const [cotizacionActivaId, setCotizacionActivaId] = useState<string | null>(null);
  const [enviandoCotizacion, setEnviandoCotizacion] = useState(false);
  const [mensajeCotizacion, setMensajeCotizacion] = useState<string | null>(null);
  const [cotizacionParaCompartir, setCotizacionParaCompartir] = useState<DatosCotizacion | null>(null);
  const [cotizacionesPendientesCount, setCotizacionesPendientesCount] = useState(0);

  // Lotes con mas de 15 dias en stock sin venderse -- se avisa apenas se
  // entra, para no descubrirlo hasta que ya se echo a perder.
  const [lotesAntiguosCount, setLotesAntiguosCount] = useState(0);

  // Clientes cuyo ritmo de compra o volumen reciente cayo por debajo de lo
  // normal para ellos -- se avisa apenas se entra, para saber a quien llamar.
  const [clientesEnRiesgoCount, setClientesEnRiesgoCount] = useState(0);

  // Clientes/prospectos configurados para que se les hable HOY que
  // todavia no se marcan como llamados -- checklist diario.
  const [llamadasPendientesHoyCount, setLlamadasPendientesHoyCount] = useState(0);

  // Mensajes sin leer en Chats de WhatsApp (numero de los anuncios).
  const [chatsNoLeidos, setChatsNoLeidos] = useState(0);

  // Listas detras de cada contador, para la vista previa de las fichas de
  // pendientes en la pantalla de inicio.
  const [previasInicio, setPreviasInicio] = useState<PreviasInicio>(PREVIAS_VACIAS);
  function guardarPrevia<K extends keyof PreviasInicio>(clave: K, lista: PreviasInicio[K]) {
    setPreviasInicio((prev) => ({ ...prev, [clave]: lista }));
  }

  // Prospecto a abrir directo al entrar a Prospectos (desde Llamadas de hoy).
  const [prospectoAbrirId, setProspectoAbrirId] = useState<string | null>(null);
  useEffect(() => {
    if (pantallaActiva !== 'prospectos') setProspectoAbrirId(null);
  }, [pantallaActiva]);

  // Notas a credito con saldo pendiente que llevan mas de una semana sin
  // liquidarse -- se avisa apenas se entra, igual que clientes en riesgo.
  const [notasAntiguasCount, setNotasAntiguasCount] = useState(0);

  // Al arrancar, si hay un token guardado de una sesion anterior (ver
  // api.ts), se valida contra el servidor en vez de pedir login de nuevo
  // -- esto es lo que evita que en iOS, cada vez que la PWA vuelve de
  // segundo plano y el JS arranca de cero, se pierda la sesion aunque el
  // token siga siendo valido.
  // Si el servidor dice que la sesion ya no sirve (en cualquier pantalla),
  // api.ts borra el token y avisa aqui: se regresa al login con un aviso.
  // Las ventas guardadas sin internet se quedan en el celular.
  const [avisoLogin, setAvisoLogin] = useState<string | null>(null);
  useEffect(() => {
    alExpirarLaSesion(() => {
      setUsuario(null);
      setCarrito([]);
      setClienteVenta(null);
      setCotizacionActivaId(null);
      setPantallaActiva('inicio');
      setAvisoLogin(MENSAJE_SESION_EXPIRADA);
    });
  }, []);

  useEffect(() => {
    if (!hayTokenGuardado()) return;
    obtenerSesionActual()
      .then(setUsuario)
      .catch(() => {
        // Token invalido/expirado -- ya se limpio en obtenerSesionActual().
        // Se deja usuario en null para que se muestre el login normal.
      })
      .finally(() => setValidandoSesion(false));
  }, []);

  useEffect(() => {
    if (usuario) {
      cargarCatalogo();
      refrescarCacheOffline();
      cargarCotizacionesPendientesCount();
      cargarPendientesHoy();
      if (usuario.rolBase === 'administrador' || usuario.permisos?.puedeVerCostos) {
        cargarLotesAntiguosCount();
      }
      if (usuario.rolBase === 'administrador' || usuario.permisos?.puedeVerCarteraGeneral) {
        cargarClientesEnRiesgoCount();
        cargarNotasAntiguasCount();
      }
      cargarLlamadasPendientesHoyCount();
    }
  }, [usuario]);

  // Revisa cada minuto si hay mensajes nuevos de WhatsApp (y al volver a la pestaña).
  useEffect(() => {
    if (!usuario) return;
    const revisar = () => {
      if (document.hidden) return;
      chatsNoLeidosWhatsapp()
        .then((total) => {
          setChatsNoLeidos(total);
          // La vista previa solo hace falta en inicio y si hay algo sin leer.
          if (total > 0 && pantallaActiva === 'inicio') {
            listarChatsWhatsapp().then((chats) => guardarPrevia('chats', chats)).catch(() => {});
          }
        })
        .catch(() => {});
    };
    revisar();
    const t = window.setInterval(revisar, 60_000);
    document.addEventListener('visibilitychange', revisar);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', revisar);
    };
  }, [usuario, pantallaActiva]);

  // Al entrar (por ejemplo despues de que vencio la sesion), si quedaron
  // ventas guardadas en el celular y hay internet, se suben solas.
  useEffect(() => {
    if (!usuario || !navigator.onLine || contarVentasPendientes() === 0) return;
    sincronizarVentasPendientes().then(() => setVentasPendientesCount(contarVentasPendientes()));
  }, [usuario]);

  // Detecta cuando se pierde/recupera la conexion. Al recuperarla, intenta
  // subir las ventas que quedaron guardadas localmente y refresca la
  // copia local del catalogo y clientes para la proxima vez que se caiga.
  useEffect(() => {
    setVentasPendientesCount(contarVentasPendientes());

    async function alRecuperarConexion() {
      setEnLinea(true);
      const { exitosas, conError } = await sincronizarVentasPendientes();
      setVentasPendientesCount(contarVentasPendientes());
      if (exitosas > 0 || conError > 0) {
        const partes = [];
        if (exitosas > 0) partes.push(`${exitosas} venta${exitosas !== 1 ? 's' : ''} subida${exitosas !== 1 ? 's' : ''}`);
        if (conError > 0) partes.push(`${conError} con error, revisa "Ventas pendientes"`);
        setMensaje(`Conexión recuperada: ${partes.join(', ')}.`);
      }
      refrescarCacheOffline();
      cargarCatalogo();
    }

    function alPerderConexion() {
      setEnLinea(false);
      setMensaje('Se perdió la conexión a internet. Puedes seguir vendiendo; se sincronizará solo.');
    }

    window.addEventListener('online', alRecuperarConexion);
    window.addEventListener('offline', alPerderConexion);
    return () => {
      window.removeEventListener('online', alRecuperarConexion);
      window.removeEventListener('offline', alPerderConexion);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function cargarCatalogo() {
    setCargando(true);
    try {
      const data = await obtenerCatalogo();
      setCatalogo(data);
      guardarCatalogoCache(data);
    } catch (err) {
      const cache = obtenerCatalogoCache();
      if (cache.length > 0) {
        setCatalogo(cache);
        setMensaje('Sin conexión: mostrando el catálogo guardado la última vez que hubo internet.');
      } else {
        setMensaje('No se pudo cargar el catalogo. Revisa que el backend este corriendo.');
      }
    } finally {
      setCargando(false);
    }
  }

  function agregarAlCarrito(item: ItemCarrito) {
    setCarrito((prev) => [...prev, item]);
  }

  function eliminarDelCarrito(index: number) {
    setCarrito((prev) => prev.filter((_, i) => i !== index));
  }

  async function cargarCotizacionesPendientesCount() {
    try {
      const pendientes = await obtenerCotizacionesPendientes();
      setCotizacionesPendientesCount(pendientes.length);
      guardarPrevia('cotizaciones', pendientes);
    } catch {
      // Sin conexion: se deja el contador como estaba, no es critico.
    }
  }

  async function cargarLotesAntiguosCount() {
    try {
      const lotes = await obtenerAntiguedadStock();
      setLotesAntiguosCount(lotes.filter((l) => l.critico).length);
      guardarPrevia('lotes', lotes);
    } catch {
      // Sin conexion o sin permiso: se deja el contador como estaba.
    }
  }

  async function cargarClientesEnRiesgoCount() {
    try {
      const clientes = await obtenerClientesEnRiesgo();
      setClientesEnRiesgoCount(clientes.length);
      guardarPrevia('clientesRiesgo', clientes);
    } catch {
      // Sin conexion o sin permiso: se deja el contador como estaba.
    }
  }

  async function cargarNotasAntiguasCount() {
    try {
      const notas = await obtenerNotasAntiguas();
      setNotasAntiguasCount(notas.length);
      guardarPrevia('notas', notas);
    } catch {
      // Sin conexion o sin permiso: se deja el contador como estaba.
    }
  }

  // Recordatorios/tareas (Pendientes) que ya tocan: de hoy o vencidos.
  async function cargarPendientesHoy() {
    try {
      const ahora = new Date();
      const hoy = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
      const todos = await obtenerPendientes(false);
      guardarPrevia('pendientes', todos.filter((p) => !p.hecho && p.fecha.slice(0, 10) <= hoy));
    } catch {
      // Sin conexion: se deja como estaba.
    }
  }

  async function cargarLlamadasPendientesHoyCount() {
    try {
      // Cuenta tambien los prospectos con seguimiento para hoy o vencido.
      const [llamadas, prospectos] = await Promise.all([obtenerLlamadasDeHoy(), obtenerProspectosDeHoy().catch(() => [])]);
      setLlamadasPendientesHoyCount(llamadas.filter((l) => !l.hecha).length + prospectos.length);
      guardarPrevia('llamadas', llamadas);
      guardarPrevia('prospectosHoy', prospectos);
    } catch {
      // Sin conexion: se deja el contador como estaba.
    }
  }

  // Punto de entrada de "Nueva venta": ahora primero se elige el cliente
  // (SeleccionarClienteVenta), y solo despues se arma el carrito -- para
  // poder sugerir el ultimo precio que se le dio a ESE cliente en cada
  // producto.
  function iniciarNuevaVenta() {
    setCarrito([]);
    setClienteVenta(null);
    setUltimosPrecios({});
    setCotizacionActivaId(null);
    setMensajeCotizacion(null);
    abrirPantalla('seleccionarClienteVenta');
  }

  async function seleccionarClienteParaVenta(cliente: Cliente) {
    setClienteVenta(cliente);
    setUltimosPrecios(await obtenerUltimosPreciosCliente(cliente.id));
    abrirPantalla('catalogo');
  }

  function cambiarClienteVenta() {
    // El carrito se conserva -- solo se vuelve a elegir cliente. Los
    // productos ya agregados NO recalculan su precio sugerido, solo los
    // que se agreguen de aqui en adelante usaran los precios del cliente nuevo.
    setMostrarCheckout(false);
    abrirPantalla('seleccionarClienteVenta');
  }

  async function enviarCotizacion() {
    if (!clienteVenta || carrito.length === 0) return;
    setEnviandoCotizacion(true);
    setMensajeCotizacion(null);
    try {
      const cotizacion = await crearCotizacion({
        clienteId: clienteVenta.id,
        items: carrito.map((i) => ({
          varianteId: i.varianteId,
          cantidad: i.cantidad,
          precioUnitario: i.precioUnitario,
        })),
      });
      setCotizacionActivaId(cotizacion.id);
      setMensajeCotizacion(`Cotización #${cotizacion.folio} guardada.`);
      setCotizacionParaCompartir({
        folio: cotizacion.folio,
        fecha: formatoFechaHora(new Date(cotizacion.fecha)),
        vendedor: usuario!.nombre,
        cliente: { nombre: clienteVenta.nombre, telefono: clienteVenta.telefono },
        items: carrito.map((i) => ({
          producto: i.producto,
          marca: i.marca,
          cantidad: i.cantidad,
          precioUnitario: i.precioUnitario,
        })),
        total: Number(cotizacion.total),
      });
      cargarCotizacionesPendientesCount();
    } catch {
      setMensajeCotizacion('No se pudo guardar la cotización. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setEnviandoCotizacion(false);
    }
  }

  async function confirmarVenta(datos: {
    clienteId: string;
    clienteNombre: string;
    clienteTelefono: string;
    esCredito: boolean;
    pagos: { monto: number; metodoPago: string }[];
    cargoDomicilio: number;
    autorizadoPorTelefono?: string;
    autorizadoPin?: string;
    motivoAutorizacion?: string;
    fotoComprobante?: File;
  }) {
    // Evita que un doble click (o un click de mas mientras la primera
    // peticion sigue esperando respuesta, ej. conexion lenta) mande dos
    // ventas identicas -- el boton "Confirmar venta" se deshabilita
    // mientras esta en vuelo (ver guardandoVenta en Checkout).
    if (guardandoVenta) return;
    setGuardandoVenta(true);
    setErrorVenta(null);
    const algunaLineaRequiereAutorizacion = carrito.some(
      (i) => i.costoLote !== null && i.precioUnitario < i.costoLote
    );
    const montoPagadoAhora = datos.pagos.reduce((acc, p) => acc + p.monto, 0);
    try {
      // Si ya se envio una cotizacion para este carrito, confirmarla la
      // convierte en venta real (mismo FIFO/autorizacion que una venta
      // normal) en vez de crear una venta suelta y dejarla pendiente.
      const resultado = cotizacionActivaId
        ? await confirmarCotizacion(cotizacionActivaId, {
            esCredito: datos.esCredito,
            pagos: datos.pagos,
            cargoDomicilio: datos.cargoDomicilio,
            autorizadoPorTelefono: datos.autorizadoPorTelefono,
            autorizadoPin: datos.autorizadoPin,
            motivoAutorizacion: datos.motivoAutorizacion,
          })
        : await registrarVenta({
            clienteId: datos.clienteId,
            items: carrito.map((i) => {
              const requiereAutorizacion = i.costoLote !== null && i.precioUnitario < i.costoLote;
              return {
                varianteId: i.varianteId,
                cantidad: i.cantidad,
                precioUnitario: i.precioUnitario,
                // Solo se manda la autorizacion en las lineas que realmente
                // la necesitan, no a toda la nota.
                ...(requiereAutorizacion
                  ? {
                      autorizadoPorTelefono: datos.autorizadoPorTelefono,
                      autorizadoPin: datos.autorizadoPin,
                      motivoAutorizacion: datos.motivoAutorizacion,
                    }
                  : {}),
              };
            }),
            esCredito: datos.esCredito,
            pagos: datos.pagos,
            cargoDomicilio: datos.cargoDomicilio,
          });
      // La foto de la transferencia se sube aparte, ya con la venta guardada:
      // si falla, la venta no se pierde y la foto se agrega despues en Cartera.
      let avisoFoto = '';
      if (datos.fotoComprobante && datos.pagos.some((p) => p.metodoPago === 'transferencia' && p.monto > 0)) {
        try {
          await subirComprobanteTransferenciaVenta(resultado.venta.id, datos.fotoComprobante);
          avisoFoto = ' Foto de la transferencia guardada.';
        } catch {
          avisoFoto = ' No se pudo subir la foto de la transferencia: agrégala desde Cartera, en el historial de pagos de la nota.';
        }
      }
      setMensaje(`Venta #${resultado.venta.folio} registrada. Total: $${resultado.venta.total}.${avisoFoto}`);
      setCotizacionActivaId(null);
      setMensajeCotizacion(null);
      if (cotizacionesPendientesCount > 0) cargarCotizacionesPendientesCount();
      setReciboActivo({
        folio: resultado.venta.folio,
        fecha: formatoFechaHora(new Date(resultado.venta.fecha ?? Date.now())),
        vendedor: usuario!.nombre,
        cliente: { nombre: datos.clienteNombre, telefono: datos.clienteTelefono },
        items: carrito.map((i) => ({
          producto: i.producto,
          marca: i.marca,
          cantidad: i.cantidad,
          precioUnitario: i.precioUnitario,
        })),
        cargoDomicilio: datos.cargoDomicilio,
        total: Number(resultado.venta.total),
        pagos: datos.pagos,
        esCredito: datos.esCredito,
        saldoPendiente: Number(resultado.venta.saldoPendiente ?? 0),
        saldoTotalCliente: resultado.saldoTotalCliente !== undefined ? Number(resultado.saldoTotalCliente) : undefined,
      });
      setCarrito([]);
      setMostrarCheckout(false);
      cargarCatalogo();
    } catch (err: any) {
      const esFalloDeRed = !err?.status && !err?.code;

      if (esFalloDeRed && cotizacionActivaId) {
        // Confirmar una cotizacion necesita conexion -- no participa del
        // flujo offline (la cotizacion vive solo en el servidor).
        setErrorVenta('No se pudo confirmar la cotización sin conexión. Intenta de nuevo cuando vuelva internet.');
        return;
      }

      if (esFalloDeRed && algunaLineaRequiereAutorizacion) {
        // Sin conexion no se puede validar el PIN de autorizacion contra
        // el servidor -- no es seguro aceptar esta venta sin conexion.
        setErrorVenta(
          'Esta venta necesita autorización de un administrador y no se puede completar sin conexión a internet.'
        );
        return;
      }

      if (esFalloDeRed) {
        // Verificacion final: sumamos cuanto se pide de cada variante y lo
        // comparamos contra el stock que muestra el catalogo actual (que
        // en este momento viene de la copia guardada localmente). Si algo
        // no alcanza, se bloquea la venta en vez de encolarla.
        const pedidoPorVariante = new Map<string, number>();
        for (const i of carrito) {
          pedidoPorVariante.set(i.varianteId, (pedidoPorVariante.get(i.varianteId) ?? 0) + i.cantidad);
        }
        for (const [varianteId, cantidadPedida] of pedidoPorVariante) {
          const variante = catalogo.find((v) => v.id === varianteId);
          if (!variante || cantidadPedida > variante.stockDisponible) {
            setErrorVenta(
              `No hay suficiente stock de "${variante?.producto ?? 'este producto'}" para completar la venta sin conexión.`
            );
            return;
          }
        }

        // Sin conexion pero es una venta normal (sin autorizacion pendiente):
        // se guarda en el celular y se sube sola cuando regrese internet.
        const total = carrito.reduce((acc, i) => acc + i.cantidad * i.precioUnitario, 0) + datos.cargoDomicilio;
        encolarVenta(
          {
            clienteId: datos.clienteId,
            items: carrito.map((i) => ({
              varianteId: i.varianteId,
              cantidad: i.cantidad,
              precioUnitario: i.precioUnitario,
            })),
            esCredito: datos.esCredito,
            pagos: datos.pagos,
            cargoDomicilio: datos.cargoDomicilio,
          },
          {
            clienteNombre: datos.clienteNombre,
            totalItems: carrito.length,
            total,
            fecha: new Date().toISOString(),
          }
        );
        descontarStockLocal(carrito.map((i) => ({ varianteId: i.varianteId, cantidad: i.cantidad })));
        setVentasPendientesCount(contarVentasPendientes());

        setMensaje(
          'Sin conexión: la venta se guardó en este celular y se subirá sola cuando vuelva internet.' +
            (datos.fotoComprobante ? ' La foto de la transferencia no se guardó: agrégala desde Cartera cuando la nota ya esté subida.' : '')
        );
        setReciboActivo({
          folio: 'pendiente',
          fecha: formatoFechaHora(new Date()),
          vendedor: usuario!.nombre,
          cliente: { nombre: datos.clienteNombre, telefono: datos.clienteTelefono },
          items: carrito.map((i) => ({
            producto: i.producto,
            marca: i.marca,
            cantidad: i.cantidad,
            precioUnitario: i.precioUnitario,
          })),
          cargoDomicilio: datos.cargoDomicilio,
          total,
          pagos: datos.pagos,
          esCredito: datos.esCredito,
          saldoPendiente: datos.esCredito ? total - montoPagadoAhora : 0,
        });
        setCarrito([]);
        setMostrarCheckout(false);
        cargarCatalogo();
        return;
      }

      // Este error se muestra DENTRO del Checkout (que sigue abierto),
      // no en un banner que quedaria tapado por el modal.
      if (err.code === 'STOCK_INSUFICIENTE') {
        setErrorVenta('No hay stock suficiente para completar la venta.');
      } else if (err.code === 'REQUIERE_AUTORIZACION') {
        setErrorVenta('El telefono, PIN o motivo de autorizacion no son validos. Verifica con el administrador.');
      } else if (err.code === 'CLIENTE_SIN_CREDITO') {
        setErrorVenta('Este cliente no tiene autorizado comprar a credito.');
      } else if (err.code === 'COTIZACION_YA_RESUELTA') {
        setErrorVenta('Esta cotización ya se confirmó o canceló desde otro lado.');
        setCotizacionActivaId(null);
      } else {
        setErrorVenta('Ocurrio un error al registrar la venta.');
      }
    } finally {
      setGuardandoVenta(false);
    }
  }

  function abrirPantalla(pantalla: Pantalla) {
    setPantallaActiva(pantalla);
    setMostrarCheckout(false);
    setVarianteSeleccionada(null);
    // El inventario puede haber cambiado en cualquier pantalla (compra,
    // ajuste, venta). Refrescamos el catalogo cada vez que se navega,
    // para no depender de que cada pantalla se acuerde de hacerlo.
    if (pantalla === 'catalogo' || pantalla === 'inicio') {
      cargarCatalogo();
    }
    if (pantalla === 'inicio') {
      cargarCotizacionesPendientesCount();
      cargarPendientesHoy();
    }
  }

  // Pendientes se abre desde Inicio o desde Clientes; al cerrar regresa ahi.
  const [regresoPendientes, setRegresoPendientes] = useState<Pantalla>('inicio');
  function verPendientes(desde: Pantalla) {
    setRegresoPendientes(desde);
    abrirPantalla('pendientes');
  }

  function volverAlInicio() {
    abrirPantalla('inicio');
  }

  function compraCompletada(mensajeExito: string) {
    setMensaje(mensajeExito);
    abrirPantalla('proveedoresMenu');
  }

  async function handleLogout() {
    await logout();
    setUsuario(null);
    setCarrito([]);
    setCatalogo([]);
    setClienteVenta(null);
    setUltimosPrecios({});
    setCotizacionActivaId(null);
    setPantallaActiva('inicio');
  }

  if (validandoSesion) {
    return null;
  }

  if (!usuario) {
    return (
      <Login
        aviso={avisoLogin}
        onLogin={(u) => {
          setAvisoLogin(null);
          setUsuario(u);
        }}
      />
    );
  }

  interface OpcionSubmenu {
    pantalla: Pantalla;
    icono: NombreIcono;
    titulo: string;
    descripcion: string;
    clase: string;
  }

  function renderSubmenu(titulo: string, opciones: OpcionSubmenu[]) {
    const visibles = opciones.filter((o) => puedeVer(o.pantalla, usuario!));
    return (
      <>
        <header className="encabezado">
          <button className="boton-secundario" onClick={volverAlInicio} style={{ height: 40, width: 'auto', marginTop: 0, padding: '0 16px' }}>
            ← Inicio
          </button>
          <strong>{titulo}</strong>
        </header>
        <div className="grid-menu">
          {visibles.map((o) => (
            <div key={o.pantalla} className="tarjeta-menu" onClick={() => abrirPantalla(o.pantalla)}>
              <div className={`icono-menu ${o.clase}`}><Icono nombre={o.icono} size={22} /></div>
              <div>
                <p className="titulo-menu">{o.titulo}</p>
                <p className="descripcion-menu">{o.descripcion}</p>
              </div>
            </div>
          ))}
        </div>
      </>
    );
  }

  function renderPantalla() {
    if (!usuario) return null;

    // Si por alguna razon se quedo activa una pantalla que este usuario
    // ya no puede ver (cambio de permisos, etc), lo regresamos al inicio
    // en vez de mostrar un componente que el backend le va a rechazar.
    if (pantallaActiva !== 'inicio' && pantallaActiva !== 'catalogo' && !puedeVer(pantallaActiva, usuario)) {
      setPantallaActiva('inicio');
      return null;
    }

    if (pantallaActiva === 'clientesMenu') {
      return renderSubmenu('Cobranza', [
        { pantalla: 'clientes', icono: 'clientes', titulo: 'Clientes', descripcion: 'Alta, edición y datos', clase: 'boton-flotante-cartera' },
        { pantalla: 'cartera', icono: 'cobranza', titulo: 'Cartera (cuentas por cobrar)', descripcion: 'Clientes con saldo pendiente', clase: 'boton-flotante-cartera' },
        { pantalla: 'carteraVencida', icono: 'reloj', titulo: 'Cartera vencida', descripcion: 'Notas de más de 1 año y saldos heredados', clase: 'boton-flotante-historial' },
        { pantalla: 'notasAntiguas', icono: 'calendario', titulo: 'Notas antiguas', descripcion: 'Notas con más de 7 días sin liquidarse', clase: 'boton-flotante-cartera' },
        { pantalla: 'pagosRecibidos', icono: 'documento', titulo: 'Pagos recibidos', descripcion: 'Detalle de cobranza: cada pago, a qué nota y cuándo', clase: 'boton-flotante-cartera' },
        { pantalla: 'llamadasHoy', icono: 'telefono', titulo: 'Llamadas de hoy', descripcion: 'A quién hablarle hoy para ofrecer producto', clase: 'boton-flotante-cartera' },
      ]);
    }
    if (pantallaActiva === 'inventarioMenu') {
      return renderSubmenu('Inventario', [
        { pantalla: 'productos', icono: 'bolsa', titulo: 'Productos', descripcion: 'Stock, historial y ajustes', clase: 'boton-flotante-ajuste' },
        { pantalla: 'movimientosInventario', icono: 'movimientos', titulo: 'Movimientos de inventario', descripcion: 'Entradas, salidas, merma y correcciones', clase: 'boton-flotante-historial' },
        { pantalla: 'antiguedadStock', icono: 'reloj', titulo: 'Antigüedad de stock', descripcion: 'Lotes con más de 15 días sin venderse', clase: 'boton-flotante-historial' },
      ]);
    }
    if (pantallaActiva === 'finanzasMenu') {
      return renderSubmenu('Finanzas', [
        { pantalla: 'corte', icono: 'calculadora', titulo: 'Corte de caja', descripcion: 'Cierre diario de efectivo y banco', clase: 'boton-flotante-corte' },
        { pantalla: 'gastos', icono: 'cartera', titulo: 'Gastos', descripcion: 'Registrar y ver gastos operativos', clase: 'boton-flotante-gastos' },
        { pantalla: 'depositos', icono: 'banco', titulo: 'Depósitos a banco', descripcion: 'Traspasar efectivo a banco', clase: 'boton-flotante-gastos' },
        { pantalla: 'dashboard', icono: 'finanzas', titulo: 'Estadísticas', descripcion: 'Ventas, utilidad y mas vendidos', clase: 'boton-flotante-dashboard' },
        { pantalla: 'analiticaVentas', icono: 'objetivo', titulo: 'Analítica de ventas', descripcion: 'Clientes que dejaron de comprar o compran menos', clase: 'boton-flotante-dashboard' },
      ]);
    }
    if (pantallaActiva === 'configuracionMenu') {
      return renderSubmenu('Configuración', [
        { pantalla: 'configuracion', icono: 'configuracion', titulo: 'Datos del negocio', descripcion: 'Negocio, recibo e impresora', clase: 'boton-flotante-ajuste' },
        { pantalla: 'configuracionRecibo', icono: 'impresora', titulo: 'Recibo e impresora', descripcion: 'Encabezado, pie de página y conectar impresora', clase: 'boton-flotante-ajuste' },
        { pantalla: 'usuarios', icono: 'usuario', titulo: 'Usuarios', descripcion: 'Altas, PIN y permisos', clase: 'boton-flotante-usuarios' },
        { pantalla: 'herramientas', icono: 'herramientas', titulo: 'Herramientas', descripcion: 'Carga inicial y reinicio de datos', clase: 'boton-flotante-ajuste' },
        ...(usuario.rolBase === 'administrador'
          ? [
              { pantalla: 'respaldos' as Pantalla, icono: 'respaldo' as NombreIcono, titulo: 'Respaldos', descripcion: 'Crear, descargar y restaurar respaldos', clase: 'boton-flotante-ajuste' },
              { pantalla: 'whatsapp' as Pantalla, icono: 'telefono' as NombreIcono, titulo: 'Conectar WhatsApp', descripcion: 'Saber qué anuncio trajo cada venta', clase: 'boton-flotante-ajuste' },
              { pantalla: 'categoriasGasto' as Pantalla, icono: 'etiqueta' as NombreIcono, titulo: 'Categorías y automóviles', descripcion: 'Subcategorías de gasto y vehículos del negocio', clase: 'boton-flotante-gastos' },
            ]
          : []),
      ]);
    }

    if (pantallaActiva === 'proveedoresMenu') {
      return renderSubmenu('Proveedores', [
        { pantalla: 'proveedores', icono: 'proveedores', titulo: 'Proveedores', descripcion: 'Alta y edición de proveedores', clase: 'boton-flotante-cuentas' },
        { pantalla: 'compra', icono: 'inventario', titulo: 'Registrar compra', descripcion: 'Nueva compra a proveedor', clase: 'boton-flotante-cuentas' },
        { pantalla: 'tablaPrecios', icono: 'etiqueta', titulo: 'Tabla de precios', descripcion: 'Comparar el mejor precio de compra entre proveedores', clase: 'boton-flotante-cuentas' },
        { pantalla: 'historialCompras', icono: 'documento', titulo: 'Historial de compras', descripcion: 'Todas, pagadas y pendientes', clase: 'boton-flotante-historial' },
        { pantalla: 'cuentas', icono: 'tarjeta', titulo: 'Registrar pago a factura', descripcion: 'Abonar una factura pendiente (cuentas por pagar)', clase: 'boton-flotante-cuentas' },
        { pantalla: 'facturasPendientes', icono: 'pendientes', titulo: 'Facturas por pagar', descripcion: 'Solo ver el listado', clase: 'boton-flotante-historial' },
      ]);
    }

    if (pantallaActiva === 'compra') {
      return <PantallaCompra onCompletada={compraCompletada} onCerrar={() => abrirPantalla('proveedoresMenu')} />;
    }
    if (pantallaActiva === 'cartera') {
      return <AdminCartera onCerrar={() => abrirPantalla('clientesMenu')} />;
    }
    if (pantallaActiva === 'carteraVencida') {
      return <AdminCartera key="vencida" vencida onCerrar={() => abrirPantalla('clientesMenu')} />;
    }
    if (pantallaActiva === 'notasAntiguas') {
      return <AdminNotasAntiguas onCerrar={() => abrirPantalla('clientesMenu')} />;
    }
    if (pantallaActiva === 'pagosRecibidos') {
      return <AdminPagosRecibidos onCerrar={() => abrirPantalla('clientesMenu')} esAdmin={usuario.rolBase === 'administrador'} />;
    }
    if (pantallaActiva === 'cuentas') {
      return <AdminCuentasPorPagar onCerrar={() => abrirPantalla('proveedoresMenu')} />;
    }
    if (pantallaActiva === 'facturasPendientes') {
      return <AdminFacturasPendientes onCerrar={() => abrirPantalla('proveedoresMenu')} />;
    }
    if (pantallaActiva === 'proveedores') {
      return (
        <AdminProveedores
          onCerrar={() => abrirPantalla('proveedoresMenu')}
          esAdmin={usuario.rolBase === 'administrador'}
          puedeVerCostos={!!usuario.permisos?.puedeVerCostos}
        />
      );
    }
    if (pantallaActiva === 'tablaPrecios') {
      return <AdminTablaPrecios onCerrar={() => abrirPantalla('proveedoresMenu')} />;
    }
    if (pantallaActiva === 'historialCompras') {
      return <AdminHistorialCompras onCerrar={() => abrirPantalla('proveedoresMenu')} />;
    }
    if (pantallaActiva === 'usuarios') {
      return <AdminUsuarios onCerrar={() => abrirPantalla('configuracionMenu')} />;
    }
    if (pantallaActiva === 'herramientas') {
      return <AdminHerramientas onCerrar={() => abrirPantalla('configuracionMenu')} />;
    }
    if (pantallaActiva === 'respaldos') {
      return <AdminBackups onCerrar={() => abrirPantalla('configuracionMenu')} />;
    }
    if (pantallaActiva === 'chats') {
      return <ChatsWhatsapp onCerrar={volverAlInicio} />;
    }
    if (pantallaActiva === 'whatsapp') {
      return <AdminWhatsapp onCerrar={() => abrirPantalla('configuracionMenu')} />;
    }
    if (pantallaActiva === 'prospeccion') {
      return <AdminProspeccion onCerrar={volverAlInicio} />;
    }
    if (pantallaActiva === 'gastos') {
      return (
        <AdminGastos
          onCerrar={() => abrirPantalla('finanzasMenu')}
          esAdmin={usuario.rolBase === 'administrador'}
          onAbrirCategorias={() => abrirPantalla('categoriasGasto')}
        />
      );
    }
    if (pantallaActiva === 'categoriasGasto') {
      return <AdminCategoriasGasto onCerrar={() => abrirPantalla('configuracionMenu')} />;
    }
    if (pantallaActiva === 'depositos') {
      return <AdminDepositos onCerrar={() => abrirPantalla('finanzasMenu')} />;
    }
    if (pantallaActiva === 'corte') {
      return (
        <AdminCorteCaja
          esAdmin={usuario.rolBase === 'administrador'}
          onCerrar={() => abrirPantalla('finanzasMenu')}
          onVerHistorial={usuario.rolBase === 'administrador' ? () => abrirPantalla('historialCortes') : undefined}
        />
      );
    }
    if (pantallaActiva === 'historialCortes') {
      return <AdminHistorialCortes onCerrar={() => abrirPantalla('corte')} />;
    }
    if (pantallaActiva === 'configuracion') {
      return <AdminConfiguracion onCerrar={() => abrirPantalla('configuracionMenu')} onIrARecibo={() => abrirPantalla('configuracionRecibo')} />;
    }
    if (pantallaActiva === 'configuracionRecibo') {
      return (
        <ConfiguracionRecibo
          onCerrar={() => abrirPantalla('configuracionMenu')}
          onIrAImpresora={() => abrirPantalla('configuracionImpresora')}
        />
      );
    }
    if (pantallaActiva === 'configuracionImpresora') {
      return <ConfiguracionImpresora onCerrar={() => abrirPantalla('configuracionRecibo')} />;
    }
    if (pantallaActiva === 'dashboard') {
      return <AdminDashboard esAdmin={usuario.rolBase === 'administrador'} onCerrar={() => abrirPantalla('finanzasMenu')} />;
    }
    if (pantallaActiva === 'ajuste') {
      return (
        <AdminAjusteInventario
          onCerrar={() => abrirPantalla('productos')}
          varianteInicial={varianteParaAjuste ?? undefined}
        />
      );
    }
    if (pantallaActiva === 'productos') {
      return (
        <AdminProductos
          onCerrar={() => abrirPantalla('inventarioMenu')}
          onIrAjusteGeneral={() => {
            setVarianteParaAjuste(null);
            abrirPantalla('ajuste');
          }}
          onRegistrarAjuste={(v) => {
            setVarianteParaAjuste(v);
            abrirPantalla('ajuste');
          }}
          esAdmin={usuario.rolBase === 'administrador'}
        />
      );
    }
    if (pantallaActiva === 'clientes') {
      return (
        <AdminClientes
          onCerrar={() => abrirPantalla('inicio')}
          onVerPendientes={() => verPendientes('clientes')}
          esAdmin={usuario.rolBase === 'administrador'}
          usuarioId={usuario.id}
        />
      );
    }
    if (pantallaActiva === 'llamadasHoy') {
      return (
        <AdminLlamadasHoy
          onCerrar={() => abrirPantalla('clientesMenu')}
          onAbrirProspecto={(id) => {
            setProspectoAbrirId(id);
            abrirPantalla('prospectos');
          }}
        />
      );
    }
    if (pantallaActiva === 'prospectos') {
      return (
        <AdminProspectos
          key={prospectoAbrirId ?? 'lista'}
          onCerrar={() => {
            setProspectoAbrirId(null);
            volverAlInicio();
          }}
          esAdmin={usuario.rolBase === 'administrador'}
          usuarioId={usuario.id}
          prospectoInicialId={prospectoAbrirId}
        />
      );
    }
    if (pantallaActiva === 'pendientes') {
      return <AdminPendientes onCerrar={() => abrirPantalla(regresoPendientes)} />;
    }
    if (pantallaActiva === 'movimientosInventario') {
      return <AdminMovimientosInventario onCerrar={() => abrirPantalla('inventarioMenu')} />;
    }
    if (pantallaActiva === 'antiguedadStock') {
      return <AdminAntiguedadStock onCerrar={() => abrirPantalla('inventarioMenu')} />;
    }
    if (pantallaActiva === 'analiticaVentas') {
      return <AdminAnaliticaVentas onCerrar={() => abrirPantalla('finanzasMenu')} />;
    }
    if (pantallaActiva === 'ventasOffline') {
      return (
        <VentasOffline
          onCerrar={() => abrirPantalla('inicio')}
          onCambio={() => setVentasPendientesCount(contarVentasPendientes())}
        />
      );
    }

    if (pantallaActiva === 'seleccionarClienteVenta') {
      return (
        <SeleccionarClienteVenta
          onSeleccionar={seleccionarClienteParaVenta}
          onCerrar={() => abrirPantalla('inicio')}
        />
      );
    }

    if (pantallaActiva === 'cotizacionesPendientes') {
      return (
        <CotizacionesPendientes
          vendedorNombre={usuario.nombre}
          onCerrar={() => abrirPantalla('inicio')}
          onCambio={cargarCotizacionesPendientesCount}
          onVentaConfirmada={(recibo) => setReciboActivo(recibo)}
        />
      );
    }

    if (pantallaActiva === 'catalogo' && clienteVenta) {
      // Producto, marca, categoria o precio, en un solo campo.
      const catalogoFiltrado = catalogo.filter((v) =>
        coincideBusqueda(busquedaProducto, [v.producto, v.marca, v.categoria], [v.precioVenta])
      );

      return (
        <>
          <header className="encabezado">
            <button className="boton-secundario" onClick={volverAlInicio} style={{ height: 40, width: 'auto', marginTop: 0, padding: '0 16px' }}>
              ← Inicio
            </button>
          </header>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, marginBottom: 4 }}>
            <span>Cliente: <strong>{clienteVenta.nombre}</strong></span>
            <button className="boton-secundario" onClick={cambiarClienteVenta} style={{ height: 32, width: 'auto', marginTop: 0, padding: '0 12px', fontSize: 12 }}>
              Cambiar
            </button>
          </div>

          {mensaje && (
            <div className="banner-mensaje" onClick={() => setMensaje(null)}>
              {mensaje}
            </div>
          )}

          <input
            className="buscador"
            placeholder="Buscar producto, marca o precio"
            value={busquedaProducto}
            onChange={(e) => setBusquedaProducto(e.target.value)}
            style={{ marginBottom: 10 }}
          />

          {cargando && catalogo.length === 0 ? (
            <p style={{ textAlign: 'center', color: 'var(--ios-secondary-label)', marginTop: 24 }}>Cargando catalogo...</p>
          ) : catalogoFiltrado.length === 0 ? (
            <p className="sin-resultados">No hay productos que coincidan.</p>
          ) : (
            <div className="lista-productos">
              {catalogoFiltrado.map((v) => (
                <div
                  key={v.id}
                  className={`fila-producto ${v.pocoStock ? 'poco-stock' : ''}`}
                  onClick={() => setVarianteSeleccionada(v)}
                >
                  <div>
                    <p className="nombre">{v.producto}</p>
                    <p className="marca">
                      {v.marca} {v.pocoStock && '· poco stock'}
                    </p>
                  </div>
                  <div className="fila-precio">
                    <span>{formatoMoneda(v.precioVenta)}/kg</span>
                    <span className="stock">{v.stockDisponible} kg</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      );
    }

    if (pantallaActiva === 'ventas') {
      return <AdminHistorialVentas esAdmin={usuario.rolBase === 'administrador'} onCerrar={volverAlInicio} />;
    }

    // Pantalla de inicio (landing): saludo, nueva venta, avisos y accesos.
    // El historial de ventas NO aparece aqui (pantalla 'ventas').
    return (
      <Inicio
        nombreUsuario={usuario.nombre}
        previas={{ ...previasInicio, ventasOffline: ventasPendientesCount > 0 ? obtenerVentasPendientes() : [] }}
        accesos={OPCIONES_MENU.filter((o) => o.pantalla !== 'inicio' && puedeVer(o.pantalla, usuario)).flatMap((o) => {
          const acceso = {
            clave: o.pantalla,
            icono: o.icono,
            titulo: o.titulo,
            descripcion: o.descripcion,
            color: o.color,
            onAbrir: () => abrirPantalla(o.pantalla),
            contador: o.pantalla === 'chats' ? chatsNoLeidos : undefined,
          };
          // Pendientes va justo despues de Clientes (ya no vive en Cobranza).
          if (o.pantalla !== 'clientes' || !puedeVer('pendientes', usuario)) return [acceso];
          return [
            acceso,
            {
              clave: 'pendientes',
              icono: 'tarea' as NombreIcono,
              titulo: 'Pendientes',
              descripcion: 'Recordatorios y tareas programadas',
              color: '#5b6b9a',
              onAbrir: () => verPendientes('inicio'),
              contador: previasInicio.pendientes.length || undefined,
            },
          ];
        })}
        onVerPendientes={() => verPendientes('inicio')}
        onAbrirMenu={() => setMenuAbierto(true)}
        onNuevaVenta={iniciarNuevaVenta}
        onVerSinSincronizar={() => abrirPantalla('ventasOffline')}
        ventasPendientesCount={ventasPendientesCount}
        onVerCotizaciones={() => abrirPantalla('cotizacionesPendientes')}
        cotizacionesPendientesCount={cotizacionesPendientesCount}
        onVerAntiguedadStock={() => abrirPantalla('antiguedadStock')}
        lotesAntiguosCount={lotesAntiguosCount}
        onVerAnaliticaVentas={() => abrirPantalla('analiticaVentas')}
        clientesEnRiesgoCount={clientesEnRiesgoCount}
        onVerLlamadasHoy={() => abrirPantalla('llamadasHoy')}
        llamadasPendientesHoyCount={llamadasPendientesHoyCount}
        onVerNotasAntiguas={() => abrirPantalla('notasAntiguas')}
        notasAntiguasCount={notasAntiguasCount}
        onVerChats={() => abrirPantalla('chats')}
        chatsNoLeidos={chatsNoLeidos}
        mensajeGlobal={mensaje}
        onCerrarMensajeGlobal={() => setMensaje(null)}
      />
    );
  }

  const seccionActivaSidebar = SECCION_DE_PANTALLA[pantallaActiva] ?? pantallaActiva;

  return (
    <div className="app-shell">
      {/* Solo visible en pantallas anchas (laptop/desktop, ver index.css) --
          en celular la navegacion sigue siendo el menu ☰ de siempre. */}
      <aside className="sidebar-desktop">
        <img src={logoMrCarnes} alt="Mr Carnes" className="sidebar-desktop-logo" />
        <nav className="sidebar-desktop-nav">
          {OPCIONES_MENU.filter((o) => puedeVer(o.pantalla, usuario)).map((o) => (
            <div
              key={o.pantalla}
              className={`sidebar-desktop-item${seccionActivaSidebar === o.pantalla ? ' activo' : ''}`}
              onClick={() => abrirPantalla(o.pantalla)}
            >
              <span className="sidebar-desktop-icono" style={{ background: o.color }}><Icono nombre={o.icono} size={16} /></span>
              <span>{o.titulo}</span>
              {o.pantalla === 'chats' && chatsNoLeidos > 0 && <span className="chats-no-leidos" style={{ marginLeft: 'auto' }}>{chatsNoLeidos}</span>}
            </div>
          ))}
        </nav>
        <div className="sidebar-desktop-footer">
          <div>
            <strong>{usuario.nombre}</strong>
            <small>{usuario.rolBase}</small>
          </div>
          <SelectorTema />
          <button className="boton-secundario" onClick={handleLogout} style={{ width: '100%' }}>
            Salir
          </button>
        </div>
      </aside>

      <div className={`app${pantallaActiva === 'catalogo' && carrito.length > 0 ? ' con-carrito' : ''}`}>
      <div
        className="barra-logo-movil"
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          alignItems: 'center',
          padding: '6px 12px',
          background: 'var(--superficie)',
          borderBottom: '1px solid var(--borde-suave)',
        }}
      >
        <img src={logoMrCarnes} alt="Mr Carnes" style={{ height: 28, width: 'auto' }} />
      </div>

      {!enLinea && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            zIndex: 20,
            background: 'var(--ios-orange)',
            color: 'white',
            textAlign: 'center',
            fontSize: 12,
            fontWeight: 600,
            padding: '6px 0',
          }}
        >
          <Icono nombre="sinconexion" size={16} /> Sin conexión — puedes seguir vendiendo, se sincronizará solo
        </div>
      )}
      {renderPantalla()}

      {pantallaActiva === 'catalogo' && varianteSeleccionada && (
        <ModalAgregarProducto
          variante={varianteSeleccionada}
          cantidadYaEnCarrito={carrito
            .filter((i) => i.varianteId === varianteSeleccionada.id)
            .reduce((acc, i) => acc + i.cantidad, 0)}
          ultimoPrecio={ultimosPrecios[varianteSeleccionada.id] ?? null}
          onAgregar={agregarAlCarrito}
          onCerrar={() => setVarianteSeleccionada(null)}
        />
      )}

      {pantallaActiva === 'catalogo' && mostrarCheckout && clienteVenta && (
        <Checkout
          items={carrito}
          cliente={clienteVenta}
          onCambiarCliente={cambiarClienteVenta}
          onConfirmar={confirmarVenta}
          guardandoVenta={guardandoVenta}
          onEnviarCotizacion={enviarCotizacion}
          enviandoCotizacion={enviandoCotizacion}
          cotizacionEnviada={cotizacionActivaId !== null}
          mensajeCotizacion={mensajeCotizacion}
          errorServidor={errorVenta}
          onCerrar={() => {
            setMostrarCheckout(false);
            setErrorVenta(null);
          }}
        />
      )}

      {reciboActivo && (
        <ReciboModal datos={reciboActivo} onCerrar={() => setReciboActivo(null)} />
      )}

      {cotizacionParaCompartir && (
        <CotizacionModal datos={cotizacionParaCompartir} onCerrar={() => setCotizacionParaCompartir(null)} />
      )}

      {pantallaActiva === 'catalogo' && (
        <Carrito items={carrito} onCobrar={() => setMostrarCheckout(true)} onEliminar={eliminarDelCarrito} />
      )}

      {menuAbierto && (
        <div
          onClick={() => setMenuAbierto(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.35)',
            zIndex: 45,
            display: 'flex',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="menu-movil-panel"
            style={{
              background: 'var(--superficie)',
              width: 280,
              maxWidth: '80vw',
              height: '100%',
              // Si el menu no cabe en la pantalla del telefono, se desplaza.
              overflowY: 'auto',
              overscrollBehavior: 'contain',
              WebkitOverflowScrolling: 'touch',
              boxSizing: 'border-box',
              padding: '1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              boxShadow: '2px 0 12px rgba(0,0,0,0.15)',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', marginBottom: 8 }}>
              <strong>{usuario.nombre}</strong>
              <small className="t-tenue">{usuario.rolBase}</small>
            </div>

            {OPCIONES_MENU.filter((o) => puedeVer(o.pantalla, usuario)).map((o) => (
              <div
                key={o.pantalla}
                onClick={() => {
                  abrirPantalla(o.pantalla);
                  setMenuAbierto(false);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 8px',
                  borderRadius: 10,
                  cursor: 'pointer',
                }}
              >
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 34,
                    height: 34,
                    minWidth: 34,
                    borderRadius: 10,
                    background: o.color,
                    color: 'white',
                  }}
                >
                  <Icono nombre={o.icono} size={18} />
                </span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{o.titulo}</div>
                  <div className="t-tenue-12">{o.descripcion}</div>
                </div>
                {o.pantalla === 'chats' && chatsNoLeidos > 0 && <span className="chats-no-leidos">{chatsNoLeidos}</span>}
              </div>
            ))}

            <div className="flex-1" />
            <div style={{ marginBottom: 8 }}>
              <SelectorTema />
            </div>
            <button
              className="boton-secundario"
              onClick={() => {
                setMenuAbierto(false);
                handleLogout();
              }}
              style={{ width: '100%' }}
            >
              Salir
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
