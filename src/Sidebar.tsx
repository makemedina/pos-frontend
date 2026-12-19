import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icono, type NombreIcono } from './iconos';
import './sidebar.css';

/** Debe coincidir con el @media de sidebar.css */
const CONSULTA_MOVIL = '(max-width: 899px)';

/* ───────────── Tipos de configuración ───────────── */

export interface SubitemSidebar {
  id: string;
  etiqueta: string;
}

export interface ItemSidebar {
  id: string;
  etiqueta: string;
  icono: NombreIcono;
  /** Número en la pastilla. En modo colapsado se muestra como un punto. */
  badge?: number;
  /** Si tiene subítems, el ítem abre/cierra un submenú en lugar de navegar. */
  subitems?: SubitemSidebar[];
}

export interface AccionSidebar {
  id: string;
  etiqueta: string;
  icono: NombreIcono;
  onClick: () => void;
  /** Se pinta con el color de acento. */
  destacada?: boolean;
}

export interface SidebarProps {
  items: ItemSidebar[];
  /** id del ítem o subítem activo (por ejemplo, derivado de la ruta actual). */
  activoId: string;
  onSeleccionar: (id: string) => void;

  app: { nombre: string; subtitulo?: string; logo?: ReactNode };
  usuario?: {
    nombre: string;
    detalle?: string;
    iniciales: string;
    enLinea?: boolean;
    onMenu?: () => void;
  };
  plan?: {
    titulo: string;
    /** 0–100 */
    porcentaje: number;
    textoBoton?: string;
    onClick: () => void;
  };
  acciones?: AccionSidebar[];

  onBuscar?: (texto: string) => void;
  placeholderBusqueda?: string;

  /** Escritorio. Opcional: si lo pasas, el colapsado lo controlas tú. */
  colapsado?: boolean;
  onCambiarColapsado?: (colapsado: boolean) => void;

  /** Celular. Opcional: si lo pasas, la apertura del cajón la controlas tú. */
  movilAbierto?: boolean;
  onCambiarMovilAbierto?: (abierto: boolean) => void;
  /** Cerrar el cajón al elegir un ítem (por defecto: sí). */
  cerrarAlSeleccionar?: boolean;

  className?: string;
}

const ES_MAC =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

/* ───────────── Hooks auxiliares ───────────── */

export function useEsMovil(consulta = CONSULTA_MOVIL) {
  const [coincide, setCoincide] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(consulta).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(consulta);
    const alCambiar = () => setCoincide(mq.matches);
    alCambiar();
    mq.addEventListener('change', alCambiar);
    return () => mq.removeEventListener('change', alCambiar);
  }, [consulta]);
  return coincide;
}

/* ───────────── Botón de menú (para tu header en celular) ───────────── */

export function BotonMenuSidebar({
  onClick,
  abierto,
  className,
}: {
  onClick: () => void;
  abierto?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={['sb-boton-menu', className].filter(Boolean).join(' ')}
      onClick={onClick}
      aria-label="Abrir menú"
      aria-expanded={abierto}
    >
      <Icono nombre="menu" size={22} />
    </button>
  );
}

/* ───────────── Componente ───────────── */

export function Sidebar({
  items,
  activoId,
  onSeleccionar,
  app,
  usuario,
  plan,
  acciones = [],
  onBuscar,
  placeholderBusqueda = 'Buscar…',
  colapsado: colapsadoProp,
  onCambiarColapsado,
  movilAbierto: movilAbiertoProp,
  onCambiarMovilAbierto,
  cerrarAlSeleccionar = true,
  className,
}: SidebarProps) {
  const esMovil = useEsMovil();

  /* Colapsado (escritorio) */
  const [colapsadoInterno, setColapsadoInterno] = useState(false);
  const colapsado = !esMovil && (colapsadoProp ?? colapsadoInterno);
  const cambiarColapsado = (valor: boolean) => {
    if (colapsadoProp === undefined) setColapsadoInterno(valor);
    onCambiarColapsado?.(valor);
  };

  /* Cajón (celular) */
  const [abiertoInterno, setAbiertoInterno] = useState(false);
  const abierto = esMovil && (movilAbiertoProp ?? abiertoInterno);
  const cambiarAbierto = (valor: boolean) => {
    if (movilAbiertoProp === undefined) setAbiertoInterno(valor);
    onCambiarMovilAbierto?.(valor);
  };

  const seleccionar = (id: string) => {
    onSeleccionar(id);
    if (esMovil && cerrarAlSeleccionar) cambiarAbierto(false);
  };

  // Ítem de primer nivel que contiene al activo (para resaltarlo y para la etiqueta vertical).
  const padreActivo = useMemo(
    () =>
      items.find((i) => i.id === activoId || i.subitems?.some((s) => s.id === activoId)),
    [items, activoId],
  );

  const [abiertos, setAbiertos] = useState<Set<string>>(
    () => new Set(padreActivo?.subitems ? [padreActivo.id] : []),
  );

  // Si el activo cambia a un subítem (por ejemplo, desde la URL), abre su grupo.
  useEffect(() => {
    if (padreActivo?.subitems && padreActivo.id !== activoId) {
      setAbiertos((prev) =>
        prev.has(padreActivo.id) ? prev : new Set(prev).add(padreActivo.id),
      );
    }
  }, [padreActivo, activoId]);

  const alternarGrupo = (id: string) =>
    setAbiertos((prev) => {
      const sig = new Set(prev);
      if (sig.has(id)) sig.delete(id);
      else sig.add(id);
      return sig;
    });

  const clicItem = (item: ItemSidebar) => {
    if (!item.subitems?.length) {
      seleccionar(item.id);
      return;
    }
    if (colapsado) {
      cambiarColapsado(false);
      setAbiertos((prev) => new Set(prev).add(item.id));
    } else {
      alternarGrupo(item.id);
    }
  };

  /* Búsqueda + atajo ⌘K / Ctrl K */
  const inputRef = useRef<HTMLInputElement>(null);
  const [texto, setTexto] = useState('');

  const enfocarBusqueda = () => {
    const hayQueEsperar = colapsado || (esMovil && !abierto);
    if (colapsado) cambiarColapsado(false);
    if (esMovil && !abierto) cambiarAbierto(true);
    window.setTimeout(() => inputRef.current?.focus(), hayQueEsperar ? 300 : 0);
  };

  useEffect(() => {
    const alPresionar = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        enfocarBusqueda();
      }
    };
    window.addEventListener('keydown', alPresionar);
    return () => window.removeEventListener('keydown', alPresionar);
  });

  /* ───────── Comportamiento del cajón en celular ───────── */

  const asideRef = useRef<HTMLElement>(null);
  const fondoRef = useRef<HTMLDivElement>(null);

  // Cerrado en celular: fuera del orden de tabulación y de los lectores de pantalla.
  useEffect(() => {
    asideRef.current?.toggleAttribute('inert', esMovil && !abierto);
  }, [esMovil, abierto]);

  // Abierto: bloquear el scroll de la página, Escape para cerrar, foco atrapado dentro.
  useEffect(() => {
    if (!abierto) return;
    const aside = asideRef.current;
    const focoPrevio = document.activeElement as HTMLElement | null;
    const overflowPrevio = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    aside?.focus({ preventScroll: true });

    const alPresionar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cambiarAbierto(false);
        return;
      }
      if (e.key !== 'Tab' || !aside) return;
      const enfocables = Array.from(
        aside.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
      if (!enfocables.length) return;
      const primero = enfocables[0];
      const ultimo = enfocables[enfocables.length - 1];
      if (e.shiftKey && (document.activeElement === primero || document.activeElement === aside)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    };
    document.addEventListener('keydown', alPresionar);
    return () => {
      document.removeEventListener('keydown', alPresionar);
      document.documentElement.style.overflow = overflowPrevio;
      focoPrevio?.focus?.({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);

  // Gestos: deslizar desde el borde izquierdo para abrir, hacia la izquierda para cerrar.
  const estadoRef = useRef({ esMovil, abierto, cambiarAbierto });
  estadoRef.current = { esMovil, abierto, cambiarAbierto };

  useEffect(() => {
    const BORDE = 24; // px desde el borde izquierdo donde empieza el gesto de abrir
    const UMBRAL = 8; // px antes de decidir si el gesto es horizontal o vertical

    let candidato = false;
    let arrastrando = false;
    let abriendo = false;
    let x0 = 0;
    let y0 = 0;
    let ancho = 0;
    let pos = 0;
    let ultimaX = 0;
    let ultimoT = 0;
    let velocidad = 0;

    const aplicar = (p: number) => {
      pos = Math.min(0, Math.max(-ancho, p));
      if (asideRef.current) asideRef.current.style.transform = `translateX(${pos}px)`;
      if (fondoRef.current) fondoRef.current.style.opacity = String(1 + pos / ancho);
    };

    const limpiar = () => {
      asideRef.current?.removeAttribute('data-arrastrando');
      fondoRef.current?.removeAttribute('data-arrastrando');
      if (asideRef.current) asideRef.current.style.transform = '';
      if (fondoRef.current) fondoRef.current.style.opacity = '';
    };

    const alTocar = (e: TouchEvent) => {
      const { esMovil, abierto } = estadoRef.current;
      const aside = asideRef.current;
      if (!esMovil || !aside || e.touches.length !== 1) return;
      const t = e.touches[0];
      const objetivo = e.target as Node;
      const enCajon = aside.contains(objetivo) || fondoRef.current?.contains(objetivo);

      if (!abierto && t.clientX <= BORDE) abriendo = true;
      else if (abierto && enCajon) abriendo = false;
      else return;

      candidato = true;
      arrastrando = false;
      x0 = ultimaX = t.clientX;
      y0 = t.clientY;
      ultimoT = e.timeStamp;
      velocidad = 0;
      ancho = aside.getBoundingClientRect().right + 16;
    };

    const alMover = (e: TouchEvent) => {
      if (!candidato) return;
      const t = e.touches[0];
      const dx = t.clientX - x0;
      const dy = t.clientY - y0;

      if (!arrastrando) {
        if (Math.abs(dx) < UMBRAL && Math.abs(dy) < UMBRAL) return;
        // Vertical, o en la dirección equivocada: es scroll, no un gesto del cajón.
        if (Math.abs(dy) > Math.abs(dx) || (abriendo ? dx < 0 : dx > 0)) {
          candidato = false;
          return;
        }
        arrastrando = true;
        asideRef.current?.setAttribute('data-arrastrando', '');
        fondoRef.current?.setAttribute('data-arrastrando', '');
      }

      e.preventDefault();
      const dt = Math.max(1, e.timeStamp - ultimoT);
      velocidad = (t.clientX - ultimaX) / dt;
      ultimaX = t.clientX;
      ultimoT = e.timeStamp;
      aplicar(abriendo ? -ancho + dx : dx);
    };

    const alSoltar = () => {
      if (!candidato) return;
      candidato = false;
      if (!arrastrando) return;
      arrastrando = false;

      const rapido = Math.abs(velocidad) > 0.4;
      const quedaAbierto = rapido ? velocidad > 0 : pos > -ancho / 2;
      // Un frame para que la transición CSS arranque desde donde quedó el dedo.
      requestAnimationFrame(() => {
        limpiar();
        if (quedaAbierto !== estadoRef.current.abierto) {
          estadoRef.current.cambiarAbierto(quedaAbierto);
        }
      });
    };

    document.addEventListener('touchstart', alTocar, { passive: true });
    document.addEventListener('touchmove', alMover, { passive: false });
    document.addEventListener('touchend', alSoltar);
    document.addEventListener('touchcancel', alSoltar);
    return () => {
      document.removeEventListener('touchstart', alTocar);
      document.removeEventListener('touchmove', alMover);
      document.removeEventListener('touchend', alSoltar);
      document.removeEventListener('touchcancel', alSoltar);
      limpiar();
    };
  }, []);

  /* ───────── Render ───────── */

  const clases = ['sb', className].filter(Boolean).join(' ');
  const textosOcultos = colapsado;

  return (
    <>
      <div
        ref={fondoRef}
        className="sb-fondo"
        data-visible={abierto || undefined}
        onClick={() => cambiarAbierto(false)}
        aria-hidden
      />

      <aside
        ref={asideRef}
        className={clases}
        data-colapsado={colapsado || undefined}
        data-movil-abierto={abierto || undefined}
        role={esMovil ? 'dialog' : undefined}
        aria-modal={esMovil ? true : undefined}
        aria-label={esMovil ? 'Menú' : undefined}
        tabIndex={esMovil ? -1 : undefined}
      >
        <div className="sb-principal">
          {/* Header */}
          <header className="sb-header">
            <div className="sb-logo" aria-hidden>
              {app.logo ?? app.nombre.charAt(0).toUpperCase()}
            </div>
            <div className="sb-marca sb-ocultable">
              <strong>{app.nombre}</strong>
              {app.subtitulo && <span>{app.subtitulo}</span>}
            </div>
            <button
              type="button"
              className="sb-btn-colapsar"
              onClick={() => (esMovil ? cambiarAbierto(false) : cambiarColapsado(!colapsado))}
              aria-label={esMovil ? 'Cerrar menú' : colapsado ? 'Expandir menú' : 'Colapsar menú'}
              aria-expanded={esMovil ? undefined : !colapsado}
            >
              <Icono nombre="chevron-izquierda" size={16} />
            </button>
          </header>

          {/* Buscador */}
          <div className="sb-buscar">
            <button
              type="button"
              className="sb-buscar-icono"
              onClick={enfocarBusqueda}
              aria-label="Buscar"
              title={colapsado ? 'Buscar' : undefined}
            >
              <Icono nombre="buscar" size={18} />
            </button>
            <input
              ref={inputRef}
              className="sb-ocultable"
              type="search"
              placeholder={placeholderBusqueda}
              value={texto}
              tabIndex={textosOcultos ? -1 : 0}
              onChange={(e) => {
                setTexto(e.target.value);
                onBuscar?.(e.target.value);
              }}
            />
            {!esMovil && <kbd className="sb-ocultable">{ES_MAC ? '⌘K' : 'Ctrl K'}</kbd>}
          </div>

          {/* Navegación */}
          <nav className="sb-nav" aria-label="Principal">
            <ul>
              {items.map((item) => {
                const tieneSub = !!item.subitems?.length;
                const abiertoGrupo = tieneSub && !colapsado && abiertos.has(item.id);
                const activo = item.id === padreActivo?.id;

                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={'sb-item' + (activo ? ' es-activo' : '')}
                      aria-current={item.id === activoId ? 'page' : undefined}
                      aria-expanded={tieneSub ? abiertoGrupo : undefined}
                      title={colapsado ? item.etiqueta : undefined}
                      onClick={() => clicItem(item)}
                    >
                      <span className="sb-item-icono">
                        <Icono nombre={item.icono} size={20} />
                        {!!item.badge && <span className="sb-punto" aria-hidden />}
                      </span>
                      <span className="sb-item-texto sb-ocultable">{item.etiqueta}</span>
                      {!!item.badge && (
                        <span className="sb-badge sb-ocultable">
                          {item.badge > 99 ? '99+' : item.badge}
                        </span>
                      )}
                      {tieneSub && (
                        <span
                          className="sb-chevron sb-ocultable"
                          data-abierto={abiertoGrupo || undefined}
                        >
                          <Icono nombre="chevron-abajo" size={16} />
                        </span>
                      )}
                    </button>

                    {tieneSub && (
                      <div className="sb-sub" data-abierto={abiertoGrupo || undefined}>
                        <ul>
                          {item.subitems!.map((s) => (
                            <li key={s.id}>
                              <button
                                type="button"
                                className={
                                  'sb-subitem' + (s.id === activoId ? ' es-activo' : '')
                                }
                                aria-current={s.id === activoId ? 'page' : undefined}
                                tabIndex={abiertoGrupo ? 0 : -1}
                                onClick={() => seleccionar(s.id)}
                              >
                                {s.etiqueta}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* Pie */}
          <div className="sb-pie">
            {plan && (
              <div className="sb-plan">
                <button
                  type="button"
                  className="sb-plan-icono"
                  onClick={plan.onClick}
                  aria-label={`${plan.titulo}: ${plan.porcentaje}% usado`}
                  title={colapsado ? `${plan.titulo} · ${plan.porcentaje}%` : undefined}
                >
                  <Anillo porcentaje={plan.porcentaje} />
                  <Icono nombre="corona" size={16} />
                </button>
                <div className="sb-plan-texto sb-ocultable">
                  <strong>{plan.titulo}</strong>
                  <span>{plan.porcentaje}% usado</span>
                </div>
                <button
                  type="button"
                  className="sb-plan-btn sb-ocultable"
                  onClick={plan.onClick}
                  tabIndex={textosOcultos ? -1 : 0}
                >
                  {plan.textoBoton ?? 'Mejorar'}
                </button>
              </div>
            )}

            {usuario && (
              <div className="sb-usuario">
                <span className="sb-avatar" title={colapsado ? usuario.nombre : undefined}>
                  {usuario.iniciales}
                  {usuario.enLinea && <span className="sb-en-linea" aria-label="En línea" />}
                </span>
                <div className="sb-usuario-texto sb-ocultable">
                  <strong>{usuario.nombre}</strong>
                  {usuario.detalle && <span>{usuario.detalle}</span>}
                </div>
                {usuario.onMenu && (
                  <button
                    type="button"
                    className="sb-usuario-menu sb-ocultable"
                    onClick={usuario.onMenu}
                    aria-label="Opciones de usuario"
                    tabIndex={textosOcultos ? -1 : 0}
                  >
                    <Icono nombre="mas-opciones" size={18} />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Panel derecho: acciones + nombre de la sección en vertical */}
        <div className="sb-panel" aria-hidden={colapsado || undefined}>
          <div className="sb-acciones">
            {acciones.map((a) => (
              <button
                key={a.id}
                type="button"
                className={'sb-accion' + (a.destacada ? ' es-destacada' : '')}
                onClick={a.onClick}
                aria-label={a.etiqueta}
                title={a.etiqueta}
                tabIndex={colapsado ? -1 : 0}
              >
                <Icono nombre={a.icono} size={18} />
              </button>
            ))}
          </div>
          {padreActivo && <span className="sb-panel-etiqueta">{padreActivo.etiqueta}</span>}
        </div>
      </aside>
    </>
  );
}

function Anillo({ porcentaje }: { porcentaje: number }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  const p = Math.min(100, Math.max(0, porcentaje));
  return (
    <svg className="sb-anillo" viewBox="0 0 42 42" aria-hidden>
      <circle cx="21" cy="21" r={r} className="sb-anillo-pista" />
      <circle
        cx="21"
        cy="21"
        r={r}
        className="sb-anillo-valor"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - p / 100)}
        transform="rotate(-90 21 21)"
      />
    </svg>
  );
}
