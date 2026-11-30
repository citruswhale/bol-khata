// The conversation engine.
//
// Each mic press produces one "turn": a transcript (+ optional audio clip id).
// The engine keeps a tiny per-device session so multi-step exchanges work:
//
//   "Sharma ji 6000 udhaar"      -> amount > 5000, read back   (await_confirm)
//   "haan"                       -> saved
//
//   "Sharma ji 240"              -> two Sharmas                (await_choose)
//   "doodh wale"                 -> saved to the right one
//
//   "Verma ji 300 udhaar"        -> unknown name               (await_new_customer)
//   "haan"                       -> customer created + saved
//
// Safety rules (from the product spec) enforced here, not in the UI:
//   * never save without an amount                -> "Kitne rupaye?"
//   * confidence < 0.7 or amount > ₹5,000          -> spoken read-back, save only on "haan"
//   * empty / noisy audio                          -> "Thoda paas aakar dobara boliye", mic stays open
//   * never ask to repeat more than twice          -> second failure returns editable fields + keypad
//   * corrections ("nahi, 420 tha") only for the entry just made

import { parseUtterance } from '../nlu/intents.js';
import { tokenize } from '../nlu/translit.js';
import { matchCustomer, chooseCandidate, displayName } from '../nlu/names.js';
import { phrase } from './phrases.js';
import { prepareReminder } from '../reminders.js';

export const CONFIRM_ABOVE = 5000;
export const MIN_CONFIDENCE = 0.7;
export const CORRECTION_WINDOW_MS = 10_000;
// the confirmation is spoken aloud before the shopkeeper can react; give that time back
export const SPEECH_GRACE_MS = 6_000;
export const MAX_FAILURES = 2;
// an open question ("haan ya nahi?") expires: a stray "haan" in later chatter must not confirm anything
export const QUESTION_TTL_MS = 25_000;
const SESSION_TTL_MS = 10 * 60_000;

export function createEngine({ repo, llm = null, now = () => Date.now() }) {
  const sessions = new Map();

  function session(id) {
    let s = sessions.get(id);
    if (!s || now() - s.touched > SESSION_TTL_MS) {
      s = { state: 'idle', draft: null, failures: 0, lastEntry: null };
      sessions.set(id, s);
    } else if (s.state !== 'idle' && now() - s.touched > QUESTION_TTL_MS) {
      s.state = 'idle';
      s.draft = null;
      s.failures = 0;
    }
    s.touched = now();
    return s;
  }

  function reply(s, lang, key, args, extra = {}) {
    const p = phrase(lang, key, args);
    return { say: p.say, show: p.show, key, state: s.state, keepListening: false, ...extra };
  }

  function reset(s) {
    s.state = 'idle';
    s.draft = null;
    s.failures = 0;
  }

  /** A failed turn: ask again once, then hand over to the keypad. */
  function failure(s, lang, key, transcript) {
    s.failures += 1;
    if (s.failures >= MAX_FAILURES) {
      const draft = s.draft || {};
      const fallback = {
        transcript: transcript || draft.transcript || '',
        type: draft.intent === 'payment' ? 'payment' : 'credit',
        customerText: draft.customerName || draft.customerText || '',
        customerId: draft.customerId || null,
        amount: draft.amount || null,
        item: draft.item || null,
        audioId: draft.audioId || null,
      };
      reset(s);
      return reply(s, lang, 'fallback', {}, { needsFallback: fallback });
    }
    return reply(s, lang, key, {}, { keepListening: true });
  }

  async function customerLabel(c) {
    const all = await repo.listCustomers();
    const twins = all.filter((x) => x.id !== c.id && x.name.toLowerCase() === c.name.toLowerCase());
    return twins.length && c.nickname ? `${c.name} (${c.nickname})` : c.name;
  }

  /**
   * Move a credit/payment draft forward: resolve customer -> amount -> safety check -> save.
   */
  async function advance(s, lang, ctx) {
    const d = s.draft;

    // --- customer ---
    if (!d.customerId) {
      if (!d.customerText) {
        s.state = 'await_customer';
        return reply(s, lang, 'ask_customer', {}, { keepListening: true });
      }
      const customers = await repo.listCustomers();
      const m = matchCustomer(d.customerText, customers);
      if (m.status === 'match' || m.status === 'weak') {
        d.customerId = m.customer.id;
        d.customerName = await customerLabel(m.customer);
        if (m.status === 'weak') {
          d.confidence = Math.min(d.confidence, 0.65);
          d.reasons.push('weak_name_match');
        }
      } else if (m.status === 'ambiguous') {
        d.candidates = m.candidates.map((c) => ({ id: c.id, name: c.name, nickname: c.nickname }));
        s.state = 'await_choose';
        return reply(s, lang, 'which_customer', { options: d.candidates }, {
          keepListening: true,
          options: d.candidates,
        });
      } else if (d.reasons.includes('credit_inferred') || d.reasons.includes('chatter')) {
        // no "udhaar"/"diye" word and an unknown name: background talk ("kal petrol 110 ho gaya"), not an entry
        reset(s);
        return reply(s, lang, 'not_understood');
      } else {
        d.newName = displayName(d.customerText);
        s.state = 'await_new_customer';
        return reply(s, lang, 'new_customer', { name: d.newName }, { keepListening: true, newCustomer: d.newName });
      }
    }

    if (d.intent === 'balance') return answerBalance(s, lang, d.customerId);
    if (d.intent === 'remind') return remind(s, lang, d.customerId, ctx);

    // --- amount: never save without one ---
    if (!d.amount || d.amount <= 0) {
      s.state = 'await_amount';
      return reply(s, lang, 'ask_amount', { name: d.customerName }, { keepListening: true, draft: publicDraft(d) });
    }

    // --- safety read-back ---
    if (!d.confirmed && (d.amount > CONFIRM_ABOVE || d.confidence < MIN_CONFIDENCE)) {
      s.state = 'await_confirm';
      return reply(
        s,
        lang,
        'confirm',
        { type: d.intent, name: d.customerName, amount: d.amount, item: d.item },
        {
          keepListening: true,
          draft: publicDraft(d),
          confirmReason: d.amount > CONFIRM_ABOVE ? 'large_amount' : 'low_confidence',
        }
      );
    }

    return commit(s, lang, ctx);
  }

  async function commit(s, lang, ctx) {
    const d = s.draft;
    const entry = await repo.addEntry({
      customerId: d.customerId,
      type: d.intent,
      amount: d.amount,
      item: d.item,
      transcript: d.transcripts.join(' → '),
      audioUrl: d.audioId ? `/api/audio/${d.audioId}` : null,
      confidence: Math.round(d.confidence * 100) / 100,
      status: ctx.offline ? 'pending' : 'saved',
      source: ctx.offline ? 'offline' : ctx.source || 'voice',
      createdAt: ctx.recordedAt || null,
    });
    const total = await repo.balanceOf(d.customerId);
    s.lastEntry = { id: entry.id, at: now() };
    const name = d.customerName;
    reset(s);
    return reply(s, lang, entry.type === 'credit' ? 'credit_saved' : 'payment_saved', { name, amount: entry.amount, total }, {
      entry,
      card: { kind: entry.type, customerId: entry.customer_id, name, amount: entry.amount, total, item: entry.item },
      undo: { entryId: entry.id, seconds: CORRECTION_WINDOW_MS / 1000 },
      changed: true,
    });
  }

  async function answerBalance(s, lang, customerId) {
    const c = await repo.getCustomer(customerId);
    const total = await repo.balanceOf(customerId);
    const name = await customerLabel(c);
    reset(s);
    return reply(s, lang, 'balance', { name, total }, {
      card: { kind: 'balance', customerId, name, total },
    });
  }

  async function remind(s, lang, customerId, ctx) {
    const c = await repo.getCustomer(customerId);
    const total = await repo.balanceOf(customerId);
    const name = await customerLabel(c);
    reset(s);
    if (total <= 0) return reply(s, lang, 'no_due', { name }, { card: { kind: 'balance', customerId, name, total } });
    const r = await prepareReminder({ repo, customer: c, balance: total, baseUrl: ctx.baseUrl });
    return reply(s, lang, r.status === 'sent' ? 'reminder_sent' : 'reminder_ready', { name, amount: total }, {
      card: { kind: 'reminder', customerId, name, total },
      reminders: [r],
      changed: true,
    });
  }

  async function remindAll(s, lang, ctx) {
    const list = (await repo.customersWithBalance()).filter((c) => c.balance > 0);
    const out = [];
    for (const c of list) out.push(await prepareReminder({ repo, customer: c, balance: c.balance, baseUrl: ctx.baseUrl }));
    reset(s);
    const total = list.reduce((a, c) => a + c.balance, 0);
    return reply(s, lang, 'reminder_all', { count: list.length, total }, {
      card: { kind: 'reminder_all', count: list.length, total },
      reminders: out,
      changed: true,
    });
  }

  async function summary(s, lang) {
    const t = await repo.todaySummary();
    const top = [];
    for (const c of t.top) top.push({ name: c.name, label: await customerLabel(c), balance: c.balance });
    reset(s);
    return reply(s, lang, 'summary', { credit: t.credit, collected: t.collected, top }, {
      card: { kind: 'summary', credit: t.credit, collected: t.collected, outstanding: t.outstanding, top },
    });
  }

  async function undo(s, lang, entryId) {
    const id = entryId || s.lastEntry?.id;
    if (!id) return reply(s, lang, 'nothing_to_undo');
    const e = await repo.deleteEntry(id);
    if (!e) return reply(s, lang, 'nothing_to_undo');
    if (s.lastEntry?.id === id) s.lastEntry = null;
    const c = await repo.getCustomer(e.customer_id);
    const name = await customerLabel(c);
    const total = await repo.balanceOf(e.customer_id);
    reset(s);
    return reply(s, lang, 'undone', { name, amount: e.amount, type: e.type }, {
      card: { kind: 'undone', customerId: c.id, name, amount: e.amount, total, type: e.type },
      changed: true,
    });
  }

  async function correct(s, lang, amount) {
    const last = s.lastEntry;
    if (!last || now() - last.at > CORRECTION_WINDOW_MS + SPEECH_GRACE_MS) {
      return reply(s, lang, 'correction_expired');
    }
    const before = await repo.getEntry(last.id);
    const e = await repo.correctEntry(last.id, amount);
    if (!e) return reply(s, lang, 'nothing_to_undo');
    const c = await repo.getCustomer(e.customer_id);
    const name = await customerLabel(c);
    const total = await repo.balanceOf(e.customer_id);
    s.lastEntry = { id: e.id, at: now() };
    reset(s);
    return reply(s, lang, 'corrected', { name, from: before.amount, to: e.amount, total }, {
      entry: e,
      card: { kind: e.type, customerId: c.id, name, amount: e.amount, total, item: e.item, correctedFrom: before.amount },
      undo: { entryId: e.id, seconds: CORRECTION_WINDOW_MS / 1000 },
      changed: true,
    });
  }

  function newDraft(p, transcript, ctx) {
    return {
      intent: p.intent,
      customerText: p.customerText,
      amount: p.amount,
      item: p.item,
      confidence: p.confidence,
      reasons: [...p.reasons],
      transcripts: [transcript],
      audioId: ctx.audioId || null,
    };
  }

  /** Main entry point: one utterance in, one reply out. */
  async function handleTurn({ sessionId = 'default', transcript = '', lang = 'hi', sttConfidence = null, audioId = null,
    signal = {}, baseUrl = '', offline = false, recordedAt = null, source = 'voice' }) {
    const s = session(sessionId);
    const ctx = { audioId, baseUrl, offline, recordedAt, source };
    const text = String(transcript || '').trim();

    // ---- nothing usable heard ----
    if (!text || tokenize(text).length === 0) {
      return failure(s, lang, 'noisy', text);
    }

    let p = parseUtterance(text);
    if (sttConfidence && sttConfidence > 0 && sttConfidence < 1) {
      // recogniser was unsure about the words themselves
      p.confidence = Math.min(p.confidence, sttConfidence + 0.15);
    }

    // second opinion from an LLM, only when the rules are unsure and a key is configured
    if (llm && s.state === 'idle' && (p.intent === 'unknown' || p.confidence < 0.8)) {
      try {
        const customers = await repo.listCustomers();
        const g = await llm.understand(text, customers, lang);
        if (g && g.intent && g.intent !== 'unknown') {
          p = {
            ...p,
            intent: g.intent,
            customerText: g.customer || p.customerText,
            amount: Number.isInteger(g.amount) && g.amount > 0 ? g.amount : p.amount,
            item: g.item || p.item,
            // the LLM can raise confidence, but never above what an explicit keyword would give
            confidence: Math.min(0.9, Math.max(p.confidence, g.confidence || 0)),
            reasons: [...p.reasons, 'llm_assisted'],
          };
        }
      } catch (err) {
        console.warn('[llm] skipped:', err.message);
      }
    }

    // ---- an open question is waiting for this answer ----
    if (s.state !== 'idle' && s.draft) {
      const d = s.draft;
      d.transcripts.push(text);
      const isFreshCommand =
        ['credit', 'payment'].includes(p.intent) && p.customerText && p.amount && !p.reasons.includes('credit_inferred');

      if (s.state === 'await_confirm') {
        if (p.isYes && !p.amount) {
          d.confirmed = true;
          return commit(s, lang, ctx);
        }
        if (p.amount && !isFreshCommand) {
          // "nahi, 420" -> fix the amount and read back again
          d.amount = p.amount;
          d.confidence = 0.9;
          d.confirmed = false;
          return advance(s, lang, ctx);
        }
        if (p.isNo || p.intent === 'undo') {
          reset(s);
          return reply(s, lang, 'cancelled');
        }
        if (!isFreshCommand) {
          s.failures += 1;
          if (s.failures >= MAX_FAILURES) return failure(s, lang, 'confirm', text);
          return reply(s, lang, 'confirm', { type: d.intent, name: d.customerName, amount: d.amount, item: d.item }, {
            keepListening: true,
            draft: publicDraft(d),
          });
        }
      }

      if (s.state === 'await_amount') {
        // "nahi rehne do" / "cancel" first, so a stray word is never read as an amount
        if ((p.isNo || p.intent === 'undo') && !p.amount) {
          reset(s);
          return reply(s, lang, 'cancelled');
        }
        const amount = p.amount;
        if (amount && amount > 0) {
          d.amount = Math.round(amount);
          return advance(s, lang, ctx);
        }
        if (!isFreshCommand) return failure(s, lang, 'ask_amount', text);
      }

      if (s.state === 'await_customer') {
        if (p.isNo || p.intent === 'undo') {
          reset(s);
          return reply(s, lang, 'cancelled');
        }
        if (!isFreshCommand) {
          d.customerText = p.customerText || text;
          if (!d.amount && p.amount) d.amount = p.amount;
          return advance(s, lang, ctx);
        }
      }

      if (s.state === 'await_choose') {
        const picked = chooseCandidate(text, d.candidates);
        if (picked) {
          d.customerId = picked.id;
          d.customerName = `${picked.name}${picked.nickname ? ' (' + picked.nickname + ')' : ''}`;
          if (!d.amount && p.amount) d.amount = p.amount;
          return advance(s, lang, ctx);
        }
        if (p.isNo || p.intent === 'undo') {
          reset(s);
          return reply(s, lang, 'cancelled');
        }
        if (!isFreshCommand) {
          s.failures += 1;
          if (s.failures >= MAX_FAILURES) return failure(s, lang, 'which_customer', text);
          return reply(s, lang, 'which_customer', { options: d.candidates }, { keepListening: true, options: d.candidates });
        }
      }

      if (s.state === 'await_new_customer') {
        if (p.isYes) {
          const c = await repo.createCustomer({ name: d.newName });
          d.customerId = c.id;
          d.customerName = c.name;
          d.createdCustomer = true;
          const r = await advance(s, lang, ctx);
          return { ...r, createdCustomer: { id: c.id, name: c.name } };
        }
        if (p.isNo) {
          reset(s);
          return reply(s, lang, 'cancelled');
        }
        if (!isFreshCommand) {
          s.failures += 1;
          if (s.failures >= MAX_FAILURES) return failure(s, lang, 'new_customer', text);
          return reply(s, lang, 'new_customer', { name: d.newName }, { keepListening: true, newCustomer: d.newName });
        }
      }
      // a brand-new full command while a question was open: drop the old draft and start over
      reset(s);
    }

    // ---- fresh command ----
    switch (p.intent) {
      case 'credit':
      case 'payment':
        s.draft = newDraft(p, text, ctx);
        s.failures = 0;
        return advance(s, lang, ctx);

      case 'balance':
      case 'remind': {
        if (!p.customerText) return failure(s, lang, 'ask_customer', text);
        s.draft = newDraft(p, text, ctx);
        const customers = await repo.listCustomers();
        const m = matchCustomer(p.customerText, customers);
        if (m.status === 'none') {
          reset(s);
          return reply(s, lang, 'customer_not_found', { name: displayName(p.customerText) });
        }
        return advance(s, lang, ctx);
      }

      case 'remind_all':
        return remindAll(s, lang, ctx);
      case 'summary':
        return summary(s, lang);
      case 'undo':
        return undo(s, lang);
      case 'correct':
        return correct(s, lang, p.amount);
      default:
        if (p.reasons.includes('cash_sale')) return reply(s, lang, 'cancelled');
        if (p.isYes || p.isNo) return reply(s, lang, 'not_understood', {}, { keepListening: true });
        return failure(s, lang, 'not_understood', text);
    }
  }

  return {
    handleTurn,
    undo: (sessionId, entryId, lang = 'hi') => undo(session(sessionId), lang, entryId),
    summary: (lang = 'hi') => summary(session('_summary'), lang),
    /** Forget any open question (e.g. user closed the card). */
    cancel: (sessionId) => reset(session(sessionId)),
    _sessions: sessions,
  };
}

function publicDraft(d) {
  return {
    type: d.intent,
    customerId: d.customerId || null,
    customerName: d.customerName || d.customerText || '',
    amount: d.amount || null,
    item: d.item || null,
    confidence: d.confidence,
    reasons: d.reasons,
    transcript: d.transcripts.join(' → '),
  };
}
