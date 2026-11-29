import { useEffect, useRef, useState } from 'react';
import { createListener, micSupported } from '../lib/speech.js';
import { speak } from '../lib/tts.js';
import { api } from '../lib/api.js';

const PROMPTS = {
  welcome: 'नमस्ते! बोल खाता में आपका स्वागत है। आप किस भाषा में बात करेंगे? हिंदी, कन्नड़, तमिल, या इंग्लिश?',
  shop: {
    hi: 'आपकी दुकान का नाम क्या है?',
    en: "What is your shop's name?",
    kn: 'ನಿಮ್ಮ ಅಂಗಡಿಯ ಹೆಸರೇನು?',
    ta: 'உங்கள் கடையின் பெயர் என்ன?',
  },
};

const norm = (s) => s.toLowerCase().normalize('NFC');

function detectLanguage(transcript, languages) {
  const t = norm(transcript);
  for (const l of languages) if (l.words.some((w) => t.includes(norm(w)))) return l.code;
  return null;
}

// First-time setup, entirely by voice (tiles are there as a tap fallback).
export default function Onboarding({ languages, onDone }) {
  const [step, setStep] = useState('lang');
  const [lang, setLang] = useState(null);
  const [shopName, setShopName] = useState('');
  const [upi, setUpi] = useState('');
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [note, setNote] = useState('');
  const listener = useRef(null);
  const spoke = useRef(false);

  useEffect(() => {
    if (spoke.current) return;
    spoke.current = true;
    speak(PROMPTS.welcome, 'hi');
  }, []);

  const listen = async (speechLang, onText) => {
    if (!micSupported) {
      setNote('Is browser mein mic nahi mila — neeche se chuniye / likhiye.');
      return;
    }
    setHeard('');
    setListening(true);
    const l = createListener({
      lang: speechLang,
      mode: 'tap',
      onInterim: setHeard,
      onAutoStop: () => finish(),
    });
    listener.current = l;
    const finish = async () => {
      const r = await l.stop();
      setListening(false);
      setHeard(r.transcript);
      onText(r.transcript);
    };
    try {
      await l.start();
    } catch {
      setListening(false);
      setNote('Mic ki permission dijiye, ya neeche se chuniye.');
    }
  };

  const chooseLang = (code) => {
    setLang(code);
    setStep('shop');
    setHeard('');
    speak(PROMPTS.shop[code] || PROMPTS.shop.hi, code);
  };

  const finishSetup = async () => {
    const res = await api.setup({ name: shopName.trim(), language: lang, upi_id: upi.trim() || null });
    await speak(res.say, lang);
    onDone(res.shop);
  };

  return (
    <div className="onboard">
      <div className="brand big">Bol Khata<span>बोल खाता</span></div>

      {step === 'lang' && (
        <>
          <h1>Aap kis bhasha mein baat karenge?</h1>
          <p className="muted">Which language will you speak? Boliye — ya chuniye.</p>
          <button
            className={`btn mic-inline ${listening ? 'on' : ''}`}
            onClick={() =>
              listen('hi', (t) => {
                const code = detectLanguage(t, languages);
                if (code) chooseLang(code);
                else setNote('Samajh nahi aaya — neeche se chuniye.');
              })
            }
          >
            🎙 {listening ? 'Sun raha hoon…' : 'Boliye'}
          </button>
          {heard && <div className="heard">“{heard}”</div>}
          <div className="lang-grid">
            {languages.map((l) => (
              <button key={l.code} className="lang-tile" onClick={() => chooseLang(l.code)}>
                <strong>{l.label}</strong>
                <span>{l.english}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {step === 'shop' && (
        <>
          <h1>Dukaan ka naam?</h1>
          <p className="muted">Shop name — boliye, jaise “Gupta Kirana Store”.</p>
          <button
            className={`btn mic-inline ${listening ? 'on' : ''}`}
            onClick={() => listen(lang, (t) => t && setShopName(t.replace(/^(meri|hamari|my)\s+(dukaan|shop)\s+(ka naam\s+)?/i, '').trim()))}
          >
            🎙 {listening ? 'Sun raha hoon…' : 'Boliye'}
          </button>
          <input className="big-input" value={shopName} onChange={(e) => setShopName(e.target.value)} placeholder="Gupta Kirana Store" />
          <label className="field">
            <span>UPI ID (optional, reminders ke payment link ke liye)</span>
            <input value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="dukaan@upi" />
          </label>
          <button className="btn big yes" disabled={!shopName.trim()} onClick={finishSetup}>
            ✓ Shuru karein
          </button>
        </>
      )}
      {note && <div className="note">{note}</div>}
    </div>
  );
}
