// Calendario de los campos de fecha: en Safari (Mac/iPad) se queda abierto
// despues de elegir un dia y habia que dar click afuera para cerrarlo.
// Un solo listener para todos los <input type="date"> de la app: al elegir
// un dia con mouse o dedo, el campo pierde el foco y el calendario se cierra.
// Si la fecha se esta escribiendo con el teclado no se cierra, para no
// cortar a la mitad (cada parte completa del dia/mes/anio dispara "change").

const TECLADO_RECIENTE_MS = 1500;

export function debeCerrarCalendario(ultimaTeclaMs: number | undefined, ahoraMs: number): boolean {
  return ultimaTeclaMs === undefined || ahoraMs - ultimaTeclaMs > TECLADO_RECIENTE_MS;
}

function esCampoFecha(el: EventTarget | null): el is HTMLInputElement {
  return el instanceof HTMLInputElement && el.type === 'date';
}

export function iniciarCierreDeCalendario(doc: Document = document) {
  const ultimaTecla = new WeakMap<HTMLInputElement, number>();

  doc.addEventListener(
    'keydown',
    (e) => {
      if (esCampoFecha(e.target)) ultimaTecla.set(e.target, Date.now());
    },
    true
  );

  doc.addEventListener(
    'change',
    (e) => {
      const campo = e.target;
      if (!esCampoFecha(campo)) return;
      if (!debeCerrarCalendario(ultimaTecla.get(campo), Date.now())) return;
      // Despues de que React procese el cambio.
      setTimeout(() => campo.blur(), 0);
    },
    true
  );
}
