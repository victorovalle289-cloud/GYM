import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { pool, query } from '../config/db.js';
import { authenticate, requireGymContext, requireRole } from '../middleware/auth.js';
import { logAudit } from '../services/audit.js';
import { calculateExpiration, nowBogota, toBogotaSql } from '../services/timezone.js';

const router = Router();
router.use(authenticate, requireRole('superadmin', 'owner', 'employee'), requireGymContext);

// Historial de pagos con filtros
router.get('/', async (req, res, next) => {
  try {
    const { search = '', method = 'all', from = '', to = '' } = req.query;
    const like = `%${search.trim()}%`;
    let sql = `
      SELECT p.*, c.full_name AS client_name, c.document_number, m.plan_name_snapshot, u.full_name AS recorded_by_name
      FROM payments p
      JOIN clients c ON c.id = p.client_id
      JOIN memberships m ON m.id = p.membership_id
      JOIN users u ON u.id = p.recorded_by_user_id
      WHERE p.gym_id = ?
        AND (c.full_name LIKE ? OR c.document_number LIKE ? OR p.receipt_code LIKE ?)
    `;
    const params = [req.gymId, like, like, like];

    if (method !== 'all') {
      sql += ' AND p.payment_method = ?';
      params.push(method);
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

const paymentSchema = z.object({
  clientId: z.coerce.number().int().positive(),
  planId: z.coerce.number().int().positive().optional().nullable(),
  planName: z.string().trim().optional(),
  amountCop: z.coerce.number().positive('El valor pagado debe ser mayor a 0.'),
  durationDays: z.coerce.number().int().min(1, 'La duración debe ser de al menos 1 día.').optional(),
  startsAt: z.string().optional(),
  paymentMethod: z.enum(['efectivo', 'transferencia', 'nequi', 'daviplata', 'tarjeta', 'otros']),
  notes: z.string().optional(),
  idempotencyKey: z.string().min(8).optional(),
  customDurationType: z.enum(['days', 'months']).optional(),
  customDurationValue: z.coerce.number().int().positive().optional()
});

// Registrar pago y activar/renovar membresía atómicamente (soporta mensualidad manual)
router.post('/', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const parsed = paymentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de pago inválidos.', details: parsed.error.flatten() });
    }
    const d = parsed.data;

    await conn.beginTransaction();

    const [clients] = await conn.execute('SELECT id, full_name FROM clients WHERE id = ? AND gym_id = ? AND is_active = 1 LIMIT 1', [
      d.clientId,
      req.gymId
    ]);
    if (clients.length === 0) {
      throw new Error('Cliente no encontrado en este gimnasio.');
    }

    let plan = null;
    if (d.planId) {
      const [plans] = await conn.execute('SELECT * FROM membership_plans WHERE id = ? AND gym_id = ? LIMIT 1', [
        d.planId,
        req.gymId
      ]);
      if (plans.length === 0) {
        throw new Error('Plan no encontrado en este gimnasio.');
      }
      plan = plans[0];
    } else if (!d.durationDays && !d.customDurationValue) {
      throw new Error('Debes indicar la cantidad de días contratados.');
    }

    const now = nowBogota();
    const startDt = d.startsAt
      ? now.set({ year: Number(d.startsAt.slice(0, 4)), month: Number(d.startsAt.slice(5, 7)), day: Number(d.startsAt.slice(8, 10)) })
      : now;

    const dType = d.customDurationType || (plan ? plan.duration_type : 'days');
    const dVal = d.durationDays || d.customDurationValue || plan.duration_value;
    const { startsAtSql, endsAtSql } = calculateExpiration(startDt, dType, dVal);
    const planNameSnapshot = plan ? plan.name : (d.planName || `Mensualidad ${dVal} días`);

    const [mRes] = await conn.execute(
      `INSERT INTO memberships (gym_id, client_id, plan_id, plan_name_snapshot, price_cop, starts_at, ends_at, status, created_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
      [req.gymId, d.clientId, plan ? plan.id : null, planNameSnapshot, d.amountCop, startsAtSql, endsAtSql, req.user.userId]
    );
    const membershipId = mRes.insertId;

    const receiptCode = `TS-${req.gymId}-${now.toFormat('yyyyLLdd')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const paidAtSql = toBogotaSql(now);

    const [pRes] = await conn.execute(
      `INSERT INTO payments (gym_id, client_id, membership_id, amount_cop, payment_method, status, paid_at, recorded_by_user_id, receipt_code, idempotency_key, notes)
       VALUES (?, ?, ?, ?, ?, 'paid', ?, ?, ?, ?, ?)`,
      [
        req.gymId,
        d.clientId,
        membershipId,
        d.amountCop,
        d.paymentMethod,
        paidAtSql,
        req.user.userId,
        receiptCode,
        d.idempotencyKey || null,
        d.notes || null
      ]
    );

    await conn.execute(
      `INSERT INTO notifications (gym_id, client_id, membership_id, target_role, channel, event_type, title, message)
       VALUES (?, ?, ?, 'admin_all', 'in_app', 'payment_recorded', ?, ?)`,
      [
        req.gymId,
        d.clientId,
        membershipId,
        'Pago registrado',
        `${clients[0].full_name} pagó $${Number(d.amountCop).toLocaleString('es-CO')} COP (${d.paymentMethod}).`
      ]
    );

    await conn.commit();

    await logAudit({
      gymId: req.gymId,
      userId: req.user.userId,
      action: 'RECORD_PAYMENT',
      entityType: 'payment',
      entityId: pRes.insertId,
      details: { amountCop: d.amountCop, receiptCode, membershipId },
      ip: req.ip
    });

    return res.status(201).json({
      paymentId: pRes.insertId,
      membershipId,
      receiptCode,
      paidAt: paidAtSql,
      startsAt: startsAtSql,
      endsAt: endsAtSql
    });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Pago duplicado detectado (idempotencyKey ya utilizado).' });
    }
    return next(err);
  } finally {
    conn.release();
  }
});

export default router;
