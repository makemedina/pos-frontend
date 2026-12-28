import { Icono } from './iconos';
import { useEffect, useState } from 'react';
import { formatoMoneda, formatoKg } from './formato';
import {
  buscarProveedores,
  crearProveedorRapido,
  registrarCompra,
  type Proveedor,
} from './api';
import { AreaDeslizable } from './AreaDeslizable';
import { ProductoCompraFormulario, type ItemCompraLocal } from './ProductoCompraFormulario';

interface Props {
  onCompletada: (mensaje: string) => void;
  onCerrar: () => void;
}

export function PantallaCompra({ onCompletada, onCerrar }: Props) {
  const [busquedaProveedor, setBusquedaProveedor] = useState('');
  const [resultadosProveedor, setResultadosProveedor] = useState<Proveedor[]>([]);
  const [proveedorSeleccionado, setProveedorSeleccionado] = useState<Proveedor | null>(null);
  const [altaProveedor, setAltaProveedor] = useState(false);
  const [nombreProveedorNuevo, setNombreProveedorNuevo] = useState('');

  const [numeroFactura, setNumeroFactura] = useState('');
  const [fechaVencimiento, setFechaVencimiento] = useState('');
  const [esCredito, setEsCredito] = useState(false);
  const [pagoInicial, setPagoInicial] = useState(0);
  const [metodoPagoInicial, setMetodoPagoInicial] = useState('efectivo');

  const [items, setItems] = useState<ItemCompraLocal[]>([]);
  const [mostrarBuscadorProducto, setMostrarBuscadorProducto] = useState(false);

  const [fotoFactura, setFotoFactura] = useState<File | null>(null);
  const [previaFoto, setPreviaFoto] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const total = items.reduce((acc, i) => acc + i.cantidad * i.costoUnitario, 0);
  const saldoPendiente = total - pagoInicial;

  // Al contado, el pago inicial siempre es el total completo (se ajusta
  // solo si se agregan/quitan productos); a credito, arranca en $0 y el
  // usuario decide cuanto abonar de una vez (puede ser nada).
  useEffect(() => {
    if (!esCredito) setPagoInicial(total);
  }, [esCredito, total]);

  function toggleCredito() {
    const nuevo = !esCredito;
    setEsCredito(nuevo);
    setPagoInicial(nuevo ? 0 : total);
  }

  async function buscarProv(valor: string) {
    setBusquedaProveedor(valor);
    if (valor.length < 2) {
      setResultadosProveedor([]);
      return;
    }
    setResultadosProveedor(await buscarProveedores(valor, 'mercancia'));
  }

  async function guardarProveedorNuevo() {
    if (!nombreProveedorNuevo) return;
    const p = await crearProveedorRapido(nombreProveedorNuevo, undefined, 'mercancia');
    setProveedorSeleccionado(p);
    setAltaProveedor(false);
  }

  function agregarItem(item: ItemCompraLocal) {
    setItems((prev) => [...prev, item]);
    setMostrarBuscadorProducto(false);
  }

  function quitarItem(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index));
  }

  function elegirFotoFactura(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0] ?? null;
    setFotoFactura(archivo);
    setPreviaFoto((anterior) => {
      if (anterior) URL.revokeObjectURL(anterior);
      return archivo ? URL.createObjectURL(archivo) : null;
    });
  }

  async function guardar() {
    if (!proveedorSeleccionado || items.length === 0) return;
    if (!fotoFactura) {
      setMensaje('Sube una foto de la factura antes de guardar.');
      return;
    }

    setGuardando(true);
    try {
      await registrarCompra(
        {
          proveedorId: proveedorSeleccionado.id,
          numeroFactura: numeroFactura || undefined,
          fechaVencimiento: fechaVencimiento || undefined,
          items: items.map((i) => ({
            varianteId: i.varianteId,
            cantidad: i.cantidad,
            costoUnitario: i.costoUnitario,
          })),
          pagoInicial: pagoInicial || undefined,
          metodoPagoInicial: pagoInicial > 0 ? metodoPagoInicial : undefined,
        },
        fotoFactura
      );

      onCompletada(`Compra registrada por ${formatoMoneda(total)}`);
    } catch (err: any) {
      setMensaje(err.message || 'No se pudo registrar la compra');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="modal-fondo modal-fondo-fijo" onClick={onCerrar}>
      <div className="modal-contenido modal-deslizable" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <p className="titulo">Nueva compra</p>
          <button className="boton-cerrar" onClick={onCerrar} aria-label="Cerrar">X</button>
        </div>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

        <AreaDeslizable>
        <label className="etiqueta">Proveedor</label>
        {proveedorSeleccionado ? (
          <div className="cliente-chip">
            <span>{proveedorSeleccionado.nombre}</span>
            <button onClick={() => setProveedorSeleccionado(null)}>Cambiar</button>
          </div>
        ) : (
          <>
            <input
              className="buscador"
              placeholder="Buscar proveedor"
              value={busquedaProveedor}
              onChange={(e) => buscarProv(e.target.value)}
            />
            {resultadosProveedor.map((p) => (
              <div
                key={p.id}
                className="resultado-cliente"
                onClick={() => {
                  setProveedorSeleccionado(p);
                  setResultadosProveedor([]);
                  setBusquedaProveedor('');
                }}
              >
                {p.nombre}
              </div>
            ))}
            {busquedaProveedor.length >= 2 && resultadosProveedor.length === 0 && !altaProveedor && (
              <button className="boton-secundario" onClick={() => setAltaProveedor(true)}>
                + Crear proveedor nuevo
              </button>
            )}
            {altaProveedor && (
              <div className="alta-rapida">
                <input
                  placeholder="Nombre del proveedor"
                  value={nombreProveedorNuevo}
                  onChange={(e) => setNombreProveedorNuevo(e.target.value)}
                />
                <button className="boton-primario" onClick={guardarProveedorNuevo}>
                  Guardar proveedor
                </button>
              </div>
            )}
          </>
        )}

        <div className="fila-dos-columnas">
          <div>
            <label className="etiqueta">No. de factura</label>
            <input
              placeholder="Opcional"
              value={numeroFactura}
              onChange={(e) => setNumeroFactura(e.target.value)}
            />
          </div>
          <div>
            <label className="etiqueta">Vence</label>
            <input
              type="date"
              value={fechaVencimiento}
              onChange={(e) => setFechaVencimiento(e.target.value)}
            />
          </div>
        </div>

        <label className="etiqueta">Productos</label>
        <div className="lista-items-compra">
          {items.map((item, idx) => (
            <div key={idx} className="item-compra">
              <div>
                <p className="item-nombre">{item.nombreMostrar}</p>
                <p className="item-detalle">
                  {formatoKg(item.cantidad)} kg x ${item.costoUnitario}/kg
                </p>
              </div>
              <div className="item-derecha">
                <span>{formatoMoneda((item.cantidad * item.costoUnitario))}</span>
                <button onClick={() => quitarItem(idx)} aria-label="Quitar producto">X</button>
              </div>
            </div>
          ))}
          <button className="boton-secundario" onClick={() => setMostrarBuscadorProducto(true)}>
            + Agregar producto
          </button>
        </div>

        <div className="bloque-credito">
          <div className="fila-switch">
            <span>Compra a crédito</span>
            <button className={`switch ${esCredito ? 'on' : ''}`} onClick={toggleCredito}>
              <span className="switch-bola" />
            </button>
          </div>
        </div>

        {esCredito ? (
          <>
            <label className="etiqueta">Pago inicial (opcional)</label>
            <div className="campo-precio">
              <span>$</span>
              <input
                type="number"
                value={pagoInicial}
                onChange={(e) => setPagoInicial(Number(e.target.value) || 0)}
              />
            </div>
          </>
        ) : (
          <label className="etiqueta">Total a pagar: {formatoMoneda(total)}</label>
        )}

        <label className="etiqueta">
          {esCredito ? 'Método del pago inicial (si hay)' : 'Método de pago'}
        </label>
        <select value={metodoPagoInicial} onChange={(e) => setMetodoPagoInicial(e.target.value)}>
          <option value="efectivo">Efectivo</option>
          <option value="transferencia">Transferencia</option>
        </select>

        <div className="subtotal-linea">
          <div>
            <p>Total de la compra</p>
            {esCredito && saldoPendiente > 0 && (
              <p className="texto-alerta" style={{ fontSize: 12 }}>
                Queda pendiente: {formatoMoneda(saldoPendiente)}
              </p>
            )}
            {Number(proveedorSeleccionado?.saldoAFavor ?? 0) > 0 && (
              <p style={{ fontSize: 12, color: 'var(--exito)', margin: 0 }}>
                Tienes {formatoMoneda(Number(proveedorSeleccionado?.saldoAFavor))} a tu favor con este proveedor: se
                descuenta solo de lo que quede pendiente de esta factura.
              </p>
            )}
          </div>
          <strong>{formatoMoneda(total)}</strong>
        </div>

        <label className="etiqueta">Foto de la factura (obligatoria)</label>
        {/* El <input type="file"> nativo queda oculto y lo dispara este
            botón grande -- en computadora el input solo se ve como un
            texto gris chiquito, facil de no notar. Sin "capture": en
            celular el navegador ofrece elegir entre tomar foto o subir
            de la galeria, en vez de forzar la camara. */}
        <label
          htmlFor="foto-factura-compra"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            border: '2px dashed var(--ios-gray-3)',
            borderRadius: 12,
            padding: '1.25rem',
            cursor: 'pointer',
            color: 'var(--acento)',
            fontWeight: 600,
            textAlign: 'center',
          }}
        >
          {fotoFactura ? <><Icono nombre="adjunto" size={16} /> {fotoFactura.name} (toca para cambiarla)</> : <><Icono nombre="camara" size={16} /> Toca para elegir o tomar la foto</>}
        </label>
        <input
          id="foto-factura-compra"
          type="file"
          accept="image/*"
          onChange={elegirFotoFactura}
          style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
        />
        {previaFoto && (
          <img
            src={previaFoto}
            alt="Factura"
            style={{ maxWidth: '100%', maxHeight: 200, borderRadius: 8, objectFit: 'contain' }}
          />
        )}

        <button
          className="boton-primario"
          disabled={!proveedorSeleccionado || items.length === 0 || guardando}
          onClick={guardar}
        >
          {guardando ? 'Guardando...' : 'Registrar compra'}
        </button>
        </AreaDeslizable>
      </div>

      {mostrarBuscadorProducto && (
        <ProductoCompraFormulario
          onAgregar={agregarItem}
          onCerrar={() => setMostrarBuscadorProducto(false)}
        />
      )}
    </div>
  );
}
