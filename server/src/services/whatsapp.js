import { config } from '../config.js';
import { toInternational } from '../utils/phone.js';

export const whatsappConfigured = () =>
  (config.WHATSAPP_PROVIDER === 'cloud_api' && config.WHATSAPP_TOKEN && config.WHATSAPP_PHONE_NUMBER_ID) ||
  (config.WHATSAPP_PROVIDER === 'webhook' && config.WHATSAPP_WEBHOOK_URL);

/** Sends one text message. Throws on failure. Credentials come only from environment variables. */
export async function sendWhatsApp(mobile, message) {
  const to = toInternational(mobile);
  const signal = AbortSignal.timeout(8000);
  let res;
  if (config.WHATSAPP_PROVIDER === 'cloud_api') {
    res = await fetch(`${config.WHATSAPP_API_URL}/${config.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST', signal,
      headers: { Authorization: `Bearer ${config.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: message } }),
    });
  } else {
    res = await fetch(config.WHATSAPP_WEBHOOK_URL, {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', ...(config.WHATSAPP_WEBHOOK_TOKEN ? { Authorization: `Bearer ${config.WHATSAPP_WEBHOOK_TOKEN}` } : {}) },
      body: JSON.stringify({ to, message }),
    });
  }
  if (!res.ok) throw new Error(`WhatsApp provider responded ${res.status}`);
}
