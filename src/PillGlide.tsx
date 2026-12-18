import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

export interface OpcionPillGlide<T extends string | number | boolean> {
  valor: T;
  etiqueta: ReactNode;
  title?: string;
}

interface Props<T extends string | number | boolean> {
  opciones: OpcionPillGlide<T>[];
  valor: T;
  onChange: (v: T) => void;
  variante?: 'pastilla' | 'subrayado';
  ancho?: 'auto' | 'completo';
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}

interface Medida {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Control segmentado con efecto "tap pill glide": la pastilla (o subrayado)
 * activa se desliza desde la opción anterior hasta la nueva.
 */
export default function PillGlide<T extends string | number | boolean>({
  opciones,
  valor,
  onChange,
  variante = 'pastilla',
  ancho = 'auto',
  className,
  style,
  ariaLabel,
}: Props<T>) {
  const contenedorRef = useRef<HTMLDivElement>(null);
  const botonesRef = useRef<Map<number, HTMLButtonElement>>(new Map());
  const [medida, setMedida] = useState<Medida | null>(null);
  const [animar, setAnimar] = useState(false);

  const indiceActivo = opciones.findIndex((o) => o.valor === valor);

  const medir = () => {
    const btn = botonesRef.current.get(indiceActivo);
    if (!btn) {
      setMedida(null);
      return;
    }
    const nueva = { x: btn.offsetLeft, y: btn.offsetTop, w: btn.offsetWidth, h: btn.offsetHeight };
    setMedida((m) => (m && m.x === nueva.x && m.y === nueva.y && m.w === nueva.w && m.h === nueva.h ? m : nueva));
  };

  useLayoutEffect(() => {
    medir();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor, opciones]);

  // Activa la transición después del primer pintado para no deslizar desde 0 al montar.
  useEffect(() => {
    const id = requestAnimationFrame(() => setAnimar(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const el = contenedorRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => medir());
    obs.observe(el);
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indiceActivo]);

  const clases = ['pill-glide', `pill-glide--${variante}`, ancho === 'completo' ? 'pill-glide--completo' : '', className ?? '']
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={contenedorRef} className={clases} style={style} role="radiogroup" aria-label={ariaLabel}>
      {medida && (
        <span
          aria-hidden="true"
          className={`pill-glide-indicador${animar ? ' pill-glide-indicador--anima' : ''}`}
          style={{ transform: `translate(${medida.x}px, ${medida.y}px)`, width: medida.w, height: medida.h }}
        />
      )}
      {opciones.map((o, i) => {
        const activo = i === indiceActivo;
        return (
          <button
            key={String(o.valor)}
            ref={(el) => {
              if (el) botonesRef.current.set(i, el);
              else botonesRef.current.delete(i);
            }}
            type="button"
            role="radio"
            aria-checked={activo}
            title={o.title}
            className={`pill-glide-opcion${activo ? ' activa' : ''}`}
            onClick={() => onChange(o.valor)}
          >
            {o.etiqueta}
          </button>
        );
      })}
    </div>
  );
}
