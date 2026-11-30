import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import QRCode from 'qrcode';

import { createDb } from './db.js';
import { createRepo } from './repo.js';
import { seedDemo } from './seed.js';
import { createEngine, CONFIRM_ABOVE, MIN_CONFIDENCE, CORRECTION_WINDOW_MS } from './dialog/engine.js';
import { LANGUAGES, phrase } from './dialog/phrases.js';
import { createLlm } from './providers/llm.js';
import { sttConfigured, transcribe } from './providers/stt.js';
import { smsConfigured } from './providers/sms.js';
import { prepareReminder, buildUpiLink } from './reminders.js';
import { matchCustomer, displayName } from './nlu/names.js';
import { formatINR } from './nlu/numbers.js';
import { renderPayPage } from './payPage.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;

export async function createApp({ db } = {}) {
  db = db || (await createDb());
  const repo = createRepo(db);
  if (process.env.SEED_DEMO !== '0') {
    const seeded = await seedDemo(repo);
    if (seeded) console.log('[seed] demo shop created: Gupta Kirana Store, 5 customers, 7 days of entries');
  }
  const llm = createLlm();
  const engine = createEngine({ repo, llm });

  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '8mb' }));

  const baseUrl = (req) => process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  // ---------------------------------------------------------------- meta
  app.get('/api/health', (req, res) => res.json({ ok: true, db: db.kind }));

  app.get('/api/meta', wrap(async (req, res) => {
    res.json({
      shop: await repo.getShop(),
      languages: LANGUAGES,
      rules: { confirmAbove: CONFIRM_ABOVE, minConfidence: MIN_CONFIDENCE, undoSeconds: CORRECTION_WINDOW_MS / 1000 },
      providers: {
        browserSpeech: 'used when the browser supports it (Chrome / Android)',
        sarvam: sttConfigured() ? 'ready' : 'key not set (SARVAM_API_KEY)',
        llm: llm ? `ready (${llm.model})` : 'key not set (ANTHROPIC_API_KEY): built-in parser only',
        sms: smsConfigured() ? 'ready' : 'key not set (SMS_WEBHOOK_URL): reminders open SMS / WhatsApp on the phone',
        database: db.kind,
      },
    });
  }));

  app.post('/api/setup', wrap(async (req, res) => {
    const { name, language, upi_id } = req.body || {};
    const shop = await repo.updateShop({
      ...(name ? { name: String(name).slice(0, 80) } : {}),
      ...(language ? { language } : {}),
      ...(upi_id !== undefined ? { upi_id: upi_id || null } : {}),
      setup_done: true,
    });
    res.json({ shop, ...phrase(shop.language, 'setup_done', { shop: shop.name }) });
  }));

  app.patch('/api/shop', wrap(async (req, res) => {
    const allowed = ['name', 'language', 'upi_id', 'owner_phone'];
    const patch = Object.fromEntries(Object.entries(req.body || {}).filter(([k]) => allowed.includes(k)));
    res.json({ shop: await repo.updateShop(patch) });
  }));

  // ---------------------------------------------------------------- home
  app.get('/api/home', wrap(async (req, res) => {
    const [shop, today, customers, week, recent, lastReminders] = await Promise.all([
      repo.getShop(),
      repo.todaySummary(),
      repo.customersWithBalance(),
      repo.weekSeries(7),
      repo.recentEntries(15),
      repo.lastReminders(),
    ]);
    const reminded = Object.fromEntries(lastReminders.map((r) => [r.customer_id, r.created_at]));
    res.json({
      shop,
      today,
      week,
      recent,
      customers: customers.map((c) => ({ ...c, last_reminded_at: reminded[c.id] || null })),
    });
  }));

  app.get('/api/summary', wrap(async (req, res) => {
    const shop = await repo.getShop();
    res.json(await engine.summary(req.query.lang || shop.language));
  }));

  // ---------------------------------------------------------------- customers
  app.get('/api/customers/:id', wrap(async (req, res) => {
    const c = await repo.getCustomer(Number(req.params.id));
    if (!c) return res.status(404).json({ error: 'not found' });
    const [shop, balance, entries, reminders] = await Promise.all([
      repo.getShop(),
      repo.balanceOf(c.id),
      repo.entriesFor(c.id),
      repo.remindersFor(c.id),
    ]);
    const upiLink = buildUpiLink({ vpa: shop.upi_id, payee: shop.name, amount: balance, note: `Udhaar ${c.name}` });
    const qr = upiLink && balance > 0 ? await QRCode.toDataURL(upiLink, { margin: 1, width: 240 }) : null;
    res.json({ customer: c, balance, entries, reminders, upiLink, qr, payLink: `${baseUrl(req)}/p/${c.pay_token}` });
  }));

  app.post('/api/customers', wrap(async (req, res) => {
    const { name, nickname, phone } = req.body || {};
    if (!name || !String(name).trim()) return res.status(400).json({ error: 'name required' });
    res.json({ customer: await repo.createCustomer({ name: displayName(name), nickname, phone }) });
  }));

  app.patch('/api/customers/:id', wrap(async (req, res) => {
    res.json({ customer: await repo.updateCustomer(Number(req.params.id), req.body || {}) });
  }));

  // ---------------------------------------------------------------- voice
  app.post('/api/voice/turn', wrap(async (req, res) => {
    const b = req.body || {};
    const shop = await repo.getShop();
    const lang = b.lang || shop.language || 'hi';

    let audioId = null;
    let audioBuf = null;
    if (b.audio) {
      audioBuf = Buffer.from(String(b.audio), 'base64');
      if (audioBuf.length > MAX_AUDIO_BYTES) return res.status(413).json({ error: 'audio too large' });
      if (audioBuf.length > 0) {
        audioId = await repo.saveAudio({ mime: b.mime || 'audio/webm', data: audioBuf, durationMs: b.durationMs });
      }
    }

    let transcript = (b.transcript || '').trim();
    let sttConfidence = typeof b.confidence === 'number' ? b.confidence : null;
    let stt = 'browser';

    // no transcript from the browser (unsupported, offline clip, or explicitly asked): use Sarvam
    if ((!transcript || b.forceServerStt) && audioBuf && audioBuf.length > 2000) {
      if (sttConfigured()) {
        try {
          const r = await transcribe({ audio: audioBuf, mime: b.mime, lang });
          transcript = r.transcript.trim();
          sttConfidence = r.confidence;
          stt = 'sarvam';
        } catch (err) {
          console.warn('[stt]', err.message);
        }
      } else if (b.browserSpeechUnavailable) {
        return res.json({
          keyNotSet: 'SARVAM_API_KEY',
          say: phrase(lang, 'fallback').say,
          show: 'Speech key not set on this server — type or use the keypad instead.',
          needsFallback: { transcript: '', type: 'credit', customerText: '', amount: null, item: null, audioId },
          audioId,
          state: 'idle',
        });
      }
    }

    const out = await engine.handleTurn({
      sessionId: b.sessionId || req.ip,
      transcript,
      lang,
      sttConfidence,
      audioId,
      signal: b.signal || {},
      baseUrl: baseUrl(req),
      offline: Boolean(b.offline),
      recordedAt: b.recordedAt || null,
    });
    res.json({ ...out, heard: transcript, stt, audioId });
  }));

  app.post('/api/voice/cancel', (req, res) => {
    engine.cancel((req.body || {}).sessionId || req.ip);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------- entries
  // Keypad / edited-fields fallback after two failed voice attempts.
  app.post('/api/entries', wrap(async (req, res) => {
    const b = req.body || {};
    const shop = await repo.getShop();
    const lang = b.lang || shop.language;
    const amount = Math.round(Number(b.amount));
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'amount required' });
    if (!['credit', 'payment'].includes(b.type)) return res.status(400).json({ error: 'type must be credit or payment' });

    let customer = b.customerId ? await repo.getCustomer(Number(b.customerId)) : null;
    let created = null;
    if (!customer && b.customerName) {
      const m = matchCustomer(b.customerName, await repo.listCustomers());
      if (m.status === 'match') customer = m.customer;
      else if (m.status === 'ambiguous') return res.status(409).json({ error: 'ambiguous', candidates: m.candidates });
      else customer = created = await repo.createCustomer({ name: displayName(b.customerName) });
    }
    if (!customer) return res.status(400).json({ error: 'customer required' });

    const entry = await repo.addEntry({
      customerId: customer.id,
      type: b.type,
      amount,
      item: b.item || null,
      transcript: b.transcript || null,
      audioUrl: b.audioId ? `/api/audio/${b.audioId}` : null,
      confidence: 1,
      source: 'keypad',
    });
    const total = await repo.balanceOf(customer.id);
    const p = phrase(lang, b.type === 'credit' ? 'credit_saved' : 'payment_saved', { name: customer.name, amount, total });
    res.json({
      ...p,
      entry,
      createdCustomer: created,
      card: { kind: b.type, customerId: customer.id, name: customer.name, amount, total, item: entry.item },
      undo: { entryId: entry.id, seconds: CORRECTION_WINDOW_MS / 1000 },
      changed: true,
    });
  }));

  app.post('/api/entries/:id/undo', wrap(async (req, res) => {
    const shop = await repo.getShop();
    res.json(await engine.undo((req.body || {}).sessionId || req.ip, Number(req.params.id), shop.language));
  }));

  app.post('/api/entries/:id/restore', wrap(async (req, res) => {
    res.json({ entry: await repo.restoreEntry(Number(req.params.id)) });
  }));

  app.post('/api/entries/:id/confirm', wrap(async (req, res) => {
    res.json({ entry: await repo.updateEntry(Number(req.params.id), { status: 'saved' }) });
  }));

  app.patch('/api/entries/:id', wrap(async (req, res) => {
    const b = req.body || {};
    const patch = {};
    if (b.amount !== undefined) {
      const a = Math.round(Number(b.amount));
      if (!(a > 0)) return res.status(400).json({ error: 'amount must be positive' });
      patch.amount = a;
    }
    if (b.type) patch.type = b.type;
    if (b.item !== undefined) patch.item = b.item;
    res.json({ entry: await repo.updateEntry(Number(req.params.id), patch) });
  }));

  // the original voice clip: proof when a customer disputes an amount
  app.get('/api/audio/:id', wrap(async (req, res) => {
    const clip = await repo.getAudio(Number(req.params.id));
    if (!clip) return res.status(404).end();
    const data = Buffer.from(clip.data);
    res.setHeader('content-type', clip.mime);
    res.setHeader('content-length', data.length);
    res.setHeader('accept-ranges', 'bytes');
    res.setHeader('cache-control', 'private, max-age=86400');
    const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
    if (range) {
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
      res.status(206);
      res.setHeader('content-range', `bytes ${start}-${end}/${data.length}`);
      res.setHeader('content-length', end - start + 1);
      return res.end(data.subarray(start, end + 1));
    }
    res.end(data);
  }));

  // ---------------------------------------------------------------- reminders
  app.post('/api/reminders', wrap(async (req, res) => {
    const b = req.body || {};
    const shop = await repo.getShop();
    const list = b.all
      ? (await repo.customersWithBalance()).filter((c) => c.balance > 0)
      : [await repo.getCustomer(Number(b.customerId))].filter(Boolean);
    const out = [];
    for (const c of list) {
      const balance = c.balance ?? (await repo.balanceOf(c.id));
      if (balance > 0) out.push(await prepareReminder({ repo, customer: c, balance, baseUrl: baseUrl(req) }));
    }
    const total = out.reduce((a, r) => a + r.balance, 0);
    const p = b.all
      ? phrase(shop.language, 'reminder_all', { count: out.length, total })
      : out[0]
        ? phrase(shop.language, out[0].status === 'sent' ? 'reminder_sent' : 'reminder_ready', { name: out[0].name, amount: out[0].balance })
        : phrase(shop.language, 'no_due', { name: list[0]?.name || '' });
    res.json({ ...p, reminders: out });
  }));

  // public payment page linked from reminder SMS
  app.get('/p/:token', wrap(async (req, res) => {
    const c = await repo.getCustomerByToken(req.params.token);
    if (!c) return res.status(404).send('Link not found');
    const [shop, balance, entries] = await Promise.all([repo.getShop(), repo.balanceOf(c.id), repo.entriesFor(c.id, 8)]);
    const upiLink = buildUpiLink({ vpa: shop.upi_id, payee: shop.name, amount: balance, note: `Udhaar ${c.name}` });
    const qr = upiLink && balance > 0 ? await QRCode.toDataURL(upiLink, { margin: 1, width: 260 }) : null;
    res.type('html').send(renderPayPage({ shop, customer: c, balance, entries, upiLink, qr, formatINR }));
  }));

  // ---------------------------------------------------------------- demo
  app.post('/api/demo/reset', wrap(async (req, res) => {
    await seedDemo(repo, { force: true });
    for (const k of engine._sessions.keys()) engine.cancel(k);
    res.json({ ok: true });
  }));

  app.post('/api/demo/fresh', wrap(async (req, res) => {
    // empty shop, to show first-time voice setup
    await repo.wipe();
    res.json({ ok: true });
  }));

  // ---------------------------------------------------------------- static client
  const dist = path.resolve(here, '../../client/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/|p\/).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
  } else {
    app.get('/', (req, res) =>
      res.type('html').send('<p>Bol Khata API is running. Build the client (<code>npm run build</code> in /client) to see the app.</p>')
    );
  }

  app.use((err, req, res, next) => {
    // malformed or oversized request bodies are the client's fault, not a server error
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid JSON' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'request too large' });
    console.error('[error]', err);
    res.status(500).json({ error: 'Something went wrong', detail: err.message });
  });

  return { app, repo, engine, db };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { app, db } = await createApp();
  app.listen(PORT, () => console.log(`Bol Khata running on http://localhost:${PORT}  (db: ${db.kind})`));

  // Keep-awake for free hosting (Render sleeps a free service after 15 min without inbound traffic,
  // then the next visitor waits ~1 min). Render sets RENDER_EXTERNAL_URL automatically; KEEP_AWAKE_URL
  // works on any host. One tiny health request every 10 min, so the demo link always opens instantly.
  const keepAwake = process.env.KEEP_AWAKE_URL || process.env.RENDER_EXTERNAL_URL;
  if (keepAwake && process.env.KEEP_AWAKE !== '0') {
    const ping = () =>
      fetch(`${keepAwake.replace(/\/$/, '')}/api/health`, { signal: AbortSignal.timeout(15000) })
        .then((r) => console.log(`[keep-awake] ${r.status}`))
        .catch((e) => console.warn('[keep-awake] failed:', e.message));
    setInterval(ping, 10 * 60 * 1000).unref();
    console.log(`[keep-awake] pinging ${keepAwake} every 10 min`);
  }
}
