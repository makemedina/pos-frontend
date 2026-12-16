import { useEffect, useState } from 'react';
import { Icono } from './iconos';
import {
  resumenMantenimiento,
  listarMantenimientosAutomovil,
  registrarMantenimiento,
  registrarKilometrajeAutomovil,
  type EstadoVehiculo,
  type EstadoServicio,
  type RegistroMantenimiento,
  type ServicioCalendario,
  type TipoMantenimiento,
} from './api';

interface Props {
  onCerrar: () => void;
}

const COLOR_ESTADO: Record<EstadoServicio, { texto: string; color: string }> = {
  critico: { texto: 'Vencido', color: '#c0392b' },
  proximo: { texto: 'Próximo', color: '#d68910' },
  al_dia: { texto: 'Al día', color: '#1e8449' },
  sin_historial: { texto: 'Sin historial', color: '#7f8c8d' },
};

const NOMBRE_SERVICIO: Record<'menor' | 'mayor', string> = {
  menor: 'Cambio de aceite y filtro',
  mayor: 'Servicio mayor',
};

const ETIQUETA_TIPO: Record<TipoMantenimiento, string> = {
  menor: 'Menor (aceite y filtro)',
  mayor: 'Mayor',
  correctivo: 'Correctivo (reparación)',
};

const hoyLocal = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD
const fechaCorta = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const km = (n: number | null | undefined) => (n == null ? '—' : `${n.toLocaleString('es-MX')} km`);

// Lo que falta (o lo que ya se paso) para un servicio, en una linea.
function lineaServicio(s: ServicioCalendario) {
  const color = COLOR_ESTADO[s.estado].color;
  let detalle: string;
  if (s.estado === 'sin_historial') {
    detalle = `sin historial: registra el último servicio (próximo sugerido a ${km(s.proximoKm)})`;
  } else if (s.restanteKm <= 0) {
    detalle = `pasado por ${km(-s.restanteKm)} · debía ser a ${km(s.proximoKm)}`;
  } else {
    detalle = `faltan ${km(s.restanteKm)} · a los ${km(s.proximoKm)}`;
  }
  return (
    <div className="t-tenue-12">
      {NOMBRE_SERVICIO[s.tipo]}: <span style={{ color, fontWeight: 600 }}>{COLOR_ESTADO[s.estado].texto}</span> · {detalle}
    </div>
  );
}

// Mantenimiento de la flotilla: calendario de servicios por kilometraje
// (menor cada 5,000 km, mayor cada 15,000 km), alertas y registro de servicios.
export function AdminMantenimientoAutomoviles({ onCerrar }: Props) {
  const [vehiculos, setVehiculos] = useState<EstadoVehiculo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const [seleccionadoId, setSeleccionadoId] = useState<string | null>(null);
  const [historial, setHistorial] = useState<RegistroMantenimiento[]>([]);
  const [mostrarFormulario, setMostrarFormulario] = useState(false);
  const [kmNuevo, setKmNuevo] = useState('');

  const [tipo, setTipo] = useState<TipoMantenimiento>('menor');
  const [fecha, setFecha] = useState(hoyLocal());
  const [descripcion, setDescripcion] = useState('');
  const [kmServicio, setKmServicio] = useState('');
  const [costo, setCosto] = useState('');
  const [proveedor, setProveedor] = useState('');

  const seleccionado = vehiculos.find((v) => v.id === seleccionadoId) ?? null;
  const alertas = vehiculos.filter((v) => v.estado === 'critico' || v.estado === 'proximo');

  async function cargarResumen() {
    try {
      setVehiculos(await resumenMantenimiento());
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo cargar el estado de los vehículos.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargarResumen();
  }, []);

  useEffect(() => {
    if (!seleccionadoId) return;
    setHistorial([]);
    listarMantenimientosAutomovil(seleccionadoId)
      .then(setHistorial)
      .catch((err: any) => setMensaje(err?.message || 'No se pudo cargar el historial.'));
  }, [seleccionadoId]);

  function abrir(id: string) {
    setSeleccionadoId(id);
    setMostrarFormulario(false);
    setKmNuevo('');
    setMensaje(null);
  }

  function limpiarFormulario() {
    setTipo('menor');
    setFecha(hoyLocal());
    setDescripcion('');
    setKmServicio('');
    setCosto('');
    setProveedor('');
  }

  async function guardarServicio() {
    if (!seleccionado) return;
    if (tipo !== 'correctivo' && !kmServicio) {
      setMensaje('Escribe el kilometraje al que se hizo el servicio: sin eso no se puede calcular el siguiente.');
      return;
    }
    setGuardando(true);
    setMensaje(null);
    try {
      await registrarMantenimiento({
        automovilId: seleccionado.id,
        fecha,
        tipo,
        descripcion: descripcion.trim() || (tipo === 'menor' ? NOMBRE_SERVICIO.menor : tipo === 'mayor' ? NOMBRE_SERVICIO.mayor : 'Reparación'),
        kilometraje: kmServicio ? Number(kmServicio) : null,
        costo: costo ? Number(costo) : null,
        proveedor: proveedor.trim() || undefined,
      });
      limpiarFormulario();
      setMostrarFormulario(false);
      setMensaje('Servicio registrado.');
      await cargarResumen();
      setHistorial(await listarMantenimientosAutomovil(seleccionado.id));
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo registrar el servicio.');
    } finally {
      setGuardando(false);
    }
  }

  async function guardarKilometraje() {
    if (!seleccionado || !kmNuevo) return;
    setGuardando(true);
    setMensaje(null);
    try {
      await registrarKilometrajeAutomovil(seleccionado.id, Number(kmNuevo));
      setKmNuevo('');
      setMensaje('Kilometraje actualizado.');
      await cargarResumen();
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo actualizar el kilometraje.');
    } finally {
      setGuardando(false);
    }
  }

  if (seleccionado) {
    const estado = COLOR_ESTADO[seleccionado.estado];
    return (
      <div className="pantalla-centrada pantalla-arriba">
        <div className="contenido-pantalla contenido-760">
          <div className="fila-entre-centro">
            <h2>{seleccionado.nombre}</h2>
            <button onClick={() => setSeleccionadoId(null)}>Volver</button>
          </div>
          <p className="t-tenue">
            {seleccionado.placas ? `Placas ${seleccionado.placas} · ` : ''}
            {km(seleccionado.kilometraje)} · <strong style={{ color: estado.color }}>{estado.texto}</strong>
          </p>
          {lineaServicio(seleccionado.menor)}
          {lineaServicio(seleccionado.mayor)}

          {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

          <div className="tarjeta-grid-075">
            <label className="etiqueta">Actualizar kilometraje (odómetro)</label>
            <div className="fila-gap-8">
              <input
                type="number"
                inputMode="numeric"
                min={seleccionado.kilometraje}
                placeholder={`Mayor a ${seleccionado.kilometraje}`}
                value={kmNuevo}
                onChange={(e) => setKmNuevo(e.target.value)}
              />
              <button type="button" disabled={guardando || !kmNuevo} onClick={guardarKilometraje}>
                Guardar km
              </button>
            </div>
          </div>

          {!mostrarFormulario && (
            <button type="button" onClick={() => setMostrarFormulario(true)}>
              Registrar servicio
            </button>
          )}

          {mostrarFormulario && (
            <div className="tarjeta-grid-075 grid-gap-8">
              <label className="etiqueta">Tipo de servicio</label>
              <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoMantenimiento)}>
                <option value="menor">Menor: cambio de aceite y filtro (cada 5,000 km)</option>
                <option value="mayor">Mayor: servicio completo (cada 15,000 km)</option>
                <option value="correctivo">Correctivo: reparación de una falla</option>
              </select>
              <label className="etiqueta">Fecha</label>
              <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
              <label className="etiqueta">Kilometraje al momento del servicio {tipo !== 'correctivo' && '(obligatorio)'}</label>
              <input type="number" inputMode="numeric" value={kmServicio} onChange={(e) => setKmServicio(e.target.value)} />
              <label className="etiqueta">Qué se hizo (opcional)</label>
              <input
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                placeholder={tipo === 'menor' ? NOMBRE_SERVICIO.menor : tipo === 'mayor' ? NOMBRE_SERVICIO.mayor : 'Ej. Cambio de balatas'}
              />
              <label className="etiqueta">Costo (opcional)</label>
              <input type="number" inputMode="decimal" value={costo} onChange={(e) => setCosto(e.target.value)} />
              <label className="etiqueta">Taller o proveedor (opcional)</label>
              <input value={proveedor} onChange={(e) => setProveedor(e.target.value)} />
              <div className="fila-gap-8">
                <button type="button" disabled={guardando} onClick={guardarServicio}>
                  Guardar servicio
                </button>
                <button type="button" onClick={() => setMostrarFormulario(false)}>Cancelar</button>
              </div>
            </div>
          )}

          <h3>Historial</h3>
          {historial.length === 0 && <p className="t-tenue">Sin servicios registrados.</p>}
          {historial.map((r) => (
            <div key={r.id} className="tarjeta-grid-075" style={{ padding: '8px 0', borderTop: '1px solid var(--ios-separator)' }}>
              <div>
                <strong>{fechaCorta(r.fecha)}</strong> · {ETIQUETA_TIPO[r.tipo]} · {r.descripcion}
              </div>
              <div className="t-tenue-12">
                {km(r.kilometraje)}
                {r.proveedor ? ` · ${r.proveedor}` : ''}
                {r.costo !== undefined ? ` · $${Number(r.costo).toFixed(2)}` : ''}
                {r.registradoPor ? ` · ${r.registradoPor.nombre}` : ''}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla contenido-760">
        <div className="fila-entre-centro">
          <h2>Mantenimiento de vehículos</h2>
          <button onClick={onCerrar}>Cerrar</button>
        </div>
        <p className="t-tenue">
          Servicio menor (aceite y filtro) cada 5,000 km y mayor cada 15,000 km. Aviso 500 km antes; después,
          alerta de vencido.
        </p>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

        {alertas.length > 0 && (
          <div className="tarjeta-grid-075" style={{ borderLeft: '4px solid #c0392b' }}>
            <strong>Atención</strong>
            {alertas.map((v) => (
              <div key={v.id} className="t-tenue-12">
                {v.nombre}:                 {[v.menor, v.mayor].filter((s) => s.estado === 'critico' || s.estado === 'proximo').map((s) => `${NOMBRE_SERVICIO[s.tipo]} (${s.estado === 'critico' ? 'vencido' : 'próximo'})`).join(' · ')}
              </div>
            ))}
          </div>
        )}

        {cargando && <p className="t-tenue">Cargando...</p>}
        {!cargando && vehiculos.length === 0 && (
          <p className="t-tenue">No hay vehículos activos. Agrégalos en Configuración &gt; Categorías y automóviles.</p>
        )}

        {vehiculos.map((v) => {
          const estado = COLOR_ESTADO[v.estado];
          return (
            <button
              key={v.id}
              type="button"
              className="boton-secundario"
              onClick={() => abrir(v.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', marginTop: 8 }}
            >
              <div className="icono-menu" style={{ background: estado.color, width: 36, height: 36, minWidth: 36, borderRadius: 10 }}>
                <Icono nombre="herramientas" size={18} />
              </div>
              <div style={{ flex: 1 }}>
                <strong>{v.nombre}</strong>
                {v.placas && <small className="t-tenue"> ({v.placas})</small>}
                <div className="t-tenue-12">
                  {km(v.kilometraje)} · <span style={{ color: estado.color, fontWeight: 600 }}>{estado.texto}</span>
                </div>
                {lineaServicio(v.menor)}
                {lineaServicio(v.mayor)}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
