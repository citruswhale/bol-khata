import { rupees } from '../lib/i18n.js';

// Prepared reminders. If an SMS gateway is configured they're already sent;
// otherwise each one is a single tap into the phone's SMS or WhatsApp app.
export default function RemindersSheet({ reminders, onClose }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Reminders">
        <div className="sheet-handle" />
        <h2>Reminders</h2>
        <ul className="reminders">
          {reminders.map((r) => (
            <li key={r.customerId}>
              <div className="rem-head">
                <strong>{r.name}{r.nickname ? ` · ${r.nickname}` : ''}</strong>
                <span className="credit">{rupees(r.balance)}</span>
              </div>
              <p className="rem-msg">{r.message}</p>
              <div className="rem-actions">
                {r.status === 'sent' ? (
                  <span className="badge ok">SMS sent ✓</span>
                ) : (
                  <>
                    {r.smsHref && <a className="btn ghost" href={r.smsHref}>SMS</a>}
                    <a className="btn ghost wa" href={r.whatsappHref} target="_blank" rel="noreferrer">WhatsApp</a>
                    <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(r.message)}>Copy</button>
                  </>
                )}
                <a className="btn ghost" href={r.link} target="_blank" rel="noreferrer">Pay page ↗</a>
              </div>
            </li>
          ))}
        </ul>
        {reminders.length === 0 && <p className="muted">Kisi ka baaki nahi hai.</p>}
      </div>
    </div>
  );
}
