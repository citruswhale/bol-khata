import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './lib/api.js';
import { createListener, blobToBase64, browserSpeechSupported, micSupported } from './lib/speech.js';
import { speak, stopSpeaking } from './lib/tts.js';
import { enqueue, listQueue, removeQueued, updateQueued } from './lib/offline.js';
import { labels, examplesFor, rupees, timeAgo } from './lib/i18n.js';
import MicButton from './components/MicButton.jsx';
import ResultCard from './components/ResultCard.jsx';
import FallbackSheet from './components/FallbackSheet.jsx';
import CustomerSheet from './components/CustomerSheet.jsx';
import RemindersSheet from './components/RemindersSheet.jsx';
import Onboarding from './components/Onboarding.jsx';
import Settings from './components/Settings.jsx';

const OFFLINE_MSG = {
  hi: { say: 'नेट नहीं है। आवाज़ सेव कर ली, नेट आते ही जोड़ देंगे।', show: 'Net nahi hai. Awaaz save kar li — net aate hi jod denge.' },
  en: { say: "No internet. I've kept the recording and will add it when you're back online.", show: "No internet. Recording kept — will add it when you're back online." },
};

export default function App() {
  const [meta, setMeta] = useState(null);
  const [home, setHome] = useState(null);
  const [mic, setMic] = useState('idle'); // idle | listening | thinking | speaking
  const [level, setLevel] = useState(0);
  const [interim, setInterim] = useState('');
  const [result, setResult] = useState(null);
  const [fallback, setFallback] = useState(null);
  const [openCustomer, setOpenCustomer] = useState(null);
  const [reminders, setReminders] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [queue, setQueue] = useState([]);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [typed, setTyped] = useState('');
  const [showExamples, setShowExamples] = useState(true);
  const [error, setError] = useState('');
  const listener = useRef(null);
  const busy = useRef(false);
  const startRef = useRef(() => {});

  const shop = home?.shop || meta?.shop;
  const lang = shop?.language || 'hi';
  const t = labels(lang);

  const refresh = useCallback(async () => {
    try {
      setHome(await api.home());
      setQueue(await listQueue());
    } catch {
      /* offline: keep last data */
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setMeta(await api.meta());
        await refresh();
      } catch (e) {
        setError('Server se connect nahi ho paya. ' + e.message);
      }
    })();
  }, [refresh]);

  // ------------------------------------------------------------ offline sync
  const flushQueue = useCallback(async () => {
    const items = await listQueue();
    for (const q of items.filter((x) => x.status === 'queued')) {
      try {
        const res = await api.turn({
          sessionId: `offline-${q.id}`,
          transcript: q.transcript,
          audio: q.audio,
          mime: q.mime,
          lang: q.lang,
          offline: true,
          recordedAt: q.recordedAt,
        });
        if (res.entry) await removeQueued(q.id);
        else {
          await updateQueued(q.id, { status: 'review', heard: res.heard, audioId: res.audioId, reason: res.show });
          api.turn({ sessionId: `offline-${q.id}`, transcript: 'cancel' }).catch(() => {});
        }
      } catch {
        break; // still offline
      }
    }
    await refresh();
  }, [refresh]);

  useEffect(() => {
    const on = () => {
      setOnline(true);
      flushQueue();
    };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    if (navigator.onLine) flushQueue();
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, [flushQueue]);

  // ------------------------------------------------------------ voice turn
  const handleResponse = useCallback(
    async (res, { fromVoice }) => {
      setResult(res);
      if (res.needsFallback) setFallback(res.needsFallback);
      if (res.changed || res.createdCustomer) refresh();
      setMic('speaking');
      await speak(res.say, lang);
      setMic('idle');
      // the product asked a question: keep the mic open for the answer ("haan", "doodh wale", "420")
      if (fromVoice && res.keepListening && !res.needsFallback) startRef.current();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang, refresh]
  );

  const stopListening = useCallback(async () => {
    const l = listener.current;
    if (!l || busy.current) return;
    busy.current = true;
    listener.current = null;
    setMic('thinking');
    setLevel(0);
    try {
      const r = await l.stop();
      const audio = r.audio ? await blobToBase64(r.audio) : null;

      if (r.offline) {
        await enqueue({ transcript: r.transcript, audio, mime: r.mime, lang, recordedAt: new Date().toISOString() });
        setQueue(await listQueue());
        const m = OFFLINE_MSG[lang] || OFFLINE_MSG.hi;
        setResult({ key: 'offline', ...m, heard: r.transcript });
        setMic('speaking');
        await speak(m.say, lang);
        setMic('idle');
        return;
      }

      let res;
      try {
        res = await api.turn({
          transcript: r.transcript,
          confidence: r.confidence,
          audio,
          mime: r.mime,
          durationMs: r.durationMs,
          lang,
          signal: { speechDetected: r.speechDetected, noisy: r.noisy, recognitionError: r.recognitionError },
          browserSpeechUnavailable: !browserSpeechSupported,
        });
      } catch (err) {
        if (!err.status) {
          // network failed mid-request: keep the clip
          await enqueue({ transcript: r.transcript, audio, mime: r.mime, lang, recordedAt: new Date().toISOString() });
          setQueue(await listQueue());
          const m = OFFLINE_MSG[lang] || OFFLINE_MSG.hi;
          setResult({ key: 'offline', ...m, heard: r.transcript });
          setMic('idle');
          speak(m.say, lang);
          return;
        }
        throw err;
      }
      setInterim('');
      await handleResponse(res, { fromVoice: true });
    } catch (e) {
      setError(e.message);
      setMic('idle');
    } finally {
      busy.current = false;
    }
  }, [lang, handleResponse]);

  const startListening = useCallback(async () => {
    if (listener.current || !micSupported) {
      if (!micSupported) setError('Is browser mein mic support nahi hai — neeche likh kar try karein.');
      return;
    }
    stopSpeaking();
    setError('');
    setInterim('');
    const l = createListener({
      lang,
      mode: 'tap',
      onLevel: setLevel,
      onInterim: setInterim,
      onAutoStop: () => stopListening(),
    });
    listener.current = l;
    setMic('listening');
    try {
      await l.start();
    } catch (e) {
      listener.current = null;
      setMic('idle');
      setError('Mic ki permission dijiye (browser address bar mein 🔒 → Microphone → Allow).');
    }
  }, [lang, stopListening]);

  startRef.current = startListening;

  const sendText = useCallback(
    async (text) => {
      if (!text.trim()) return;
      stopSpeaking();
      setMic('thinking');
      setInterim(text);
      try {
        const res = await api.turn({ transcript: text, lang });
        setInterim('');
        await handleResponse(res, { fromVoice: false });
      } catch (e) {
        setError(e.message);
        setMic('idle');
      }
    },
    [lang, handleResponse]
  );

  const undo = async (entryId) => {
    const res = await api.undo(entryId);
    await handleResponse(res, { fromVoice: false });
  };

  const saveFallback = async (body) => {
    const res = await api.addEntry({ ...body, lang });
    setFallback(null);
    await handleResponse(res, { fromVoice: false });
  };

  // ------------------------------------------------------------ render
  if (error && !meta) return <div className="boot-error">{error}</div>;
  if (!meta || !home) return <div className="boot">Bol Khata…</div>;
  if (!shop?.setup_done) {
    return (
      <Onboarding
        languages={meta.languages}
        onDone={async () => {
          setMeta(await api.meta());
          await refresh();
        }}
      />
    );
  }

  const today = home.today;
  const pendingReview = queue.filter((q) => q.status === 'review');
  const queued = queue.filter((q) => q.status === 'queued');
  const maxDay = Math.max(1, ...home.week.map((d) => Math.max(d.credit, d.collected)));
  const micLabel = { idle: t.tapToTalk, listening: t.listening, thinking: t.thinking, speaking: t.speaking }[mic];

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          Bol Khata<span>{shop.name}</span>
        </div>
        <div className="top-right">
          {!online && <span className="badge offline">{t.offline}</span>}
          <button className="icon-btn" onClick={() => setShowSettings(true)} aria-label={t.settings}>⚙</button>
        </div>
      </header>

      <section className="today" aria-label="today">
        <div className="stat"><span>{t.todayCredit}</span><strong className="credit">{rupees(today.credit)}</strong></div>
        <div className="stat"><span>{t.todayCollected}</span><strong className="payment">{rupees(today.collected)}</strong></div>
        <div className="stat"><span>{t.outstanding}</span><strong>{rupees(today.outstanding)}</strong></div>
      </section>

      <section className="stage">
        {(queued.length > 0 || pendingReview.length > 0) && (
          <div className="queue-banner">
            {queued.length > 0 && <div>⏳ {queued.length} awaaz entries · {t.pendingQueue}</div>}
            {pendingReview.map((q) => (
              <button
                key={q.id}
                className="queue-item"
                onClick={async () => {
                  setFallback({ transcript: q.heard || q.transcript || '', type: 'credit', audioId: q.audioId });
                  await removeQueued(q.id);
                  setQueue(await listQueue());
                }}
              >
                ⚠ “{q.heard || q.transcript || 'awaaz'}”: check karein →
              </button>
            ))}
          </div>
        )}

        <div className="result-slot">
          {result ? (
            <ResultCard
              result={result}
              t={t}
              onUndo={undo}
              onAnswer={sendText}
              onOpenCustomer={(id) => setOpenCustomer(id)}
              onDismiss={() => {
                setResult(null);
                api.cancelTurn().catch(() => {});
              }}
              onShowReminders={setReminders}
            />
          ) : (
            <div className="idle-hint">
              <div className="idle-quote">“Sharma ji, do kilo atta, 240 udhaar”</div>
              <div className="muted">{t.holdHint}</div>
            </div>
          )}
        </div>

        <div className={`interim ${interim ? 'show' : ''}`} aria-live="polite">{interim || ' '}</div>

        <MicButton
          state={mic}
          level={level}
          onStart={startListening}
          onStop={stopListening}
          label={micLabel}
        />
        {error && <div className="error center">{error}</div>}

        <div className="try">
          <button className="try-toggle" onClick={() => setShowExamples((v) => !v)}>
            {t.trySaying} {showExamples ? '▾' : '▸'}
          </button>
          {showExamples && (
            <div className="chips scroll">
              {examplesFor(lang).map((ex) => (
                <button key={ex} className="chip" onClick={() => sendText(ex)} disabled={mic !== 'idle'}>
                  {ex}
                </button>
              ))}
            </div>
          )}
          <form
            className="type-box"
            onSubmit={(e) => {
              e.preventDefault();
              sendText(typed);
              setTyped('');
            }}
          >
            <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t.typeInstead + '…'} aria-label={t.typeInstead} />
            <button className="btn ghost" disabled={!typed.trim()}>→</button>
          </form>
        </div>
      </section>

      <section className="list">
        <div className="list-head">
          <h2>{t.customers} <span className="muted small">· {t.sortedByBalance}</span></h2>
          <button className="btn ghost small" onClick={async () => {
            const r = await api.remind({ all: true });
            setReminders(r.reminders);
            speak(r.say, lang);
            refresh();
          }}>📩 {t.remindAll}</button>
        </div>
        <ul className="customers">
          {home.customers.map((c) => (
            <li key={c.id}>
              <button onClick={() => setOpenCustomer(c.id)}>
                <div className="avatar" aria-hidden>{c.name.slice(0, 1)}</div>
                <div className="cust-text">
                  <div className="cust-name">
                    {c.name}
                    {c.nickname && <span className="nick"> · {c.nickname}</span>}
                  </div>
                  <div className="muted small">
                    {c.last_entry_at ? timeAgo(c.last_entry_at, lang) : 'no entries'}
                    {c.pending_count > 0 ? ` · ${c.pending_count} ${t.pending}` : ''}
                    {c.last_reminded_at ? ' · 📩' : ''}
                  </div>
                </div>
                <div className={`cust-amt ${c.balance > 0 ? 'credit' : c.balance < 0 ? 'payment' : 'zero'}`}>{rupees(c.balance)}</div>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="week" aria-label={t.week}>
        <h2>{t.week}</h2>
        <div className="bars">
          {home.week.map((d) => (
            <div key={d.day} className="bar-col" title={`${d.day}: +${d.credit} / −${d.collected}`}>
              <div className="bar-pair">
                <div className="bar credit" style={{ height: `${(d.credit / maxDay) * 100}%` }} />
                <div className="bar payment" style={{ height: `${(d.collected / maxDay) * 100}%` }} />
              </div>
              <span>{new Date(d.day + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'narrow' })}</span>
            </div>
          ))}
        </div>
        <div className="legend"><span className="dot credit" /> {t.credit} <span className="dot payment" /> {t.payment}</div>
      </section>

      <footer className="foot muted small">
        Voice-first udhaar khata · har entry ki awaaz save hoti hai · {meta.providers.database}
      </footer>

      {fallback && (
        <FallbackSheet draft={fallback} customers={home.customers} t={t} onSave={saveFallback} onClose={() => setFallback(null)} />
      )}
      {openCustomer && (
        <CustomerSheet
          id={openCustomer}
          t={t}
          lang={lang}
          onClose={() => setOpenCustomer(null)}
          onChanged={refresh}
          onShowReminders={(list, r) => {
            setReminders(list);
            if (r?.say) speak(r.say, lang);
          }}
        />
      )}
      {reminders && <RemindersSheet reminders={reminders} onClose={() => setReminders(null)} />}
      {showSettings && <Settings meta={meta} shop={shop} onClose={() => setShowSettings(false)} onChanged={async () => { setMeta(await api.meta()); refresh(); }} />}
    </div>
  );
}
