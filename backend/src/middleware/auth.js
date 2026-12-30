import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../config/db.js';

export async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Token de autenticación requerido.' });
  }

  try {
    const payload = jwt.verify(token, env.jwt.secret);
    const rows = await query('SELECT is_active, account_status FROM users WHERE id = ? LIMIT 1', [payload.userId]);
    if (rows.length === 0 || !rows[0].is_active || rows[0].account_status !== 'active') {
      return res.status(401).json({ error: 'Sesión invalidada: cuenta desactivada.' });
    }
    req.user = payload;
    return next();
  } catch {
    return res.status(401).json({ error: 'Sesión inválida o expirada.' });
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'No tienes permisos para realizar esta acción.' });
    }
    return next();
  };
}

/**
 * Garantiza aislamiento estricto multi-gimnasio.
 * Superadmin puede operar sobre cualquier gimnasio si lo indica,
 * pero owner, employee y client quedan bloqueados a su propio gym_id.
 */
export function resolveTenantGymId(req) {
  if (req.user.role === 'superadmin') {
    const requested = req.headers['x-gym-id'] || req.query.gymId || req.body?.gymId;
    return requested ? Number(requested) : null;
  }
  return req.user.gymId;
}

export function requireGymContext(req, res, next) {
  const gymId = resolveTenantGymId(req);
  if (!gymId) {
    return res.status(400).json({ error: 'Contexto de gimnasio requerido.' });
  }
  req.gymId = gymId;
  return next();
}
