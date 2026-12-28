const redondear2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Totales de la cartera. `porCobrar` es lo que deben los clientes; los saldos a
 * favor (negativos) van aparte para no esconder deuda. neto = porCobrar - aFavor.
 */
export function totalesCartera(clientes: { saldoTotal: number }[]) {
  const deudores = clientes.filter((c) => Number(c.saldoTotal) > 0);
  const porCobrar = redondear2(deudores.reduce((acc, c) => acc + Number(c.saldoTotal), 0));
  const neto = redondear2(clientes.reduce((acc, c) => acc + Number(c.saldoTotal), 0));
  return { porCobrar, aFavor: redondear2(porCobrar - neto), neto, deudores: deudores.length };
}

/**
 * Cuanto saldo a favor usar en un pago: lo que falta despues del dinero
 * recibido, sin pasar de lo disponible ni de lo que deben esas notas (el saldo
 * a favor nunca se usa para pagar de mas).
 */
export function favorParaCompletar(disponible: number, dinero: number, notas: { asignado: number; saldo: number }[]): number {
  const deuda = notas.reduce((acc, n) => acc + Math.min(n.asignado, n.saldo), 0);
  return redondear2(Math.max(0, Math.min(disponible, deuda - dinero)));
}
