import { useEffect, useState } from 'react';
import { Palomita } from './Palomita';
import { formatoMoneda, formatoFecha, formatoKg, formatoKgStock, esFraccionKg, cantidadDeAjuste } from './formato';
import {
  buscarVariantes,
  obtenerLotesDeVariante,
  registrarAjusteInventario,
  type VarianteBusqueda,
  type LoteInventario,
} from './api';
import { AutorizacionCanceladaError } from './autorizacion';

interface Props {
  onCerrar: () => void;
  // Si se entra desde el detalle de un producto (pantalla de Productos),
  // ya sabemos que variante es -- se salta el paso de busqueda.
  varianteInicial?: { id: string; producto: string; marca: string };
}

type Tipo = 'merma' | 'correccion_positiva' | 'correccion_negativa';

const ETIQUETAS_TIPO: Record<Tipo, string> = {
  merma: 'Merma (se perdio producto)',
  correccion_negativa: 'Correccion negativa (habia menos de lo registrado)',
  correccion_positiva: 'Correccion positiva (habia mas de lo registrado)',
};

export function AdminAjusteInventario({ onCerrar, varianteInicial }: Props) {
  const [busqueda, setBusqueda] = useState('');
  const [resultados, setResultados] = useState<VarianteBusqueda[]>([]);
  const [varianteElegida, setVarianteElegida] = useState<VarianteBusqueda | null>(
    varianteInicial
      ? { id: varianteInicial.id, marca: varianteInicial.marca, producto: { id: '', nombre: varianteInicial.producto } }
      : null
  );

  const [lotes, setLotes] = useState<LoteInventario[]>([]);
  const [loteElegido, setLoteElegido] = useState<LoteInventario | null>(null);

  const [tipo, setTipo] = useState<Tipo>('merma');
  const [cantidad, setCantidad] = useState(0);
  const [motivo, setMotivo] = useState('');

  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (varianteInicial) {
      obtenerLotesDeVariante(varianteInicial.id).then(setLotes);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const esSalida = tipo === 'merma' || tipo === 'correccion_negativa';
  const cantidadAjuste = loteElegido ? cantidadDeAjuste(cantidad, loteElegido.cantidadDisponible, esSalida) : 0;
  const excedeDisponible = !!loteElegido && esSalida && cantidadAjuste > loteElegido.cantidadDisponible;

  const impactoEstimado =
    loteElegido && cantidadAjuste > 0
      ? (tipo === 'correccion_positiva' ? 1 : -1) * cantidadAjuste * loteElegido.costoUnitario
      : 0;

  async function buscar(valor: string) {
    setBusqueda(valor);
    if (valor.length < 2) {
      setResultados([]);
      return;
    }
    setResultados(await buscarVariantes(valor));
  }

  async function elegirVariante(v: VarianteBusqueda) {
    setVarianteElegida(v);
    setResultados([]);
    setBusqueda('');
    setLoteElegido(null);
    const data = await obtenerLotesDeVariante(v.id);
    setLotes(data);
  }

  function cambiarVariante() {
    setVarianteElegida(null);
    setLotes([]);
    setLoteElegido(null);
  }

  // Deja el ajuste listo para quitar la fraccion exacta que le queda al lote;
  // solo falta confirmarlo con "Registrar ajuste".
  function prepararQuitarFraccion(l: LoteInventario) {
    setError(null);
    setLoteElegido(l);
    setTipo('correccion_negativa');
    setCantidad(l.cantidadDisponible);
    setMotivo('Fracción sobrante del lote');
  }

  async function confirmar() {
    setError(null);
    if (!loteElegido || cantidadAjuste <= 0 || !motivo.trim()) {
      setError('Completa el lote, la cantidad y el motivo.');
      return;
    }
    if (excedeDisponible) {
      setError(`No puedes dar de baja mas de lo disponible (${formatoKgStock(loteElegido.cantidadDisponible)} kg).`);
      return;
    }

    setGuardando(true);
    try {
      await registrarAjusteInventario({
        loteId: loteElegido.id,
        tipo,
        cantidad: cantidadAjuste,
        motivo: motivo.trim(),
      });
      setMensaje('Ajuste registrado correctamente.');
      // Reinicia el formulario para poder capturar otro ajuste sin cerrar.
      // Si se entro con una variante preseleccionada (desde Productos), la
      // mantenemos -- solo refrescamos sus lotes con el stock actualizado.
      if (varianteInicial) {
        setLotes(await obtenerLotesDeVariante(varianteInicial.id));
      } else {
        setVarianteElegida(null);
        setLotes([]);
      }
      setLoteElegido(null);
      setCantidad(0);
      setMotivo('');
    } catch (err: any) {
      if (err instanceof AutorizacionCanceladaError || err.code?.startsWith('AUTORIZACION') || err.code === 'REQUIERE_AUTORIZACION') {
        setError(err.message);
      } else if (err.code === 'STOCK_INSUFICIENTE') {
        setError(err.error || 'No hay suficiente stock en ese lote para dar de baja esa cantidad.');
      } else {
        setError('No se pudo registrar el ajuste.');
      }
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="pantalla-centrada pantalla-arriba">
      <div style={{ width: '100%', maxWidth: 480, display: 'grid', gap: '1rem' }}>
        <div className="fila-entre-centro">
          <h2>Ajuste de inventario</h2>
          <button onClick={onCerrar}>Cerrar</button>
        </div>

        {mensaje && <div className="banner-mensaje" onClick={() => setMensaje(null)}>{mensaje}</div>}

        <label className="etiqueta">Producto</label>
        {varianteElegida ? (
          <div className="cliente-chip">
            <span>{varianteElegida.producto.nombre} · {varianteElegida.marca}</span>
            {!varianteInicial && <button onClick={cambiarVariante}>Cambiar</button>}
          </div>
        ) : (
          <>
            <input
              className="buscador"
              placeholder="Buscar por producto o marca"
              value={busqueda}
              onChange={(e) => buscar(e.target.value)}
            />
            {resultados.map((v) => (
              <div key={v.id} className="resultado-cliente" onClick={() => elegirVariante(v)}>
                {v.producto.nombre} · {v.marca}
              </div>
            ))}
          </>
        )}

        {varianteElegida && (
          <>
            <label className="etiqueta">Lote</label>
            {lotes.length === 0 && <p className="t-tenue-13">Este producto no tiene lotes registrados.</p>}
            <div className="lista-items-compra">
              {lotes.map((l) => (
                <div
                  key={l.id}
                  className="item-compra"
                  style={{
                    cursor: 'pointer',
                    background: loteElegido?.id === l.id ? 'var(--acento-fondo)' : undefined,
                    borderRadius: 14,
                  }}
                  onClick={() => setLoteElegido(l)}
                >
                  <div>
                    <p className="item-nombre">{formatoFecha(new Date(l.fechaIngreso))}</p>
                    <p className="item-detalle">
                      Costo {formatoMoneda(l.costoUnitario)}/kg · Disponible {formatoKgStock(l.cantidadDisponible)} kg de {formatoKg(l.cantidadInicial)} kg
                    </p>
                    {esFraccionKg(l.cantidadDisponible) && (
                      <button
                        style={{ marginTop: 6, padding: '4px 10px', fontSize: 13 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          prepararQuitarFraccion(l);
                        }}
                      >
                        Quitar fracción de {formatoKgStock(l.cantidadDisponible)} kg
                      </button>
                    )}
                  </div>
                  {loteElegido?.id === l.id && <span style={{ color: 'var(--exito)' }}><Palomita key={l.id} /></span>}
                </div>
              ))}
            </div>
          </>
        )}

        {loteElegido && (
          <>
            <label className="etiqueta">Tipo de ajuste</label>
            <select value={tipo} onChange={(e) => setTipo(e.target.value as Tipo)}>
              {Object.entries(ETIQUETAS_TIPO).map(([valor, texto]) => (
                <option key={valor} value={valor}>{texto}</option>
              ))}
            </select>

            <label className="etiqueta">Cantidad (kg)</label>
            <input
              type="number"
              step="any"
              value={cantidad || ''}
              onChange={(e) => setCantidad(Number(e.target.value))}
            />
            {excedeDisponible && (
              <div className="aviso-alerta">
                Ese lote solo tiene {formatoKgStock(loteElegido.cantidadDisponible)} kg disponibles.
              </div>
            )}

            <label className="etiqueta">Motivo</label>
            <input
              placeholder="Ej. se descompuso, error al capturar la compra..."
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />

            {cantidadAjuste > 0 && (
              <div className="linea-resumen">
                <span>Impacto estimado en utilidad</span>
                <strong className={impactoEstimado < 0 ? 'texto-alerta' : ''}>
                  {formatoMoneda(impactoEstimado)}
                </strong>
              </div>
            )}

            <p className="t-tenue-12">
              Todo ajuste necesita autorización: si tú no puedes autorizar, al registrarlo
              se le avisa a un administrador para que lo apruebe desde su celular.
            </p>

            {error && <div className="aviso-alerta">{error}</div>}

            <button className="boton-primario" disabled={guardando} onClick={confirmar}>
              {guardando ? 'Guardando...' : 'Registrar ajuste'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
