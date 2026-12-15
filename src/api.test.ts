import { describe, it, expect, vi, beforeAll } from 'vitest';

// api.ts lee localStorage y window al cargarse: se simulan sin navegador.
const fetchFalso = vi.fn();
beforeAll(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal('window', { location: { protocol: 'http:', hostname: 'localhost' }, fetch: fetchFalso });
});

describe('sin internet', () => {
  it('el error trae el mensaje para cualquier pantalla y prende el aviso de arriba', async () => {
    const { fetchServidor, alCambiarLaConexion, MENSAJE_SIN_CONEXION } = await import('./api');
    const avisos: boolean[] = [];
    alCambiarLaConexion((hay) => avisos.push(hay));

    fetchFalso.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const err: any = await fetchServidor('http://x/api/algo').catch((e) => e);
    expect(err.message).toBe(MENSAJE_SIN_CONEXION);
    expect(err.error).toBe(MENSAJE_SIN_CONEXION);
    // sin status ni code: así se reconoce una falla de red para guardar la venta en el celular
    expect(err.status).toBeUndefined();
    expect(err.code).toBeUndefined();

    fetchFalso.mockResolvedValueOnce({ status: 200 });
    await fetchServidor('http://x/api/algo');
    expect(avisos).toEqual([false, true]);
  });
});
