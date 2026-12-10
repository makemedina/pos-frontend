import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  listarChatsWhatsapp,
  abrirChatWhatsapp,
  enviarMensajeWhatsapp,
  mediaWhatsappUrl,
  type ResumenChat,
  type ChatAbierto,
  type MensajeChat,
} from './api';

// Chats del numero de WhatsApp de los anuncios. Ese numero esta dado de
// alta en la API de Meta, asi que no funciona en la app del celular: los
// mensajes llegan aqui y se contestan desde aqui. Se refresca solo cada
// pocos segundos (no hay conexion en vivo). El diseño imita a WhatsApp
// para que el equipo lo use sin pensar.

interface Props {
  onCerrar: () => void;
}

const REFRESCO_LISTA_MS = 8000;
const REFRESCO_CHAT_MS = 4000;
const COLORES_AVATAR = ['#00a884', '#53bdeb', '#ff7f5c', '#a77bf3', '#f5a623', '#25a6a0', '#e2669d', '#7a8bd6'];

function telefonoLegible(waId: string): string {
  const d = waId.replace(/\D/g, '');
  const diez = d.slice(-10);
  return diez.length === 10 ? `${diez.slice(0, 3)} ${diez.slice(3, 6)} ${diez.slice(6)}` : waId;
}

function mismoDia(a: Date, b: Date) {
  return a.toDateString() === b.toDateString();
}

function etiquetaDia(fecha: Date): string {
  const hoy = new Date();
  const ayer = new Date();
  ayer.setDate(hoy.getDate() - 1);
  if (mismoDia(fecha, hoy)) return 'Hoy';
  if (mismoDia(fecha, ayer)) return 'Ayer';
  return fecha.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
}

function hora(fecha: string | Date): string {
  return new Date(fecha).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });
}

function horaLista(fecha: string): string {
  const f = new Date(fecha);
  const hoy = new Date();
  if (mismoDia(f, hoy)) return hora(f);
  const ayer = new Date();
  ayer.setDate(hoy.getDate() - 1);
  if (mismoDia(f, ayer)) return 'Ayer';
  return f.toLocaleDateString('es-MX', { day: 'numeric', month: 'numeric', year: '2-digit' });
}

function nombreChat(c: { nombre: string | null; telefono: string; cliente: { nombre: string } | null }): string {
  return c.cliente?.nombre ?? c.nombre ?? telefonoLegible(c.telefono);
}

function Avatar({ nombre, telefono, grande }: { nombre: string; telefono: string; grande?: boolean }) {
  const letras =
    nombre
      .split(/\s+/)
      .filter((p) => /\p{L}/u.test(p))
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join('') || '#';
  const color = COLORES_AVATAR[Number(telefono.slice(-2)) % COLORES_AVATAR.length] ?? COLORES_AVATAR[0];
  return (
    <span className={`wa-avatar ${grande ? 'grande' : ''}`} style={{ background: color }} aria-hidden>
      {letras}
    </span>
  );
}

function Palomitas({ estado }: { estado: string | null }) {
  if (estado === 'failed') return <span className="wa-palomitas fallo" title="No se entregó">!</span>;
  const dos = estado === 'delivered' || estado === 'read';
  return (
    <svg
      className={`wa-palomitas ${estado === 'read' ? 'leido' : ''}`}
      viewBox="0 0 18 11"
      width="16"
      height="11"
      aria-label={estado === 'read' ? 'Leído' : dos ? 'Entregado' : 'Enviado'}
    >
      <path d="M1 6l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      {dos && <path d="M7 7.5l1.5 1.5 6-7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

/** Foto, audio, video o documento: se baja con el token y se muestra como blob. */
function MediaMensaje({ mensaje }: { mensaje: MensajeChat }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!mensaje.mediaId) return;
    let vivo = true;
    let creada: string | null = null;
    mediaWhatsappUrl(mensaje.mediaId)
      .then((u) => {
        creada = u;
        if (vivo) setUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch(() => vivo && setError(true));
    return () => {
      vivo = false;
      if (creada) URL.revokeObjectURL(creada);
    };
  }, [mensaje.mediaId]);

  if (error) return <div className="wa-media-aviso">No se pudo cargar el archivo.</div>;
  if (!url) return <div className="wa-media-aviso">Cargando archivo...</div>;
  switch (mensaje.tipo) {
    case 'image':
    case 'sticker':
      return (
        <a href={url} target="_blank" rel="noreferrer">
          <img src={url} alt="Foto" className={mensaje.tipo === 'sticker' ? 'wa-sticker' : 'wa-imagen'} />
        </a>
      );
    case 'audio':
      return <audio controls src={url} className="wa-audio" />;
    case 'video':
      return <video controls src={url} className="wa-imagen" />;
    default:
      return (
        <a href={url} download={mensaje.nombreArchivo ?? 'archivo'} className="wa-documento">
          📄 {mensaje.nombreArchivo ?? 'Descargar documento'}
        </a>
      );
  }
}

function Burbuja({ m, primeraDelGrupo }: { m: MensajeChat; primeraDelGrupo: boolean }) {
  return (
    <div className={`wa-fila ${m.entrante ? 'entrante' : 'saliente'} ${primeraDelGrupo ? 'primera' : ''}`}>
      <div className={`wa-burbuja ${m.entrante ? 'entrante' : 'saliente'}`}>
        {!m.entrante && m.usuarioNombre && primeraDelGrupo && <div className="wa-autor">{m.usuarioNombre}</div>}
        {m.mediaId && <MediaMensaje mensaje={m} />}
        {m.texto && <span className="wa-texto">{m.texto}</span>}
        <span className="wa-meta">
          {hora(m.enviadoEn)}
          {!m.entrante && <Palomitas estado={m.estado} />}
        </span>
        {m.estado === 'failed' && m.error && <div className="wa-error">No se entregó: {m.error}</div>}
      </div>
    </div>
  );
}

export function ChatsWhatsapp({ onCerrar }: Props) {
  const [chats, setChats] = useState<ResumenChat[] | null>(null);
  const [errorLista, setErrorLista] = useState<string | null>(null);
  const [abiertoId, setAbiertoId] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<ChatAbierto | null>(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const mensajesRef = useRef<HTMLDivElement | null>(null);
  const cajaRef = useRef<HTMLTextAreaElement | null>(null);
  const ultimoConteo = useRef(0);
  const abiertoRef = useRef<string | null>(null);

  async function cargarLista() {
    try {
      setChats(await listarChatsWhatsapp());
      setErrorLista(null);
    } catch (err: any) {
      setErrorLista(err?.error || 'No se pudieron cargar los chats.');
    }
  }

  async function cargarChat(id: string) {
    try {
      const datos = await abrirChatWhatsapp(id);
      // Una respuesta atrasada de otro chat no debe pisar el que esta abierto.
      if (abiertoRef.current === id) setAbierto(datos);
    } catch (err: any) {
      setErrorEnvio(err?.error || 'No se pudo abrir el chat.');
    }
  }

  useEffect(() => {
    cargarLista();
    const t = window.setInterval(() => !document.hidden && cargarLista(), REFRESCO_LISTA_MS);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    abiertoRef.current = abiertoId;
    setAbierto(null);
    setErrorEnvio(null);
    setTexto('');
    ultimoConteo.current = 0;
    if (!abiertoId) return;
    cargarChat(abiertoId).then(() => cargarLista());
    const t = window.setInterval(() => !document.hidden && cargarChat(abiertoId), REFRESCO_CHAT_MS);
    return () => window.clearInterval(t);
  }, [abiertoId]);

  // Baja al ultimo mensaje solo cuando llegan mensajes nuevos.
  useLayoutEffect(() => {
    const n = abierto?.mensajes.length ?? 0;
    if (n !== ultimoConteo.current && mensajesRef.current) {
      ultimoConteo.current = n;
      mensajesRef.current.scrollTop = mensajesRef.current.scrollHeight;
    }
  }, [abierto]);

  // La caja crece con el texto, hasta 6 renglones.
  useLayoutEffect(() => {
    const caja = cajaRef.current;
    if (!caja) return;
    caja.style.height = 'auto';
    caja.style.height = `${Math.min(caja.scrollHeight, 140)}px`;
  }, [texto, abierto?.chat.id]);

  async function enviar() {
    const limpio = texto.trim();
    if (!abiertoId || !limpio || enviando) return;
    setEnviando(true);
    setErrorEnvio(null);
    try {
      await enviarMensajeWhatsapp(abiertoId, limpio);
      setTexto('');
      await cargarChat(abiertoId);
      cargarLista();
      cajaRef.current?.focus();
    } catch (err: any) {
      setErrorEnvio(err?.error || 'WhatsApp no aceptó el mensaje.');
    } finally {
      setEnviando(false);
    }
  }

  const filtro = busqueda.trim().toLowerCase();
  const visibles = (chats ?? []).filter(
    (c) =>
      !filtro ||
      nombreChat(c).toLowerCase().includes(filtro) ||
      c.telefono.includes(filtro.replace(/\D/g, '') || '-'),
  );
  const ventanaAbierta = !!abierto?.chat.ventanaHasta;
  const horasRestantes = abierto?.chat.ventanaHasta
    ? (new Date(abierto.chat.ventanaHasta).getTime() - Date.now()) / 3_600_000
    : 0;

  return (
    <div className="wa-pantalla">
      <div className={`wa-app ${abiertoId ? 'con-chat' : ''}`}>
        <aside className="wa-lista">
          <header className="wa-lista-encabezado">
            <strong>Chats</strong>
            <button className="wa-boton-icono" onClick={onCerrar} aria-label="Cerrar chats" title="Cerrar">
              ✕
            </button>
          </header>
          <div className="wa-buscar">
            <input placeholder="Buscar un chat" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          </div>
          {errorLista && <div className="wa-aviso">{errorLista}</div>}
          <div className="wa-lista-items">
            {chats === null ? (
              <p className="wa-vacio">Cargando...</p>
            ) : visibles.length === 0 ? (
              <p className="wa-vacio">
                {chats.length === 0 ? 'Todavía no llega ningún mensaje al número de los anuncios.' : 'Sin resultados.'}
              </p>
            ) : (
              visibles.map((c) => (
                <button
                  key={c.id}
                  className={`wa-item ${c.id === abiertoId ? 'activo' : ''}`}
                  onClick={() => setAbiertoId(c.id)}
                >
                  <Avatar nombre={nombreChat(c)} telefono={c.telefono} />
                  <span className="wa-item-cuerpo">
                    <span className="wa-item-fila">
                      <span className="wa-item-nombre">{nombreChat(c)}</span>
                      <span className={`wa-item-hora ${c.noLeidos > 0 ? 'nuevo' : ''}`}>{horaLista(c.ultimoMensajeEn)}</span>
                    </span>
                    <span className="wa-item-fila">
                      <span className="wa-item-texto">
                        {c.anuncio && <span className="wa-etiqueta">Anuncio</span>}
                        {c.ultimoTexto ?? ''}
                      </span>
                      {c.noLeidos > 0 && <span className="wa-no-leidos">{c.noLeidos}</span>}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </aside>

        <section className="wa-chat">
          {!abiertoId ? (
            <div className="wa-portada">
              <div className="wa-portada-icono">💬</div>
              <h3>Chats de WhatsApp</h3>
              <p>Aquí llegan los mensajes del número de los anuncios. Elige un chat para contestar.</p>
            </div>
          ) : !abierto ? (
            <p className="wa-vacio">Cargando...</p>
          ) : (
            <>
              <header className="wa-chat-encabezado">
                <button className="wa-boton-icono wa-volver" onClick={() => setAbiertoId(null)} aria-label="Volver a la lista">
                  ←
                </button>
                <Avatar nombre={nombreChat(abierto.chat)} telefono={abierto.chat.telefono} grande />
                <div className="wa-chat-titulo">
                  <strong>{nombreChat(abierto.chat)}</strong>
                  <span>
                    {telefonoLegible(abierto.chat.telefono)}
                    {abierto.chat.cliente ? ' · Cliente registrado' : ' · No está registrado como cliente'}
                    {abierto.chat.anuncio ? ` · Anuncio: ${abierto.chat.anuncio}` : ''}
                  </span>
                </div>
              </header>

              <div className="wa-mensajes" ref={mensajesRef}>
                {abierto.mensajes.map((m, i) => {
                  const previo = abierto.mensajes[i - 1];
                  const fecha = new Date(m.enviadoEn);
                  const nuevoDia = !previo || !mismoDia(new Date(previo.enviadoEn), fecha);
                  const primera = nuevoDia || !previo || previo.entrante !== m.entrante;
                  return (
                    <Fragment key={m.id}>
                      {nuevoDia && <div className="wa-dia">{etiquetaDia(fecha)}</div>}
                      <Burbuja m={m} primeraDelGrupo={primera} />
                    </Fragment>
                  );
                })}
              </div>

              {errorEnvio && (
                <div className="wa-aviso" onClick={() => setErrorEnvio(null)}>
                  {errorEnvio}
                </div>
              )}

              {ventanaAbierta ? (
                <footer className="wa-escribir">
                  {horasRestantes < 3 && (
                    <div className="wa-ventana">
                      Puedes contestarle hasta las {hora(abierto.chat.ventanaHasta!)}
                    </div>
                  )}
                  <div className="wa-escribir-fila">
                    <textarea
                      ref={cajaRef}
                      rows={1}
                      placeholder="Escribe un mensaje"
                      value={texto}
                      onChange={(e) => setTexto(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(min-width: 900px)').matches) {
                          e.preventDefault();
                          enviar();
                        }
                      }}
                    />
                    <button
                      className="wa-enviar"
                      onClick={enviar}
                      disabled={enviando || !texto.trim()}
                      aria-label="Enviar"
                      title="Enviar"
                    >
                      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
                        <path fill="currentColor" d="M3.4 20.4l17.45-7.48a1 1 0 000-1.84L3.4 3.6a.993.993 0 00-1.39.91L2 9.12c0 .5.37.93.87.99L17 12 2.87 13.88c-.5.07-.87.5-.87 1l.01 4.61c0 .71.73 1.2 1.39.91z" />
                      </svg>
                    </button>
                  </div>
                </footer>
              ) : (
                <footer className="wa-escribir">
                  <div className="wa-ventana cerrada">
                    Pasaron más de 24 horas desde el último mensaje del cliente. WhatsApp no deja escribirle hasta que
                    vuelva a escribir. Si necesitas contactarlo, llámale o escríbele desde el WhatsApp del negocio.
                  </div>
                </footer>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
