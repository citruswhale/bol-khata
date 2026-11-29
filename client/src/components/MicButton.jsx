import { useRef } from 'react';

// One big button. Two ways to use it:
//   hold  -> talks while pressed, stops on release (busy counter, phone in hand)
//   tap   -> starts; stops by itself after 1.5 s of silence (phone on the counter)
const HOLD_THRESHOLD_MS = 350;

export default function MicButton({ state, level, onStart, onStop, label, hint }) {
  const downAt = useRef(0);
  const startedHere = useRef(false);

  const down = (e) => {
    e.preventDefault();
    if (state === 'thinking') return;
    downAt.current = performance.now();
    if (state === 'listening') {
      startedHere.current = false;
      onStop('tap');
      return;
    }
    startedHere.current = true;
    onStart();
  };

  const up = (e) => {
    e.preventDefault();
    if (!startedHere.current) return;
    startedHere.current = false;
    if (performance.now() - downAt.current > HOLD_THRESHOLD_MS) onStop('release');
    // short press = tap mode: keep listening until silence
  };

  const ringScale = state === 'listening' ? 1 + Math.min(level, 1) * 0.55 : 1;

  return (
    <div className="mic-wrap">
      <div className="mic-ring" style={{ transform: `scale(${ringScale})` }} data-state={state} />
      <button
        type="button"
        className="mic"
        data-state={state}
        aria-label={label}
        onPointerDown={down}
        onPointerUp={up}
        onPointerLeave={(e) => state === 'listening' && startedHere.current && performance.now() - downAt.current > HOLD_THRESHOLD_MS && up(e)}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            state === 'listening' ? onStop('key') : onStart();
          }
        }}
      >
        {state === 'thinking' ? (
          <span className="spinner" aria-hidden />
        ) : (
          <svg viewBox="0 0 24 24" width="44" height="44" aria-hidden>
            <path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z" />
          </svg>
        )}
      </button>
      <div className="mic-label">{label}</div>
      {hint && <div className="mic-hint">{hint}</div>}
    </div>
  );
}
