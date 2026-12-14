import { Icono, type NombreIcono } from './iconos';
import { formatoMoneda, formatoKg } from './formato';
import type {
  ResumenChat,
  CotizacionResumen,
  LlamadaHoy,
  ProspectoResumen,
  NotaAntigua,
  ClienteEnRiesgo,
  LoteAntiguo,
  Pendiente,
} from './api';
import type { VentaPendiente } from './offline';

// Listas completas de cada pendiente, para la vista previa de cada ficha.
// App.tsx ya las descarga para contarlas; aqui solo se muestran las primeras.
export interface PreviasInicio {
  chats: ResumenChat[];
  ventasOffline: VentaPendiente[];
  cotizaciones: CotizacionResumen[];
  llamadas: LlamadaHoy[];
  prospectosHoy: ProspectoResumen[];
  notas: NotaAntigua[];
  clientesRiesgo: ClienteEnRiesgo[];
  lotes: LoteAntiguo[];
  pendientes: Pendiente[];
}

export const PREVIAS_VACIAS: PreviasInicio = {
  chats: [],
  ventasOffline: [],
  cotizaciones: [],
  llamadas: [],
  prospectosHoy: [],
  notas: [],
  clientesRiesgo: [],
  lotes: [],
  pendientes: [],
};

interface FilaPrevia {
  clave: string;
  principal: string;
  secundario?: string;
  derecha?: string;
}

interface FichaPendiente {
  clave: string;
  icono: NombreIcono;
  titulo: string;
  total: number;
  color: string;
  urgente?: boolean;
  filas: FilaPrevia[];
  onAbrir: () => void;
}

const FILAS_POR_FICHA = 3;

// Pantalla principal (landing) del POS: saludo, boton grande de nueva
// venta, avisos del dia y accesos a cada seccion. A proposito NO muestra
// el historial de ventas -- ese vive en su propia pantalla ("Ventas").

export interface AccesoInicio {
  clave: string;
  icono: NombreIcono;
  titulo: string;
  descripcion: string;
  color: string;
  onAbrir: () => void;
  contador?: number;
}

interface Props {
  nombreUsuario: string;
  previas: PreviasInicio;
  accesos: AccesoInicio[];
  onAbrirMenu: () => void;
  onVerPendientes: () => void;
  onNuevaVenta: () => void;
  onVerSinSincronizar: () => void;
  ventasPendientesCount: number;
  onVerCotizaciones: () => void;
  cotizacionesPendientesCount: number;
  onVerAntiguedadStock: () => void;
  lotesAntiguosCount: number;
  onVerAnaliticaVentas: () => void;
  clientesEnRiesgoCount: number;
  onVerLlamadasHoy: () => void;
  llamadasPendientesHoyCount: number;
  onVerNotasAntiguas: () => void;
  notasAntiguasCount: number;
  onVerChats: () => void;
  chatsNoLeidos: number;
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

export function Inicio(props: Props) {
  const ahora = new Date();
  const fechaTexto = ahora.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
  const fecha = fechaTexto.charAt(0).toUpperCase() + fechaTexto.slice(1);
  const primerNombre = props.nombreUsuario.trim().split(/\s+/)[0] || props.nombreUsuario;

  const p = props.previas;
  const hoyISO = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
  const fichas: FichaPendiente[] = [];
  if (props.chatsNoLeidos > 0)
    fichas.push({
      clave: 'chats', icono: 'telefono', titulo: 'Mensajes de WhatsApp sin leer', total: props.chatsNoLeidos, color: '#1f8f4e', urgente: true,
      onAbrir: props.onVerChats,
      filas: p.chats.filter((c) => c.noLeidos > 0).map((c) => ({
        clave: c.id,
        principal: c.cliente?.nombre || c.nombre || c.nombrePerfil || c.telefono,
        secundario: c.ultimoTexto || undefined,
        derecha: String(c.noLeidos),
      })),
    });
  if (props.ventasPendientesCount > 0)
    fichas.push({
      clave: 'sync', icono: 'sinconexion', titulo: 'Ventas sin sincronizar', total: props.ventasPendientesCount, color: '#c2410c', urgente: true,
      onAbrir: props.onVerSinSincronizar,
      filas: p.ventasOffline.map((v) => ({
        clave: v.id,
        principal: v.resumen.clienteNombre,
        secundario: v.estado === 'error' ? `Con error: ${v.error || 'revisar'}` : plural(v.resumen.totalItems, 'producto'),
        derecha: formatoMoneda(v.resumen.total),
      })),
    });
  if (p.pendientes.length > 0)
    fichas.push({
      clave: 'pendientes', icono: 'tarea', titulo: 'Pendientes', total: p.pendientes.length, color: '#5b6b9a',
      onAbrir: props.onVerPendientes,
      filas: [...p.pendientes].sort((a, b) => a.fecha.localeCompare(b.fecha)).map((t) => {
        const fechaTarea = new Date(t.fecha.slice(0, 10) + 'T12:00:00');
        const vencido = t.fecha.slice(0, 10) < hoyISO;
        return {
          clave: t.id,
          principal: t.concepto,
          secundario: [t.cliente?.nombre, t.notas].filter(Boolean).join(' · ') || undefined,
          derecha: vencido ? `Vencido ${fechaTarea.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}` : 'Hoy',
        };
      }),
    });
  if (props.cotizacionesPendientesCount > 0)
    fichas.push({
      clave: 'cotizaciones', icono: 'pendientes', titulo: 'Cotizaciones por confirmar', total: props.cotizacionesPendientesCount, color: '#3f6b73',
      onAbrir: props.onVerCotizaciones,
      filas: p.cotizaciones.map((c) => ({
        clave: c.id,
        principal: c.cliente.nombre,
        secundario: `Folio ${c.folio} · ${c.vendedor.nombre}`,
        derecha: formatoMoneda(c.total),
      })),
    });
  if (props.llamadasPendientesHoyCount > 0)
    fichas.push({
      clave: 'llamadas', icono: 'telefono', titulo: 'Llamadas de hoy', total: props.llamadasPendientesHoyCount, color: '#ab6f47',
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
  if (props.notasAntiguasCount > 0)
    fichas.push({
      clave: 'notas', icono: 'calendario', titulo: 'Notas con más de 7 días', total: props.notasAntiguasCount, color: '#4f7a5f',
      onAbrir: props.onVerNotasAntiguas,
      filas: [...p.notas].sort((a, b) => b.diasAntiguedad - a.diasAntiguedad).map((n) => ({
        clave: n.id,
        principal: n.clienteNombre,
        secundario: `Folio ${n.folio} · ${n.diasAntiguedad} días`,
        derecha: formatoMoneda(n.saldoPendiente),
      })),
    });
  if (props.clientesEnRiesgoCount > 0)
    fichas.push({
      clave: 'riesgo', icono: 'objetivo', titulo: 'Clientes en riesgo', total: props.clientesEnRiesgoCount, color: '#8a5a6e',
      onAbrir: props.onVerAnaliticaVentas,
      filas: [...p.clientesRiesgo].sort((a, b) => b.prioridadPct - a.prioridadPct).map((c) => ({
        clave: c.id,
        principal: c.nombre,
        secundario: `${c.diasSinComprar} días sin comprar (suele cada ${Math.round(c.intervaloPromedioDias)})`,
      })),
    });
  if (props.lotesAntiguosCount > 0)
    fichas.push({
      clave: 'lotes', icono: 'reloj', titulo: 'Lotes con más de 15 días', total: props.lotesAntiguosCount, color: '#b8892f',
      onAbrir: props.onVerAntiguedadStock,
      filas: p.lotes.filter((l) => l.critico).sort((a, b) => b.diasEnStock - a.diasEnStock).map((l) => ({
        clave: l.id,
        principal: `${l.producto} · ${l.marca}`,
        secundario: `${l.diasEnStock} días · ${l.proveedor}`,
        derecha: `${formatoKg(l.cantidadDisponible)} kg`,
      })),
    });

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla contenido-760 inicio">
        <div className="inicio-encabezado">
          <button className="boton-hamburguesa" onClick={props.onAbrirMenu} style={{ width: 'auto', padding: '0 14px' }} aria-label="Menú">☰</button>
          <div>
            <p className="inicio-fecha">{fecha}</p>
            <h2 className="m-0">{saludo(ahora.getHours())}, {primerNombre}</h2>
          </div>
        </div>

        {props.mensajeGlobal && (
          <div className="banner-mensaje" onClick={props.onCerrarMensajeGlobal}>
            {props.mensajeGlobal}
          </div>
        )}

        <button type="button" className="inicio-nueva-venta" onClick={props.onNuevaVenta}>
          <span className="inicio-nueva-venta-icono"><Icono nombre="ventas" size={26} /></span>
          <span className="inicio-nueva-venta-texto">
            <strong>Nueva venta</strong>
            <small>Elegir cliente y productos</small>
          </span>
          <span aria-hidden="true" className="inicio-flecha">›</span>
        </button>

        <section>
          <h3 className="inicio-subtitulo">Pendientes de hoy</h3>
          {fichas.length === 0 ? (
            <p className="inicio-todo-al-dia">Todo al día. No hay avisos pendientes.</p>
          ) : (
            <div className="inicio-fichas">
              {fichas.map((f) => {
                const visibles = f.filas.slice(0, FILAS_POR_FICHA);
                // Cuenta filas (p. ej. chats), no el total del contador (mensajes).
                const restantes = f.filas.length - visibles.length;
                return (
                  <button
                    key={f.clave}
                    type="button"
                    className={`inicio-ficha${f.urgente ? ' inicio-ficha-urgente' : ''}`}
                    style={{ ['--color-ficha' as string]: f.color }}
                    onClick={f.onAbrir}
                  >
                    <span className="inicio-ficha-cabecera">
                      <span className="inicio-ficha-icono"><Icono nombre={f.icono} size={22} /></span>
                      <span className="inicio-ficha-titulo">{f.titulo}</span>
                      <span className="inicio-ficha-total">{f.total}</span>
                    </span>
                    {visibles.length > 0 && (
                      <span className="inicio-ficha-filas">
                        {visibles.map((r) => (
                          <span key={r.clave} className="inicio-ficha-fila">
                            <span className="inicio-ficha-fila-texto">
                              <span className="inicio-ficha-principal">{r.principal}</span>
                              {r.secundario && <span className="inicio-ficha-secundario">{r.secundario}</span>}
                            </span>
                            {r.derecha && <span className="inicio-ficha-derecha">{r.derecha}</span>}
                          </span>
                        ))}
                      </span>
                    )}
                    <span className="inicio-ficha-pie">
                      {restantes > 0 && visibles.length > 0 ? `y ${restantes} más` : ''}
                      <span className="inicio-ficha-ver">Ver todo ›</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section>
          <h3 className="inicio-subtitulo">Accesos</h3>
          <div className="grid-menu">
            {props.accesos.map((o) => (
              <div key={o.clave} className="tarjeta-menu" onClick={o.onAbrir}>
                <div className="icono-menu" style={{ background: o.color }}><Icono nombre={o.icono} size={22} /></div>
                <div className="flex-1">
                  <p className="titulo-menu">{o.titulo}</p>
                  <p className="descripcion-menu">{o.descripcion}</p>
                </div>
                {!!o.contador && <span className="inicio-contador">{o.contador}</span>}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
