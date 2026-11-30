// Customer-name matching.
//
// Shopkeepers say "Sharmaji", "Sharma ji", "Sharma", "शर्मा जी" or even "Sarma"
// for the same person, and STT adds its own spelling noise. We compare names in
// three layers:
//   1. honorific-stripped loose form ("sharma")        -> exact
//   2. phonetic skeleton (aspiration & vowels dropped)   -> "srm"
//   3. Jaro-Winkler similarity on the loose form         -> typo tolerance
// A nickname ("gali wale", "doodh wale") is a second identity signal used to
// pick between two customers with the same surname.

import { loose, tokenize } from './translit.js';

export const HONORIFICS = new Set(
  [
    'ji', 'jee', 'bhai', 'bhaiya', 'bhaiyya', 'bhaisaab', 'saab', 'sahab', 'saheb', 'sir', 'madam', 'mam', 'maam',
    'didi', 'di', 'behen', 'behenji', 'bhabhi', 'aunty', 'aunti', 'anti', 'uncle', 'ankal', 'dada', 'dadi', 'babu',
    'anna', 'akka', 'amma', 'appa', 'garu', 'avaru', 'avare', 'sar', 'mister', 'mr', 'mrs', 'miss', 'shri', 'shrimati',
    'seth', 'sethji', 'chacha', 'chachi', 'mama', 'mami', 'tai', 'kaka', 'kaki', 'mausi', 'bua', 'dost',
  ].map(loose)
);

// Words that describe a person but are not their name ("wale", "wali" in "gali wale").
const DESCRIPTOR_WORDS = new Set(['wale', 'wala', 'wali', 'vale', 'vala', 'vali', 'valu', 'ka', 'ki', 'ke'].map(loose));

const NAME_LIKE = new Set(['babu', 'seth', 'sethji', 'dada', 'kaka', 'kaki', 'chacha', 'chachi', 'mama', 'mami', 'mausi', 'bua', 'tai', 'nana', 'nani'].map(loose));
const RELATION_WORDS = new Set(
  ['mummy', 'mumma', 'mummi', 'mammi', 'maa', 'ma', 'mom', 'mother', 'papa', 'pappa', 'daddy', 'dad', 'father', 'ammi', 'abbu', 'amma', 'appa',
    'beta', 'beti', 'bete', 'son', 'daughter', 'biwi', 'wife', 'patni', 'husband', 'pati', 'bahu', 'saas', 'sasur', 'nani', 'nana', 'dadi',
    'dada', 'bhabhi', 'didi', 'bhai', 'behen', 'sister', 'brother', 'dost'].map(loose)
);

/** "Sharmaji" -> ["sharma"], "Sharma ji doodh wale" -> ["sharma","dudh"], "Rahul ki mummy" -> ["rahul","mummy"] */
export function nameTokens(text) {
  const out = [];
  const raw = tokenize(text).map(loose);
  for (let k = 0; k < raw.length; k++) {
    let t = raw[k];
    // relation after a possessive is part of who they are: "Rahul ki mummy"
    if (k > 0 && ['ki', 'ke', 'ka'].includes(raw[k - 1]) && RELATION_WORDS.has(t)) {
      out.push(t);
      continue;
    }
    if (HONORIFICS.has(t) || DESCRIPTOR_WORDS.has(t)) continue;
    // glued honorific: "sharmaji", "guptajee", "raviannа"
    for (const h of ['ji', 'bhai', 'anna', 'akka', 'garu', 'didi']) {
      if (t.length > h.length + 2 && t.endsWith(h)) {
        t = t.slice(0, -h.length);
        break;
      }
    }
    if (t) out.push(t);
  }
  // stutter: "Re Re Rekha" -> drop fragments that the next word repeats
  for (let k = out.length - 2; k >= 0; k--) {
    if (out[k + 1].startsWith(out[k]) && out[k].length < out[k + 1].length + 1) out.splice(k, 1);
  }
  // nothing left but titles ("Babu bhai", "Seth ji"): a name-like title is the name
  if (!out.length) return raw.filter((t) => NAME_LIKE.has(t));
  return out;
}

/** Consonant skeleton: aspiration dropped, s/sh merged, vowels removed after the first letter. */
export function skeleton(word) {
  const w = loose(word)
    .replace(/([kgcjtdpb])h/g, '$1')
    .replace(/sh/g, 's')
    .replace(/ch/g, 'c')
    .replace(/[yv]/g, (m, i) => (i === 0 ? m : ''));
  if (!w) return '';
  return (w[0] + w.slice(1).replace(/[aeiou]/g, '')).replace(/(.)\1+/g, '$1');
}

export function jaroWinkler(a, b) {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const range = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aM = new Array(a.length).fill(false);
  const bM = new Array(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    const lo = Math.max(0, i - range);
    const hi = Math.min(b.length - 1, i + range);
    for (let j = lo; j <= hi; j++) {
      if (!bM[j] && a[i] === b[j]) {
        aM[i] = bM[j] = true;
        matches++;
        break;
      }
    }
  }
  if (!matches) return 0;
  let t = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aM[i]) continue;
    while (!bM[k]) k++;
    if (a[i] !== b[k]) t++;
    k++;
  }
  const jaro = (matches / a.length + matches / b.length + (matches - t / 2) / matches) / 3;
  let prefix = 0;
  while (prefix < 4 && a[prefix] && a[prefix] === b[prefix]) prefix++;
  return jaro + prefix * 0.1 * (1 - jaro);
}

/**
 * Looser skeleton for sounds speech recognisers and scripts confuse:
 * ch/sh/s (चर्मा for शर्मा), and voicing (Tamil script writes k/g, t/d, p/b with one letter).
 */
export function looseSkeleton(word) {
  return skeleton(word).replace(/c|j|z/g, 's').replace(/g/g, 'k').replace(/d/g, 't').replace(/b/g, 'p').replace(/(.)\1+/g, '$1');
}

function wordScore(a, b, { nickname = false } = {}) {
  if (a === b) return 1;
  // same consonant skeleton = same-sounding name ("sarma"/"sharma", "rekka"/"rekha")
  if (skeleton(a) === skeleton(b) && skeleton(a).length >= 2) return 0.93;
  // ch/sh or voicing confusions: alone it is only a weak match (read back); a nickname may confirm it
  if (looseSkeleton(a) === looseSkeleton(b) && looseSkeleton(a).length >= 2) return nickname ? 0.9 : 0.8;
  // different consonant skeletons are different names even when spelled alike ("rajesh" vs "ramesh"):
  // spelling similarity alone can never reach even a weak match
  return jaroWinkler(a, b) * 0.7;
}

/**
 * Score how well a spoken phrase matches a customer (0..1).
 * Uses the best alignment of spoken name tokens against the customer's name tokens.
 */
export function scoreName(spokenTokens, customer) {
  const target = nameTokens(customer.name);
  if (!target.length || !spokenTokens.length) return 0;
  // every target token should be matched by some spoken token
  let sum = 0;
  for (const t of target) {
    let best = 0;
    for (const s of spokenTokens) best = Math.max(best, wordScore(s, t));
    sum += best;
  }
  let score = sum / target.length;
  // spoken words that match nothing in the name (and nothing in the nickname) dilute the score a little
  const nick = nameTokens(customer.nickname || '');
  const extras = spokenTokens.filter(
    (s) => !target.some((t) => wordScore(s, t) >= WEAK_MATCH) && !nick.some((n) => wordScore(s, n, { nickname: true }) > 0.85)
  ).length;
  // extra spoken words that match nothing make it a different person ("Rahul ki mummy" is not "Rahul")
  score -= Math.min(0.3, extras * 0.1);
  return Math.max(0, Math.min(1, score));
}

/** How strongly the spoken words point at this customer's nickname (0..1). */
export function scoreNickname(spokenTokens, customer) {
  const nick = nameTokens(customer.nickname || '');
  if (!nick.length) return 0;
  let hits = 0;
  for (const n of nick) if (spokenTokens.some((s) => wordScore(s, n, { nickname: true }) > 0.85)) hits++;
  return hits / nick.length;
}

export const STRONG_MATCH = 0.86;
export const WEAK_MATCH = 0.74;

/**
 * Resolve a spoken name against the customer list.
 * Returns { status: 'match'|'ambiguous'|'none', customer?, candidates?, score }
 */
export function matchCustomer(spoken, customers) {
  const tokens = Array.isArray(spoken) ? spoken : nameTokens(spoken);
  if (!tokens.length) return { status: 'none', score: 0, candidates: [] };

  const scored = customers
    .map((c) => {
      const name = scoreName(tokens, c);
      const nick = scoreNickname(tokens, c);
      return { customer: c, name, nick, score: name + nick * 0.2 };
    })
    .sort((a, b) => b.score - a.score);
  const byName = scored.filter((s) => s.name >= WEAK_MATCH);

  if (!byName.length) {
    // only a nickname was said: "doodh wale 50 udhaar"
    const byNick = scored.filter((s) => s.nick >= 0.99);
    if (byNick.length === 1) {
      return { status: 'weak', customer: byNick[0].customer, score: 0.8, candidates: [byNick[0].customer] };
    }
    if (byNick.length > 1) return { status: 'ambiguous', candidates: byNick.map((s) => s.customer), score: 0.8 };
    return { status: 'none', score: 0, candidates: [] };
  }
  scored.length = 0;
  scored.push(...byName);

  const top = scored[0];
  const close = scored.filter((s) => top.name - s.name < 0.06);
  if (close.length > 1) {
    // Same-sounding names. A nickname mention ("doodh wale") decides it.
    const withNick = close.filter((s) => s.nick >= 0.5).sort((a, b) => b.nick - a.nick);
    if (withNick.length === 1 || (withNick.length > 1 && withNick[0].nick > withNick[1].nick)) {
      return { status: 'match', customer: withNick[0].customer, score: Math.min(1, withNick[0].name) };
    }
    return { status: 'ambiguous', candidates: close.map((s) => s.customer), score: top.name };
  }
  // a weak name match that the nickname also confirms is two independent signals agreeing
  if (top.name < STRONG_MATCH && top.nick >= 0.99) return { status: 'match', customer: top.customer, score: top.name };
  return {
    status: top.name >= STRONG_MATCH ? 'match' : 'weak',
    customer: top.customer,
    score: top.name,
    candidates: [top.customer],
  };
}

/** Pick among candidates from a follow-up answer: nickname, ordinal ("pehle wale") or name. */
export function chooseCandidate(answer, candidates) {
  const tokens = nameTokens(answer);
  const raw = tokenize(answer).map(loose);
  const ordinals = [
    ['pehle', 'pehla', 'pahla', 'pahle', 'first', 'modalu', 'modal', 'mudhal', 'ek', 'one', 'pratham'],
    ['dusre', 'dusra', 'dusri', 'second', 'eradane', 'erandavathu', 'irandavadhu', 'do', 'two'],
    ['tisre', 'tisra', 'third', 'mudane', 'tin', 'three'],
  ].map((l) => l.map(loose));
  for (let i = 0; i < Math.min(ordinals.length, candidates.length); i++) {
    if (raw.some((t) => ordinals[i].includes(t))) return candidates[i];
  }
  const byNick = candidates
    .map((c) => ({ c, s: scoreNickname(tokens, c) }))
    .sort((a, b) => b.s - a.s);
  if (byNick[0] && byNick[0].s >= 0.5 && (!byNick[1] || byNick[0].s > byNick[1].s)) return byNick[0].c;
  return null;
}

/** Make a display name from what was spoken: "verma ji" -> "Verma ji" */
export function displayName(spokenText) {
  const words = tokenize(spokenText);
  return words
    .map((w, i) => (HONORIFICS.has(loose(w)) && i > 0 ? w : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}
