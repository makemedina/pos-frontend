import { Icono, type NombreIcono } from './iconos';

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
  accesos: AccesoInicio[];
  onAbrirMenu: () => void;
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

  const avisos: { clave: string; icono: NombreIcono; texto: string; urgente?: boolean; onClick: () => void }[] = [];
  if (props.chatsNoLeidos > 0)
    avisos.push({ clave: 'chats', icono: 'telefono', texto: plural(props.chatsNoLeidos, 'mensaje') + ' de WhatsApp', urgente: true, onClick: props.onVerChats });
  if (props.ventasPendientesCount > 0)
    avisos.push({ clave: 'sync', icono: 'sinconexion', texto: `${props.ventasPendientesCount} sin sincronizar`, urgente: true, onClick: props.onVerSinSincronizar });
  if (props.cotizacionesPendientesCount > 0)
    avisos.push({ clave: 'cotizaciones', icono: 'pendientes', texto: plural(props.cotizacionesPendientesCount, 'cotización', 'cotizaciones') + ' por confirmar', onClick: props.onVerCotizaciones });
  if (props.llamadasPendientesHoyCount > 0)
    avisos.push({ clave: 'llamadas', icono: 'telefono', texto: plural(props.llamadasPendientesHoyCount, 'llamada') + ' hoy', onClick: props.onVerLlamadasHoy });
  if (props.notasAntiguasCount > 0)
    avisos.push({ clave: 'notas', icono: 'calendario', texto: plural(props.notasAntiguasCount, 'nota') + ' +7 días', onClick: props.onVerNotasAntiguas });
  if (props.clientesEnRiesgoCount > 0)
    avisos.push({ clave: 'riesgo', icono: 'objetivo', texto: plural(props.clientesEnRiesgoCount, 'cliente') + ' en riesgo', onClick: props.onVerAnaliticaVentas });
  if (props.lotesAntiguosCount > 0)
    avisos.push({ clave: 'lotes', icono: 'reloj', texto: plural(props.lotesAntiguosCount, 'lote') + ' +15 días', onClick: props.onVerAntiguedadStock });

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
          {avisos.length === 0 ? (
            <p className="inicio-todo-al-dia">Todo al día. No hay avisos pendientes.</p>
          ) : (
            <div className="avisos">
              {avisos.map((a) => (
                <button key={a.clave} type="button" className={`aviso${a.urgente ? ' aviso-advertencia' : ''}`} onClick={a.onClick}>
                  <Icono nombre={a.icono} size={16} /> {a.texto}
                </button>
              ))}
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
