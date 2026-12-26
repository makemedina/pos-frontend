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
