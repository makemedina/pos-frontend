import { useEffect } from 'react';

// Ventanas abiertas a la vez (Nueva compra y, encima, Agregar producto): la
// pagina de atras se suelta hasta que se cierra la ultima.
let abiertas = 0;
let soltar: (() => void) | null = null;

/** true si el dedo esta sobre algo que si se puede deslizar dentro de la ventana. */
export function puedeDeslizarse(objetivo: EventTarget | null): boolean {
  const area = (objetivo as Element | null)?.closest?.('.area-deslizable-contenido, .area-deslizable-carril');
  if (!area) return false;
  return area.classList.contains('area-deslizable-carril') || area.scrollHeight > area.clientHeight + 1;
}

function fijar(): () => void {
  const y = window.scrollY;
  const estilo = document.body.style;
  const previo = { position: estilo.position, top: estilo.top, left: estilo.left, right: estilo.right };
  // En iPhone "overflow: hidden" no detiene la pagina; sacarla del flujo si.
  Object.assign(estilo, { position: 'fixed', top: `${-y}px`, left: '0', right: '0' });

  // Tocar el encabezado, el fondo o algo que no se desliza no debe mover nada.
  const alMover = (e: TouchEvent) => {
    if (e.touches.length === 1 && e.cancelable && !puedeDeslizarse(e.target)) e.preventDefault();
  };
  document.addEventListener('touchmove', alMover, { passive: false });

  // En iPhone el teclado tapa la ventana sin achicarla: se le avisa al CSS
  // cuanto queda visible para que todo se alcance deslizando la ventana.
  const vista = window.visualViewport;
  const raiz = document.documentElement;
  const medir = () => {
    if (!vista || vista.scale > 1.01) {
      raiz.style.removeProperty('--alto-visible');
      raiz.style.removeProperty('--alto-tapado');
      return;
    }
    const tapado = Math.max(0, raiz.clientHeight - vista.offsetTop - vista.height);
    raiz.style.setProperty('--alto-visible', `${vista.height}px`);
    raiz.style.setProperty('--alto-tapado', `${tapado}px`);
  };
  const alCambiarTeclado = () => {
    medir();
    const campo = document.activeElement;
    if (campo?.closest('.area-deslizable-contenido')) {
      requestAnimationFrame(() => campo.scrollIntoView({ block: 'nearest' }));
    }
  };
  medir();
  vista?.addEventListener('resize', alCambiarTeclado);
  vista?.addEventListener('scroll', medir);

  return () => {
    document.removeEventListener('touchmove', alMover);
    vista?.removeEventListener('resize', alCambiarTeclado);
    vista?.removeEventListener('scroll', medir);
    raiz.style.removeProperty('--alto-visible');
    raiz.style.removeProperty('--alto-tapado');
    Object.assign(estilo, previo);
    window.scrollTo(0, y);
  };
}

/** Mientras el componente este en pantalla, la pagina de atras no se mueve. */
export function useFijarFondo() {
  useEffect(() => {
    if (++abiertas === 1) soltar = fijar();
    return () => {
      if (--abiertas === 0) {
        soltar?.();
        soltar = null;
      }
    };
  }, []);
}
