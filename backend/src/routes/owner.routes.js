import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, query } from '../config/db.js';
import { authenticate, requireGymContext, requireRole } from '../middleware/auth.js';
import { calculateExpiration, nowBogota, toBogotaSql } from '../services/timezone.js';

const router = Router();
router.use(authenticate, requireRole('superadmin', 'owner'), requireGymContext);

// Información del gimnasio incluyendo enlace único de registro
router.get('/gym-info', async (req, res, next) => {
  try {
    const rows = await query('SELECT id, uuid, name, city, phone, status FROM gyms WHERE id = ? LIMIT 1', [req.gymId]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Gimnasio no encontrado.' });
    }
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

// Listar empleados del gimnasio
router.get('/employees', async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT id, full_name, email, phone, permissions_json, is_active, last_login_at, created_at
       FROM users WHERE gym_id = ? AND role = 'employee' ORDER BY created_at DESC`,
      [req.gymId]
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

const employeeSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  phone: z.string().optional(),
  permissions: z
    .object({
      canRecordPayments: z.boolean().default(true),
      canRenewMemberships: z.boolean().default(true),
      canEditClients: z.boolean().default(true)
    })
    .optional()
});

router.post('/employees', async (req, res, next) => {
  try {
    const parsed = employeeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de empleado inválidos.' });
    }
    const d = parsed.data;
    const hash = await bcrypt.hash(d.password, 12);
    const result = await query(
      `INSERT INTO users (gym_id, role, full_name, email, password_hash, phone, permissions_json, is_active)
       VALUES (?, 'employee', ?, ?, ?, ?, ?, 1)`,
      [
        req.gymId,
        d.fullName.trim(),
        d.email.trim().toLowerCase(),
        hash,
        d.phone || null,
        JSON.stringify(d.permissions || { canRecordPayments: true, canRenewMemberships: true, canEditClients: true })
      ]
    );
    return res.status(201).json({ id: result.insertId });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'El correo ya está registrado.' });
    }
    return next(err);
  }
});

router.patch('/employees/:id/toggle', async (req, res, next) => {
  try {
    await query('UPDATE users SET is_active = NOT is_active WHERE id = ? AND gym_id = ? AND role = "employee"', [
      Number(req.params.id),
      req.gymId
    ]);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Configuración de notificaciones del gimnasio
router.get('/notification-settings', async (req, res, next) => {
  try {
    const rows = await query('SELECT * FROM notification_settings WHERE gym_id = ? LIMIT 1', [req.gymId]);
    return res.json(rows[0] || {});
  } catch (err) {
    return next(err);
  }
});

router.patch('/notification-settings', async (req, res, next) => {
  try {
    const { notify7Days, notify3Days, notify1Day, notifySameDay, notifyAfterExpired, whatsappEnabled, pushEnabled } =
      req.body;
    await query(
      `UPDATE notification_settings
       SET notify_7_days = COALESCE(?, notify_7_days),
           notify_3_days = COALESCE(?, notify_3_days),
           notify_1_day = COALESCE(?, notify_1_day),
           notify_same_day = COALESCE(?, notify_same_day),
           notify_after_expired = COALESCE(?, notify_after_expired),
           whatsapp_enabled = COALESCE(?, whatsapp_enabled),
           push_enabled = COALESCE(?, push_enabled)
       WHERE gym_id = ?`,
      [notify7Days, notify3Days, notify1Day, notifySameDay, notifyAfterExpired, whatsappEnabled, pushEnabled, req.gymId]
    );
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Métodos de pago configurables del gimnasio
router.get('/payment-methods', async (req, res, next) => {
  try {
    const rows = await query('SELECT * FROM gym_payment_methods WHERE gym_id = ? ORDER BY id ASC', [req.gymId]);
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

const gymMethodSchema = z.object({
  name: z.string().trim().min(2, 'El nombre del método es obligatorio.'),
  methodType: z.enum(['banco', 'billetera', 'otro']).default('billetera'),
  holderName: z.string().trim().optional().or(z.literal('')),
  accountOrPhone: z.string().trim().optional().or(z.literal('')),
  accountType: z.string().trim().optional().or(z.literal('')),
  bankOrEntity: z.string().trim().optional().or(z.literal('')),
  qrImageData: z.string().optional().nullable(),
  instructions: z.string().trim().optional().or(z.literal('')),
  isActive: z.coerce.number().int().min(0).max(1).optional()
});

router.post('/payment-methods', async (req, res, next) => {
  try {
    const parsed = gymMethodSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos del método de pago inválidos.', details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const result = await query(
      `INSERT INTO gym_payment_methods (gym_id, name, method_type, holder_name, account_or_phone, account_type, bank_or_entity, qr_image_data, instructions, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        req.gymId,
        d.name,
        d.methodType,
        d.holderName || null,
        d.accountOrPhone || null,
        d.accountType || null,
        d.bankOrEntity || null,
        d.qrImageData || null,
        d.instructions || null
      ]
    );
    return res.status(201).json({ id: result.insertId });
  } catch (err) {
    return next(err);
  }
});

router.patch('/payment-methods/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { name, methodType, holderName, accountOrPhone, accountType, bankOrEntity, qrImageData, instructions, isActive } = req.body;
    const result = await query(
      `UPDATE gym_payment_methods
       SET name = COALESCE(?, name),
           method_type = COALESCE(?, method_type),
           holder_name = COALESCE(?, holder_name),
           account_or_phone = COALESCE(?, account_or_phone),
           account_type = COALESCE(?, account_type),
           bank_or_entity = COALESCE(?, bank_or_entity),
           qr_image_data = COALESCE(?, qr_image_data),
           instructions = COALESCE(?, instructions),
           is_active = COALESCE(?, is_active)
       WHERE id = ? AND gym_id = ?`,
      [
        name ?? null,
        methodType ?? null,
        holderName ?? null,
        accountOrPhone ?? null,
        accountType ?? null,
        bankOrEntity ?? null,
        qrImageData ?? null,
        instructions ?? null,
        isActive ?? null,
        id,
        req.gymId
      ]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Método de pago no encontrado en este gimnasio.' });
    }
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.delete('/payment-methods/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const result = await query('DELETE FROM gym_payment_methods WHERE id = ? AND gym_id = ?', [id, req.gymId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Método de pago no encontrado en este gimnasio.' });
    }
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Validación de solicitudes de pago (comprobantes)
router.get('/payment-requests', async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT pr.*, c.full_name AS client_name, c.document_number, c.email AS client_email
       FROM payment_requests pr
       JOIN clients c ON c.id = pr.client_id
       WHERE pr.gym_id = ?
       ORDER BY FIELD(pr.status, 'pending', 'approved', 'rejected'), pr.created_at DESC
       LIMIT 100`,
      [req.gymId]
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

function mapPaymentMethodEnum(name) {
  const n = String(name || '').toLowerCase();
  if (n.includes('efectivo')) return 'efectivo';
  if (n.includes('nequi')) return 'nequi';
  if (n.includes('daviplata')) return 'daviplata';
  if (n.includes('tarjeta')) return 'tarjeta';
  if (n.includes('transfer') || n.includes('banco')) return 'transferencia';
  return 'otros';
}

router.post('/payment-requests/:id/approve', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const requestId = Number(req.params.id);
    await conn.beginTransaction();

    const [reqs] = await conn.execute(
      'SELECT * FROM payment_requests WHERE id = ? AND gym_id = ? FOR UPDATE',
      [requestId, req.gymId]
    );
    if (reqs.length === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'Solicitud de pago no encontrada.' });
    }
    const pr = reqs[0];
    if (pr.status !== 'pending') {
      await conn.rollback();
      return res.status(409).json({ error: 'Esta solicitud ya fue procesada.' });
    }

    const now = nowBogota();
    const { startsAtSql, endsAtSql } = calculateExpiration(now, 'days', pr.duration_days || 30);

    const [mRes] = await conn.execute(
      `INSERT INTO memberships (gym_id, client_id, plan_id, plan_name_snapshot, price_cop, starts_at, ends_at, status, created_by_user_id)
       VALUES (?, ?, NULL, ?, ?, ?, ?, 'active', ?)`,
      [req.gymId, pr.client_id, `Mensualidad ${pr.duration_days || 30} días`, pr.amount_cop, startsAtSql, endsAtSql, req.user.userId]
    );

    const receiptCode = `TS-${req.gymId}-${now.toFormat('yyyyLLdd')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const [pRes] = await conn.execute(
      `INSERT INTO payments (gym_id, client_id, membership_id, amount_cop, payment_method, status, paid_at, recorded_by_user_id, receipt_code, idempotency_key, notes)
       VALUES (?, ?, ?, ?, ?, 'paid', ?, ?, ?, ?, ?)`,
      [
        req.gymId,
        pr.client_id,
        mRes.insertId,
        pr.amount_cop,
        mapPaymentMethodEnum(pr.payment_method_name),
        toBogotaSql(now),
        req.user.userId,
        receiptCode,
        `pr_${pr.id}`,
        pr.reference_note || `Comprobante aprobado (${pr.payment_method_name})`
      ]
    );

    await conn.execute(
      `UPDATE payment_requests
       SET status = 'approved', reviewed_by_user_id = ?, reviewed_at = ?, approved_payment_id = ?
       WHERE id = ?`,
      [req.user.userId, toBogotaSql(now), pRes.insertId, pr.id]
    );

    await conn.execute(
      `INSERT INTO notifications (gym_id, client_id, membership_id, target_role, channel, event_type, title, message)
       VALUES (?, ?, ?, 'client', 'in_app', 'payment_approved', 'Pago aprobado', ?)`,
      [req.gymId, pr.client_id, mRes.insertId, `Tu pago de $${Number(pr.amount_cop).toLocaleString('es-CO')} COP fue aprobado. Membresía activa.`]
    );

    await conn.commit();
    return res.json({ ok: true, paymentId: pRes.insertId, membershipId: mRes.insertId, receiptCode });
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    conn.release();
  }
});

router.post('/payment-requests/:id/reject', async (req, res, next) => {
  try {
    const requestId = Number(req.params.id);
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 3) {
      return res.status(400).json({ error: 'Debes indicar el motivo del rechazo.' });
    }
    const nowSql = toBogotaSql(nowBogota());
    const result = await query(
      `UPDATE payment_requests
       SET status = 'rejected', rejection_reason = ?, reviewed_by_user_id = ?, reviewed_at = ?
       WHERE id = ? AND gym_id = ? AND status = 'pending'`,
      [reason, req.user.userId, nowSql, requestId, req.gymId]
    );
    if (result.affectedRows === 0) {
      return res.status(409).json({ error: 'Solicitud no encontrada o ya procesada.' });
    }
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Suscripción SaaS del gimnasio ante TITAN SPORT y métodos oficiales activos
router.get('/saas-subscription', async (req, res, next) => {
  try {
    const gatewayConfigured = Boolean(process.env.PAYMENT_GATEWAY_PUBLIC_KEY && process.env.PAYMENT_GATEWAY_PRIVATE_KEY);
    const [subs, methods, payments, requests] = await Promise.all([
      query('SELECT * FROM gym_subscriptions WHERE gym_id = ? ORDER BY id DESC LIMIT 1', [req.gymId]),
      query(
        `SELECT id, name, category, logo_url, qr_image_data, holder_name, account_number, instructions, requires_gateway
         FROM saas_payment_methods WHERE is_active = 1 ORDER BY sort_order ASC, id ASC`
      ),
      query(
        `SELECT p.*, pm.name AS payment_method_name
         FROM gym_subscription_payments p
         JOIN saas_payment_methods pm ON pm.id = p.payment_method_id
         WHERE p.gym_id = ? ORDER BY p.paid_at DESC LIMIT 20`,
        [req.gymId]
      ),
      query(
        `SELECT id, payment_method_name, amount_cop, reference_note, status, rejection_reason, created_at
         FROM saas_subscription_requests WHERE gym_id = ? ORDER BY created_at DESC LIMIT 15`,
        [req.gymId]
      )
    ]);

    return res.json({
      subscription: subs[0] || null,
      saasPaymentMethods: methods.map((m) => ({
        ...m,
        gateway_ready: m.requires_gateway ? gatewayConfigured : true
      })),
      payments,
      requests
    });
  } catch (err) {
    return next(err);
  }
});

const saasReceiptSchema = z.object({
  saasPaymentMethodId: z.coerce.number().int().positive('Selecciona un método de pago.'),
  amountCop: z.coerce.number().positive('El importe debe ser mayor a 0.'),
  referenceNote: z.string().trim().max(255).optional().or(z.literal('')),
  receiptImageData: z.string().min(30, 'Debes adjuntar el comprobante.')
});

router.post('/saas-subscription/requests', async (req, res, next) => {
  try {
    const parsed = saasReceiptSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de solicitud inválidos.', details: parsed.error.flatten() });
    }
    const d = parsed.data;
    if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(d.receiptImageData)) {
      return res.status(400).json({ error: 'Formato inválido. Usa PNG, JPG o WEBP.' });
    }

    const subs = await query('SELECT id FROM gym_subscriptions WHERE gym_id = ? ORDER BY id DESC LIMIT 1', [req.gymId]);
    if (subs.length === 0) {
      return res.status(404).json({ error: 'Suscripción no encontrada.' });
    }
    const methods = await query('SELECT id, name FROM saas_payment_methods WHERE id = ? AND is_active = 1 LIMIT 1', [
      d.saasPaymentMethodId
    ]);
    if (methods.length === 0) {
      return res.status(404).json({ error: 'Método de pago no disponible.' });
    }

    const result = await query(
      `INSERT INTO saas_subscription_requests (gym_id, subscription_id, owner_user_id, saas_payment_method_id, payment_method_name, amount_cop, reference_note, receipt_image_data, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [req.gymId, subs[0].id, req.user.userId, methods[0].id, methods[0].name, d.amountCop, d.referenceNote || null, d.receiptImageData]
    );
    return res.status(201).json({ id: result.insertId, status: 'pending' });
  } catch (err) {
    return next(err);
  }
});

export default router;
