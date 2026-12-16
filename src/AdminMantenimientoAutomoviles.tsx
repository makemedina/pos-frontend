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
  type TipoMantenimiento,
} from './api';

interface Props {
  onCerrar: () => void;
}

const TEXTO_ESTADO: Record<EstadoServicio, { texto: string; color: string }> = {
  vencido: { texto: 'Vencido', color: '#c0392b' },
  proximo: { texto: 'Próximo servicio', color: '#d68910' },
  al_dia: { texto: 'Al día', color: '#1e8449' },
  sin_programar: { texto: 'Sin programar', color: '#7f8c8d' },
};

const hoyLocal = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD

// Las fechas vienen como ISO; se muestran como dd/mm/aaaa sin cambiar el dia por zona horaria.
const fechaCorta = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

const formatoKm = (n: number | null | undefined) => (n == null ? '—' : `${n.toLocaleString('es-MX')} km`);

// Mantenimiento de la flotilla de reparto: estado de cada vehiculo, historial
// y registro de servicios. Cualquier usuario registra; el costo se oculta a
// quien no puede ver costos (lo quita el servidor).
export function AdminMantenimientoAutomoviles({ onCerrar }: Props) {
  const [vehiculos, setVehiculos] = useState<EstadoVehiculo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const [seleccionado, setSeleccionado] = useState<EstadoVehiculo | null>(null);
  const [historial, setHistorial] = useState<RegistroMantenimiento[]>([]);
  const [mostrarFormulario, setMostrarFormulario] = useState(false);
  const [kmNuevo, setKmNuevo] = useState('');

  const [tipo, setTipo] = useState<TipoMantenimiento>('preventivo');
  const [fecha, setFecha] = useState(hoyLocal());
  const [descripcion, setDescripcion] = useState('');
  const [km, setKm] = useState('');
  const [costo, setCosto] = useState('');
  const [proveedor, setProveedor] = useState('');
  const [proximoKm, setProximoKm] = useState('');
  const [proximaFecha, setProximaFecha] = useState('');

  async function cargarResumen() {
    setCargando(true);
    try {
      setVehiculos(await resumenMantenimiento());
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo cargar el estado de los vehículos.');
    } finally {
      setCargando(false);
    }
  }

  async function abrirVehiculo(v: EstadoVehiculo) {
    setSeleccionado(v);
    setMostrarFormulario(false);
    setKmNuevo('');
    setMensaje(null);
    try {
      setHistorial(await listarMantenimientosAutomovil(v.id));
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo cargar el historial.');
    }
  }

  useEffect(() => {
    cargarResumen();
  }, []);

  function limpiarFormulario() {
    setTipo('preventivo');
    setFecha(hoyLocal());
    setDescripcion('');
    setKm('');
    setCosto('');
    setProveedor('');
    setProximoKm('');
    setProximaFecha('');
  }

  async function guardarMantenimiento() {
    if (!seleccionado) return;
    if (!descripcion.trim()) {
      setMensaje('Describe el servicio realizado.');
      return;
    }
    setGuardando(true);
    setMensaje(null);
    try {
      await registrarMantenimiento({
        automovilId: seleccionado.id,
        fecha,
        tipo,
        descripcion: descripcion.trim(),
        kilometraje: km ? Number(km) : null,
        costo: costo ? Number(costo) : null,
        proveedor: proveedor.trim() || undefined,
        proximoKilometraje: proximoKm ? Number(proximoKm) : null,
        proximaFecha: proximaFecha || null,
      });
      limpiarFormulario();
      setMostrarFormulario(false);
      setMensaje('Mantenimiento registrado.');
      await cargarResumen();
      const actualizado = (await resumenMantenimiento()).find((v) => v.id === seleccionado.id) ?? null;
      if (actualizado) {
        setSeleccionado(actualizado);
        setHistorial(await listarMantenimientosAutomovil(actualizado.id));
      }
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo registrar el mantenimiento.');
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
      const actualizado = (await resumenMantenimiento()).find((v) => v.id === seleccionado.id) ?? null;
      setSeleccionado(actualizado);
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo actualizar el kilometraje.');
    } finally {
      setGuardando(false);
    }
  }

  if (seleccionado) {
    const estado = TEXTO_ESTADO[seleccionado.estado];
    return (
      <div className="pantalla-centrada pantalla-arriba">
        <div className="contenido-pantalla contenido-760">
          <div className="fila-entre-centro">
            <h2>{seleccionado.nombre}</h2>
            <button onClick={() => setSeleccionado(null)}>Volver</button>
          </div>
          <p className="t-tenue">
            {seleccionado.placas ? `Placas ${seleccionado.placas} · ` : ''}
            {formatoKm(seleccionado.kilometraje)} ·{' '}
            <strong style={{ color: estado.color }}>{estado.texto}</strong>
          </p>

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
                <option value="preventivo">Preventivo (cambio de aceite, frenos, llantas…)</option>
                <option value="correctivo">Correctivo (reparación de una falla)</option>
              </select>
              <label className="etiqueta">Fecha</label>
              <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
              <label className="etiqueta">Qué se hizo</label>
              <input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Ej. Cambio de aceite y filtro" />
              <label className="etiqueta">Kilometraje al momento del servicio</label>
              <input type="number" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value)} />
              <label className="etiqueta">Costo (opcional)</label>
              <input type="number" inputMode="decimal" value={costo} onChange={(e) => setCosto(e.target.value)} />
              <label className="etiqueta">Taller o proveedor (opcional)</label>
              <input value={proveedor} onChange={(e) => setProveedor(e.target.value)} />
              <label className="etiqueta">Próximo servicio a los km (opcional)</label>
              <input type="number" inputMode="numeric" value={proximoKm} onChange={(e) => setProximoKm(e.target.value)} />
              <label className="etiqueta">Próximo servicio en fecha (opcional)</label>
              <input type="date" value={proximaFecha} onChange={(e) => setProximaFecha(e.target.value)} />
              <div className="fila-gap-8">
                <button type="button" disabled={guardando} onClick={guardarMantenimiento}>
                  Guardar servicio
                </button>
                <button type="button" onClick={() => setMostrarFormulario(false)}>Cancelar</button>
              </div>
            </div>
          )}

          <h3>Historial</h3>
          {historial.length === 0 && <p className="t-tenue">Este vehículo no tiene servicios registrados.</p>}
          {historial.map((r) => (
            <div key={r.id} className="tarjeta-grid-075" style={{ padding: '8px 0', borderTop: '1px solid var(--ios-separator)' }}>
              <div>
                <strong>{fechaCorta(r.fecha)}</strong> · {r.tipo === 'correctivo' ? 'Correctivo' : 'Preventivo'} · {r.descripcion}
              </div>
              <div className="t-tenue-12">
                {formatoKm(r.kilometraje)}
                {r.proveedor ? ` · ${r.proveedor}` : ''}
                {r.costo !== undefined ? ` · $${Number(r.costo).toFixed(2)}` : ''}
                {r.proximoKilometraje != null ? ` · próximo a ${formatoKm(r.proximoKilometraje)}` : ''}
                {r.proximaFecha ? ` · próximo el ${fechaCorta(r.proximaFecha)}` : ''}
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
          Estado de cada vehículo de reparto. Toca uno para ver su historial o registrar un servicio.
        </p>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}
        {cargando && <p className="t-tenue">Cargando...</p>}
        {!cargando && vehiculos.length === 0 && (
          <p className="t-tenue">No hay vehículos activos. Agrégalos en Configuración &gt; Categorías y automóviles.</p>
        )}

        {vehiculos.map((v) => {
          const estado = TEXTO_ESTADO[v.estado];
          return (
            <button
              key={v.id}
              type="button"
              className="boton-secundario"
              onClick={() => abrirVehiculo(v)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', marginTop: 8 }}
            >
              <div className="icono-menu" style={{ background: estado.color, width: 36, height: 36, minWidth: 36, borderRadius: 10 }}>
                <Icono nombre="herramientas" size={18} />
              </div>
              <div style={{ flex: 1 }}>
                <strong>{v.nombre}</strong>
                {v.placas && <small className="t-tenue"> ({v.placas})</small>}
                <div className="t-tenue-12">
                  {formatoKm(v.kilometraje)} · <span style={{ color: estado.color, fontWeight: 600 }}>{estado.texto}</span>
                </div>
                {v.ultimoServicio && (
                  <div className="t-tenue-12">
                    Último: {fechaCorta(v.ultimoServicio.fecha)} · {v.ultimoServicio.descripcion}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
