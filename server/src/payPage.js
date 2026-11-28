// The page a customer lands on from a reminder SMS / WhatsApp message.
// Deliberately tiny and dependency-free: it has to open fast on a ₹6,000 phone on 2G.

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function renderPayPage({ shop, customer, balance, entries, upiLink, qr, formatINR }) {
  const shopName = shop.name || 'Kirana Store';
  const fmtDate = (d) =>
    new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  const rows = entries
    .map(
      (e) => `<tr><td>${fmtDate(e.created_at)}</td><td>${esc(e.item || (e.type === 'credit' ? 'Udhaar' : 'Jama'))}</td>
      <td class="${e.type}">${e.type === 'credit' ? '+' : '−'}₹${formatINR(e.amount)}</td></tr>`
    )
    .join('');
  const spoken = balance > 0
    ? `Namaste ${customer.name}. ${shopName} mein aapka ${balance} rupaye baaki hai.`
    : `Namaste ${customer.name}. ${shopName} mein aapka koi baaki nahi hai. Dhanyavaad.`;

  return `<!doctype html>
<html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(shopName)} · Hisaab</title>
<style>
  :root{--ink:#1f1a14;--muted:#6b6257;--bg:#fbf6ee;--card:#fff;--credit:#d9480f;--pay:#2b8a3e;--line:#eadfce}
  @media (prefers-color-scheme:dark){:root{--ink:#f4ede3;--muted:#b3a899;--bg:#17130f;--card:#221c16;--line:#3a3027}}
  *{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Noto Sans",sans-serif;background:var(--bg);color:var(--ink)}
  main{max-width:420px;margin:0 auto;padding:20px 16px 40px}
  .card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:20px;margin-bottom:14px}
  h1{font-size:18px;margin:0 0 4px}.muted{color:var(--muted);font-size:14px}
  .amt{font-size:44px;font-weight:800;color:var(--credit);margin:10px 0 2px;letter-spacing:-1px}
  .zero{color:var(--pay)}
  .btn{display:block;text-align:center;text-decoration:none;font-weight:700;font-size:18px;padding:16px;border-radius:14px;margin-top:12px;border:0;width:100%;cursor:pointer}
  .primary{background:var(--pay);color:#fff}.ghost{background:transparent;border:1.5px solid var(--line);color:var(--ink)}
  img{display:block;margin:12px auto;border-radius:12px;background:#fff;padding:6px}
  table{width:100%;border-collapse:collapse;font-size:14px}td{padding:8px 0;border-bottom:1px solid var(--line)}
  td:last-child{text-align:right;font-weight:600}.credit{color:var(--credit)}.payment{color:var(--pay)}
</style></head><body><main>
  <div class="card">
    <h1>${esc(shopName)}</h1>
    <div class="muted">${esc(customer.name)} ka hisaab</div>
    <div class="amt ${balance > 0 ? '' : 'zero'}">₹${formatINR(Math.max(balance, 0))}</div>
    <div class="muted">${balance > 0 ? 'baaki hai · due' : 'koi baaki nahi · nothing due'}</div>
    ${upiLink && balance > 0 ? `<a class="btn primary" href="${esc(upiLink)}">UPI se pay karein · Pay ₹${formatINR(balance)}</a>` : ''}
    ${qr ? `<img src="${qr}" width="220" height="220" alt="UPI QR code for ₹${formatINR(balance)}">
    <div class="muted" style="text-align:center">GPay · PhonePe · Paytm se scan karein</div>` : ''}
    <button class="btn ghost" onclick="speak()">🔊 Suniye · Listen</button>
  </div>
  <div class="card">
    <div class="muted" style="margin-bottom:6px">Pichli entries · Recent entries</div>
    <table>${rows || '<tr><td>Koi entry nahi</td></tr>'}</table>
    <p class="muted" style="font-size:12px;margin-bottom:0">Kisi entry par sawaal ho to dukaan par poochiye: har entry ki asli awaaz recording save hai.</p>
  </div>
</main>
<script>
function speak(){try{var u=new SpeechSynthesisUtterance(${JSON.stringify(spoken)});u.lang='hi-IN';speechSynthesis.cancel();speechSynthesis.speak(u);}catch(e){}}
</script></body></html>`;
}
