import cron from 'node-cron';
import { query } from '../config/db.js';
import { evaluateMembershipStatus, nowBogota } from '../services/timezone.js';
import { sendWhatsAppMessage } from '../services/whatsapp.js';

export async function runExpirationCheck() {
  const now = nowBogota();
  const rows = await query(
    `SELECT m.id, m.gym_id, m.client_id, m.starts_at, m.ends_at, m.status, m.plan_name_snapshot,
            c.full_name, c.phone, c.user_id,
            ns.notify_7_days, ns.notify_3_days, ns.notify_1_day, ns.notify_same_day, ns.notify_after_expired, ns.whatsapp_enabled
     FROM memberships m
     JOIN clients c ON c.id = m.client_id
     LEFT JOIN notification_settings ns ON ns.gym_id = m.gym_id
     WHERE m.status IN ('active', 'expiring_soon')`
  );

  for (const m of rows) {
    const evalRes = evaluateMembershipStatus(m.starts_at, m.ends_at, m.status, now);

    if (evalRes.status !== m.status) {
      await query('UPDATE memberships SET status = ? WHERE id = ?', [evalRes.status, m.id]);
    }

    const days = evalRes.daysRemaining;
    let eventType = null;
    let title = '';
    let message = '';

    if (days === 7 && m.notify_7_days) {
      eventType = 'expiring_7d';
      title = 'Membresía vence en 7 días';
      message = `${m.full_name}: tu plan ${m.plan_name_snapshot} vence en 7 días.`;
    } else if (days === 3 && m.notify_3_days) {
      eventType = 'expiring_3d';
      title = 'Membresía por vencer (3 días)';
      message = `${m.full_name}: tu plan ${m.plan_name_snapshot} vence en 3 días.`;
    } else if (days === 1 && m.notify_1_day) {
      eventType = 'expiring_1d';
      title = 'Membresía vence mañana';
      message = `${m.full_name}: tu plan ${m.plan_name_snapshot} vence mañana.`;
    } else if (days === 0 && evalRes.status === 'expiring_soon' && m.notify_same_day) {
      eventType = 'expiring_today';
      title = 'Membresía vence hoy';
      message = `${m.full_name}: tu plan ${m.plan_name_snapshot} vence hoy.`;
    } else if (evalRes.status === 'expired' && m.notify_after_expired) {
      eventType = 'expired';
      title = 'Membresía vencida';
      message = `${m.full_name}: la membresía ${m.plan_name_snapshot} ha vencido.`;
    }

    if (!eventType) continue;

    const dedupKey = `mem_${m.id}_${eventType}`;
    try {
      await query(
        `INSERT INTO notifications (gym_id, user_id, client_id, membership_id, target_role, channel, event_type, dedup_key, title, message)
         VALUES (?, ?, ?, ?, 'admin_all', 'in_app', ?, ?, ?, ?)`,
        [m.gym_id, m.user_id, m.client_id, m.id, eventType, dedupKey, title, message]
      );

      if (m.whatsapp_enabled && m.phone) {
        const waRes = await sendWhatsAppMessage({ toPhone: m.phone, text: `TITAN SPORT: ${message}` });
        await query(
          `INSERT INTO notifications (gym_id, user_id, client_id, membership_id, target_role, channel, event_type, dedup_key, title, message, delivery_status)
           VALUES (?, ?, ?, ?, 'client', 'whatsapp', ?, ?, ?, ?, ?)`,
          [m.gym_id, m.user_id, m.client_id, m.id, eventType, `${dedupKey}_wa`, title, message, waRes.status]
        );
      }
    } catch (err) {
      if (err.code !== 'ER_DUP_ENTRY') {
        console.error('Error creando notificación:', err.message);
      }
    }
  }
}

export function startExpirationCron() {
  // Cada 15 minutos en America/Bogota
  cron.schedule('*/15 * * * *', () => {
    runExpirationCheck().catch((err) => console.error('Cron error:', err.message));
  });
}
