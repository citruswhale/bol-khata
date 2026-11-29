import { useMemo, useState } from 'react';
import { rupees } from '../lib/i18n.js';

// After two failed voice attempts: what was heard, as editable fields,
// with a big number keypad. Nothing here needs reading skills beyond digits.
export default function FallbackSheet({ draft, customers, t, onSave, onClose }) {
  const [type, setType] = useState(draft.type || 'credit');
  const [name, setName] = useState(draft.customerText || '');
  const [customerId, setCustomerId] = useState(draft.customerId || null);
  const [amount, setAmount] = useState(draft.amount ? String(draft.amount) : '');
  const [item, setItem] = useState(draft.item || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const suggestions = useMemo(() => {
    const q = name.trim().toLowerCase();
    return customers
      .filter((c) => !q || `${c.name} ${c.nickname || ''}`.toLowerCase().includes(q.split(' ')[0]))
      .slice(0, 6);
  }, [name, customers]);

  const press = (k) => {
    setError('');
    if (k === '⌫') return setAmount((a) => a.slice(0, -1));
    if (k === 'C') return setAmount('');
    setAmount((a) => (a + k).replace(/^0+/, '').slice(0, 7));
  };

  const save = async () => {
    if (!amount || Number(amount) <= 0) return setError('Rakam daaliye');
    if (!customerId && !name.trim()) return setError('Naam chuniye');
    setSaving(true);
    try {
      await onSave({ type, amount: Number(amount), customerId, customerName: customerId ? undefined : name, item, transcript: draft.transcript, audioId: draft.audioId });
    } catch (e) {
      setError(e.data?.error === 'ambiguous' ? 'Do customer is naam ke — list se chuniye' : e.message);
      setSaving(false);
    }
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet fallback" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Fill entry">
        <div className="sheet-handle" />
        {draft.transcript && <div className="heard">{t.heard}: “{draft.transcript}”</div>}

        <div className="seg">
          <button className={type === 'credit' ? 'on credit' : ''} onClick={() => setType('credit')}>{t.credit}</button>
          <button className={type === 'payment' ? 'on payment' : ''} onClick={() => setType('payment')}>{t.payment}</button>
        </div>

        <label className="field">
          <span>Naam</span>
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setCustomerId(null);
            }}
            placeholder="Sharma ji"
          />
        </label>
        <div className="chips">
          {suggestions.map((c) => (
            <button
              key={c.id}
              className={`chip ${customerId === c.id ? 'on' : ''}`}
              onClick={() => {
                setCustomerId(c.id);
                setName(c.name);
              }}
            >
              {c.name}
              {c.nickname ? ` · ${c.nickname}` : ''}
            </button>
          ))}
        </div>

        <label className="field">
          <span>Saman (optional)</span>
          <input value={item} onChange={(e) => setItem(e.target.value)} placeholder="2 kg atta" />
        </label>

        <div className={`keypad-display ${type}`}>{amount ? rupees(Number(amount)) : '₹ —'}</div>
        <div className="keypad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => (
            <button key={k} onClick={() => press(k)} className={k.length > 1 || k === 'C' ? 'muted' : ''}>
              {k}
            </button>
          ))}
          <button onClick={() => press('00')} className="wide">00</button>
        </div>
        {error && <div className="error">{error}</div>}
        <div className="card-actions">
          <button className="btn big yes" disabled={saving} onClick={save}>{t.save}</button>
          <button className="btn big no" onClick={onClose}>{t.cancel}</button>
        </div>
      </div>
    </div>
  );
}
