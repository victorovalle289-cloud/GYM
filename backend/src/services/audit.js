import { query } from '../config/db.js';

export async function logAudit({ gymId = null, userId = null, action, entityType, entityId = null, details = null, ip = null }) {
  try {
    await query(
      `INSERT INTO audit_logs (gym_id, user_id, action, entity_type, entity_id, details_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [gymId, userId, action, entityType, entityId ? String(entityId) : null, details ? JSON.stringify(details) : null, ip]
    );
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}
