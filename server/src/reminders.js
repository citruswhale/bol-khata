// Month-end reminders: a polite message with the balance and a payment link,
// so the shopkeeper never has to ask for money face to face.
//
// SMS bodies can't reliably carry upi:// links (most SMS apps don't make them
// tappable), so the message carries a short https link to /p/<token>: a tiny
// public page that shows the balance, a QR code and a "Pay with UPI" button
// that opens GPay / PhonePe / Paytm with the amount filled in.

import { phrase } from './dialog/phrases.js';
import { sendSms, smsConfigured } from './providers/sms.js';

export function buildUpiLink({ vpa, payee, amount, note }) {
  if (!vpa) return null;
  const params = new URLSearchParams({ pa: vpa, pn: payee || 'Kirana Store', cu: 'INR' });
  if (amount > 0) params.set('am', String(amount));
  if (note) params.set('tn', note.slice(0, 50));
  return `upi://pay?${params.toString()}`;
}

export async function prepareReminder({ repo, customer, balance, baseUrl }) {
  const shop = await repo.getShop();
  const shopName = shop.name || 'Kirana Store';
  const link = `${baseUrl || ''}/p/${customer.pay_token}`;
  const message = phrase(shop.language, 'reminder_sms', { name: customer.name, shop: shopName, amount: balance, link });
  const phone = (customer.phone || '').replace(/\D/g, '').slice(-10);
  const enc = encodeURIComponent(message);

  let status = 'ready';
  let channel = 'preview';
  if (smsConfigured() && phone) {
    try {
      await sendSms({ to: phone, message });
      status = 'sent';
      channel = 'sms';
    } catch (err) {
      console.warn('[sms] failed:', err.message);
      status = 'failed';
      channel = 'sms';
    }
  }

  await repo.addReminder({ customerId: customer.id, balance, message, link, channel, status });

  return {
    customerId: customer.id,
    name: customer.name,
    nickname: customer.nickname,
    phone,
    balance,
    message,
    link,
    upiLink: buildUpiLink({ vpa: shop.upi_id, payee: shopName, amount: balance, note: `Udhaar ${customer.name}` }),
    smsHref: phone ? `sms:+91${phone}?body=${enc}` : null,
    whatsappHref: phone ? `https://wa.me/91${phone}?text=${enc}` : `https://wa.me/?text=${enc}`,
    status,
    channel,
  };
}
