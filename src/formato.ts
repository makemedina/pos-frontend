import { diaISO, diaSemanaDeISO, partesEnZona, zonaHoraria } from './zonaHoraria';

const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// Un texto 'YYYY-MM-DD' es un dia de calendario (no un instante): se muestra
// como ese mismo dia sin convertirlo de zona.
const SOLO_DIA = /^\d{4}-\d{2}-\d{2}$/;
const esSoloDia = (f: unknown): f is string => typeof f === 'string' && SOLO_DIA.test(f);

// Nombre del dia de la semana en español (ej. "domingo"), para mostrar
// junto a cualquier fecha en toda la app. Se calcula en la zona horaria de
// la sucursal, no en la del dispositivo.
export function nombreDia(fecha: string | Date): string {
  if (esSoloDia(fecha)) return DIAS_SEMANA[diaSemanaDeISO(fecha)];
  return DIAS_SEMANA[partesEnZona(fecha).diaSemana];
}

// Fecha como la muestra es-MX ("6/9/2026"), en la zona de la sucursal.
function fechaCorta(fecha: string | Date): string {
  const [anio, mes, dia] = diaISO(fecha).split('-').map(Number);
  return `${dia}/${mes}/${anio}`;
}

// Igual que `new Date(fecha).toLocaleDateString()`, pero le antepone el
// nombre del dia de la semana (ej. "domingo, 6/9/2026") -- se usa en vez
// de llamar toLocaleDateString() directamente en cualquier pantalla que
// muestre una fecha, para que siempre se vea a que dia corresponde.
// Usa la zona de la sucursal; un texto 'YYYY-MM-DD' se muestra como ese dia.
export function formatoFecha(fecha: string | Date): string {
  return `${nombreDia(fecha)}, ${fechaCorta(fecha)}`;
}

// Para fechas que representan un DIA (como el dia de un corte), no un
// momento: toma el YYYY-MM-DD del ISO UTC y muestra ese dia tal cual, sin
// convertirlo a ninguna zona.
export function formatoDia(fecha: string | Date): string {
  const iso = typeof fecha === 'string' ? fecha : fecha.toISOString();
  return formatoFecha(iso.slice(0, 10));
}

// Igual que formatoFecha, pero con hora (equivalente a .toLocaleString()),
// en la zona de la sucursal.
export function formatoFechaHora(fecha: string | Date): string {
  const d = new Date(fecha);
  return `${nombreDia(d)}, ${d.toLocaleString('es-MX', { timeZone: zonaHoraria() })}`;
}

// Muestra un dia con el formato de Intl que se pida (ej. { weekday: 'long',
// day: 'numeric', month: 'long' } -> "viernes, 18 de diciembre"). Un instante
// se pasa primero al dia que es en la zona de la sucursal; un texto
// 'YYYY-MM-DD' se muestra como ese dia. Reemplaza a toLocaleDateString.
export function formatearDia(fecha: string | Date | number, opciones: Intl.DateTimeFormatOptions): string {
  const [anio, mes, dia] = diaISO(fecha).split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia, 12)).toLocaleDateString('es-MX', { ...opciones, timeZone: 'UTC' });
}

// Solo la hora (ej. "1:36:03 p.m."), en la zona de la sucursal.
export function formatoHora(fecha: string | Date | number): string {
  return new Date(fecha).toLocaleTimeString('es-MX', { timeZone: zonaHoraria() });
}

// "hace X días" en base a la diferencia de dias de calendario contra hoy
// (no horas transcurridas), para que algo guardado ayer a las 11pm diga
// "hace 1 día" aunque hayan pasado pocas horas. "hoy" / "ayer" para los
// casos mas comunes, y "hace X días" en general.
export function haceDias(fecha: string | Date): string {
  const aMs = (iso: string) => {
    const [a, m, d] = iso.split('-').map(Number);
    return Date.UTC(a, m - 1, d);
  };
  const dias = Math.round((aMs(diaISO(new Date())) - aMs(diaISO(fecha))) / 86400000);
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'hace 1 día';
  return `hace ${dias} días`;
}

// Formatea cualquier numero como moneda con comas de miles y 2 decimales
// (ej. 99987.94 -> "$99,987.94"). Se usa en TODAS las pantallas que
// muestran un monto, para que nunca se vea "99987.94" sin comas.
// Acepta undefined/null (por ejemplo cuando el dato todavia no existe) y
// simplemente muestra $0.00 en ese caso, en vez de romper.
export function formatoMoneda(valor: number | null | undefined): string {
  const numero = typeof valor === 'number' && Number.isFinite(valor) ? valor : 0;
  const signo = numero < 0 ? '-' : '';
  return `${signo}$${Math.abs(numero).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Redondea una cantidad de kg a 2 decimales (Math.round(n*100)/100).
// Se usa al capturar (botones +/-, lo que se manda al servidor) para no
// acumular basura de punto flotante (0.1 + 0.2 = 0.30000000000000004).
export function redondearKg(n: number): number {
  const numero = Number.isFinite(n) ? n : 0;
  const r = Math.round(numero * 100) / 100;
  return r === 0 ? 0 : r; // evita -0
}

// Formatea una cantidad en kg con maximo 2 decimales, sin ceros de mas al
// final (3 -> "3", 3.5 -> "3.5", 3.456 -> "3.46"). Los kilos se trabajan a
// 2 decimales por decision del dueno (2026-12-17). Antes eran 3 decimales y
// el backend suma lotes con numeros de punto flotante, por lo que salian
// cosas como 106.44999999999999 kg; al redondear a 2 decimales eso se ve
// como 106.45. Si el resultado es 0 devuelve "0" (nunca "-0").
export function formatoKg(cantidad: number | null | undefined): string {
  const numero = typeof cantidad === 'number' && Number.isFinite(cantidad) ? cantidad : 0;
  return redondearKg(numero).toString();
}

// La base guarda gramos (3 decimales), asi que un lote puede quedar con una
// fraccion menor a 0.01 kg que a 2 decimales se veria como "0 kg" (o como
// 0.01, que es mas de lo que hay) aunque siga contando como stock.
const aGramos = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 1000);

export function esFraccionKg(cantidad: number): boolean {
  const gramos = aGramos(cantidad);
  return gramos > 0 && gramos < 10;
}

// Igual que formatoKg, pero una fraccion se muestra con sus gramos
// (0.004 -> "0.004") en vez de "0". Para existencias y movimientos.
export function formatoKgStock(cantidad: number | null | undefined): string {
  const numero = typeof cantidad === 'number' ? cantidad : 0;
  return esFraccionKg(Math.abs(numero)) ? String(aGramos(numero) / 1000) : formatoKg(numero);
}

// Cantidad que se manda al servidor en un ajuste de inventario. Al dar de
// baja todo lo que se ve del lote (12.34 de 12.344) se manda lo exacto, para
// no dejar una fraccion; y una fraccion capturada no se redondea a 0.
export function cantidadDeAjuste(cantidad: number, disponible: number, esSalida: boolean): number {
  if (aGramos(cantidad) <= 0) return 0;
  if (esSalida && redondearKg(cantidad) > 0 && redondearKg(cantidad) === redondearKg(disponible)) return disponible;
  return esFraccionKg(cantidad) ? aGramos(cantidad) / 1000 : redondearKg(cantidad);
}

// El backend guarda "saldo_favor" tal cual (es el valor que espera la
// logica de pagos) -- esto solo lo traduce a texto legible dondequiera
// que se muestre un metodo de pago en pantalla o en un recibo.
const ETIQUETAS_METODO_PAGO: Record<string, string> = {
  saldo_favor: 'saldo a favor',
  tarjeta_credito: 'tarjeta de crédito',
};

export function etiquetaMetodoPago(metodoPago: string): string {
  return ETIQUETAS_METODO_PAGO[metodoPago] ?? metodoPago;
}

// Junta calle, colonia, ciudad, estado y codigo postal en una sola linea
// para mostrarla o mandarla a Google Maps -- omite las partes vacias en
// vez de dejar comas sueltas (ej. si solo hay calle y ciudad, no se ve
// "Calle 123, , Culiacan, , ").
export function formatoDireccion(partes: {
  calle?: string | null;
  colonia?: string | null;
  ciudad?: string | null;
  estado?: string | null;
  codigoPostal?: string | null;
}): string {
  return [partes.calle, partes.colonia, partes.ciudad, partes.estado, partes.codigoPostal]
    .filter((p) => p && p.trim())
    .join(', ');
}

// Telefono del cliente: tiene que ser un celular de 10 digitos (se aceptan
// espacios, guiones y el 52/521 de lada). Es con lo que Meta empareja cada
// venta con quien vio el anuncio -- el servidor aplica la misma regla.
export function telefonoValido(telefono: string): boolean {
  const d = telefono.replace(/\D/g, '');
  return d.length === 10 || (d.length === 12 && d.startsWith('52')) || (d.length === 13 && d.startsWith('521'));
}

export const MENSAJE_TELEFONO_INVALIDO =
  'El teléfono debe tener 10 dígitos (el número de WhatsApp del cliente, ej. 667 159 1730).';
