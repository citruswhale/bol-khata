// End-to-end dialog tests against a real (in-memory) Postgres via PGlite.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../src/db.js';
import { createRepo } from '../src/repo.js';
import { seedDemo } from '../src/seed.js';
import { createEngine } from '../src/dialog/engine.js';

let repo;
let clock = 1_000_000;
let engine;
let n = 0;

before(async () => {
  const db = await createDb({ url: '', dataDir: null });
  repo = createRepo(db);
  await seedDemo(repo);
  engine = createEngine({ repo, now: () => clock });
});

const session = () => `s${++n}`;
const say = (sessionId, transcript, extra = {}) => engine.handleTurn({ sessionId, transcript, lang: 'hi', ...extra });
const idOf = async (name, nickname) =>
  (await repo.listCustomers()).find((c) => c.name === name && (!nickname || c.nickname === nickname)).id;

test('seed: balances match the demo script', async () => {
  const sg = await idOf('Sharma ji', 'gali wale');
  assert.equal(await repo.balanceOf(sg), 1000);
  const t = await repo.todaySummary();
  assert.equal(t.credit, 1270);
  assert.equal(t.collected, 200);
  assert.equal(t.top[0].name, 'Imran bhai');
});

test('spec flow: "Sharma ji gali wale, do kilo atta, 240 udhaar" -> saved, total 1,240', async () => {
  const s = session();
  const r = await say(s, 'Sharma ji gali wale, do kilo atta, 240 udhaar', { audioId: null });
  assert.equal(r.key, 'credit_saved');
  assert.equal(r.card.amount, 240);
  assert.equal(r.card.total, 1240);
  assert.equal(r.entry.item, '2 kg atta');
  assert.match(r.show, /Ab total ₹1,240/);
  assert.equal(r.undo.seconds, 10);
});

test('two Sharmas -> asks by nickname, answer picks the right khata', async () => {
  const s = session();
  const r1 = await say(s, 'Sharma ji 100 udhaar');
  assert.equal(r1.key, 'which_customer');
  assert.match(r1.show, /gali wale ya Sharma ji doodh wale/);
  const before = await repo.balanceOf(await idOf('Sharma ji', 'doodh wale'));
  const r2 = await say(s, 'doodh wale');
  assert.equal(r2.key, 'credit_saved');
  assert.equal(r2.card.total, before + 100);
});

test('payment reduces balance', async () => {
  const s = session();
  const id = await idOf('Imran bhai');
  const before = await repo.balanceOf(id);
  const r = await say(s, 'Imran bhai ne 500 diye');
  assert.equal(r.key, 'payment_saved');
  assert.equal(await repo.balanceOf(id), before - 500);
});

test('no amount -> "Kitne rupaye?" and nothing is saved until one is given', async () => {
  const s = session();
  const id = await idOf('Rekha didi');
  const before = await repo.balanceOf(id);
  const r1 = await say(s, 'Rekha didi udhaar likh do');
  assert.equal(r1.key, 'ask_amount');
  assert.equal(await repo.balanceOf(id), before);
  const r2 = await say(s, 'do sau chalis');
  assert.equal(r2.key, 'credit_saved');
  assert.equal(r2.card.amount, 240);
});

test('large amount (> ₹5,000) is read back and saved only on "haan"', async () => {
  const s = session();
  const id = await idOf('Ramesh anna');
  const before = await repo.balanceOf(id);
  const r1 = await say(s, 'Ramesh anna 6000 udhaar');
  assert.equal(r1.key, 'confirm');
  assert.equal(r1.confirmReason, 'large_amount');
  assert.equal(await repo.balanceOf(id), before);
  const r2 = await say(s, 'haan');
  assert.equal(r2.key, 'credit_saved');
  assert.equal(await repo.balanceOf(id), before + 6000);
});

test('read-back answered with "nahi" cancels; with a number it re-asks with the new amount', async () => {
  const s = session();
  const r1 = await say(s, 'Ramesh anna 9000 udhaar');
  assert.equal(r1.key, 'confirm');
  const r2 = await say(s, 'nahi, 900');
  assert.equal(r2.key, 'credit_saved'); // 900 is below the threshold and now explicit
  assert.equal(r2.card.amount, 900);
  const r3 = await say(s, 'Ramesh anna 7000 udhaar');
  assert.equal(r3.key, 'confirm');
  const r4 = await say(s, 'nahi');
  assert.equal(r4.key, 'cancelled');
});

test('unknown customer -> "Naya customer banayein?" -> haan creates it and saves', async () => {
  const s = session();
  const r1 = await say(s, 'Verma ji 300 udhaar');
  assert.equal(r1.key, 'new_customer');
  assert.match(r1.show, /Verma ji/);
  const r2 = await say(s, 'haan');
  assert.equal(r2.key, 'credit_saved');
  assert.equal(r2.createdCustomer.name, 'Verma ji');
  assert.equal(r2.card.total, 300);
});

test('correction within 10s edits the amount; later it is refused', async () => {
  const s = session();
  const r1 = await say(s, 'Rekha didi 240 udhaar');
  assert.equal(r1.key, 'credit_saved');
  clock += 5000;
  const r2 = await say(s, 'Nahi, 420 tha');
  assert.equal(r2.key, 'corrected');
  assert.equal(r2.card.amount, 420);
  assert.equal(r2.card.correctedFrom, 240);
  const e = await repo.getEntry(r1.entry.id);
  assert.equal(e.amount, 420);
  assert.equal(e.original_amount, 240);
  clock += 60_000;
  const r3 = await say(s, 'nahi 500 tha');
  assert.equal(r3.key, 'correction_expired');
});

test('undo deletes the last entry (soft delete, balance restored)', async () => {
  const s = session();
  const id = await idOf('Imran bhai');
  const before = await repo.balanceOf(id);
  await say(s, 'Imran bhai 150 udhaar');
  assert.equal(await repo.balanceOf(id), before + 150);
  const r = await say(s, 'galat ho gaya');
  assert.equal(r.key, 'undone');
  assert.equal(await repo.balanceOf(id), before);
  const again = await say(s, 'cancel');
  assert.equal(again.key, 'nothing_to_undo');
});

test('empty / noisy audio: ask once, then fall back to keypad (never a third repeat)', async () => {
  const s = session();
  const r1 = await say(s, '');
  assert.equal(r1.key, 'noisy');
  assert.equal(r1.keepListening, true);
  const r2 = await say(s, '   ');
  assert.equal(r2.key, 'fallback');
  assert.ok(r2.needsFallback);
});

test('misheard amount twice -> fallback carries what was understood', async () => {
  const s = session();
  await say(s, 'Rekha didi udhaar');
  const r2 = await say(s, 'hmm');
  assert.equal(r2.key, 'ask_amount');
  const r3 = await say(s, 'arre');
  assert.equal(r3.key, 'fallback');
  assert.equal(r3.needsFallback.customerId, await idOf('Rekha didi'));
});

test('balance and summary questions', async () => {
  const s = session();
  const b = await say(s, 'Imran bhai ka kitna baaki hai?');
  assert.equal(b.key, 'balance');
  assert.equal(b.card.total, await repo.balanceOf(await idOf('Imran bhai')));
  const sum = await say(s, 'Aaj kitna udhaar gaya?');
  assert.equal(sum.key, 'summary');
  assert.equal(sum.card.top.length, 3);
});

test('reminders: one customer and everyone', async () => {
  const s = session();
  const r = await say(s, 'Imran bhai ko reminder bhejo', { baseUrl: 'https://bolkhata.test' });
  assert.equal(r.key, 'reminder_ready');
  assert.match(r.reminders[0].message, /Gupta Kirana Store mein aapka ₹[\d,]+ baaki hai\. Pay karein: https:\/\/bolkhata\.test\/p\//);
  assert.match(r.reminders[0].upiLink, /^upi:\/\/pay\?pa=guptakirana%40upi/);
  const all = await say(s, 'Sabko reminder bhejo', { baseUrl: 'https://bolkhata.test' });
  assert.equal(all.key, 'reminder_all');
  assert.ok(all.reminders.length >= 4);
});

test('offline clips are saved as pending', async () => {
  const s = session();
  const r = await say(s, 'Ramesh anna 120 udhaar', { offline: true });
  assert.equal(r.entry.status, 'pending');
  assert.equal(r.entry.source, 'offline');
});

// ---- regressions found in edge-case testing ----

test('a different name that is spelled alike (Rajesh vs Ramesh) is NOT saved to the wrong khata', async () => {
  const s = session();
  const r = await say(s, 'Rajesh 40 udhaar');
  assert.equal(r.key, 'new_customer');
  assert.match(r.show, /Rajesh/);
});

test('"nahi rehne do" while asked for an amount cancels instead of saving ₹2', async () => {
  const s = session();
  assert.equal((await say(s, 'Imran bhai udhaar')).key, 'ask_amount');
  const r = await say(s, 'nahi rehne do');
  assert.equal(r.key, 'cancelled');
});

test('nickname alone ("doodh wale 50 udhaar") finds the customer but reads it back first', async () => {
  const s = session();
  const r = await say(s, 'doodh wale 50 udhaar');
  assert.equal(r.key, 'confirm');
  assert.match(r.draft.customerName, /doodh wale/);
});

test('"zero" is never saved as an amount', async () => {
  const s = session();
  assert.equal((await say(s, 'Imran bhai zero udhaar')).key, 'ask_amount');
});

test('payment phrasings across languages and scripts', async () => {
  for (const u of ['Rekha didi se 500 mile', 'received 500 from Rekha didi', 'शर्मा जी गली वाले ने पाँच सौ दिए', 'ರಮೇಶ್ ಅಣ್ಣ ನೂರು ಕೊಟ್ರು']) {
    const r = await say(session(), u);
    assert.equal(r.key, 'payment_saved', u);
  }
});
