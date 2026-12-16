import { useState } from 'react';
import { formatoMoneda } from './formato';
import { DENOMINACIONES, subtotalDenominacion, totalContado, type Denominacion } from './contadorEfectivo';

interface Props {
  onTotal: (total: number) => void;
}

// Ayuda para sumar el efectivo: el desglose vive solo aqui, no se guarda.
export function ContadorEfectivo({ onTotal }: Props) {
  const [cantidades, setCantidades] = useState<Record<string, string>>({});

  function cambiar(id: string, valor: string) {
    const nuevas = { ...cantidades, [id]: valor };
    setCantidades(nuevas);
    onTotal(totalContado(nuevas));
  }

  function limpiar() {
    setCantidades({});
    onTotal(0);
  }

  function renglones(tipo: Denominacion['tipo']) {
    return DENOMINACIONES.filter((d) => d.tipo === tipo).map((d) => (
      <div key={d.id} className="contador-renglon">
        <span>{d.etiqueta}</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          placeholder="0"
          value={cantidades[d.id] ?? ''}
          onChange={(e) => cambiar(d.id, e.target.value)}
          aria-label={`Piezas de ${tipo} de ${d.etiqueta}`}
        />
        <span className="t-tenue-12">{formatoMoneda(subtotalDenominacion(d, cantidades[d.id]))}</span>
      </div>
    ));
  }

  return (
    <div className="tarjeta-grid-05">
      <strong>Billetes</strong>
      <div className="contador-rejilla">{renglones('billete')}</div>
      <strong>Monedas</strong>
      <div className="contador-rejilla">{renglones('moneda')}</div>
      <div className="fila-entre-centro">
        <strong>Total contado: {formatoMoneda(totalContado(cantidades))}</strong>
        <button type="button" className="boton-secundario" onClick={limpiar}>Limpiar</button>
      </div>
    </div>
  );
}
