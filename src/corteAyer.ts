// Decide si la pantalla de corte debe ofrecer primero completar el corte de
// ayer (guardado sin banco) en vez de abrir un corte nuevo de hoy.
export interface CorteAyerMinimo {
  id: string;
  saldoBancoContado?: number | null;
}

export function debeCompletarCorteDeAyer(datos: {
  corteAyer: CorteAyerMinimo | null | undefined;
  corteHoy: unknown | null | undefined;
}): boolean {
  const { corteAyer, corteHoy } = datos;
  if (!corteAyer) return false;
  if (corteHoy) return false;
  return corteAyer.saldoBancoContado == null;
}
