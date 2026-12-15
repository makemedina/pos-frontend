import { useEffect, useState } from 'react';
import { headerAuth, API_URL, fetchServidor } from './api';

interface UsuarioAdmin {
  id: string;
  nombre: string;
  telefono: string;
  rolBase: string;
  activo: boolean;
  permisos: {
    puedeVerCostos: boolean;
    puedeRegistrarCompras: boolean;
    puedeVerUtilidad: boolean;
    puedeVerCarteraGeneral: boolean;
    puedeVerGastosTodos: boolean;
    puedeAutorizar: boolean;
    puedeRegistrarPagos: boolean;
  } | null;
}

interface Props {
  onCerrar: () => void;
}

export function AdminUsuarios({ onCerrar }: Props) {
  const [usuarios, setUsuarios] = useState<UsuarioAdmin[]>([]);
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [pin, setPin] = useState('');
  const [pinUsuario, setPinUsuario] = useState('');
  const [nombreEdicion, setNombreEdicion] = useState('');
  const [telefonoEdicion, setTelefonoEdicion] = useState('');
  const [usuarioSeleccionado, setUsuarioSeleccionado] = useState<UsuarioAdmin | null>(null);
  const [permisos, setPermisos] = useState({
    puedeVerCostos: false,
    puedeRegistrarCompras: false,
    puedeVerUtilidad: false,
    puedeVerCarteraGeneral: false,
    puedeVerGastosTodos: false,
    puedeAutorizar: false,
    puedeRegistrarPagos: false,
  });
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    cargar();
  }, []);

  async function cargar() {
    setCargando(true);
    try {
      const res = await fetchServidor(`${API_URL}/usuarios`, { headers: headerAuth() });
      if (!res.ok) throw new Error('No se pudo cargar');
      setUsuarios(await res.json());
    } catch {
      setMensaje('No se pudo cargar la lista de usuarios');
    } finally {
      setCargando(false);
    }
  }

  async function crearUsuario(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetchServidor(`${API_URL}/usuarios`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headerAuth() },
        body: JSON.stringify({ nombre, telefono, pin }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'No se pudo crear el usuario');
      }
      setMensaje('Usuario creado correctamente');
      setNombre('');
      setTelefono('');
      setPin('');
      cargar();
    } catch (err) {
      setMensaje((err as Error).message || 'No se pudo crear el usuario');
    }
  }

  async function cambiarPin(e: React.FormEvent) {
    e.preventDefault();
    if (!usuarioSeleccionado) return;
    try {
      const res = await fetchServidor(`${API_URL}/usuarios/${usuarioSeleccionado.id}/pin`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headerAuth() },
        body: JSON.stringify({ pin: pinUsuario }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'No se pudo actualizar el PIN');
      }
      setMensaje(`PIN actualizado para ${usuarioSeleccionado.nombre}. Se cerraron sus otras sesiones.`);
      setPinUsuario('');
      setUsuarioSeleccionado(null);
      cargar();
    } catch (err) {
      setMensaje((err as Error).message || 'No se pudo actualizar el PIN');
    }
  }

  // Dar de baja a quien ya no trabaja aqui: no puede entrar y sus
  // sesiones abiertas se cierran al momento. Se puede reactivar despues.
  async function cambiarActivo(usuario: UsuarioAdmin) {
    const activar = !usuario.activo;
    if (!activar && !window.confirm(`¿Dar de baja a ${usuario.nombre}? Ya no podrá entrar y se cerrarán sus sesiones.`)) return;
    try {
      const res = await fetchServidor(`${API_URL}/usuarios/${usuario.id}/activo`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headerAuth() },
        body: JSON.stringify({ activo: activar }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'No se pudo cambiar el estado');
      }
      setMensaje(activar ? `${usuario.nombre} reactivado` : `${usuario.nombre} dado de baja`);
      setUsuarioSeleccionado(null);
      cargar();
    } catch (err) {
      setMensaje((err as Error).message);
    }
  }

  async function guardarDatos(e: React.FormEvent) {
    e.preventDefault();
    if (!usuarioSeleccionado) return;
    try {
      const res = await fetchServidor(`${API_URL}/usuarios/${usuarioSeleccionado.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headerAuth() },
        body: JSON.stringify({ nombre: nombreEdicion, telefono: telefonoEdicion }),
      });
      if (!res.ok) throw new Error('No se pudo actualizar');
      setMensaje('Datos actualizados correctamente');
      setUsuarioSeleccionado(null);
      cargar();
    } catch {
      setMensaje('No se pudo actualizar el nombre/teléfono');
    }
  }

  async function guardarPermisos(e: React.FormEvent) {
    e.preventDefault();
    if (!usuarioSeleccionado) return;
    try {
      const res = await fetchServidor(`${API_URL}/usuarios/${usuarioSeleccionado.id}/permisos`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headerAuth() },
        body: JSON.stringify(permisos),
      });
      if (!res.ok) throw new Error('No se pudo guardar');
      setMensaje(`Permisos actualizados para ${usuarioSeleccionado.nombre}`);
      cargar();
    } catch {
      setMensaje('No se pudo actualizar los permisos');
    }
  }

  function actualizarPermiso(nombre: keyof typeof permisos, valor: boolean) {
    setPermisos((prev) => ({ ...prev, [nombre]: valor }));
  }

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div className="contenido-pantalla contenido-760">
        <div className="fila-entre-centro">
          <h2>Usuarios</h2>
          <button onClick={onCerrar}>Cerrar</button>
        </div>

        {mensaje && <div className="banner-mensaje">{mensaje}</div>}

        <form onSubmit={crearUsuario} className="tarjeta-grid-075">
          <h3>Agregar usuario</h3>
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre" required />
          <input value={telefono} onChange={(e) => setTelefono(e.target.value)} placeholder="Teléfono" required />
          <input value={pin} onChange={(e) => setPin(e.target.value)} placeholder="PIN (4 a 8 dígitos)" inputMode="numeric" pattern="\d{4,8}" minLength={4} maxLength={8} title="Entre 4 y 8 dígitos" required />
          <button type="submit">Crear usuario</button>
        </form>

        {cargando ? <p>Cargando...</p> : null}

        <div className="lista-tarjetas grid-gap-075">
          {usuarios.map((usuario) => (
            <div key={usuario.id} className="tarjeta-sombra">
              <div className="fila-entre-centro">
                <div>
                  <strong>{usuario.nombre}</strong>
                  <div>{usuario.telefono}</div>
                  <div>{usuario.rolBase}{usuario.activo ? '' : ' · dado de baja'}</div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button onClick={() => cambiarActivo(usuario)}>{usuario.activo ? 'Dar de baja' : 'Reactivar'}</button>
                <button onClick={() => {
                  setUsuarioSeleccionado(usuario);
                  setNombreEdicion(usuario.nombre);
                  setTelefonoEdicion(usuario.telefono);
                  setPermisos({
                    puedeVerCostos: usuario.permisos?.puedeVerCostos ?? false,
                    puedeRegistrarCompras: usuario.permisos?.puedeRegistrarCompras ?? false,
                    puedeVerUtilidad: usuario.permisos?.puedeVerUtilidad ?? false,
                    puedeVerCarteraGeneral: usuario.permisos?.puedeVerCarteraGeneral ?? false,
                    puedeVerGastosTodos: usuario.permisos?.puedeVerGastosTodos ?? false,
                    puedeAutorizar: usuario.permisos?.puedeAutorizar ?? false,
                    puedeRegistrarPagos: usuario.permisos?.puedeRegistrarPagos ?? false,
                  });
                }}>Editar</button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {usuarioSeleccionado && (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <form onSubmit={guardarDatos} className="tarjeta-grid-075">
              <h3>Datos de {usuarioSeleccionado.nombre}</h3>
              <input value={nombreEdicion} onChange={(e) => setNombreEdicion(e.target.value)} placeholder="Nombre" required />
              <input value={telefonoEdicion} onChange={(e) => setTelefonoEdicion(e.target.value)} placeholder="Teléfono" required />
              <button type="submit">Guardar datos</button>
            </form>

            <form onSubmit={cambiarPin} className="tarjeta-grid-075">
              <h3>Cambiar PIN de {usuarioSeleccionado.nombre}</h3>
              <input value={pinUsuario} onChange={(e) => setPinUsuario(e.target.value)} placeholder="Nuevo PIN (4 a 8 dígitos)" inputMode="numeric" pattern="\d{4,8}" minLength={4} maxLength={8} title="Entre 4 y 8 dígitos" required />
              <button type="submit">Actualizar PIN</button>
            </form>

            <form onSubmit={guardarPermisos} className="tarjeta-grid-075">
              <h3>Permisos</h3>
              {Object.entries(permisos).map(([key, value]) => (
                <label key={key} className="fila-entre-centro">
                  <span>{key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}</span>
                  <input
                    type="checkbox"
                    checked={value}
                    onChange={(e) => actualizarPermiso(key as keyof typeof permisos, e.target.checked)}
                  />
                </label>
              ))}
              <button type="submit">Guardar permisos</button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
