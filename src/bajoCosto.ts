import { useEffect, useRef, useState } from 'react';
import { redondearKg } from './formato';
import { revisarPrecioBajoCosto, type VarianteCatalogo } from './api';

/**
 * Aviso de "precio por debajo del costo" al capturar un renglón.
 * Lo usan el modal de agregar producto y la pantalla de venta en una sola
 * pantalla, para que el comportamiento sea idéntico.
 *
 * Quien no puede ver costos no recibe el costo: se le pregunta al servidor
 * si el precio necesita autorización (contesta solo sí/no) con una espera de
 * 400 ms para no preguntar en cada tecla.
 */
export function useBajoCosto(
  variante: VarianteCatalogo | null | undefined,
  cantidad: number,
  precio: number,
  // Respuesta que ya se tenía para estos mismos valores (renglón ya capturado):
  // evita borrarla y volver a preguntar al montar.
  inicial?: boolean
) {
  const costoVisible = variante?.costoLoteMasViejo !== undefined;
  const varianteId = variante?.id;
  const [bajoCostoServidor, setBajoCostoServidor] = useState<boolean | undefined>(inicial);
  const claveVigente = useRef<string | null>(inicial !== undefined ? `${varianteId}|${cantidad}|${precio}` : null);

  useEffect(() => {
    const clave = `${varianteId}|${cantidad}|${precio}`;
    if (claveVigente.current === clave) return;
    claveVigente.current = null;
    setBajoCostoServidor(undefined);
    if (!varianteId || costoVisible) return;
    if (!(cantidad > 0) || !Number.isFinite(precio)) return;
    let vigente = true;
    const espera = setTimeout(() => {
      revisarPrecioBajoCosto(varianteId, cantidad, precio)
        .then((r) => vigente && setBajoCostoServidor(r))
        .catch(() => {}); // sin internet: el servidor lo revisa al subir la venta
    }, 400);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [costoVisible, varianteId, cantidad, precio]);

  const bajoCosto = !variante
    ? false
    : costoVisible
      ? variante.costoLoteMasViejo != null && precio < variante.costoLoteMasViejo
      : !!bajoCostoServidor;

  /**
   * Valor de `bajoCosto` para el renglón que se va a agregar: si no se ve el
   * costo y el servidor aún no contestó, se le pregunta en el momento.
   * Devuelve undefined cuando el costo es visible o no se pudo preguntar.
   */
  async function bajoCostoParaRenglon(): Promise<boolean | undefined> {
    if (!variante || costoVisible) return undefined;
    if (bajoCostoServidor !== undefined) return bajoCostoServidor;
    return revisarPrecioBajoCosto(variante.id, redondearKg(cantidad), precio).catch(() => undefined);
  }

  return { costoVisible, bajoCosto, bajoCostoServidor, bajoCostoParaRenglon };
}
