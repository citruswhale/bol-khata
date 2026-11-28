import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findNumbers, parseAmount, formatINR } from '../src/nlu/numbers.js';
import { tokenize, transliterate } from '../src/nlu/translit.js';
import { parseUtterance } from '../src/nlu/intents.js';
import { matchCustomer, chooseCandidate, nameTokens } from '../src/nlu/names.js';

const amount = (s) => parseAmount(tokenize(s));

test('spoken numbers: Hindi, English, regional, digits', () => {
  const cases = {
    '240': 240,
    'do sau chalis': 240,
    'two forty': 240,
    'two hundred and forty': 240,
    'twelve fifty': 1250,
    'dhai sau': 250,
    'dedh hazaar': 1500,
    'saade teen sau': 350,
    'sava do sau': 225,
    'paune do sau': 175,
    'ek hazaar do sau': 1200,
    'paanch hazaar': 5000,
    'ek lakh pachas hazaar': 150000,
    'eradu saavira': 2000,
    'innooru': 200,
    'nalavattaidu': 45,
    'irupathi anju': 25,
    'aayiram': 1000,
    '1.5 hazar': 1500,
    '2k': 2000,
    '₹1,240': 1240,
    'दो सौ चालीस': 240,
    'ಇನ್ನೂರು': 200,
    'இருநூறு': 200,
  };
  for (const [spoken, want] of Object.entries(cases)) assert.equal(amount(spoken), want, spoken);
});

test('two separate numbers are not merged', () => {
  const n = findNumbers(tokenize('500 200'));
  assert.deepEqual(n.map((x) => x.value), [500, 200]);
});

test('transliteration of Devanagari, Kannada, Tamil', () => {
  assert.equal(transliterate('शर्मा'), 'sharmaa');
  assert.equal(transliterate('उधार'), 'udhaar');
  assert.equal(transliterate('ಸಾಲ'), 'saala');
  assert.match(transliterate('கடன்'), /^kadan/);
});

test('Indian number formatting', () => {
  assert.equal(formatINR(1240), '1,240');
  assert.equal(formatINR(124000), '1,24,000');
  assert.equal(formatINR(90), '90');
});

test('spec utterances parse to the right intent, customer, amount, item', () => {
  const p = parseUtterance('Sharma ji, do kilo atta, 240 udhaar');
  assert.equal(p.intent, 'credit');
  assert.equal(p.customerText, 'sharma ji');
  assert.equal(p.amount, 240);
  assert.equal(p.item, '2 kg atta');
  assert.ok(p.confidence >= 0.9);

  assert.equal(parseUtterance('Sharma ji ne 500 diye').intent, 'payment');
  assert.equal(parseUtterance('Sharma ji paid 500').intent, 'payment');
  assert.equal(parseUtterance('Sharma ji ka kitna baaki hai?').intent, 'balance');
  assert.equal(parseUtterance('Aaj kitna udhaar gaya?').intent, 'summary');
  assert.equal(parseUtterance('Galat ho gaya').intent, 'undo');
  assert.equal(parseUtterance('undo').intent, 'undo');
  assert.equal(parseUtterance('Sharma ji ko reminder bhejo').intent, 'remind');
  assert.equal(parseUtterance('Sabko reminder bhejo').intent, 'remind_all');

  const c = parseUtterance('Nahi, 420 tha');
  assert.equal(c.intent, 'correct');
  assert.equal(c.amount, 420);
});

test('"likh do" is a verb, not the number 2', () => {
  const p = parseUtterance('Sharma ji two forty udhaar likh do');
  assert.equal(p.amount, 240);
  assert.equal(p.reasons.includes('multiple_amounts'), false);
});

test('"ko ... diya" means goods given (credit), "ne ... diye" means paid', () => {
  assert.equal(parseUtterance('Imran bhai ko 240 ka saman diya').intent, 'credit');
  assert.equal(parseUtterance('Imran bhai ne 240 diye').intent, 'payment');
});

test('native-script and regional utterances', () => {
  const hi = parseUtterance('शर्मा जी दो किलो आटा दो सौ चालीस उधार');
  assert.equal(hi.intent, 'credit');
  assert.equal(hi.amount, 240);
  assert.equal(hi.item, '2 kg aata');
  const kn = parseUtterance('ಶರ್ಮಾ ಅವರಿಗೆ ಇನ್ನೂರು ಸಾಲ');
  assert.equal(kn.intent, 'credit');
  assert.equal(kn.amount, 200);
  const ta = parseUtterance('Ramesh anna irupathi anju rupai kadan');
  assert.equal(ta.amount, 25);
  assert.equal(ta.intent, 'credit');
});

test('verb-less "Sharma ji 240" is credit but low confidence (forces read-back)', () => {
  const p = parseUtterance('Sharma ji 240');
  assert.equal(p.intent, 'credit');
  assert.ok(p.confidence < 0.7);
});

test('nickname stays part of the name, even when it is an item word', () => {
  const p = parseUtterance('Sharma ji doodh wale 90 udhaar');
  assert.equal(p.customerText, 'sharma ji doodh wale');
  assert.equal(p.item, null);
});

const customers = [
  { id: 1, name: 'Sharma ji', nickname: 'gali wale' },
  { id: 2, name: 'Sharma ji', nickname: 'doodh wale' },
  { id: 3, name: 'Rekha didi', nickname: 'school ke paas' },
  { id: 4, name: 'Ramesh anna', nickname: 'auto wale' },
];

test('name matching: spelling variants map to the same person', () => {
  const solo = customers.filter((c) => c.id !== 2);
  for (const spoken of ['Sharmaji', 'Sharma ji', 'Sharma', 'sarma ji', 'शर्मा जी']) {
    const m = matchCustomer(spoken, solo);
    assert.equal(m.customer?.id, 1, spoken);
  }
  assert.equal(matchCustomer('Rekha', customers).customer.id, 3);
  assert.equal(matchCustomer('Verma ji', customers).status, 'none');
  assert.deepEqual(nameTokens('Sharmaji'), ['sharma']);
});

test('two Sharmas: ambiguous unless the nickname is said', () => {
  assert.equal(matchCustomer('Sharma ji', customers).status, 'ambiguous');
  const m = matchCustomer('Sharma ji doodh wale', customers);
  assert.equal(m.status, 'match');
  assert.equal(m.customer.id, 2);
  const twins = customers.slice(0, 2);
  assert.equal(chooseCandidate('doodh wale', twins).id, 2);
  assert.equal(chooseCandidate('gali wale', twins).id, 1);
  assert.equal(chooseCandidate('pehle wale', twins).id, 1);
});
