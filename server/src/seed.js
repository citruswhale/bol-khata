// Demo data: one shop, five regular customers and a week of entries, so the
// home screen, daily summary and reminders all work the moment the app starts.
// Two customers are deliberately both "Sharma ji" to show nickname-based
// disambiguation ("gali wale ya doodh wale?").

const CUSTOMERS = [
  { key: 'sg', name: 'Sharma ji', nickname: 'gali wale', phone: '9000000101' },
  { key: 'sd', name: 'Sharma ji', nickname: 'doodh wale', phone: '9000000102' },
  { key: 'rk', name: 'Rekha didi', nickname: 'school ke paas', phone: '9000000103' },
  { key: 'ra', name: 'Ramesh anna', nickname: 'auto wale', phone: '9000000104' },
  { key: 'ib', name: 'Imran bhai', nickname: 'garage wale', phone: '9000000105' },
];

// [daysAgo, hourIST, customer, type, amount, item, transcript]
const ENTRIES = [
  [6, 9, 'sg', 'credit', 320, '5 kg atta', 'Sharma ji gali wale, paanch kilo atta, teen sau bees udhaar'],
  [6, 11, 'ib', 'credit', 900, 'ration', 'Imran bhai mahine ka ration, nau sau likh do'],
  [6, 18, 'rk', 'credit', 600, '1 L oil, 5 kg chawal', 'Rekha didi ek litre tel aur paanch kilo chawal, chheh sau'],
  [6, 19, 'sd', 'credit', 260, '2 kg dal', 'Sharma ji doodh wale, do kilo dal, do sau saath'],
  [5, 10, 'sg', 'credit', 180, '2 kg chawal', 'Sharma ji gali wale do kilo chawal ek sau assi'],
  [5, 12, 'rk', 'credit', 350, 'masala, besan', 'Rekha didi masala aur besan, saade teen sau udhaar'],
  [5, 17, 'ra', 'credit', 220, '1 kg sugar, tea', 'Ramesh anna one kilo sugar and tea, two twenty credit'],
  [4, 9, 'sg', 'payment', 300, null, 'Sharma ji gali wale ne teen sau diye'],
  [4, 13, 'sd', 'credit', 300, 'ghee', 'Sharma ji doodh wale ghee teen sau'],
  [4, 16, 'ra', 'credit', 140, 'bread, eggs', 'Ramesh anna bread aur ande ek sau chalis'],
  [4, 20, 'ib', 'credit', 750, 'cylinder', 'Imran bhai cylinder saade saat sau udhaar'],
  [3, 10, 'sg', 'credit', 450, '1 L oil, 2 kg sugar', 'Sharma ji gali wale tel aur cheeni, chaar sau pachas'],
  [3, 12, 'rk', 'payment', 500, null, 'Rekha didi ne paanch sau jama kiye'],
  [3, 15, 'rk', 'credit', 400, 'dal, rice', 'Rekha didi dal chawal chaar sau'],
  [3, 18, 'ib', 'credit', 400, 'oil, atta', 'Imran bhai tel atta chaar sau'],
  [2, 9, 'sg', 'credit', 120, 'milk, bread', 'Sharma ji gali wale doodh bread ek sau bees'],
  [2, 11, 'sd', 'payment', 200, null, 'Sharma ji doodh wale paid two hundred'],
  [2, 14, 'ra', 'credit', 260, 'rice', 'Ramesh anna akki, innooru aravattu saala'],
  [2, 19, 'ib', 'payment', 1000, null, 'Imran bhai ne ek hazaar diye'],
  [1, 10, 'sg', 'credit', 150, 'soap, surf', 'Sharma ji gali wale sabun aur surf, dedh sau'],
  [1, 12, 'sd', 'credit', 190, 'paneer, dahi', 'Sharma ji doodh wale paneer dahi ek sau nabbe'],
  [1, 15, 'rk', 'credit', 700, 'monthly items', 'Rekha didi saat sau udhaar'],
  [1, 17, 'ra', 'payment', 400, null, 'Ramesh anna naanooru kottru'],
  [1, 20, 'ib', 'credit', 850, 'ration', 'Imran bhai aath sau pachas likh do'],
  // today: offsets in minutes before "now", so they always land on today
  [0, -260, 'rk', 'payment', 200, null, 'Rekha didi ne do sau diye'],
  [0, -220, 'ib', 'credit', 400, '5 kg atta', 'Imran bhai paanch kilo atta chaar sau'],
  [0, -170, 'rk', 'credit', 500, 'oil, dal', 'Rekha didi tel dal paanch sau udhaar'],
  [0, -120, 'ra', 'credit', 200, 'tea, sugar', 'Ramesh anna chai patti cheeni do sau'],
  [0, -75, 'sd', 'credit', 90, 'milk', 'Sharma ji doodh wale doodh nabbe rupaye'],
  [0, -30, 'sg', 'credit', 80, 'biscuits', 'Sharma ji gali wale biscuit assi rupaye'],
];

const IST_OFFSET_MIN = 330;

function istMidnightUtc(now, daysAgo) {
  const ist = new Date(now.getTime() + IST_OFFSET_MIN * 60000);
  const midnightIstAsUtc = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - daysAgo);
  return midnightIstAsUtc - IST_OFFSET_MIN * 60000;
}

export async function seedDemo(repo, { force = false } = {}) {
  const existing = await repo.listCustomers();
  if (existing.length && !force) return false;
  if (force) await repo.wipe();

  await repo.updateShop({ name: 'Gupta Kirana Store', language: 'hi', upi_id: 'guptakirana@upi', setup_done: true });
  const ids = {};
  for (const c of CUSTOMERS) ids[c.key] = (await repo.createCustomer(c)).id;

  const now = new Date();
  const todayStart = istMidnightUtc(now, 0);
  for (const [daysAgo, hour, key, type, amount, item, transcript] of ENTRIES) {
    let at;
    if (daysAgo === 0) {
      // keep today's demo entries inside today even right after midnight
      at = Math.max(now.getTime() + hour * 60000, todayStart + (300 + hour) * 1000);
      at = Math.min(at, now.getTime() - 1000);
    } else {
      at = istMidnightUtc(now, daysAgo) + hour * 3600000 + ((amount * 7) % 50) * 60000;
    }
    await repo.addEntry({
      customerId: ids[key],
      type,
      amount,
      item,
      transcript,
      confidence: 0.95,
      source: 'seed',
      createdAt: new Date(at).toISOString(),
    });
  }
  return true;
}
