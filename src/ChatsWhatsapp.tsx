import { useEffect, useRef, useState } from 'react';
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
// pocos segundos (no hay conexion en vivo).

interface Props {
  onCerrar: () => void;
}

const REFRESCO_LISTA_MS = 8000;
const REFRESCO_CHAT_MS = 4000;

function telefonoLegible(waId: string): string {
  const d = waId.replace(/\D/g, '');
  const diez = d.slice(-10);
  return diez.length === 10 ? `${diez.slice(0, 3)} ${diez.slice(3, 6)} ${diez.slice(6)}` : waId;
}

function horaCorta(fecha: string): string {
  const f = new Date(fecha);
  const hoy = new Date();
  const mismoDia = f.toDateString() === hoy.toDateString();
  return mismoDia
    ? f.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })
    : f.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
}

function horaMensaje(fecha: string): string {
  return new Date(fecha).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

function nombreChat(c: { nombre: string | null; telefono: string; cliente: { nombre: string } | null }): string {
  return c.cliente?.nombre ?? c.nombre ?? telefonoLegible(c.telefono);
}

function Palomitas({ estado }: { estado: string | null }) {
  if (estado === 'read') return <span className="chat-palomitas leido" title="Leído">✓✓</span>;
  if (estado === 'delivered') return <span className="chat-palomitas" title="Entregado">✓✓</span>;
  if (estado === 'sent') return <span className="chat-palomitas" title="Enviado">✓</span>;
  if (estado === 'failed') return <span className="chat-palomitas fallo" title="No se entregó">⚠️</span>;
  return null;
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

  if (error) return <div className="t-tenue-12">No se pudo cargar el archivo.</div>;
  if (!url) return <div className="t-tenue-12">Cargando archivo...</div>;
  switch (mensaje.tipo) {
    case 'image':
    case 'sticker':
      return (
        <a href={url} target="_blank" rel="noreferrer">
          <img src={url} alt="Foto" className={mensaje.tipo === 'sticker' ? 'chat-sticker' : 'chat-imagen'} />
        </a>
      );
    case 'audio':
      return <audio controls src={url} className="chat-audio" />;
    case 'video':
      return <video controls src={url} className="chat-imagen" />;
    default:
      return (
        <a href={url} download={mensaje.nombreArchivo ?? 'archivo'} className="chat-documento">
          📄 {mensaje.nombreArchivo ?? 'Descargar documento'}
        </a>
      );
  }
}

function Burbuja({ m }: { m: MensajeChat }) {
  return (
    <div className={`chat-fila ${m.entrante ? 'entrante' : 'saliente'}`}>
      <div className={`chat-burbuja ${m.entrante ? 'entrante' : 'saliente'}`}>
        {m.mediaId && <MediaMensaje mensaje={m} />}
        {m.texto && <div className="chat-texto">{m.texto}</div>}
        <div className="chat-meta">
          {!m.entrante && m.usuarioNombre && <span>{m.usuarioNombre} · </span>}
          {horaMensaje(m.enviadoEn)} {!m.entrante && <Palomitas estado={m.estado} />}
        </div>
        {m.estado === 'failed' && m.error && <div className="chat-error">{m.error}</div>}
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
  const finRef = useRef<HTMLDivElement | null>(null);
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
    ultimoConteo.current = 0;
    if (!abiertoId) return;
    cargarChat(abiertoId).then(() => cargarLista());
    const t = window.setInterval(() => !document.hidden && cargarChat(abiertoId), REFRESCO_CHAT_MS);
    return () => window.clearInterval(t);
  }, [abiertoId]);

  // Baja al ultimo mensaje solo cuando llegan mensajes nuevos.
  useEffect(() => {
    const n = abierto?.mensajes.length ?? 0;
    if (n !== ultimoConteo.current) {
      ultimoConteo.current = n;
      finRef.current?.scrollIntoView({ block: 'end' });
    }
  }, [abierto]);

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
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla chats-contenedor">
        <div className="fila-entre-centro">
          <h2>Chats de WhatsApp</h2>
          <button onClick={onCerrar}>Cerrar</button>
        </div>

        <div className={`chats-panel ${abiertoId ? 'con-chat' : ''}`}>
          <aside className="chats-lista">
            <input
              className="chats-buscar"
              placeholder="Buscar por nombre o teléfono"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
            {errorLista && <div className="aviso-alerta">{errorLista}</div>}
            {chats === null ? (
              <p className="t-centro-tenue">Cargando...</p>
            ) : visibles.length === 0 ? (
              <p className="t-centro-tenue">
                {chats.length === 0 ? 'Todavía no llega ningún mensaje al número de los anuncios.' : 'Sin resultados.'}
              </p>
            ) : (
              visibles.map((c) => (
                <button
                  key={c.id}
                  className={`chats-item ${c.id === abiertoId ? 'activo' : ''}`}
                  onClick={() => setAbiertoId(c.id)}
                >
                  <div className="chats-item-fila">
                    <strong className="chats-item-nombre">{nombreChat(c)}</strong>
                    <span className="t-tenue-12">{horaCorta(c.ultimoMensajeEn)}</span>
                  </div>
                  <div className="chats-item-fila">
                    <span className="chats-item-texto">{c.ultimoTexto ?? ''}</span>
                    {c.noLeidos > 0 && <span className="chats-no-leidos">{c.noLeidos}</span>}
                  </div>
                  {c.anuncio && <div className="chats-etiqueta">Anuncio</div>}
                </button>
              ))
            )}
          </aside>

          <section className="chats-conversacion">
            {!abiertoId ? (
              <p className="t-centro-tenue">Elige un chat de la lista.</p>
            ) : !abierto ? (
              <p className="t-centro-tenue">Cargando...</p>
            ) : (
              <>
                <header className="chats-encabezado">
                  <button className="chats-volver" onClick={() => setAbiertoId(null)} aria-label="Volver a la lista">
                    ←
                  </button>
                  <div>
                    <strong>{nombreChat(abierto.chat)}</strong>
                    <div className="t-tenue-12">
                      {telefonoLegible(abierto.chat.telefono)}
                      {abierto.chat.nombre && abierto.chat.cliente ? ` · WhatsApp: ${abierto.chat.nombre}` : ''}
                      {abierto.chat.cliente ? ' · Cliente registrado' : ' · No está registrado como cliente'}
                    </div>
                    {abierto.chat.anuncio && <div className="t-tenue-12">Llegó por el anuncio: {abierto.chat.anuncio}</div>}
                  </div>
                </header>

                <div className="chats-mensajes">
                  {abierto.mensajes.map((m) => (
                    <Burbuja key={m.id} m={m} />
                  ))}
                  <div ref={finRef} />
                </div>

                {errorEnvio && (
                  <div className="aviso-alerta" onClick={() => setErrorEnvio(null)}>
                    {errorEnvio}
                  </div>
                )}

                {ventanaAbierta ? (
                  <div className="chats-escribir">
                    {horasRestantes < 3 && (
                      <div className="t-tenue-12">
                        Puedes contestarle hasta las{' '}
                        {new Date(abierto.chat.ventanaHasta!).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })}.
                      </div>
                    )}
                    <div className="chats-escribir-fila">
                      <textarea
                        rows={2}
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
                      <button className="boton-primario" onClick={enviar} disabled={enviando || !texto.trim()}>
                        {enviando ? '...' : 'Enviar'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="aviso-alerta">
                    Pasaron más de 24 horas desde el último mensaje del cliente. WhatsApp no deja escribirle hasta que
                    vuelva a escribir. Si necesitas contactarlo, llámale o escríbele desde el WhatsApp del negocio.
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
