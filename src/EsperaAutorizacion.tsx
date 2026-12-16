// Ventanita "Esperando autorizacion…" (la abre autorizacion.ts cuando el
// servidor pide permiso). Revisa cada 2 segundos si ya la aprobaron; tambien
// deja escribir el codigo de 6 digitos que dicto el administrador.
import { useEffect, useRef, useState } from 'react';
import { cancelarSolicitudAutorizacion, estadoSolicitudAutorizacion } from './api';
import {
  AutorizacionCanceladaError,
  registrarEsperaAutorizacion,
  type CredencialAutorizacion,
  type SolicitudAutorizacion,
} from './autorizacion';

interface Espera {
  solicitud: SolicitudAutorizacion;
  aviso?: string;
  resolver: (c: CredencialAutorizacion) => void;
  fallar: (e: Error) => void;
}

const errorRechazo = (mensaje: string) => Object.assign(new Error(mensaje), { code: 'AUTORIZACION_RECHAZADA' });

/** Se monta una sola vez en App.tsx. */
export function EsperaAutorizacion() {
  const [espera, setEspera] = useState<Espera | null>(null);
  const [conCodigo, setConCodigo] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [cancelando, setCancelando] = useState(false);
  const [resto, setResto] = useState('');
  const terminada = useRef(false);

  useEffect(() => {
    registrarEsperaAutorizacion(
      (solicitud, aviso) =>
        new Promise((resolver, fallar) => {
          terminada.current = false;
          // Si vuelve por un codigo equivocado, se queda en "escribir codigo".
          setConCodigo(!!aviso && /código/i.test(aviso));
          setCodigo('');
          setEspera({ solicitud, aviso, resolver, fallar });
        })
    );
    return () => registrarEsperaAutorizacion(null);
  }, []);

  function terminar(fn: () => void) {
    if (terminada.current) return;
    terminada.current = true;
    setEspera(null);
    fn();
  }

  // Revisa si ya la aprobaron (o la rechazaron / caduco).
  useEffect(() => {
    if (!espera) return;
    let vivo = true;
    const revisar = async () => {
      try {
        const e = await estadoSolicitudAutorizacion(espera.solicitud.id);
        if (!vivo) return;
        if (e.estado === 'aprobada') terminar(() => espera.resolver({ solicitudId: espera.solicitud.id }));
        else if (e.estado === 'rechazada')
          terminar(() => espera.fallar(errorRechazo(`${e.resueltaPor ?? 'El administrador'} rechazó la autorización.`)));
        else if (e.estado === 'caducada')
          terminar(() => espera.fallar(new AutorizacionCanceladaError('La solicitud caducó (10 minutos). Vuelve a intentarlo.')));
        else if (e.estado !== 'pendiente')
          terminar(() => espera.fallar(new AutorizacionCanceladaError('La solicitud ya no está disponible. Vuelve a intentarlo.')));
      } catch {
        // sin internet un momento: se vuelve a revisar en 2 s
      }
    };
    const t = window.setInterval(revisar, 2000);
    revisar();
    return () => {
      vivo = false;
      window.clearInterval(t);
    };
  }, [espera]);

  // Cuenta regresiva hasta que caduca.
  useEffect(() => {
    if (!espera) return;
    const pintar = () => {
      const ms = new Date(espera.solicitud.expiraEn).getTime() - Date.now();
      if (!Number.isFinite(ms)) return setResto('');
      const s = Math.max(0, Math.round(ms / 1000));
      setResto(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    };
    pintar();
    const t = window.setInterval(pintar, 1000);
    return () => window.clearInterval(t);
  }, [espera]);

  if (!espera) return null;

  async function cancelar() {
    if (!espera) return;
    setCancelando(true);
    await cancelarSolicitudAutorizacion(espera.solicitud.id).catch(() => {});
    setCancelando(false);
    terminar(() => espera.fallar(new AutorizacionCanceladaError()));
  }

  function usarCodigo() {
    if (!espera || !/^\d{6}$/.test(codigo)) return;
    terminar(() => espera.resolver({ solicitudId: espera.solicitud.id, codigo }));
  }

  return (
    <div className="modal-fondo" style={{ zIndex: 60 }}>
      <div className="modal-contenido" role="dialog" aria-labelledby="titulo-espera-autorizacion">
        <h3 id="titulo-espera-autorizacion" style={{ marginTop: 0 }}>
          Esperando autorización…
        </h3>
        <p style={{ margin: '0 0 8px' }}>{espera.solicitud.descripcion}</p>
        <p className="t-tenue-13" style={{ margin: '0 0 12px' }}>
          Se le avisó a los administradores. En cuanto la aprueben desde su celular, esto sigue solo.
          {resto && ` Caduca en ${resto}.`}
        </p>

        {espera.aviso && <div className="aviso-alerta">{espera.aviso}</div>}

        {conCodigo ? (
          <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
            <label className="etiqueta" htmlFor="codigo-autorizacion">
              Código que te dictaron (6 dígitos)
            </label>
            <input
              id="codigo-autorizacion"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))}
              onKeyDown={(e) => e.key === 'Enter' && usarCodigo()}
              style={{ fontSize: 24, letterSpacing: 6, textAlign: 'center' }}
            />
            <button className="boton-primario" disabled={codigo.length !== 6} onClick={usarCodigo}>
              Usar código
            </button>
          </div>
        ) : (
          <button className="boton-secundario" style={{ width: '100%', marginTop: 8 }} onClick={() => setConCodigo(true)}>
            Me dictaron un código
          </button>
        )}

        <button
          className="boton-secundario"
          style={{ width: '100%', marginTop: 8, color: 'var(--peligro)' }}
          disabled={cancelando}
          onClick={cancelar}
        >
          {cancelando ? 'Cancelando…' : 'Cancelar solicitud'}
        </button>
      </div>
    </div>
  );
}
