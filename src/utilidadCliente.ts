// Lógica pura de la ficha "Utilidad por cliente".
// El servidor quita `costo*` / `utilidad*` según permisos: se decide por presencia.

export function hayCampo<T>(lista: T[], campo: (x: T) => number | undefined): boolean {
  return lista.some((x) => campo(x) !== undefined);
}

// Margen % = utilidad / vendido. Solo si hay utilidad y vendido > 0.
export function margenPorcentaje(utilidad: number | undefined, vendido: number): number | null {
  if (utilidad === undefined || !(vendido > 0)) return null;
  return (utilidad / vendido) * 100;
}
