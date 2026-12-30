import { env } from '../config/env.js';

/**
 * Integración real con WhatsApp Business Platform (Meta Cloud API).
 * No simula envíos: si faltan credenciales en .env, reporta 'skipped_unconfigured'.
 */
export async function sendWhatsAppMessage({ toPhone, text }) {
  if (!env.whatsapp.phoneNumberId || !env.whatsapp.accessToken) {
    return {
      status: 'skipped_unconfigured',
      reason: 'Faltan WHATSAPP_PHONE_NUMBER_ID o WHATSAPP_ACCESS_TOKEN en .env'
    };
  }

  const normalizedPhone = String(toPhone).replace(/[^\d]/g, '');
  const url = `https://graph.facebook.com/${env.whatsapp.apiVersion}/${env.whatsapp.phoneNumberId}/messages`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.whatsapp.accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: normalizedPhone,
      type: 'text',
      text: { body: text }
    })
  });

  if (!response.ok) {
    const errBody = await response.text();
    return { status: 'failed', reason: errBody };
  }

  const data = await response.json();
  return { status: 'sent', messageId: data.messages?.[0]?.id || null };
}
