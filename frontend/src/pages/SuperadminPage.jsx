import { useEffect, useState } from 'react';
import {
  Activity, Building2, CreditCard, DollarSign, Eye, EyeOff,
  LogOut, Plus, Search, ShieldCheck, Trash2, Users, Wallet
} from 'lucide-react';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';

export default function SuperadminPage() {
  const { user, logout } = useAuth();
  const [tab, setTab] = useState('home');
  const [stats, setStats] = useState(null);
  const [financePeriod, setFinancePeriod] = useState('month');
  const [financeSeries, setFinanceSeries] = useState([]);
  const [gyms, setGyms] = useState([]);
  const [methods, setMethods] = useState([]);
  const [subPayments, setSubPayments] = useState([]);
  const [subRequests, setSubRequests] = useState([]);
  const [clientPayments, setClientPayments] = useState([]);
  const [viewingGymClients, setViewingGymClients] = useState(null);
  const [gymClientsList, setGymClientsList] = useState([]);
  const [loadingGymClients, setLoadingGymClients] = useState(false);
  const [rejectingSubReq, setRejectingSubReq] = useState(null);
  const [rejectSubReason, setRejectSubReason] = useState('');
  const [activity, setActivity] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [showModal, setShowModal] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [editingGym, setEditingGym] = useState(null);
  const [form, setForm] = useState({
    name: '', nitOrDoc: '', phone: '', email: '', city: 'Bogotá',
    ownerName: '', ownerEmail: '', ownerPassword: '',
    planName: 'Plan personalizado', agreedPriceCop: '150000', durationDays: '30',
    startsAt: new Date().toISOString().slice(0, 10),
    planDescription: '', allowedPaymentMethodId: '', paymentStatus: 'pending'
  });

  const [showPayModal, setShowPayModal] = useState(false);
  const [payForm, setPayForm] = useState({ gymId: '', paymentMethodId: '', amountCop: '', notes: '' });

  const [newMethod, setNewMethod] = useState({
    name: '',
    category: 'billetera',
    description: '',
    logoUrl: '/assets/payment-logos/nequi.png',
    qrImageData: '',
    holderName: '',
    accountNumber: '',
    instructions: '',
    sortOrder: '0',
    requiresGateway: false
  });
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [submitting, setSubmitting] = useState(false);

  async function loadAll(period = financePeriod) {
    const [s, g, m, sp, sr, a, fs, cp] = await Promise.all([
      apiRequest('/superadmin/stats'),
      apiRequest('/superadmin/gyms'),
      apiRequest('/superadmin/payment-methods'),
      apiRequest('/superadmin/subscriptions/payments'),
      apiRequest('/superadmin/subscriptions/requests'),
      apiRequest('/superadmin/activity'),
      apiRequest(`/superadmin/finance/series?period=${period}`),
      apiRequest('/superadmin/client-payments')
    ]);
    setStats(s);
    setGyms(g);
    setMethods(m);
    setSubPayments(sp);
    setSubRequests(sr);
    setActivity(a);
    setFinanceSeries(fs);
    setClientPayments(cp);
    if (m.length > 0 && !form.allowedPaymentMethodId) {
      setForm((prev) => ({ ...prev, allowedPaymentMethodId: String(m[0].id) }));
    }
  }

  useEffect(() => {
    loadAll().catch((err) => setMsg({ type: 'error', text: err.message }));
  }, []);

  async function openGymClients(gym) {
    setViewingGymClients(gym);
    setLoadingGymClients(true);
    setGymClientsList([]);
    try {
      const rows = await apiRequest(`/superadmin/gyms/${gym.id}/clients`);
      setGymClientsList(rows);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setLoadingGymClients(false);
    }
  }

  function calcPreviewEnd(startStr, daysStr) {
    const d = Number(daysStr);
    if (!startStr || !Number.isFinite(d) || d <= 0) return '—';
    const dt = new Date(`${startStr}T00:00:00`);
    dt.setDate(dt.getDate() + d);
    return dt.toLocaleDateString('es-CO');
  }

  async function handleCreateGym(e) {
    e.preventDefault();
    setMsg({ type: '', text: '' });
    setSubmitting(true);
    try {
      await apiRequest('/superadmin/gyms', {
        method: 'POST',
        body: {
          ...form,
          agreedPriceCop: Number(form.agreedPriceCop),
          durationDays: Number(form.durationDays),
          allowedPaymentMethodId: form.allowedPaymentMethodId ? Number(form.allowedPaymentMethodId) : null
        }
      });
      setShowModal(false);
      setShowPassword(false);
      setForm({
        name: '', nitOrDoc: '', phone: '', email: '', city: 'Bogotá',
        ownerName: '', ownerEmail: '', ownerPassword: '',
        planName: 'Plan personalizado', agreedPriceCop: '150000', durationDays: '30',
        startsAt: new Date().toISOString().slice(0, 10),
        planDescription: '', allowedPaymentMethodId: methods[0] ? String(methods[0].id) : '', paymentStatus: 'pending'
      });
      setMsg({ type: 'ok', text: 'Gimnasio, propietario y suscripción personalizada registrados en MySQL.' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEditGym(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest(`/superadmin/gyms/${editingGym.id}`, {
        method: 'PATCH',
        body: { name: editingGym.name, city: editingGym.city, phone: editingGym.phone, status: editingGym.status }
      });
      setEditingGym(null);
      setMsg({ type: 'ok', text: 'Gimnasio actualizado.' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleGymStatus(gym) {
    const nextStatus = gym.status === 'active' ? 'suspended' : 'active';
    await apiRequest(`/superadmin/gyms/${gym.id}`, { method: 'PATCH', body: { status: nextStatus } });
    await loadAll();
  }

  async function handleRecordSubPayment(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest('/superadmin/subscriptions/payments', {
        method: 'POST',
        body: {
          gymId: Number(payForm.gymId),
          paymentMethodId: Number(payForm.paymentMethodId),
          amountCop: Number(payForm.amountCop),
          notes: payForm.notes
        }
      });
      setShowPayModal(false);
      setPayForm({ gymId: '', paymentMethodId: '', amountCop: '', notes: '' });
      setMsg({ type: 'ok', text: `Pago registrado. Nuevo vencimiento: ${new Date(res.periodEndsAt).toLocaleDateString('es-CO')}` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddMethod(e) {
    e.preventDefault();
    if (!newMethod.name.trim()) return;
    try {
      await apiRequest('/superadmin/payment-methods', {
        method: 'POST',
        body: {
          ...newMethod,
          sortOrder: Number(newMethod.sortOrder) || 0,
          requiresGateway: newMethod.requiresGateway ? 1 : 0
        }
      });
      setNewMethod({
        name: '', category: 'billetera', description: '', logoUrl: '/assets/payment-logos/nequi.png',
        qrImageData: '', holderName: '', accountNumber: '', instructions: '', sortOrder: '0', requiresGateway: false
      });
      setMsg({ type: 'ok', text: 'Método de pago agregado.' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function toggleMethod(m) {
    await apiRequest(`/superadmin/payment-methods/${m.id}`, { method: 'PATCH', body: { isActive: m.is_active ? 0 : 1 } });
    await loadAll();
  }

  async function deleteMethod(m) {
    try {
      await apiRequest(`/superadmin/payment-methods/${m.id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  const filteredGyms = gyms.filter((g) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      g.name?.toLowerCase().includes(q) ||
      g.city?.toLowerCase().includes(q) ||
      g.owner_name?.toLowerCase().includes(q) ||
      g.owner_email?.toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'all' || g.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const activePct = stats?.totalGyms ? Math.round((Number(stats.activeGyms) / Number(stats.totalGyms)) * 100) : 0;

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <img src="/assets/titan-athletes-hero.png" alt="Logo TITAN SPORT" />
          <div><strong>TITAN SPORT</strong><small>SUPERADMIN SAAS</small></div>
        </div>
        <div className="gym-chip"><span>PLATAFORMA</span><b>Control Global</b></div>
        <div className="nav-label">ADMINISTRACIÓN</div>
        <nav className="nav">
          <button className={tab === 'home' ? 'active' : ''} onClick={() => setTab('home')}><Activity size={16} /> Inicio</button>
          <button className={tab === 'gyms' ? 'active' : ''} onClick={() => setTab('gyms')}><Building2 size={16} /> Gimnasios</button>
          <button className={tab === 'subscriptions' ? 'active' : ''} onClick={() => setTab('subscriptions')}><ShieldCheck size={16} /> Suscripciones</button>
          <button className={tab === 'payments' ? 'active' : ''} onClick={() => setTab('payments')}><CreditCard size={16} /> Pagos y comprobantes</button>
          <button className={tab === 'finance' ? 'active' : ''} onClick={() => setTab('finance')}><DollarSign size={16} /> Finanzas</button>
          <button className={tab === 'accounts' ? 'active' : ''} onClick={() => setTab('accounts')}><Users size={16} /> Gestión de cuentas</button>
          <button className={tab === 'methods' ? 'active' : ''} onClick={() => setTab('methods')}><Wallet size={16} /> Métodos de pago</button>
          <button className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}><Activity size={16} /> Actividad y auditoría</button>
          <button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}><ShieldCheck size={16} /> Configuración</button>
        </nav>
        <div className="side-bottom">
          <div className="user">
            <div className="avatar">{user.fullName?.[0] || 'S'}</div>
            <div><b>{user.fullName}</b><small>Superadministrador</small></div>
          </div>
          <button className="btn" onClick={logout}><LogOut size={15} /> Cerrar sesión</button>
        </div>
      </aside>

      <main>
        <header className="top">
          <div>
            <div className="eyebrow">SUPERADMINISTRADOR / TITAN SPORT SAAS</div>
            <h1>Bienvenido, {user.fullName}</h1>
            <p>Control total de precios personalizados, suscripciones y métodos de pago.</p>
          </div>
          <div className="top-actions">
            <button className="btn" onClick={() => setShowPayModal(true)}><DollarSign size={16} /> Registrar pago SaaS</button>
            <button className="btn primary" onClick={() => setShowModal(true)}><Plus size={16} /> Registrar gimnasio</button>
          </div>
        </header>

        {msg.text && (
          <div className="panel" style={{ marginBottom: 16, borderColor: msg.type === 'error' ? 'var(--red)' : 'var(--green)' }}>
            {msg.text}
          </div>
        )}

        <div className="cards">
          <div className="stat" style={{ cursor: 'pointer' }} onClick={() => setTab('finance')}>
            <div className="stat-top">Ingresos hoy / semana <DollarSign size={16} color="#ff6174" /></div>
            <strong>${Number(stats?.todayRevenueCop ?? 0).toLocaleString('es-CO')}</strong>
            <small>Semana: ${Number(stats?.weekRevenueCop ?? 0).toLocaleString('es-CO')} COP</small>
          </div>
          <div className="stat" style={{ cursor: 'pointer' }} onClick={() => setTab('finance')}>
            <div className="stat-top">Ingresos mes / año <DollarSign size={16} color="#29c77a" /></div>
            <strong>${Number(stats?.monthlyRevenueCop ?? 0).toLocaleString('es-CO')}</strong>
            <small>Año: ${Number(stats?.yearRevenueCop ?? 0).toLocaleString('es-CO')} COP</small>
          </div>
          <div className="stat" style={{ cursor: 'pointer' }} onClick={() => setTab('gyms')}>
            <div className="stat-top">Gimnasios activos / vencidos <Building2 size={16} color="#ff6174" /></div>
            <strong>{stats?.activeGyms ?? 0} / {stats?.expiredSubscriptions ?? 0}</strong>
            <small>Total registrados: {stats?.totalGyms ?? 0}</small>
          </div>
          <div className="stat" style={{ cursor: 'pointer' }} onClick={() => setTab('payments')}>
            <div className="stat-top">Pagos pendientes <ShieldCheck size={16} color="#f3b93f" /></div>
            <strong>{stats?.pendingApprovalsCount ?? 0}</strong>
            <small>Aprobados: {stats?.approvedPaymentsCount ?? 0}</small>
          </div>
        </div>

        {(tab === 'home' || tab === 'finance') && (
          <div className="panel" style={{ marginBottom: 18 }}>
            <div className="panel-head">
              <div><h2>Resumen financiero (Pagos SaaS aprobados)</h2><div className="panel-sub">Datos reales desde MySQL</div></div>
              <div style={{ display: 'flex', gap: 6 }}>
                {['day', 'week', 'month', 'year'].map((p) => (
                  <button key={p} className={`btn ${financePeriod === p ? 'primary' : ''}`} onClick={() => { setFinancePeriod(p); loadAll(p); }}>
                    {p === 'day' ? 'Día' : p === 'week' ? 'Semana' : p === 'month' ? 'Mes' : 'Año'}
                  </button>
                ))}
              </div>
            </div>
            {financeSeries.length === 0 ? (
              <p style={{ color: 'var(--muted)' }}>No hay pagos SaaS aprobados en este período.</p>
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                {financeSeries.map((pt) => {
                  const maxVal = Math.max(...financeSeries.map((x) => Number(x.totalCop) || 1), 1);
                  const pct = Math.round((Number(pt.totalCop) / maxVal) * 100);
                  return (
                    <div key={pt.label}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                        <span>{pt.label} ({pt.count} pagos)</span>
                        <b>${Number(pt.totalCop).toLocaleString('es-CO')} COP</b>
                      </div>
                      <div className="bar"><span style={{ width: `${pct}%` }} /></div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'home' && (
          <div className="panel" style={{ marginBottom: 18 }}>
            <div className="panel-head"><div><h2>Alertas del sistema</h2><div className="panel-sub">Acciones rápidas</div></div></div>
            <div className="cards" style={{ marginBottom: 0 }}>
              <div className="client-info" style={{ cursor: 'pointer' }} onClick={() => setTab('payments')}>
                <small>COMPROBANTES PENDIENTES</small>
                <b>{stats?.pendingApprovalsCount ?? 0} por revisar</b>
              </div>
              <div className="client-info" style={{ cursor: 'pointer' }} onClick={() => setTab('subscriptions')}>
                <small>PRÓXIMOS A VENCER (7D)</small>
                <b>{stats?.expiringSubscriptions ?? 0} gimnasios</b>
              </div>
              <div className="client-info" style={{ cursor: 'pointer' }} onClick={() => setTab('subscriptions')}>
                <small>SUSCRIPCIONES VENCIDAS</small>
                <b>{stats?.expiredSubscriptions ?? 0} gimnasios</b>
              </div>
            </div>
          </div>
        )}

        {tab === 'gyms' && (
          <>
            <div className="panel" style={{ marginBottom: 18 }}>
              <div className="panel-head">
                <div><h2>Salud de la red</h2><div className="panel-sub">{activePct}% de gimnasios activos</div></div>
                <span className="pill pill-green">{stats?.activeGyms ?? 0} activos</span>
              </div>
              <div className="bar"><span style={{ width: `${activePct}%` }} /></div>
            </div>

            <div className="panel" style={{ marginBottom: 18 }}>
              <div className="panel-head">
                <div><h2>Gimnasios y precios personalizados</h2><div className="panel-sub">{filteredGyms.length} resultados</div></div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <select className="search" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                    <option value="all">Todos los estados</option>
                    <option value="active">Activos</option>
                    <option value="suspended">Suspendidos</option>
                  </select>
                  <div style={{ position: 'relative' }}>
                    <Search size={14} style={{ position: 'absolute', left: 10, top: 12, color: 'var(--muted)' }} />
                    <input className="search" style={{ paddingLeft: 32 }} placeholder="Buscar gimnasio..." value={search} onChange={(e) => setSearch(e.target.value)} />
                  </div>
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>GIMNASIO</th><th>PROPIETARIO</th><th>PLAN Y PRECIO</th><th>VENCIMIENTO</th><th>ESTADO</th><th>ACCIONES</th></tr>
                  </thead>
                  <tbody>
                    {filteredGyms.length === 0 ? (
                      <tr><td colSpan="6">No hay gimnasios registrados.</td></tr>
                    ) : (
                      filteredGyms.map((g) => (
                        <tr key={g.id}>
                          <td><b>{g.name}</b><br /><small style={{ color: 'var(--muted)' }}>{g.city || '—'}</small></td>
                          <td>{g.owner_name}<br /><small style={{ color: 'var(--muted)' }}>{g.owner_email}</small></td>
                          <td><b>{g.plan_name}</b><br /><small style={{ color: 'var(--muted)' }}>${Number(g.agreed_price_cop ?? 0).toLocaleString('es-CO')} COP / {g.duration_days ?? 30}d</small></td>
                          <td>{g.subscription_ends_at ? new Date(g.subscription_ends_at).toLocaleDateString('es-CO') : '—'}<br /><small className={`pill ${g.payment_status === 'paid' ? 'pill-green' : 'pill-yellow'}`}>{g.payment_status === 'paid' ? 'PAGADO' : 'PENDIENTE'}</small></td>
                          <td><span className={`pill ${g.status === 'active' ? 'pill-green' : 'pill-red'}`}>{g.status.toUpperCase()}</span></td>
                          <td style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button className="btn" onClick={() => openGymClients(g)}>Clientes</button>
                            <button className="btn" onClick={() => setEditingGym(g)}>Editar</button>
                            <button className="btn" onClick={() => toggleGymStatus(g)}>{g.status === 'active' ? 'Suspender' : 'Activar'}</button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head">
                <div><h2>Actividad reciente</h2><div className="panel-sub">Eventos reales de audit_logs</div></div>
                <Activity size={18} color="#ff6174" />
              </div>
              {activity.length === 0 ? <p style={{ color: 'var(--muted)' }}>Sin eventos.</p> : (
                <div style={{ display: 'grid', gap: 8 }}>
                  {activity.map((a) => (
                    <div key={a.id} className="client-info" style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <div><b>{a.action}</b><small>{a.actor_name || 'Sistema'} {a.gym_name ? `· ${a.gym_name}` : ''}</small></div>
                      <small>{new Date(a.created_at).toLocaleString('es-CO')}</small>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'subscriptions' && (
          <div className="panel" style={{ marginBottom: 18 }}>
            <div className="panel-head">
              <div><h2>Suscripciones de gimnasios</h2><div className="panel-sub">Vencimientos, precios acordados y estado de pago</div></div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>GIMNASIO</th><th>PLAN ACORDADO</th><th>PRECIO (COP)</th><th>DURACIÓN</th><th>VENCIMIENTO</th><th>ESTADO PAGO</th><th>ACCIONES</th></tr></thead>
                <tbody>
                  {gyms.map((g) => (
                    <tr key={g.id}>
                      <td><b>{g.name}</b></td>
                      <td>{g.plan_name}</td>
                      <td>${Number(g.agreed_price_cop ?? 0).toLocaleString('es-CO')}</td>
                      <td>{g.duration_days ?? 30} días</td>
                      <td>{g.subscription_ends_at ? new Date(g.subscription_ends_at).toLocaleDateString('es-CO') : '—'}</td>
                      <td><span className={`pill ${g.payment_status === 'paid' ? 'pill-green' : 'pill-yellow'}`}>{g.payment_status === 'paid' ? 'PAGADO' : 'PENDIENTE'}</span></td>
                      <td style={{ display: 'flex', gap: 6 }}>
                        {g.subscription_id && (
                          <button
                            className="btn"
                            onClick={async () => {
                              await apiRequest(`/superadmin/subscriptions/${g.subscription_id}`, {
                                method: 'PATCH',
                                body: { addDays: 30 }
                              });
                              setMsg({ type: 'ok', text: `Se agregaron 30 días a ${g.name}.` });
                              loadAll();
                            }}
                          >
                            +30 días
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'accounts' && (
          <div className="panel" style={{ marginBottom: 18 }}>
            <div className="panel-head">
              <div><h2>Gestión de cuentas de propietarios</h2><div className="panel-sub">Propietarios registrados por gimnasio</div></div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>PROPIETARIO</th><th>CORREO</th><th>GIMNASIO</th><th>ESTADO GIMNASIO</th><th>ACCIÓN</th></tr></thead>
                <tbody>
                  {gyms.map((g) => (
                    <tr key={g.id}>
                      <td><b>{g.owner_name}</b></td>
                      <td>{g.owner_email}</td>
                      <td>{g.name}</td>
                      <td><span className={`pill ${g.status === 'active' ? 'pill-green' : 'pill-red'}`}>{g.status.toUpperCase()}</span></td>
                      <td><button className="btn" onClick={() => toggleGymStatus(g)}>{g.status === 'active' ? 'Suspender' : 'Activar'}</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'audit' && (
          <div className="panel">
            <div className="panel-head">
              <div><h2>Actividad y auditoría</h2><div className="panel-sub">Eventos reales de audit_logs</div></div>
              <Activity size={18} color="#ff6174" />
            </div>
            {activity.length === 0 ? <p style={{ color: 'var(--muted)' }}>Sin eventos.</p> : (
              <div style={{ display: 'grid', gap: 8 }}>
                {activity.map((a) => (
                  <div key={a.id} className="client-info" style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <div><b>{a.action}</b><small>{a.actor_name || 'Sistema'} {a.gym_name ? `· ${a.gym_name}` : ''}</small></div>
                    <small>{new Date(a.created_at).toLocaleString('es-CO')}</small>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'settings' && (
          <div className="panel">
            <div className="panel-head">
              <div><h2>Configuración de la plataforma</h2><div className="panel-sub">Estado de integraciones externas (configuradas en backend/.env)</div></div>
            </div>
            <div className="cards" style={{ marginBottom: 0 }}>
              <div className="client-info"><small>ZONA HORARIA</small><b>America/Bogota</b></div>
              <div className="client-info"><small>BASE DE DATOS</small><b>MySQL 8 · titan_sport_db</b></div>
              <div className="client-info"><small>PASARELA COLOMBIA (PSE/TARJETAS)</small><b>{methods.some((m) => m.requires_gateway && m.gateway_ready) ? 'Configurada' : 'Pendiente de llaves en .env'}</b></div>
            </div>
          </div>
        )}

        {tab === 'payments' && (
          <div className="panel">
            <div className="panel-head">
              <div><h2>Pagos de suscripciones</h2><div className="panel-sub">Comprobantes enviados por propietarios y transacciones aprobadas</div></div>
              <button className="btn primary" onClick={() => setShowPayModal(true)}><Plus size={15} /> Registrar pago</button>
            </div>
            <h3 style={{ marginTop: 0, marginBottom: 10 }}>Solicitudes pendientes de validación</h3>
            <div className="table-wrap" style={{ marginBottom: 22 }}>
              <table>
                <thead><tr><th>GIMNASIO / PROPIETARIO</th><th>MÉTODO / IMPORTE</th><th>COMPROBANTE</th><th>ESTADO</th><th>ACCIONES</th></tr></thead>
                <tbody>
                  {subRequests.length === 0 ? (
                    <tr><td colSpan="5">No hay solicitudes de comprobantes.</td></tr>
                  ) : (
                    subRequests.map((r) => (
                      <tr key={r.id}>
                        <td><b>{r.gym_name}</b><br /><small style={{ color: 'var(--muted)' }}>{r.owner_name} · {r.owner_email}</small></td>
                        <td><b>{r.payment_method_name}</b><br /><small>${Number(r.amount_cop).toLocaleString('es-CO')} COP</small></td>
                        <td>{r.receipt_image_data && <img src={r.receipt_image_data} alt="Comprobante SaaS" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8 }} />}</td>
                        <td><span className={`pill ${r.status === 'approved' ? 'pill-green' : r.status === 'rejected' ? 'pill-red' : 'pill-yellow'}`}>{r.status.toUpperCase()}</span></td>
                        <td style={{ display: 'flex', gap: 6 }}>
                          {r.status === 'pending' && (
                            <>
                              <button className="btn primary" onClick={async () => { await apiRequest(`/superadmin/subscriptions/requests/${r.id}/approve`, { method: 'POST' }); setMsg({ type: 'ok', text: 'Suscripción aprobada y renovada.' }); loadAll(); }}>Aprobar</button>
                              <button className="btn" onClick={() => { setRejectingSubReq(r); setRejectSubReason(''); }}>Rechazar</button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <h3 style={{ marginBottom: 10 }}>Historial financiero aprobado</h3>
            <div className="table-wrap" style={{ marginBottom: 22 }}>
              <table>
                <thead><tr><th>GIMNASIO</th><th>MÉTODO</th><th>MONTO (COP)</th><th>FECHA PAGO</th><th>PRÓX. VENCIMIENTO</th></tr></thead>
                <tbody>
                  {subPayments.length === 0 ? (
                    <tr><td colSpan="5">No hay pagos registrados aún.</td></tr>
                  ) : (
                    subPayments.map((p) => (
                      <tr key={p.id}>
                        <td><b>{p.gym_name}</b></td>
                        <td>{p.payment_method_name}</td>
                        <td>${Number(p.amount_cop).toLocaleString('es-CO')} COP</td>
                        <td>{new Date(p.paid_at).toLocaleString('es-CO')}</td>
                        <td>{new Date(p.period_ends_at).toLocaleDateString('es-CO')}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <h3 style={{ marginBottom: 10 }}>Pagos de clientes (todos los gimnasios)</h3>
            <div className="table-wrap">
              <table>
                <thead><tr><th>GIMNASIO</th><th>CLIENTE</th><th>PLAN</th><th>MÉTODO</th><th>MONTO (COP)</th><th>FECHA</th></tr></thead>
                <tbody>
                  {clientPayments.length === 0 ? (
                    <tr><td colSpan="6">No hay pagos de clientes registrados.</td></tr>
                  ) : (
                    clientPayments.map((cp) => (
                      <tr key={cp.id}>
                        <td><b>{cp.gym_name}</b></td>
                        <td>{cp.client_name}</td>
                        <td>{cp.plan_name_snapshot || '—'}</td>
                        <td>{cp.payment_method}</td>
                        <td>${Number(cp.amount_cop).toLocaleString('es-CO')} COP</td>
                        <td>{new Date(cp.paid_at).toLocaleString('es-CO')}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'methods' && (
          <div className="panel">
            <div className="panel-head">
              <div><h2>Administrador de métodos de pago</h2><div className="panel-sub">Configura los medios de pago aceptados</div></div>
            </div>
            <form onSubmit={handleAddMethod} className="form-grid" style={{ marginBottom: 18 }}>
              <div className="field"><label>Nombre *</label><input placeholder="Ej. Nequi, Bancolombia, PSE" required value={newMethod.name} onChange={(e) => setNewMethod({ ...newMethod, name: e.target.value })} /></div>
              <div className="field">
                <label>Categoría *</label>
                <select value={newMethod.category} onChange={(e) => setNewMethod({ ...newMethod, category: e.target.value })}>
                  <option value="billetera">Billetera digital</option>
                  <option value="banco">Banco</option>
                  <option value="transferencia">Transferencia bancaria</option>
                  <option value="qr">Código QR</option>
                  <option value="pse">PSE</option>
                  <option value="breb">Bre-B</option>
                  <option value="tarjeta">Tarjeta débito/crédito</option>
                  <option value="efectivo">Efectivo</option>
                  <option value="personalizado">Personalizado</option>
                </select>
              </div>
              <div className="field">
                <label>Logo oficial</label>
                <select value={newMethod.logoUrl} onChange={(e) => setNewMethod({ ...newMethod, logoUrl: e.target.value })}>
                  <option value="/assets/payment-logos/nequi.png">Nequi</option>
                  <option value="/assets/payment-logos/daviplata.png">DaviPlata</option>
                  <option value="/assets/payment-logos/movii.png">MOVii</option>
                  <option value="/assets/payment-logos/bancolombia.jpg">Bancolombia</option>
                  <option value="/assets/payment-logos/davivienda.jpg">Davivienda</option>
                  <option value="/assets/payment-logos/banco-bogota.jpg">Banco de Bogotá</option>
                  <option value="/assets/payment-logos/bbva.jpg">BBVA</option>
                  <option value="/assets/payment-logos/banco-occidente.jpg">Banco de Occidente</option>
                  <option value="/assets/payment-logos/banco-agrario.jpg">Banco Agrario</option>
                  <option value="">Sin logo</option>
                </select>
              </div>
              <div className="field"><label>Titular</label><input value={newMethod.holderName} onChange={(e) => setNewMethod({ ...newMethod, holderName: e.target.value })} /></div>
              <div className="field"><label>Número de cuenta / celular</label><input value={newMethod.accountNumber} onChange={(e) => setNewMethod({ ...newMethod, accountNumber: e.target.value })} /></div>
              <div className="field"><label>Orden</label><input type="number" value={newMethod.sortOrder} onChange={(e) => setNewMethod({ ...newMethod, sortOrder: e.target.value })} /></div>
              <div className="field">
                <label>Código QR (opcional)</label>
                <input type="file" accept="image/*" onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const r = new FileReader();
                  r.onload = () => setNewMethod((p) => ({ ...p, qrImageData: String(r.result || '') }));
                  r.readAsDataURL(f);
                }} />
              </div>
              <div className="field"><label>Instrucciones</label><input value={newMethod.instructions} onChange={(e) => setNewMethod({ ...newMethod, instructions: e.target.value })} /></div>
              <div className="field full">
                <button type="submit" className="btn primary"><Plus size={15} /> Agregar método</button>
              </div>
            </form>
            <div className="table-wrap">
              <table>
                <thead><tr><th>LOGO</th><th>MÉTODO</th><th>CATEGORÍA</th><th>CUENTA / TITULAR</th><th>ESTADO</th><th>ACCIONES</th></tr></thead>
                <tbody>
                  {methods.map((m) => (
                    <tr key={m.id}>
                      <td>{m.logo_url ? <img src={m.logo_url} alt={m.name} style={{ width: 40, height: 28, objectFit: 'contain', background: '#fff', borderRadius: 6, padding: 2 }} /> : '—'}</td>
                      <td><b>{m.name}</b><br /><small style={{ color: 'var(--muted)' }}>Orden: {m.sort_order ?? 0}</small></td>
                      <td>{m.category || 'personalizado'}</td>
                      <td>{m.account_number || '—'}<br /><small style={{ color: 'var(--muted)' }}>{m.holder_name || ''}</small></td>
                      <td>
                        <span className={`pill ${m.is_active ? 'pill-green' : 'pill-red'}`}>{m.is_active ? 'ACTIVO' : 'INACTIVO'}</span>
                        {!m.gateway_ready && <small style={{ display: 'block', color: 'var(--yellow)', fontSize: 10 }}>Requiere pasarela</small>}
                      </td>
                      <td style={{ display: 'flex', gap: 6 }}>
                        <button className="btn" onClick={() => toggleMethod(m)}>{m.is_active ? 'Desactivar' : 'Activar'}</button>
                        <button className="btn" onClick={() => deleteMethod(m)}><Trash2 size={14} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {showModal && (
          <div className="modal-back">
            <div className="modal">
              <h2 style={{ marginTop: 0 }}>Registrar gimnasio con precio personalizado</h2>
              <form onSubmit={handleCreateGym} className="form-grid" style={{ marginTop: 14 }}>
                <div className="field full"><label>Nombre del gimnasio *</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
                <div className="field"><label>Ciudad</label><input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
                <div className="field"><label>Teléfono</label><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
                <div className="field"><label>Nombre del propietario *</label><input required value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} /></div>
                <div className="field"><label>Correo del propietario *</label><input type="email" required value={form.ownerEmail} onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })} /></div>
                <div className="field full">
                  <label>Contraseña inicial (mín. 8) *</label>
                  <div style={{ position: 'relative' }}>
                    <input type={showPassword ? 'text' : 'password'} required minLength={8} value={form.ownerPassword} onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })} style={{ paddingRight: 36 }} />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} style={{ position: 'absolute', right: 8, top: 8, background: 'transparent', border: 0, color: 'var(--silver)' }}>
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
                <div className="field"><label>Nombre del plan *</label><input required value={form.planName} onChange={(e) => setForm({ ...form, planName: e.target.value })} /></div>
                <div className="field"><label>Precio personalizado (COP) *</label><input type="number" min="0" required value={form.agreedPriceCop} onChange={(e) => setForm({ ...form, agreedPriceCop: e.target.value })} /></div>
                <div className="field"><label>Duración (días) *</label><input type="number" min="1" required value={form.durationDays} onChange={(e) => setForm({ ...form, durationDays: e.target.value })} /></div>
                <div className="field"><label>Fecha de inicio *</label><input type="date" required value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></div>
                <div className="field">
                  <label>Método de pago</label>
                  <select value={form.allowedPaymentMethodId} onChange={(e) => setForm({ ...form, allowedPaymentMethodId: e.target.value })}>
                    {methods.filter((m) => m.is_active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Estado de pago inicial</label>
                  <select value={form.paymentStatus} onChange={(e) => setForm({ ...form, paymentStatus: e.target.value })}>
                    <option value="pending">Pendiente de pago</option>
                    <option value="paid">Pagado ahora</option>
                  </select>
                </div>
                <div className="field full" style={{ color: 'var(--silver)', fontSize: 12 }}>
                  Vencimiento calculado automáticamente: <b>{calcPreviewEnd(form.startsAt, form.durationDays)}</b>
                </div>
                <div className="modal-actions field full">
                  <button type="button" className="btn" onClick={() => setShowModal(false)}>Cancelar</button>
                  <button type="submit" className="btn primary" disabled={submitting}>{submitting ? 'Guardando...' : 'Crear gimnasio'}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {showPayModal && (
          <div className="modal-back">
            <div className="modal">
              <h2 style={{ marginTop: 0 }}>Registrar pago de suscripción</h2>
              <form onSubmit={handleRecordSubPayment} className="form-grid" style={{ marginTop: 14 }}>
                <div className="field full">
                  <label>Gimnasio *</label>
                  <select required value={payForm.gymId} onChange={(e) => {
                    const g = gyms.find((x) => String(x.id) === e.target.value);
                    setPayForm({ ...payForm, gymId: e.target.value, amountCop: g?.agreed_price_cop ?? '', paymentMethodId: g?.allowed_payment_method_id ? String(g.allowed_payment_method_id) : (methods[0]?.id ? String(methods[0].id) : '') });
                  }}>
                    <option value="">Selecciona un gimnasio...</option>
                    {gyms.map((g) => <option key={g.id} value={g.id}>{g.name} (${Number(g.agreed_price_cop ?? 0).toLocaleString('es-CO')} COP)</option>)}
                  </select>
                </div>
                <div className="field"><label>Monto (COP) *</label><input type="number" min="1" required value={payForm.amountCop} onChange={(e) => setPayForm({ ...payForm, amountCop: e.target.value })} /></div>
                <div className="field">
                  <label>Método de pago *</label>
                  <select required value={payForm.paymentMethodId} onChange={(e) => setPayForm({ ...payForm, paymentMethodId: e.target.value })}>
                    {methods.filter((m) => m.is_active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </div>
                <div className="field full"><label>Observaciones</label><input value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} /></div>
                <div className="modal-actions field full">
                  <button type="button" className="btn" onClick={() => setShowPayModal(false)}>Cancelar</button>
                  <button type="submit" className="btn primary" disabled={submitting}>{submitting ? 'Registrando...' : 'Confirmar pago'}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {editingGym && (
          <div className="modal-back">
            <div className="modal">
              <h2 style={{ marginTop: 0 }}>Editar gimnasio</h2>
              <form onSubmit={handleEditGym} className="form-grid" style={{ marginTop: 14 }}>
                <div className="field full"><label>Nombre</label><input required value={editingGym.name} onChange={(e) => setEditingGym({ ...editingGym, name: e.target.value })} /></div>
                <div className="field"><label>Ciudad</label><input value={editingGym.city || ''} onChange={(e) => setEditingGym({ ...editingGym, city: e.target.value })} /></div>
                <div className="field"><label>Teléfono</label><input value={editingGym.phone || ''} onChange={(e) => setEditingGym({ ...editingGym, phone: e.target.value })} /></div>
                <div className="modal-actions field full">
                  <button type="button" className="btn" onClick={() => setEditingGym(null)}>Cancelar</button>
                  <button type="submit" className="btn primary" disabled={submitting}>Guardar cambios</button>
                </div>
              </form>
            </div>
          </div>
        )}
        {rejectingSubReq && (
          <div className="modal-back">
            <div className="modal">
              <h2 style={{ marginTop: 0 }}>Rechazar comprobante de {rejectingSubReq.gym_name}</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiRequest(`/superadmin/subscriptions/requests/${rejectingSubReq.id}/reject`, {
                    method: 'POST',
                    body: { reason: rejectSubReason }
                  });
                  setRejectingSubReq(null);
                  setMsg({ type: 'ok', text: 'Solicitud rechazada.' });
                  loadAll();
                }}
                style={{ display: 'grid', gap: 12, marginTop: 12 }}
              >
                <div className="field"><label>Motivo del rechazo *</label><input required minLength={3} value={rejectSubReason} onChange={(e) => setRejectSubReason(e.target.value)} /></div>
                <div className="modal-actions">
                  <button type="button" className="btn" onClick={() => setRejectingSubReq(null)}>Cancelar</button>
                  <button type="submit" className="btn primary">Confirmar rechazo</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {viewingGymClients && (
          <div className="modal-backdrop" onClick={() => setViewingGymClients(null)}>
            <div className="modal" style={{ maxWidth: 720 }} onClick={(e) => e.stopPropagation()}>
              <div className="panel-head" style={{ marginBottom: 12 }}>
                <div>
                  <h3 style={{ margin: 0 }}>Clientes de {viewingGymClients.name}</h3>
                  <div className="panel-sub">{gymClientsList.length} clientes registrados</div>
                </div>
                <button className="btn" onClick={() => setViewingGymClients(null)}>Cerrar</button>
              </div>
              {loadingGymClients ? (
                <p style={{ color: 'var(--muted)' }}>Cargando clientes...</p>
              ) : gymClientsList.length === 0 ? (
                <p style={{ color: 'var(--muted)' }}>Este gimnasio aún no tiene clientes registrados.</p>
              ) : (
                <div className="table-wrap" style={{ maxHeight: 380, overflowY: 'auto' }}>
                  <table>
                    <thead><tr><th>NOMBRE</th><th>CORREO / TELÉFONO</th><th>PLAN</th><th>ESTADO</th><th>VENCIMIENTO</th></tr></thead>
                    <tbody>
                      {gymClientsList.map((c) => (
                        <tr key={c.id}>
                          <td><b>{c.full_name}</b></td>
                          <td>{c.email || '—'}<br /><small style={{ color: 'var(--muted)' }}>{c.phone || '—'}</small></td>
                          <td>{c.plan_name_snapshot || 'Sin plan'}</td>
                          <td><span className={`pill ${c.membership_status === 'active' ? 'pill-green' : c.membership_status === 'expiring_soon' ? 'pill-yellow' : 'pill-red'}`}>{(c.membership_status || 'sin_membresia').toUpperCase()}</span></td>
                          <td>{c.ends_at ? new Date(c.ends_at).toLocaleDateString('es-CO') : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

      </main>
    </div>
  );
}
