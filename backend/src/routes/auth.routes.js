import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool, query } from '../config/db.js';
import { env } from '../config/env.js';
import { authenticate } from '../middleware/auth.js';
import { logAudit } from '../services/audit.js';
import { nowBogota, toBogotaSql } from '../services/timezone.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6)
});

router.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Credenciales inválidas.' });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const rows = await query(
      `SELECT u.*, g.name AS gym_name, g.status AS gym_status
       FROM users u
       LEFT JOIN gyms g ON g.id = u.gym_id
       WHERE u.email = ? LIMIT 1`,
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }

    const user = rows[0];
    if (!user.is_active || user.account_status !== 'active') {
      return res.status(403).json({ error: 'Cuenta desactivada. Contacta al administrador.' });
    }
    if (user.role !== 'superadmin' && user.gym_status === 'suspended') {
      return res.status(403).json({ error: 'Este gimnasio se encuentra suspendido.' });
    }

    const valid = await bcrypt.compare(parsed.data.password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }

    const nowSql = toBogotaSql(nowBogota());
    await query('UPDATE users SET last_login_at = ?, last_activity_at = ? WHERE id = ?', [nowSql, nowSql, user.id]);

    const token = jwt.sign(
      {
        userId: user.id,
        role: user.role,
        gymId: user.gym_id,
        fullName: user.full_name,
        email: user.email
      },
      env.jwt.secret,
      { expiresIn: env.jwt.expiresIn }
    );

    await logAudit({
      gymId: user.gym_id,
      userId: user.id,
      action: 'AUTH_LOGIN',
      entityType: 'user',
      entityId: user.id,
      ip: req.ip
    });

    return res.json({
      token,
      user: {
        id: user.id,
        role: user.role,
        gymId: user.gym_id,
        gymName: user.gym_name || 'TITAN SPORT',
        fullName: user.full_name,
        email: user.email,
        permissions: user.permissions_json ? JSON.parse(user.permissions_json) : null
      }
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT u.id, u.role, u.gym_id, u.full_name, u.email, u.phone, u.permissions_json, g.name AS gym_name
       FROM users u
       LEFT JOIN gyms g ON g.id = u.gym_id
       WHERE u.id = ? LIMIT 1`,
      [req.user.userId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Usuario no encontrado.' });
    }
    const u = rows[0];
    return res.json({
      id: u.id,
      role: u.role,
      gymId: u.gym_id,
      gymName: u.gym_name || 'TITAN SPORT',
      fullName: u.full_name,
      email: u.email,
      phone: u.phone,
      permissions: u.permissions_json ? JSON.parse(u.permissions_json) : null
    });
  } catch (err) {
    return next(err);
  }
});

// Lista pública de gimnasios activos para registro de clientes
router.get('/gyms-public', async (req, res, next) => {
  try {
    const rows = await query("SELECT id, name, city FROM gyms WHERE status = 'active' ORDER BY name ASC");
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

const registerClientSchema = z.object({
  gymUuid: z.string().uuid('Enlace de gimnasio inválido.'),
  email: z.string().trim().email('Correo electrónico inválido.'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres.')
});

router.post('/register-client', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const parsed = registerClientSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos para el registro.', details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const email = d.email.toLowerCase();

    const [gyms] = await conn.execute("SELECT id, name FROM gyms WHERE uuid = ? AND status = 'active' LIMIT 1", [d.gymUuid]);
    if (gyms.length === 0) {
      return res.status(404).json({ error: 'Enlace de gimnasio no válido o inactivo.' });
    }
    const gym = gyms[0];
    const defaultName = email.split('@')[0];

    await conn.beginTransaction();
    const hash = await bcrypt.hash(d.password, 12);
    const [uRes] = await conn.execute(
      `INSERT INTO users (gym_id, role, full_name, email, password_hash, phone, is_active)
       VALUES (?, 'client', ?, ?, ?, NULL, 1)`,
      [gym.id, defaultName, email, hash]
    );

    await conn.execute(
      `INSERT INTO clients (gym_id, user_id, full_name, document_number, phone, email, registered_at, is_active)
       VALUES (?, ?, ?, ?, '', ?, ?, 1)`,
      [gym.id, uRes.insertId, defaultName, `REG-${uRes.insertId}`, email, toBogotaSql(nowBogota())]
    );

    await conn.commit();

    const token = jwt.sign(
      { userId: uRes.insertId, role: 'client', gymId: gym.id, fullName: defaultName, email },
      env.jwt.secret,
      { expiresIn: env.jwt.expiresIn }
    );

    return res.status(201).json({
      token,
      user: { id: uRes.insertId, role: 'client', gymId: gym.id, gymName: gym.name, fullName: defaultName, email }
    });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Este correo electrónico ya está registrado.' });
    }
    return next(err);
  } finally {
    conn.release();
  }
});

export default router;
