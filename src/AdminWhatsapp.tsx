import { useEffect, useRef, useState } from 'react';
import { Palomita } from './Palomita';
import { formatoFechaHora } from './formato';
import {
  obtenerEstadoWhatsapp,
  conectarWhatsapp,
  conectarWhatsappConToken,
  completarConexionWhatsapp,
  obtenerEstadoNumeroWhatsapp,
  registrarNumeroWhatsapp,
  type ConexionWhatsapp,
  type EstadoWhatsapp,
  type EstadoNumeroWhatsapp,
} from './api';

// Para un numero que esta en el mismo portafolio que la app de Meta: ahi
// Meta no deja usar la ventana de conexion, y se conecta con el token de un
// usuario del sistema (que ademas no vence).
function ConectarConToken({ onConectado }: { onConectado: (c: ConexionWhatsapp, aviso: string) => void }) {
  const [token, setToken] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      const conexion = await conectarWhatsappConToken(token.trim(), wabaId.trim(), phoneNumberId.trim());
      setToken('');
      onConectado(
        conexion,
        conexion.ultimoError
          ? 'Número conectado con el token, pero faltó un paso (ver detalle).'
          : 'Listo: tu WhatsApp quedó conectado con el token.',
      );
    } catch (err: any) {
      setError(err.error || 'Meta no aceptó el token.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={enviar} style={{ display: 'grid', gap: 8, marginTop: 8 }}>
      <p className="t-tenue-12" style={{ margin: 0 }}>
        Genera el token en Configuración del negocio → Usuarios del sistema, con la cuenta de WhatsApp
        y la app "Mr Carnes POS" asignadas y vencimiento "Nunca". Se guarda cifrado.
      </p>
      <input
        type="password"
        autoComplete="off"
        placeholder="Token del usuario del sistema"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        style={{ width: '100%', boxSizing: 'border-box' }}
      />
      <input
        inputMode="numeric"
        placeholder="ID de la cuenta de WhatsApp (opcional)"
        value={wabaId}
        onChange={(e) => setWabaId(e.target.value.replace(/\D/g, ''))}
        style={{ width: '100%', boxSizing: 'border-box' }}
      />
      <input
        inputMode="numeric"
        placeholder="Identificador del número de teléfono (opcional)"
        value={phoneNumberId}
        onChange={(e) => setPhoneNumberId(e.target.value.replace(/\D/g, ''))}
        style={{ width: '100%', boxSizing: 'border-box' }}
      />
      {error && <div className="aviso-alerta">{error}</div>}
      <div>
        <button type="submit" disabled={ocupado || token.trim().length < 50}>
          {ocupado ? 'Conectando...' : 'Conectar con token'}
        </button>
      </div>
    </form>
  );
}

// Conecta el numero de WhatsApp del negocio con la app de Meta usando el
// "Embedded Signup" de Meta en modo coexistencia: el numero sigue
// funcionando en la app de WhatsApp Business del celular y, ademas, los
// chats que llegan desde un anuncio le avisan al POS (webhook) para que
// Meta sepa que anuncio trajo cada venta.

interface Props {
  onCerrar: () => void;
}

declare global {
  interface Window {
    FB?: any;
    fbAsyncInit?: () => void;
  }
}

function cargarSdkFacebook(appId: string, apiVersion: string): Promise<void> {
  if (window.FB) return Promise.resolve();
  return new Promise((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version: apiVersion });
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://connect.facebook.net/es_LA/sdk.js';
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onerror = () => reject(new Error('No se pudo cargar Facebook. Revisa tu conexión.'));
    document.body.appendChild(script);
  });
}

const ESTADOS_NUMERO: Record<string, string> = {
  CONNECTED: 'Conectado',
  PENDING: 'Pendiente',
  DISCONNECTED: 'Desconectado',
  FLAGGED: 'Con advertencia de Meta',
  RESTRICTED: 'Restringido',
  BANNED: 'Bloqueado',
};

// Numero dado de alta directo en la API: aqui se ve como lo tiene Meta y,
// si todavia no esta registrado, se registra con un PIN de 6 digitos.
function NumeroApi() {
  const [numero, setNumero] = useState<EstadoNumeroWhatsapp | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function cargar() {
    setCargando(true);
    try {
      setNumero(await obtenerEstadoNumeroWhatsapp());
      setError(null);
    } catch (err: any) {
      setError(err.error || 'No se pudo consultar el número en Meta.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  async function registrar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      setNumero(await registrarNumeroWhatsapp(pin));
      setPin('');
    } catch (err: any) {
      setError(err.error || 'Meta no registró el número.');
    } finally {
      setOcupado(false);
    }
  }

  if (cargando) return <div className="t-tenue-12">Consultando el número en Meta...</div>;
  const enApi = numero?.platform_type === 'CLOUD_API';
  return (
    <div style={{ marginTop: 10, display: 'grid', gap: 4 }}>
      {numero && (
        <>
          <div className="t-tenue-12">
            Número: <strong>{numero.display_phone_number ?? '—'}</strong>
            {numero.verified_name ? ` · ${numero.verified_name}` : ''}
          </div>
          <div className="t-tenue-12">
            Estado en Meta: {ESTADOS_NUMERO[numero.status ?? ''] ?? numero.status ?? '—'}
            {numero.name_status && numero.name_status !== 'APPROVED' ? ` · Nombre: ${numero.name_status}` : ''}
          </div>
          <div className="t-tenue-12">{enApi ? <><span style={{ color: 'var(--exito)' }}><Palomita /></span> Dado de alta en la API: los mensajes llegan a Chats.</> : '⚠️ Todavía no está dado de alta en la API.'}</div>
        </>
      )}
      {error && <div className="aviso-alerta">{error}</div>}
      {!enApi && (
        <form onSubmit={registrar} style={{ display: 'grid', gap: 6, marginTop: 6 }}>
          <p className="t-tenue-12" style={{ margin: 0 }}>
            Para darlo de alta, inventa un PIN de 6 números y guárdalo: es la verificación en dos pasos del número
            y Meta lo pide si algún día se vuelve a registrar. Ojo: un número dado de alta en la API deja de
            funcionar en la app de WhatsApp del celular.
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              inputMode="numeric"
              placeholder="PIN de 6 números"
              value={pin}
              maxLength={6}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              style={{ flex: 1 }}
            />
            <button type="submit" disabled={ocupado || pin.length !== 6}>
              {ocupado ? 'Registrando...' : 'Dar de alta'}
            </button>
          </div>
        </form>
      )}
      <div>
        <button onClick={cargar} style={{ marginTop: 4 }}>
          Actualizar
        </button>
      </div>
    </div>
  );
}

export function AdminWhatsapp({ onCerrar }: Props) {
  const [estado, setEstado] = useState<EstadoWhatsapp | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);

  // El Embedded Signup entrega por separado el codigo (callback de
  // FB.login) y los ids de la cuenta (mensaje de la ventana de Meta). En
  // coexistencia el mensaje a veces no llega: con el codigo se espera un
  // momento y se manda sin ids (el servidor los saca del token).
  const codigo = useRef<string | null>(null);
  const cuenta = useRef<{ wabaId: string; phoneNumberId: string } | null>(null);

  useEffect(() => {
    cargar();
  }, []);

  useEffect(() => {
    function alMensaje(evento: MessageEvent) {
      if (!/(^|\.)facebook\.com$/.test(new URL(evento.origin).hostname)) return;
      let datos: any;
      try {
        datos = typeof evento.data === 'string' ? JSON.parse(evento.data) : evento.data;
      } catch {
        return;
      }
      if (datos?.type !== 'WA_EMBEDDED_SIGNUP') return;
      console.info('[whatsapp] Embedded Signup', datos.event, datos.data);
      if (datos.event === 'CANCEL') {
        setOcupado(false);
        setMensaje(datos.data?.error_message || 'Se canceló la conexión. Tu número no se modificó.');
        return;
      }
      if (datos.data?.waba_id && datos.data?.phone_number_id) {
        cuenta.current = { wabaId: String(datos.data.waba_id), phoneNumberId: String(datos.data.phone_number_id) };
        terminarSiListo();
      }
    }
    window.addEventListener('message', alMensaje);
    return () => window.removeEventListener('message', alMensaje);
  }, []);

  async function cargar() {
    setCargando(true);
    try {
      setEstado(await obtenerEstadoWhatsapp());
    } catch {
      setMensaje('No se pudo consultar la conexión de WhatsApp.');
    } finally {
      setCargando(false);
    }
  }

  const esperaCuenta = useRef<number | null>(null);

  async function terminarSiListo(sinEsperar = false) {
    if (!codigo.current) return;
    if (!cuenta.current && !sinEsperar) {
      if (esperaCuenta.current === null) {
        esperaCuenta.current = window.setTimeout(() => terminarSiListo(true), 3000);
      }
      return;
    }
    if (esperaCuenta.current !== null) {
      window.clearTimeout(esperaCuenta.current);
      esperaCuenta.current = null;
    }
    const wabaId = cuenta.current?.wabaId ?? '';
    const phoneNumberId = cuenta.current?.phoneNumberId ?? '';
    const codigoActual = codigo.current;
    codigo.current = null;
    cuenta.current = null;
    try {
      const conexion = await conectarWhatsapp(codigoActual, wabaId, phoneNumberId);
      setEstado((e) => (e ? { ...e, conexion } : e));
      setMensaje(
        conexion.ultimoError
          ? 'Número conectado, pero faltó un paso. Dale "Reintentar" abajo.'
          : 'Listo: tu WhatsApp quedó conectado.',
      );
    } catch (err: any) {
      setMensaje(err.error || 'Meta no aceptó la conexión.');
    } finally {
      setOcupado(false);
    }
  }

  async function conectar() {
    if (!estado?.configurado) return;
    setOcupado(true);
    setMensaje(null);
    try {
      await cargarSdkFacebook(estado.configurado.appId, estado.configurado.apiVersion);
    } catch (err: any) {
      setOcupado(false);
      setMensaje(err.message);
      return;
    }
    // FB.login no acepta un callback async.
    window.FB.login(
      (respuesta: any) => {
        if (respuesta?.authResponse?.code) {
          codigo.current = respuesta.authResponse.code;
          terminarSiListo();
        } else {
          setOcupado(false);
          setMensaje((m) => m ?? 'No se completó el inicio de sesión con Meta. Tu número no se modificó.');
        }
      },
      {
        config_id: estado.configurado.configId,
        response_type: 'code',
        override_default_response_type: true,
        extras: { setup: {}, featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' },
      },
    );
  }

  async function reintentar() {
    setOcupado(true);
    setMensaje(null);
    try {
      const conexion = await completarConexionWhatsapp();
      setEstado((e) => (e ? { ...e, conexion } : e));
      setMensaje(conexion.ultimoError ? 'Sigue faltando un paso (ver detalle abajo).' : 'Listo, conexión completa.');
    } catch (err: any) {
      setMensaje(err.error || 'No se pudo completar.');
    } finally {
      setOcupado(false);
    }
  }

  function alConectarConToken(conexion: ConexionWhatsapp, aviso: string) {
    setEstado((e) => (e ? { ...e, conexion } : e));
    setMensaje(aviso);
  }

  const conexion = estado?.conexion;
  const completa = !!conexion && (!!conexion.sincronizadoEn || !conexion.coexistencia) && !!conexion.datasetId;

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla contenido-760">
        <div className="fila-entre-centro">
          <h2>Conectar WhatsApp</h2>
          <button onClick={onCerrar}>Cerrar</button>
        </div>

        <p className="t-tenue-13-m0">
          Conecta el WhatsApp del negocio para que Meta sepa qué anuncio trajo cada venta. Sigues
          atendiendo desde la app de WhatsApp Business del celular como siempre. Al conectar se
          cierran WhatsApp Web y los de computadora (se vuelven a ligar) y las listas de difusión
          quedan de solo lectura.
        </p>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

        {cargando ? (
          <p className="t-centro-tenue">Cargando...</p>
        ) : !estado?.configurado ? (
          <div className="aviso-alerta">
            ⚠️ Falta configurar la app de Meta en el servidor (META_APP_ID y META_ES_CONFIG_ID).
          </div>
        ) : (
          <div className="tarjeta-sombra">
            {conexion ? (
              <>
                <strong>{completa ? <><span style={{ color: 'var(--exito)' }}><Palomita /></span> Conectado</> : '⚠️ Conectado, falta un paso'}</strong>
                <div className="t-tenue-12">Desde {formatoFechaHora(new Date(conexion.conectadoEn))}</div>
                <div className="t-tenue-12">
                  Contactos e historial:{' '}
                  {!conexion.coexistencia
                    ? 'no aplica (número de la API)'
                    : conexion.sincronizadoEn
                      ? formatoFechaHora(new Date(conexion.sincronizadoEn))
                      : 'pendiente'}
                </div>
                <div className="t-tenue-12">Dataset de Meta: {conexion.datasetId ?? 'pendiente'}</div>
                {conexion.ultimoError && <div className="aviso-alerta">{conexion.ultimoError}</div>}
                {!completa && (
                  <button onClick={reintentar} disabled={ocupado} style={{ marginTop: 8 }}>
                    {ocupado ? 'Reintentando...' : 'Reintentar'}
                  </button>
                )}
                {!conexion.coexistencia && <NumeroApi />}
                <details style={{ marginTop: 12 }}>
                  <summary className="t-tenue-12">Cambiar el token o el número</summary>
                  <ConectarConToken onConectado={alConectarConToken} />
                </details>
              </>
            ) : (
              <>
                <p style={{ marginTop: 0 }}>
                  Se abre una ventana de Meta. Elige <strong>"Conectar tu app de WhatsApp Business"</strong>,
                  escribe el número del negocio y escanea el código con el celular desde la app de
                  WhatsApp Business.
                </p>
                <button onClick={conectar} disabled={ocupado}>
                  {ocupado ? 'Conectando...' : 'Conectar mi WhatsApp'}
                </button>
                {/* Si la ventana de Meta se cierra sin avisar, el boton no se queda trabado. */}
                {ocupado && (
                  <button onClick={() => { setOcupado(false); cargar(); }} style={{ marginLeft: 8 }}>
                    Cancelar
                  </button>
                )}
                <details style={{ marginTop: 16 }}>
                  <summary>¿El número ya está en el portafolio de Mr Carnes? Conecta con token</summary>
                  <ConectarConToken onConectado={alConectarConToken} />
                </details>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
