// Rule-based understanding of a single shop-counter utterance.
//
// Input:  "Sharma ji, do kilo atta, 240 udhaar"   (any script, any mix)
// Output: { intent: 'credit', customerText: 'sharma ji', amount: 240,
//           item: '2 kg atta', confidence: 0.95, reasons: [...] }
//
// This runs offline, in ~1ms, with no API key. When an LLM key is configured
// the engine can ask the LLM as a second opinion for low-confidence parses
// (see providers/llm.js), but this parser is always the first pass.

import { loose, tokenize } from './translit.js';
import { findNumbers, isNumberToken } from './numbers.js';
import { HONORIFICS } from './names.js';

const set = (...words) => new Set(words.map(loose));

export const LEX = {
  credit: set(
    'udhar', 'udhaar', 'udhari', 'udhaari', 'udaar', 'likh', 'likho', 'likhna', 'likhiye', 'likhdo', 'likha',
    'add', 'jod', 'jodo', 'joda', 'jodna', 'credit', 'charha', 'chadha', 'chadhao', 'chadao',
    'saala', 'sala', 'salada', 'kadan', 'kadana', 'kadanaga', 'appu', 'dhaar', 'dhar', 'baki_rakh', 'khata', 'khate'
  ),
  payment: set(
    'diye', 'diya', 'die', 'diyeh', 'dia', 'jama', 'paid', 'pay', 'payment', 'wapas', 'vapas', 'lautaye', 'lautaya',
    'lauta', 'mile', 'mila', 'mil', 'received', 'receive', 'kottru', 'kottaru', 'kottidare', 'kotru', 'kottidru',
    'koduthar', 'kuduthar', 'kuduthanga', 'kuduthaanga', 'koduthanga', 'ichcharu', 'ichaaru', 'icharu', 'dilen',
    'diyechen', 'diyeche', 'dile', 'bhare', 'bhara', 'chukaya', 'chukta', 'chuka', 'clear', 'cleared', 'gave', 'given',
    // paid by UPI: "GPay kar diya", "PhonePe kiya", "scan kar diya"
    'gpay', 'googlepay', 'phonepe', 'phonepay', 'paytm', 'upi', 'bhim', 'scan', 'scanned', 'transfer', 'transferred', 'online'
  ),
  balanceQ: set(
    'kitna', 'kitne', 'kitni', 'kya', 'how', 'much', 'eshtu', 'yestu', 'eshtide', 'evvalavu', 'evlo', 'evalo', 'entha',
    'enta', 'koto', 'kato', 'kiti', 'what'
  ),
  balanceCue: set(
    'baki', 'baaki', 'bakaya', 'balance', 'due', 'dues', 'hisab', 'hisaab', 'owe', 'owes', 'pending', 'bakki', 'baakiyide',
    'baakiide', 'irukku', 'baki_hai', 'outstanding', 'total'
  ),
  today: set('aaj', 'aj', 'today', 'todays', 'ivattu', 'indu', 'inniki', 'innikku', 'indru', 'eeroju', 'iroju', 'din'),
  summaryCue: set(
    'summary', 'report', 'gaya', 'gaye', 'gayi', 'aya', 'aaya', 'collection', 'collect', 'collected', 'total', 'hisab',
    'hisaab', 'kul', 'sab', 'sabka', 'business', 'dhanda', 'bikri', 'kitna', 'kitne'
  ),
  undo: set(
    'galat', 'galti', 'cancel', 'undo', 'hatao', 'hata', 'hataa', 'mitao', 'mita', 'delete', 'remove', 'rehne', 'wrong',
    'tappu', 'thappu', 'beda', 'venda', 'vendam', 'vaddu', 'nako', 'mistake', 'galath', 'kat', 'kaat', 'kaato'
  ),
  correctionCue: set(
    'tha', 'thi', 'the', 'nahi', 'nahin', 'nai', 'no', 'not', 'actually', 'sorry', 'galat', 'illa', 'alla', 'kadu',
    'tappu', 'sahi', 'correct', 'change', 'badlo', 'badal', 'karo', 'kar', 'kardo', 'make', 'it'
  ),
  reminder: set(
    'reminder', 'remind', 'remainder', 'yad', 'yaad', 'dilao', 'dila', 'message', 'msg', 'sms', 'whatsapp', 'bhejo',
    'bhej', 'bhejna', 'send', 'notify', 'nenapisu', 'ninaivu', 'ninaivupaduthu', 'gurtu', 'mesej', 'kalisu'
  ),
  everyone: set(
    'sab', 'sabko', 'sabhi', 'sabhiko', 'sare', 'saare', 'all', 'everyone', 'everybody', 'ellarigu', 'ellaru',
    'ellarukkum', 'ellarukum', 'ellorukum', 'andariki', 'sobai', 'sobaike', 'saglyana'
  ),
  yes: set(
    'han', 'haan', 'ha', 'haa', 'hanji', 'haanji', 'yes', 'yeah', 'yep', 'yup', 'sahi', 'thik', 'theek', 'ok', 'okay',
    'done', 'houdu', 'haudu', 'hudu', 'sari', 'seri', 'aama', 'ama', 'amam', 'avunu', 'ho', 'hoy', 'hya', 'correct',
    'bilkul', 'save', 'confirm', 'karo', 'kar', 'banao', 'bana', 'banaiye', 'chalega', 'right'
  ),
  no: set(
    'nahi', 'nahin', 'nai', 'na', 'naa', 'no', 'nope', 'mat', 'galat', 'illa', 'illai', 'beda', 'venda', 'vendam',
    'kadu', 'kaadu', 'nako', 'cancel', 'rehne', 'wrong', 'naka'
  ),
};

// Grammatical glue that is never part of a name or an item.
const STOP = set(
  'kal', 'parso', 'abhi', 'baad', 'later',
  'ne', 'ka', 'ki', 'ke', 'ko', 'se', 'me', 'mein', 'main', 'mai', 'par', 'pe', 'naam', 'name', 'account', 'hai', 'he',
  'hain', 'tha', 'thi', 'karo', 'kar', 'kardo', 'karna', 'kariye', 'dena', 'dijiye', 'de', 'lo', 'le', 'liya', 'liye',
  'rs', 'ru', 'rupye', 'rupay', 'rupaye', 'rupees', 'rupee', 'rupe', 'rupaiye', 'rupya', 'rupiya', 'ruppaye', 'rupai', 'rupayi',
  'the', 'a', 'an', 'to', 'for', 'of', 'is', 'aur', 'and', 'bhi', 'abhi', 'please', 'plz', 'jara', 'zara', 'gaye',
  'gaya', 'gayi', 'ge', 'gu', 'ku', 'kku', 'kitta', 'avrige', 'avarige', 'hoga', 'hogi', 'raha', 'rahe', 'rakh', 'rakho',
  'unka', 'unke', 'inka', 'inke', 'iska', 'uska', 'mera', 'apna', 'its', 'from', 'by', 'bas', 'aage', 'wala', 'vala',
  'in', 'on', 'at', 'with', 'uske', 'iske', 'aapka', 'tumhara', 'paise', 'paisa', 'paisey', 'amount', 'rupayi', 'okay',
  'ok', 'acha', 'achha', 'haan', 'han', 'ji_haan', 'bhaiya_ji', 'phir', 'fir', 'sirf', 'only', 'ab', 'ye', 'yeh', 'vo', 'woh'
);

const MONEY = set('rs', 'ru', 'rupye', 'rupay', 'rupaye', 'rupees', 'rupee', 'rupe', 'rupaiye', 'rupya', 'rupiya', 'ruppaye', 'rupai', 'rupayi', 'rupayi', 'inr', 'paise', 'rupaygal', 'rubai');

const UNITS = new Map(
  [
    ['kilo', 'kg'], ['kg', 'kg'], ['kgs', 'kg'], ['kilogram', 'kg'], ['kele', 'kg'],
    ['gram', 'g'], ['grams', 'g'], ['gm', 'g'], ['grm', 'g'],
    ['litre', 'L'], ['liter', 'L'], ['ltr', 'L'], ['litres', 'L'], ['liters', 'L'],
    ['packet', 'packet'], ['packets', 'packet'], ['pkt', 'packet'], ['paket', 'packet'], ['pack', 'packet'],
    ['dozen', 'dozen'], ['darjan', 'dozen'], ['darzan', 'dozen'],
    ['piece', 'pc'], ['pieces', 'pc'], ['pc', 'pc'], ['pcs', 'pc'], ['nag', 'pc'],
    ['bottle', 'bottle'], ['botal', 'bottle'], ['bottles', 'bottle'],
    ['bag', 'bag'], ['bori', 'bag'], ['katta', 'bag'], ['box', 'box'], ['dabba', 'box'], ['dibba', 'box'],
  ].map(([k, v]) => [loose(k), v])
);

const HALF = set('aadha', 'adha', 'aadhi', 'adhi', 'half', 'ardha', 'arai', 'paav', 'pav_kilo');

const ITEMS = set(
  'atta', 'aata', 'chawal', 'chaval', 'rice', 'dal', 'daal', 'chini', 'cheeni', 'sugar', 'shakkar', 'tel', 'oil', 'doodh',
  'dudh', 'milk', 'sabun', 'soap', 'chai', 'chaipatti', 'patti', 'tea', 'biscuit', 'biscuits', 'maggi', 'noodles',
  'ande', 'anda', 'eggs', 'egg', 'bread', 'pav', 'ghee', 'namak', 'salt', 'masala', 'haldi', 'mirchi', 'besan', 'maida',
  'sooji', 'suji', 'rava', 'poha', 'dahi', 'paneer', 'butter', 'makhan', 'surf', 'detergent', 'toothpaste', 'paste',
  'shampoo', 'colddrink', 'pepsi', 'coke', 'chips', 'kurkure', 'namkeen', 'sabzi', 'aloo', 'pyaz', 'onion', 'tamatar',
  'tomato', 'akki', 'bele', 'sakkare', 'enne', 'haalu', 'arisi', 'paruppu', 'ennai', 'paal', 'sarkarai', 'cigarette',
  'machis', 'matchbox', 'mombatti', 'candle', 'agarbatti', 'cylinder', 'rasan', 'ration', 'saman', 'samaan', 'sabji',
  'coffee', 'kapi', 'jaggery', 'gud', 'bellam', 'vellam', 'bella', 'rusk', 'toast', 'cake', 'chocolate', 'juice',
  'water', 'pani', 'bisleri', 'thums', 'sprite', 'dettol', 'vim', 'rin', 'nirma', 'tide', 'colgate', 'lux', 'lifebuoy',
  'parle', 'goodday', 'bourbon', 'oreo', 'kela', 'banana', 'seb', 'apple', 'nimbu', 'lemon', 'adrak', 'lehsun', 'dhaniya'
);

// "likh do", "de do", "jod do": `do` here is the verb "give/do", not the number 2.
const VERB_BEFORE_DO = set(
  'likh', 'de', 'jod', 'add', 'kar', 'bhej', 'bata', 'dikha', 'hata', 'mita', 'cancel', 'rakh', 'chadha', 'daal',
  'dal', 'bana', 'sun', 'suna', 'rehne', 'rahne', 'jane', 'hone', 'chhod', 'chod', 'bol', 'bata', 'yaad', 'dila', 'kaat', 'kat', 'badal', 'change', 'save', 'delete', 'undo', 'remove'
);

const DESCRIPTOR = set('wale', 'wala', 'wali', 'vale', 'vala', 'vali', 'valu', 'walo');

/** Tidy transliterated spellings for display: "aataa" -> "aata", "jii" -> "ji" */
export function pretty(word) {
  return word.replace(/aa$/, 'a').replace(/ii$/, 'i').replace(/uu$/, 'u');
}

// ---------- English loanwords written in Indic script ----------
// "बैलेंस", "पेमेंट", "कैंसिल", "रिमाइंडर" transliterate to bailens / pement / kainsil / rimaindar.
// We compare consonant skeletons against the English keywords we care about.
function englishSkeleton(w) {
  const x = loose(w)
    .replace(/c(?=[eiy])/g, 's')
    .replace(/ck|c|q/g, 'k')
    .replace(/([kgtdpbs])h/g, '$1');
  return (x[0] + x.slice(1).replace(/[aeiouyvh]/g, '')).replace(/(.)\1+/g, '$1');
}
const LOANWORDS = ['balance', 'payment', 'cancel', 'reminder', 'delete', 'summary', 'total', 'credit', 'message', 'report'];
const LOAN_BY_SKELETON = new Map(LOANWORDS.map((w) => [englishSkeleton(w), loose(w)]));

// Titles that are also used as someone's actual name in a shop ("Babu bhai", "Seth ji", "Patil kaka").
export const NAME_LIKE_TITLES = set('babu', 'seth', 'sethji', 'dada', 'kaka', 'kaki', 'chacha', 'chachi', 'mama', 'mami', 'mausi', 'bua', 'tai', 'nana', 'nani');

// "Rahul ki mummy": a person named after their child or relative. Part of the name, not a stop word.
export const RELATIONS = set(
  'mummy', 'mumma', 'mummi', 'mammi', 'maa', 'ma', 'mom', 'mother', 'papa', 'pappa', 'daddy', 'dad', 'father', 'ammi',
  'abbu', 'amma', 'appa', 'beta', 'beti', 'bete', 'son', 'daughter', 'biwi', 'wife', 'patni', 'husband', 'pati', 'bahu',
  'saas', 'sasur', 'nani', 'nana', 'dadi', 'dada', 'bhabhi', 'didi', 'bhai', 'behen', 'sister', 'brother', 'dost'
);
const POSSESSIVE = set('ki', 'ke', 'ka');
const NEGATION = set('nahi', 'nahin', 'nai', 'not', 'didn', 'didnt', 'never', 'illa', 'illai', 'ledu', 'nako');
// future tense: "kal degi", "de dunga", "bhej denge" = a promise, nothing has happened yet
const FUTURE = set('degi', 'dega', 'denge', 'dungi', 'dunga', 'dedegi', 'dedega', 'dedenge', 'karega', 'karegi', 'karenge', 'kodtini', 'kodtare', 'kudupen', 'kudupanga', 'will', 'tomorrow');
const CORRECTION_VERB = set('kar', 'karo', 'kardo', 'kariye', 'badal', 'badlo', 'change', 'make');
const SLANG_MULT = set('peti', 'khokha', 'khoka');
const MULT_OF = (w) => (w === 'peti' ? 100000 : 10000000);

function has(lexSet, toks) {
  return toks.some((t) => lexSet.has(t));
}

/**
 * Parse an utterance. Pure function: no DB, no customers needed.
 */
export function parseUtterance(text) {
  const tokens = tokenize(text);
  const L = tokens.map(loose);
  const reasons = [];

  const KNOWN = [STOP, MONEY, ITEMS, HONORIFICS, ...Object.values(LEX)];
  for (let i = 0; i < L.length; i++) {
    if (L[i].length < 5 || /\d/.test(L[i]) || KNOWN.some((k) => k.has(L[i])) || isNumberToken(tokens[i])) continue;
    const kw = LOAN_BY_SKELETON.get(englishSkeleton(L[i]));
    if (kw) L[i] = kw;
  }

  // 1. mask verb-particle "do" so "likh do" doesn't become the number 2
  const masked = tokens.slice();
  const forcedName = new Set();
  for (let i = 0; i < L.length; i++) {
    // a number word right before an honorific is a name: "Das babu", "Sattar bhai"
    if (!/^\d/.test(tokens[i]) && isNumberToken(tokens[i]) && HONORIFICS.has(L[i + 1] || '')) {
      masked[i] = '_';
      forcedName.add(i);
    }
    if (L[i] === 'do' && i > 0 && VERB_BEFORE_DO.has(L[i - 1])) masked[i] = '_';
    // "do" as the very last word after a non-number word is almost always the verb
    if (L[i] === 'do' && i === L.length - 1 && i > 0 && !UNITS.has(L[i + 1] || '')) {
      const prev = L[i - 1];
      if (!/^\d/.test(prev)) masked[i] = '_';
    }
  }

  // 2. numbers, split into quantities (followed by a unit) and money
  const numbers = findNumbers(masked);
  const quantities = [];
  const money = [];
  for (const n of numbers) {
    const next = L[n.end];
    const prev = L[n.start - 1];
    const slang = SLANG_MULT.has(L[n.end - 1]);
    if (slang && next && (ITEMS.has(next) || !KNOWN.some((k) => k.has(next)))) {
      // "ek peti tamatar": peti is a crate here, not a lakh
      quantities.push({ ...n, value: Math.max(1, Math.round(n.value / MULT_OF(L[n.end - 1]))), unit: 'box', unitIndex: n.end - 1, end: n.end - 1 });
      continue;
    }
    if (slang) reasons.push('slang_amount');
    if (next && UNITS.has(next)) {
      quantities.push({ ...n, unit: UNITS.get(next), unitIndex: n.end });
    } else if ((next && MONEY.has(next)) || (prev && MONEY.has(prev))) {
      money.push({ ...n, cued: true });
    } else if (next && ITEMS.has(next) && n.value <= 12 && Number.isInteger(n.value)) {
      // "do maggi", "ek bread": count of an item
      quantities.push({ ...n, unit: '', unitIndex: n.end - 1 });
    } else {
      money.push({ ...n, cued: false });
    }
  }
  // "aadha kilo cheeni"
  for (let i = 0; i < L.length - 1; i++) {
    if (HALF.has(L[i]) && UNITS.has(L[i + 1])) {
      quantities.push({ value: 0.5, start: i, end: i + 1, unit: UNITS.get(L[i + 1]), unitIndex: i + 1 });
    }
  }

  // Which number is the amount? The one right next to the action word ("240 udhaar", "diye 500")
  // beats one next to "rupaye", which beats the last one. Any second amount means read it back.
  const ACTION = (t) => LEX.credit.has(t) || LEX.payment.has(t);
  const adjacent = (n) => {
    for (const k of [n.end, n.end + 1, n.start - 1]) {
      if (k === n.end + 1 && !(MONEY.has(L[n.end]) || STOP.has(L[n.end]))) continue;
      if (L[k] && ACTION(L[k])) return true;
    }
    return false;
  };
  let amount = null;
  if (money.length) {
    const pick = money.filter(adjacent).pop() || money.filter((m) => m.cued).pop() || money[money.length - 1];
    amount = Math.round(pick.value);
    if (money.length > 1) reasons.push('multiple_amounts');
  }

  // "Rekha didi ka 240 ko 250 kar do": a correction from X to Y
  let correctionTo = null;
  for (let a = 0; a + 1 < money.length; a++) {
    const [x, y] = [money[a], money[a + 1]];
    const between = L.slice(x.end, y.start);
    if (between.length === 1 && between[0] === 'ko' && L.slice(y.end, y.end + 3).some((t) => CORRECTION_VERB.has(t))) {
      correctionTo = Math.round(y.value);
    }
  }

  // 3. intent
  const hasNumber = money.length > 0;
  const isUndo = has(LEX.undo, L);
  const correctionCue = has(LEX.correctionCue, L);
  const isReminder = has(LEX.reminder, L);
  const isEveryone = has(LEX.everyone, L);
  const isToday = has(LEX.today, L);
  const isBalanceQ = has(LEX.balanceQ, L);
  const isBalanceCue = has(LEX.balanceCue, L);
  let hasPayment = has(LEX.payment, L);
  let hasCreditWord = has(LEX.credit, L);
  // "udhaar nahi, cash diya": the negation belongs to udhaar -> a cash sale, nothing to write
  const creditNegated = L.some((t, i) => LEX.credit.has(t) && NEGATION.has(L[i + 1] || ''));
  const isPromise = has(FUTURE, L);
  // "abhi nahi diya" (has NOT paid): a negation just before the payment verb cancels it
  const paymentNegated = L.some(
    (t, i) =>
      LEX.payment.has(t) &&
      L.slice(Math.max(0, i - 2), i).some((x, k, arr) => NEGATION.has(x) && !LEX.credit.has(L[Math.max(0, i - 2) + k - 1] || ''))
  );
  if (paymentNegated) {
    hasPayment = false;
    reasons.push('negated_payment');
  }
  const hasNe = L.includes('ne');
  const hasCredit = hasCreditWord && !creditNegated;
  const hasKo = L.includes('ko');

  let intent = 'unknown';
  let confidence = 0.95;

  if (correctionTo) {
    intent = 'correct';
    amount = correctionTo;
    confidence = 0.9;
  } else if (isReminder) {
    intent = isEveryone ? 'remind_all' : 'remind';
  } else if (creditNegated) {
    intent = 'unknown';
    reasons.push('cash_sale');
  } else if (isPromise && !hasCredit) {
    // "Rekha didi kal degi 500": a promise to pay. Nothing to save; answer with the balance.
    intent = 'balance';
    confidence = 0.6;
    reasons.push('promise');
  } else if (paymentNegated && !hasCredit) {
    // nothing to save: tell them the balance instead
    intent = 'balance';
    confidence = 0.6;
  } else if (hasNumber && (isUndo || (correctionCue && !hasCredit && !hasPayment && L.length <= 6))) {
    // "nahi, 420 tha" / "galat, 420" / "420 karo"
    intent = 'correct';
  } else if (isUndo && !hasNumber) {
    intent = 'undo';
  } else if (isToday && !hasNumber && (isBalanceQ || has(LEX.summaryCue, L) || hasCredit)) {
    intent = 'summary';
  } else if (!hasNumber && isBalanceQ && isBalanceCue) {
    intent = 'balance';
  } else if (!hasNumber && has(set('summary', 'report'), L)) {
    intent = 'summary';
  } else if (hasCredit && hasPayment) {
    // "Sharma ji ne 500 diye, udhaar mein se" vs "Sharma ji ko udhaar diya"
    if (hasNe) intent = 'payment';
    else intent = 'credit';
    confidence = 0.62;
    reasons.push('mixed_intent_words');
  } else if (hasPayment) {
    // "Sharma ji KO 240 ka saman diya" means we gave goods -> credit
    if (hasKo && !hasNe && !has(set('jama', 'paid', 'wapas', 'vapas', 'received', 'mila', 'mile'), L)) {
      intent = 'credit';
      confidence = 0.72;
      reasons.push('ko_diya_is_credit');
    } else {
      intent = 'payment';
    }
  } else if (hasCredit) {
    intent = 'credit';
  } else if (hasNumber) {
    // "Sharma ji 240" with no verb: in a kirana shop this almost always means udhaar,
    // but we make the engine read it back before saving.
    intent = 'credit';
    confidence = 0.66;
    reasons.push('credit_inferred');
  } else if (isBalanceCue || has(set('kitna', 'kitne', 'kitni', 'eshtu', 'evvalavu', 'evlo', 'entha', 'koto', 'kiti'), L)) {
    // "kya" / "what" alone is just conversation, not a balance question
    intent = 'balance';
    confidence = 0.8;
  }
  // long rambling with a number in it is probably conversation: never auto-save it
  if (L.length > 14 && (intent === 'credit' || intent === 'payment')) {
    confidence = Math.min(confidence, 0.6);
    reasons.push('chatter');
  }

  if (reasons.includes('multiple_amounts') && intent !== 'correct') confidence = Math.min(confidence, 0.6);
  if (reasons.includes('slang_amount')) confidence = Math.min(confidence, 0.65);

  // 4. split remaining words into name text and item text
  const role = new Array(L.length).fill('free');
  for (const n of numbers) for (let i = n.start; i < n.end; i++) role[i] = 'num';
  for (const q of quantities) {
    for (let i = q.start; i < q.end; i++) role[i] = 'qty';
    if (q.unit) role[q.unitIndex] = 'unit';
  }
  for (let i = 0; i < L.length; i++) {
    if (role[i] !== 'free') continue;
    const t = L[i];
    if (forcedName.has(i)) role[i] = 'free';
    else if (FUTURE.has(t)) role[i] = 'stop';
    else if (masked[i] === '_') role[i] = 'stop';
    else if (MONEY.has(t)) role[i] = 'stop';
    else if (ITEMS.has(t)) role[i] = 'item';
    else if (HALF.has(t) && UNITS.has(L[i + 1] || '')) role[i] = 'qty';
    else if (HONORIFICS.has(t)) role[i] = 'honorific';
    else if (
      LEX.credit.has(t) || LEX.payment.has(t) || LEX.undo.has(t) || LEX.reminder.has(t) || LEX.everyone.has(t) ||
      LEX.today.has(t) || LEX.balanceQ.has(t) || LEX.balanceCue.has(t) || LEX.summaryCue.has(t) || STOP.has(t) ||
      LEX.yes.has(t) || LEX.no.has(t) || LEX.correctionCue.has(t)
    ) role[i] = 'stop';
  }
  // "doodh wale", "gali wali", "school ke paas wale": a nickname is part of the name, even if it is an item word
  for (let i = 1; i < L.length; i++) {
    if (DESCRIPTOR.has(L[i]) && role[i - 1] !== 'num' && role[i - 1] !== 'qty') {
      role[i] = 'honorific';
      if (role[i - 1] === 'item' || role[i - 1] === 'free' || role[i - 1] === 'stop') role[i - 1] = 'nick';
    }
  }
  // honorifics belong to a name only when attached to one: "Sharma ji"
  // free words right after a quantity/unit are item words: "do packet kurkure"
  for (let i = 0; i < L.length; i++) {
    if (role[i] === 'free' && i > 0 && (role[i - 1] === 'unit' || role[i - 1] === 'qty' || role[i - 1] === 'item')) {
      role[i] = 'item';
    }
  }

  // name = first run of free/honorific tokens that contains at least one free (or nickname) token
  let nameStart = -1;
  let nameEnd = -1;
  for (let i = 0; i < L.length; i++) {
    if (role[i] === 'free' || role[i] === 'nick') {
      let s = i;
      while (s > 0 && role[s - 1] === 'honorific') s--;
      let e = i;
      while (e + 1 < L.length && ['free', 'honorific', 'nick'].includes(role[e + 1])) e++;
      nameStart = s;
      nameEnd = e + 1;
      break;
    }
  }
  // only titles were said: "Babu bhai", "Seth ji". Use them if one of them is commonly a name.
  if (nameStart < 0) {
    for (let i = 0; i < L.length; i++) {
      if (role[i] === 'honorific' && NAME_LIKE_TITLES.has(L[i])) {
        let s = i;
        let e = i;
        while (e + 1 < L.length && role[e + 1] === 'honorific') e++;
        nameStart = s;
        nameEnd = e + 1;
        break;
      }
    }
  }
  // "Rahul ki mummy": keep the relation, it is a different person from Rahul
  if (nameStart >= 0 && POSSESSIVE.has(L[nameEnd] || '') && RELATIONS.has(L[nameEnd + 1] || '')) {
    role[nameEnd] = role[nameEnd + 1] = 'name';
    nameEnd += 2;
  }
  const customerText = nameStart >= 0 ? tokens.slice(nameStart, nameEnd).map(pretty).join(' ') : '';

  // other free runs (after the name) that aren't adjacent to anything are likely item words too
  const itemParts = [];
  for (const q of quantities.sort((a, b) => a.start - b.start)) {
    const words = [];
    let k = q.unit ? q.unitIndex + 1 : q.end;
    while (k < L.length && (role[k] === 'item' || role[k] === 'free') && !(k >= nameStart && k < nameEnd)) {
      words.push(pretty(tokens[k]));
      role[k] = 'used';
      k++;
    }
    const qty = Number.isInteger(q.value) ? q.value : q.value;
    itemParts.push([qty + (q.unit ? ' ' + q.unit : ''), words.join(' ')].filter(Boolean).join(' '));
  }
  for (let i = 0; i < L.length; i++) {
    if (role[i] === 'item') {
      const words = [];
      while (i < L.length && role[i] === 'item') words.push(pretty(tokens[i++]));
      itemParts.push(words.join(' '));
    }
  }
  const item = itemParts.filter(Boolean).join(', ') || null;

  if (!customerText && ['credit', 'payment', 'balance', 'remind'].includes(intent)) {
    reasons.push('no_customer');
  }

  return {
    intent,
    customerText,
    amount,
    item,
    confidence,
    reasons,
    tokens,
    isYes: has(LEX.yes, L) && !has(set('nahi', 'nahin', 'no', 'illa', 'beda', 'venda', 'vendam', 'mat', 'nako', 'kadu'), L),
    isNo: has(LEX.no, L) && !has(set('haan', 'han', 'yes', 'houdu', 'aama', 'avunu', 'sahi'), L),
    isEveryone,
    numbers: numbers.map((n) => n.value),
  };
}
