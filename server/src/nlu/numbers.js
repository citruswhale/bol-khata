// Spoken-number parser for Indian code-mixed speech.
//
// Handles: "240", "do sau chalis", "two forty", "two hundred and forty",
// "dhai sau" (250), "dedh hazaar" (1500), "saade teen sau" (350),
// "sava do sau" (225), "paune do sau" (175), "eradu saavira" (2000),
// "irunooru" (200), "nalavattaidu" (45), "1.5 hazaar", "2k" ...
// Every word is compared in its loose() form so spelling variants and
// native-script transcripts (transliterated upstream) all land on the same key.

import { loose } from './translit.js';

const raw = {
  // ---------- Hindi / Urdu / Hinglish 0-99 ----------
  shunya: 0, sifar: 0,
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5,
  chhe: 6, chhah: 6, chheh: 6, chha: 6, che: 6, chah: 6,
  saat: 7, aath: 8, nau: 9, das: 10, dus: 10,
  gyarah: 11, gyara: 11, igyarah: 11, barah: 12, terah: 13,
  chaudah: 14, chauda: 14, pandrah: 15, pandra: 15, solah: 16, sola: 16,
  satrah: 17, satra: 17, atharah: 18, athara: 18, unnis: 19, unees: 19, unis: 19,
  bees: 20, bis: 20, ikkis: 21, ikkees: 21, ikis: 21, bais: 22, baees: 22, baais: 22,
  teis: 23, teyis: 23, tees: 30,
  chaubis: 24, chaubees: 24, pachchis: 25, pachis: 25, pachees: 25,
  chhabbis: 26, chabbis: 26, chhabbees: 26, sattais: 27, sataees: 27, satais: 27,
  atthais: 28, athais: 28, untis: 29, unatis: 29, untees: 29,
  tis: 30, ikattis: 31, iktis: 31, battis: 32, battees: 32, taintis: 33, tetis: 33,
  chautis: 34, chauntis: 34, paintis: 35, pentis: 35, chhattis: 36, chatis: 36, chattis: 36,
  saintis: 37, sentis: 37, artis: 38, adtis: 38, artees: 38, untalis: 39, untalees: 39,
  chalis: 40, chaalis: 40, chalees: 40, iktalis: 41, bayalis: 42, byalis: 42,
  taintalis: 43, tetalis: 43, chavalis: 44, chauvalis: 44, paintalis: 45, pentalis: 45,
  chhiyalis: 46, chiyalis: 46, saintalis: 47, sentalis: 47, artalis: 48, adtalis: 48,
  unchas: 49, unchaas: 49, pachas: 50, pachaas: 50,
  ikyavan: 51, ikkyavan: 51, bavan: 52, baavan: 52, tirpan: 53, trepan: 53,
  chauvan: 54, chauvvan: 54, pachpan: 55, chhappan: 56, chappan: 56,
  sattavan: 57, satavan: 57, atthavan: 58, athavan: 58, unsath: 59, unsaath: 59,
  saath: 60, iksath: 61, basath: 62, bashath: 62, tirsath: 63, chausath: 64,
  painsath: 65, pensath: 65, chhiyasath: 66, chiyasath: 66, sadsath: 67, sarsath: 67,
  adsath: 68, arsath: 68, unhattar: 69, sattar: 70, ikhattar: 71, bahattar: 72,
  tihattar: 73, chauhattar: 74, pachhattar: 75, pachattar: 75, chhihattar: 76,
  sathattar: 77, satattar: 77, athattar: 78, unasi: 79, unnasi: 79,
  assi: 80, ikyasi: 81, bayasi: 82, tirasi: 83, chaurasi: 84, pachasi: 85,
  chhiyasi: 86, sattasi: 87, atthasi: 88, navasi: 89, nabbe: 90, nabbey: 90,
  ikyanve: 91, banve: 92, tiranve: 93, chauranve: 94, pachanve: 95,
  chhiyanve: 96, sattanve: 97, atthanve: 98, ninyanve: 99, ninnyanve: 99,

  // ---------- English ----------
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,

  // ---------- Kannada ----------
  ondu: 1, eradu: 2, mooru: 3, nalku: 4, naalku: 4, aidu: 5, aaru: 6, elu: 7, eelu: 7,
  entu: 8, ombattu: 9, hattu: 10, hannondu: 11, hanneradu: 12, hadinaidu: 15,
  ippattu: 20, muvattu: 30, moovattu: 30, nalavattu: 40, aivattu: 50, aravattu: 60,
  eppattu: 70, embattu: 80, tombattu: 90,

  // ---------- Tamil ----------
  onnu: 1, ondru: 1, rendu: 2, irandu: 2, moonu: 3, mundru: 3, naalu: 4, nangu: 4,
  anju: 5, ainthu: 5, aindhu: 5, ezhu: 7, ettu: 8, onbadhu: 9, onbathu: 9, pattu: 10, paththu: 10,
  irupathu: 20, irubadhu: 20, muppathu: 30, muppadhu: 30, naarpathu: 40, narpadhu: 40,
  aimbathu: 50, ambathu: 50, arupathu: 60, arubadhu: 60, ezhupathu: 70, enbathu: 80,
  enpathu: 80, thonnooru: 90,
  // Tamil combining forms: "irupathi anju" = 25
  irupathi: 20, muppathi: 30, naarpathi: 40, aimbathi: 50, arupathi: 60, ezhupathi: 70, enbathi: 80,

  // ---------- Telugu ----------
  okati: 1, mudu: 3, moodu: 3, nalugu: 4, edu: 7, enimidi: 8, tommidi: 9, padi: 10,
  iravai: 20, muppai: 30, nalabai: 40, yabai: 50, aravai: 60, debbai: 70, enabai: 80, tombai: 90,

  // ---------- Marathi ----------
  don: 2, pach: 5, saha: 6, daha: 10, vees: 20, pannas: 50,

  // ---------- Bengali ----------
  dui: 2, chhoy: 6, noy: 9, dosh: 10, bish: 20, tirish: 30, chollish: 40, ponchash: 50,
  shat: 60, sottor: 70, ashi: 80, nobboi: 90,
};

// Words that are already a whole number of hundreds (Kannada / Tamil / Telugu).
const rawHundreds = {
  nooru: 100, nuru: 100, innooru: 200, munnooru: 300, naanooru: 400, ainooru: 500,
  aarunooru: 600, elunooru: 700, entunooru: 800, ombainooru: 900,
  irunooru: 200, ainnooru: 500, arunooru: 600, ezhunooru: 700, ennooru: 800,
  tholayiram: 900, thollayiram: 900, vanda: 100, vandha: 100, shambhar: 100,
  eksho: 100,
};

const rawMultipliers = {
  sau: 100, hundred: 100, sho: 100,
  hazar: 1000, hazaar: 1000, hajar: 1000, hajaar: 1000, thousand: 1000,
  savira: 1000, saavira: 1000, ayiram: 1000, aayiram: 1000, veyyi: 1000,
  lakh: 100000, lac: 100000, lakhs: 100000, laakh: 100000,
  // Mumbai trade slang (read back before saving: see intents.js)
  peti: 100000, khokha: 10000000, khoka: 10000000,
};

// Fraction words. "pre" ones modify the *next* number (saade teen sau = 3.5 * 100).
const rawFractions = {
  dhai: { value: 2.5 }, adhai: { value: 2.5 }, dedh: { value: 1.5 }, derh: { value: 1.5 }, dhed: { value: 1.5 },
  saade: { pre: 0.5 }, sade: { pre: 0.5 }, sarhe: { pre: 0.5 }, sadhe: { pre: 0.5 },
  sava: { pre: 0.25 }, savaa: { pre: 0.25 }, paune: { pre: -0.25 }, pone: { pre: -0.25 },
  // Marathi (adich = 2.5, did = 1.5) and Bengali (der = 1.5), mostly heard glued: adichshe, didshe, dersho
  adich: { value: 2.5 }, adhich: { value: 2.5 }, did: { value: 1.5 }, der: { value: 1.5 },
};

const fold = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [loose(k), v]));
const WORDS = fold(raw);
const HUNDREDS = fold(rawHundreds);
const MULT = fold(rawMultipliers);
const FRACTIONS = fold(rawFractions);
const JOINERS = new Set(['and', 'aur', 'or', 'mattu', 'um']);

// Kannada compound numbers: "nalavattaidu" = nalavattu (40) + aidu (5).
const KN_TENS = ['ippattu', 'muvattu', 'nalavattu', 'aivattu', 'aravattu', 'eppattu', 'embattu', 'tombattu']
  .map((w) => [loose(w).replace(/u$/, ''), raw[w]]);

// Words that are numbers only right before sau/hazaar/lakh, because on their own
// they are ordinary words. Speech recognisers really produce these spellings:
// "now sau" (nau sau), "टू सौ" (English two in Devanagari), "डाई सौ" (dhai sau).
const BEFORE_MULTIPLIER = fold({ tu: 2, too: 2, now: 9, dai: 2.5, daai: 2.5, dhaai: 2.5 });
// "so" / "sow" = sau, but only next to a number or a rupee word ("do so", "so rupees")
const SAU_LOOKALIKES = new Set(['so', 'sow', 'sou']);
const MONEY_NEXT = new Set(['rs', 'rupees', 'rupee', 'rupaye', 'rupye', 'rupay', 'rupya', 'rupai', 'rupiya', 'rupaiye']);

// Marathi "-she" and Bengali "-sho" glue the hundreds onto the number: donshe, adichshe, dersho, tinsho
const GLUED_HUNDRED = /^(.+?)(she|sho|se)$/;
const GLUE_ONLY = fold({ du: 2, dui: 2, ek: 1, tin: 3, char: 4, pach: 5, panch: 5, saha: 6, sat: 7, at: 8, nau: 9 });

const DIGIT_WORDS = new Set(['zero', 'shunya', 'sunya', 'sifar']);
const REPEATERS = { double: 2, triple: 3, dabal: 2, trippal: 3 };

// Bare English/Hindi "no" etc. must never be read as a number, so keep this list tiny.
function unitValue(tok) {
  if (tok in WORDS) return WORDS[tok];
  for (const [stem, tens] of KN_TENS) {
    if (tok.startsWith(stem) && tok.length > stem.length) {
      const rest = tok.slice(stem.length);
      const unit = WORDS[rest] ?? WORDS[loose('o' + rest)] ?? WORDS[loose('e' + rest)];
      if (unit !== undefined && unit < 10) return tens + unit;
    }
  }
  return undefined;
}

function classify(rawTok) {
  if (/^\d+(\.\d+)?$/.test(rawTok)) return { kind: 'digits', value: parseFloat(rawTok) };
  const tok = loose(rawTok);
  if (tok in FRACTIONS) return { kind: 'fraction', ...FRACTIONS[tok] };
  if (tok in MULT) return { kind: 'mult', value: MULT[tok] };
  if (tok in HUNDREDS) return { kind: 'hundreds', value: HUNDREDS[tok] };
  const v = unitValue(tok);
  if (v !== undefined) return { kind: 'word', value: v };
  const g = GLUED_HUNDRED.exec(tok);
  if (g && tok.length >= 5) {
    const head = g[1];
    const base = FRACTIONS[head]?.value ?? GLUE_ONLY[head] ?? (unitValue(head) < 10 ? unitValue(head) : undefined);
    if (base !== undefined) return { kind: 'hundreds', value: base * 100 };
  }
  return null;
}

/** classify with neighbours: handles words that are numbers only in context */
function classifyAt(tokens, j) {
  const c = classify(tokens[j]);
  if (c) return c;
  const tok = loose(tokens[j]);
  const next = tokens[j + 1] ? loose(tokens[j + 1]) : '';
  const nextC = tokens[j + 1] ? classify(tokens[j + 1]) : null;
  if (tok in BEFORE_MULTIPLIER && nextC?.kind === 'mult') return { kind: 'word', value: BEFORE_MULTIPLIER[tok] };
  if (SAU_LOOKALIKES.has(tokens[j])) {
    const prevC = j > 0 ? classify(tokens[j - 1]) : null;
    if ((prevC && prevC.kind === 'word' && prevC.value < 100) || MONEY_NEXT.has(tokens[j + 1] || '')) return { kind: 'mult', value: 100 };
  }
  return null;
}

export function isNumberToken(tok) {
  return classify(tok) !== null;
}

const singleDigit = (tokens, j) => {
  const t = tokens[j];
  if (t === undefined) return null;
  if (/^\d$/.test(t)) return Number(t);
  if (DIGIT_WORDS.has(loose(t))) return 0;
  const c = classify(t);
  return c && c.kind === 'word' && Number.isInteger(c.value) && c.value < 10 ? c.value : null;
};

/**
 * Digit-by-digit speech: "do chaar zero" = 240, "double five" = 55, "nine eight four" ...
 * Only taken when it is unmistakable: it contains zero / double / triple, or three+ digits in a row.
 */
function parseDigitSequence(tokens, i) {
  let digits = '';
  let j = i;
  let marker = false;
  while (j < tokens.length) {
    const rep = REPEATERS[loose(tokens[j])];
    if (rep && singleDigit(tokens, j + 1) !== null) {
      digits += String(singleDigit(tokens, j + 1)).repeat(rep);
      marker = true;
      j += 2;
      continue;
    }
    const d = singleDigit(tokens, j);
    if (d === null) break;
    if (DIGIT_WORDS.has(loose(tokens[j]))) marker = true;
    digits += String(d);
    j++;
  }
  if (!digits) return null;
  const next = tokens[j] && classify(tokens[j]);
  if (next && next.kind === 'mult') return null; // "do teen sau" is a range, not 23
  if (marker || digits.length >= 3) return { value: Number(digits), end: j };
  return null;
}

/**
 * Parse one number starting at tokens[i]. Returns { value, end } or null.
 * `end` is the index after the last consumed token.
 */
function parseAt(tokens, i) {
  let total = 0; // committed thousands/lakhs
  let current = 0; // value below the last big multiplier
  let pre = 0; // pending saade/sava/paune
  let consumed = 0;
  let lastKind = null;
  let lastValue = 0;
  let sawMultiplier = false;
  let j = i;

  for (; j < tokens.length; j++) {
    const c = classifyAt(tokens, j);
    if (!c) {
      // "two hundred AND forty", "ek sau AUR bees"
      if (JOINERS.has(tokens[j]) && sawMultiplier && consumed > 0) {
        const next = tokens[j + 1] && classifyAt(tokens, j + 1);
        if (next && (next.kind === 'word' || next.kind === 'digits') && next.value < 100) continue;
      }
      break;
    }
    if (c.kind === 'fraction' && c.pre !== undefined) {
      if (consumed > 0) break; // a fraction word starts a new number
      pre = c.pre;
      consumed++;
      lastKind = 'pre';
      continue;
    }
    if (c.kind === 'mult') {
      if (lastKind === 'mult' && c.value <= lastValue) break;
      // "sava sau" = 125, "paune sau" = 75, "saade hazaar"... a fraction straight before a multiplier
      if (lastKind === 'pre') {
        current = 1 + pre;
        pre = 0;
      }
      const base = current === 0 ? 1 : current;
      if (c.value === 100) {
        current = base * 100;
      } else {
        total += base * c.value;
        current = 0;
      }
      sawMultiplier = true;
      consumed++;
      lastKind = 'mult';
      lastValue = c.value;
      continue;
    }
    // a value word / digits / hundreds word / standalone fraction value (dhai, dedh)
    let v = c.value;
    if (pre) {
      v = v + pre;
      pre = 0;
    }
    if (lastKind === null || lastKind === 'pre') {
      current = v;
    } else if (lastKind === 'mult') {
      // "do sau chalis", "ek hazaar paanch sau"
      if (c.kind === 'digits' && v >= 100) break;
      current += v;
    } else if (lastKind === 'value') {
      if (c.kind === 'digits' || lastValue >= 100 || v >= 100) break; // "500 200" are two numbers
      if (lastValue < 20 && v >= 20 && v % 10 === 0 && !sawMultiplier) {
        // colloquial price: "two forty" = 240, "twelve fifty" = 1250
        current = current * 100 + v;
      } else if (lastValue >= 20 && lastValue % 10 === 0 && v < 10) {
        // "forty five", "irupathi anju"
        current += v;
      } else {
        break;
      }
    } else {
      break;
    }
    consumed++;
    lastKind = 'value';
    lastValue = v;
  }

  if (consumed === 0 || lastKind === 'pre') return null;
  const value = total + current;
  return { value: Math.round(value * 100) / 100, end: i + consumed + countJoiners(tokens, i, j) };
}

function countJoiners(tokens, i, j) {
  // joiners were skipped via `continue` without incrementing consumed
  let n = 0;
  for (let k = i; k < j; k++) if (JOINERS.has(tokens[k])) n++;
  return n;
}

/** Find every number in a token list. */
export function findNumbers(tokens) {
  const found = [];
  let i = 0;
  while (i < tokens.length) {
    const r = parseDigitSequence(tokens, i) || parseAt(tokens, i);
    if (r) {
      found.push({ value: r.value, start: i, end: r.end, text: tokens.slice(i, r.end).join(' ') });
      i = r.end;
    } else {
      i++;
    }
  }
  return found;
}

/** Convenience: first integer amount in a token list (for "Kitne rupaye?" answers). */
export function parseAmount(tokens) {
  const nums = findNumbers(tokens);
  if (!nums.length) return null;
  const best = nums[nums.length - 1];
  return Math.round(best.value);
}

/** Indian digit grouping: 124000 -> "1,24,000" */
export function formatINR(n) {
  const neg = n < 0;
  const s = String(Math.abs(Math.round(n)));
  if (s.length <= 3) return (neg ? '-' : '') + s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return (neg ? '-' : '') + rest + ',' + last3;
}
