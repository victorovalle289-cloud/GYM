import { Router } from 'express';
import { query } from '../config/db.js';
import { authenticate, requireGymContext, requireRole } from '../middleware/auth.js';
import { nowBogota, toBogotaSql } from '../services/timezone.js';

const router = Router();
router.use(authenticate, requireRole('superadmin', 'owner', 'employee'), requireGymContext);

router.get('/stats', async (req, res, next) => {
  try {
    const now = nowBogota();
    const todayStart = toBogotaSql(now.startOf('day'));
    const weekStart = toBogotaSql(now.startOf('week'));
    const monthStart = toBogotaSql(now.startOf('month'));

    const [clientStats] = await query(
      `SELECT
        COUNT(*) AS totalClients,
        SUM(CASE WHEN registered_at >= ? THEN 1 ELSE 0 END) AS newThisMonth
       FROM clients WHERE gym_id = ? AND is_active = 1`,
      [monthStart, req.gymId]
    );

    const [memStats] = await query(
      `SELECT
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeMemberships,
        SUM(CASE WHEN status = 'expiring_soon' THEN 1 ELSE 0 END) AS expiringSoon,
        SUM(CASE WHEN status = 'expired' THEN 1 ELSE 0 END) AS expiredMemberships
       FROM memberships m
       WHERE m.gym_id = ?
         AND m.id = (SELECT id FROM memberships m2 WHERE m2.client_id = m.client_id AND m2.gym_id = m.gym_id ORDER BY id DESC LIMIT 1)`,
      [req.gymId]
    );

    const [revStats] = await query(
      `SELECT
        COALESCE(SUM(CASE WHEN paid_at >= ? THEN amount_cop ELSE 0 END), 0) AS dailyRevenue,
        COALESCE(SUM(CASE WHEN paid_at >= ? THEN amount_cop ELSE 0 END), 0) AS weeklyRevenue,
        COALESCE(SUM(CASE WHEN paid_at >= ? THEN amount_cop ELSE 0 END), 0) AS monthlyRevenue,
        COUNT(CASE WHEN paid_at >= ? THEN 1 END) AS membershipsSoldMonth
       FROM payments WHERE gym_id = ? AND status = 'paid'`,
      [todayStart, weekStart, monthStart, monthStart, req.gymId]
    );

    return res.json({
      ...clientStats,
      ...memStats,
      ...revStats
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
