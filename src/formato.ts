const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// Nombre del dia de la semana en español (ej. "domingo"), para mostrar
// junto a cualquier fecha en toda la app.
export function nombreDia(fecha: string | Date): string {
  return DIAS_SEMANA[new Date(fecha).getDay()];
}

// Igual que `new Date(fecha).toLocaleDateString()`, pero le antepone el
// nombre del dia de la semana (ej. "domingo, 6/9/2026") -- se usa en vez
// de llamar toLocaleDateString() directamente en cualquier pantalla que
// muestre una fecha, para que siempre se vea a que dia corresponde.
export function formatoFecha(fecha: string | Date): string {
  const d = new Date(fecha);
  return `${nombreDia(d)}, ${d.toLocaleDateString()}`;
}

// Para fechas que representan un DIA (como el dia de un corte), no un
// momento: el servidor las guarda como medianoche de su zona horaria, y
// convertirlas a la zona del dispositivo puede recorrerlas un dia atras
// (ej. una Mac en hora del Pacifico ve "13/12 11:00 p.m." para el corte
// del 14/12). Se toma solo el YYYY-MM-DD y se arma ese dia en hora local.
export function formatoDia(fecha: string | Date): string {
  const iso = typeof fecha === 'string' ? fecha : fecha.toISOString();
  const [anio, mes, dia] = iso.slice(0, 10).split('-').map(Number);
  return formatoFecha(new Date(anio, mes - 1, dia));
}

// Igual que formatoFecha, pero con hora (equivalente a .toLocaleString()).
export function formatoFechaHora(fecha: string | Date): string {
  const d = new Date(fecha);
  return `${nombreDia(d)}, ${d.toLocaleString()}`;
}

// "hace X días" en base a la diferencia de dias de calendario contra hoy
// (no horas transcurridas), para que algo guardado ayer a las 11pm diga
// "hace 1 día" aunque hayan pasado pocas horas. "hoy" / "ayer" para los
// casos mas comunes, y "hace X días" en general.
export function haceDias(fecha: string | Date): string {
  const d = new Date(fecha);
  const inicioDia = (f: Date) => new Date(f.getFullYear(), f.getMonth(), f.getDate()).getTime();
  const dias = Math.round((inicioDia(new Date()) - inicioDia(d)) / 86400000);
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

// Formatea una cantidad en kg respetando hasta 3 decimales (la precision
// real que se guarda en la base de datos), sin ceros de mas al final
// (3 -> "3", 3.5 -> "3.5", 3.456 -> "3.456"). Antes varias pantallas
// usaban .toFixed(1) para mostrar el peso, lo que hacia parecer que el
// sistema redondeaba lo capturado aunque el dato guardado fuera exacto.
export function formatoKg(cantidad: number | null | undefined): string {
  const numero = typeof cantidad === 'number' && Number.isFinite(cantidad) ? cantidad : 0;
  return (Math.round(numero * 1000) / 1000).toString();
}

// El backend guarda "saldo_favor" tal cual (es el valor que espera la
// logica de pagos) -- esto solo lo traduce a texto legible dondequiera
// que se muestre un metodo de pago en pantalla o en un recibo.
const ETIQUETAS_METODO_PAGO: Record<string, string> = {
  saldo_favor: 'saldo a favor',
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
