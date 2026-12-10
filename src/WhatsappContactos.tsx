import { useEffect, useState } from 'react';
import {
  agregarContactoWhatsapp,
  buscarClientes,
  crearPlantillaWhatsapp,
  enviarPlantillaWhatsapp,
  listarPlantillasWhatsapp,
  type Cliente,
  type PlantillaWhatsapp,
} from './api';

// Ventanas de Chats de WhatsApp para escribir primero: nuevo chat / agregar
// contacto, mandar una plantilla y administrar las plantillas. WhatsApp solo
// deja escribirle primero a alguien (o despues de 24 h sin que escriba) con
// una plantilla aprobada por Meta.

function Modal({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: React.ReactNode }) {
  return (
    <div className="wa-modal-fondo" onClick={onCerrar}>
      <div className="wa-modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <button className="wa-boton-icono" onClick={onCerrar} aria-label="Cerrar">
            ✕
          </button>
          <strong>{titulo}</strong>
        </header>
        {children}
      </div>
    </div>
  );
}

const ESTADOS: Record<string, { texto: string; clase: string }> = {
  APPROVED: { texto: 'Aprobada', clase: 'ok' },
  PENDING: { texto: 'En revisión', clase: 'espera' },
  IN_APPEAL: { texto: 'En apelación', clase: 'espera' },
  REJECTED: { texto: 'Rechazada', clase: 'mal' },
  PAUSED: { texto: 'Pausada', clase: 'mal' },
  DISABLED: { texto: 'Desactivada', clase: 'mal' },
};

/** Nuevo chat: con un cliente del POS o con cualquier numero (queda guardado como contacto). */
export function NuevoChat({ onCerrar, onListo }: { onCerrar: () => void; onListo: (chatId: string) => void }) {
  const [busqueda, setBusqueda] = useState('');
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [telefono, setTelefono] = useState('');
  const [nombre, setNombre] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      buscarClientes(busqueda.trim())
        .then(setClientes)
        .catch(() => setClientes([]));
    }, 250);
    return () => window.clearTimeout(t);
  }, [busqueda]);

  async function abrir(tel: string, nom: string) {
    setOcupado(true);
    setError(null);
    try {
      const { id } = await agregarContactoWhatsapp(tel, nom);
      onListo(id);
    } catch (err: any) {
      setError(err?.error || 'No se pudo guardar el contacto.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal titulo="Nuevo chat" onCerrar={onCerrar}>
      <div className="wa-modal-cuerpo">
        <form
          className="wa-form"
          onSubmit={(e) => {
            e.preventDefault();
            abrir(telefono, nombre);
          }}
        >
          <strong className="wa-form-titulo">Contacto nuevo</strong>
          <input placeholder="Nombre (ej. Taquería El Güero)" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          <input
            inputMode="tel"
            placeholder="Teléfono a 10 dígitos"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value.replace(/[^\d+ ]/g, ''))}
          />
          {error && <div className="wa-aviso">{error}</div>}
          <button type="submit" className="wa-boton-verde" disabled={ocupado || telefono.replace(/\D/g, '').length < 10}>
            {ocupado ? 'Guardando...' : 'Guardar y abrir chat'}
          </button>
        </form>

        <strong className="wa-form-titulo">O elige un cliente del POS</strong>
        <div className="wa-buscar" style={{ padding: 0 }}>
          <input placeholder="Buscar cliente por nombre" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </div>
        <div className="wa-modal-lista">
          {busqueda.trim().length < 2 ? (
            <p className="wa-vacio">Escribe al menos 2 letras.</p>
          ) : clientes.length === 0 ? (
            <p className="wa-vacio">Sin resultados.</p>
          ) : (
            clientes.map((c) => (
              <button key={c.id} className="wa-item" disabled={ocupado || !c.telefono} onClick={() => abrir(c.telefono, c.nombre)}>
                <span className="wa-item-cuerpo">
                  <span className="wa-item-nombre">{c.nombre}</span>
                  <span className="wa-item-texto">{c.telefono || 'Sin teléfono'}</span>
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}

function vistaPrevia(p: PlantillaWhatsapp, valores: string[]): string {
  const cuerpo = p.cuerpo.replace(/\{\{(\d+)\}\}/g, (_, i) => valores[Number(i) - 1]?.trim() || `{{${i}}}`);
  return [p.encabezado, cuerpo, p.pie].filter(Boolean).join('\n\n');
}

/** Elegir una plantilla aprobada, llenar sus datos y mandarla al chat. */
export function MandarPlantilla({
  chatId,
  nombreContacto,
  onCerrar,
  onEnviada,
  onAdministrar,
}: {
  chatId: string;
  nombreContacto: string;
  onCerrar: () => void;
  onEnviada: () => void;
  onAdministrar: () => void;
}) {
  const [plantillas, setPlantillas] = useState<PlantillaWhatsapp[] | null>(null);
  const [elegida, setElegida] = useState<PlantillaWhatsapp | null>(null);
  const [valores, setValores] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listarPlantillasWhatsapp()
      .then((lista) => setPlantillas(lista.filter((p) => p.estado === 'APPROVED')))
      .catch((err) => setError(err?.error || 'No se pudieron cargar las plantillas.'));
  }, []);

  function elegir(p: PlantillaWhatsapp) {
    setElegida(p);
    // El primer dato suele ser el nombre: se llena solo.
    setValores(Array.from({ length: p.variables }, (_, i) => (i === 0 ? nombreContacto : '')));
  }

  async function mandar() {
    if (!elegida) return;
    setOcupado(true);
    setError(null);
    try {
      await enviarPlantillaWhatsapp(chatId, elegida.nombre, elegida.idioma, valores);
      onEnviada();
    } catch (err: any) {
      setError(err?.error || 'WhatsApp no aceptó la plantilla.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal titulo={elegida ? 'Mandar plantilla' : 'Elige una plantilla'} onCerrar={onCerrar}>
      <div className="wa-modal-cuerpo">
        {error && <div className="wa-aviso">{error}</div>}
        {!elegida ? (
          plantillas === null ? (
            <p className="wa-vacio">Cargando...</p>
          ) : (
            <>
              {plantillas.length === 0 && (
                <p className="wa-vacio">
                  Todavía no tienes plantillas aprobadas. Crea una y espera a que Meta la apruebe (normalmente unos minutos).
                </p>
              )}
              <div className="wa-modal-lista">
                {plantillas.map((p) => (
                  <button key={`${p.nombre}-${p.idioma}`} className="wa-plantilla" disabled={!p.soportada} onClick={() => elegir(p)}>
                    <strong>{p.nombre.replace(/_/g, ' ')}</strong>
                    <span>{p.cuerpo}</span>
                    {!p.soportada && <small>Lleva imagen o botones con datos: todavía no se puede mandar desde aquí.</small>}
                  </button>
                ))}
              </div>
              <button className="wa-boton-claro" onClick={onAdministrar}>
                Administrar plantillas
              </button>
            </>
          )
        ) : (
          <>
            <div className="wa-vista-plantilla">{vistaPrevia(elegida, valores)}</div>
            {valores.map((v, i) => (
              <label key={i} className="wa-campo">
                <span>Dato {`{{${i + 1}}}`}</span>
                <input
                  value={v}
                  onChange={(e) => setValores((vs) => vs.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder={i === 0 ? 'Nombre del cliente' : 'Escribe el dato'}
                />
              </label>
            ))}
            <p className="wa-nota">Las plantillas se cobran por mensaje (Meta). La conversación se abre cuando el cliente conteste.</p>
            <div className="wa-acciones">
              <button className="wa-boton-claro" onClick={() => setElegida(null)} disabled={ocupado}>
                ← Otra plantilla
              </button>
              <button className="wa-boton-verde" onClick={mandar} disabled={ocupado || valores.some((v) => !v.trim())}>
                {ocupado ? 'Mandando...' : 'Mandar'}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/** Lista de plantillas con su estado en Meta y formulario para crear una nueva. */
export function AdministrarPlantillas({ onCerrar }: { onCerrar: () => void }) {
  const [plantillas, setPlantillas] = useState<PlantillaWhatsapp[] | null>(null);
  const [creando, setCreando] = useState(false);
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState<'MARKETING' | 'UTILITY'>('MARKETING');
  const [cuerpo, setCuerpo] = useState('Hola {{1}}, somos Mr Carnes 🥩. ');
  const [ejemplos, setEjemplos] = useState<string[]>(['Juan']);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const variables = Math.max(0, ...[...cuerpo.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])));

  function cargar() {
    listarPlantillasWhatsapp()
      .then(setPlantillas)
      .catch((err) => setError(err?.error || 'No se pudieron cargar las plantillas.'));
  }

  useEffect(cargar, []);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      const r = await crearPlantillaWhatsapp({ nombre, categoria, cuerpo, ejemplos });
      setAviso(`"${r.nombre}" se mandó a revisión de Meta. Normalmente la aprueban en minutos; a veces tarda hasta 24 h.`);
      setCreando(false);
      setNombre('');
      cargar();
    } catch (err: any) {
      setError(err?.error || 'Meta no aceptó la plantilla.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal titulo="Plantillas de WhatsApp" onCerrar={onCerrar}>
      <div className="wa-modal-cuerpo">
        {aviso && <div className="wa-aviso ok">{aviso}</div>}
        {error && <div className="wa-aviso">{error}</div>}
        {creando ? (
          <form className="wa-form" onSubmit={crear}>
            <label className="wa-campo">
              <span>Nombre (solo para identificarla)</span>
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="ej. saludo inicial" required />
            </label>
            <label className="wa-campo">
              <span>Tipo</span>
              <select value={categoria} onChange={(e) => setCategoria(e.target.value as 'MARKETING' | 'UTILITY')}>
                <option value="MARKETING">Promoción o saludo (marketing)</option>
                <option value="UTILITY">Aviso de pedido, entrega o pago (utilidad)</option>
              </select>
            </label>
            <label className="wa-campo">
              <span>Texto. Usa {'{{1}}'}, {'{{2}}'}… donde va un dato que cambia (nombre, fecha, total)</span>
              <textarea rows={5} value={cuerpo} onChange={(e) => setCuerpo(e.target.value)} maxLength={1024} required />
            </label>
            {Array.from({ length: variables }, (_, i) => (
              <label key={i} className="wa-campo">
                <span>Ejemplo para {`{{${i + 1}}}`} (Meta lo pide para revisarla)</span>
                <input
                  value={ejemplos[i] ?? ''}
                  onChange={(e) =>
                    setEjemplos((ej) => {
                      const nuevo = [...ej];
                      nuevo[i] = e.target.value;
                      return nuevo;
                    })
                  }
                  required
                />
              </label>
            ))}
            <p className="wa-nota">
              Meta revisa que no sea engañosa ni spam. El texto no puede empezar ni terminar con un dato {'{{1}}'}.
            </p>
            <div className="wa-acciones">
              <button type="button" className="wa-boton-claro" onClick={() => setCreando(false)} disabled={ocupado}>
                Cancelar
              </button>
              <button type="submit" className="wa-boton-verde" disabled={ocupado}>
                {ocupado ? 'Mandando...' : 'Mandar a revisión'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <button className="wa-boton-verde" onClick={() => setCreando(true)}>
              + Nueva plantilla
            </button>
            {plantillas === null ? (
              <p className="wa-vacio">Cargando...</p>
            ) : plantillas.length === 0 ? (
              <p className="wa-vacio">Todavía no hay plantillas.</p>
            ) : (
              <div className="wa-modal-lista">
                {plantillas.map((p) => {
                  const e = ESTADOS[p.estado] ?? { texto: p.estado, clase: 'espera' };
                  return (
                    <div key={`${p.nombre}-${p.idioma}`} className="wa-plantilla fija">
                      <span className="wa-plantilla-fila">
                        <strong>{p.nombre.replace(/_/g, ' ')}</strong>
                        <span className={`wa-estado ${e.clase}`}>{e.texto}</span>
                      </span>
                      <span>{p.cuerpo}</span>
                      <small>
                        {p.categoria === 'UTILITY' ? 'Utilidad' : p.categoria === 'MARKETING' ? 'Marketing' : p.categoria} · {p.idioma}
                        {p.motivoRechazo ? ` · Motivo: ${p.motivoRechazo}` : ''}
                      </small>
                    </div>
                  );
                })}
              </div>
            )}
            <button className="wa-boton-claro" onClick={cargar}>
              Actualizar estados
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
