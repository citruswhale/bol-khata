// SMS sending is optional. Set SMS_WEBHOOK_URL to any endpoint that accepts
// POST {to, message} (an MSG91 / Twilio / Gupshup relay, a Zapier hook, ...).
// Without it, reminders are prepared and the shopkeeper sends them with one tap
// through the phone's own SMS or WhatsApp app.

export function smsConfigured() {
  return Boolean(process.env.SMS_WEBHOOK_URL);
}

export async function sendSms({ to, message }) {
  const url = process.env.SMS_WEBHOOK_URL;
  if (!url) throw new Error('SMS_WEBHOOK_URL not set');
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(process.env.SMS_WEBHOOK_TOKEN ? { authorization: `Bearer ${process.env.SMS_WEBHOOK_TOKEN}` } : {}),
    },
    body: JSON.stringify({ to: `+91${to}`, message }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`SMS webhook returned ${res.status}`);
}
