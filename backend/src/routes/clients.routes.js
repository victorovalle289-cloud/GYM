import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, query } from '../config/db.js';
import { authenticate, requireGymContext, requireRole } from '../middleware/auth.js';
import { logAudit } from '../services/audit.js';
import { evaluateInactivity, evaluateMembershipStatus, nowBogota, toBogotaSql } from '../services/timezone.js';

const router = Router();
router.use(authenticate, requireRole('superadmin', 'owner', 'employee'), requireGymContext);

// Listar clientes con búsqueda, filtro por estado y última membresía
router.get('/', async (req, res, next) => {
  try {
    const { search = '', status = 'all' } = req.query;
    const like = `%${search.trim()}%`;

    const rows = await query(
      `SELECT c.*,
        m.id AS membership_id, m.plan_name_snapshot, m.starts_at, m.ends_at, m.status AS membership_status, m.price_cop,
        u.last_login_at, u.last_activity_at, u.account_status, u.is_active AS user_is_active,
        p.amount_cop AS last_payment_amount, p.paid_at AS last_payment_at, p.payment_method AS last_payment_method
       FROM clients c
       LEFT JOIN memberships m ON m.id = (
         SELECT id FROM memberships WHERE client_id = c.id AND gym_id = c.gym_id ORDER BY id DESC LIMIT 1
       )
       LEFT JOIN users u ON u.id = c.user_id
       LEFT JOIN payments p ON p.id = (
         SELECT id FROM payments WHERE client_id = c.id AND gym_id = c.gym_id AND status = 'paid' ORDER BY paid_at DESC LIMIT 1
       )
       WHERE c.gym_id = ? AND c.is_active = 1
         AND (c.full_name LIKE ? OR c.document_number LIKE ? OR c.phone LIKE ? OR COALESCE(c.email, '') LIKE ?)
       ORDER BY c.created_at DESC`,
      [req.gymId, like, like, like, like]
    );

    const enriched = rows
      .map((c) => {
        const evalStatus = c.membership_id
          ? evaluateMembershipStatus(c.starts_at, c.ends_at, c.membership_status)
          : { status: 'no_membership', color: 'red', daysRemaining: 0, progressPercent: 0 };
        const inactivity = evaluateInactivity(c.last_login_at);
        return { ...c, computed_status: evalStatus, inactivity };
      })
      .filter((c) => status === 'all' || c.computed_status.status === status);

    return res.json(enriched);
  } catch (err) {
    return next(err);
  }
});

const clientSchema = z.object({
  fullName: z.string().min(2),
  documentNumber: z.string().min(4),
  phone: z.string().min(6),
  email: z.string().email().optional().or(z.literal('')),
  birthDate: z.string().optional().or(z.literal('')),
  photoUrl: z.string().optional().or(z.literal('')),
  address: z.string().optional().or(z.literal('')),
  notes: z.string().optional().or(z.literal('')),
  portalPassword: z.string().min(6).optional().or(z.literal(''))
});

// Crear cliente (evita duplicados por documento dentro del mismo gimnasio)
router.post('/', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const parsed = clientSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos del cliente inválidos.', details: parsed.error.flatten() });
    }
    const d = parsed.data;

    await conn.beginTransaction();

    let userId = null;
    if (d.email && d.portalPassword) {
      const hash = await bcrypt.hash(d.portalPassword, 10);
      const [uRes] = await conn.execute(
        `INSERT INTO users (gym_id, role, full_name, email, password_hash, phone, is_active)
         VALUES (?, 'client', ?, ?, ?, ?, 1)`,
        [req.gymId, d.fullName.trim(), d.email.trim().toLowerCase(), hash, d.phone.trim()]
      );
      userId = uRes.insertId;
    }

    const registeredAt = toBogotaSql(nowBogota());
    const [cRes] = await conn.execute(
      `INSERT INTO clients (gym_id, user_id, full_name, document_number, phone, email, birth_date, photo_url, address, notes, registered_at, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        req.gymId,
        userId,
        d.fullName.trim(),
        d.documentNumber.trim(),
        d.phone.trim(),
        d.email ? d.email.trim().toLowerCase() : null,
        d.birthDate || null,
        d.photoUrl || null,
        d.address || null,
        d.notes || null,
        registeredAt
      ]
    );

    await conn.execute(
      `INSERT INTO notifications (gym_id, client_id, target_role, channel, event_type, title, message)
       VALUES (?, ?, 'admin_all', 'in_app', 'new_client', ?, ?)`,
      [req.gymId, cRes.insertId, 'Nuevo cliente registrado', `${d.fullName.trim()} se registró en el gimnasio.`]
    );

    await conn.commit();

    await logAudit({
      gymId: req.gymId,
      userId: req.user.userId,
      action: 'CREATE_CLIENT',
      entityType: 'client',
      entityId: cRes.insertId,
      ip: req.ip
    });

    return res.status(201).json({ id: cRes.insertId, fullName: d.fullName.trim(), registeredAt });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Ya existe un cliente con este documento o correo en el gimnasio.' });
    }
    return next(err);
  } finally {
    conn.release();
  }
});

// Gestión de cuentas de clientes del gimnasio
router.get('/accounts', async (req, res, next) => {
  try {
    const { search = '', filter = 'all' } = req.query;
    const like = `%${search.trim()}%`;

    const rows = await query(
      `SELECT c.id AS client_id, c.full_name, c.email, c.phone, c.document_number, c.is_active AS client_active,
              u.id AS user_id, u.created_at AS account_created_at, u.last_login_at, u.last_activity_at,
              u.is_active AS user_active, u.account_status,
              m.id AS membership_id, m.starts_at, m.ends_at, m.status AS membership_status
       FROM clients c
       JOIN users u ON u.id = c.user_id
       LEFT JOIN memberships m ON m.id = (
         SELECT id FROM memberships WHERE client_id = c.id AND gym_id = c.gym_id ORDER BY id DESC LIMIT 1
       )
       WHERE c.gym_id = ? AND u.account_status != 'deleted'
         AND (c.full_name LIKE ? OR COALESCE(u.email, '') LIKE ?)
       ORDER BY u.created_at DESC`,
      [req.gymId, like, like]
    );

    const enriched = rows
      .map((r) => {
        const inactivity = evaluateInactivity(r.last_login_at);
        const membership = r.membership_id
          ? evaluateMembershipStatus(r.starts_at, r.ends_at, r.membership_status)
          : { status: 'no_membership', color: 'red', daysRemaining: 0, progressPercent: 0 };
        return { ...r, inactivity, membership };
      })
      .filter((r) => {
        if (filter === 'active') return r.account_status === 'active' && r.user_active === 1;
        if (filter === 'deactivated') return r.account_status === 'deactivated' || r.user_active === 0;
        if (filter === 'never') return !r.last_login_at;
        return true;
      });

    return res.json(enriched);
  } catch (err) {
    return next(err);
  }
});

// Desactivar o reactivar cuenta de cliente (conserva historial financiero)
router.patch('/:id/account-status', async (req, res, next) => {
  try {
    const clientId = Number(req.params.id);
    const { action } = req.body; // 'deactivate' | 'reactivate'
    if (!['deactivate', 'reactivate'].includes(action)) {
      return res.status(400).json({ error: 'Acción inválida.' });
    }

    const clients = await query('SELECT id, user_id, full_name FROM clients WHERE id = ? AND gym_id = ? LIMIT 1', [
      clientId,
      req.gymId
    ]);
    if (clients.length === 0 || !clients[0].user_id) {
      return res.status(404).json({ error: 'Cuenta de cliente no encontrada.' });
    }

    const isActivating = action === 'reactivate';
    await query('UPDATE users SET is_active = ?, account_status = ? WHERE id = ? AND gym_id = ?', [
      isActivating ? 1 : 0,
      isActivating ? 'active' : 'deactivated',
      clients[0].user_id,
      req.gymId
    ]);

    await logAudit({
      gymId: req.gymId,
      userId: req.user.userId,
      action: isActivating ? 'REACTIVATE_ACCOUNT' : 'DEACTIVATE_ACCOUNT',
      entityType: 'user',
      entityId: clients[0].user_id,
      ip: req.ip
    });

    return res.json({ ok: true, accountStatus: isActivating ? 'active' : 'deactivated' });
  } catch (err) {
    return next(err);
  }
});

// Ver información individual e historial del cliente
router.get('/:id', async (req, res, next) => {
  try {
    const clientId = Number(req.params.id);
    const clients = await query('SELECT * FROM clients WHERE id = ? AND gym_id = ? AND is_active = 1 LIMIT 1', [
      clientId,
      req.gymId
    ]);
    if (clients.length === 0) {
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }
    const memberships = await query(
      'SELECT * FROM memberships WHERE client_id = ? AND gym_id = ? ORDER BY id DESC',
      [clientId, req.gymId]
    );
    const payments = await query(
      `SELECT p.*, u.full_name AS recorded_by_name
       FROM payments p
       JOIN users u ON u.id = p.recorded_by_user_id
       WHERE p.client_id = ? AND p.gym_id = ?
       ORDER BY p.paid_at DESC`,
      [clientId, req.gymId]
    );
    return res.json({ client: clients[0], memberships, payments });
  } catch (err) {
    return next(err);
  }
});

// Editar cliente
router.patch('/:id', async (req, res, next) => {
  try {
    const clientId = Number(req.params.id);
    const { fullName, phone, email, address, notes, photoUrl } = req.body;
    await query(
      `UPDATE clients
       SET full_name = COALESCE(?, full_name),
           phone = COALESCE(?, phone),
           email = COALESCE(?, email),
           address = COALESCE(?, address),
           notes = COALESCE(?, notes),
           photo_url = COALESCE(?, photo_url)
       WHERE id = ? AND gym_id = ?`,
      [fullName || null, phone || null, email || null, address || null, notes || null, photoUrl || null, clientId, req.gymId]
    );
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Desactivación / eliminación lógica segura (conserva historial financiero y membresías)
router.delete('/:id', async (req, res, next) => {
  try {
    const clientId = Number(req.params.id);
    const rows = await query('SELECT user_id FROM clients WHERE id = ? AND gym_id = ? LIMIT 1', [clientId, req.gymId]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }
    await query('UPDATE clients SET is_active = 0 WHERE id = ? AND gym_id = ?', [clientId, req.gymId]);
    if (rows[0].user_id) {
      await query("UPDATE users SET is_active = 0, account_status = 'deleted' WHERE id = ? AND gym_id = ?", [
        rows[0].user_id,
        req.gymId
      ]);
    }
    await logAudit({
      gymId: req.gymId,
      userId: req.user.userId,
      action: 'DEACTIVATE_CLIENT',
      entityType: 'client',
      entityId: clientId,
      ip: req.ip
    });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
