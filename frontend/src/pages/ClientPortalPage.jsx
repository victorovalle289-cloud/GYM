import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';

export default function ClientPortalPage() {
  const { logout } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reqMsg, setReqMsg] = useState('');
  const [reqForm, setReqForm] = useState({
    gymPaymentMethodId: '', amountCop: '80000', durationDays: '30', referenceNote: '', receiptImageData: ''
  });
  const [submitting, setSubmitting] = useState(false);

  function loadPortal() {
    apiRequest('/client-portal/me')
      .then((res) => {
        setData(res);
        if (res.paymentMethods?.length > 0 && !reqForm.gymPaymentMethodId) {
          setReqForm((f) => ({ ...f, gymPaymentMethodId: String(res.paymentMethods[0].id) }));
        }
      })
      .catch((err) => setError(err.message));
  }

  useEffect(() => {
    loadPortal();
  }, []);

  if (error) return <main><div className="panel">{error}</div></main>;
  if (!data) return <main><div className="panel">Cargando tu membresía...</div></main>;

  const { client, membership, payments, notifications, paymentMethods = [], paymentRequests = [] } = data;
  const computed = membership?.computed || { status: 'no_membership', color: 'red', daysRemaining: 0, progressPercent: 0 };
  const pillClass = computed.color === 'green' ? 'pill-green' : computed.color === 'yellow' ? 'pill-yellow' : 'pill-red';

  return (
    <main>
      <header className="top">
        <div>
          <div className="eyebrow">PORTAL PERSONAL / TITAN SPORT</div>
          <h1>Mi membresía</h1>
          <p>Consulta tu acceso digital y tus pagos.</p>
        </div>
        <button className="btn" onClick={logout}>Cerrar sesión</button>
      </header>

      <div className="client-card">
        {computed.status === 'expired' && (
          <div className="pill pill-red" style={{ marginBottom: 14, display: 'block', padding: '10px 14px', borderRadius: 10 }}>
            MEMBRESÍA VENCIDA — Acércate a recepción para renovar tu mensualidad.
          </div>
        )}
        {computed.status === 'no_membership' && (
          <div className="pill pill-yellow" style={{ marginBottom: 14, display: 'block', padding: '10px 14px', borderRadius: 10 }}>
            PENDIENTE DE PAGO — Tu cuenta está creada. Completa tu primera mensualidad en el gimnasio.
          </div>
        )}
        {(computed.status === 'active' || computed.status === 'expiring_soon') && computed.daysRemaining <= 7 && (
          <div className="pill pill-yellow" style={{ marginBottom: 14, display: 'block', padding: '10px 14px', borderRadius: 10 }}>
            AVISO DE VENCIMIENTO — Te quedan {computed.daysRemaining} día(s) de membresía.
          </div>
        )}
        <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
          <img
            src={client.photoUrl || '/assets/titan-athletes-hero.png'}
            alt="TITAN SPORT"
            style={{ width: 82, height: 82, objectFit: 'cover', borderRadius: 15, border: '1px solid #5a1b27' }}
          />
          <div>
            <div className="eyebrow">MEMBRESÍA DIGITAL · {client.gymName.toUpperCase()}</div>
            <h2 style={{ margin: '4px 0' }}>{client.fullName}</h2>
            <p style={{ margin: 0, color: 'var(--muted)' }}>
              Doc: {client.maskedDocument} · {membership?.plan_name_snapshot || 'Sin plan activo'}
            </p>
          </div>
        </div>

        <div style={{ fontSize: 44, fontWeight: 850, letterSpacing: -2, color: '#ff5369', marginTop: 18 }}>
          {computed.daysRemaining} <span style={{ fontSize: 16, color: '#c2c6ce', letterSpacing: 0 }}>días restantes</span>
        </div>
        <div className="bar" style={{ height: 9, marginTop: 8 }}>
          <span style={{ width: `${computed.progressPercent}%` }} />
        </div>

        <div className="client-grid">
          <div className="client-info">
            <small>FECHA DE INICIO</small>
            <b>{membership ? new Date(membership.starts_at).toLocaleString('es-CO') : '—'}</b>
          </div>
          <div className="client-info">
            <small>FECHA Y HORA DE VENCIMIENTO</small>
            <b>{membership ? new Date(membership.ends_at).toLocaleString('es-CO') : '—'}</b>
          </div>
          <div className="client-info">
            <small>VALOR PAGADO</small>
            <b>{membership ? `$${Number(membership.price_cop).toLocaleString('es-CO')} COP` : '—'}</b>
          </div>
          <div className="client-info">
            <small>ESTADO</small>
            <span className={`pill ${pillClass}`}>{computed.status.toUpperCase()}</span>
          </div>
        </div>
      </div>

      <div className="panel" style={{ maxWidth: 680, margin: '20px auto' }}>
        <h2>Historial de pagos</h2>
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr><th>COMPROBANTE</th><th>FECHA</th><th>MÉTODO</th><th>VALOR</th></tr>
            </thead>
            <tbody>
              {payments.length === 0 ? (
                <tr><td colSpan="4">No hay pagos registrados.</td></tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id}>
                    <td>{p.receipt_code}</td>
                    <td>{new Date(p.paid_at).toLocaleDateString('es-CO')}</td>
                    <td>{p.payment_method}</td>
                    <td>${Number(p.amount_cop).toLocaleString('es-CO')} COP</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {paymentMethods.length > 0 && (
        <div className="panel" style={{ maxWidth: 680, margin: '20px auto' }}>
          <h2>Opciones de pago de {client.gymName}</h2>
          <div className="client-grid" style={{ marginTop: 12 }}>
            {paymentMethods.map((m) => (
              <div key={m.id} className="client-info" style={{ display: 'grid', gap: 6 }}>
                <b>{m.name}</b>
                {m.holder_name && <small>Titular: {m.holder_name}</small>}
                {m.account_or_phone && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <small>Cuenta/Cel: <b>{m.account_or_phone}</b></small>
                    <button className="btn" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => navigator.clipboard.writeText(m.account_or_phone)}>
                      Copiar
                    </button>
                  </div>
                )}
                {m.qr_image_data && (
                  <img src={m.qr_image_data} alt={`QR ${m.name}`} style={{ width: 120, height: 120, objectFit: 'contain', borderRadius: 8, background: '#fff', padding: 4 }} />
                )}
                {m.instructions && <small>{m.instructions}</small>}
              </div>
            ))}
          </div>
        </div>
      )}

      {paymentMethods.length > 0 && (
        <div className="panel" style={{ maxWidth: 680, margin: '20px auto' }}>
          <h2>Enviar comprobante de pago</h2>
          <p style={{ color: 'var(--muted)', fontSize: 12, marginTop: 4 }}>
            Tu solicitud quedará en estado PENDIENTE hasta que el gimnasio valide el comprobante.
          </p>
          {reqMsg && <div className="pill pill-green" style={{ marginBottom: 10, display: 'block', padding: '8px 12px', borderRadius: 8 }}>{reqMsg}</div>}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setReqMsg('');
              setSubmitting(true);
              try {
                await apiRequest('/client-portal/payment-requests', {
                  method: 'POST',
                  body: {
                    gymPaymentMethodId: Number(reqForm.gymPaymentMethodId),
                    amountCop: Number(reqForm.amountCop),
                    durationDays: Number(reqForm.durationDays),
                    referenceNote: reqForm.referenceNote,
                    receiptImageData: reqForm.receiptImageData
                  }
                });
                setReqMsg('Comprobante enviado correctamente. Estado: PENDIENTE.');
                setReqForm((f) => ({ ...f, referenceNote: '', receiptImageData: '' }));
                loadPortal();
              } catch (err) {
                setReqMsg(err.message);
              } finally {
                setSubmitting(false);
              }
            }}
            className="form-grid"
            style={{ marginTop: 12 }}
          >
            <div className="field">
              <label>Método de pago *</label>
              <select required value={reqForm.gymPaymentMethodId} onChange={(e) => setReqForm({ ...reqForm, gymPaymentMethodId: e.target.value })}>
                {paymentMethods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            <div className="field"><label>Importe pagado (COP) *</label><input type="number" min="1" required value={reqForm.amountCop} onChange={(e) => setReqForm({ ...reqForm, amountCop: e.target.value })} /></div>
            <div className="field"><label>Días solicitados *</label><input type="number" min="1" required value={reqForm.durationDays} onChange={(e) => setReqForm({ ...reqForm, durationDays: e.target.value })} /></div>
            <div className="field"><label>Referencia u observación</label><input value={reqForm.referenceNote} onChange={(e) => setReqForm({ ...reqForm, referenceNote: e.target.value })} placeholder="Ej. Ref Nequi 1234" /></div>
            <div className="field full">
              <label>Imagen del comprobante (PNG/JPG/WEBP) *</label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                required
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => setReqForm((prev) => ({ ...prev, receiptImageData: String(reader.result || '') }));
                  reader.readAsDataURL(file);
                }}
              />
            </div>
            <div className="field full">
              <button type="submit" className="btn primary" disabled={submitting}>
                {submitting ? 'Enviando...' : 'Enviar comprobante'}
              </button>
            </div>
          </form>
        </div>
      )}

      {paymentRequests.length > 0 && (
        <div className="panel" style={{ maxWidth: 680, margin: '20px auto' }}>
          <h2>Mis solicitudes de pago</h2>
          <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
            {paymentRequests.map((r) => (
              <div key={r.id} className="client-info" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div>
                  <b>{r.payment_method_name} · ${Number(r.amount_cop).toLocaleString('es-CO')} COP ({r.duration_days}d)</b>
                  <small>{r.rejection_reason ? `Motivo rechazo: ${r.rejection_reason}` : (r.reference_note || new Date(r.created_at).toLocaleString('es-CO'))}</small>
                </div>
                <span className={`pill ${r.status === 'approved' ? 'pill-green' : r.status === 'rejected' ? 'pill-red' : 'pill-yellow'}`}>
                  {r.status.toUpperCase()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {notifications.length > 0 && (
        <div className="panel" style={{ maxWidth: 680, margin: '20px auto' }}>
          <h2>Notificaciones</h2>
          <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
            {notifications.map((n) => (
              <div key={n.id} className="client-info">
                <b>{n.title}</b>
                <small>{n.message}</small>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
