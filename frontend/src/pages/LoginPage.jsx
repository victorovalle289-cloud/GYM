import { useState } from 'react';
import { useAuth } from '../context/AuthContext';

export default function LoginPage({ onBack }) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="brand" style={{ borderBottom: '1px solid var(--line)', marginBottom: 20 }}>
          <img src="/assets/titan-athletes-hero.png" alt="Logo TITAN SPORT" style={{ width: 72, height: 54 }} />
          <div>
            <strong>TITAN SPORT</strong>
            <small>PLATAFORMA SAAS DE GIMNASIOS</small>
          </div>
        </div>
        <h2 style={{ margin: '0 0 6px' }}>Iniciar sesión</h2>
        <p style={{ color: 'var(--muted)', margin: '0 0 18px', fontSize: 12 }}>
          Accede a tu panel de superadministrador, propietario, empleado o cliente.
        </p>
        {error && (
          <div className="pill pill-red" style={{ marginBottom: 14, display: 'block', padding: '10px 12px', borderRadius: 8 }}>
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
          <div className="field">
            <label>Correo electrónico</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="correo@gimnasio.com" />
          </div>
          <div className="field">
            <label>Contraseña</label>
            <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
          </div>
          <button className="btn primary" type="submit" disabled={loading} style={{ justifyContent: 'center', marginTop: 6 }}>
            {loading ? 'Ingresando...' : 'Ingresar a TITAN SPORT'}
          </button>
          {onBack && (
            <button className="btn" type="button" onClick={onBack} style={{ justifyContent: 'center' }}>
              ← Volver a la portada
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
