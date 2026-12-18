import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  listarChatsWhatsapp,
  abrirChatWhatsapp,
  enviarMensajeWhatsapp,
  enviarArchivoWhatsapp,
  reaccionarWhatsapp,
  marcarMensajeWhatsapp,
  reenviarMensajeWhatsapp,
  renombrarChatWhatsapp,
  mediaWhatsappUrl,
  type ResumenChat,
  type ChatAbierto,
  type MensajeChat,
} from './api';
import { AdministrarPlantillas, MandarPlantilla, NuevoChat } from './WhatsappContactos';
import PillGlide from './PillGlide';
import { diaISO, hoyISO, sumarDiasISO, zonaHoraria } from './zonaHoraria';
import { formatearDia } from './formato';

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

// Los dias se comparan en la zona horaria de la sucursal, no en la del dispositivo.
function mismoDia(a: Date, b: Date) {
  return diaISO(a) === diaISO(b);
}

function etiquetaDia(fecha: Date): string {
  const hoy = hoyISO();
  const dia = diaISO(fecha);
  if (dia === hoy) return 'Hoy';
  if (dia === sumarDiasISO(hoy, -1)) return 'Ayer';
  return formatearDia(fecha, { weekday: 'long', day: 'numeric', month: 'long' });
}

function hora(fecha: string | Date): string {
  return new Date(fecha).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', timeZone: zonaHoraria() });
}

function horaLista(fecha: string): string {
  const f = new Date(fecha);
  const hoy = hoyISO();
  const dia = diaISO(f);
  if (dia === hoy) return hora(f);
  if (dia === sumarDiasISO(hoy, -1)) return 'Ayer';
  return formatearDia(f, { day: 'numeric', month: 'numeric', year: '2-digit' });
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

const REACCIONES_RAPIDAS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

const EMOJIS: { nombre: string; lista: string }[] = [
  { nombre: 'Caras', lista: '😀😃😄😁😆😅🤣😂🙂🙃😉😊😇🥰😍🤩😘😗😚😋😛😜🤪😝🤑🤗🤭🤫🤔🤐🤨😐😑😶😏😒🙄😬😌😔😪🤤😴😷🤒🤕🤢🤮🥵🥶🥴😵🤯🤠🥳😎🤓🧐😕😟🙁😮😯😲😳🥺😦😧😨😰😥😢😭😱😖😣😞😓😩😫🥱😤😡😠🤬' },
  { nombre: 'Manos', lista: '👍👎👌✌️🤞🤟🤘🤙👈👉👆👇☝️✋🤚🖐️🖖👋🤝🙏✍️💪👏🙌👐🤲🫶' },
  { nombre: 'Corazones', lista: '❤️🧡💛💚💙💜🖤🤍🤎💔❣️💕💞💓💗💖💘💝✨⭐🌟🔥💯✅❌⚠️❗❓' },
  { nombre: 'Comida', lista: '🥩🍖🍗🥓🌭🍔🌮🌯🫔🥙🍕🍟🥪🍳🥚🧀🥗🍲🍜🍝🍚🥘🧆🌶️🫑🧅🧄🥑🍅🥔🌽🍋🍺🍻🥤🧃☕🍷🥃🧊' },
  { nombre: 'Cosas', lista: '🚚🛻🚗📦🛒🏪🏭💵💰💳🧾📄📋📅⏰⏱️📞📱💬📍🗺️🏠🔪🧊❄️🌡️⚖️🧮🎉🎁📸🔔' },
];

/** Separa una cadena de emojis (algunos llevan el selector U+FE0F o se unen con U+200D). */
function separarEmojis(lista: string): string[] {
  return lista.match(/\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*/gu) ?? [];
}

function textoDeCita(m: MensajeChat): string {
  if (m.texto) return m.texto;
  const etiquetas: Record<string, string> = { image: '📷 Foto', video: '🎥 Video', audio: '🎤 Audio', document: '📄 Documento', sticker: 'Sticker' };
  return etiquetas[m.tipo] ?? 'Mensaje';
}

type AccionMensaje = 'responder' | 'reenviar' | 'copiar' | 'guardar' | 'fijar' | 'destacar' | 'info' | 'eliminar';

function Burbuja({
  m,
  primeraDelGrupo,
  citado,
  autorCitado,
  menuAbierto,
  puedeEscribir,
  onMenu,
  onAccion,
  onReaccionar,
  onIrACita,
}: {
  m: MensajeChat;
  primeraDelGrupo: boolean;
  citado: MensajeChat | null;
  autorCitado: string;
  menuAbierto: boolean;
  puedeEscribir: boolean;
  onMenu: () => void;
  onAccion: (accion: AccionMensaje) => void;
  onReaccionar: (emoji: string) => void;
  onIrACita: () => void;
}) {
  const reacciones = [m.reaccionCliente, m.reaccionNegocio].filter(Boolean) as string[];
  const opcion = (accion: AccionMensaje, icono: string, texto: string, peligro = false) => (
    <button className={`wa-menu-opcion ${peligro ? 'peligro' : ''}`} onClick={() => onAccion(accion)}>
      <span className="wa-menu-icono">{icono}</span>
      {texto}
    </button>
  );
  return (
    <div id={`msg-${m.id}`} className={`wa-fila ${m.entrante ? 'entrante' : 'saliente'} ${primeraDelGrupo ? 'primera' : ''} ${reacciones.length ? 'con-reaccion' : ''}`}>
      <div
        className={`wa-burbuja ${m.entrante ? 'entrante' : 'saliente'}`}
        onDoubleClick={() => puedeEscribir && onAccion('responder')}
        onContextMenu={(e) => {
          e.preventDefault();
          onMenu();
        }}
      >
        <button
          className="wa-burbuja-menu"
          onClick={(e) => {
            e.stopPropagation();
            onMenu();
          }}
          aria-label="Opciones del mensaje"
        >
          <svg viewBox="0 0 18 18" width="16" height="16" aria-hidden><path fill="currentColor" d="M3.3 4.6L9 10.3l5.7-5.7 1.6 1.6L9 13.4 1.7 6.2z" /></svg>
        </button>
        {menuAbierto && (
          <div className={`wa-menu-mensaje ${m.entrante ? 'entrante' : 'saliente'}`} onClick={(e) => e.stopPropagation()}>
            {puedeEscribir && (
              <div className="wa-menu-reacciones">
                {REACCIONES_RAPIDAS.map((e) => (
                  <button key={e} className={m.reaccionNegocio === e ? 'activa' : ''} onClick={() => onReaccionar(m.reaccionNegocio === e ? '' : e)}>
                    {e}
                  </button>
                ))}
              </div>
            )}
            {puedeEscribir && opcion('responder', '↩︎', 'Responder')}
            {opcion('reenviar', '↪︎', 'Reenviar')}
            {m.texto && opcion('copiar', '⧉', 'Copiar')}
            {m.mediaId && opcion('guardar', '⤓', 'Guardar archivo')}
            {opcion('fijar', '📌', m.fijadoEn ? 'Desfijar' : 'Fijar')}
            {opcion('destacar', m.destacado ? '☆' : '★', m.destacado ? 'Quitar destacado' : 'Destacar')}
            {opcion('info', 'ⓘ', 'Info del mensaje')}
            {opcion('eliminar', '🗑', 'Eliminar', true)}
          </div>
        )}
        {!m.entrante && m.usuarioNombre && primeraDelGrupo && <div className="wa-autor">{m.usuarioNombre}</div>}
        {m.contextoWaId && (
          <button className="wa-cita" onClick={onIrACita} disabled={!citado}>
            <strong>{citado ? autorCitado : 'Mensaje'}</strong>
            <span>{citado ? textoDeCita(citado) : 'Mensaje anterior'}</span>
          </button>
        )}
        {m.mediaId && <MediaMensaje mensaje={m} />}
        {m.texto && <span className="wa-texto">{m.texto}</span>}
        <span className="wa-meta">
          {m.fijadoEn && <span title="Fijado">📌</span>}
          {m.destacado && <span className="wa-estrella" title="Destacado">★</span>}
          {hora(m.enviadoEn)}
          {!m.entrante && <Palomitas estado={m.estado} />}
        </span>
        {m.estado === 'failed' && m.error && <div className="wa-error">No se entregó: {m.error}</div>}
        {reacciones.length > 0 && <span className="wa-reacciones">{reacciones.join('')}</span>}
      </div>
    </div>
  );
}

const NOMBRES_ESTADO: Record<string, string> = { sent: 'Enviado', delivered: 'Entregado', read: 'Leído', failed: 'No se entregó' };

function PanelEmojis({ onElegir }: { onElegir: (e: string) => void }) {
  const [categoria, setCategoria] = useState(0);
  return (
    <div className="wa-emojis" onMouseDown={(e) => e.preventDefault()}>
      <PillGlide
        variante="subrayado"
        className="wa-emojis-pestanas"
        ariaLabel="Categorías de emojis"
        opciones={EMOJIS.map((c, i) => ({ valor: i, etiqueta: Array.from(c.lista)[0], title: c.nombre }))}
        valor={categoria}
        onChange={setCategoria}
      />
      <div className="wa-emojis-rejilla">
        {separarEmojis(EMOJIS[categoria]!.lista).map((e, i) => (
          <button key={i} onClick={() => onElegir(e)}>
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Formato de grabacion que WhatsApp acepta sin convertir: ogg/opus (Firefox) o mp4/aac (Chrome, Safari). */
function formatoGrabacion(): { mime: string; ext: string } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const opciones = [
    { mime: 'audio/ogg;codecs=opus', ext: 'ogg' },
    { mime: 'audio/mp4;codecs=mp4a.40.2', ext: 'm4a' },
    { mime: 'audio/mp4', ext: 'm4a' },
  ];
  return opciones.find((o) => MediaRecorder.isTypeSupported(o.mime)) ?? null;
}

function duracion(segundos: number) {
  return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`;
}

const Icono = {
  emoji: (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden><path fill="currentColor" d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 18.2A8.2 8.2 0 1112 3.8a8.2 8.2 0 010 16.4zM8.5 11a1.5 1.5 0 100-3 1.5 1.5 0 000 3zm7 0a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM12 17.5c2.3 0 4.3-1.4 5.1-3.5H6.9c.8 2.1 2.8 3.5 5.1 3.5z" /></svg>
  ),
  clip: (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden><path fill="currentColor" d="M16.5 6.5v10.6a4.5 4.5 0 01-9 0V5.6a3 3 0 016 0v10.2a1.5 1.5 0 01-3 0V6.5H9v9.3a3 3 0 006 0V5.6a4.5 4.5 0 00-9 0v11.5a6 6 0 0012 0V6.5h-1.5z" /></svg>
  ),
  mic: (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden><path fill="currentColor" d="M12 15a3.5 3.5 0 003.5-3.5v-6a3.5 3.5 0 00-7 0v6A3.5 3.5 0 0012 15zm6-3.5h-1.6a4.4 4.4 0 01-8.8 0H6a6 6 0 005.2 5.9V21h1.6v-3.6a6 6 0 005.2-5.9z" /></svg>
  ),
  enviar: (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path fill="currentColor" d="M3.4 20.4l17.45-7.48a1 1 0 000-1.84L3.4 3.6a.993.993 0 00-1.39.91L2 9.12c0 .5.37.93.87.99L17 12 2.87 13.88c-.5.07-.87.5-.87 1l.01 4.61c0 .71.73 1.2 1.39.91z" /></svg>
  ),
  basura: (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path fill="currentColor" d="M6 19a2 2 0 002 2h8a2 2 0 002-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" /></svg>
  ),
};

export function ChatsWhatsapp({ onCerrar }: Props) {
  const [chats, setChats] = useState<ResumenChat[] | null>(null);
  const [errorLista, setErrorLista] = useState<string | null>(null);
  const [abiertoId, setAbiertoId] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<ChatAbierto | null>(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [verEmojis, setVerEmojis] = useState(false);
  const [verAdjuntar, setVerAdjuntar] = useState(false);
  const [adjunto, setAdjunto] = useState<{ archivo: File; url: string } | null>(null);
  const [respondiendo, setRespondiendo] = useState<MensajeChat | null>(null);
  const [menuMensaje, setMenuMensaje] = useState<string | null>(null);
  const [grabando, setGrabando] = useState<{ inicio: number } | null>(null);
  const [segundos, setSegundos] = useState(0);
  const [arrastrando, setArrastrando] = useState(false);
  const [reenviando, setReenviando] = useState<MensajeChat | null>(null);
  const [buscarDestino, setBuscarDestino] = useState('');
  const [infoMensaje, setInfoMensaje] = useState<MensajeChat | null>(null);
  const [verDestacados, setVerDestacados] = useState(false);
  const [fijadoVisible, setFijadoVisible] = useState(0);
  const [aviso, setAviso] = useState<string | null>(null);
  const [verNuevoChat, setVerNuevoChat] = useState(false);
  const [verPlantillas, setVerPlantillas] = useState(false);
  const [verMandarPlantilla, setVerMandarPlantilla] = useState(false);
  const mensajesRef = useRef<HTMLDivElement | null>(null);
  const cajaRef = useRef<HTMLTextAreaElement | null>(null);
  const fotoRef = useRef<HTMLInputElement | null>(null);
  const documentoRef = useRef<HTMLInputElement | null>(null);
  const camaraRef = useRef<HTMLInputElement | null>(null);
  const grabadora = useRef<{ recorder: MediaRecorder; partes: Blob[]; stream: MediaStream; ext: string; mime: string; cancelado: boolean } | null>(null);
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

  function quitarAdjunto() {
    setAdjunto((a) => {
      if (a) URL.revokeObjectURL(a.url);
      return null;
    });
  }

  function elegirArchivo(archivo: File | undefined | null) {
    if (!archivo) return;
    if (archivo.size > 25 * 1024 * 1024) {
      setErrorEnvio('El archivo pesa más de 25 MB.');
      return;
    }
    quitarAdjunto();
    setAdjunto({ archivo, url: URL.createObjectURL(archivo) });
    setVerAdjuntar(false);
    setVerEmojis(false);
    cajaRef.current?.focus();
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
    setRespondiendo(null);
    setMenuMensaje(null);
    setVerDestacados(false);
    setFijadoVisible(0);
    quitarAdjunto();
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
  }, [texto, abierto?.chat.id, adjunto]);

  // Contador mientras se graba un audio.
  useEffect(() => {
    if (!grabando) return;
    const t = window.setInterval(() => setSegundos(Math.floor((Date.now() - grabando.inicio) / 1000)), 250);
    return () => window.clearInterval(t);
  }, [grabando]);

  // Cierra menus al tocar fuera; al salir de la pantalla, suelta el microfono.
  useEffect(() => {
    const cerrar = () => {
      setMenuMensaje(null);
      setVerAdjuntar(false);
    };
    document.addEventListener('click', cerrar);
    return () => {
      document.removeEventListener('click', cerrar);
      grabadora.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function trasEnviar() {
    setTexto('');
    setRespondiendo(null);
    quitarAdjunto();
    if (abiertoId) await cargarChat(abiertoId);
    cargarLista();
  }

  async function enviar() {
    if (!abiertoId || enviando) return;
    const limpio = texto.trim();
    if (!limpio && !adjunto) return;
    setEnviando(true);
    setErrorEnvio(null);
    setVerEmojis(false);
    try {
      if (adjunto) {
        await enviarArchivoWhatsapp(abiertoId, adjunto.archivo, adjunto.archivo.name, { texto: limpio, respondeA: respondiendo?.id });
      } else {
        await enviarMensajeWhatsapp(abiertoId, limpio, respondiendo?.id);
      }
      await trasEnviar();
      cajaRef.current?.focus();
    } catch (err: any) {
      setErrorEnvio(err?.error || 'WhatsApp no aceptó el mensaje.');
    } finally {
      setEnviando(false);
    }
  }

  async function empezarGrabacion() {
    const formato = formatoGrabacion();
    if (!formato || !navigator.mediaDevices?.getUserMedia) {
      setErrorEnvio('Este navegador no puede grabar audios para WhatsApp. Usa Chrome o Safari actualizados.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: formato.mime });
      const g = { recorder, partes: [] as Blob[], stream, ext: formato.ext, mime: formato.mime.split(';')[0]!, cancelado: false };
      recorder.ondataavailable = (e) => e.data.size && g.partes.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        grabadora.current = null;
        setGrabando(null);
        if (g.cancelado || !abiertoRef.current) return;
        const audio = new Blob(g.partes, { type: g.mime });
        if (audio.size < 1000) return; // un toque sin grabar nada
        setEnviando(true);
        try {
          await enviarArchivoWhatsapp(abiertoRef.current, audio, `nota-de-voz.${g.ext}`, { notaDeVoz: true, respondeA: respondiendo?.id });
          await trasEnviar();
        } catch (err: any) {
          setErrorEnvio(err?.error || 'WhatsApp no aceptó el audio.');
        } finally {
          setEnviando(false);
        }
      };
      grabadora.current = g;
      recorder.start();
      setSegundos(0);
      setGrabando({ inicio: Date.now() });
      setErrorEnvio(null);
    } catch {
      setErrorEnvio('No se pudo usar el micrófono. Revisa que el navegador tenga permiso.');
    }
  }

  function terminarGrabacion(cancelar: boolean) {
    const g = grabadora.current;
    if (!g) return;
    g.cancelado = cancelar;
    g.recorder.stop();
  }

  async function reaccionar(m: MensajeChat, emoji: string) {
    if (!abiertoId) return;
    setMenuMensaje(null);
    try {
      await reaccionarWhatsapp(abiertoId, m.id, emoji);
      await cargarChat(abiertoId);
    } catch (err: any) {
      setErrorEnvio(err?.error || 'WhatsApp no aceptó la reacción.');
    }
  }

  function avisar(texto: string) {
    setAviso(texto);
    window.setTimeout(() => setAviso((a) => (a === texto ? null : a)), 3000);
  }

  async function guardarArchivo(m: MensajeChat) {
    if (!m.mediaId) return;
    try {
      const url = await mediaWhatsappUrl(m.mediaId);
      const a = document.createElement('a');
      const extension = (m.mediaMime ?? '').split('/')[1]?.split(';')[0] ?? 'bin';
      a.href = url;
      a.download = m.nombreArchivo ?? `whatsapp-${m.tipo}-${m.id.slice(0, 6)}.${extension}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setErrorEnvio('No se pudo descargar el archivo.');
    }
  }

  async function accionMensaje(m: MensajeChat, accion: AccionMensaje) {
    if (!abiertoId) return;
    setMenuMensaje(null);
    try {
      switch (accion) {
        case 'responder':
          setRespondiendo(m);
          cajaRef.current?.focus();
          return;
        case 'reenviar':
          setBuscarDestino('');
          setReenviando(m);
          return;
        case 'copiar':
          await navigator.clipboard?.writeText(m.texto ?? '');
          avisar('Mensaje copiado');
          return;
        case 'guardar':
          await guardarArchivo(m);
          return;
        case 'info':
          setInfoMensaje(m);
          return;
        case 'fijar':
          await marcarMensajeWhatsapp(abiertoId, m.id, { fijado: !m.fijadoEn });
          avisar(m.fijadoEn ? 'Mensaje desfijado' : 'Mensaje fijado');
          break;
        case 'destacar':
          await marcarMensajeWhatsapp(abiertoId, m.id, { destacado: !m.destacado });
          avisar(m.destacado ? 'Ya no está destacado' : 'Mensaje destacado');
          break;
        case 'eliminar':
          if (!window.confirm('¿Eliminar este mensaje? Solo se borra del POS: el cliente lo sigue viendo en su WhatsApp.')) return;
          await marcarMensajeWhatsapp(abiertoId, m.id, { eliminado: true });
          avisar('Mensaje eliminado del POS');
          break;
      }
      await cargarChat(abiertoId);
    } catch (err: any) {
      setErrorEnvio(err?.error || 'No se pudo hacer el cambio.');
    }
  }

  async function reenviarA(destino: ResumenChat) {
    if (!abiertoId || !reenviando) return;
    const m = reenviando;
    setReenviando(null);
    try {
      await reenviarMensajeWhatsapp(abiertoId, m.id, destino.id);
      avisar(`Reenviado a ${nombreChat(destino)}`);
      cargarLista();
      if (destino.id === abiertoId) await cargarChat(abiertoId);
    } catch (err: any) {
      setErrorEnvio(err?.error || 'No se pudo reenviar.');
    }
  }

  function insertarEmoji(e: string) {
    const caja = cajaRef.current;
    if (!caja) {
      setTexto((t) => t + e);
      return;
    }
    const inicio = caja.selectionStart ?? texto.length;
    const fin = caja.selectionEnd ?? texto.length;
    const nuevo = texto.slice(0, inicio) + e + texto.slice(fin);
    setTexto(nuevo);
    requestAnimationFrame(() => {
      caja.focus();
      caja.setSelectionRange(inicio + e.length, inicio + e.length);
    });
  }

  function irAMensaje(id: string) {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('resaltado');
    window.setTimeout(() => el.classList.remove('resaltado'), 1500);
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
  const porWaId = new Map((abierto?.mensajes ?? []).filter((m) => m.waId).map((m) => [m.waId!, m]));
  const nombreCliente = abierto ? nombreChat(abierto.chat) : '';
  const autorDe = (m: MensajeChat) => (m.entrante ? nombreCliente : 'Tú');
  const hayAlgoQueEnviar = !!texto.trim() || !!adjunto;
  const fijados = (abierto?.mensajes ?? [])
    .filter((m) => m.fijadoEn)
    .sort((a, b) => new Date(b.fijadoEn!).getTime() - new Date(a.fijadoEn!).getTime());
  const fijado = fijados.length ? fijados[fijadoVisible % fijados.length]! : null;
  const mensajesVisibles = verDestacados ? (abierto?.mensajes ?? []).filter((m) => m.destacado) : abierto?.mensajes ?? [];
  const destinos = (chats ?? []).filter(
    (c) => !buscarDestino.trim() || nombreChat(c).toLowerCase().includes(buscarDestino.trim().toLowerCase()) || c.telefono.includes(buscarDestino.replace(/\D/g, '') || '-'),
  );
  const tipoAdjunto = adjunto?.archivo.type ?? '';

  return (
    <div className="wa-pantalla">
      <div className={`wa-app ${abiertoId ? 'con-chat' : ''}`}>
        <aside className="wa-lista">
          <header className="wa-lista-encabezado">
            <strong>Chats</strong>
            <span className="wa-lista-acciones">
              <button className="wa-boton-icono" onClick={() => setVerNuevoChat(true)} aria-label="Nuevo chat" title="Nuevo chat o contacto">
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path fill="currentColor" d="M19 3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V5a2 2 0 00-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z" /></svg>
              </button>
              <button className="wa-boton-icono" onClick={() => setVerPlantillas(true)} aria-label="Plantillas" title="Plantillas para escribir primero">
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path fill="currentColor" d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z" /></svg>
              </button>
              <button className="wa-boton-icono" onClick={onCerrar} aria-label="Cerrar chats" title="Cerrar">
                ✕
              </button>
            </span>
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

        <section
          className={`wa-chat ${arrastrando ? 'arrastrando' : ''}`}
          onDragOver={(e) => {
            if (!ventanaAbierta || !e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setArrastrando(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setArrastrando(false);
          }}
          onDrop={(e) => {
            if (!ventanaAbierta) return;
            e.preventDefault();
            setArrastrando(false);
            elegirArchivo(e.dataTransfer.files?.[0]);
          }}
        >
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
                <Avatar nombre={nombreCliente} telefono={abierto.chat.telefono} grande />
                <div className="wa-chat-titulo">
                  <strong>{nombreCliente}</strong>
                  <span>
                    {telefonoLegible(abierto.chat.telefono)}
                    {abierto.chat.cliente ? ' · Cliente registrado' : ' · No está registrado como cliente'}
                    {abierto.chat.anuncio ? ` · Anuncio: ${abierto.chat.anuncio}` : ''}
                  </span>
                </div>
                <button
                  className="wa-boton-icono wa-boton-destacados"
                  onClick={async () => {
                    const nuevo = window.prompt('Nombre del contacto', nombreCliente);
                    if (nuevo === null || !abiertoId) return;
                    try {
                      await renombrarChatWhatsapp(abiertoId, nuevo);
                      await cargarChat(abiertoId);
                      cargarLista();
                    } catch (err: any) {
                      setErrorEnvio(err?.error || 'No se pudo guardar el nombre.');
                    }
                  }}
                  title="Cambiar nombre del contacto"
                  aria-label="Cambiar nombre del contacto"
                >
                  ✎
                </button>
                <button
                  className={`wa-boton-icono ${verDestacados ? 'activo' : ''}`}
                  onClick={() => setVerDestacados((v) => !v)}
                  title={verDestacados ? 'Ver todos los mensajes' : 'Ver mensajes destacados'}
                  aria-label="Mensajes destacados"
                >
                  {verDestacados ? '★' : '☆'}
                </button>
              </header>

              {fijado && !verDestacados && (
                <div className="wa-fijado">
                  <button
                    className="wa-fijado-texto"
                    onClick={() => {
                      irAMensaje(fijado.id);
                      setFijadoVisible((n) => n + 1);
                    }}
                    title={fijados.length > 1 ? 'Toca para ver el siguiente fijado' : 'Ir al mensaje'}
                  >
                    <span>📌</span>
                    <span className="wa-fijado-contenido">
                      {fijados.length > 1 && <small>Fijado {(fijadoVisible % fijados.length) + 1} de {fijados.length}</small>}
                      {textoDeCita(fijado)}
                    </span>
                  </button>
                  <button className="wa-boton-icono" onClick={() => accionMensaje(fijado, 'fijar')} title="Desfijar" aria-label="Desfijar">
                    ✕
                  </button>
                </div>
              )}

              {verDestacados && (
                <div className="wa-fijado">
                  <span className="wa-fijado-texto">★ Mensajes destacados ({mensajesVisibles.length})</span>
                  <button className="wa-boton-icono" onClick={() => setVerDestacados(false)} aria-label="Ver todos">
                    ✕
                  </button>
                </div>
              )}

              <div className="wa-mensajes" ref={mensajesRef}>
                {!verDestacados && abierto.mensajes.length === 0 && (
                  <div className="wa-dia">Este contacto todavía no te escribe. Para iniciar la conversación mándale una plantilla.</div>
                )}
                {verDestacados && mensajesVisibles.length === 0 && (
                  <div className="wa-dia">No hay mensajes destacados en este chat</div>
                )}
                {mensajesVisibles.map((m, i) => {
                  const previo = mensajesVisibles[i - 1];
                  const fecha = new Date(m.enviadoEn);
                  const nuevoDia = !previo || !mismoDia(new Date(previo.enviadoEn), fecha);
                  const primera = nuevoDia || !previo || previo.entrante !== m.entrante;
                  const citado = m.contextoWaId ? porWaId.get(m.contextoWaId) ?? null : null;
                  return (
                    <Fragment key={m.id}>
                      {nuevoDia && <div className="wa-dia">{etiquetaDia(fecha)}</div>}
                      <Burbuja
                        m={m}
                        primeraDelGrupo={primera}
                        citado={citado}
                        autorCitado={citado ? autorDe(citado) : ''}
                        menuAbierto={menuMensaje === m.id}
                        puedeEscribir={ventanaAbierta}
                        onMenu={() => setMenuMensaje((actual) => (actual === m.id ? null : m.id))}
                        onAccion={(accion) => accionMensaje(m, accion)}
                        onReaccionar={(e) => reaccionar(m, e)}
                        onIrACita={() => {
                          if (!citado) return;
                          setVerDestacados(false);
                          requestAnimationFrame(() => irAMensaje(citado.id));
                        }}
                      />
                    </Fragment>
                  );
                })}
              </div>

              {arrastrando && <div className="wa-soltar">Suelta el archivo para mandarlo</div>}

              {errorEnvio && (
                <div className="wa-aviso" onClick={() => setErrorEnvio(null)}>
                  {errorEnvio}
                </div>
              )}

              {ventanaAbierta ? (
                <footer className="wa-escribir">
                  {horasRestantes < 3 && (
                    <div className="wa-ventana">Puedes contestarle hasta las {hora(abierto.chat.ventanaHasta!)}</div>
                  )}

                  {respondiendo && (
                    <div className="wa-respondiendo">
                      <div className="wa-cita fija">
                        <strong>{autorDe(respondiendo)}</strong>
                        <span>{textoDeCita(respondiendo)}</span>
                      </div>
                      <button className="wa-boton-icono" onClick={() => setRespondiendo(null)} aria-label="No responder a ese mensaje">
                        ✕
                      </button>
                    </div>
                  )}

                  {adjunto && (
                    <div className="wa-adjunto">
                      {tipoAdjunto.startsWith('image/') ? (
                        <img src={adjunto.url} alt="Vista previa" />
                      ) : tipoAdjunto.startsWith('video/') ? (
                        <video src={adjunto.url} muted />
                      ) : (
                        <span className="wa-adjunto-icono">📄</span>
                      )}
                      <div className="wa-adjunto-datos">
                        <strong>{adjunto.archivo.name}</strong>
                        <span>
                          {(adjunto.archivo.size / 1024 / 1024).toFixed(1)} MB
                          {tipoAdjunto.startsWith('image/') || tipoAdjunto.startsWith('video/') ? ' · Escribe un pie de foto si quieres' : ''}
                        </span>
                      </div>
                      <button className="wa-boton-icono" onClick={quitarAdjunto} aria-label="Quitar archivo">
                        ✕
                      </button>
                    </div>
                  )}

                  {verEmojis && <PanelEmojis onElegir={insertarEmoji} />}

                  {grabando ? (
                    <div className="wa-escribir-fila wa-grabando">
                      <button className="wa-boton-icono" onClick={() => terminarGrabacion(true)} aria-label="Cancelar audio" title="Cancelar">
                        {Icono.basura}
                      </button>
                      <span className="wa-grabando-punto" />
                      <span className="wa-grabando-tiempo">{duracion(segundos)}</span>
                      <span className="wa-grabando-texto">Grabando audio...</span>
                      <button className="wa-enviar" onClick={() => terminarGrabacion(false)} aria-label="Enviar audio" title="Enviar audio">
                        {Icono.enviar}
                      </button>
                    </div>
                  ) : (
                    <div className="wa-escribir-fila">
                      <button
                        className={`wa-boton-icono ${verEmojis ? 'activo' : ''}`}
                        onClick={() => setVerEmojis((v) => !v)}
                        aria-label="Emojis"
                        title="Emojis"
                      >
                        {Icono.emoji}
                      </button>
                      <div className="wa-adjuntar">
                        <button
                          className={`wa-boton-icono ${verAdjuntar ? 'activo' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setVerAdjuntar((v) => !v);
                          }}
                          aria-label="Adjuntar"
                          title="Adjuntar"
                        >
                          {Icono.clip}
                        </button>
                        {verAdjuntar && (
                          <div className="wa-menu-adjuntar" onClick={(e) => e.stopPropagation()}>
                            <button onClick={() => fotoRef.current?.click()}>
                              <span style={{ background: '#007bfc' }}>🖼️</span> Fotos y videos
                            </button>
                            <button onClick={() => camaraRef.current?.click()}>
                              <span style={{ background: '#ff2e74' }}>📷</span> Cámara
                            </button>
                            <button onClick={() => documentoRef.current?.click()}>
                              <span style={{ background: '#7f66ff' }}>📄</span> Documento
                            </button>
                            <button onClick={() => { setVerAdjuntar(false); setVerMandarPlantilla(true); }}>
                              <span style={{ background: '#02a698' }}>📝</span> Plantilla
                            </button>
                          </div>
                        )}
                      </div>
                      <input ref={fotoRef} type="file" accept="image/*,video/*" hidden onChange={(e) => { elegirArchivo(e.target.files?.[0]); e.target.value = ''; }} />
                      <input ref={camaraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { elegirArchivo(e.target.files?.[0]); e.target.value = ''; }} />
                      <input ref={documentoRef} type="file" hidden onChange={(e) => { elegirArchivo(e.target.files?.[0]); e.target.value = ''; }} />
                      <textarea
                        ref={cajaRef}
                        rows={1}
                        placeholder={adjunto ? 'Añade un comentario' : 'Escribe un mensaje'}
                        value={texto}
                        onChange={(e) => setTexto(e.target.value)}
                        onPaste={(e) => {
                          const archivo = e.clipboardData.files?.[0];
                          if (archivo) {
                            e.preventDefault();
                            elegirArchivo(archivo);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(min-width: 900px)').matches) {
                            e.preventDefault();
                            enviar();
                          }
                          if (e.key === 'Escape') {
                            setRespondiendo(null);
                            setVerEmojis(false);
                          }
                        }}
                      />
                      {hayAlgoQueEnviar ? (
                        <button className="wa-enviar" onClick={enviar} disabled={enviando} aria-label="Enviar" title="Enviar">
                          {enviando ? <span className="wa-girando" /> : Icono.enviar}
                        </button>
                      ) : (
                        <button className="wa-enviar" onClick={empezarGrabacion} disabled={enviando} aria-label="Grabar audio" title="Grabar audio">
                          {enviando ? <span className="wa-girando" /> : Icono.mic}
                        </button>
                      )}
                    </div>
                  )}
                </footer>
              ) : (
                <footer className="wa-escribir">
                  <div className="wa-ventana cerrada">
                    {abierto.mensajes.some((m) => m.entrante)
                      ? 'Pasaron más de 24 horas desde el último mensaje del cliente. WhatsApp solo deja escribirle con una plantilla aprobada.'
                      : 'Para escribirle primero, WhatsApp pide usar una plantilla aprobada.'}
                  </div>
                  <button className="wa-boton-verde ancho" onClick={() => setVerMandarPlantilla(true)}>
                    📝 Mandar plantilla
                  </button>
                </footer>
              )}
            </>
          )}
        </section>
      </div>

      {aviso && <div className="wa-toast">{aviso}</div>}

      {verNuevoChat && (
        <NuevoChat
          onCerrar={() => setVerNuevoChat(false)}
          onListo={(id) => {
            setVerNuevoChat(false);
            setBusqueda('');
            cargarLista();
            setAbiertoId(id);
          }}
        />
      )}

      {verPlantillas && <AdministrarPlantillas onCerrar={() => setVerPlantillas(false)} />}

      {verMandarPlantilla && abiertoId && (
        <MandarPlantilla
          chatId={abiertoId}
          nombreContacto={abierto ? nombreCliente : ''}
          onCerrar={() => setVerMandarPlantilla(false)}
          onAdministrar={() => {
            setVerMandarPlantilla(false);
            setVerPlantillas(true);
          }}
          onEnviada={async () => {
            setVerMandarPlantilla(false);
            avisar('Plantilla enviada');
            await cargarChat(abiertoId);
            cargarLista();
          }}
        />
      )}

      {reenviando && (
        <div className="wa-modal-fondo" onClick={() => setReenviando(null)}>
          <div className="wa-modal" onClick={(e) => e.stopPropagation()}>
            <header>
              <button className="wa-boton-icono" onClick={() => setReenviando(null)} aria-label="Cancelar">
                ✕
              </button>
              <strong>Reenviar mensaje a</strong>
            </header>
            <div className="wa-buscar">
              <input autoFocus placeholder="Buscar un chat" value={buscarDestino} onChange={(e) => setBuscarDestino(e.target.value)} />
            </div>
            <div className="wa-modal-lista">
              {destinos.map((c) => (
                <button key={c.id} className="wa-item" onClick={() => reenviarA(c)} disabled={!c.ventanaHasta}>
                  <Avatar nombre={nombreChat(c)} telefono={c.telefono} />
                  <span className="wa-item-cuerpo">
                    <span className="wa-item-nombre">{nombreChat(c)}</span>
                    <span className="wa-item-texto">
                      {c.ventanaHasta ? telefonoLegible(c.telefono) : 'No se puede: pasaron más de 24 h desde su último mensaje'}
                    </span>
                  </span>
                </button>
              ))}
              {destinos.length === 0 && <p className="wa-vacio">Sin resultados.</p>}
            </div>
          </div>
        </div>
      )}

      {infoMensaje && (
        <div className="wa-modal-fondo" onClick={() => setInfoMensaje(null)}>
          <div className="wa-modal" onClick={(e) => e.stopPropagation()}>
            <header>
              <button className="wa-boton-icono" onClick={() => setInfoMensaje(null)} aria-label="Cerrar">
                ✕
              </button>
              <strong>Info del mensaje</strong>
            </header>
            <div className="wa-info">
              <div className="wa-info-vista">{textoDeCita(infoMensaje)}</div>
              <dl>
                <dt>{infoMensaje.entrante ? 'Lo mandó' : 'Lo mandó (del equipo)'}</dt>
                <dd>{infoMensaje.entrante ? nombreCliente : infoMensaje.usuarioNombre ?? '—'}</dd>
                <dt>Fecha y hora</dt>
                <dd>{new Date(infoMensaje.enviadoEn).toLocaleString('es-MX', { dateStyle: 'full', timeStyle: 'short', timeZone: zonaHoraria() })}</dd>
                {!infoMensaje.entrante && (
                  <>
                    <dt>Estado</dt>
                    <dd>{NOMBRES_ESTADO[infoMensaje.estado ?? ''] ?? '—'}{infoMensaje.error ? ` — ${infoMensaje.error}` : ''}</dd>
                  </>
                )}
                {infoMensaje.mediaMime && (
                  <>
                    <dt>Archivo</dt>
                    <dd>{infoMensaje.nombreArchivo ?? infoMensaje.mediaMime}</dd>
                  </>
                )}
                {(infoMensaje.reaccionCliente || infoMensaje.reaccionNegocio) && (
                  <>
                    <dt>Reacciones</dt>
                    <dd>
                      {infoMensaje.reaccionCliente ? `Cliente ${infoMensaje.reaccionCliente}  ` : ''}
                      {infoMensaje.reaccionNegocio ? `Nosotros ${infoMensaje.reaccionNegocio}` : ''}
                    </dd>
                  </>
                )}
                {infoMensaje.fijadoEn && (
                  <>
                    <dt>Fijado</dt>
                    <dd>{new Date(infoMensaje.fijadoEn).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: zonaHoraria() })}</dd>
                  </>
                )}
              </dl>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
