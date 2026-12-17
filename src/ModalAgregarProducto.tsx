import { useEffect, useState } from 'react';
import { formatoMoneda, formatoKg, formatoFecha, redondearKg } from './formato';
import { revisarPrecioBajoCosto, type VarianteCatalogo } from './api';
import type { ItemCarrito } from './Carrito';

interface Props {
  variante: VarianteCatalogo;
  cantidadYaEnCarrito: number;
  ultimoPrecio?: { precioUnitario: number; fecha: string } | null;
  onAgregar: (item: ItemCarrito) => void;
  onCerrar: () => void;
}

export function ModalAgregarProducto({ variante, cantidadYaEnCarrito, ultimoPrecio, onAgregar, onCerrar }: Props) {
  const disponibleReal = Math.max(0, redondearKg(redondearKg(variante.stockDisponible) - redondearKg(cantidadYaEnCarrito)));
  const [cantidad, setCantidad] = useState(Math.min(1, disponibleReal || 1));
  const [precio, setPrecio] = useState(ultimoPrecio?.precioUnitario ?? variante.precioVenta);

  // Quien no puede ver costos no recibe el costo: se le pregunta al
  // servidor si el precio necesita autorizacion (contesta solo si/no).
  const costoVisible = variante.costoLoteMasViejo !== undefined;
  const [bajoCostoServidor, setBajoCostoServidor] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    if (costoVisible) return;
    setBajoCostoServidor(undefined);
    if (!(cantidad > 0) || !Number.isFinite(precio)) return;
    let vigente = true;
    const espera = setTimeout(() => {
      revisarPrecioBajoCosto(variante.id, cantidad, precio)
        .then((r) => vigente && setBajoCostoServidor(r))
        .catch(() => {}); // sin internet: el servidor lo revisa al subir la venta
    }, 400);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [costoVisible, variante.id, cantidad, precio]);

  const bajoCosto = costoVisible
    ? variante.costoLoteMasViejo != null && precio < variante.costoLoteMasViejo
    : !!bajoCostoServidor;
  const excedeStock = redondearKg(cantidad) > disponibleReal;
  const subtotal = redondearKg(cantidad) * precio;

  function ajustarCantidad(nueva: number) {
    // Redondea a 2 decimales (los kilos se trabajan a 2 decimales) para
    // limpiar el ruido de punto flotante de sumar/restar 0.1 repetidas
    // veces (ej. 0.1+0.1+0.1 = 0.30000000000000004).
    setCantidad(Math.max(0.01, redondearKg(nueva)));
  }

  async function agregar() {
    if (redondearKg(cantidad) <= 0 || excedeStock || disponibleReal <= 0) return;
    let bajoCostoRenglon = bajoCostoServidor;
    if (!costoVisible && bajoCostoRenglon === undefined) {
      bajoCostoRenglon = await revisarPrecioBajoCosto(variante.id, redondearKg(cantidad), precio).catch(() => undefined);
    }
    onAgregar({
      varianteId: variante.id,
      producto: variante.producto,
      marca: variante.marca,
      cantidad: redondearKg(cantidad),
      precioUnitario: precio,
      costoLote: variante.costoLoteMasViejo ?? null,
      ...(costoVisible ? {} : { bajoCosto: bajoCostoRenglon }),
    });
    onCerrar();
  }

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <div className="modal-contenido" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <p className="titulo">{variante.producto}</p>
            <p className="subtitulo">{variante.marca}</p>
          </div>
          <button className="boton-cerrar" onClick={onCerrar} aria-label="Cerrar">✕</button>
        </div>

        <p className="t-tenue-13">
          Disponible: <strong>{formatoKg(disponibleReal)} kg</strong>
          {cantidadYaEnCarrito > 0 && ` (ya tienes ${formatoKg(cantidadYaEnCarrito)} kg de este producto en la nota)`}
        </p>

        {disponibleReal <= 0 ? (
          <div className="aviso-alerta">No hay stock disponible de este producto.</div>
        ) : (
          <>
            <label className="etiqueta">Cantidad (kg)</label>
            <div className="control-cantidad">
              <button onClick={() => ajustarCantidad(cantidad - 0.1)}>−</button>
              <input
                type="number"
                step="0.01"
                value={cantidad}
                onChange={(e) => setCantidad(Number(e.target.value))}
              />
              <button onClick={() => ajustarCantidad(cantidad + 0.1)}>+</button>
            </div>

            {excedeStock && (
              <div className="aviso-alerta">
                Solo hay {formatoKg(disponibleReal)} kg disponibles de este producto.
              </div>
            )}

            <label className="etiqueta">Precio por kg</label>
            <div className={`campo-precio ${bajoCosto ? 'alerta' : ''}`}>
              <span>$</span>
              <input
                type="number"
                step="0.1"
                value={precio}
                onChange={(e) => setPrecio(Number(e.target.value))}
              />
            </div>

            {bajoCosto && (
              <div className="aviso-alerta">
                {costoVisible
                  ? `Precio por debajo del costo ($${variante.costoLoteMasViejo}/kg). `
                  : 'Este precio está por debajo del costo. '}
                Se necesitará autorización de un administrador para completar esta
                venta.
              </div>
            )}

            {ultimoPrecio && (
              <p style={{ fontSize: 12, color: 'var(--ios-secondary-label)', margin: 0 }}>
                Último precio a este cliente: {formatoMoneda(ultimoPrecio.precioUnitario)}/kg
                ({formatoFecha(new Date(ultimoPrecio.fecha))}) — precio de lista:{' '}
                {formatoMoneda(variante.precioVenta)}/kg
              </p>
            )}

            <div className="subtotal-linea">
              <span>Subtotal</span>
              <strong>{formatoMoneda(subtotal)}</strong>
            </div>

            <button className="boton-primario" onClick={agregar} disabled={excedeStock || cantidad <= 0}>
              {bajoCosto ? 'Agregar (requerira autorizacion)' : 'Agregar a la nota'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
