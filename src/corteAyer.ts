// Decide si la pantalla de corte debe ofrecer primero completar el ultimo
// corte (guardado sin banco) en vez de abrir uno nuevo de hoy. Es el ultimo
// corte, no el de ayer: si se saltaron dias tambien tiene que avisar.
export interface CorteAnteriorMinimo {
  id: string;
  fecha: string;
  bancoPendiente: boolean;
}

export function cortePorCompletar(datos: {
  corteAnterior?: CorteAnteriorMinimo | null;
  corteExistente: unknown | null | undefined;
}): CorteAnteriorMinimo | null {
  if (datos.corteExistente) return null;
  return datos.corteAnterior?.bancoPendiente ? datos.corteAnterior : null;
}
