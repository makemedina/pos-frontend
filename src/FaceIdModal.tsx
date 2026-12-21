import { useEffect, useState } from 'react';
import { listarFaceId, quitarFaceId, type DispositivoFaceId } from './api';
import { activarFaceId, etiquetaBiometria, leerMarcaFaceId, nombreBiometria, quitarMarcaFaceId } from './faceId';
import { formatoFechaHora } from './formato';

interface Props {
  onCerrar: () => void;
}

// Ventana para activar Face ID / Touch ID en este aparato y ver o quitar
// los dispositivos ya activados.
export function FaceIdModal({ onCerrar }: Props) {
  const [dispositivos, setDispositivos] = useState<DispositivoFaceId[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [activando, setActivando] = useState(false);
  const [quitando, setQuitando] = useState<string | null>(null);

  async function cargar() {
    try {
      setDispositivos(await listarFaceId());
    } catch (err: any) {
      setError(err.message || 'No se pudo cargar la lista.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  async function activar() {
    // Sin esperas ni avisos entre el toque y la hoja del sistema: en iOS la
    // passkey solo se puede pedir dentro del toque.
    setError(null);
    setExito(null);
    setActivando(true);
    try {
      const r = await activarFaceId(pin);
      if (r?.estado === 'activado') setExito(`${etiquetaBiometria()} quedó activado en este dispositivo.`);
      else if (r?.estado === 'yaEstaba') setExito('Este dispositivo ya estaba activado.');
      if (r) await cargar();
    } catch (err: any) {
      setError(err.message || 'No se pudo activar en este dispositivo.');
    } finally {
      setPin(''); // el PIN no se queda en pantalla
      setActivando(false);
    }
  }

  async function quitar(d: DispositivoFaceId) {
    setError(null);
    setExito(null);
    setQuitando(d.id);
    try {
      await quitarFaceId(d.id);
      // Si era este aparato, el boton de entrar ya no debe verse aqui.
      if (leerMarcaFaceId() === d.id) quitarMarcaFaceId();
      setDispositivos((lista) => lista.filter((x) => x.id !== d.id));
      setExito(`Se quitó ${d.dispositivo}.`);
    } catch (err: any) {
      setError(err.message || 'No se pudo quitar el dispositivo.');
    } finally {
      setQuitando(null);
    }
  }

  return (
    <div className="modal-fondo" onClick={onCerrar} style={{ zIndex: 40 }}>
      <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="modal-header">
          <p className="titulo">Entrar con {nombreBiometria()}</p>
          <button className="boton-cerrar" onClick={onCerrar} aria-label="Cerrar">✕</button>
        </div>

        <p className="faceid-texto">
          Con {nombreBiometria()} entras al POS sin escribir tu teléfono y PIN.
        </p>

        {error && <div className="banner-mensaje" onClick={() => setError(null)}>{error}</div>}
        {exito && <p className="faceid-exito">{exito}</p>}

        <p className="etiqueta">Dispositivos activados</p>
        {cargando ? (
          <p className="t-centro-tenue">Cargando...</p>
        ) : dispositivos.length === 0 ? (
          <p className="t-centro-tenue">Aún no hay dispositivos activados.</p>
        ) : (
          <ul className="faceid-lista">
            {dispositivos.map((d) => (
              <li key={d.id} className="faceid-fila">
                <div className="faceid-datos">
                  <strong>{d.dispositivo}</strong>
                  <span>Activado: {formatoFechaHora(d.creadaEn)}</span>
                  <span>Último uso: {d.ultimoUsoEn ? formatoFechaHora(d.ultimoUsoEn) : 'Sin usar'}</span>
                </div>
                <button className="boton-quitar" onClick={() => quitar(d)} disabled={quitando === d.id}>
                  {quitando === d.id ? 'Quitando...' : 'Quitar'}
                </button>
              </li>
            ))}
          </ul>
        )}

        <p className="etiqueta">Activar en este dispositivo</p>
        <p className="faceid-aviso">
          Actívalo solo en tu propio celular: cualquier rostro o huella guardado en ese teléfono podrá entrar con tu usuario.
        </p>
        <form
          className="grid-gap-8"
          onSubmit={(e) => {
            e.preventDefault();
            if (pin && !activando) activar();
          }}
        >
          <input
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Tu PIN"
            aria-label="Tu PIN para activar"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
          />
          <button type="submit" className="boton-primario" disabled={!pin || activando}>
            {activando ? 'Activando...' : 'Activar en este dispositivo'}
          </button>
        </form>
        <button className="boton-secundario" onClick={onCerrar}>Cerrar</button>
      </div>
    </div>
  );
}
