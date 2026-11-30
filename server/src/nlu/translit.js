// Indic script -> rough Latin transliteration.
//
// Speech-to-text for hi-IN / kn-IN / ta-IN often returns native script
// ("शर्मा जी 240 उधार"). Our parser, keyword lists and customer names all work
// on a romanised, "loose" form, so every transcript is first folded into Latin.
//
// The Unicode blocks for Devanagari, Bengali, Gurmukhi, Gujarati, Oriya, Tamil,
// Telugu, Kannada and Malayalam share the same internal layout (ISCII heritage),
// so a single offset table covers all of them.

const BLOCKS = [
  { start: 0x0900, script: 'deva', schwaDeletion: true },
  { start: 0x0980, script: 'beng', schwaDeletion: true },
  { start: 0x0a00, script: 'guru', schwaDeletion: true },
  { start: 0x0a80, script: 'gujr', schwaDeletion: true },
  { start: 0x0b00, script: 'orya', schwaDeletion: false },
  { start: 0x0b80, script: 'taml', schwaDeletion: false },
  { start: 0x0c00, script: 'telu', schwaDeletion: false },
  { start: 0x0c80, script: 'knda', schwaDeletion: false },
  { start: 0x0d00, script: 'mlym', schwaDeletion: false },
];

const VOWELS = {
  0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ii', 0x09: 'u', 0x0a: 'uu', 0x0b: 'ri',
  0x0e: 'e', 0x0f: 'e', 0x10: 'ai', 0x11: 'o', 0x12: 'o', 0x13: 'o', 0x14: 'au',
};

const CONSONANTS = {
  0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'ng',
  0x1a: 'ch', 0x1b: 'chh', 0x1c: 'j', 0x1d: 'jh', 0x1e: 'ny',
  0x1f: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n',
  0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n', 0x29: 'n',
  0x2a: 'p', 0x2b: 'ph', 0x2c: 'b', 0x2d: 'bh', 0x2e: 'm',
  0x2f: 'y', 0x30: 'r', 0x31: 'r', 0x32: 'l', 0x33: 'l', 0x34: 'zh', 0x35: 'v',
  0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h',
  // Devanagari nukta pre-composed letters (क़ ख़ ग़ ज़ ड़ ढ़ फ़ य़)
  0x58: 'q', 0x59: 'kh', 0x5a: 'g', 0x5b: 'z', 0x5c: 'r', 0x5d: 'rh', 0x5e: 'f', 0x5f: 'y',
};

const MATRAS = {
  0x3e: 'aa', 0x3f: 'i', 0x40: 'ii', 0x41: 'u', 0x42: 'uu', 0x43: 'ri',
  0x46: 'e', 0x47: 'e', 0x48: 'ai', 0x4a: 'o', 0x4b: 'o', 0x4c: 'au',
  0x57: 'au', // Tamil/Malayalam au length mark
};

const TAMIL_OVERRIDES = { 0x1a: 's', 0x1f: 'd', 0x24: 'th' };

const VIRAMA = 0x4d;
const NUKTA = 0x3c;
const NASALS = { 0x01: 'n', 0x02: 'n', 0x03: 'h' };

function blockOf(cp) {
  for (const b of BLOCKS) {
    if (cp >= b.start && cp < b.start + 0x80) return b;
  }
  return null;
}

export function hasIndicScript(text) {
  for (const ch of text) {
    if (blockOf(ch.codePointAt(0))) return true;
  }
  return false;
}

/**
 * Transliterate a string that may contain any mix of Indic scripts and Latin.
 * Latin characters, digits and punctuation pass through untouched.
 *
 * Each word is built as a list of syllable units first, so that Hindi /
 * Bengali / Marathi schwa deletion can be applied the way people actually
 * pronounce: the inherent "a" is dropped at the end of a word and in the
 * middle when it sits between a vowel and a consonant+vowel
 * (उनचास = un-chaas, not una-chaas; सबको = sab-ko; अडीचशे = adich-she).
 */
export function transliterate(text) {
  if (!text) return '';
  let out = '';
  let units = []; // { c: consonant text, v: vowel text | null (virama) | 'INH' (inherent), tail: '' }
  let wordBlock = null;

  const last = () => units[units.length - 1];
  const endWord = () => {
    if (units.length) {
      if (wordBlock && wordBlock.schwaDeletion) applySchwaDeletion(units);
      out += units.map((u) => u.c + (u.v === 'INH' ? 'a' : u.v || '') + u.tail).join('');
    }
    units = [];
    wordBlock = null;
  };

  for (const ch of text) {
    const cp = ch.codePointAt(0);
    const block = blockOf(cp);
    if (!block) {
      endWord();
      out += ch;
      continue;
    }
    wordBlock = wordBlock || block;
    const off = cp - block.start;

    if (off >= 0x66 && off <= 0x6f) {
      units.push({ c: '', v: String(off - 0x66), tail: '', digit: true });
    } else if (CONSONANTS[off]) {
      // Tamil writes voiced and unvoiced stops with one letter; ட is usually "d", த "th", ச "s"
      const c = block.script === 'taml' && TAMIL_OVERRIDES[off] ? TAMIL_OVERRIDES[off] : CONSONANTS[off];
      units.push({ c, v: 'INH', tail: '' });
    } else if (MATRAS[off]) {
      if (last() && last().c) last().v = MATRAS[off];
      else units.push({ c: '', v: MATRAS[off], tail: '' });
    } else if (off === VIRAMA) {
      if (last()) last().v = null;
    } else if (off === NUKTA) {
      const u = last();
      if (u && u.c === 'j') u.c = 'z';
      else if (u && u.c === 'ph') u.c = 'f';
      else if (u && (u.c === 'd' || u.c === 'dh')) u.c = u.c === 'd' ? 'r' : 'rh';
    } else if (VOWELS[off]) {
      units.push({ c: '', v: VOWELS[off], tail: '' });
    } else if (NASALS[off]) {
      if (last()) last().tail += NASALS[off];
      else units.push({ c: '', v: '', tail: NASALS[off] });
    } else if (off === 0x64 || off === 0x65) {
      endWord();
      out += ' ';
    }
    // anything else (accents, rare signs) is dropped
  }
  endWord();
  return out;
}

const hasVowel = (u) => u && !u.digit && u.v !== null && u.v !== '' && !u.dropped;

function applySchwaDeletion(units) {
  for (let i = units.length - 1; i >= 0; i--) {
    const u = units[i];
    if (u.v !== 'INH' || u.tail) continue;
    const isLast = i === units.length - 1;
    const prev = units[i - 1];
    const next = units[i + 1];
    if (isLast || (i > 0 && hasVowel(prev) && next && next.c && hasVowel(next))) {
      u.v = '';
      u.dropped = true;
    }
  }
}

/**
 * "Loose" phonetic form used for every comparison in the parser:
 * lower-case, long vowels collapsed, common spelling variants folded together.
 * Both dictionary keys and transcripts go through this, so "chaalees",
 * "chalis" and "चालीस" all become "chalis".
 */
export function loose(word) {
  return word
    .toLowerCase()
    .replace(/aa+/g, 'a')
    .replace(/ee+|ii+/g, 'i')
    .replace(/oo+|uu+/g, 'u')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/ph/g, 'f')
    .replace(/q/g, 'k')
    .replace(/(th|dh|ch|sh)\1+/g, '$1')
    .replace(/([bcdfgjklmnprstvy])\1+/g, '$1');
}

/** Transliterate, lower-case, strip punctuation and split into tokens. */
export function tokenize(text) {
  const latin = transliterate(String(text || ''))
    .replace(/₹\s*/g, ' rs ')
    .replace(/(\d),(?=\d)/g, '$1') // 1,240 / 1,50,000 -> 1240 / 150000
    .replace(/([a-z\u0900-\u0dff])\.(?=\d)/gi, '$1 ') // Rs.240 -> Rs 240
    .replace(/(\d)\s*(k)\b/gi, '$1 hazar') // 2k -> 2 hazar
    .replace(/(\d+)([a-z]+)/gi, '$1 $2') // 240rs -> 240 rs
    .replace(/([a-z]+)(\d+)/gi, '$1 $2')
    .toLowerCase();
  return latin
    .split(/[^a-z0-9.]+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ''))
    .filter(Boolean);
}
