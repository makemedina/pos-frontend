import { useEffect, useMemo, useState } from 'react';
import { formatoMoneda, formatoFechaHora } from './formato';
import { obtenerCatalogo, type VarianteCatalogo, type Correccion } from './api';

/**
 * Bloque para corregir un renglon ya capturado (compra o nota): cambiar
 * el producto y, en compras, el costo por kg. Siempre pide telefono y PIN
 * de un administrador. El que lo usa hace la llamada en onGuardar.
 */

interface Props {
  modo: 'compra' | 'venta';
  renglon: {
    varianteId: string;
    producto: string;
    marca: string;
    cantidad: number;
    costoUnitario?: number; // solo compra
  };
  // Solo compra: para avisar que tambien cambian ventas ya hechas y para
  // calcular como queda el saldo con el nuevo costo.
  cantidadVendida?: number;
  renglonesVenta?: number;
  compra?: { total: number; saldoPendiente: number };
  onGuardar: (
    cambios: { varianteId?: string; costoUnitario?: number },
    autorizacion: { telefono: string; pin: string }
  ) => Promise<void>;
  onCancelar: () => void;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function CorregirRenglon({ modo, renglon, cantidadVendida = 0, renglonesVenta = 0, compra, onGuardar, onCancelar }: Props) {
  const [catalogo, setCatalogo] = useState<VarianteCatalogo[] | null>(null);
  const [varianteId, setVarianteId] = useState(renglon.varianteId);
  const [costo, setCosto] = useState(renglon.costoUnitario !== undefined ? String(renglon.costoUnitario) : '');
  const [telefono, setTelefono] = useState('');
  const [pin, setPin] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    obtenerCatalogo()
      .then((c) => setCatalogo([...c].sort((a, b) => `${a.producto} ${a.marca}`.localeCompare(`${b.producto} ${b.marca}`))))
      .catch(() => setError('No se pudo cargar la lista de productos.'));
  }, []);

  const cambiaProducto = varianteId !== renglon.varianteId;
  const costoNum = Number(costo);
  const cambiaCosto =
    modo === 'compra' && costo !== '' && Number.isFinite(costoNum) && Math.abs(costoNum - (renglon.costoUnitario ?? 0)) >= 0.005;
  const elegida = catalogo?.find((v) => v.id === varianteId);
  const sinStock = modo === 'venta' && cambiaProducto && !!elegida && elegida.stockDisponible + 0.0005 < renglon.cantidad;

  // Como queda la compra con el nuevo costo (misma cuenta que el backend).
  const efectoCosto = useMemo(() => {
    if (!cambiaCosto || !compra) return null;
    const totalNuevo = r2(compra.total + renglon.cantidad * (costoNum - (renglon.costoUnitario ?? 0)));
    const aplicado = r2(compra.total - compra.saldoPendiente);
    const saldo = r2(totalNuevo - aplicado);
    return { totalNuevo, saldo };
  }, [cambiaCosto, compra, costoNum, renglon]);

  const puedeGuardar =
    (cambiaProducto || cambiaCosto) && !sinStock && telefono.trim() !== '' && pin.trim() !== '' && !guardando &&
    (modo === 'venta' || costo === '' || (Number.isFinite(costoNum) && costoNum >= 0));

  async function guardar() {
    setGuardando(true);
    setError(null);
    try {
      await onGuardar(
        {
          varianteId: cambiaProducto ? varianteId : undefined,
          costoUnitario: cambiaCosto ? costoNum : undefined,
        },
        { telefono: telefono.trim(), pin: pin.trim() }
      );
    } catch (err: any) {
      if (err?.code === 'REQUIERE_AUTORIZACION') setError('Teléfono o PIN de administrador incorrecto.');
      else setError(err?.error || 'No se pudo guardar la corrección.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="bloque-autorizacion mt-8">
      <p className="fw-600" style={{ margin: 0 }}>
        Corregir {renglon.producto} {renglon.marca} · {renglon.cantidad} kg
      </p>

      <label className="t-tenue-13" style={{ display: 'block', marginTop: 10 }}>
        Producto correcto
      </label>
      <select
        value={varianteId}
        onChange={(e) => setVarianteId(e.target.value)}
        disabled={!catalogo}
        style={{ width: '100%', marginTop: 4 }}
      >
        {!catalogo && <option value={renglon.varianteId}>Cargando...</option>}
        {catalogo &&
          !catalogo.some((v) => v.id === renglon.varianteId) && (
            <option value={renglon.varianteId}>
              {renglon.producto} {renglon.marca} (actual)
            </option>
          )}
        {catalogo?.map((v) => (
          <option key={v.id} value={v.id}>
            {v.producto} {v.marca}
            {v.id === renglon.varianteId ? ' (actual)' : modo === 'venta' ? ` · hay ${v.stockDisponible} kg` : ''}
          </option>
        ))}
      </select>

      {modo === 'compra' && (
        <>
          <label className="t-tenue-13" style={{ display: 'block', marginTop: 10 }}>
            Costo por kg
          </label>
          <input inputMode="decimal" value={costo} onChange={(e) => setCosto(e.target.value)} placeholder="Costo por kg" />
        </>
      )}

      {sinStock && elegida && (
        <p className="texto-alerta t-tenue-13" style={{ marginTop: 8 }}>
          Solo hay {elegida.stockDisponible} kg de {elegida.producto} {elegida.marca}; se necesitan {renglon.cantidad} kg.
        </p>
      )}

      {modo === 'venta' && cambiaProducto && !sinStock && elegida && (
        <p className="t-tenue-13" style={{ marginTop: 8 }}>
          Se regresan {renglon.cantidad} kg a {renglon.producto} {renglon.marca} y se descuentan de {elegida.producto}{' '}
          {elegida.marca}. El precio, el total y los pagos de la nota no cambian.
        </p>
      )}

      {modo === 'compra' && cantidadVendida > 0.0005 && (cambiaProducto || cambiaCosto) && (
        <p className="texto-alerta t-tenue-13" style={{ marginTop: 8 }}>
          De este renglón ya salieron {Math.round(cantidadVendida * 1000) / 1000} kg
          {renglonesVenta > 0 ? ` en ${renglonesVenta} renglón(es) de venta` : ''}. Esas ventas también quedan
          {cambiaProducto ? ' con el producto correcto' : ''}
          {cambiaProducto && cambiaCosto ? ' y' : ''}
          {cambiaCosto ? ' con el costo nuevo' : ''}.
        </p>
      )}

      {efectoCosto && (
        <p className="t-tenue-13" style={{ marginTop: 8 }}>
          Total de la compra: {formatoMoneda(compra!.total)} → <strong>{formatoMoneda(efectoCosto.totalNuevo)}</strong>.{' '}
          {efectoCosto.saldo < 0
            ? `Lo pagado de más (${formatoMoneda(-efectoCosto.saldo)}) queda como saldo a favor con el proveedor.`
            : efectoCosto.saldo > 0
              ? `Queda saldo pendiente de ${formatoMoneda(efectoCosto.saldo)}.`
              : 'Queda pagada.'}
        </p>
      )}

      <input placeholder="Teléfono del administrador" inputMode="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
      <input placeholder="PIN" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} />

      {error && (
        <p className="texto-alerta t-tenue-13" style={{ marginTop: 8 }}>
          {error}
        </p>
      )}

      <div className="fila-gap-8-mt-8">
        <button onClick={guardar} disabled={!puedeGuardar} className="flex-1">
          {guardando ? 'Guardando...' : 'Guardar corrección'}
        </button>
        <button onClick={onCancelar} disabled={guardando} className="flex-1">
          Regresar
        </button>
      </div>
    </div>
  );
}

/** Lista de correcciones ya hechas, para el detalle de compra o nota. */
export function ListaCorrecciones({ correcciones }: { correcciones?: Correccion[] }) {
  if (!correcciones || correcciones.length === 0) return null;
  return (
    <div style={{ marginTop: 12 }}>
      <h3 style={{ fontSize: 15, marginBottom: 6 }}>Correcciones</h3>
      {correcciones.map((c, i) => (
        <div key={i} className="t-tenue-13" style={{ borderBottom: '1px solid var(--ios-separator)', padding: '6px 0' }}>
          {formatoFechaHora(new Date(c.fecha))}
          {c.cantidad !== null ? ` · ${c.cantidad} kg` : ''}
          {c.productoAntes && c.productoDespues ? ` · ${c.productoAntes} → ${c.productoDespues}` : ''}
          {c.costoAntes !== null && c.costoDespues !== null
            ? ` · costo ${formatoMoneda(c.costoAntes)} → ${formatoMoneda(c.costoDespues)}`
            : ''}
          <br />
          Hizo: {c.hizo} · Autorizó: {c.autorizo}
        </div>
      ))}
    </div>
  );
}
