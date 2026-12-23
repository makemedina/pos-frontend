// Datos que se capturan al registrar un gasto, en una sola pantalla
// (ver RegistrarGasto.tsx).
import type { UsoAutomovil } from './api';

export const METODOS_PAGO: { valor: string; titulo: string; descripcion: string }[] = [
  { valor: 'efectivo', titulo: 'Efectivo', descripcion: 'Sale de la caja' },
  { valor: 'transferencia', titulo: 'Transferencia', descripcion: 'Sale del banco' },
  { valor: 'tarjeta', titulo: 'Tarjeta de débito', descripcion: 'Sale del banco' },
  { valor: 'tarjeta_credito', titulo: 'Tarjeta de crédito', descripcion: 'Se paga después' },
  { valor: 'cheque', titulo: 'Cheque', descripcion: 'Sale del banco' },
];

export interface DatosGasto {
  departamento: string;
  categoriaId: string;
  usoAutomovil: UsoAutomovil;
  /** null = todavia no contesta; '' = "No es de un vehículo". */
  automovilId: string | null;
  pideKm: boolean;
  kilometraje: string;
  ultimoKm: number;
  hayFotoKm: boolean;
  monto: string;
  fecha: string;
  concepto: string;
  hayProveedor: boolean;
  metodoPago: string;
  hayComprobante: boolean;
}

/** Primer dato que falta (en el orden de la pantalla); null si esta completo. */
export function faltaEnGasto(d: DatosGasto): string | null {
  if (!d.departamento) return 'Elige la categoría.';
  if (!d.categoriaId) return 'Elige la subcategoría.';
  if (d.usoAutomovil === 'obligatorio' && !d.automovilId) return 'Elige el vehículo.';
  if (d.usoAutomovil === 'opcional' && d.automovilId === null) {
    return 'Elige el vehículo, o "No es de un vehículo".';
  }
  if (d.pideKm) {
    if (!d.kilometraje.trim()) return 'Escribe el kilometraje que marca el odómetro.';
    const km = Number(d.kilometraje);
    if (!Number.isInteger(km) || km < 0) return 'El kilometraje debe ser un número entero.';
    if (km < d.ultimoKm) {
      return `El kilometraje no puede ser menor al último registrado (${d.ultimoKm.toLocaleString('es-MX')} km).`;
    }
    if (!d.hayFotoKm) return 'Toma o sube la foto del odómetro.';
  }
  if (!(Number(d.monto) > 0)) return 'Escribe un importe mayor a cero.';
  if (!d.fecha) return 'Elige el día del gasto.';
  if (!d.concepto.trim()) return 'Escribe el concepto del gasto.';
  if (!d.hayProveedor) return 'Elige el proveedor.';
  if (!d.metodoPago) return 'Elige cómo se pagó.';
  if (!d.hayComprobante) return 'Sube una foto del comprobante.';
  return null;
}
