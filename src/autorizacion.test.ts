import { describe, it, expect, vi } from 'vitest';
import { conAutorizacion, AutorizacionCanceladaError, type EsperarAutorizacion } from './autorizacion';

const pide = (id = 's1', message = 'Necesita autorización') =>
  Object.assign(new Error(message), { code: 'REQUIERE_AUTORIZACION', status: 403, solicitud: { id, descripcion: 'x', expiraEn: '' } });

describe('conAutorizacion', () => {
  it('si no hace falta, manda una sola vez sin credencial', async () => {
    const enviar = vi.fn().mockResolvedValue('ok');
    expect(await conAutorizacion(enviar, () => null)).toBe('ok');
    expect(enviar).toHaveBeenCalledWith(undefined);
  });

  it('espera la aprobacion y vuelve a mandar lo mismo con la solicitud', async () => {
    const enviar = vi.fn().mockRejectedValueOnce(pide()).mockResolvedValueOnce('vendida');
    const esperar: EsperarAutorizacion = vi.fn().mockResolvedValue({ solicitudId: 's1' });
    expect(await conAutorizacion(enviar, () => esperar)).toBe('vendida');
    expect(enviar).toHaveBeenLastCalledWith({ solicitudId: 's1' });
  });

  it('codigo equivocado: vuelve a pedir el codigo con el aviso', async () => {
    const malo = Object.assign(new Error('El código no es válido o ya caducó.'), { code: 'AUTORIZACION_RECHAZADA' });
    const enviar = vi.fn().mockRejectedValueOnce(pide()).mockRejectedValueOnce(malo).mockResolvedValueOnce('ok');
    const esperar = vi.fn<EsperarAutorizacion>()
      .mockResolvedValueOnce({ solicitudId: 's1', codigo: '111111' })
      .mockResolvedValueOnce({ solicitudId: 's1', codigo: '222222' });
    expect(await conAutorizacion(enviar, () => esperar)).toBe('ok');
    expect(esperar).toHaveBeenLastCalledWith(expect.objectContaining({ id: 's1' }), 'El código no es válido o ya caducó.');
  });

  it('rechazada desde el celular: termina con ese error', async () => {
    const rechazo = Object.assign(new Error('Rechazaron la autorización.'), { code: 'AUTORIZACION_RECHAZADA' });
    const enviar = vi.fn().mockRejectedValueOnce(pide()).mockRejectedValueOnce(rechazo);
    await expect(conAutorizacion(enviar, () => vi.fn().mockResolvedValue({ solicitudId: 's1' }))).rejects.toBe(rechazo);
  });

  it('si cancela la espera, no se manda otra vez', async () => {
    const enviar = vi.fn().mockRejectedValue(pide());
    await expect(
      conAutorizacion(enviar, () => vi.fn().mockRejectedValue(new AutorizacionCanceladaError()))
    ).rejects.toBeInstanceOf(AutorizacionCanceladaError);
    expect(enviar).toHaveBeenCalledTimes(1);
  });
});
