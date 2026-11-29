// Spoken confirmations via the phone's own text-to-speech (works offline, no key).

const VOICE_LANG = { hi: 'hi-IN', kn: 'kn-IN', ta: 'ta-IN', te: 'te-IN', mr: 'mr-IN', bn: 'bn-IN', en: 'en-IN' };

let voices = [];
function loadVoices() {
  try {
    voices = window.speechSynthesis?.getVoices() || [];
  } catch {
    voices = [];
  }
}
if (typeof window !== 'undefined' && window.speechSynthesis) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

function pickVoice(lang) {
  const tag = VOICE_LANG[lang] || 'hi-IN';
  const base = tag.slice(0, 2);
  return (
    voices.find((v) => v.lang === tag) ||
    voices.find((v) => v.lang?.replace('_', '-').startsWith(base)) ||
    (lang !== 'en' ? voices.find((v) => v.lang === 'hi-IN') : null) ||
    null
  );
}

export const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

/** Speak and resolve when finished (or after a safety timeout). */
export function speak(text, lang = 'hi', { rate = 1 } = {}) {
  if (!ttsSupported || !text) return Promise.resolve();
  return new Promise((resolve) => {
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = VOICE_LANG[lang] || 'hi-IN';
      const v = pickVoice(lang);
      if (v) u.voice = v;
      u.rate = rate;
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      // some Android builds never fire onend
      const timer = setTimeout(done, 1500 + text.length * 90);
      u.onend = done;
      u.onerror = done;
      window.speechSynthesis.speak(u);
    } catch {
      resolve();
    }
  });
}

export function stopSpeaking() {
  try {
    window.speechSynthesis?.cancel();
  } catch {}
}
