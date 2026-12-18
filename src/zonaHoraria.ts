// Unico lugar que sabe de zonas horarias. Cada sucursal tiene su servidor en
// su zona (Culiacan = America/Mazatlan, Tijuana = America/Tijuana) y los
// dias de calendario que guarda el servidor (un gasto del 18/12, un corte)
// son medianoche de ESA zona. Si el frontend usara la zona del dispositivo,
// una Mac en hora del Pacifico veria ese gasto como 17/12. Por eso toda la
// app muestra y calcula fechas en la zona de la sucursal, sin importar la
// zona del dispositivo.

const LLAVE_ZONA = 'pos_zona_horaria';

let zonaActual: string | undefined;

function esZonaValida(zona: string): boolean {
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: zona });
    return true;
  } catch {
    return false;
  }
}

function leerZonaGuardada(): string | undefined {
  try {
    const guardada = typeof localStorage !== 'undefined' ? localStorage.getItem(LLAVE_ZONA) : null;
    return guardada && esZonaValida(guardada) ? guardada : undefined;
  } catch {
    return undefined;
  }
}

zonaActual = leerZonaGuardada();

/**
 * Fija la zona de la sucursal (nombre IANA, ej. 'America/Mazatlan'). La guarda
 * en memoria y en localStorage para saberla al abrir la app, antes de que
 * responda el servidor y sin internet. Si falta o no es valida, no cambia nada.
 */
export function establecerZonaHoraria(zona?: string | null): void {
  if (!zona || typeof zona !== 'string' || !esZonaValida(zona)) return;
  zonaActual = zona;
  try {
    localStorage.setItem(LLAVE_ZONA, zona);
  } catch {
    // sin localStorage (modo privado, pruebas): basta con la memoria
  }
}

/** Vuelve a leer la zona guardada (se llama al arrancar la app). */
export function cargarZonaHorariaGuardada(): void {
  const guardada = leerZonaGuardada();
  if (guardada) zonaActual = guardada;
}

/** Zona de la sucursal; undefined = usar la zona del dispositivo. */
export function zonaHoraria(): string | undefined {
  return zonaActual;
}

export interface PartesFecha {
  anio: number;
  mes: number; // 1-12
  dia: number;
  diaSemana: number; // 0 = domingo
  hora: number;
  minuto: number;
  segundo: number;
}

const formateadores = new Map<string, Intl.DateTimeFormat>();

function formateadorDe(zona: string | undefined): Intl.DateTimeFormat {
  const llave = zona ?? '';
  let f = formateadores.get(llave);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      ...(zona ? { timeZone: zona } : {}),
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      weekday: 'short',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formateadores.set(llave, f);
  }
  return f;
}

const DIA_SEMANA_EN: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Anio, mes, dia, hora... de un instante, vistos en la zona dada (por defecto la de la sucursal). */
export function partesEnZona(fecha: Date | string | number, zona: string | undefined = zonaHoraria()): PartesFecha {
  const d = fecha instanceof Date ? fecha : new Date(fecha);
  const partes: Record<string, string> = {};
  for (const p of formateadorDe(zona).formatToParts(d)) partes[p.type] = p.value;
  return {
    anio: Number(partes.year),
    mes: Number(partes.month),
    dia: Number(partes.day),
    diaSemana: DIA_SEMANA_EN[partes.weekday] ?? 0,
    hora: Number(partes.hour) % 24,
    minuto: Number(partes.minute),
    segundo: Number(partes.second),
  };
}

const dos = (n: number) => String(n).padStart(2, '0');
const SOLO_DIA = /^\d{4}-\d{2}-\d{2}$/;

function armarISO(anio: number, mes: number, dia: number): string {
  return `${String(anio).padStart(4, '0')}-${dos(mes)}-${dos(dia)}`;
}

/**
 * 'YYYY-MM-DD' de un instante, visto en la zona de la sucursal (sin argumento
 * = hoy). Si ya es un texto 'YYYY-MM-DD' es un dia de calendario, no un
 * instante, y se regresa tal cual.
 */
export function diaISO(fecha?: Date | string | number, zona: string | undefined = zonaHoraria()): string {
  if (typeof fecha === 'string' && SOLO_DIA.test(fecha)) return fecha;
  const p = partesEnZona(fecha === undefined ? new Date() : fecha, zona);
  return armarISO(p.anio, p.mes, p.dia);
}

export function hoyISO(): string {
  return diaISO();
}

function desarmarISO(iso: string): [number, number, number] {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number);
  return [a, m, d];
}

function utcDeISO(iso: string): Date {
  const [a, m, d] = desarmarISO(iso);
  return new Date(Date.UTC(a, m - 1, d));
}

function isoDeUTC(d: Date): string {
  return armarISO(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** Suma (o resta, con n negativo) dias de calendario a un 'YYYY-MM-DD'. */
export function sumarDiasISO(iso: string, n: number): string {
  const d = utcDeISO(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return isoDeUTC(d);
}

/** Primer dia del mes de un 'YYYY-MM-DD'. */
export function inicioDeMesISO(iso: string): string {
  const [a, m] = desarmarISO(iso);
  return armarISO(a, m, 1);
}

/** Ultimo dia del mes de un 'YYYY-MM-DD'. */
export function finDeMesISO(iso: string): string {
  const [a, m] = desarmarISO(iso);
  return isoDeUTC(new Date(Date.UTC(a, m, 0)));
}

/** Primer dia del anio de un 'YYYY-MM-DD'. */
export function inicioDeAnioISO(iso: string): string {
  const [a] = desarmarISO(iso);
  return armarISO(a, 1, 1);
}

/** Primer dia del mes anterior al de un 'YYYY-MM-DD'. */
export function inicioDeMesAnteriorISO(iso: string): string {
  return inicioDeMesISO(sumarDiasISO(inicioDeMesISO(iso), -1));
}

/** Dia de la semana de un 'YYYY-MM-DD' (0 = domingo). */
export function diaSemanaDeISO(iso: string): number {
  return utcDeISO(iso).getUTCDay();
}
