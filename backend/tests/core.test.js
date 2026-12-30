import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { DateTime } from 'luxon';
import { BOGOTA_TZ, calculateExpiration, evaluateInactivity, evaluateMembershipStatus } from '../src/services/timezone.js';
import { resolveTenantGymId } from '../src/middleware/auth.js';
import { createApp } from '../src/app.js';

test('Cálculo de vencimiento diferencia días y meses calendario en America/Bogota', () => {
  const start = DateTime.fromISO('2026-01-31T10:00:00', { zone: BOGOTA_TZ });
  const oneMonth = calculateExpiration(start, 'months', 1);
  assert.equal(oneMonth.endsAt.toISODate(), '2026-02-28');

  const sevenDays = calculateExpiration(start, 'days', 7);
  assert.equal(sevenDays.endsAt.toISODate(), '2026-02-07');
});

test('Evaluación de estados visuales (verde, amarillo, rojo)', () => {
  const now = DateTime.fromISO('2026-06-10T12:00:00', { zone: BOGOTA_TZ });
  const start = now.minus({ days: 10 }).toJSDate();

  const active = evaluateMembershipStatus(start, now.plus({ days: 10 }).toJSDate(), 'active', now);
  assert.equal(active.status, 'active');
  assert.equal(active.color, 'green');

  const soon = evaluateMembershipStatus(start, now.plus({ days: 2 }).toJSDate(), 'active', now);
  assert.equal(soon.status, 'expiring_soon');
  assert.equal(soon.color, 'yellow');

  const expired = evaluateMembershipStatus(start, now.minus({ days: 1 }).toJSDate(), 'active', now);
  assert.equal(expired.status, 'expired');
  assert.equal(expired.color, 'red');
});

test('Aislamiento multi-gimnasio bloquea gymId para owner/employee/client', () => {
  const ownerReq = { user: { role: 'owner', gymId: 5 }, headers: { 'x-gym-id': '99' }, query: { gymId: '99' } };
  assert.equal(resolveTenantGymId(ownerReq), 5);

  const superReq = { user: { role: 'superadmin', gymId: null }, headers: { 'x-gym-id': '12' }, query: {} };
  assert.equal(resolveTenantGymId(superReq), 12);
});

test('API /api/health responde 200 OK', async () => {
  const app = createApp();
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
  assert.equal(res.body.timezone, 'America/Bogota');
});

test('Clasificación automática de inactividad de cuentas', () => {
  const now = DateTime.fromISO('2026-12-29T12:00:00', { zone: BOGOTA_TZ });
  assert.equal(evaluateInactivity(null, now).classification, 'never');
  assert.equal(evaluateInactivity(now.minus({ days: 3 }).toJSDate(), now).classification, 'active');
  assert.equal(evaluateInactivity(now.minus({ days: 10 }).toJSDate(), now).classification, 'low');
  assert.equal(evaluateInactivity(now.minus({ days: 20 }).toJSDate(), now).classification, 'inactive');
  assert.equal(evaluateInactivity(now.minus({ days: 40 }).toJSDate(), now).classification, 'very_inactive');
});

test('Integración real: Gestión de cuentas, seguridad, aislamiento y conservación financiera', async () => {
  const { pool } = await import('../src/config/db.js');
  const bcrypt = (await import('bcryptjs')).default;
  const crypto = (await import('node:crypto')).default;
  const app = createApp();

  const suffix = crypto.randomBytes(4).toString('hex');
  const hash = await bcrypt.hash('TestPass123!', 10);
  let gymAId, gymBId, ownerAId, ownerBId, clientUserId, clientId;

  try {
    const [gA] = await pool.execute("INSERT INTO gyms (uuid, name, status) VALUES (?, ?, 'active')", [crypto.randomUUID(), `TestGymA-${suffix}`]);
    const [gB] = await pool.execute("INSERT INTO gyms (uuid, name, status) VALUES (?, ?, 'active')", [crypto.randomUUID(), `TestGymB-${suffix}`]);
    gymAId = gA.insertId;
    gymBId = gB.insertId;

    const [oA] = await pool.execute("INSERT INTO users (gym_id, role, full_name, email, password_hash, is_active, account_status) VALUES (?, 'owner', 'Owner A', ?, ?, 1, 'active')", [gymAId, `ownera-${suffix}@test.com`, hash]);
    const [oB] = await pool.execute("INSERT INTO users (gym_id, role, full_name, email, password_hash, is_active, account_status) VALUES (?, 'owner', 'Owner B', ?, ?, 1, 'active')", [gymBId, `ownerb-${suffix}@test.com`, hash]);
    ownerAId = oA.insertId;
    ownerBId = oB.insertId;

    const [cU] = await pool.execute("INSERT INTO users (gym_id, role, full_name, email, password_hash, is_active, account_status) VALUES (?, 'client', 'Client A', ?, ?, 1, 'active')", [gymAId, `clienta-${suffix}@test.com`, hash]);
    clientUserId = cU.insertId;

    const [cR] = await pool.execute("INSERT INTO clients (gym_id, user_id, full_name, document_number, phone, email, registered_at, is_active) VALUES (?, ?, 'Client A', ?, '3000000000', ?, NOW(), 1)", [gymAId, clientUserId, `DOC-${suffix}`, `clienta-${suffix}@test.com`]);
    clientId = cR.insertId;

    // Login Owner A y Owner B
    const loginA = await request(app).post('/api/auth/login').send({ email: `ownera-${suffix}@test.com`, password: 'TestPass123!' });
    assert.equal(loginA.status, 200);
    const tokenA = loginA.body.token;

    const loginB = await request(app).post('/api/auth/login').send({ email: `ownerb-${suffix}@test.com`, password: 'TestPass123!' });
    assert.equal(loginB.status, 200);
    const tokenB = loginB.body.token;

    // Registrar pago real para Client A
    const payRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ clientId, amountCop: 95000, durationDays: 30, paymentMethod: 'efectivo' });
    assert.equal(payRes.status, 201);

    // GET /api/clients/accounts
    const accRes = await request(app).get('/api/clients/accounts').set('Authorization', `Bearer ${tokenA}`);
    assert.equal(accRes.status, 200);
    assert.ok(accRes.body.some((a) => a.client_id === clientId));

    // Aislamiento: Owner B no puede desactivar cuenta de Gym A
    const crossRes = await request(app)
      .patch(`/api/clients/${clientId}/account-status`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ action: 'deactivate' });
    assert.equal(crossRes.status, 404);

    // Login cliente activo y obtención de token
    const clientLogin1 = await request(app).post('/api/auth/login').send({ email: `clienta-${suffix}@test.com`, password: 'TestPass123!' });
    assert.equal(clientLogin1.status, 200);
    const clientToken = clientLogin1.body.token;

    // Desactivar cuenta
    const deactRes = await request(app)
      .patch(`/api/clients/${clientId}/account-status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ action: 'deactivate' });
    assert.equal(deactRes.status, 200);

    // Token previo de cuenta desactivada queda invalidado
    const blockedTokenRes = await request(app).get('/api/client-portal/me').set('Authorization', `Bearer ${clientToken}`);
    assert.equal(blockedTokenRes.status, 401);

    // Login de cuenta desactivada falla con 403
    const blockedLogin = await request(app).post('/api/auth/login').send({ email: `clienta-${suffix}@test.com`, password: 'TestPass123!' });
    assert.equal(blockedLogin.status, 403);

    // Reactivar cuenta
    const reactRes = await request(app)
      .patch(`/api/clients/${clientId}/account-status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ action: 'reactivate' });
    assert.equal(reactRes.status, 200);

    // Login de cuenta reactivada funciona
    const okLogin = await request(app).post('/api/auth/login').send({ email: `clienta-${suffix}@test.com`, password: 'TestPass123!' });
    assert.equal(okLogin.status, 200);

    // Eliminación lógica conserva pagos y membresías en MySQL
    const delRes = await request(app).delete(`/api/clients/${clientId}`).set('Authorization', `Bearer ${tokenA}`);
    assert.equal(delRes.status, 200);
    const [pays] = await pool.execute('SELECT COUNT(*) AS cnt FROM payments WHERE client_id = ?', [clientId]);
    const [mems] = await pool.execute('SELECT COUNT(*) AS cnt FROM memberships WHERE client_id = ?', [clientId]);
    assert.equal(pays[0].cnt, 1);
    assert.equal(mems[0].cnt, 1);
  } finally {
    if (gymAId) await pool.execute('DELETE FROM gyms WHERE id = ?', [gymAId]);
    if (gymBId) await pool.execute('DELETE FROM gyms WHERE id = ?', [gymBId]);
  }
});

test('Prueba integral E2E: Gimnasio DEMO, propietario, cliente, pago, comprobante y suscripción SaaS', async () => {
  const { pool } = await import('../src/config/db.js');
  const bcrypt = (await import('bcryptjs')).default;
  const crypto = (await import('node:crypto')).default;
  const app = createApp();

  const suffix = crypto.randomBytes(4).toString('hex');
  const hash = await bcrypt.hash('DemoPass123!', 10);
  let superId, gymDemoId, gymOtherId, ownerOtherId;

  try {
    // Crear Superadmin temporal de prueba
    const [sRes] = await pool.execute(
      "INSERT INTO users (gym_id, role, full_name, email, password_hash, is_active, account_status) VALUES (NULL, 'superadmin', 'Super DEMO', ?, ?, 1, 'active')",
      [`superdemo-${suffix}@demo.test`, hash]
    );
    superId = sRes.insertId;

    const superLogin = await request(app).post('/api/auth/login').send({ email: `superdemo-${suffix}@demo.test`, password: 'DemoPass123!' });
    assert.equal(superLogin.status, 200);
    const superToken = superLogin.body.token;

    // 1 y 2. Registrar gimnasio DEMO con precio personalizado + propietario + suscripción
    const gymRes = await request(app)
      .post('/api/superadmin/gyms')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        name: `DEMO GYM ${suffix}`,
        city: 'Bogotá',
        phone: '3000000001',
        ownerName: 'Propietario DEMO',
        ownerEmail: `ownerdemo-${suffix}@demo.test`,
        ownerPassword: 'DemoPass123!',
        planName: 'Plan DEMO',
        agreedPriceCop: 150000,
        durationDays: 30,
        paymentStatus: 'pending'
      });
    assert.equal(gymRes.status, 201);
    gymDemoId = gymRes.body.id;

    // 3. Propietario inicia sesión
    const ownerLogin = await request(app).post('/api/auth/login').send({ email: `ownerdemo-${suffix}@demo.test`, password: 'DemoPass123!' });
    assert.equal(ownerLogin.status, 200);
    const ownerToken = ownerLogin.body.token;

    // 4. Propietario registra cliente DEMO con acceso portal
    const clientRes = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        fullName: 'Cliente DEMO',
        documentNumber: `DEMO-${suffix}`,
        phone: '3100000001',
        email: `clientdemo-${suffix}@demo.test`,
        portalPassword: 'DemoPass123!'
      });
    assert.equal(clientRes.status, 201);
    const clientId = clientRes.body.id;

    // 5 y 6. Propietario registra pago manual y activa membresía
    const payRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ clientId, amountCop: 80000, durationDays: 30, paymentMethod: 'nequi' });
    assert.equal(payRes.status, 201);

    // 7. Cliente inicia sesión y consulta su portal
    const clientLogin = await request(app).post('/api/auth/login').send({ email: `clientdemo-${suffix}@demo.test`, password: 'DemoPass123!' });
    assert.equal(clientLogin.status, 200);
    const clientToken = clientLogin.body.token;

    const portalRes = await request(app).get('/api/client-portal/me').set('Authorization', `Bearer ${clientToken}`);
    assert.equal(portalRes.status, 200);
    assert.equal(portalRes.body.membership.computed.status, 'active');

    // 8. Propietario crea método de pago y cliente envía comprobante
    const gmRes = await request(app)
      .post('/api/owner/payment-methods')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Nequi DEMO', methodType: 'billetera', accountOrPhone: '3000000001' });
    assert.equal(gmRes.status, 201);

    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const prRes = await request(app)
      .post('/api/client-portal/payment-requests')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ gymPaymentMethodId: gmRes.body.id, amountCop: 80000, durationDays: 30, receiptImageData: tinyPng });
    assert.equal(prRes.status, 201);
    assert.equal(prRes.body.status, 'pending');

    // 9 y 10. Propietario envía comprobante SaaS y Superadmin aprueba (renovación)
    const saasInfo = await request(app).get('/api/owner/saas-subscription').set('Authorization', `Bearer ${ownerToken}`);
    const saasMethodId = saasInfo.body.saasPaymentMethods[0].id;
    const srRes = await request(app)
      .post('/api/owner/saas-subscription/requests')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ saasPaymentMethodId: saasMethodId, amountCop: 150000, receiptImageData: tinyPng });
    assert.equal(srRes.status, 201);

    const approveRes = await request(app)
      .post(`/api/superadmin/subscriptions/requests/${srRes.body.id}/approve`)
      .set('Authorization', `Bearer ${superToken}`);
    assert.equal(approveRes.status, 200);
    assert.ok(approveRes.body.periodEndsAt);

    // 12. Aislamiento: otro gimnasio no puede consultar clientes de DEMO GYM
    const [gO] = await pool.execute("INSERT INTO gyms (uuid, name, status) VALUES (?, ?, 'active')", [crypto.randomUUID(), `OTHER GYM ${suffix}`]);
    gymOtherId = gO.insertId;
    const [oO] = await pool.execute(
      "INSERT INTO users (gym_id, role, full_name, email, password_hash, is_active, account_status) VALUES (?, 'owner', 'Other', ?, ?, 1, 'active')",
      [gymOtherId, `other-${suffix}@demo.test`, hash]
    );
    ownerOtherId = oO.insertId;
    const otherLogin = await request(app).post('/api/auth/login').send({ email: `other-${suffix}@demo.test`, password: 'DemoPass123!' });
    const crossClient = await request(app).get(`/api/clients/${clientId}`).set('Authorization', `Bearer ${otherLogin.body.token}`);
    assert.equal(crossClient.status, 404);
  } finally {
    if (gymDemoId) await pool.execute('DELETE FROM gyms WHERE id = ?', [gymDemoId]);
    if (gymOtherId) await pool.execute('DELETE FROM gyms WHERE id = ?', [gymOtherId]);
    if (superId) await pool.execute('DELETE FROM users WHERE id = ?', [superId]);
  }
});

test('Prueba de ciclo de vencimientos (expirationJob.js) en America/Bogota sin duplicados', async () => {
  const { createApp } = await import('../src/app.js');
  const app = createApp();
  const { pool } = await import('../src/config/db.js');
  const { runExpirationCheck } = await import('../src/jobs/expirationJob.js');
  const { nowBogota } = await import('../src/services/timezone.js');

  const suffix = Date.now();
  let gymId = null;
  try {
    const [gRes] = await pool.execute("INSERT INTO gyms (uuid, name, status) VALUES (?, ?, 'active')", [crypto.randomUUID(), `EXP TEST GYM ${suffix}`]);
    gymId = gRes.insertId;

    await pool.execute(
      `INSERT INTO notification_settings (gym_id, notify_7_days, notify_3_days, notify_1_day, notify_same_day, notify_after_expired, whatsapp_enabled)
       VALUES (?, 1, 1, 1, 1, 1, 0)`,
      [gymId]
    );

    const [c1] = await pool.execute("INSERT INTO clients (gym_id, full_name, document_number, email, phone, registered_at) VALUES (?, 'Cliente Por Vencer', ?, ?, '3001112233', NOW())", [gymId, `DOC1-${suffix}`, `exp1-${suffix}@test.com`]);
    const [c2] = await pool.execute("INSERT INTO clients (gym_id, full_name, document_number, email, phone, registered_at) VALUES (?, 'Cliente Vencido', ?, ?, '3004445566', NOW())", [gymId, `DOC2-${suffix}`, `exp2-${suffix}@test.com`]);

    const now = nowBogota();
    const startsStr = now.minus({ days: 27 }).toFormat('yyyy-MM-dd HH:mm:ss');
    const endsIn3DaysStr = now.plus({ days: 3 }).toFormat('yyyy-MM-dd HH:mm:ss');
    const endsYesterdayStr = now.minus({ days: 1 }).toFormat('yyyy-MM-dd HH:mm:ss');

    const [m1] = await pool.execute(
      `INSERT INTO memberships (gym_id, client_id, plan_name_snapshot, price_cop, starts_at, ends_at, status)
       VALUES (?, ?, 'Plan Mensual', 80000, ?, ?, 'active')`,
      [gymId, c1.insertId, startsStr, endsIn3DaysStr]
    );
    const [m2] = await pool.execute(
      `INSERT INTO memberships (gym_id, client_id, plan_name_snapshot, price_cop, starts_at, ends_at, status)
       VALUES (?, ?, 'Plan Mensual', 80000, ?, ?, 'active')`,
      [gymId, c2.insertId, startsStr, endsYesterdayStr]
    );

    // Primera ejecución
    await runExpirationCheck();

    const [m1After] = await pool.execute('SELECT status FROM memberships WHERE id = ?', [m1.insertId]);
    const [m2After] = await pool.execute('SELECT status FROM memberships WHERE id = ?', [m2.insertId]);
    assert.equal(m1After[0].status, 'expiring_soon');
    assert.equal(m2After[0].status, 'expired');

    const [notifs1] = await pool.execute('SELECT event_type, dedup_key FROM notifications WHERE gym_id = ?', [gymId]);
    assert.equal(notifs1.length, 2);

    // Segunda ejecución: no debe duplicar notificaciones
    await runExpirationCheck();
    const [notifs2] = await pool.execute('SELECT id FROM notifications WHERE gym_id = ?', [gymId]);
    assert.equal(notifs2.length, 2);
  } finally {
    if (gymId) await pool.execute('DELETE FROM gyms WHERE id = ?', [gymId]);
  }
});

test('Superadmin consulta clientes por gimnasio y pagos de clientes de todos los gimnasios', async () => {
  const { createApp } = await import('../src/app.js');
  const app = createApp();
  const { pool } = await import('../src/config/db.js');
  const { default: bcrypt } = await import('bcryptjs');

  const suffix = Date.now();
  const hash = await bcrypt.hash('DemoPass123!', 10);
  let superId = null;
  let gymId = null;
  try {
    const [sRes] = await pool.execute(
      "INSERT INTO users (gym_id, role, full_name, email, password_hash, is_active, account_status) VALUES (NULL, 'superadmin', 'Super Test', ?, ?, 1, 'active')",
      [`superclients-${suffix}@demo.test`, hash]
    );
    superId = sRes.insertId;

    const [gRes] = await pool.execute("INSERT INTO gyms (uuid, name, status) VALUES (?, ?, 'active')", [crypto.randomUUID(), `SA CLIENTS GYM ${suffix}`]);
    gymId = gRes.insertId;

    const [cRes] = await pool.execute("INSERT INTO clients (gym_id, full_name, document_number, email, phone, registered_at) VALUES (?, 'Cliente SA', ?, ?, '3009998877', NOW())", [gymId, `DOCSA-${suffix}`, `csa-${suffix}@test.com`]);
    const [mRes] = await pool.execute("INSERT INTO memberships (gym_id, client_id, plan_name_snapshot, price_cop, starts_at, ends_at, status) VALUES (?, ?, 'Plan SA', 95000, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), 'active')", [gymId, cRes.insertId]);
    await pool.execute("INSERT INTO payments (gym_id, client_id, membership_id, recorded_by_user_id, receipt_code, amount_cop, payment_method, status, paid_at) VALUES (?, ?, ?, ?, ?, 95000, 'nequi', 'paid', NOW())", [gymId, cRes.insertId, mRes.insertId, superId, `REC-${suffix}`]);

    const login = await request(app).post('/api/auth/login').send({ email: `superclients-${suffix}@demo.test`, password: 'DemoPass123!' });
    assert.equal(login.status, 200);
    const token = login.body.token;

    const clientsRes = await request(app).get(`/api/superadmin/gyms/${gymId}/clients`).set('Authorization', `Bearer ${token}`);
    assert.equal(clientsRes.status, 200);
    assert.equal(clientsRes.body.length, 1);
    assert.equal(clientsRes.body[0].full_name, 'Cliente SA');

    const payRes = await request(app).get(`/api/superadmin/client-payments?gymId=${gymId}`).set('Authorization', `Bearer ${token}`);
    assert.equal(payRes.status, 200);
    assert.equal(payRes.body.length, 1);
    assert.equal(Number(payRes.body[0].amount_cop), 95000);
  } finally {
    if (gymId) await pool.execute('DELETE FROM gyms WHERE id = ?', [gymId]);
    if (superId) await pool.execute('DELETE FROM users WHERE id = ?', [superId]);
    await pool.end();
  }
});
