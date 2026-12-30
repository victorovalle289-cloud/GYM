import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { authenticate, requireGymContext, requireRole } from '../middleware/auth.js';
import { calculateExpiration, evaluateMembershipStatus, nowBogota } from '../services/timezone.js';

const router = Router();
router.use(authenticate, requireRole('superadmin', 'owner', 'employee'), requireGymContext);

// Listar planes de membresía del gimnasio
router.get('/plans', async (req, res, next) => {
  try {
    const rows = await query('SELECT * FROM membership_plans WHERE gym_id = ? ORDER BY price_cop ASC', [req.gymId]);
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

const planSchema = z.object({
  name: z.string().min(2),
  description: z.string().optional(),
  durationType: z.enum(['days', 'months']),
  durationValue: z.number().int().positive(),
  priceCop: z.number().nonnegative(),
  benefits: z.array(z.string()).optional()
});

// Solo owner o superadmin pueden crear/editar planes y precios
router.post('/plans', requireRole('superadmin', 'owner'), async (req, res, next) => {
  try {
    const parsed = planSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de plan inválidos.' });
    }
    const d = parsed.data;
    const result = await query(
      `INSERT INTO membership_plans (gym_id, name, description, duration_type, duration_value, price_cop, benefits_json, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [req.gymId, d.name.trim(), d.description || null, d.durationType, d.durationValue, d.priceCop, JSON.stringify(d.benefits || [])]
    );
    return res.status(201).json({ id: result.insertId });
  } catch (err) {
    return next(err);
  }
});

router.patch('/plans/:id', requireRole('superadmin', 'owner'), async (req, res, next) => {
  try {
    const planId = Number(req.params.id);
    const { name, description, durationType, durationValue, priceCop, isActive, benefits } = req.body;
    await query(
      `UPDATE membership_plans
       SET name = COALESCE(?, name),
           description = COALESCE(?, description),
           duration_type = COALESCE(?, duration_type),
           duration_value = COALESCE(?, duration_value),
           price_cop = COALESCE(?, price_cop),
           is_active = COALESCE(?, is_active),
           benefits_json = COALESCE(?, benefits_json)
       WHERE id = ? AND gym_id = ?`,
      [
        name || null,
        description || null,
        durationType || null,
        durationValue ?? null,
        priceCop ?? null,
        isActive ?? null,
        benefits ? JSON.stringify(benefits) : null,
        planId,
        req.gymId
      ]
    );
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Listar membresías del gimnasio con estado evaluado
router.get('/', async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT m.*, c.full_name AS client_name, c.document_number
       FROM memberships m
       JOIN clients c ON c.id = m.client_id
       WHERE m.gym_id = ?
       ORDER BY m.ends_at ASC`,
      [req.gymId]
    );
    return res.json(
      rows.map((m) => ({
        ...m,
        computed: evaluateMembershipStatus(m.starts_at, m.ends_at, m.status)
      }))
    );
  } catch (err) {
    return next(err);
  }
});

// Crear membresía en estado pending_payment (se activa al registrar el pago)
router.post('/', async (req, res, next) => {
  try {
    const { clientId, planId, customDurationType, customDurationValue } = req.body;
    const plans = await query('SELECT * FROM membership_plans WHERE id = ? AND gym_id = ? LIMIT 1', [planId, req.gymId]);
    if (plans.length === 0) {
      return res.status(404).json({ error: 'Plan de membresía no encontrado en este gimnasio.' });
    }
    const plan = plans[0];
    const dType = customDurationType || plan.duration_type;
    const dVal = customDurationValue || plan.duration_value;
    const { startsAtSql, endsAtSql } = calculateExpiration(nowBogota(), dType, dVal);

    const result = await query(
      `INSERT INTO memberships (gym_id, client_id, plan_id, plan_name_snapshot, price_cop, starts_at, ends_at, status, created_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_payment', ?)`,
      [req.gymId, clientId, plan.id, plan.name, plan.price_cop, startsAtSql, endsAtSql, req.user.userId]
    );

    return res.status(201).json({
      id: result.insertId,
      startsAt: startsAtSql,
      endsAt: endsAtSql,
      status: 'pending_payment'
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
