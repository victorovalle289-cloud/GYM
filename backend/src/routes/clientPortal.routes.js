import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { evaluateMembershipStatus } from '../services/timezone.js';

const router = Router();
router.use(authenticate, requireRole('client'));

function maskDocument(doc) {
  if (!doc || doc.length <= 4) return '****';
  return `${'*'.repeat(doc.length - 4)}${doc.slice(-4)}`;
}

// Panel personal del cliente (solo lectura)
router.get('/me', async (req, res, next) => {
  try {
    const clients = await query(
      `SELECT c.id, c.gym_id, c.full_name, c.document_number, c.photo_url, g.name AS gym_name
       FROM clients c
       JOIN gyms g ON g.id = c.gym_id
       WHERE c.user_id = ? AND c.is_active = 1 LIMIT 1`,
      [req.user.userId]
    );

    if (clients.length === 0) {
      return res.status(404).json({ error: 'Perfil de cliente no encontrado.' });
    }
    const client = clients[0];

    const memberships = await query(
      'SELECT * FROM memberships WHERE client_id = ? AND gym_id = ? ORDER BY id DESC LIMIT 1',
      [client.id, client.gym_id]
    );
    const activeMembership = memberships[0] || null;
    const computed = activeMembership
      ? evaluateMembershipStatus(activeMembership.starts_at, activeMembership.ends_at, activeMembership.status)
      : { status: 'no_membership', color: 'red', daysRemaining: 0, progressPercent: 0 };

    const payments = await query(
      `SELECT id, amount_cop, payment_method, status, paid_at, receipt_code
       FROM payments WHERE client_id = ? AND gym_id = ? ORDER BY paid_at DESC LIMIT 20`,
      [client.id, client.gym_id]
    );

    const notifications = await query(
      `SELECT id, title, message, is_read, created_at
       FROM notifications
       WHERE gym_id = ? AND (client_id = ? OR user_id = ?)
       ORDER BY created_at DESC LIMIT 20`,
      [client.gym_id, client.id, req.user.userId]
    );

    const paymentMethods = await query(
      `SELECT id, name, method_type, holder_name, account_or_phone, account_type, bank_or_entity, qr_image_data, instructions
       FROM gym_payment_methods
       WHERE gym_id = ? AND is_active = 1
       ORDER BY id ASC`,
      [client.gym_id]
    );

    const paymentRequests = await query(
      `SELECT id, payment_method_name, amount_cop, duration_days, reference_note, status, rejection_reason, created_at
       FROM payment_requests
       WHERE client_id = ? AND gym_id = ?
       ORDER BY created_at DESC LIMIT 15`,
      [client.id, client.gym_id]
    );

    return res.json({
      client: {
        id: client.id,
        fullName: client.full_name,
        maskedDocument: maskDocument(client.document_number),
        photoUrl: client.photo_url,
        gymName: client.gym_name
      },
      membership: activeMembership ? { ...activeMembership, computed } : null,
      payments,
      notifications,
      paymentMethods,
      paymentRequests
    });
  } catch (err) {
    return next(err);
  }
});

const paymentRequestSchema = z.object({
  gymPaymentMethodId: z.coerce.number().int().positive('Selecciona un método de pago.'),
  amountCop: z.coerce.number().positive('El importe debe ser mayor a 0.'),
  durationDays: z.coerce.number().int().min(1).default(30),
  referenceNote: z.string().trim().max(255).optional().or(z.literal('')),
  receiptImageData: z.string().min(30, 'Debes subir la imagen del comprobante.')
});

// Enviar solicitud de pago con comprobante (estado inicial: pending)
router.post('/payment-requests', async (req, res, next) => {
  try {
    const parsed = paymentRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de solicitud inválidos.', details: parsed.error.flatten() });
    }
    const d = parsed.data;

    if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(d.receiptImageData)) {
      return res.status(400).json({ error: 'Formato de comprobante inválido. Usa PNG, JPG o WEBP.' });
    }
    if (d.receiptImageData.length > 3500000) {
      return res.status(400).json({ error: 'La imagen del comprobante es demasiado pesada (máx. 2.5 MB).' });
    }

    const clients = await query('SELECT id, gym_id FROM clients WHERE user_id = ? AND is_active = 1 LIMIT 1', [req.user.userId]);
    if (clients.length === 0) {
      return res.status(404).json({ error: 'Perfil de cliente no encontrado.' });
    }
    const client = clients[0];

    const methods = await query(
      'SELECT id, name FROM gym_payment_methods WHERE id = ? AND gym_id = ? AND is_active = 1 LIMIT 1',
      [d.gymPaymentMethodId, client.gym_id]
    );
    if (methods.length === 0) {
      return res.status(404).json({ error: 'Método de pago no disponible en tu gimnasio.' });
    }

    const result = await query(
      `INSERT INTO payment_requests (gym_id, client_id, gym_payment_method_id, payment_method_name, amount_cop, duration_days, reference_note, receipt_image_data, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [client.gym_id, client.id, methods[0].id, methods[0].name, d.amountCop, d.durationDays, d.referenceNote || null, d.receiptImageData]
    );

    return res.status(201).json({ id: result.insertId, status: 'pending' });
  } catch (err) {
    return next(err);
  }
});

export default router;
