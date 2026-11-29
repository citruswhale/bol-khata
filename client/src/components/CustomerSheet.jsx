import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { rupees, timeAgo } from '../lib/i18n.js';

// One customer's khata: balance, every entry with its original voice clip,
// pay QR, and a reminder button.
export default function CustomerSheet({ id, t, lang, onClose, onChanged, onShowReminders }) {
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState('');
  const [nickname, setNickname] = useState('');
  const [playing, setPlaying] = useState(null);
  const audio = useRef(null);

  const load = async () => {
    const d = await api.customer(id);
    setData(d);
    setPhone(d.customer.phone || '');
    setNickname(d.customer.nickname || '');
  };
  useEffect(() => {
    load();
    return () => audio.current?.pause();
  }, [id]);

  const play = (e) => {
    if (!e.audio_url) return;
    if (playing === e.id) {
      audio.current?.pause();
      setPlaying(null);
      return;
    }
    audio.current?.pause();
    audio.current = new Audio(e.audio_url);
    audio.current.onended = () => setPlaying(null);
    audio.current.play().catch(() => setPlaying(null));
    setPlaying(e.id);
  };

  const saveDetails = async () => {
    await api.updateCustomer(id, { phone: phone.replace(/\D/g, '').slice(-10) || null, nickname: nickname || null });
    setEditing(false);
    await load();
    onChanged();
  };

  const remind = async () => {
    const r = await api.remind({ customerId: id });
    onShowReminders(r.reminders, r);
    onChanged();
  };

  const confirmPending = async (entryId) => {
    await api.confirmEntry(entryId);
    await load();
    onChanged();
  };

  if (!data) {
    return (
      <div className="sheet-backdrop" onClick={onClose}>
        <div className="sheet" onClick={(e) => e.stopPropagation()}><div className="sheet-handle" /><p className="muted">…</p></div>
      </div>
    );
  }
  const c = data.customer;

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet customer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={c.name}>
        <div className="sheet-handle" />
        <div className="cust-head">
          <div>
            <h2>{c.name}</h2>
            {c.nickname && <div className="muted">{c.nickname}</div>}
          </div>
          <div className="cust-bal">
            <span className="muted">{t.balance}</span>
            <strong className={data.balance > 0 ? 'credit' : 'payment'}>{rupees(data.balance)}</strong>
          </div>
        </div>

        <div className="cust-actions">
          <button className="btn primary" onClick={remind} disabled={data.balance <= 0}>📩 {t.remind}</button>
          <a className="btn ghost" href={data.payLink} target="_blank" rel="noreferrer">Pay page ↗</a>
          <button className="btn ghost" onClick={() => setEditing((v) => !v)}>✎</button>
        </div>

        {editing && (
          <div className="edit-box">
            <label className="field"><span>Phone (SMS)</span><input inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98xxxxxxxx" /></label>
            <label className="field"><span>Pehchaan / nickname</span><input value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="gali wale" /></label>
            <button className="btn primary" onClick={saveDetails}>{t.save}</button>
          </div>
        )}

        {data.qr && (
          <details className="qr">
            <summary>UPI QR · {rupees(data.balance)}</summary>
            <img src={data.qr} alt="UPI QR" width="200" height="200" />
          </details>
        )}

        <ul className="ledger">
          {data.entries.map((e) => (
            <li key={e.id} className={e.type}>
              <div className="ledger-main">
                <div>
                  <div className="ledger-item">{e.item || (e.type === 'credit' ? t.credit : t.payment)}</div>
                  <div className="ledger-meta">
                    {timeAgo(e.created_at, lang)}
                    {e.original_amount ? ` · ${rupees(e.original_amount)} se badla` : ''}
                    {e.source === 'keypad' ? ' · keypad' : ''}
                  </div>
                </div>
                <div className={`ledger-amt ${e.type}`}>{e.type === 'credit' ? '+' : '−'}{rupees(e.amount)}</div>
              </div>
              {e.transcript && <div className="ledger-transcript">“{e.transcript}”</div>}
              <div className="ledger-row">
                {e.audio_url ? (
                  <button className={`play ${playing === e.id ? 'on' : ''}`} onClick={() => play(e)}>
                    {playing === e.id ? '■' : '▶'} {t.play}
                  </button>
                ) : (
                  <span className="muted small">{e.source === 'seed' ? 'demo entry' : t.noAudio}</span>
                )}
                {e.status === 'pending' && (
                  <button className="badge pending" onClick={() => confirmPending(e.id)}>pending · ✓ confirm</button>
                )}
              </div>
            </li>
          ))}
        </ul>

        {data.reminders.length > 0 && (
          <div className="muted small" style={{ marginTop: 12 }}>
            Last reminder: {timeAgo(data.reminders[0].created_at, lang)} ({data.reminders[0].status})
          </div>
        )}
      </div>
    </div>
  );
}
