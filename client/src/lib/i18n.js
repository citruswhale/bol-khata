// Screen labels. Kept short: the screen confirms, the voice does the work.

const hi = {
  todayCredit: 'Aaj udhaar',
  todayCollected: 'Aaj wasool',
  outstanding: 'Kul baaki',
  tapToTalk: 'Dabaiye aur boliye',
  holdHint: 'Dabaa kar rakhein ya ek baar dabaiye',
  listening: 'Sun raha hoon…',
  thinking: 'Samajh raha hoon…',
  speaking: 'Bol raha hoon…',
  customers: 'Grahak',
  sortedByBalance: 'sabse zyada baaki upar',
  undo: 'Undo',
  yes: 'Haan',
  no: 'Nahi',
  trySaying: 'Aise boliye',
  typeInstead: 'Likh kar try karein',
  pending: 'pending',
  pendingQueue: 'net aane par judengi',
  week: 'Pichle 7 din',
  credit: 'Udhaar',
  payment: 'Jama',
  balance: 'Baaki',
  remind: 'Reminder bhejo',
  remindAll: 'Sabko reminder',
  play: 'Awaaz suno',
  noAudio: 'recording nahi',
  save: 'Save karein',
  cancel: 'Rehne do',
  settings: 'Settings',
  heard: 'Suna',
  offline: 'Offline',
};

const en = {
  todayCredit: 'Credit today',
  todayCollected: 'Collected today',
  outstanding: 'Total due',
  tapToTalk: 'Tap and speak',
  holdHint: 'Hold to talk, or tap once',
  listening: 'Listening…',
  thinking: 'Understanding…',
  speaking: 'Speaking…',
  customers: 'Customers',
  sortedByBalance: 'highest due first',
  undo: 'Undo',
  yes: 'Yes',
  no: 'No',
  trySaying: 'Try saying',
  typeInstead: 'Type instead',
  pending: 'pending',
  pendingQueue: 'will sync when online',
  week: 'Last 7 days',
  credit: 'Credit',
  payment: 'Paid',
  balance: 'Due',
  remind: 'Send reminder',
  remindAll: 'Remind everyone',
  play: 'Play voice',
  noAudio: 'no recording',
  save: 'Save',
  cancel: 'Cancel',
  settings: 'Settings',
  heard: 'Heard',
  offline: 'Offline',
};

const kn = {
  ...en,
  todayCredit: 'ಇಂದು ಸಾಲ',
  todayCollected: 'ಇಂದು ವಸೂಲಿ',
  outstanding: 'ಒಟ್ಟು ಬಾಕಿ',
  tapToTalk: 'ಒತ್ತಿ ಮಾತಾಡಿ',
  listening: 'ಕೇಳುತ್ತಿದ್ದೇನೆ…',
  customers: 'ಗ್ರಾಹಕರು',
  yes: 'ಹೌದು',
  no: 'ಇಲ್ಲ',
  credit: 'ಸಾಲ',
  payment: 'ಜಮಾ',
  balance: 'ಬಾಕಿ',
  trySaying: 'ಹೀಗೆ ಹೇಳಿ',
};

const ta = {
  ...en,
  todayCredit: 'இன்று கடன்',
  todayCollected: 'இன்று வசூல்',
  outstanding: 'மொத்த பாக்கி',
  tapToTalk: 'அழுத்தி பேசுங்கள்',
  listening: 'கேட்கிறேன்…',
  customers: 'வாடிக்கையாளர்கள்',
  yes: 'ஆமா',
  no: 'இல்லை',
  credit: 'கடன்',
  payment: 'வரவு',
  balance: 'பாக்கி',
  trySaying: 'இப்படி சொல்லுங்கள்',
};

const PACKS = { hi, en, kn, ta, mr: hi, bn: hi, te: en };
export const labels = (lang) => PACKS[lang] || hi;

// Example phrases shown under the mic. Tapping one sends it as if spoken.
export const EXAMPLES = {
  hi: [
    'Sharma ji gali wale, do kilo atta, 240 udhaar',
    'Sharma ji ne 500 diye',
    'Sharma ji 100 udhaar',
    'Nahi, 420 tha',
    'Rekha didi ka kitna baaki hai?',
    'Aaj kitna udhaar gaya?',
    'Verma ji dedh sau udhaar',
    'Imran bhai 6000 udhaar',
    'Galat ho gaya',
    'Imran bhai ko reminder bhejo',
    'Sabko reminder bhejo',
  ],
  en: [
    'Sharma ji gali wale, two kilo atta, 240 credit',
    'Sharma ji doodh wale paid 200',
    "What is Rekha didi's balance?",
    'Today summary',
    'Undo',
    'Send reminder to everyone',
  ],
  kn: ['ರಮೇಶ್ ಅಣ್ಣ ಇನ್ನೂರು ಸಾಲ', 'ರಮೇಶ್ ಅಣ್ಣ ನೂರು ಕೊಟ್ರು', 'ರೇಖಾ ಎಷ್ಟು ಬಾಕಿ', 'Sharma ji gali wale eradu saavira saala'],
  ta: ['Ramesh anna irupathi anju rupai kadan', 'ரமேஷ் அண்ணா இருநூறு கடன்', 'Rekha evvalavu baaki', 'cancel'],
};
export const examplesFor = (lang) => EXAMPLES[lang] || EXAMPLES.hi;

export const rupees = (n) => {
  const s = String(Math.abs(Math.round(n || 0)));
  const body = s.length <= 3 ? s : s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + s.slice(-3);
  return (n < 0 ? '−' : '') + '₹' + body;
};

export function timeAgo(d, lang = 'hi') {
  const date = new Date(d);
  const now = new Date();
  const ist = (x) => x.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const time = date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  if (ist(date) === ist(now)) return (lang === 'en' ? 'Today ' : 'Aaj ') + time;
  const y = new Date(now.getTime() - 86400000);
  if (ist(date) === ist(y)) return (lang === 'en' ? 'Yesterday ' : 'Kal ') + time;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }) + ', ' + time;
}
