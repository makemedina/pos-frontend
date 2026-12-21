import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

// Se simula la libreria: no hay navegador ni Face ID en las pruebas.
const lib = vi.hoisted(() => ({
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
  platformAuthenticatorIsAvailable: vi.fn(),
  WebAuthnAbortService: { cancelCeremony: vi.fn() },
}));
vi.mock('@simplewebauthn/browser', () => lib);

// api.ts lee localStorage y window al cargarse: se simulan sin navegador.
const fetchFalso = vi.fn();
const almacen = new Map<string, string>();
beforeAll(() => {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => almacen.get(k) ?? null,
    setItem: (k: string, v: string) => void almacen.set(k, v),
    removeItem: (k: string) => void almacen.delete(k),
  });
  vi.stubGlobal('window', { location: { protocol: 'http:', hostname: 'localhost' }, fetch: fetchFalso });
});
beforeEach(() => {
  almacen.clear();
  fetchFalso.mockReset();
  lib.startAuthentication.mockReset();
  lib.startRegistration.mockReset();
});

const json = (status: number, cuerpo: unknown = {}) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => cuerpo,
});

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120';

describe('nombres por dispositivo', () => {
  it('nombreBiometria', async () => {
    const { nombreBiometria } = await import('./faceId');
    expect(nombreBiometria(IPHONE, 5)).toBe('Face ID');
    expect(nombreBiometria(MAC, 5)).toBe('Face ID'); // iPadOS se anuncia como Mac con pantalla tactil
    expect(nombreBiometria(MAC, 0)).toBe('Touch ID');
    expect(nombreBiometria(ANDROID, 5)).toBe('huella o rostro');
    expect(nombreBiometria(WINDOWS, 0)).toBe('huella o rostro');
  });

  it('nombreDispositivo', async () => {
    const { nombreDispositivo } = await import('./faceId');
    expect(nombreDispositivo(IPHONE, 5)).toBe('iPhone');
    expect(nombreDispositivo('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', 5)).toBe('iPad');
    expect(nombreDispositivo(MAC, 5)).toBe('iPad');
    expect(nombreDispositivo(MAC, 0)).toBe('Mac');
    expect(nombreDispositivo(ANDROID, 5)).toBe('Android');
    expect(nombreDispositivo(WINDOWS, 0)).toBe('Windows');
    expect(nombreDispositivo('Linux', 0)).toBe('Dispositivo');
  });
});

describe('entrar con Face ID', () => {
  it('cancelar no es un error', async () => {
    const { entrarConFaceId } = await import('./faceId');
    fetchFalso.mockResolvedValueOnce(json(200, { challenge: 'x' }));
    lib.startAuthentication.mockRejectedValueOnce(Object.assign(new Error('The operation either timed out or was not allowed'), { name: 'NotAllowedError' }));
    expect(await entrarConFaceId()).toBeNull();

    fetchFalso.mockResolvedValueOnce(json(200, { challenge: 'x' }));
    // la libreria envuelve el error original como cause
    lib.startAuthentication.mockRejectedValueOnce(Object.assign(new Error('Ceremony was cancelled'), { name: 'WebAuthnError', cause: { name: 'AbortError' } }));
    expect(await entrarConFaceId()).toBeNull();
  });

  it('FACEID_NO_ACTIVO quita la marca y muestra el mensaje del servidor', async () => {
    const { entrarConFaceId, ponerMarcaFaceId, leerMarcaFaceId } = await import('./faceId');
    ponerMarcaFaceId('abc');
    fetchFalso.mockResolvedValueOnce(json(200, {}));
    lib.startAuthentication.mockResolvedValueOnce({ id: 'cred' });
    fetchFalso.mockResolvedValueOnce(json(401, { error: 'Face ID no está activo', code: 'FACEID_NO_ACTIVO' }));
    const err: any = await entrarConFaceId().catch((e) => e);
    expect(err.message).toBe('Face ID no está activo');
    expect(leerMarcaFaceId()).toBeNull();
  });

  it('un error de la libreria sale en español', async () => {
    const { entrarConFaceId, MENSAJE_FACEID_ENTRAR_FALLO } = await import('./faceId');
    fetchFalso.mockResolvedValueOnce(json(200, {}));
    lib.startAuthentication.mockRejectedValueOnce(new Error('Something went wrong'));
    const err: any = await entrarConFaceId().catch((e) => e);
    expect(err.message).toBe(MENSAJE_FACEID_ENTRAR_FALLO);
  });

  it('guarda el token y devuelve el usuario', async () => {
    const { entrarConFaceId } = await import('./faceId');
    const { headerAuth } = await import('./api');
    const usuario = { id: 'u1', nombre: 'Ana', telefono: '1', rolBase: 'admin', permisos: null };
    fetchFalso.mockResolvedValueOnce(json(200, { challenge: 'x' }));
    lib.startAuthentication.mockResolvedValueOnce({ id: 'cred' });
    fetchFalso.mockResolvedValueOnce(json(200, { token: 'tok123', usuario }));
    expect(await entrarConFaceId()).toEqual(usuario);
    expect(headerAuth()).toEqual({ Authorization: 'Bearer tok123' });
    expect(almacen.get('pos_token')).toBe('tok123');
  });

  it('un 401 de faceid/entrar no dispara "sesión expirada"', async () => {
    const { fetchServidor, alExpirarLaSesion, guardarToken } = await import('./api');
    const expiro = vi.fn();
    alExpirarLaSesion(expiro);
    guardarToken('vigente'); // hay sesion abierta, pero estas rutas son publicas
    fetchFalso.mockResolvedValue(json(401, {}));
    await fetchServidor('http://x/api/auth/faceid/entrar');
    await fetchServidor('http://x/api/auth/faceid/entrar/opciones');
    expect(expiro).not.toHaveBeenCalled();
    await fetchServidor('http://x/api/clientes'); // en cualquier otra, si
    expect(expiro).toHaveBeenCalledTimes(1);
  });
});

describe('cancelar entrar con Face ID', () => {
  it('cancelar mientras se piden las opciones no abre la hoja', async () => {
    const { entrarConFaceId, cancelarFaceId } = await import('./faceId');
    let soltar!: (r: unknown) => void;
    fetchFalso.mockReturnValueOnce(new Promise((r) => (soltar = r)));
    const promesa = entrarConFaceId();
    cancelarFaceId(); // el usuario manda el PIN
    soltar(json(200, { challenge: 'x' }));
    expect(await promesa).toBeNull();
    expect(lib.startAuthentication).not.toHaveBeenCalled();
  });

  it('cancelar con la hoja abierta no llama a faceIdEntrar ni guarda token', async () => {
    const { entrarConFaceId, cancelarFaceId } = await import('./faceId');
    let terminar!: (r: unknown) => void;
    fetchFalso.mockResolvedValueOnce(json(200, { challenge: 'x' }));
    lib.startAuthentication.mockReturnValueOnce(new Promise((r) => (terminar = r)));
    const alVerificar = vi.fn();
    const promesa = entrarConFaceId(alVerificar);
    await new Promise((r) => setTimeout(r, 0)); // la hoja ya esta abierta
    cancelarFaceId();
    terminar({ id: 'cred' }); // aun asi el usuario puso el rostro
    expect(await promesa).toBeNull();
    expect(fetchFalso).toHaveBeenCalledTimes(1); // solo las opciones
    expect(alVerificar).not.toHaveBeenCalled();
    expect(almacen.get('pos_token')).toBeUndefined();
  });
});

describe('activar Face ID', () => {
  it('pone la marca con el id del servidor', async () => {
    const { activarFaceId, leerMarcaFaceId } = await import('./faceId');
    const disp = { id: 'd9', dispositivo: 'Dispositivo', creadaEn: '2026-12-21T00:00:00Z', ultimoUsoEn: null };
    fetchFalso.mockResolvedValueOnce(json(200, { challenge: 'x' }));
    lib.startRegistration.mockResolvedValueOnce({ id: 'cred' });
    fetchFalso.mockResolvedValueOnce(json(201, disp));
    const r = await activarFaceId('1234');
    expect(r).toEqual({ estado: 'activado', dispositivo: disp });
    expect(leerMarcaFaceId()).toBe('d9');
  });

  it('PIN incorrecto: error del servidor y la sesión sigue abierta', async () => {
    const { activarFaceId } = await import('./faceId');
    const { alExpirarLaSesion, guardarToken } = await import('./api');
    const expiro = vi.fn();
    alExpirarLaSesion(expiro);
    guardarToken('vigente');
    // activar usa el fetch real de api.ts (fetchServidor) sobre el window simulado
    fetchFalso.mockResolvedValueOnce(json(403, { error: 'PIN incorrecto', code: 'PIN_INCORRECTO' }));
    const err: any = await activarFaceId('0000').catch((e) => e);
    expect(err.message).toBe('PIN incorrecto');
    expect(err.code).toBe('PIN_INCORRECTO');
    expect(expiro).not.toHaveBeenCalled();
    expect(almacen.get('pos_token')).toBe('vigente');
  });

  it('cancelar no es error y no pone marca', async () => {
    const { activarFaceId, leerMarcaFaceId } = await import('./faceId');
    fetchFalso.mockResolvedValueOnce(json(200, {}));
    lib.startRegistration.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
    expect(await activarFaceId('1234')).toBeNull();
    expect(leerMarcaFaceId()).toBeNull();
  });

  it('si el dispositivo ya tenía la passkey, pone la marca y avisa', async () => {
    const { activarFaceId, leerMarcaFaceId } = await import('./faceId');
    fetchFalso.mockResolvedValueOnce(json(200, {}));
    lib.startRegistration.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'InvalidStateError', code: 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' }));
    expect(await activarFaceId('1234')).toEqual({ estado: 'yaEstaba' });
    expect(leerMarcaFaceId()).toBe('1');
  });
});
