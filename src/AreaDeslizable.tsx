import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useFijarFondo } from './fijarFondo';

const ALTO_MINIMO = 40;

/**
 * Contenido que se desliza hacia abajo con una barra vertical siempre
 * visible a la derecha, que se puede arrastrar. Es propia y no la nativa
 * porque en iPhone la nativa se esconde sola y no se puede estilizar.
 * Si todo cabe, la barra no aparece. El contenedor debe limitar la altura
 * (ver .modal-deslizable en index.css). Mientras este abierta, la pagina de
 * atras queda fija.
 */
export function AreaDeslizable({ children }: { children: ReactNode }) {
  useFijarFondo();
  const areaRef = useRef<HTMLDivElement>(null);
  const contenidoRef = useRef<HTMLDivElement>(null);
  const carrilRef = useRef<HTMLDivElement>(null);
  const arrastre = useRef<{ y: number; scroll: number } | null>(null);
  const [barra, setBarra] = useState<{ alto: number; arriba: number } | null>(null);

  function medir() {
    const area = areaRef.current;
    if (!area) return;
    const recorrido = area.scrollHeight - area.clientHeight;
    if (recorrido <= 1) {
      setBarra(null);
      return;
    }
    const alto = Math.max(ALTO_MINIMO, (area.clientHeight * area.clientHeight) / area.scrollHeight);
    // El rebote de iPhone da valores fuera de rango.
    const avance = Math.min(1, Math.max(0, area.scrollTop / recorrido));
    setBarra({ alto, arriba: avance * (area.clientHeight - alto) });
  }

  useEffect(() => {
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(areaRef.current!);
    observador.observe(contenidoRef.current!);
    return () => observador.disconnect();
  }, []);

  function empezar(e: React.PointerEvent<HTMLDivElement>) {
    const area = areaRef.current;
    const carril = carrilRef.current;
    if (!area || !carril || !barra) return;
    e.preventDefault();
    const y = e.clientY - carril.getBoundingClientRect().top;
    // Tocar el carril fuera de la barra lleva hasta ahi.
    if (y < barra.arriba || y > barra.arriba + barra.alto) {
      area.scrollTop = ((y - barra.alto / 2) / (area.clientHeight - barra.alto)) * (area.scrollHeight - area.clientHeight);
    }
    arrastre.current = { y: e.clientY, scroll: area.scrollTop };
    carril.setPointerCapture(e.pointerId);
  }

  function arrastrar(e: React.PointerEvent<HTMLDivElement>) {
    const area = areaRef.current;
    if (!area || !barra || !arrastre.current) return;
    const porPixel = (area.scrollHeight - area.clientHeight) / (area.clientHeight - barra.alto);
    area.scrollTop = arrastre.current.scroll + (e.clientY - arrastre.current.y) * porPixel;
  }

  function soltar() {
    arrastre.current = null;
  }

  return (
    <div className="area-deslizable">
      <div ref={areaRef} className="area-deslizable-contenido" onScroll={medir}>
        <div ref={contenidoRef}>{children}</div>
      </div>
      {barra && (
        <div
          ref={carrilRef}
          className="area-deslizable-carril"
          aria-hidden="true"
          onPointerDown={empezar}
          onPointerMove={arrastrar}
          onPointerUp={soltar}
          onPointerCancel={soltar}
        >
          <div className="area-deslizable-barra" style={{ height: barra.alto, transform: `translateY(${barra.arriba}px)` }} />
        </div>
      )}
    </div>
  );
}
