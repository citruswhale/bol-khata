import { useState } from 'react';
import { api } from '../lib/api.js';

export default function Settings({ meta, shop, onClose, onChanged }) {
  const [name, setName] = useState(shop.name || '');
  const [upi, setUpi] = useState(shop.upi_id || '');
  const [language, setLanguage] = useState(shop.language || 'hi');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    await api.updateShop({ name, upi_id: upi || null, language });
    setBusy(false);
    onChanged();
    onClose();
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Settings">
        <div className="sheet-handle" />
        <h2>Settings</h2>
        <label className="field"><span>Dukaan</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>UPI ID</span><input value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="dukaan@upi" /></label>
        <div className="field"><span>Bhasha / Language</span></div>
        <div className="chips">
          {meta.languages.map((l) => (
            <button key={l.code} className={`chip ${language === l.code ? 'on' : ''}`} onClick={() => setLanguage(l.code)}>
              {l.label}
            </button>
          ))}
        </div>
        <button className="btn primary" disabled={busy} onClick={save}>Save</button>

        <h3>Voice & services</h3>
        <ul className="providers">
          {Object.entries(meta.providers).map(([k, v]) => (
            <li key={k}>
              <span>{k}</span>
              <span className={/not set/.test(v) ? 'muted' : 'ok'}>{v}</span>
            </li>
          ))}
        </ul>
        <p className="muted small">
          Safety rules: read-back above ₹{meta.rules.confirmAbove.toLocaleString('en-IN')} or below {Math.round(meta.rules.minConfidence * 100)}% confidence ·
          undo/correct window {meta.rules.undoSeconds}s.
        </p>

        <h3>Demo</h3>
        <div className="cust-actions">
          <button className="btn ghost" onClick={async () => { await api.resetDemo(); onChanged(); onClose(); }}>Reset demo data</button>
          <button className="btn ghost" onClick={async () => { await api.freshShop(); location.reload(); }}>First-time setup</button>
        </div>
      </div>
    </div>
  );
}
