import { useEffect, useState } from 'react';
import { rupees } from '../lib/i18n.js';

// The big confirmation card. Every voice action ends here: name, amount in big
// digits (orange = udhaar, green = jama), new balance, and a 10 s Undo.
export default function ResultCard({ result, t, onUndo, onAnswer, onOpenCustomer, onDismiss, onShowReminders }) {
  const [left, setLeft] = useState(result?.undo?.seconds || 0);

  useEffect(() => {
    if (!result?.undo) return;
    const until = Date.now() + result.undo.seconds * 1000;
    setLeft(result.undo.seconds);
    const id = setInterval(() => {
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) clearInterval(id);
    }, 200);
    return () => clearInterval(id);
  }, [result]);

  if (!result) return null;
  const card = result.card;
  const draft = result.draft;

  // ---- questions: confirm / choose customer / new customer ----
  if (result.key === 'confirm' && draft) {
    return (
      <div className={`card question ${draft.type}`} role="alertdialog" aria-live="assertive">
        <div className="card-kicker">
          {result.confirmReason === 'large_amount' ? 'Badi rakam — pakka?' : 'Sahi suna?'}
        </div>
        <div className="card-name">{draft.customerName}</div>
        <div className={`card-amount ${draft.type}`}>{rupees(draft.amount)}</div>
        <div className="card-sub">
          {draft.type === 'credit' ? t.credit : t.payment}
          {draft.item ? ` · ${draft.item}` : ''}
        </div>
        <div className="card-actions">
          <button className="btn big yes" onClick={() => onAnswer('haan')}>{t.yes}</button>
          <button className="btn big no" onClick={() => onAnswer('nahi')}>{t.no}</button>
        </div>
        <Heard result={result} t={t} />
      </div>
    );
  }
  if (result.key === 'which_customer' && result.options) {
    return (
      <div className="card question" role="alertdialog">
        <div className="card-kicker">Kaun se?</div>
        <div className="choices">
          {result.options.map((o) => (
            <button key={o.id} className="btn choice" onClick={() => onAnswer(o.nickname || o.name)}>
              <strong>{o.name}</strong>
              {o.nickname && <span>{o.nickname}</span>}
            </button>
          ))}
        </div>
        <Heard result={result} t={t} />
      </div>
    );
  }
  if (result.key === 'new_customer') {
    return (
      <div className="card question" role="alertdialog">
        <div className="card-kicker">Naya customer?</div>
        <div className="card-name">{result.newCustomer}</div>
        <div className="card-actions">
          <button className="btn big yes" onClick={() => onAnswer('haan')}>{t.yes}</button>
          <button className="btn big no" onClick={() => onAnswer('nahi')}>{t.no}</button>
        </div>
        <Heard result={result} t={t} />
      </div>
    );
  }

  // ---- results ----
  if (card && (card.kind === 'credit' || card.kind === 'payment')) {
    return (
      <div className={`card result ${card.kind}`} aria-live="polite">
        <button className="card-close" onClick={onDismiss} aria-label="close">×</button>
        <button className="card-name link" onClick={() => onOpenCustomer(card.customerId)}>{card.name}</button>
        <div className={`card-amount ${card.kind}`}>
          {card.kind === 'credit' ? '+' : '−'}
          {rupees(card.amount)}
        </div>
        <div className="card-sub">
          {card.kind === 'credit' ? t.credit : t.payment}
          {card.item ? ` · ${card.item}` : ''}
          {card.correctedFrom ? ` · ${rupees(card.correctedFrom)} → ${rupees(card.amount)}` : ''}
        </div>
        <div className="card-total">
          {t.balance}: <strong>{rupees(card.total)}</strong>
        </div>
        {result.entry?.status === 'pending' && <div className="badge pending">{t.pending}</div>}
        {result.undo && left > 0 && (
          <button className="btn undo" onClick={() => onUndo(result.undo.entryId)}>
            ↶ {t.undo} <span className="undo-count">{left}s</span>
            <span className="undo-bar" style={{ width: `${(left / result.undo.seconds) * 100}%` }} />
          </button>
        )}
        <Heard result={result} t={t} />
      </div>
    );
  }

  if (card && card.kind === 'balance') {
    return (
      <div className="card result balance" aria-live="polite">
        <button className="card-close" onClick={onDismiss} aria-label="close">×</button>
        <button className="card-name link" onClick={() => onOpenCustomer(card.customerId)}>{card.name}</button>
        <div className={`card-amount ${card.total > 0 ? 'credit' : 'payment'}`}>{rupees(Math.abs(card.total))}</div>
        <div className="card-sub">{card.total > 0 ? t.balance : card.total < 0 ? 'advance' : '✓'}</div>
        <Heard result={result} t={t} />
      </div>
    );
  }

  if (card && card.kind === 'summary') {
    return (
      <div className="card result summary" aria-live="polite">
        <button className="card-close" onClick={onDismiss} aria-label="close">×</button>
        <div className="card-kicker">Aaj ka hisaab</div>
        <div className="summary-grid">
          <div><span>{t.todayCredit}</span><strong className="credit">{rupees(card.credit)}</strong></div>
          <div><span>{t.todayCollected}</span><strong className="payment">{rupees(card.collected)}</strong></div>
        </div>
        {card.top?.length > 0 && (
          <ol className="top3">
            {card.top.map((c) => (
              <li key={c.label}><span>{c.label}</span><strong>{rupees(c.balance)}</strong></li>
            ))}
          </ol>
        )}
        <Heard result={result} t={t} />
      </div>
    );
  }

  if (card && card.kind === 'undone') {
    return (
      <div className="card result undone" aria-live="polite">
        <button className="card-close" onClick={onDismiss} aria-label="close">×</button>
        <div className="card-kicker">Hata diya</div>
        <div className="card-name">{card.name}</div>
        <div className="card-amount strike">{rupees(card.amount)}</div>
        <div className="card-total">{t.balance}: <strong>{rupees(card.total)}</strong></div>
        <Heard result={result} t={t} />
      </div>
    );
  }

  if (card && (card.kind === 'reminder' || card.kind === 'reminder_all')) {
    return (
      <div className="card result reminder" aria-live="polite">
        <button className="card-close" onClick={onDismiss} aria-label="close">×</button>
        <div className="card-kicker">Reminder</div>
        <div className="card-name">{card.kind === 'reminder' ? card.name : `${card.count} customers`}</div>
        <div className="card-amount credit">{rupees(card.total)}</div>
        <button className="btn primary" onClick={() => onShowReminders(result.reminders)}>
          SMS / WhatsApp →
        </button>
        <Heard result={result} t={t} />
      </div>
    );
  }

  // plain spoken message (not understood, cancelled, nothing to undo...)
  return (
    <div className="card message" aria-live="polite">
      <button className="card-close" onClick={onDismiss} aria-label="close">×</button>
      <div className="card-text">{result.show}</div>
      <Heard result={result} t={t} />
    </div>
  );
}

function Heard({ result, t }) {
  if (!result.heard) return null;
  return (
    <div className="heard">
      {t.heard}: “{result.heard}”
    </div>
  );
}
