import { useState } from 'react';
import { apiRequest } from '../services/api';

export default function LandingPage({ onLogin }) {
  const gymUuid = new URLSearchParams(window.location.search).get('gym') || '';
  const [showRegister, setShowRegister] = useState(Boolean(gymUuid));
  const [form, setForm] = useState({ email: '', password: '', confirmPassword: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleRegister(e) {
    e.preventDefault();
    setError('');

    if (!gymUuid) {
      setError('Para registrarte, utiliza el enlace oficial de tu gimnasio.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setLoading(true);
    try {
      const data = await apiRequest('/auth/register-client', {
        method: 'POST',
        body: { gymUuid, email: form.email, password: form.password }
      });
      localStorage.setItem('titan_token', data.token);
      window.location.reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'radial-gradient(circle at 50% 42%, rgba(239, 35, 60, 0.16) 0%, rgba(5, 6, 8, 1) 62%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 16px',
        overflow: 'hidden',
        position: 'relative'
      }}
    >
      <div
        style={{
          position: 'relative',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          width: '100%',
          maxWidth: 920,
          animation: 'titanHeroEnter 1.1s cubic-bezier(0.16, 1, 0.3, 1) both'
        }}
      >
        <div
          style={{
            position: 'absolute',
            width: '68%',
            height: '68%',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(239, 35, 60, 0.32) 0%, transparent 70%)',
            filter: 'blur(55px)',
            zIndex: 0,
            animation: 'pulseGlow 5s ease-in-out infinite alternate'
          }}
        />
        <img
          src="/assets/titan-athletes-hero.png"
          alt="Atletas TITAN SPORT"
          style={{
            position: 'relative',
            zIndex: 1,
            width: '100%',
            maxWidth: 820,
            maxHeight: '72vh',
            objectFit: 'contain',
            display: 'block',
            filter: 'drop-shadow(0 20px 50px rgba(0, 0, 0, 0.9))'
          }}
        />
      </div>

      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          gap: 14,
          marginTop: 22,
          flexWrap: 'wrap',
          justifyContent: 'center',
          animation: 'heroSlideUp 0.9s 0.25s cubic-bezier(0.16, 1, 0.3, 1) both'
        }}
      >
        <button
          className="btn primary"
          onClick={onLogin}
          style={{ padding: '13px 30px', fontSize: 14, letterSpacing: 1.2, fontWeight: 700 }}
        >
          INICIAR SESIÓN
        </button>
        <button
          className="btn"
          onClick={() => { setError(''); setShowRegister(true); }}
          style={{ padding: '13px 30px', fontSize: 14, letterSpacing: 1.2, fontWeight: 700 }}
        >
          REGISTRARSE
        </button>
      </div>

      <div
        style={{
          position: 'relative',
          zIndex: 2,
          width: 'min(1040px, 100%)',
          marginTop: 28,
          background: 'linear-gradient(145deg, rgba(24, 27, 36, 0.92), rgba(14, 16, 22, 0.95))',
          border: '1px solid rgba(180, 186, 198, 0.22)',
          borderRadius: 18,
          padding: '18px 22px',
          boxShadow: '0 12px 32px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.04)',
          overflow: 'hidden'
        }}
      >
        <div
          style={{
            textAlign: 'center',
            fontSize: 11,
            letterSpacing: 2.2,
            fontWeight: 700,
            color: '#ff6a7d',
            marginBottom: 14
          }}
        >
          MEDIOS DE PAGO DISPONIBLES
        </div>
        <div className="titan-marquee">
          <div className="titan-marquee-track">
            {[
              { src: '/assets/payment-logos/nequi.png', alt: 'Nequi' },
              { src: '/assets/payment-logos/daviplata.png', alt: 'DaviPlata' },
              { src: '/assets/payment-logos/movii.png', alt: 'MOVii' },
              { src: '/assets/payment-logos/bancolombia.jpg', alt: 'Bancolombia' },
              { src: '/assets/payment-logos/banco-bogota.jpg', alt: 'Banco de Bogotá' },
              { src: '/assets/payment-logos/davivienda.jpg', alt: 'Davivienda' },
              { src: '/assets/payment-logos/bbva.jpg', alt: 'BBVA' },
              { src: '/assets/payment-logos/banco-occidente.jpg', alt: 'Banco de Occidente' },
              { src: '/assets/payment-logos/banco-agrario.jpg', alt: 'Banco Agrario' },
              { src: '/assets/payment-logos/nequi.png', alt: 'Nequi' },
              { src: '/assets/payment-logos/daviplata.png', alt: 'DaviPlata' },
              { src: '/assets/payment-logos/movii.png', alt: 'MOVii' },
              { src: '/assets/payment-logos/bancolombia.jpg', alt: 'Bancolombia' },
              { src: '/assets/payment-logos/banco-bogota.jpg', alt: 'Banco de Bogotá' },
              { src: '/assets/payment-logos/davivienda.jpg', alt: 'Davivienda' },
              { src: '/assets/payment-logos/bbva.jpg', alt: 'BBVA' },
              { src: '/assets/payment-logos/banco-occidente.jpg', alt: 'Banco de Occidente' },
              { src: '/assets/payment-logos/banco-agrario.jpg', alt: 'Banco Agrario' }
            ].map((logo, idx) => (
              <button
                key={idx}
                type="button"
                title={`Pagar con ${logo.alt}`}
                onClick={() => {
                  localStorage.setItem('titan_selected_payment_method', logo.alt);
                  onLogin();
                }}
                className="titan-pay-logo-btn"
              >
                <img
                  src={logo.src}
                  alt={logo.alt}
                  style={{ height: 52, width: 'auto', maxWidth: 150, objectFit: 'contain', display: 'block' }}
                />
              </button>
            ))}
          </div>
        </div>
      </div>

      <style>{`
        @keyframes titanHeroEnter {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes titanMarqueeScroll {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
        .titan-marquee {
          overflow: hidden;
          width: 100%;
        }
        .titan-marquee-track {
          display: flex;
          gap: 18px;
          width: max-content;
          animation: titanMarqueeScroll 26s linear infinite;
        }
        .titan-marquee:hover .titan-marquee-track {
          animation-play-state: paused;
        }
        .titan-pay-logo-btn {
          flex: 0 0 auto;
          background: #ffffff;
          border-radius: 14px;
          padding: 10px 18px;
          height: 76px;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 1px solid rgba(239, 35, 60, 0.28);
          transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
        }
        .titan-pay-logo-btn:hover {
          transform: scale(1.06);
          border-color: #ef233c;
          box-shadow: 0 0 20px rgba(239, 35, 60, 0.45);
        }
      `}</style>

      {showRegister && (
        <div className="modal-back">
          <div className="modal" style={{ width: 'min(420px, 100%)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <img
                src="/assets/titan-athletes-hero.png"
                alt="TITAN SPORT"
                style={{ width: 56, height: 42, objectFit: 'contain', borderRadius: 10, background: '#0a0c10', border: '1px solid rgba(239,35,60,0.4)' }}
              />
              <div>
                <h2 style={{ margin: 0 }}>Crear mi cuenta</h2>
                <p style={{ color: 'var(--muted)', fontSize: 12, margin: '2px 0 0' }}>TITAN SPORT</p>
              </div>
            </div>

            {error && (
              <div className="pill pill-red" style={{ marginBottom: 12, display: 'block', padding: '10px 12px', borderRadius: 8 }}>
                {error}
              </div>
            )}

            <form onSubmit={handleRegister} style={{ display: 'grid', gap: 12 }}>
              <div className="field">
                <label>Correo electrónico *</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="tucorreo@ejemplo.com"
                />
              </div>
              <div className="field">
                <label>Contraseña (mín. 8 caracteres) *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="••••••••"
                />
              </div>
              <div className="field">
                <label>Confirmar contraseña *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.confirmPassword}
                  onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                  placeholder="••••••••"
                />
              </div>
              <div className="modal-actions" style={{ marginTop: 8 }}>
                <button type="button" className="btn" onClick={() => setShowRegister(false)}>Cancelar</button>
                <button type="submit" className="btn primary" disabled={loading}>
                  {loading ? 'Creando cuenta...' : 'CREAR MI CUENTA'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
