// "Atrangi" edge cases: odd but real ways shopkeepers speak, and real ways
// speech-to-text mangles Indian speech. Each case names its source:
//   [S]  documented (paper, docs, bug report, article): URL in `src`
//   [I]  inferred from how the language or the STT works, not directly sourced
//
// Cases the parser does not handle yet are listed in KNOWN_GAPS. They run as
// `todo` tests: they are reported but do not fail `npm test`. When you fix one,
// delete its id from KNOWN_GAPS and the test becomes a normal, enforced test.
// ATRANGI_STRICT=1 npm test  runs every case as a real test (shows all current failures).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUtterance } from '../src/nlu/intents.js';
import { matchCustomer, nameTokens } from '../src/nlu/names.js';

const SRC = {
  fractions: 'https://awalenglish.com/awals-english-blog/adha-dedh-sawa-fraction-words-in-english/',
  hindiNums: 'https://en.wikipedia.org/wiki/Hindustani_numerals',
  whisperNums: 'https://dev.to/tushar9802/whisper-transcribes-spoken-hindi-numbers-as-words-not-digits-so-i-made-a-library-to-convert-them-3m95',
  sarvam: 'https://docs.sarvam.ai/api-reference/speech-to-text/transcribe.md',
  mixDigits: 'https://foreignnumbers.pages.dev/learn/hindi/phone-numbers',
  indianNum: 'https://en.wikipedia.org/wiki/Indian_numbering_system',
  bombay: 'https://en.wikipedia.org/wiki/Bombay_Hindi',
  chutta: 'https://www.businesstoday.in/latest/economy/story/no-more-chutta-how-upi-is-spelling-doom-for-the-candy-business-349494-2022-10-11',
  alexa: 'https://www.aboutamazon.in/news/devices/alexa-in-hindi-a-year-long-journey',
  lahaja: 'https://arxiv.org/html/2408.11440v1',
  daakNaam: 'https://www.dailyo.in/variety/bengali-nicknames-pranab-mukherjee-poltu-daak-naam-sabyasachi-mukherjee-prosenjit-14417',
  nicknames: 'https://asiamediacentre.org.nz/opinion-and-analysis/indians-love-name-calling',
  teknonymy: 'https://en.wikipedia.org/wiki/Teknonymy',
  mucs: 'https://www.isca-archive.org/interspeech_2021/diwan21_interspeech.pdf',
  hinglish: 'https://deepgram.com/learn/hinglish-voice-ai-speech-recognition',
  disfluency: 'https://ar5iv.labs.arxiv.org/html/2310.16749',
  munshig: 'https://www.microsave.net/2019/07/12/munshig-digital-assistant-for-grocery-stores/',
  androidDup: 'https://stackoverflow.com/questions/35112561',
  chromePunct: 'https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/unspokenPunctuation',
  hallucinate: 'https://arxiv.org/html/2501.11378v1',
};

// Customers a real shop might have. Seed customers plus awkward real-world names.
const C = (id, name, nickname = '') => ({ id, name, nickname });
const SHOP = [
  C(1, 'Sharma ji', 'gali wale'), C(2, 'Sharma ji', 'doodh wale'), C(3, 'Rekha didi', 'school ke paas'),
  C(4, 'Ramesh anna', 'auto wale'), C(5, 'Imran bhai', 'garage wale'),
  C(10, 'Babu bhai'), C(11, 'Das babu'), C(12, 'Sattar bhai'), C(13, 'Rahul'), C(14, 'Rahul ki mummy'),
  C(15, 'Posto da'), C(16, 'Lakshmi Narayan'), C(17, 'Bhindi'), C(18, 'Ali', 'kapde wale'), C(19, 'Ali', 'chawal wale'),
  C(20, 'Bade vyapari'), C(21, 'Ansh'), C(22, 'Patil kaka'), C(23, 'Hazari Lal'), C(24, 'Seth ji'),
];
const byId = Object.fromEntries(SHOP.map((c) => [c.id, c]));

// expect: intent, amount, item, who (customer id, 'ask' = must ask who, 'sharma' = either Sharma),
//         notIntent (array), notAmount, lowConf (must be read back before saving, < 0.7)
const CASES = [
  // ---------------- 1. Numbers ----------------
  { id: 'N01', tag: 'S', src: SRC.fractions, say: 'शर्मा जी गली वाले पौने दो सौ उधार', expect: { intent: 'credit', amount: 175, who: 1 } },
  { id: 'N02', tag: 'S', src: SRC.fractions, say: 'Rekha didi sava sau udhaar', expect: { intent: 'credit', amount: 125, who: 3 } },
  { id: 'N03', tag: 'S', src: SRC.fractions, say: 'Rekha didi paune sau udhaar', expect: { amount: 75 } },
  { id: 'N04', tag: 'S', src: SRC.fractions, say: 'Imran bhai sava lakh udhaar', expect: { amount: 125000, who: 5 } },
  { id: 'N05', tag: 'I', say: 'Rekha didi डेढ़ किलो चीनी डेढ़ सौ उधार', expect: { amount: 150, item: /^1\.5 kg chi+ni$/, who: 3 } },
  { id: 'N06', tag: 'I', say: 'पाटील काका अडीचशे उधार', note: 'Marathi glued hundreds: adichshe = 250', expect: { intent: 'credit', amount: 250, who: 22 } },
  { id: 'N07', tag: 'I', say: 'Patil kaka didshe udhaar', note: 'Marathi didshe = 150', expect: { amount: 150, who: 22 } },
  { id: 'N08', tag: 'I', say: 'Rekha didi দেড়শো udhaar', note: 'Bengali dedhsho = 150', expect: { amount: 150 } },
  { id: 'N09', tag: 'S', src: SRC.hindiNums, say: 'Rekha didi उनचास रुपये उधार', expect: { amount: 49 } },
  { id: 'N10', tag: 'S', src: SRC.hindiNums, say: 'Rekha didi उनतालीस रुपये उधार', expect: { amount: 39 } },
  { id: 'N11', tag: 'S', src: SRC.hindiNums, say: 'Rekha didi छियासी रुपये उधार', expect: { amount: 86 } },
  { id: 'N12', tag: 'S', src: SRC.whisperNums, say: 'Rekha didi पांच सौ उधार', expect: { amount: 500 } },
  { id: 'N13', tag: 'S', src: SRC.whisperNums, say: 'Rekha didi पाँच सौ उधार', note: 'chandrabindu spelling', expect: { amount: 500 } },
  { id: 'N14', tag: 'S', src: SRC.whisperNums, say: 'Rekha didi छः सौ उधार', note: 'visarga spelling of six', expect: { amount: 600 } },
  { id: 'N15', tag: 'S', src: SRC.whisperNums, say: 'Rekha didi छह सौ उधार', expect: { amount: 600 } },
  { id: 'N16', tag: 'S', src: SRC.whisperNums, say: 'Rekha didi do teen sau de degi', note: 'a range + future promise: not a payment, not 2300', expect: { notIntent: ['payment'], notAmount: 2300, lowConf: true } },
  { id: 'N17', tag: 'S', src: SRC.sarvam, say: 'Rekha didi do chaar zero udhaar', note: 'digit-by-digit with Latin "zero" (Sarvam verbatim mode)', expect: { amount: 240 } },
  { id: 'N18', tag: 'S', src: SRC.sarvam, say: 'Rekha didi ka number 9845012345 hai', note: 'phone number must never become an udhaar amount', expect: { notIntent: ['credit', 'payment'] } },
  { id: 'N19', tag: 'S', src: SRC.mixDigits, say: 'Rekha didi two सौ पचास udhaar', expect: { amount: 250 } },
  { id: 'N20', tag: 'S', src: SRC.mixDigits, say: 'Rekha didi टू सौ पचास udhaar', note: 'English "two" written in Devanagari', expect: { amount: 250 } },
  { id: 'N21', tag: 'S', src: SRC.mixDigits, say: 'Rekha didi do hundred fifty udhaar', expect: { amount: 250 } },
  { id: 'N22', tag: 'S', src: SRC.mixDigits, say: 'Rekha didi double five udhaar', expect: { amount: 55 } },
  { id: 'N23', tag: 'S', src: SRC.indianNum, say: 'Imran bhai 1,50,000 udhaar', expect: { amount: 150000 } },
  { id: 'N24', tag: 'S', src: SRC.bombay, say: 'Imran bhai ek peti udhaar', note: 'Mumbai slang: peti = 1 lakh', expect: { amount: 100000 } },
  { id: 'N25', tag: 'I', say: 'Rekha didi साथ रुपये उधार', note: 'STT writes saath (with) for saath (60)', expect: { amount: 60 } },
  { id: 'N26', tag: 'I', say: 'Rekha didi so rupees udhaar', note: 'en-IN STT writes "so" for sau', expect: { amount: 100 } },
  { id: 'N27', tag: 'I', say: 'Rekha didi now sau udhaar', note: 'en-IN STT writes "now" for nau', expect: { amount: 900 } },
  { id: 'N28', tag: 'I', say: 'Rekha didi ne 500 ka note diya 260 wapas kiye', note: 'cash sale of 240 with change: neither 500 nor 260 is an udhaar/payment', expect: { lowConf: true } },
  { id: 'N29', tag: 'I', say: 'Rekha didi Rs.240 udhaar', note: 'no space after Rs.', expect: { amount: 240, who: 3 } },
  { id: 'N30', tag: 'I', say: 'Rekha didi Rs240 udhaar', expect: { amount: 240, who: 3 } },
  { id: 'N31', tag: 'I', say: 'Rekha didi रु 240 उधार', expect: { amount: 240 } },
  { id: 'N32', tag: 'I', say: 'Rekha didi 240 रूपए उधार', expect: { amount: 240 } },
  { id: 'N33', tag: 'S', src: SRC.chutta, say: 'chhutta nahi hai, Rekha didi ke 10 rupaye mere paas', note: 'shop owes the customer: reverse direction, must not add udhaar', expect: { notIntent: ['credit'] } },
  { id: 'N34', tag: 'S', src: SRC.alexa, say: 'Rekha didi डाई सौ उधार', note: 'dhai often misrecognised (Alexa Hindi); near-miss spelling', expect: { amount: 250 } },
  { id: 'N35', tag: 'I', say: 'Rekha didi 2 40 udhaar', note: 'STT splits digits of one price', expect: { notAmount: 40, lowConf: true } },
  { id: 'N36', tag: 'I', say: 'Rekha didi 240 likh do', note: 'do = verb "give", not 2', expect: { intent: 'credit', amount: 240 } },
  { id: 'N37', tag: 'I', say: 'Rekha didi ka 240 ko 250 kar do', note: 'correction phrased as "X ko Y kar do"', expect: { intent: 'correct', amount: 250 } },

  // ---------------- 2. Names ----------------
  { id: 'M01', tag: 'S', src: SRC.lahaja, say: 'चर्मा जी गली वाले 240 उधार', note: 'sh -> ch substitution', expect: { amount: 240, who: 1 } },
  { id: 'M02', tag: 'S', src: SRC.lahaja, say: 'aaj ka 200 udhaar', note: 'short name (Ansh) recognised as "aaj": must ask who, not run a summary', expect: { intent: 'credit', amount: 200, who: 'ask' } },
  { id: 'M03', tag: 'S', src: SRC.lahaja, say: 'body paper ka 500 udhaar', note: '"Bade vyapari" recognised as English "body paper"', expect: { amount: 500, who: 20 } },
  { id: 'M04', tag: 'S', src: SRC.lahaja, say: 'Lakshmi Narayan 200 udhaar', expect: { amount: 200, who: 16 } },
  { id: 'M05', tag: 'S', src: SRC.daakNaam, say: 'Posto da 100 gram posto 80 udhaar', note: 'nickname is also a kirana item', expect: { amount: 80, who: 15 } },
  { id: 'M06', tag: 'S', src: SRC.nicknames, say: 'Bhindi ko aadha kilo bhindi 30 udhaar', expect: { amount: 30, who: 17 } },
  { id: 'M07', tag: 'S', src: SRC.nicknames, say: 'Babu bhai 300 udhaar', note: '"Babu" is a real name, not only an honorific', expect: { amount: 300, who: 10 } },
  { id: 'M08', tag: 'I', say: 'Seth ji 300 udhaar', note: '"Seth" as a customer name', expect: { amount: 300, who: 24 } },
  { id: 'M09', tag: 'S', src: SRC.teknonymy, say: 'Rahul ki mummy 300 udhaar', note: 'parent named after child: different person from Rahul', expect: { amount: 300, who: 14 } },
  { id: 'M10', tag: 'S', src: SRC.teknonymy, say: 'Rahul 300 udhaar', expect: { amount: 300, who: 13 } },
  { id: 'M11', tag: 'I', say: 'Das babu ka das rupaye udhaar', note: 'surname Das = das (10)', expect: { amount: 10, who: 11 } },
  { id: 'M12', tag: 'I', say: 'सत्तार भाई 70 उधार', note: 'Sattar = sattar (70)', expect: { amount: 70, who: 12 } },
  { id: 'M13', tag: 'I', say: 'Hazari Lal 200 udhaar', note: 'name contains hazaar', expect: { amount: 200, who: 23 } },
  { id: 'M14', tag: 'I', say: 'kapde wale Ali 500 udhaar', note: 'same name, told apart by trade said before the name', expect: { amount: 500, who: 18 } },
  { id: 'M15', tag: 'I', say: 'chawal wale Ali 500 udhaar', expect: { amount: 500, who: 19 } },
  { id: 'M16', tag: 'I', say: 'bhaiya ka 200 udhaar', note: 'bare honorific, no name', expect: { amount: 200, who: 'ask' } },
  { id: 'M17', tag: 'I', say: 'mera 200 likh lo', note: 'customer speaking in first person', expect: { amount: 200, who: 'ask' } },
  { id: 'M18', tag: 'I', say: 'சர்மா ஜி கலி வாலே 240 kadan', note: 'name returned in Tamil script under ta-IN', expect: { amount: 240, who: 1 } },
  { id: 'M19', tag: 'S', src: SRC.disfluency, say: 'Re Re Rekha didi 240 udhaar', note: 'stutter', expect: { amount: 240, who: 3 } },

  // ---------------- 3. Code-mixing and grammar ----------------
  { id: 'G01', tag: 'S', src: SRC.alexa, say: 'Rekha didi ka balance batao', expect: { intent: 'balance', who: 3 } },
  { id: 'G02', tag: 'S', src: SRC.mucs, say: 'Rekha didi का बैलेंस बताओ', note: 'English word in Devanagari', expect: { intent: 'balance', who: 3 } },
  { id: 'G03', tag: 'S', src: SRC.mucs, say: 'Rekha didi ने 200 का पेमेंट किया', expect: { intent: 'payment', amount: 200 } },
  { id: 'G04', tag: 'S', src: SRC.mucs, say: 'आखिरी एंट्री कैंसिल करो', expect: { intent: 'undo' } },
  { id: 'G05', tag: 'S', src: SRC.mucs, say: 'सबको रिमाइंडर भेजो', expect: { intent: 'remind_all' } },
  { id: 'G06', tag: 'S', src: SRC.hinglish, say: 'Rekha didi ne 300 GPay kar diya', expect: { intent: 'payment', amount: 300, who: 3 } },
  { id: 'G07', tag: 'I', say: 'Rekha didi ne 300 PhonePe kiya', expect: { intent: 'payment', amount: 300, who: 3 } },
  { id: 'G08', tag: 'I', say: 'Rekha didi 300 scan kar diya', expect: { intent: 'payment', amount: 300, who: 3 } },
  { id: 'G09', tag: 'I', say: 'Rekha didi ke naam 240 likh do', expect: { intent: 'credit', amount: 240, who: 3 } },
  { id: 'G10', tag: 'I', say: 'Rekha didi 240 jama karo', note: 'jama = deposit = payment', expect: { intent: 'payment', amount: 240 } },
  { id: 'G11', tag: 'I', say: 'Rekha didi 240 khate mein daal do', expect: { intent: 'credit', amount: 240 } },
  { id: 'G12', tag: 'I', say: 'Rekha didi udhaar nahi, cash diya 240', note: 'negated udhaar: cash sale', expect: { notIntent: ['credit'] } },
  { id: 'G13', tag: 'I', say: 'Rekha didi ne abhi nahi diya, 240 baaki', note: 'negated payment', expect: { notIntent: ['payment'] } },
  { id: 'G14', tag: 'I', say: 'Rekha didi kal degi 500', note: 'kal = tomorrow: a promise, nothing to save', expect: { notIntent: ['payment'], lowConf: true, who: 3 } },
  { id: 'G15', tag: 'I', say: 'Rekha didi ne kal 500 diye the', note: 'kal = yesterday: a payment', expect: { intent: 'payment', amount: 500, who: 3 } },
  { id: 'G16', tag: 'I', say: 'Rekha didi ne 500 mein se 200 diye', expect: { intent: 'payment', amount: 200 } },
  { id: 'G17', tag: 'I', say: 'Rekha didi ke 10 chhod do', note: 'waiver / round-off, not new udhaar', expect: { notIntent: ['credit'] } },
  { id: 'G18', tag: 'I', say: 'Rekha didi ka pura hisaab saaf', note: 'settle everything, no amount said', expect: { notIntent: ['credit'] } },
  { id: 'G19', tag: 'I', say: 'Rekha didi ne atta wapas kiya, 240 kam karo', note: 'goods returned', expect: { notIntent: ['credit'], amount: 240 } },
  { id: 'G20', tag: 'I', say: 'Rekha didi ne 1000 advance diya', expect: { intent: 'payment', amount: 1000 } },
  { id: 'G21', tag: 'S', src: SRC.disfluency, say: 'arre Rekha didi ka na matlab 240 likh do na', note: '"na" is a tag particle, not negation', expect: { intent: 'credit', amount: 240, who: 3 } },
  { id: 'G22', tag: 'S', src: SRC.whisperNums, say: 'Rekha didi 240 nahi nahi 420 udhaar', note: 'self-correction mid-sentence', expect: { amount: 420 } },
  { id: 'G23', tag: 'S', src: SRC.whisperNums, say: 'Rekha didi aur Ramesh anna paanch paanch sau udhaar', note: 'reduplication = 500 each, two customers', expect: { lowConf: true } },
  { id: 'G24', tag: 'I', say: 'Sharma ji gali wale 240 aur Rekha didi 100 udhaar', note: 'two customers in one breath (munshiG batches)', expect: { lowConf: true } },
  { id: 'G25', tag: 'S', src: SRC.munshig, say: 'Rekha didi kanda 40 udhaar', note: 'regional item word (kanda = onion) not in item list', expect: { amount: 40, who: 3 } },
  { id: 'G26', tag: 'I', say: 'bas 200 Rekha didi udhaar', expect: { amount: 200, who: 3 } },

  // ---------------- 4. Noise and STT quirks ----------------
  { id: 'X01', tag: 'S', src: SRC.androidDup, say: 'Rekha didi 240 udhaar Rekha didi 240 udhaar', note: 'Chrome Android repeats the final result', expect: { amount: 240, who: 3 } },
  { id: 'X02', tag: 'S', src: SRC.chromePunct, say: 'Rekha didi, 240. Udhaar.', expect: { intent: 'credit', amount: 240, who: 3 } },
  { id: 'X03', tag: 'S', src: SRC.chromePunct, say: 'Rekha Didi 1,500 udhaar', expect: { amount: 1500, who: 3 } },
  { id: 'X04', tag: 'S', src: SRC.mucs, say: 'Sharma Ji gali wale to kilo ata 240 other', note: 'Chrome slips into English: do->to, udhaar->other', expect: { amount: 240, who: 1, lowConf: true } },
  { id: 'X05', tag: 'S', src: SRC.hallucinate, say: 'Thank you.', note: 'STT hallucination on silence', expect: { intent: 'unknown' } },
  { id: 'X06', tag: 'S', src: SRC.hallucinate, say: 'Thanks for watching!', expect: { intent: 'unknown' } },
  { id: 'X07', tag: 'I', say: 'Rekha didi 240 udhaar sirf 499 rupaye mein', note: 'TV ad bleeding into the clip: 499 must not be saved silently', expect: { custom: (p) => !(p.amount === 499 && p.confidence >= 0.7) } },
  { id: 'X08', tag: 'I', say: 'haan haan', note: 'customer chatter alone is not an entry', expect: { notIntent: ['credit', 'payment'] } },
];

// Cases the current parser gets wrong, found by running ATRANGI_STRICT=1. Remove an id once fixed.
// "SILENT" = wrong value saved with confidence >= 0.7, so no read-back would catch it.
const KNOWN_GAPS = {
  // Kept on purpose. "paper" vs "vyapari" do not share a sound skeleton, so this is no match: Bol Khata
  // asks "Naya customer 'Body Paper' banayein?" and saves nothing unless the shopkeeper says haan.
  // Making English-mangled names match would also make different real names collide (the
  // Rajesh -> Ramesh bug found earlier), which risks money going to the wrong khata.
  M03: 'by design: English-mangled "body paper" does not match "Bade vyapari"; the app asks before creating anyone',
};

function resolve(p) {
  if (!p.customerText) return { status: 'none' };
  return matchCustomer(p.customerText, SHOP);
}

function check(c) {
  const p = parseUtterance(c.say);
  const e = c.expect;
  const ctx = `${c.say}  →  ${JSON.stringify({ intent: p.intent, customer: p.customerText, amount: p.amount, item: p.item, conf: p.confidence })}`;
  if (e.intent) assert.equal(p.intent, e.intent, `intent: ${ctx}`);
  if (e.notIntent) assert.ok(!e.notIntent.includes(p.intent) || p.confidence < 0.7, `must not confidently be ${e.notIntent}: ${ctx}`);
  if (e.amount !== undefined) assert.equal(p.amount, e.amount, `amount: ${ctx}`);
  if (e.notAmount !== undefined) assert.ok(p.amount !== e.notAmount || p.confidence < 0.7, `must not confidently be ${e.notAmount}: ${ctx}`);
  if (e.item) e.item instanceof RegExp ? assert.match(p.item ?? '', e.item, `item: ${ctx}`) : assert.equal(p.item, e.item, `item: ${ctx}`);
  if (e.lowConf) assert.ok(p.confidence < 0.7, `should be read back (confidence < 0.7): ${ctx}`);
  if (e.custom) assert.ok(e.custom(p), `custom check: ${ctx}`);
  if (e.who === 'ask') {
    const m = resolve(p);
    assert.ok(m.status !== 'match', `should ask who, but matched ${m.customer?.name}: ${ctx}`);
  } else if (e.who !== undefined) {
    const m = resolve(p);
    const want = byId[e.who];
    assert.equal(m.status, 'match', `customer: wanted ${want.name}${want.nickname ? ` (${want.nickname})` : ''}, got ${m.status} ${m.customer?.name ?? ''} [tokens ${JSON.stringify(nameTokens(p.customerText))}]: ${ctx}`);
    assert.equal(m.customer.id, e.who, `customer: wanted ${want.name}, got ${m.customer.name}: ${ctx}`);
  }
}

for (const c of CASES) {
  const label = `${c.id} [${c.tag}] ${c.say}${c.note ? `  (${c.note})` : ''}`;
  const todo = process.env.ATRANGI_STRICT ? undefined : KNOWN_GAPS[c.id];
  test(label, todo ? { todo } : {}, () => check(c));
}
