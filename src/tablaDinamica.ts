// Lógica pura de la tabla dinámica de ventas (sin React): agrupa los
// renglones de venta por las dimensiones elegidas y calcula la medida.
import type { RenglonTablaDinamica } from './api';
import { numeroSemana } from './exportarExcel';
import { diaSemanaDeISO, sumarDiasISO } from './zonaHoraria';
import { formatoMoneda, formatoKg } from './formato';

export type Dimension =
  | 'dia'
  | 'semana'
  | 'mes'
  | 'anio'
  | 'diaSemana'
  | 'cliente'
  | 'ciudad'
  | 'tipoCliente'
  | 'vendedor'
  | 'producto'
  | 'categoria'
  | 'marca'
  | 'formaPago';

export const DIMENSIONES: Dimension[] = [
  'dia', 'semana', 'mes', 'anio', 'diaSemana', 'cliente', 'ciudad',
  'tipoCliente', 'vendedor', 'producto', 'categoria', 'marca', 'formaPago',
];

export const ETIQUETA_DIMENSION: Record<Dimension, string> = {
  dia: 'Día',
  semana: 'Semana',
  mes: 'Mes',
  anio: 'Año',
  diaSemana: 'Día de la semana',
  cliente: 'Cliente',
  ciudad: 'Ciudad',
  tipoCliente: 'Tipo de cliente',
  vendedor: 'Vendedor',
  producto: 'Producto',
  categoria: 'Categoría',
  marca: 'Marca',
  formaPago: 'Forma de pago',
};

export type Medida = 'venta' | 'utilidad' | 'margen' | 'kilos' | 'notas' | 'precioKg' | 'utilidadKg' | 'costo';

export const MEDIDAS: Medida[] = ['venta', 'utilidad', 'margen', 'kilos', 'notas', 'precioKg', 'utilidadKg', 'costo'];

export const ETIQUETA_MEDIDA: Record<Medida, string> = {
  venta: 'Ventas ($)',
  utilidad: 'Utilidad ($)',
  margen: 'Margen (%)',
  kilos: 'Kilos',
  notas: 'Notas',
  precioKg: 'Precio promedio por kg',
  utilidadKg: 'Utilidad por kg',
  costo: 'Costo ($)',
};

export interface Filtro {
  dimension: Dimension;
  valores: string[];
}

export interface ConfigTabla {
  filas: Dimension[];
  columna: Dimension | null;
  medida: Medida;
  filtros: Filtro[];
}

export interface Columna {
  clave: string;
  etiqueta: string;
}

export interface FilaTabla {
  claves: string[];
  etiquetas: string[];
  celdas: Record<string, number | null>;
  total: number | null;
  esSubtotal?: boolean;
}

export interface ResultadoTabla {
  columnas: Columna[];
  filas: FilaTabla[];
  totalesColumna: Record<string, number | null>;
  granTotal: number | null;
}

const MAX_COLUMNAS = 24;
const CLAVE_OTROS = '__otros__';
const SIN_DATO = '(Sin dato)';

const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const DIAS_LARGOS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const DIMENSIONES_TIEMPO: Dimension[] = ['dia', 'semana', 'mes', 'anio', 'diaSemana'];

export function esDimensionDeTiempo(d: Dimension): boolean {
  return DIMENSIONES_TIEMPO.includes(d);
}

const dos = (n: number) => String(n).padStart(2, '0');

/** Clave y etiqueta de un renglón en una dimensión. Las fechas no pasan por Date UTC. */
export function claveDimension(r: RenglonTablaDinamica, dim: Dimension): Columna {
  if (esDimensionDeTiempo(dim)) {
    const [a, m, d] = r.fecha.slice(0, 10).split('-').map(Number);
    const diaTexto = `${a}-${dos(m)}-${dos(d)}`;
    const dow = diaSemanaDeISO(diaTexto); // 0 = domingo
    switch (dim) {
      case 'dia':
        return { clave: `${a}-${dos(m)}-${dos(d)}`, etiqueta: `${DIAS_CORTOS[dow]} ${d} ${MESES_CORTOS[m - 1]} ${a}` };
      case 'semana': {
        // El año de la semana ISO es el del jueves de esa semana.
        const anioIso = Number(sumarDiasISO(diaTexto, 4 - (dow || 7)).slice(0, 4));
        const sem = numeroSemana(diaTexto);
        return { clave: `${anioIso}-S${dos(sem)}`, etiqueta: `Sem ${sem} · ${anioIso}` };
      }
      case 'mes':
        return { clave: `${a}-${dos(m)}`, etiqueta: `${MESES_CORTOS[m - 1]} ${a}` };
      case 'anio':
        return { clave: String(a), etiqueta: String(a) };
      default:
        return { clave: String(dow || 7), etiqueta: DIAS_LARGOS[dow] };
    }
  }
  const valor = String((r as any)[dim] ?? '').trim() || SIN_DATO;
  return { clave: valor, etiqueta: valor };
}

// ---------- acumulados ----------

interface Acum {
  venta: number; // centavos
  costo: number;
  utilidad: number;
  gramos: number;
  folios: Set<number>;
}

const nuevoAcum = (): Acum => ({ venta: 0, costo: 0, utilidad: 0, gramos: 0, folios: new Set() });

function sumar(a: Acum, r: RenglonTablaDinamica) {
  a.venta += Math.round((r.venta || 0) * 100);
  a.costo += Math.round((r.costo || 0) * 100);
  a.utilidad += Math.round((r.utilidad || 0) * 100);
  a.gramos += Math.round((r.kilos || 0) * 1000);
  a.folios.add(r.folio);
}

function unir(destino: Acum, origen: Acum) {
  destino.venta += origen.venta;
  destino.costo += origen.costo;
  destino.utilidad += origen.utilidad;
  destino.gramos += origen.gramos;
  origen.folios.forEach((f) => destino.folios.add(f));
}

/** Calcula la medida desde las sumas (nunca promediando porcentajes). */
function valorDe(a: Acum, medida: Medida): number | null {
  const kilos = a.gramos / 1000;
  switch (medida) {
    case 'venta': return a.venta / 100;
    case 'costo': return a.costo / 100;
    case 'utilidad': return a.utilidad / 100;
    case 'kilos': return kilos;
    case 'notas': return a.folios.size;
    case 'margen': return a.venta === 0 ? null : (a.utilidad / a.venta) * 100;
    case 'precioKg': return a.gramos === 0 ? null : a.venta / 100 / kilos;
    case 'utilidadKg': return a.gramos === 0 ? null : a.utilidad / 100 / kilos;
  }
}

export function medidasDisponibles(renglones: RenglonTablaDinamica[]): Medida[] {
  const hayUtilidad = renglones.some((r) => r.utilidad !== undefined && r.utilidad !== null);
  const hayCosto = renglones.some((r) => r.costo !== undefined && r.costo !== null);
  return MEDIDAS.filter((m) => {
    if (m === 'utilidad' || m === 'margen' || m === 'utilidadKg') return hayUtilidad;
    if (m === 'costo') return hayCosto;
    return true;
  });
}

export function aplicarFiltros(renglones: RenglonTablaDinamica[], filtros: Filtro[]): RenglonTablaDinamica[] {
  if (filtros.length === 0) return renglones;
  const sets = filtros.map((f) => ({ dimension: f.dimension, valores: new Set(f.valores) }));
  return renglones.filter((r) => sets.every((f) => f.valores.has(claveDimension(r, f.dimension).clave)));
}

export function valoresDeDimension(renglones: RenglonTablaDinamica[], dimension: Dimension): Columna[] {
  const mapa = new Map<string, string>();
  for (const r of renglones) {
    const { clave, etiqueta } = claveDimension(r, dimension);
    if (!mapa.has(clave)) mapa.set(clave, etiqueta);
  }
  const lista = Array.from(mapa, ([clave, etiqueta]) => ({ clave, etiqueta }));
  if (esDimensionDeTiempo(dimension)) return lista.sort((x, y) => x.clave.localeCompare(y.clave, 'es', { numeric: true }));
  return lista.sort((x, y) => x.etiqueta.localeCompare(y.etiqueta, 'es'));
}

/** Ordena claves: cronológico en tiempo; en las demás, por medida (mayor a menor) y luego nombre. */
function ordenar(
  items: { clave: string; etiqueta: string; valor: number | null }[],
  dimension: Dimension
) {
  if (esDimensionDeTiempo(dimension)) {
    return items.sort((x, y) => x.clave.localeCompare(y.clave, 'es', { numeric: true }));
  }
  return items.sort((x, y) => {
    const vx = x.valor ?? -Infinity;
    const vy = y.valor ?? -Infinity;
    if (vx !== vy) return vy - vx;
    return x.etiqueta.localeCompare(y.etiqueta, 'es');
  });
}

export function calcularTabla(renglones: RenglonTablaDinamica[], config: ConfigTabla): ResultadoTabla {
  const datos = aplicarFiltros(renglones, config.filtros);
  const { medida, columna } = config;
  const dimsFila = config.filas.slice(0, 2);

  // Acumulados por columna (para decidir el orden y el agrupado en "Otros").
  const acumCol = new Map<string, Acum>();
  const etiquetaCol = new Map<string, string>();
  if (columna) {
    for (const r of datos) {
      const { clave, etiqueta } = claveDimension(r, columna);
      etiquetaCol.set(clave, etiqueta);
      let a = acumCol.get(clave);
      if (!a) acumCol.set(clave, (a = nuevoAcum()));
      sumar(a, r);
    }
  }
  let columnas: Columna[] = [];
  const mapaColumna = new Map<string, string>(); // clave original -> clave mostrada
  if (columna) {
    const ordenadas = ordenar(
      Array.from(acumCol, ([clave, a]) => ({ clave, etiqueta: etiquetaCol.get(clave)!, valor: valorDe(a, medida) })),
      columna
    );
    if (ordenadas.length > MAX_COLUMNAS && !esDimensionDeTiempo(columna)) {
      const top = ordenadas.slice(0, MAX_COLUMNAS);
      columnas = [...top.map(({ clave, etiqueta }) => ({ clave, etiqueta })), { clave: CLAVE_OTROS, etiqueta: 'Otros' }];
      top.forEach((c) => mapaColumna.set(c.clave, c.clave));
      ordenadas.slice(MAX_COLUMNAS).forEach((c) => mapaColumna.set(c.clave, CLAVE_OTROS));
    } else {
      columnas = ordenadas.map(({ clave, etiqueta }) => ({ clave, etiqueta }));
      columnas.forEach((c) => mapaColumna.set(c.clave, c.clave));
    }
  }

  // Acumulados por fila (clave compuesta) y por celda.
  interface Grupo { claves: string[]; etiquetas: string[]; total: Acum; celdas: Map<string, Acum> }
  const grupos = new Map<string, Grupo>();
  const subtotales = new Map<string, Grupo>();
  const totalesCol = new Map<string, Acum>();
  const granTotal = nuevoAcum();

  const grupoDe = (mapa: Map<string, Grupo>, id: string, claves: string[], etiquetas: string[]) => {
    let g = mapa.get(id);
    if (!g) mapa.set(id, (g = { claves, etiquetas, total: nuevoAcum(), celdas: new Map() }));
    return g;
  };
  const agregar = (g: Grupo, r: RenglonTablaDinamica, claveCol: string | null) => {
    sumar(g.total, r);
    if (claveCol !== null) {
      let a = g.celdas.get(claveCol);
      if (!a) g.celdas.set(claveCol, (a = nuevoAcum()));
      sumar(a, r);
    }
  };

  for (const r of datos) {
    const claveCol = columna ? mapaColumna.get(claveDimension(r, columna).clave)! : null;
    const ds = dimsFila.map((d) => claveDimension(r, d));
    const claves = ds.map((d) => d.clave);
    const etiquetas = ds.map((d) => d.etiqueta);
    agregar(grupoDe(grupos, JSON.stringify(claves), claves, etiquetas), r, claveCol);
    if (ds.length === 2) {
      agregar(grupoDe(subtotales, claves[0], [claves[0]], [etiquetas[0]]), r, claveCol);
    }
    sumar(granTotal, r);
    if (claveCol !== null) {
      let a = totalesCol.get(claveCol);
      if (!a) totalesCol.set(claveCol, (a = nuevoAcum()));
      sumar(a, r);
    }
  }

  const aFila = (g: Grupo, esSubtotal: boolean, etiquetas = g.etiquetas): FilaTabla => {
    const celdas: Record<string, number | null> = {};
    for (const c of columnas) {
      const a = g.celdas.get(c.clave);
      celdas[c.clave] = a ? valorDe(a, medida) : null;
    }
    const fila: FilaTabla = { claves: g.claves, etiquetas, celdas, total: valorDe(g.total, medida) };
    if (esSubtotal) fila.esSubtotal = true;
    return fila;
  };

  let filas: FilaTabla[] = [];
  if (dimsFila.length === 2) {
    const primeros = ordenar(
      Array.from(subtotales.values(), (g) => ({ clave: g.claves[0], etiqueta: g.etiquetas[0], valor: valorDe(g.total, medida) })),
      dimsFila[0]
    );
    for (const p of primeros) {
      const hijos = ordenar(
        Array.from(grupos.values())
          .filter((g) => g.claves[0] === p.clave)
          .map((g) => ({ clave: g.claves[1], etiqueta: g.etiquetas[1], valor: valorDe(g.total, medida) })),
        dimsFila[1]
      );
      for (const h of hijos) filas.push(aFila(grupos.get(JSON.stringify([p.clave, h.clave]))!, false));
      const sub = subtotales.get(p.clave)!;
      filas.push(aFila(sub, true, [p.etiqueta, 'Subtotal']));
    }
  } else if (dimsFila.length === 1) {
    const orden = ordenar(
      Array.from(grupos.values(), (g) => ({ clave: g.claves[0], etiqueta: g.etiquetas[0], valor: valorDe(g.total, medida) })),
      dimsFila[0]
    );
    filas = orden.map((o) => aFila(grupos.get(JSON.stringify([o.clave]))!, false));
  } else if (datos.length > 0) {
    // Sin dimensión de fila: una sola fila con el total.
    filas = [aFila(grupoDe(grupos, '[]', [], ['Total']), false)];
  }

  const totalesColumna: Record<string, number | null> = {};
  for (const c of columnas) {
    const a = totalesCol.get(c.clave);
    totalesColumna[c.clave] = a ? valorDe(a, medida) : null;
  }
  return { columnas, filas, totalesColumna, granTotal: datos.length ? valorDe(granTotal, medida) : null };
}

/** Totales de todo lo filtrado (para las tarjetas de resumen). */
export function resumenTotales(renglones: RenglonTablaDinamica[]) {
  const a = nuevoAcum();
  renglones.forEach((r) => sumar(a, r));
  return {
    venta: valorDe(a, 'venta') as number,
    kilos: valorDe(a, 'kilos') as number,
    notas: valorDe(a, 'notas') as number,
    utilidad: valorDe(a, 'utilidad') as number,
    margen: valorDe(a, 'margen'),
  };
}

/**
 * Ordena la tabla por una columna (clave de columna, o 'total'). Con dos
 * dimensiones se ordenan los hijos dentro de cada grupo y los grupos por su subtotal.
 */
export function ordenarPorColumna(resultado: ResultadoTabla, clave: string, descendente: boolean): ResultadoTabla {
  const valor = (f: FilaTabla) => (clave === 'total' ? f.total : f.celdas[clave]) ?? -Infinity;
  const signo = descendente ? -1 : 1;
  const cmp = (a: FilaTabla, b: FilaTabla) => signo * (valor(a) - valor(b)) || 0;
  const hayGrupos = resultado.filas.some((f) => f.esSubtotal);
  if (!hayGrupos) return { ...resultado, filas: [...resultado.filas].sort(cmp) };
  const bloques: { sub: FilaTabla; hijos: FilaTabla[] }[] = [];
  let actuales: FilaTabla[] = [];
  for (const f of resultado.filas) {
    if (f.esSubtotal) {
      bloques.push({ sub: f, hijos: actuales });
      actuales = [];
    } else actuales.push(f);
  }
  bloques.sort((x, y) => cmp(x.sub, y.sub));
  return { ...resultado, filas: bloques.flatMap((b) => [...b.hijos.sort(cmp), b.sub]) };
}

export function formatearValor(valor: number | null | undefined, medida: Medida): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—';
  switch (medida) {
    case 'kilos':
      return `${Number(formatoKg(valor)).toLocaleString('en-US', { maximumFractionDigits: 2 })} kg`;
    case 'margen':
      return `${valor.toFixed(1)}%`;
    case 'notas':
      return Math.round(valor).toLocaleString('en-US');
    default:
      return formatoMoneda(valor);
  }
}

/** Filas para Excel: encabezados en español y números crudos. */
export function filasParaExcel(resultado: ResultadoTabla, config: ConfigTabla): Record<string, any>[] {
  const dims = config.filas.slice(0, 2);
  const nombresDim = dims.length ? dims.map((d) => ETIQUETA_DIMENSION[d]) : ['Concepto'];
  const redondear = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 1000);
  const armar = (etiquetas: string[], celdas: Record<string, number | null>, total: number | null) => {
    const fila: Record<string, any> = {};
    nombresDim.forEach((n, i) => (fila[n] = etiquetas[i] ?? ''));
    for (const c of resultado.columnas) fila[c.etiqueta] = redondear(celdas[c.clave]);
    fila['Total'] = redondear(total);
    return fila;
  };
  const filas = resultado.filas.map((f) => armar(f.etiquetas, f.celdas, f.total));
  if (dims.length > 0 && resultado.filas.length > 0) {
    filas.push(armar(['Total'], resultado.totalesColumna, resultado.granTotal));
  }
  return filas;
}

// ---------- análisis rápidos ----------

export interface Preset {
  titulo: string;
  filas: Dimension[];
  columna: Dimension | null;
  medida: Medida;
}

export const PRESETS: Preset[] = [
  { titulo: 'Utilidad por cliente por mes', filas: ['cliente'], columna: 'mes', medida: 'utilidad' },
  { titulo: 'Ventas por vendedor por mes', filas: ['vendedor'], columna: 'mes', medida: 'venta' },
  { titulo: 'Kilos por producto por semana', filas: ['producto'], columna: 'semana', medida: 'kilos' },
  { titulo: 'Margen por categoría', filas: ['categoria'], columna: null, medida: 'margen' },
  { titulo: 'Ventas por día de la semana', filas: ['diaSemana'], columna: null, medida: 'venta' },
  { titulo: 'Kilos por ciudad', filas: ['ciudad'], columna: null, medida: 'kilos' },
];

export function presetsDisponibles(medidas: Medida[]): Preset[] {
  return PRESETS.filter((p) => medidas.includes(p.medida));
}
