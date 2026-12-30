import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';

export default function GymAdminPage() {
  const { user, logout } = useAuth();
  const isOwner = user.role === 'owner' || user.role === 'superadmin';
  const [tab, setTab] = useState(() => (localStorage.getItem('titan_selected_payment_method') && isOwner ? 'saas-subscription' : 'dashboard'));
  const [saasInfo, setSaasInfo] = useState(null);
  const [selectedSaasMethodId, setSelectedSaasMethodId] = useState('');
  const [saasReceiptForm, setSaasReceiptForm] = useState({ amountCop: '', referenceNote: '', receiptImageData: '' });
  const [stats, setStats] = useState(null);
  const [clients, setClients] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [accountFilter, setAccountFilter] = useState('all');
  const [accountSearch, setAccountSearch] = useState('');
  const [selectedClient, setSelectedClient] = useState(null);
  const [confirmDeleteClient, setConfirmDeleteClient] = useState(null);
  const [plans, setPlans] = useState([]);
  const [gymMethods, setGymMethods] = useState([]);
  const [paymentRequests, setPaymentRequests] = useState([]);
  const [rejectingReq, setRejectingReq] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [showMethodModal, setShowMethodModal] = useState(false);
  const [editingMethod, setEditingMethod] = useState(null);
  const [methodForm, setMethodForm] = useState({
    name: '', methodType: 'billetera', holderName: '', accountOrPhone: '',
    accountType: '', bankOrEntity: '', qrImageData: '', instructions: ''
  });
  const [payments, setPayments] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [msg, setMsg] = useState('');

  const [showClientModal, setShowClientModal] = useState(false);
  const [clientForm, setClientForm] = useState({
    fullName: '', documentNumber: '', phone: '', email: '', birthDate: '', address: '', notes: '', portalPassword: ''
  });

  const [showPayModal, setShowPayModal] = useState(false);
  const [gymUuid, setGymUuid] = useState('');
  const [payForm, setPayForm] = useState({
    clientId: '',
    amountCop: '80000',
    durationDays: '30',
    startsAt: new Date().toISOString().slice(0, 10),
    paymentMethod: 'efectivo',
    notes: ''
  });

  const [showPlanModal, setShowPlanModal] = useState(false);
  const [planForm, setPlanForm] = useState({ name: '', durationType: 'months', durationValue: 1, priceCop: 80000, description: '' });

  async function loadAll() {
    const [s, c, acc, pl, py, nf] = await Promise.all([
      apiRequest('/dashboard/stats'),
      apiRequest(`/clients?search=${encodeURIComponent(search)}&status=${statusFilter}`),
      apiRequest(`/clients/accounts?search=${encodeURIComponent(accountSearch)}&filter=${accountFilter}`),
      apiRequest('/memberships/plans'),
      apiRequest('/payments'),
      apiRequest('/notifications')
    ]);
    setStats(s);
    setClients(c);
    setAccounts(acc);
    setPlans(pl);
    setPayments(py);
    setNotifications(nf);
    if (isOwner) {
      const [emp, gInfo, gMethods, pReqs, sInfo] = await Promise.all([
        apiRequest('/owner/employees'),
        apiRequest('/owner/gym-info'),
        apiRequest('/owner/payment-methods'),
        apiRequest('/owner/payment-requests'),
        apiRequest('/owner/saas-subscription')
      ]);
      setEmployees(emp);
      setGymUuid(gInfo.uuid || '');
      setGymMethods(gMethods);
      setPaymentRequests(pReqs);
      setSaasInfo(sInfo);
      const preferred = localStorage.getItem('titan_selected_payment_method');
      if (preferred && sInfo?.saasPaymentMethods?.length > 0) {
        const match = sInfo.saasPaymentMethods.find((m) => m.name.toLowerCase().includes(preferred.toLowerCase()));
        if (match) setSelectedSaasMethodId(String(match.id));
        localStorage.removeItem('titan_selected_payment_method');
      }
    }
  }

  useEffect(() => {
    loadAll().catch(console.error);
  }, [search, statusFilter, accountSearch, accountFilter]);

  async function handleCreateClient(e) {
    e.preventDefault();
    setMsg('');
    try {
      await apiRequest('/clients', { method: 'POST', body: clientForm });
      setShowClientModal(false);
      setClientForm({ fullName: '', documentNumber: '', phone: '', email: '', birthDate: '', address: '', notes: '', portalPassword: '' });
      setMsg('Cliente registrado exitosamente.');
      loadAll();
    } catch (err) {
      setMsg(err.message);
    }
  }

  async function handleRecordPayment(e) {
    e.preventDefault();
    setMsg('');
    try {
      const res = await apiRequest('/payments', {
        method: 'POST',
        body: {
          clientId: Number(payForm.clientId),
          amountCop: Number(payForm.amountCop),
          durationDays: Number(payForm.durationDays),
          startsAt: payForm.startsAt,
          paymentMethod: payForm.paymentMethod,
          notes: payForm.notes,
          idempotencyKey: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
        }
      });
      setShowPayModal(false);
      setMsg(`Pago registrado. Comprobante: ${res.receiptCode}`);
      loadAll();
    } catch (err) {
      setMsg(err.message);
    }
  }

  async function handleCreatePlan(e) {
    e.preventDefault();
    await apiRequest('/memberships/plans', {
      method: 'POST',
      body: { ...planForm, durationValue: Number(planForm.durationValue), priceCop: Number(planForm.priceCop) }
    });
    setShowPlanModal(false);
    loadAll();
  }

  function pillClass(color) {
    if (color === 'green') return 'pill-green';
    if (color === 'yellow') return 'pill-yellow';
    return 'pill-red';
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <img src="/assets/titan-athletes-hero.png" alt="Logo TITAN SPORT" />
          <div><strong>TITAN SPORT</strong><small>GYM MANAGEMENT</small></div>
        </div>
        <div className="gym-chip"><span>GIMNASIO</span><b>{user.gymName}</b></div>
        <div className="nav-label">MENÚ PRINCIPAL</div>
        <nav className="nav">
          <button className={tab === 'dashboard' ? 'active' : ''} onClick={() => setTab('dashboard')}>Resumen</button>
          <button className={tab === 'clients' ? 'active' : ''} onClick={() => setTab('clients')}>Clientes</button>
          <button className={tab === 'accounts' ? 'active' : ''} onClick={() => setTab('accounts')}>Gestión de cuentas</button>
          <button className={tab === 'plans' ? 'active' : ''} onClick={() => setTab('plans')}>Membresías</button>
          <button className={tab === 'payments' ? 'active' : ''} onClick={() => setTab('payments')}>Pagos</button>
          <button className={tab === 'notifications' ? 'active' : ''} onClick={() => setTab('notifications')}>
            Notificaciones ({notifications.filter((n) => !n.is_read).length})
          </button>
          {isOwner && <button className={tab === 'employees' ? 'active' : ''} onClick={() => setTab('employees')}>Empleados</button>}
          {isOwner && <button className={tab === 'saas-subscription' ? 'active' : ''} onClick={() => setTab('saas-subscription')}>Mi suscripción</button>}
          {isOwner && <button className={tab === 'payment-config' ? 'active' : ''} onClick={() => setTab('payment-config')}>Configuración de pagos</button>}
          {isOwner && (
            <button className={tab === 'validate-payments' ? 'active' : ''} onClick={() => setTab('validate-payments')}>
              Validar pagos ({paymentRequests.filter((r) => r.status === 'pending').length})
            </button>
          )}
        </nav>
        <div className="side-bottom">
          <div className="user">
            <div className="avatar">{user.fullName?.[0] || 'A'}</div>
            <div><b>{user.fullName}</b><small>{isOwner ? 'Propietario' : 'Recepcionista'}</small></div>
          </div>
          <button className="btn" onClick={logout}>Cerrar sesión</button>
        </div>
      </aside>

      <main>
        <header className="top">
          <div>
            <div className="eyebrow">PANEL DE CONTROL / {user.gymName.toUpperCase()}</div>
            <h1>{tab === 'dashboard' ? 'Resumen general' : tab.toUpperCase()}</h1>
          </div>
          <div className="top-actions">
            <button className="btn" onClick={() => setShowPayModal(true)}>+ Registrar pago</button>
            <button className="btn primary" onClick={() => setShowClientModal(true)}>+ Registrar cliente</button>
          </div>
        </header>

        {msg && <div className="panel" style={{ marginBottom: 16, borderColor: 'var(--red)' }}>{msg}</div>}

        {isOwner && gymUuid && (
          <div className="panel" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <b style={{ fontSize: 13 }}>Enlace exclusivo de registro para tus clientes</b>
              <div style={{ color: 'var(--muted)', fontSize: 12 }}>{`${window.location.origin}/?gym=${gymUuid}`}</div>
            </div>
            <button
              className="btn"
              onClick={() => {
                navigator.clipboard.writeText(`${window.location.origin}/?gym=${gymUuid}`);
                setMsg('Enlace de registro copiado al portapapeles.');
              }}
            >
              Copiar enlace
            </button>
          </div>
        )}

        {tab === 'dashboard' && (
          <>
            <div className="cards">
              <div className="stat"><div className="stat-top">Clientes registrados</div><strong>{stats?.totalClients ?? 0}</strong><small>Nuevos este mes: {stats?.newThisMonth ?? 0}</small></div>
              <div className="stat"><div className="stat-top">Membresías activas</div><strong>{stats?.activeMemberships ?? 0}</strong><small style={{ color: 'var(--green)' }}>Al día</small></div>
              <div className="stat"><div className="stat-top">Por vencer</div><strong>{stats?.expiringSoon ?? 0}</strong><small style={{ color: 'var(--yellow)' }}>Próximos 3 días</small></div>
              <div className="stat"><div className="stat-top">Ingresos del mes</div><strong>${Number(stats?.monthlyRevenue ?? 0).toLocaleString('es-CO')}</strong><small>Hoy: ${Number(stats?.dailyRevenue ?? 0).toLocaleString('es-CO')}</small></div>
            </div>
          </>
        )}

        {(tab === 'dashboard' || tab === 'clients') && (
          <div className="panel">
            <div className="panel-head">
              <div><h2>Clientes y vencimientos</h2><div className="panel-sub">Aislamiento por gimnasio activo</div></div>
              <div style={{ display: 'flex', gap: 8 }}>
                <select className="search" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="all">Todos los estados</option>
                  <option value="active">Activos (Verde)</option>
                  <option value="expiring_soon">Por vencer (Amarillo)</option>
                  <option value="expired">Vencidos (Rojo)</option>
                  <option value="no_membership">Pendientes de pago</option>
                </select>
                <input className="search" placeholder="Buscar nombre o documento..." value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>CLIENTE</th><th>DOCUMENTO</th><th>PLAN</th><th>VENCE</th><th>DÍAS</th><th>ESTADO</th><th>ACCIONES</th></tr></thead>
                <tbody>
                  {clients.length === 0 ? (
                    <tr><td colSpan="7">No hay clientes registrados.</td></tr>
                  ) : (
                    clients.map((c) => (
                      <tr key={c.id}>
                        <td><b>{c.full_name}</b><br /><small style={{ color: 'var(--muted)' }}>{c.email || c.phone}</small></td>
                        <td>{c.document_number}</td>
                        <td>{c.plan_name_snapshot || 'Sin plan'}</td>
                        <td>{c.ends_at ? new Date(c.ends_at).toLocaleDateString('es-CO') : '—'}</td>
                        <td><b>{c.computed_status.daysRemaining}</b></td>
                        <td><span className={`pill ${pillClass(c.computed_status.color)}`}>{c.computed_status.status.toUpperCase()}</span></td>
                        <td style={{ display: 'flex', gap: 6 }}>
                          <button className="btn" onClick={() => apiRequest(`/clients/${c.id}`).then(setSelectedClient)}>Detalles</button>
                          <button className="btn" onClick={() => { setPayForm((p) => ({ ...p, clientId: String(c.id) })); setShowPayModal(true); }}>Pagar</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'accounts' && (
          <div className="panel">
            <div className="panel-head">
              <div><h2>Gestión de cuentas e inactividad</h2><div className="panel-sub">Control independiente de acceso vs. membresía</div></div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select className="search" value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)}>
                  <option value="all">Todas las cuentas</option>
                  <option value="active">Activas</option>
                  <option value="deactivated">Desactivadas</option>
                  <option value="never">Nunca han iniciado sesión</option>
                </select>
                <input className="search" placeholder="Buscar nombre o correo..." value={accountSearch} onChange={(e) => setAccountSearch(e.target.value)} />
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>CLIENTE</th><th>ÚLTIMO ACCESO</th><th>INACTIVIDAD</th><th>CUENTA</th><th>MEMBRESÍA</th><th>ACCIONES</th></tr></thead>
                <tbody>
                  {accounts.length === 0 ? (
                    <tr><td colSpan="6">No hay cuentas de clientes registradas.</td></tr>
                  ) : (
                    accounts.map((a) => (
                      <tr key={a.user_id}>
                        <td><b>{a.full_name}</b><br /><small style={{ color: 'var(--muted)' }}>{a.email}</small></td>
                        <td>{a.last_login_at ? new Date(a.last_login_at).toLocaleString('es-CO') : 'Nunca'}</td>
                        <td><span className={`pill ${a.inactivity.color === 'green' ? 'pill-green' : a.inactivity.color === 'yellow' ? 'pill-yellow' : 'pill-red'}`}>{a.inactivity.label}{a.inactivity.daysSinceLogin !== null ? ` (${a.inactivity.daysSinceLogin}d)` : ''}</span></td>
                        <td><span className={`pill ${a.account_status === 'active' ? 'pill-green' : 'pill-red'}`}>{a.account_status.toUpperCase()}</span></td>
                        <td><span className={`pill ${pillClass(a.membership.color)}`}>{a.membership.status.toUpperCase()}</span></td>
                        <td style={{ display: 'flex', gap: 6 }}>
                          <button
                            className="btn"
                            onClick={async () => {
                              await apiRequest(`/clients/${a.client_id}/account-status`, {
                                method: 'PATCH',
                                body: { action: a.account_status === 'active' ? 'deactivate' : 'reactivate' }
                              });
                              loadAll();
                            }}
                          >
                            {a.account_status === 'active' ? 'Desactivar' : 'Reactivar'}
                          </button>
                          <button className="btn" onClick={() => setConfirmDeleteClient(a)}>Eliminar</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'plans' && (
          <div className="panel">
            <div className="panel-head">
              <h2>Planes de membresía</h2>
              {isOwner && <button className="btn primary" onClick={() => setShowPlanModal(true)}>+ Nuevo plan</button>}
            </div>
            <div className="cards" style={{ marginBottom: 0 }}>
              {plans.map((p) => (
                <div key={p.id} className="stat">
                  <div className="stat-top">{p.name}</div>
                  <strong>${Number(p.price_cop).toLocaleString('es-CO')}</strong>
                  <small>{p.duration_value} {p.duration_type === 'months' ? 'mes(es)' : 'día(s)'}</small>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'payments' && (
          <div className="panel">
            <div className="panel-head"><h2>Historial de pagos</h2></div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>RECIBO</th><th>CLIENTE</th><th>PLAN</th><th>MÉTODO</th><th>VALOR</th><th>FECHA</th></tr></thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td>{p.receipt_code}</td>
                      <td>{p.client_name}</td>
                      <td>{p.plan_name_snapshot}</td>
                      <td>{p.payment_method}</td>
                      <td>${Number(p.amount_cop).toLocaleString('es-CO')} COP</td>
                      <td>{new Date(p.paid_at).toLocaleString('es-CO')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'notifications' && (
          <div className="panel">
            <div className="panel-head"><h2>Centro de notificaciones</h2></div>
            <div style={{ display: 'grid', gap: 10 }}>
              {notifications.map((n) => (
                <div key={n.id} className="client-info">
                  <b>{n.title}</b>
                  <small>{n.message}</small>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'employees' && isOwner && (
          <div className="panel">
            <div className="panel-head"><h2>Empleados del gimnasio</h2></div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>NOMBRE</th><th>CORREO</th><th>ESTADO</th></tr></thead>
                <tbody>
                  {employees.map((e) => (
                    <tr key={e.id}>
                      <td>{e.full_name}</td>
                      <td>{e.email}</td>
                      <td><span className={`pill ${e.is_active ? 'pill-green' : 'pill-red'}`}>{e.is_active ? 'ACTIVO' : 'INACTIVO'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {showClientModal && (
          <div className="modal-back">
            <div className="modal">
              <h2>Registrar cliente</h2>
              <form onSubmit={handleCreateClient} className="form-grid" style={{ marginTop: 12 }}>
                <div className="field full"><label>Nombre completo</label><input required value={clientForm.fullName} onChange={(e) => setClientForm({ ...clientForm, fullName: e.target.value })} /></div>
                <div className="field"><label>Documento de identidad *</label><input required value={clientForm.documentNumber} onChange={(e) => setClientForm({ ...clientForm, documentNumber: e.target.value })} /></div>
                <div className="field"><label>Teléfono *</label><input required value={clientForm.phone} onChange={(e) => setClientForm({ ...clientForm, phone: e.target.value })} /></div>
                <div className="field"><label>Correo electrónico</label><input type="email" value={clientForm.email} onChange={(e) => setClientForm({ ...clientForm, email: e.target.value })} /></div>
                <div className="field"><label>Fecha de nacimiento</label><input type="date" value={clientForm.birthDate} onChange={(e) => setClientForm({ ...clientForm, birthDate: e.target.value })} /></div>
                <div className="field full"><label>Contraseña portal (opcional, solo si tendrá acceso)</label><input type="password" value={clientForm.portalPassword} onChange={(e) => setClientForm({ ...clientForm, portalPassword: e.target.value })} /></div>
                <div className="modal-actions field full">
                  <button type="button" className="btn" onClick={() => setShowClientModal(false)}>Cancelar</button>
                  <button type="submit" className="btn primary">Guardar cliente</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {showPayModal && (
          <div className="modal-back">
            <div className="modal">
              <h2>Registrar pago y mensualidad</h2>
              <form onSubmit={handleRecordPayment} className="form-grid" style={{ marginTop: 12 }}>
                <div className="field full">
                  <label>Cliente *</label>
                  <select required value={payForm.clientId} onChange={(e) => setPayForm({ ...payForm, clientId: e.target.value })}>
                    <option value="">Selecciona un cliente...</option>
                    {clients.map((c) => <option key={c.id} value={c.id}>{c.full_name} ({c.document_number})</option>)}
                  </select>
                </div>
                <div className="field"><label>Valor pagado (COP) *</label><input type="number" min="1" required value={payForm.amountCop} onChange={(e) => setPayForm({ ...payForm, amountCop: e.target.value })} /></div>
                <div className="field"><label>Días contratados *</label><input type="number" min="1" required value={payForm.durationDays} onChange={(e) => setPayForm({ ...payForm, durationDays: e.target.value })} placeholder="Ej. 30" /></div>
                <div className="field"><label>Fecha de inicio *</label><input type="date" required value={payForm.startsAt} onChange={(e) => setPayForm({ ...payForm, startsAt: e.target.value })} /></div>
                <div className="field">
                  <label>Método de pago *</label>
                  <select value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}>
                    <option value="efectivo">Efectivo</option>
                    <option value="nequi">Nequi</option>
                    <option value="daviplata">Daviplata</option>
                    <option value="transferencia">Transferencia</option>
                    <option value="tarjeta">Tarjeta</option>
                    <option value="otros">Otros</option>
                  </select>
                </div>
                <div className="field full"><label>Observaciones (opcional)</label><input value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} placeholder="Ej. Renovación mensual" /></div>
                <div className="modal-actions field full">
                  <button type="button" className="btn" onClick={() => setShowPayModal(false)}>Cancelar</button>
                  <button type="submit" className="btn primary">Registrar pago</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {showPlanModal && (
          <div className="modal-back">
            <div className="modal">
              <h2>Crear plan de membresía</h2>
              <form onSubmit={handleCreatePlan} className="form-grid" style={{ marginTop: 12 }}>
                <div className="field full"><label>Nombre del plan</label><input required value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} /></div>
                <div className="field">
                  <label>Tipo de duración</label>
                  <select value={planForm.durationType} onChange={(e) => setPlanForm({ ...planForm, durationType: e.target.value })}>
                    <option value="days">Días</option>
                    <option value="months">Meses calendario</option>
                  </select>
                </div>
                <div className="field"><label>Cantidad</label><input type="number" min="1" required value={planForm.durationValue} onChange={(e) => setPlanForm({ ...planForm, durationValue: e.target.value })} /></div>
                <div className="field full"><label>Precio (COP)</label><input type="number" min="0" required value={planForm.priceCop} onChange={(e) => setPlanForm({ ...planForm, priceCop: e.target.value })} /></div>
                <div className="modal-actions field full">
                  <button type="button" className="btn" onClick={() => setShowPlanModal(false)}>Cancelar</button>
                  <button type="submit" className="btn primary">Guardar plan</button>
                </div>
              </form>
            </div>
          </div>
        )}
        {selectedClient && (
          <div className="modal-back">
            <div className="modal">
              <h2>Ficha de {selectedClient.client.full_name}</h2>
              <div className="client-grid" style={{ marginTop: 12 }}>
                <div className="client-info"><small>DOCUMENTO</small><b>{selectedClient.client.document_number}</b></div>
                <div className="client-info"><small>TELÉFONO</small><b>{selectedClient.client.phone || '—'}</b></div>
                <div className="client-info"><small>CORREO</small><b>{selectedClient.client.email || '—'}</b></div>
                <div className="client-info"><small>REGISTRADO</small><b>{new Date(selectedClient.client.registered_at).toLocaleDateString('es-CO')}</b></div>
              </div>
              <h3 style={{ marginTop: 18, marginBottom: 8 }}>Historial de pagos ({selectedClient.payments.length})</h3>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>RECIBO</th><th>MÉTODO</th><th>VALOR</th><th>FECHA</th></tr></thead>
                  <tbody>
                    {selectedClient.payments.map((p) => (
                      <tr key={p.id}>
                        <td>{p.receipt_code}</td>
                        <td>{p.payment_method}</td>
                        <td>${Number(p.amount_cop).toLocaleString('es-CO')} COP</td>
                        <td>{new Date(p.paid_at).toLocaleDateString('es-CO')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="modal-actions">
                <button className="btn" onClick={() => setSelectedClient(null)}>Cerrar</button>
              </div>
            </div>
          </div>
        )}

        {confirmDeleteClient && (
          <div className="modal-back">
            <div className="modal">
              <h2>Confirmar eliminación lógica</h2>
              <p style={{ color: 'var(--silver)', fontSize: 13 }}>
                Se desactivará la cuenta de <b>{confirmDeleteClient.full_name}</b> y se bloqueará su acceso. Sus pagos y membresías anteriores se conservarán intactos en el historial financiero.
              </p>
              <div className="modal-actions">
                <button className="btn" onClick={() => setConfirmDeleteClient(null)}>Cancelar</button>
                <button
                  className="btn primary"
                  onClick={async () => {
                    await apiRequest(`/clients/${confirmDeleteClient.client_id}`, { method: 'DELETE' });
                    setConfirmDeleteClient(null);
                    setMsg('Cuenta eliminada lógicamente (historial financiero conservado).');
                    loadAll();
                  }}
                >
                  Confirmar eliminación
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'payment-config' && isOwner && (
          <div className="panel">
            <div className="panel-head">
              <div><h2>Configuración de métodos de pago</h2><div className="panel-sub">Cuentas bancarias, billeteras digitales y códigos QR visibles para tus clientes</div></div>
              <button
                className="btn primary"
                onClick={() => {
                  setEditingMethod(null);
                  setMethodForm({ name: '', methodType: 'billetera', holderName: '', accountOrPhone: '', accountType: '', bankOrEntity: '', qrImageData: '', instructions: '' });
                  setShowMethodModal(true);
                }}
              >
                + Agregar método
              </button>
            </div>
            <div className="cards" style={{ marginBottom: 0 }}>
              {gymMethods.length === 0 ? (
                <p style={{ color: 'var(--muted)' }}>No has configurado métodos de pago aún.</p>
              ) : (
                gymMethods.map((m) => (
                  <div key={m.id} className="stat" style={{ display: 'grid', gap: 8 }}>
                    <div className="stat-top">
                      <b>{m.name} ({m.method_type})</b>
                      <span className={`pill ${m.is_active ? 'pill-green' : 'pill-red'}`}>{m.is_active ? 'ACTIVO' : 'INACTIVO'}</span>
                    </div>
                    <small>Titular: {m.holder_name || '—'}</small>
                    <small>Cuenta / Celular: <b>{m.account_or_phone || '—'}</b></small>
                    {m.qr_image_data && (
                      <img src={m.qr_image_data} alt={`QR ${m.name}`} style={{ width: 110, height: 110, objectFit: 'contain', borderRadius: 8, background: '#fff', padding: 4 }} />
                    )}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                      <button
                        className="btn"
                        onClick={() => {
                          setEditingMethod(m);
                          setMethodForm({
                            name: m.name,
                            methodType: m.method_type,
                            holderName: m.holder_name || '',
                            accountOrPhone: m.account_or_phone || '',
                            accountType: m.account_type || '',
                            bankOrEntity: m.bank_or_entity || '',
                            qrImageData: m.qr_image_data || '',
                            instructions: m.instructions || ''
                          });
                          setShowMethodModal(true);
                        }}
                      >
                        Editar
                      </button>
                      <button
                        className="btn"
                        onClick={async () => {
                          await apiRequest(`/owner/payment-methods/${m.id}`, { method: 'PATCH', body: { isActive: m.is_active ? 0 : 1 } });
                          loadAll();
                        }}
                      >
                        {m.is_active ? 'Desactivar' : 'Activar'}
                      </button>
                      <button
                        className="btn"
                        onClick={async () => {
                          await apiRequest(`/owner/payment-methods/${m.id}`, { method: 'DELETE' });
                          loadAll();
                        }}
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {showMethodModal && (
          <div className="modal-back">
            <div className="modal">
              <h2>{editingMethod ? 'Editar método de pago' : 'Nuevo método de pago'}</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (editingMethod) {
                    await apiRequest(`/owner/payment-methods/${editingMethod.id}`, { method: 'PATCH', body: methodForm });
                  } else {
                    await apiRequest('/owner/payment-methods', { method: 'POST', body: methodForm });
                  }
                  setShowMethodModal(false);
                  setMsg('Método de pago guardado.');
                  loadAll();
                }}
                className="form-grid"
                style={{ marginTop: 12 }}
              >
                <div className="field"><label>Nombre *</label><input required value={methodForm.name} onChange={(e) => setMethodForm({ ...methodForm, name: e.target.value })} placeholder="Ej. Nequi, Bancolombia" /></div>
                <div className="field">
                  <label>Tipo *</label>
                  <select value={methodForm.methodType} onChange={(e) => setMethodForm({ ...methodForm, methodType: e.target.value })}>
                    <option value="billetera">Billetera digital</option>
                    <option value="banco">Banco</option>
                    <option value="otro">Otro</option>
                  </select>
                </div>
                <div className="field"><label>Titular</label><input value={methodForm.holderName} onChange={(e) => setMethodForm({ ...methodForm, holderName: e.target.value })} /></div>
                <div className="field"><label>Número de cuenta o celular</label><input value={methodForm.accountOrPhone} onChange={(e) => setMethodForm({ ...methodForm, accountOrPhone: e.target.value })} /></div>
                <div className="field"><label>Banco o entidad</label><input value={methodForm.bankOrEntity} onChange={(e) => setMethodForm({ ...methodForm, bankOrEntity: e.target.value })} /></div>
                <div className="field"><label>Tipo de cuenta</label><input value={methodForm.accountType} onChange={(e) => setMethodForm({ ...methodForm, accountType: e.target.value })} placeholder="Ahorros / Corriente" /></div>
                <div className="field full">
                  <label>Imagen QR (PNG/JPG)</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => setMethodForm((prev) => ({ ...prev, qrImageData: String(reader.result || '') }));
                      reader.readAsDataURL(file);
                    }}
                  />
                </div>
                <div className="field full"><label>Instrucciones adicionales</label><input value={methodForm.instructions} onChange={(e) => setMethodForm({ ...methodForm, instructions: e.target.value })} /></div>
                <div className="modal-actions field full">
                  <button type="button" className="btn" onClick={() => setShowMethodModal(false)}>Cancelar</button>
                  <button type="submit" className="btn primary">Guardar método</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {tab === 'validate-payments' && isOwner && (
          <div className="panel">
            <div className="panel-head">
              <div><h2>Validar pagos y comprobantes</h2><div className="panel-sub">Aprueba o rechaza los comprobantes enviados por tus clientes</div></div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>CLIENTE</th><th>MÉTODO / IMPORTE</th><th>COMPROBANTE</th><th>ESTADO</th><th>ACCIONES</th></tr></thead>
                <tbody>
                  {paymentRequests.length === 0 ? (
                    <tr><td colSpan="5">No hay solicitudes de pago.</td></tr>
                  ) : (
                    paymentRequests.map((r) => (
                      <tr key={r.id}>
                        <td><b>{r.client_name}</b><br /><small style={{ color: 'var(--muted)' }}>{r.client_email}</small></td>
                        <td><b>{r.payment_method_name}</b><br /><small>${Number(r.amount_cop).toLocaleString('es-CO')} COP · {r.duration_days}d</small></td>
                        <td>
                          {r.receipt_image_data && (
                            <img src={r.receipt_image_data} alt="Comprobante" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)' }} />
                          )}
                        </td>
                        <td>
                          <span className={`pill ${r.status === 'approved' ? 'pill-green' : r.status === 'rejected' ? 'pill-red' : 'pill-yellow'}`}>
                            {r.status.toUpperCase()}
                          </span>
                        </td>
                        <td style={{ display: 'flex', gap: 6 }}>
                          {r.status === 'pending' && (
                            <>
                              <button
                                className="btn primary"
                                onClick={async () => {
                                  await apiRequest(`/owner/payment-requests/${r.id}/approve`, { method: 'POST' });
                                  setMsg('Pago aprobado y membresía activada.');
                                  loadAll();
                                }}
                              >
                                Aprobar
                              </button>
                              <button
                                className="btn"
                                onClick={() => { setRejectingReq(r); setRejectReason(''); }}
                              >
                                Rechazar
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {rejectingReq && (
          <div className="modal-back">
            <div className="modal">
              <h2>Rechazar comprobante</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiRequest(`/owner/payment-requests/${rejectingReq.id}/reject`, {
                    method: 'POST',
                    body: { reason: rejectReason }
                  });
                  setRejectingReq(null);
                  setMsg('Solicitud rechazada.');
                  loadAll();
                }}
                style={{ display: 'grid', gap: 12, marginTop: 12 }}
              >
                <div className="field">
                  <label>Motivo del rechazo *</label>
                  <input required minLength={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Ej. Comprobante ilegible o monto incorrecto" />
                </div>
                <div className="modal-actions">
                  <button type="button" className="btn" onClick={() => setRejectingReq(null)}>Cancelar</button>
                  <button type="submit" className="btn primary">Confirmar rechazo</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {tab === 'saas-subscription' && isOwner && (
          <div className="panel">
            <div className="panel-head">
              <div><h2>Mi suscripción TITAN SPORT</h2><div className="panel-sub">Medios de pago oficiales configurados por el Superadministrador</div></div>
              <span className={`pill ${saasInfo?.subscription?.payment_status === 'paid' ? 'pill-green' : 'pill-yellow'}`}>
                {saasInfo?.subscription?.payment_status === 'paid' ? 'AL DÍA' : 'PENDIENTE'}
              </span>
            </div>
            {saasInfo?.subscription && (
              <div className="cards">
                <div className="stat"><div className="stat-top">Plan</div><strong>{saasInfo.subscription.custom_plan_name}</strong><small>{saasInfo.subscription.duration_days} días</small></div>
                <div className="stat"><div className="stat-top">Valor acordado</div><strong>${Number(saasInfo.subscription.agreed_price_cop).toLocaleString('es-CO')}</strong><small>COP</small></div>
                <div className="stat"><div className="stat-top">Vencimiento</div><strong>{new Date(saasInfo.subscription.ends_at).toLocaleDateString('es-CO')}</strong><small>Estado: {saasInfo.subscription.status}</small></div>
              </div>
            )}
            <div className="field" style={{ maxWidth: 420, marginBottom: 16 }}>
              <label>Método de pago TITAN SPORT seleccionado</label>
              <select value={selectedSaasMethodId} onChange={(e) => setSelectedSaasMethodId(e.target.value)}>
                <option value="">Selecciona un método oficial...</option>
                {(saasInfo?.saasPaymentMethods || []).map((m) => (
                  <option key={m.id} value={m.id}>{m.name} {!m.gateway_ready ? '(Requiere pasarela)' : ''}</option>
                ))}
              </select>
            </div>
            <div className="cards" style={{ marginBottom: 18 }}>
              {(saasInfo?.saasPaymentMethods || [])
                .filter((m) => !selectedSaasMethodId || String(m.id) === selectedSaasMethodId)
                .map((m) => (
                  <div key={m.id} className="stat" style={{ display: 'grid', gap: 6 }}>
                    <div className="stat-top">
                      <b>{m.name}</b>
                      {m.logo_url && <img src={m.logo_url} alt={m.name} style={{ height: 24, objectFit: 'contain', background: '#fff', borderRadius: 4, padding: 2 }} />}
                    </div>
                    {m.holder_name && <small>Titular: {m.holder_name}</small>}
                    {m.account_number && <small>Cuenta / Celular: <b>{m.account_number}</b></small>}
                    {m.qr_image_data && <img src={m.qr_image_data} alt={`QR ${m.name}`} style={{ width: 110, height: 110, objectFit: 'contain', background: '#fff', borderRadius: 8, padding: 4 }} />}
                    {m.instructions && <small>{m.instructions}</small>}
                  </div>
                ))}
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest('/owner/saas-subscription/requests', {
                  method: 'POST',
                  body: {
                    saasPaymentMethodId: Number(selectedSaasMethodId || saasInfo?.saasPaymentMethods?.[0]?.id),
                    amountCop: Number(saasReceiptForm.amountCop || saasInfo?.subscription?.agreed_price_cop),
                    referenceNote: saasReceiptForm.referenceNote,
                    receiptImageData: saasReceiptForm.receiptImageData
                  }
                });
                setSaasReceiptForm({ amountCop: '', referenceNote: '', receiptImageData: '' });
                setMsg('Comprobante de suscripción enviado. Estado: PENDIENTE de revisión del Superadministrador.');
                loadAll();
              }}
              className="form-grid"
              style={{ marginBottom: 18 }}
            >
              <div className="field"><label>Importe pagado (COP) *</label><input type="number" min="1" required value={saasReceiptForm.amountCop || saasInfo?.subscription?.agreed_price_cop || ''} onChange={(e) => setSaasReceiptForm({ ...saasReceiptForm, amountCop: e.target.value })} /></div>
              <div className="field"><label>Referencia u observación</label><input value={saasReceiptForm.referenceNote} onChange={(e) => setSaasReceiptForm({ ...saasReceiptForm, referenceNote: e.target.value })} /></div>
              <div className="field full">
                <label>Fotografía o comprobante de pago (PNG/JPG/WEBP) *</label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  required
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const r = new FileReader();
                    r.onload = () => setSaasReceiptForm((p) => ({ ...p, receiptImageData: String(r.result || '') }));
                    r.readAsDataURL(f);
                  }}
                />
              </div>
              <div className="field full"><button type="submit" className="btn primary">Enviar comprobante a TITAN SPORT</button></div>
            </form>

            {(saasInfo?.requests || []).length > 0 && (
              <div style={{ display: 'grid', gap: 8 }}>
                {saasInfo.requests.map((r) => (
                  <div key={r.id} className="client-info" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <b>{r.payment_method_name} · ${Number(r.amount_cop).toLocaleString('es-CO')} COP</b>
                      <small>{r.rejection_reason ? `Motivo rechazo: ${r.rejection_reason}` : new Date(r.created_at).toLocaleString('es-CO')}</small>
                    </div>
                    <span className={`pill ${r.status === 'approved' ? 'pill-green' : r.status === 'rejected' ? 'pill-red' : 'pill-yellow'}`}>{r.status.toUpperCase()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      </main>
    </div>
  );
}
