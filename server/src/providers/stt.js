// Server-side speech-to-text via Sarvam AI (Indian languages + code-mixed speech).
//
// The browser's own recogniser (Web Speech API, hi-IN / kn-IN / ta-IN ...) is used
// first because it is free and needs no key. Sarvam is used when the browser has
// no recogniser (Firefox, some Android WebViews), for offline clips processed
// later, and whenever SARVAM_API_KEY is set and the client asks for it.

const SARVAM_URL = 'https://api.sarvam.ai/speech-to-text';

const LANG_CODES = { hi: 'hi-IN', kn: 'kn-IN', ta: 'ta-IN', te: 'te-IN', mr: 'mr-IN', bn: 'bn-IN', en: 'en-IN' };

export function sttConfigured() {
  return Boolean(process.env.SARVAM_API_KEY);
}

export async function transcribe({ audio, mime = 'audio/webm', lang = 'hi' }) {
  const key = process.env.SARVAM_API_KEY;
  if (!key) {
    const err = new Error('key not set: SARVAM_API_KEY');
    err.code = 'KEY_NOT_SET';
    throw err;
  }
  const form = new FormData();
  const ext = mime.includes('ogg') ? 'ogg' : mime.includes('wav') ? 'wav' : mime.includes('mp4') ? 'm4a' : 'webm';
  form.append('file', new Blob([audio], { type: mime }), `clip.${ext}`);
  form.append('model', process.env.SARVAM_STT_MODEL || 'saarika:v2.5');
  // "unknown" lets Sarvam detect the language, which suits code-mixed speech
  form.append('language_code', process.env.SARVAM_LANGUAGE_DETECT === '1' ? 'unknown' : LANG_CODES[lang] || 'unknown');

  const res = await fetch(SARVAM_URL, {
    method: 'POST',
    headers: { 'api-subscription-key': key },
    body: form,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Sarvam STT ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return { transcript: data.transcript || '', language: data.language_code || null, confidence: null };
}
