// Microphone capture for one utterance.
//
// Runs three things on the same mic stream:
//   1. MediaRecorder   -> the audio clip saved with the entry (dispute proof)
//   2. Web Speech API  -> live transcript in hi-IN / kn-IN / ta-IN ... (free, no key)
//   3. an AnalyserNode -> level meter, voice-activity detection, noise estimate
//
// Tap mode stops by itself after 1.5 s of silence once speech has started.
// Hold mode stops when the finger lifts. Nothing is processed unless the mic
// is active, so customer chatter between presses is never heard.

const SpeechRecognition = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);

export const browserSpeechSupported = Boolean(SpeechRecognition);
export const micSupported = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

const SPEECH_LANG = { hi: 'hi-IN', kn: 'kn-IN', ta: 'ta-IN', te: 'te-IN', mr: 'mr-IN', bn: 'bn-IN', en: 'en-IN' };

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return '';
}

export function createListener({
  lang = 'hi',
  mode = 'tap',
  silenceMs = 1500,
  noSpeechTimeoutMs = 7000,
  maxMs = 20000,
  onLevel = () => {},
  onInterim = () => {},
  onAutoStop = () => {},
}) {
  let stream;
  let recorder;
  let chunks = [];
  let audioCtx;
  let analyser;
  let raf;
  let recognition;
  let recognitionError = null;
  let finalText = '';
  let interimText = '';
  let confidenceSum = 0;
  let confidenceN = 0;
  let startedAt = 0;
  let lastVoiceAt = 0;
  let speechStarted = false;
  let noiseFloor = 0.01;
  let levelSum = 0;
  let levelN = 0;
  let peak = 0;
  let stopping = null;
  let recognitionEnded = Promise.resolve();
  let resolveRecognitionEnd = () => {};

  const stopTimers = [];

  async function start() {
    startedAt = performance.now();
    lastVoiceAt = startedAt;
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });

    const mime = pickMime();
    if (mime !== null) {
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.start(250);
    }

    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const src = audioCtx.createMediaStreamSource(stream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    src.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);

    const tick = () => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      const t = performance.now();
      // first 300 ms calibrate the room's noise floor
      if (t - startedAt < 300) noiseFloor = Math.max(noiseFloor * 0.6 + rms * 0.4, 0.004);
      const voiced = rms > Math.max(noiseFloor * 2.2, 0.02);
      if (voiced) {
        lastVoiceAt = t;
        if (t - startedAt > 150) speechStarted = true;
      }
      levelSum += rms;
      levelN++;
      peak = Math.max(peak, rms);
      onLevel(Math.min(1, rms / 0.25));

      if (mode === 'tap' && !stopping) {
        if (speechStarted && t - lastVoiceAt > silenceMs) return autoStop('silence');
        if (!speechStarted && t - startedAt > noSpeechTimeoutMs) return autoStop('no_speech');
      }
      if (!stopping && t - startedAt > maxMs) return autoStop('max');
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    if (SpeechRecognition) {
      try {
        recognition = new SpeechRecognition();
        recognition.lang = SPEECH_LANG[lang] || 'hi-IN';
        recognition.interimResults = true;
        recognition.continuous = true;
        recognition.maxAlternatives = 1;
        recognitionEnded = new Promise((r) => (resolveRecognitionEnd = r));
        recognition.onresult = (ev) => {
          interimText = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const r = ev.results[i];
            if (r.isFinal) {
              finalText += (finalText ? ' ' : '') + r[0].transcript.trim();
              if (r[0].confidence > 0) {
                confidenceSum += r[0].confidence;
                confidenceN++;
              }
            } else {
              interimText += r[0].transcript;
            }
          }
          lastVoiceAt = performance.now();
          speechStarted = true;
          onInterim((finalText + ' ' + interimText).trim());
        };
        recognition.onerror = (e) => {
          recognitionError = e.error; // 'network' => offline, 'not-allowed', 'no-speech', 'audio-capture'
        };
        recognition.onend = () => resolveRecognitionEnd();
        recognition.start();
      } catch (err) {
        recognitionError = err.message;
        resolveRecognitionEnd();
      }
    }
  }

  function autoStop(reason) {
    onAutoStop(reason);
  }

  async function stop() {
    if (stopping) return stopping;
    stopping = (async () => {
      cancelAnimationFrame(raf);
      stopTimers.forEach(clearTimeout);
      if (recognition) {
        try {
          recognition.stop();
        } catch {}
        // final results can arrive after stop(); wait briefly for them
        await Promise.race([recognitionEnded, new Promise((r) => setTimeout(r, 1500))]);
      }
      let blob = null;
      if (recorder && recorder.state !== 'inactive') {
        await new Promise((r) => {
          recorder.onstop = r;
          recorder.stop();
        });
        blob = chunks.length ? new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }) : null;
      }
      stream?.getTracks().forEach((t) => t.stop());
      audioCtx?.close().catch(() => {});
      const transcript = (finalText || interimText).trim();
      return {
        transcript,
        confidence: confidenceN ? confidenceSum / confidenceN : null,
        audio: blob,
        mime: blob?.type || null,
        durationMs: Math.round(performance.now() - startedAt),
        speechDetected: speechStarted,
        noisy: noiseFloor > 0.05,
        avgLevel: levelN ? levelSum / levelN : 0,
        peakLevel: peak,
        recognitionError,
        offline: recognitionError === 'network' || (typeof navigator !== 'undefined' && navigator.onLine === false),
      };
    })();
    return stopping;
  }

  function abort() {
    cancelAnimationFrame(raf);
    try {
      recognition?.abort();
    } catch {}
    try {
      if (recorder && recorder.state !== 'inactive') recorder.stop();
    } catch {}
    stream?.getTracks().forEach((t) => t.stop());
    audioCtx?.close().catch(() => {});
  }

  return { start, stop, abort };
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}
