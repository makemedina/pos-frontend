import { useState } from 'react';
import { login, type UsuarioSesion } from './api';
import logo from './logo-mrcarnes.png';

interface LoginProps {
  onLogin: (usuario: UsuarioSesion) => void;
  /** Aviso al llegar aqui, p. ej. "Tu sesión expiró, vuelve a entrar." */
  aviso?: string | null;
}

export function Login({ onLogin, aviso }: LoginProps) {
  const [telefono, setTelefono] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCargando(true);

    try {
      const { usuario } = await login(telefono, pin);
      onLogin(usuario);
    } catch (err: any) {
      setError(err.message || 'No se pudo iniciar sesion');
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="pantalla-centrada">
      <div style={{ display: 'grid', gap: '0.75rem', minWidth: 280 }}>
        <img
          src={logo}
          alt="Mr Carnes"
          style={{ width: 160, margin: '0 auto 8px', display: 'block' }}
        />
        <form onSubmit={handleSubmit} className="grid-gap-075">
          <input
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            placeholder="Teléfono"
            aria-label="Teléfono"
            type="tel"
            inputMode="tel"
            autoComplete="username"
          />
          <input
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="PIN"
            aria-label="PIN"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
          />
          {aviso && !error && <p style={{ color: '#b45309', fontSize: 13 }}>{aviso}</p>}
          {error && <p style={{ color: 'crimson', fontSize: 13 }}>{error}</p>}
          <button type="submit" disabled={cargando}>{cargando ? 'Ingresando...' : 'Entrar'}</button>
        </form>
      </div>
    </div>
  );
}
