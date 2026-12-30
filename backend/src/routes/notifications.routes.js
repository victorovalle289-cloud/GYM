import { Router } from 'express';
import { query } from '../config/db.js';
import { authenticate, requireGymContext } from '../middleware/auth.js';

const router = Router();
router.use(authenticate, requireGymContext);

router.get('/', async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT * FROM notifications
       WHERE gym_id = ? AND (target_role = 'admin_all' OR user_id = ?)
       ORDER BY created_at DESC LIMIT 50`,
      [req.gymId, req.user.userId]
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/read', async (req, res, next) => {
  try {
    await query('UPDATE notifications SET is_read = 1 WHERE id = ? AND gym_id = ?', [Number(req.params.id), req.gymId]);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.post('/push-subscribe', async (req, res, next) => {
  try {
    const { endpoint, keys } = req.body;
    if (!endpoint || !keys?.p256dh || !keys?.auth) {
      return res.status(400).json({ error: 'Suscripción push inválida.' });
    }
    await query(
      `INSERT INTO push_subscriptions (user_id, gym_id, endpoint, p256dh, auth)
       VALUES (?, ?, ?, ?, ?)`,
      [req.user.userId, req.gymId, endpoint, keys.p256dh, keys.auth]
    );
    return res.status(201).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
