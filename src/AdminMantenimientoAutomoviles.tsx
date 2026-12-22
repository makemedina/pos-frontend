import { useEffect, useState } from 'react';
import { Icono } from './iconos';
import {
  resumenMantenimiento,
  listarMantenimientosAutomovil,
  registrarMantenimiento,
  registrarKilometrajeAutomovil,
  listarTalleres,
  crearTallerServicio,
  actualizarTallerServicio,
  type EstadoVehiculo,
  type EstadoServicio,
  type RegistroMantenimiento,
  type ServicioCalendario,
  type TallerServicio,
  type TipoMantenimiento,
} from './api';
import { hoyISO } from './zonaHoraria';

interface Props {
  onCerrar: () => void;
  esAdmin: boolean;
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

const hoyLocal = () => hoyISO(); // YYYY-MM-DD en la zona de la sucursal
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

// Sin odometro no hay calendario por km: se muestra solo el ultimo servicio.
function lineaSinOdometro(v: EstadoVehiculo) {
  const u = v.ultimoServicio;
  return (
    <div className="t-tenue-12">
      {u ? `Último servicio: ${fechaCorta(u.fecha)} · ${u.descripcion}` : 'Sin servicios registrados'}
    </div>
  );
}

// Mantenimiento de la flotilla: calendario de servicios por kilometraje
// (menor cada 5,000 km, mayor cada 15,000 km), alertas y registro de servicios.
export function AdminMantenimientoAutomoviles({ onCerrar, esAdmin }: Props) {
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
  const [tallerId, setTallerId] = useState('');
  const [notas, setNotas] = useState('');

  // Catalogo de talleres
  const [talleres, setTalleres] = useState<TallerServicio[]>([]);
  const [todosTalleres, setTodosTalleres] = useState<TallerServicio[]>([]);
  const [mostrarCatalogo, setMostrarCatalogo] = useState(false);
  const [tallerNuevo, setTallerNuevo] = useState({ nombre: '', telefono: '', direccion: '' });
  const [creandoTaller, setCreandoTaller] = useState(false);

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

  async function cargarTalleres() {
    try {
      setTalleres(await listarTalleres());
      if (esAdmin) setTodosTalleres(await listarTalleres(true));
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudieron cargar los talleres.');
    }
  }

  useEffect(() => {
    cargarResumen();
    cargarTalleres();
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
    setTallerId('');
    setNotas('');
  }

  async function crearTaller() {
    if (!tallerNuevo.nombre.trim()) {
      setMensaje('Escribe el nombre del taller.');
      return;
    }
    setCreandoTaller(true);
    try {
      const nuevo = await crearTallerServicio(tallerNuevo);
      setTallerNuevo({ nombre: '', telefono: '', direccion: '' });
      setMensaje(`Taller "${nuevo.nombre}" agregado al catálogo.`);
      await cargarTalleres();
      setTallerId(nuevo.id);
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo agregar el taller.');
    } finally {
      setCreandoTaller(false);
    }
  }

  async function cambiarActivoTaller(t: TallerServicio) {
    try {
      await actualizarTallerServicio(t.id, { activo: !t.activo });
      await cargarTalleres();
    } catch (err: any) {
      setMensaje(err?.message || 'No se pudo actualizar el taller.');
    }
  }

  async function guardarServicio() {
    if (!seleccionado) return;
    if (!tallerId) {
      setMensaje('Elige el taller o proveedor del servicio.');
      return;
    }
    if (!descripcion.trim()) {
      setMensaje('Describe el servicio realizado.');
      return;
    }
    if (costo.trim() === '' || Number(costo) < 0) {
      setMensaje('Escribe el costo del servicio (0 si fue de garantía).');
      return;
    }
    if (!seleccionado.sinOdometro && tipo !== 'correctivo' && !kmServicio) {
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
        descripcion: descripcion.trim(),
        kilometraje: !seleccionado.sinOdometro && kmServicio ? Number(kmServicio) : null,
        costo: Number(costo),
        tallerId,
        notas: notas.trim() || undefined,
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
            {seleccionado.sinOdometro ? (
              'Sin odómetro'
            ) : (
              <>{km(seleccionado.kilometraje)} · <strong style={{ color: estado.color }}>{estado.texto}</strong></>
            )}
          </p>
          {seleccionado.sinOdometro ? (
            lineaSinOdometro(seleccionado)
          ) : (
            <>
              {lineaServicio(seleccionado.menor)}
              {lineaServicio(seleccionado.mayor)}
            </>
          )}

          {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

          {!seleccionado.sinOdometro && (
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
          )}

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
              <label className="etiqueta">Taller o proveedor (obligatorio)</label>
              <select value={tallerId} onChange={(e) => setTallerId(e.target.value)}>
                <option value="">Elige un taller</option>
                {talleres.map((t) => (
                  <option key={t.id} value={t.id}>{t.nombre}</option>
                ))}
              </select>
              {talleres.length === 0 && <div className="t-tenue-12">No hay talleres en el catálogo: agrega uno abajo.</div>}
              <label className="etiqueta">Qué se hizo (obligatorio)</label>
              <input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Ej. Cambio de aceite y filtro" />
              {!seleccionado.sinOdometro && (
                <>
                  <label className="etiqueta">Kilometraje al momento del servicio {tipo !== 'correctivo' ? '(obligatorio)' : '(opcional)'}</label>
                  <input type="number" inputMode="numeric" value={kmServicio} onChange={(e) => setKmServicio(e.target.value)} />
                </>
              )}
              <label className="etiqueta">Costo (obligatorio, 0 si fue de garantía)</label>
              <input type="number" inputMode="decimal" min={0} value={costo} onChange={(e) => setCosto(e.target.value)} />
              <label className="etiqueta">Notas (opcional: refacciones usadas, comentarios)</label>
              <textarea
                rows={3}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej. Balatas delanteras Brembo, se revisó la batería"
              />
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
                {seleccionado.sinOdometro && r.kilometraje == null ? 'Sin odómetro' : km(r.kilometraje)}
                {r.taller ? ` · ${r.taller.nombre}` : r.proveedor ? ` · ${r.proveedor}` : ''}
                {r.costo !== undefined ? ` · $${Number(r.costo).toFixed(2)}` : ''}
                {r.registradoPor ? ` · ${r.registradoPor.nombre}` : ''}
              </div>
              {r.notas && <div className="t-tenue-12">Notas: {r.notas}</div>}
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

        <div className="tarjeta-grid-075 grid-gap-8" style={{ marginTop: 8 }}>
          <div className="fila-entre-centro">
            <strong>Talleres y proveedores</strong>
            <button type="button" onClick={() => setMostrarCatalogo((v) => !v)}>
              {mostrarCatalogo ? 'Cerrar' : 'Ver y agregar'}
            </button>
          </div>
          {mostrarCatalogo && (
            <>
              {(esAdmin ? todosTalleres : talleres).map((t) => (
                <div key={t.id} className="fila-entre-centro" style={{ borderTop: '1px solid var(--ios-separator)', paddingTop: 6 }}>
                  <div>
                    <strong>{t.nombre}</strong>
                    {!t.activo && <small className="t-tenue"> · inactivo</small>}
                    {(t.telefono || t.direccion) && (
                      <div className="t-tenue-12">{[t.telefono, t.direccion].filter(Boolean).join(' · ')}</div>
                    )}
                  </div>
                  {esAdmin && (
                    <button type="button" className="boton-secundario" onClick={() => cambiarActivoTaller(t)}>
                      {t.activo ? 'Desactivar' : 'Reactivar'}
                    </button>
                  )}
                </div>
              ))}
              <label className="etiqueta">Agregar taller o proveedor</label>
              <input
                value={tallerNuevo.nombre}
                onChange={(e) => setTallerNuevo({ ...tallerNuevo, nombre: e.target.value })}
                placeholder="Nombre (obligatorio)"
              />
              <input
                value={tallerNuevo.telefono}
                onChange={(e) => setTallerNuevo({ ...tallerNuevo, telefono: e.target.value })}
                placeholder="Teléfono (opcional)"
              />
              <input
                value={tallerNuevo.direccion}
                onChange={(e) => setTallerNuevo({ ...tallerNuevo, direccion: e.target.value })}
                placeholder="Dirección (opcional)"
              />
              <button type="button" disabled={creandoTaller} onClick={crearTaller}>
                {creandoTaller ? 'Guardando...' : 'Agregar al catálogo'}
              </button>
            </>
          )}
        </div>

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
                  {v.sinOdometro ? (
                    'Sin odómetro'
                  ) : (
                    <>{km(v.kilometraje)} · <span style={{ color: estado.color, fontWeight: 600 }}>{estado.texto}</span></>
                  )}
                </div>
                {v.sinOdometro ? (
                  lineaSinOdometro(v)
                ) : (
                  <>
                    {lineaServicio(v.menor)}
                    {lineaServicio(v.mayor)}
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
