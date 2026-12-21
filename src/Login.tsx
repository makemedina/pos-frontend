import { useEffect, useRef, useState } from 'react';
import { login, type UsuarioSesion } from './api';
import { cancelarFaceId, entrarConFaceId, nombreBiometria, puedeEntrarConFaceId } from './faceId';
import { Icono } from './iconos';
import logo from './logo-mrcarnes.png';

interface LoginProps {
  onLogin: (usuario: UsuarioSesion) => void;
  /** Aviso al llegar aqui, p. ej. "Tu sesión expiró, vuelve a entrar." */
  aviso?: string | null;
  /**
   * Intenta Face ID una sola vez al abrirse (al abrir la app o al expirar la
   * sesion). Falso despues de "Salir": quien sale no debe volver a ver Face ID
   * de inmediato.
   */
  abrirFaceIdSolo?: boolean;
}

export function Login({ onLogin, aviso, abrirFaceIdSolo = false }: LoginProps) {
  const [telefono, setTelefono] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  // El boton solo aparece si este aparato activo Face ID (ver faceId.ts).
  const [mostrarFaceId, setMostrarFaceId] = useState(false);
  const [cargandoFaceId, setCargandoFaceId] = useState(false);
  // Verificacion final contra el servidor: ya no se puede cancelar, asi que
  // en ese momento (y solo entonces) el PIN se bloquea.
  const [verificandoFaceId, setVerificandoFaceId] = useState(false);
  const verificandoRef = useRef(false);
  // StrictMode monta dos veces en desarrollo: la ref evita el segundo intento.
  const intentoAutomatico = useRef(false);

  useEffect(() => {
    let vigente = true;
    puedeEntrarConFaceId().then((ok) => vigente && setMostrarFaceId(ok));
    return () => {
      vigente = false;
    };
  }, []);

  async function entrarConRostro(automatico: boolean) {
    setError(null);
    setCargandoFaceId(true);
    try {
      const usuario = await entrarConFaceId(() => {
        verificandoRef.current = true;
        setVerificandoFaceId(true);
      });
      if (usuario) onLogin(usuario);
    } catch (err: any) {
      // Al abrir sola, un rechazo no debe estorbar: queda el PIN de siempre.
      // Salvo FACEID_NO_ACTIVO: el boton desaparece y hay que explicar por que.
      const noActivo = err?.code === 'FACEID_NO_ACTIVO';
      if (!automatico || noActivo) setError(err.message || 'No se pudo entrar con Face ID');
      if (noActivo) setMostrarFaceId(false);
    } finally {
      verificandoRef.current = false;
      setVerificandoFaceId(false);
      setCargandoFaceId(false);
    }
  }

  useEffect(() => {
    if (!abrirFaceIdSolo || intentoAutomatico.current) return;
    intentoAutomatico.current = true;
    // Si el navegador la rechaza por no venir de un toque, entrarConFaceId
    // lo trata como cancelado: sin error.
    puedeEntrarConFaceId().then((ok) => {
      if (ok) entrarConRostro(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Al cerrarse el login no debe quedar un intento vivo que abra la hoja o
  // guarde sesion despues. Bajo StrictMode (monta, desmonta, monta) esto corre
  // antes de que el intento automatico llame a entrarConFaceId, asi que no lo
  // afecta: ese intento sigue ocurriendo una sola vez.
  useEffect(() => () => cancelarFaceId(), []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (verificandoRef.current) return;
    cancelarFaceId(); // si Face ID estaba esperando, el PIN manda
    setError(null);
    setCargando(true);

    try {
      const { usuario } = await login(telefono, pin);
      onLogin(usuario);
    } catch (err: any) {
      setError(err.message || 'No se pudo iniciar sesion');
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="pantalla-centrada">
      <div style={{ display: 'grid', gap: '0.75rem', minWidth: 280 }}>
        <img
          src={logo}
          alt="Mr Carnes"
          style={{ width: 160, margin: '0 auto 8px', display: 'block' }}
        />
        {mostrarFaceId && (
          <>
            <button
              type="button"
              className="boton-faceid"
              onClick={() => entrarConRostro(false)}
              disabled={cargandoFaceId || cargando}
            >
              <Icono nombre="faceid" size={22} />
              {cargandoFaceId ? 'Verificando...' : `Entrar con ${nombreBiometria()}`}
            </button>
            <div className="separador-o" role="separator"><span>o con tu PIN</span></div>
          </>
        )}
        <form onSubmit={handleSubmit} className="grid-gap-075">
          <input
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            placeholder="Teléfono"
            aria-label="Teléfono"
            type="tel"
            inputMode="tel"
            autoComplete="username"
          />
          <input
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="PIN"
            aria-label="PIN"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
          />
          {aviso && !error && <p style={{ color: '#b45309', fontSize: 13 }}>{aviso}</p>}
          {error && <p style={{ color: 'crimson', fontSize: 13 }}>{error}</p>}
          <button type="submit" disabled={cargando || verificandoFaceId}>{cargando ? 'Ingresando...' : 'Entrar'}</button>
        </form>
      </div>
    </div>
  );
}
