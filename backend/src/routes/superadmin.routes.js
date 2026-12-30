import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, query } from '../config/db.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { logAudit } from '../services/audit.js';
import { nowBogota, toBogotaSql } from '../services/timezone.js';

const router = Router();
router.use(authenticate, requireRole('superadmin'));

// Estadísticas generales y financieras reales de la plataforma SaaS (solo pagos aprobados)
router.get('/stats', async (req, res, next) => {
  try {
    const [gymsCount] = await query(
      `SELECT
        COUNT(*) AS totalGyms,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeGyms,
        SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspendedGyms
       FROM gyms`
    );
    const [clientsCount] = await query('SELECT COUNT(*) AS totalClients FROM clients WHERE is_active = 1');
    const [revenue] = await query(
      `SELECT
        COALESCE(SUM(amount_cop), 0) AS platformRevenueCop,
        COALESCE(SUM(CASE WHEN DATE(paid_at) = CURDATE() THEN amount_cop ELSE 0 END), 0) AS todayRevenueCop,
        COALESCE(SUM(CASE WHEN YEARWEEK(paid_at, 1) = YEARWEEK(CURDATE(), 1) THEN amount_cop ELSE 0 END), 0) AS weekRevenueCop,
        COALESCE(SUM(CASE WHEN MONTH(paid_at) = MONTH(CURDATE()) AND YEAR(paid_at) = YEAR(CURDATE()) THEN amount_cop ELSE 0 END), 0) AS monthlyRevenueCop,
        COALESCE(SUM(CASE WHEN YEAR(paid_at) = YEAR(CURDATE()) THEN amount_cop ELSE 0 END), 0) AS yearRevenueCop,
        COUNT(*) AS approvedPaymentsCount
       FROM gym_subscription_payments`
    );
    const [subsCount] = await query(
      `SELECT
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeSubscriptions,
        SUM(CASE WHEN ends_at < NOW() THEN 1 ELSE 0 END) AS expiredSubscriptions,
        SUM(CASE WHEN status = 'active' AND ends_at BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS expiringSubscriptions
       FROM gym_subscriptions`
    );
    const [pendingReqs] = await query(
      `SELECT
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pendingApprovalsCount,
        SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejectedRequestsCount
       FROM saas_subscription_requests`
    );
    const [ownersCount] = await query("SELECT COUNT(*) AS totalOwners FROM users WHERE role = 'owner'");

    return res.json({
      ...gymsCount,
      ...clientsCount,
      ...revenue,
      ...subsCount,
      ...pendingReqs,
      ...ownersCount
    });
  } catch (err) {
    return next(err);
  }
});

// Series financieras reales por período (day, week, month, year)
router.get('/finance/series', async (req, res, next) => {
  try {
    const period = req.query.period || 'month';
    let groupExpr = "DATE_FORMAT(paid_at, '%Y-%m-%d')";
    let whereExpr = 'paid_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)';
    if (period === 'day') {
      groupExpr = "DATE_FORMAT(paid_at, '%H:00')";
      whereExpr = 'DATE(paid_at) = CURDATE()';
    } else if (period === 'week') {
      groupExpr = "DATE_FORMAT(paid_at, '%Y-%m-%d')";
      whereExpr = 'paid_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)';
    } else if (period === 'year') {
      groupExpr = "DATE_FORMAT(paid_at, '%Y-%m')";
      whereExpr = 'YEAR(paid_at) = YEAR(CURDATE())';
    }

    const rows = await query(
      `SELECT ${groupExpr} AS label, COALESCE(SUM(amount_cop), 0) AS totalCop, COUNT(*) AS count
       FROM gym_subscription_payments
       WHERE ${whereExpr}
       GROUP BY label
       ORDER BY label ASC`
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

// Listar gimnasios con su suscripción personalizada actual
router.get('/gyms', async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT g.*,
        (SELECT u.email FROM users u WHERE u.gym_id = g.id AND u.role = 'owner' LIMIT 1) AS owner_email,
        (SELECT u.full_name FROM users u WHERE u.gym_id = g.id AND u.role = 'owner' LIMIT 1) AS owner_name,
        gs.id AS subscription_id,
        COALESCE(gs.custom_plan_name, sp.name, 'Plan personalizado') AS plan_name,
        gs.agreed_price_cop,
        gs.duration_days,
        gs.description AS plan_description,
        gs.allowed_payment_method_id,
        gs.status AS subscription_status,
        gs.payment_status,
        gs.starts_at AS subscription_starts_at,
        gs.ends_at AS subscription_ends_at
       FROM gyms g
       LEFT JOIN gym_subscriptions gs ON gs.id = (
         SELECT id FROM gym_subscriptions WHERE gym_id = g.id ORDER BY id DESC LIMIT 1
       )
       LEFT JOIN saas_plans sp ON sp.id = gs.saas_plan_id
       ORDER BY g.created_at DESC`
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

const createGymSchema = z.object({
  name: z.string().trim().min(2, 'El nombre del gimnasio debe tener al menos 2 caracteres.'),
  nitOrDoc: z.string().trim().optional().or(z.literal('')),
  phone: z.string().trim().optional().or(z.literal('')),
  email: z.string().trim().email('Correo del gimnasio inválido.').optional().or(z.literal('')),
  address: z.string().trim().optional().or(z.literal('')),
  city: z.string().trim().optional().or(z.literal('')),
  ownerName: z.string().trim().min(2, 'El nombre del propietario es obligatorio.'),
  ownerEmail: z.string().trim().email('El correo del propietario es inválido.'),
  ownerPassword: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres.'),
  planName: z.string().trim().min(2, 'El nombre del plan es obligatorio.').default('Plan personalizado'),
  agreedPriceCop: z.coerce.number().min(0, 'El precio no puede ser negativo.'),
  durationDays: z.coerce.number().int().min(1, 'La duración debe ser de al menos 1 día.'),
  startsAt: z.string().optional().or(z.literal('')),
  planDescription: z.string().trim().optional().or(z.literal('')),
  allowedPaymentMethodId: z.coerce.number().int().positive().optional().nullable(),
  paymentStatus: z.enum(['paid', 'pending']).default('pending')
});

// Registrar gimnasio + propietario + suscripción personalizada
router.post('/gyms', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const parsed = createGymSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos para registrar gimnasio.', details: parsed.error.flatten() });
    }
    const d = parsed.data;

    await conn.beginTransaction();
    const uuid = crypto.randomUUID();
    const [gymRes] = await conn.execute(
      `INSERT INTO gyms (uuid, name, nit_or_doc, phone, email, address, city, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
      [uuid, d.name.trim(), d.nitOrDoc || null, d.phone || null, d.email || null, d.address || null, d.city || 'Bogotá']
    );
    const gymId = gymRes.insertId;

    const hash = await bcrypt.hash(d.ownerPassword, 12);
    await conn.execute(
      `INSERT INTO users (gym_id, role, full_name, email, password_hash, phone, is_active)
       VALUES (?, 'owner', ?, ?, ?, ?, 1)`,
      [gymId, d.ownerName.trim(), d.ownerEmail.trim().toLowerCase(), hash, d.phone || null]
    );

    const start = d.startsAt ? nowBogota().set({ year: Number(d.startsAt.slice(0, 4)), month: Number(d.startsAt.slice(5, 7)), day: Number(d.startsAt.slice(8, 10)) }) : nowBogota();
    const ends = start.plus({ days: d.durationDays });
    const amountPaid = d.paymentStatus === 'paid' ? d.agreedPriceCop : 0;

    const [subRes] = await conn.execute(
      `INSERT INTO gym_subscriptions (gym_id, saas_plan_id, custom_plan_name, agreed_price_cop, duration_days, description, allowed_payment_method_id, status, payment_status, starts_at, ends_at, amount_paid_cop, payment_reference)
       VALUES (?, NULL, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)`,
      [
        gymId,
        d.planName,
        d.agreedPriceCop,
        d.durationDays,
        d.planDescription || null,
        d.allowedPaymentMethodId || null,
        d.paymentStatus,
        toBogotaSql(start),
        toBogotaSql(ends),
        amountPaid,
        `INIT-${uuid.slice(0, 8)}`
      ]
    );

    if (d.paymentStatus === 'paid' && d.allowedPaymentMethodId) {
      await conn.execute(
        `INSERT INTO gym_subscription_payments (gym_id, subscription_id, payment_method_id, amount_cop, paid_at, period_starts_at, period_ends_at, notes, recorded_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Pago inicial al registrar gimnasio', ?)`,
        [gymId, subRes.insertId, d.allowedPaymentMethodId, d.agreedPriceCop, toBogotaSql(nowBogota()), toBogotaSql(start), toBogotaSql(ends), req.user.userId]
      );
    }

    await conn.execute('INSERT INTO notification_settings (gym_id) VALUES (?)', [gymId]);
    await conn.commit();

    await logAudit({
      gymId,
      userId: req.user.userId,
      action: 'SUPERADMIN_CREATE_GYM',
      entityType: 'gym',
      entityId: gymId,
      details: { name: d.name, planName: d.planName, agreedPriceCop: d.agreedPriceCop, durationDays: d.durationDays },
      ip: req.ip
    });

    return res.status(201).json({ id: gymId, uuid, name: d.name });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'El correo del propietario ya está registrado.' });
    }
    return next(err);
  } finally {
    conn.release();
  }
});

// Editar o suspender gimnasio
router.patch('/gyms/:id', async (req, res, next) => {
  try {
    const gymId = Number(req.params.id);
    const { name, status, phone, city, address } = req.body;
    await query(
      `UPDATE gyms
       SET name = COALESCE(?, name),
           status = COALESCE(?, status),
           phone = COALESCE(?, phone),
           city = COALESCE(?, city),
           address = COALESCE(?, address)
       WHERE id = ?`,
      [name || null, status || null, phone || null, city || null, address || null, gymId]
    );
    await logAudit({
      gymId,
      userId: req.user.userId,
      action: 'SUPERADMIN_UPDATE_GYM',
      entityType: 'gym',
      entityId: gymId,
      details: { status },
      ip: req.ip
    });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Actividad reciente real desde audit_logs
router.get('/activity', async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT a.id, a.action, a.entity_type, a.entity_id, a.created_at, u.full_name AS actor_name, g.name AS gym_name
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.user_id
       LEFT JOIN gyms g ON g.id = a.gym_id
       ORDER BY a.created_at DESC
       LIMIT 12`
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

// Planes comerciales SaaS
router.get('/plans', async (req, res, next) => {
  try {
    const rows = await query('SELECT * FROM saas_plans ORDER BY price_cop ASC');
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

router.patch('/plans/:id', async (req, res, next) => {
  try {
    const planId = Number(req.params.id);
    const { name, priceCop, durationDays, maxClients, maxEmployees, description, isActive } = req.body;
    await query(
      `UPDATE saas_plans
       SET name = COALESCE(?, name),
           price_cop = COALESCE(?, price_cop),
           duration_days = COALESCE(?, duration_days),
           max_clients = ?,
           max_employees = ?,
           description = COALESCE(?, description),
           is_active = COALESCE(?, is_active)
       WHERE id = ?`,
      [
        name || null,
        priceCop ?? null,
        durationDays ?? null,
        maxClients ?? null,
        maxEmployees ?? null,
        description || null,
        isActive ?? null,
        planId
      ]
    );
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Métodos de pago personalizables (con categorías, logos, QR, orden y pasarela)
router.get('/payment-methods', async (req, res, next) => {
  try {
    const gatewayConfigured = Boolean(process.env.PAYMENT_GATEWAY_PUBLIC_KEY && process.env.PAYMENT_GATEWAY_PRIVATE_KEY);
    const rows = await query('SELECT * FROM saas_payment_methods ORDER BY sort_order ASC, id ASC');
    return res.json(
      rows.map((r) => ({
        ...r,
        gateway_ready: r.requires_gateway ? gatewayConfigured : true
      }))
    );
  } catch (err) {
    return next(err);
  }
});

router.post('/payment-methods', async (req, res, next) => {
  try {
    const {
      name,
      category = 'personalizado',
      description = null,
      logoUrl = null,
      qrImageData = null,
      holderName = null,
      accountNumber = null,
      instructions = null,
      sortOrder = 0,
      requiresGateway = 0
    } = req.body || {};

    const cleanName = String(name || '').trim();
    if (cleanName.length < 2) {
      return res.status(400).json({ error: 'El nombre del método de pago es obligatorio.' });
    }
    const result = await query(
      `INSERT INTO saas_payment_methods
       (name, category, description, logo_url, qr_image_data, holder_name, account_number, instructions, sort_order, requires_gateway, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        cleanName,
        category,
        description || null,
        logoUrl || null,
        qrImageData || null,
        holderName || null,
        accountNumber || null,
        instructions || null,
        Number(sortOrder) || 0,
        requiresGateway ? 1 : 0
      ]
    );
    return res.status(201).json({ id: result.insertId, name: cleanName, category, is_active: 1 });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Ya existe un método de pago con ese nombre.' });
    }
    return next(err);
  }
});

router.patch('/payment-methods/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const {
      name,
      category,
      description,
      logoUrl,
      qrImageData,
      holderName,
      accountNumber,
      instructions,
      sortOrder,
      requiresGateway,
      isActive
    } = req.body || {};
    await query(
      `UPDATE saas_payment_methods
       SET name = COALESCE(?, name),
           category = COALESCE(?, category),
           description = COALESCE(?, description),
           logo_url = COALESCE(?, logo_url),
           qr_image_data = COALESCE(?, qr_image_data),
           holder_name = COALESCE(?, holder_name),
           account_number = COALESCE(?, account_number),
           instructions = COALESCE(?, instructions),
           sort_order = COALESCE(?, sort_order),
           requires_gateway = COALESCE(?, requires_gateway),
           is_active = COALESCE(?, is_active)
       WHERE id = ?`,
      [
        name ? String(name).trim() : null,
        category ?? null,
        description ?? null,
        logoUrl ?? null,
        qrImageData ?? null,
        holderName ?? null,
        accountNumber ?? null,
        instructions ?? null,
        sortOrder ?? null,
        requiresGateway ?? null,
        isActive ?? null,
        id
      ]
    );
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.delete('/payment-methods/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const used = await query('SELECT COUNT(*) AS cnt FROM gym_subscription_payments WHERE payment_method_id = ?', [id]);
    if (used[0]?.cnt > 0) {
      return res.status(409).json({ error: 'No se puede eliminar un método de pago que ya tiene transacciones registradas.' });
    }
    await query('DELETE FROM saas_payment_methods WHERE id = ?', [id]);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Historial y registro de pagos de suscripciones SaaS
router.get('/subscriptions/payments', async (req, res, next) => {
  try {
    const { gymId = '', from = '', to = '' } = req.query;
    let sql = `
      SELECT p.*, g.name AS gym_name, pm.name AS payment_method_name, u.full_name AS recorded_by_name
      FROM gym_subscription_payments p
      JOIN gyms g ON g.id = p.gym_id
      JOIN saas_payment_methods pm ON pm.id = p.payment_method_id
      JOIN users u ON u.id = p.recorded_by_user_id
      WHERE 1=1
    `;
    const params = [];
    if (gymId) {
      sql += ' AND p.gym_id = ?';
      params.push(Number(gymId));
    }
    if (from) {
      sql += ' AND p.paid_at >= ?';
      params.push(`${from} 00:00:00`);
    }
    if (to) {
      sql += ' AND p.paid_at <= ?';
      params.push(`${to} 23:59:59`);
    }
    sql += ' ORDER BY p.paid_at DESC LIMIT 200';
    const rows = await query(sql, params);
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

const subPaymentSchema = z.object({
  gymId: z.coerce.number().int().positive(),
  paymentMethodId: z.coerce.number().int().positive(),
  amountCop: z.coerce.number().positive('El monto debe ser mayor a 0.'),
  notes: z.string().trim().optional().or(z.literal(''))
});

router.post('/subscriptions/payments', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const parsed = subPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de pago inválidos.', details: parsed.error.flatten() });
    }
    const d = parsed.data;
    await conn.beginTransaction();

    const [subs] = await conn.execute(
      'SELECT * FROM gym_subscriptions WHERE gym_id = ? ORDER BY id DESC LIMIT 1',
      [d.gymId]
    );
    if (subs.length === 0) {
      throw new Error('El gimnasio no tiene una suscripción configurada.');
    }
    const sub = subs[0];
    const now = nowBogota();
    const periodStart = now;
    const periodEnd = periodStart.plus({ days: sub.duration_days || 30 });

    const [pRes] = await conn.execute(
      `INSERT INTO gym_subscription_payments (gym_id, subscription_id, payment_method_id, amount_cop, paid_at, period_starts_at, period_ends_at, notes, recorded_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.gymId,
        sub.id,
        d.paymentMethodId,
        d.amountCop,
        toBogotaSql(now),
        toBogotaSql(periodStart),
        toBogotaSql(periodEnd),
        d.notes || null,
        req.user.userId
      ]
    );

    await conn.execute(
      `UPDATE gym_subscriptions
       SET status = 'active',
           payment_status = 'paid',
           starts_at = ?,
           ends_at = ?,
           amount_paid_cop = amount_paid_cop + ?
       WHERE id = ?`,
      [toBogotaSql(periodStart), toBogotaSql(periodEnd), d.amountCop, sub.id]
    );

    await conn.commit();

    await logAudit({
      gymId: d.gymId,
      userId: req.user.userId,
      action: 'SUPERADMIN_RECORD_SUB_PAYMENT',
      entityType: 'gym_subscription_payment',
      entityId: pRes.insertId,
      details: { amountCop: d.amountCop, periodEndsAt: toBogotaSql(periodEnd) },
      ip: req.ip
    });

    return res.status(201).json({ id: pRes.insertId, periodEndsAt: toBogotaSql(periodEnd) });
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    conn.release();
  }
});

// Solicitudes de pago de suscripciones SaaS (comprobantes de propietarios)
router.get('/subscriptions/requests', async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT r.*, g.name AS gym_name, u.full_name AS owner_name, u.email AS owner_email
       FROM saas_subscription_requests r
       JOIN gyms g ON g.id = r.gym_id
       JOIN users u ON u.id = r.owner_user_id
       ORDER BY FIELD(r.status, 'pending', 'approved', 'rejected'), r.created_at DESC
       LIMIT 100`
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

router.post('/subscriptions/requests/:id/approve', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const requestId = Number(req.params.id);
    await conn.beginTransaction();

    const [reqs] = await conn.execute('SELECT * FROM saas_subscription_requests WHERE id = ? FOR UPDATE', [requestId]);
    if (reqs.length === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'Solicitud no encontrada.' });
    }
    const r = reqs[0];
    if (r.status !== 'pending') {
      await conn.rollback();
      return res.status(409).json({ error: 'Esta solicitud ya fue procesada.' });
    }

    const [subs] = await conn.execute('SELECT * FROM gym_subscriptions WHERE id = ? LIMIT 1', [r.subscription_id]);
    const sub = subs[0];
    const now = nowBogota();
    const periodEnd = now.plus({ days: sub?.duration_days || 30 });

    const [pRes] = await conn.execute(
      `INSERT INTO gym_subscription_payments (gym_id, subscription_id, payment_method_id, amount_cop, paid_at, period_starts_at, period_ends_at, notes, recorded_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        r.gym_id,
        r.subscription_id,
        r.saas_payment_method_id,
        r.amount_cop,
        toBogotaSql(now),
        toBogotaSql(now),
        toBogotaSql(periodEnd),
        r.reference_note || 'Comprobante SaaS aprobado',
        req.user.userId
      ]
    );

    await conn.execute(
      `UPDATE gym_subscriptions
       SET status = 'active', payment_status = 'paid', starts_at = ?, ends_at = ?, amount_paid_cop = amount_paid_cop + ?
       WHERE id = ?`,
      [toBogotaSql(now), toBogotaSql(periodEnd), r.amount_cop, r.subscription_id]
    );

    await conn.execute(
      `UPDATE saas_subscription_requests
       SET status = 'approved', reviewed_by_user_id = ?, reviewed_at = ?, approved_payment_id = ?
       WHERE id = ?`,
      [req.user.userId, toBogotaSql(now), pRes.insertId, r.id]
    );

    await conn.commit();
    return res.json({ ok: true, paymentId: pRes.insertId, periodEndsAt: toBogotaSql(periodEnd) });
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    conn.release();
  }
});

router.post('/subscriptions/requests/:id/reject', async (req, res, next) => {
  try {
    const requestId = Number(req.params.id);
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 3) {
      return res.status(400).json({ error: 'Debes indicar el motivo del rechazo.' });
    }
    const result = await query(
      `UPDATE saas_subscription_requests
       SET status = 'rejected', rejection_reason = ?, reviewed_by_user_id = ?, reviewed_at = ?
       WHERE id = ? AND status = 'pending'`,
      [reason, req.user.userId, toBogotaSql(nowBogota()), requestId]
    );
    if (result.affectedRows === 0) {
      return res.status(409).json({ error: 'Solicitud no encontrada o ya procesada.' });
    }
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Ajustar suscripción de gimnasio (días adicionales, precio personalizado, estado)
router.patch('/subscriptions/:id', async (req, res, next) => {
  try {
    const subId = Number(req.params.id);
    const { addDays, agreedPriceCop, status, customPlanName } = req.body || {};

    const rows = await query('SELECT * FROM gym_subscriptions WHERE id = ? LIMIT 1', [subId]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Suscripción no encontrada.' });
    }
    const sub = rows[0];

    let nextEndsAt = null;
    if (addDays && Number(addDays) !== 0) {
      const base = new Date(sub.ends_at);
      base.setDate(base.getDate() + Number(addDays));
      nextEndsAt = base.toISOString().slice(0, 19).replace('T', ' ');
    }

    await query(
      `UPDATE gym_subscriptions
       SET agreed_price_cop = COALESCE(?, agreed_price_cop),
           custom_plan_name = COALESCE(?, custom_plan_name),
           status = COALESCE(?, status),
           ends_at = COALESCE(?, ends_at)
       WHERE id = ?`,
      [agreedPriceCop ?? null, customPlanName ?? null, status ?? null, nextEndsAt, subId]
    );

    await logAudit({
      gymId: sub.gym_id,
      userId: req.user.userId,
      action: 'SUPERADMIN_UPDATE_SUBSCRIPTION',
      entityType: 'gym_subscription',
      entityId: subId,
      details: { addDays, agreedPriceCop, status },
      ip: req.ip
    });

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Consultar clientes por gimnasio
router.get('/gyms/:id/clients', async (req, res, next) => {
  try {
    const gymId = Number(req.params.id);
    if (!Number.isInteger(gymId) || gymId <= 0) {
      return res.status(400).json({ message: 'ID de gimnasio inválido.' });
    }
    const rows = await query(
      `SELECT c.id, c.full_name, c.email, c.phone, c.document_number, c.is_active, c.created_at,
              m.status AS membership_status, m.plan_name_snapshot, m.starts_at, m.ends_at
       FROM clients c
       LEFT JOIN memberships m ON m.id = (
         SELECT id FROM memberships WHERE client_id = c.id ORDER BY id DESC LIMIT 1
       )
       WHERE c.gym_id = ?
       ORDER BY c.created_at DESC`,
      [gymId]
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

// Supervisar pagos de clientes de todos los gimnasios
router.get('/client-payments', async (req, res, next) => {
  try {
    const gymId = req.query.gymId ? Number(req.query.gymId) : null;
    const params = [];
    let where = '';
    if (gymId && Number.isInteger(gymId) && gymId > 0) {
      where = 'WHERE p.gym_id = ?';
      params.push(gymId);
    }
    const rows = await query(
      `SELECT p.id, p.gym_id, g.name AS gym_name, p.client_id, c.full_name AS client_name,
              p.amount_cop, p.payment_method, p.receipt_code, p.status, p.paid_at,
              m.plan_name_snapshot
       FROM payments p
       JOIN gyms g ON g.id = p.gym_id
       JOIN clients c ON c.id = p.client_id
       LEFT JOIN memberships m ON m.id = p.membership_id
       ${where}
       ORDER BY p.paid_at DESC
       LIMIT 200`,
      params
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

export default router;
