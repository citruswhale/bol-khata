// Everything Bol Khata says back, per language.
// `say` is what text-to-speech reads (native script sounds right on Indian TTS voices);
// `show` is what the confirmation card prints (Hinglish for Hindi, since many
// shopkeepers read Roman script on phones more easily than they type it).

import { formatINR } from '../nlu/numbers.js';

const R = (n) => '₹' + formatINR(n);

const hi = {
  credit_saved: ({ name, amount, total }) => ({
    say: `${name} के खाते में ${formatINR(amount)} रुपये उधार जोड़ दिया। अब कुल ${formatINR(total)} रुपये।`,
    show: `${name} ke khate mein ${R(amount)} udhaar jod diya. Ab total ${R(total)}.`,
  }),
  payment_saved: ({ name, amount, total }) => ({
    say: `${name} से ${formatINR(amount)} रुपये मिले। अब बाकी ${formatINR(total)} रुपये।`,
    show: `${name} se ${R(amount)} mile. Ab baaki ${R(total)}.`,
  }),
  ask_amount: ({ name }) => ({
    say: `${name ? name + ', ' : ''}कितने रुपये?`,
    show: `${name ? name + ' — ' : ''}Kitne rupaye?`,
  }),
  ask_customer: () => ({ say: 'किसके खाते में?', show: 'Kiske khate mein?' }),
  confirm: ({ type, name, amount, item }) => ({
    say: `${name}, ${formatINR(amount)} रुपये ${type === 'credit' ? 'उधार' : 'जमा'}${item ? ', ' + item : ''}। सही है? हाँ या नहीं?`,
    show: `${name} — ${R(amount)} ${type === 'credit' ? 'udhaar' : 'jama'}${item ? ' (' + item + ')' : ''}. Sahi hai? Haan ya nahi?`,
  }),
  cancelled: () => ({ say: 'ठीक है, कुछ नहीं जोड़ा।', show: 'Theek hai, kuch nahi joda.' }),
  noisy: () => ({ say: 'थोड़ा पास आकर दोबारा बोलिए।', show: 'Thoda paas aakar dobara boliye.' }),
  not_understood: () => ({ say: 'समझ नहीं आया, एक बार फिर बोलिए।', show: 'Samajh nahi aaya, ek baar phir boliye.' }),
  fallback: () => ({
    say: 'कोई बात नहीं, स्क्रीन पर लिखकर भर दीजिए।',
    show: 'Koi baat nahi — neeche number daba kar bhar dijiye.',
  }),
  which_customer: ({ options }) => ({
    say: options.map((o) => `${o.name} ${o.nickname || ''}`.trim()).join(' या ') + '?',
    show: options.map((o) => `${o.name} ${o.nickname || ''}`.trim()).join(' ya ') + '?',
  }),
  new_customer: ({ name }) => ({
    say: `नया ग्राहक ${name} बनाएँ? हाँ या नहीं?`,
    show: `Naya customer '${name}' banayein? Haan ya nahi?`,
  }),
  customer_created: ({ name }) => ({ say: `${name} का नया खाता बन गया।`, show: `${name} ka naya khata ban gaya.` }),
  balance: ({ name, total }) =>
    total > 0
      ? { say: `${name} के ${formatINR(total)} रुपये बाकी हैं।`, show: `${name} ke ${R(total)} baaki hain.` }
      : total < 0
        ? { say: `${name} के ${formatINR(-total)} रुपये एडवांस जमा हैं।`, show: `${name} ke ${R(-total)} advance jama hain.` }
        : { say: `${name} का कोई बाकी नहीं है।`, show: `${name} ka koi baaki nahi hai.` },
  summary: ({ credit, collected, top }) => ({
    say:
      `आज ${formatINR(credit)} रुपये उधार गया, ${formatINR(collected)} रुपये वसूल हुए।` +
      (top.length ? ' सबसे ज़्यादा बाकी: ' + top.map((t) => `${t.name} ${formatINR(t.balance)}`).join(', ') + '।' : ''),
    show:
      `Aaj ${R(credit)} udhaar gaya, ${R(collected)} wasool hue.` +
      (top.length ? ' Sabse zyada baaki: ' + top.map((t) => `${t.label} ${R(t.balance)}`).join(', ') + '.' : ''),
  }),
  undone: ({ name, amount, type }) => ({
    say: `${name} की ${formatINR(amount)} रुपये की ${type === 'credit' ? 'उधार' : 'जमा'} एंट्री हटा दी।`,
    show: `${name} ki ${R(amount)} ${type === 'credit' ? 'udhaar' : 'jama'} entry hata di.`,
  }),
  nothing_to_undo: () => ({ say: 'हटाने के लिए कोई एंट्री नहीं है।', show: 'Hatane ke liye koi entry nahi hai.' }),
  corrected: ({ name, from, to, total }) => ({
    say: `ठीक किया। ${name}: ${formatINR(from)} की जगह ${formatINR(to)} रुपये। अब कुल ${formatINR(total)}।`,
    show: `Theek kiya. ${name}: ${R(from)} ki jagah ${R(to)}. Ab total ${R(total)}.`,
  }),
  correction_expired: () => ({
    say: 'पिछली एंट्री दस सेकंड से पुरानी है। ग्राहक का नाम लेकर नई एंट्री बोलिए।',
    show: 'Pichli entry 10 second se purani hai. Naam lekar nayi entry boliye.',
  }),
  reminder_sent: ({ name, amount }) => ({
    say: `${name} को ${formatINR(amount)} रुपये का रिमाइंडर भेज दिया।`,
    show: `${name} ko ${R(amount)} ka reminder bhej diya.`,
  }),
  reminder_ready: ({ name, amount }) => ({
    say: `${name} का ${formatINR(amount)} रुपये का रिमाइंडर तैयार है। भेजने के लिए बटन दबाइए।`,
    show: `${name} ka ${R(amount)} reminder taiyaar hai — SMS/WhatsApp button dabaiye.`,
  }),
  reminder_all: ({ count, total }) => ({
    say: `${count} ग्राहकों को कुल ${formatINR(total)} रुपये के रिमाइंडर तैयार हैं।`,
    show: `${count} customers ko total ${R(total)} ke reminder taiyaar.`,
  }),
  no_due: ({ name }) => ({ say: `${name} का कुछ बाकी नहीं है, रिमाइंडर नहीं चाहिए।`, show: `${name} ka kuch baaki nahi hai.` }),
  customer_not_found: ({ name }) => ({
    say: `${name} नाम का कोई ग्राहक नहीं मिला।`,
    show: `'${name}' naam ka koi customer nahi mila.`,
  }),
  welcome_lang: () => ({
    say: 'नमस्ते! बोल खाता में आपका स्वागत है। आप किस भाषा में बात करेंगे?',
    show: 'Namaste! Aap kis bhasha mein baat karenge?',
  }),
  ask_shop: () => ({ say: 'आपकी दुकान का नाम क्या है?', show: 'Aapki dukaan ka naam kya hai?' }),
  setup_done: ({ shop }) => ({
    say: `${shop} का खाता तैयार है। अब माइक दबाकर बोलिए, जैसे — शर्मा जी, दो सौ चालीस उधार।`,
    show: `${shop} ka khata taiyaar! Mic daba kar boliye: "Sharma ji, 240 udhaar".`,
  }),
  offline_saved: () => ({
    say: 'नेट नहीं है। आवाज़ सेव कर ली, नेट आते ही जोड़ देंगे।',
    show: 'Net nahi hai. Awaaz save kar li — net aate hi jod denge (pending).',
  }),
  reminder_sms: ({ name, shop, amount, link }) =>
    `Namaste ${name}, ${shop} mein aapka ${R(amount)} baaki hai. Pay karein: ${link}`,
};

const en = {
  credit_saved: ({ name, amount, total }) => t(`Added ${R(amount)} credit to ${name}. New total ${R(total)}.`),
  payment_saved: ({ name, amount, total }) => t(`Received ${R(amount)} from ${name}. Balance now ${R(total)}.`),
  ask_amount: ({ name }) => t(`${name ? name + ', ' : ''}how many rupees?`),
  ask_customer: () => t('Whose account?'),
  confirm: ({ type, name, amount, item }) =>
    t(`${name}, ${R(amount)} ${type === 'credit' ? 'credit' : 'payment'}${item ? ' for ' + item : ''}. Correct? Yes or no?`),
  cancelled: () => t('Okay, nothing saved.'),
  noisy: () => t('Please come a little closer and say it again.'),
  not_understood: () => t("Sorry, I didn't get that. Please say it once more."),
  fallback: () => t('No problem, please fill it in on the screen.'),
  which_customer: ({ options }) => t(options.map((o) => `${o.name} ${o.nickname || ''}`.trim()).join(' or ') + '?'),
  new_customer: ({ name }) => t(`Create new customer '${name}'? Yes or no?`),
  customer_created: ({ name }) => t(`New account opened for ${name}.`),
  balance: ({ name, total }) =>
    t(total > 0 ? `${name} owes ${R(total)}.` : total < 0 ? `${name} has ${R(-total)} paid in advance.` : `${name} owes nothing.`),
  summary: ({ credit, collected, top }) =>
    t(
      `Today ${R(credit)} given on credit, ${R(collected)} collected.` +
        (top.length ? ' Highest dues: ' + top.map((x) => `${x.label} ${R(x.balance)}`).join(', ') + '.' : '')
    ),
  undone: ({ name, amount, type }) => t(`Removed ${name}'s ${R(amount)} ${type === 'credit' ? 'credit' : 'payment'} entry.`),
  nothing_to_undo: () => t('There is no entry to remove.'),
  corrected: ({ name, from, to, total }) => t(`Fixed. ${name}: ${R(to)} instead of ${R(from)}. Total now ${R(total)}.`),
  correction_expired: () => t('The last entry is older than 10 seconds. Please say a new entry with the name.'),
  reminder_sent: ({ name, amount }) => t(`Reminder for ${R(amount)} sent to ${name}.`),
  reminder_ready: ({ name, amount }) => t(`Reminder for ${name} (${R(amount)}) is ready. Tap SMS or WhatsApp to send.`),
  reminder_all: ({ count, total }) => t(`Reminders ready for ${count} customers, ${R(total)} in total.`),
  no_due: ({ name }) => t(`${name} has nothing due.`),
  customer_not_found: ({ name }) => t(`No customer called '${name}'.`),
  welcome_lang: () => t('Welcome to Bol Khata! Which language will you speak?'),
  ask_shop: () => t("What is your shop's name?"),
  setup_done: ({ shop }) => t(`${shop} is ready. Tap the mic and say, for example: "Sharma ji, 240 credit".`),
  offline_saved: () => t("No internet. I've kept the recording and will add it when you're back online."),
  reminder_sms: ({ name, shop, amount, link }) => `Hello ${name}, you have ${R(amount)} due at ${shop}. Pay here: ${link}`,
};

const kn = {
  credit_saved: ({ name, amount, total }) => t(`${name} ಖಾತೆಗೆ ${R(amount)} ಸಾಲ ಸೇರಿಸಲಾಗಿದೆ. ಒಟ್ಟು ${R(total)}.`),
  payment_saved: ({ name, amount, total }) => t(`${name} ಅವರಿಂದ ${R(amount)} ಬಂತು. ಬಾಕಿ ${R(total)}.`),
  ask_amount: ({ name }) => t(`${name ? name + ', ' : ''}ಎಷ್ಟು ರೂಪಾಯಿ?`),
  ask_customer: () => t('ಯಾರ ಖಾತೆಗೆ?'),
  confirm: ({ type, name, amount }) => t(`${name}, ${R(amount)} ${type === 'credit' ? 'ಸಾಲ' : 'ಜಮಾ'}. ಸರಿನಾ? ಹೌದು ಅಥವಾ ಇಲ್ಲ?`),
  cancelled: () => t('ಸರಿ, ಏನೂ ಸೇರಿಸಿಲ್ಲ.'),
  noisy: () => t('ಸ್ವಲ್ಪ ಹತ್ತಿರ ಬಂದು ಮತ್ತೆ ಹೇಳಿ.'),
  not_understood: () => t('ಅರ್ಥವಾಗಲಿಲ್ಲ, ಇನ್ನೊಮ್ಮೆ ಹೇಳಿ.'),
  fallback: () => t('ಪರವಾಗಿಲ್ಲ, ಪರದೆಯ ಮೇಲೆ ತುಂಬಿಸಿ.'),
  which_customer: ({ options }) => t(options.map((o) => `${o.name} ${o.nickname || ''}`.trim()).join(' ಅಥವಾ ') + '?'),
  new_customer: ({ name }) => t(`ಹೊಸ ಗ್ರಾಹಕ '${name}' ಮಾಡಲೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ?`),
  customer_created: ({ name }) => t(`${name} ಅವರ ಹೊಸ ಖಾತೆ ಆಯಿತು.`),
  balance: ({ name, total }) =>
    t(total > 0 ? `${name} ಅವರ ${R(total)} ಬಾಕಿ ಇದೆ.` : total < 0 ? `${name} ಅವರ ${R(-total)} ಮುಂಗಡ ಇದೆ.` : `${name} ಅವರ ಬಾಕಿ ಇಲ್ಲ.`),
  summary: ({ credit, collected, top }) =>
    t(
      `ಇವತ್ತು ${R(credit)} ಸಾಲ ಕೊಟ್ಟಿದ್ದು, ${R(collected)} ವಸೂಲಾಗಿದೆ.` +
        (top.length ? ' ಹೆಚ್ಚು ಬಾಕಿ: ' + top.map((x) => `${x.label} ${R(x.balance)}`).join(', ') + '.' : '')
    ),
  undone: ({ name, amount }) => t(`${name} ಅವರ ${R(amount)} ಎಂಟ್ರಿ ತೆಗೆದುಹಾಕಲಾಗಿದೆ.`),
  nothing_to_undo: () => t('ತೆಗೆಯಲು ಯಾವುದೇ ಎಂಟ್ರಿ ಇಲ್ಲ.'),
  corrected: ({ name, from, to, total }) => t(`ಸರಿಪಡಿಸಲಾಗಿದೆ. ${name}: ${R(from)} ಬದಲು ${R(to)}. ಒಟ್ಟು ${R(total)}.`),
  correction_expired: () => t('ಹಿಂದಿನ ಎಂಟ್ರಿ ಹತ್ತು ಸೆಕೆಂಡ್‌ಗಿಂತ ಹಳೆಯದು. ಹೆಸರಿನೊಂದಿಗೆ ಹೊಸ ಎಂಟ್ರಿ ಹೇಳಿ.'),
  reminder_sent: ({ name, amount }) => t(`${name} ಅವರಿಗೆ ${R(amount)} ನೆನಪು ಕಳುಹಿಸಲಾಗಿದೆ.`),
  reminder_ready: ({ name, amount }) => t(`${name} ಅವರ ${R(amount)} ನೆನಪು ಸಿದ್ಧ. SMS ಅಥವಾ WhatsApp ಒತ್ತಿ.`),
  reminder_all: ({ count, total }) => t(`${count} ಗ್ರಾಹಕರಿಗೆ ಒಟ್ಟು ${R(total)} ನೆನಪುಗಳು ಸಿದ್ಧ.`),
  no_due: ({ name }) => t(`${name} ಅವರ ಬಾಕಿ ಇಲ್ಲ.`),
  customer_not_found: ({ name }) => t(`'${name}' ಹೆಸರಿನ ಗ್ರಾಹಕರು ಇಲ್ಲ.`),
  welcome_lang: hi.welcome_lang,
  ask_shop: () => t('ನಿಮ್ಮ ಅಂಗಡಿಯ ಹೆಸರೇನು?'),
  setup_done: ({ shop }) => t(`${shop} ಸಿದ್ಧ! ಮೈಕ್ ಒತ್ತಿ ಹೇಳಿ: "ಶರ್ಮಾ, ಇನ್ನೂರು ಸಾಲ".`),
  offline_saved: () => t('ಇಂಟರ್ನೆಟ್ ಇಲ್ಲ. ಧ್ವನಿ ಉಳಿಸಲಾಗಿದೆ, ನೆಟ್ ಬಂದ ಮೇಲೆ ಸೇರಿಸುತ್ತೇವೆ.'),
  reminder_sms: ({ name, shop, amount, link }) => `ನಮಸ್ಕಾರ ${name}, ${shop} ನಲ್ಲಿ ನಿಮ್ಮ ${R(amount)} ಬಾಕಿ ಇದೆ. ಪಾವತಿಸಿ: ${link}`,
};

const ta = {
  credit_saved: ({ name, amount, total }) => t(`${name} கணக்கில் ${R(amount)} கடன் சேர்க்கப்பட்டது. மொத்தம் ${R(total)}.`),
  payment_saved: ({ name, amount, total }) => t(`${name} இடமிருந்து ${R(amount)} வந்தது. பாக்கி ${R(total)}.`),
  ask_amount: ({ name }) => t(`${name ? name + ', ' : ''}எவ்வளவு ரூபாய்?`),
  ask_customer: () => t('யார் கணக்கில்?'),
  confirm: ({ type, name, amount }) => t(`${name}, ${R(amount)} ${type === 'credit' ? 'கடன்' : 'வரவு'}. சரியா? ஆமா இல்லை?`),
  cancelled: () => t('சரி, எதுவும் சேர்க்கவில்லை.'),
  noisy: () => t('கொஞ்சம் அருகில் வந்து மீண்டும் சொல்லுங்கள்.'),
  not_understood: () => t('புரியவில்லை, மீண்டும் சொல்லுங்கள்.'),
  fallback: () => t('பரவாயில்லை, திரையில் நிரப்புங்கள்.'),
  which_customer: ({ options }) => t(options.map((o) => `${o.name} ${o.nickname || ''}`.trim()).join(' அல்லது ') + '?'),
  new_customer: ({ name }) => t(`புதிய வாடிக்கையாளர் '${name}' சேர்க்கவா? ஆமா இல்லை?`),
  customer_created: ({ name }) => t(`${name} புதிய கணக்கு தொடங்கப்பட்டது.`),
  balance: ({ name, total }) =>
    t(total > 0 ? `${name} ${R(total)} பாக்கி.` : total < 0 ? `${name} ${R(-total)} முன்பணம்.` : `${name} பாக்கி இல்லை.`),
  summary: ({ credit, collected, top }) =>
    t(
      `இன்று ${R(credit)} கடன், ${R(collected)} வசூல்.` +
        (top.length ? ' அதிக பாக்கி: ' + top.map((x) => `${x.label} ${R(x.balance)}`).join(', ') + '.' : '')
    ),
  undone: ({ name, amount }) => t(`${name} ${R(amount)} பதிவு நீக்கப்பட்டது.`),
  nothing_to_undo: () => t('நீக்க எந்த பதிவும் இல்லை.'),
  corrected: ({ name, from, to, total }) => t(`திருத்தப்பட்டது. ${name}: ${R(from)} பதிலாக ${R(to)}. மொத்தம் ${R(total)}.`),
  correction_expired: () => t('கடைசி பதிவு 10 வினாடிக்கு மேல் பழையது. பெயருடன் புதிய பதிவு சொல்லுங்கள்.'),
  reminder_sent: ({ name, amount }) => t(`${name} க்கு ${R(amount)} நினைவூட்டல் அனுப்பப்பட்டது.`),
  reminder_ready: ({ name, amount }) => t(`${name} ${R(amount)} நினைவூட்டல் தயார். SMS அல்லது WhatsApp அழுத்தவும்.`),
  reminder_all: ({ count, total }) => t(`${count} வாடிக்கையாளர்களுக்கு மொத்தம் ${R(total)} நினைவூட்டல்கள் தயார்.`),
  no_due: ({ name }) => t(`${name} பாக்கி இல்லை.`),
  customer_not_found: ({ name }) => t(`'${name}' பெயரில் வாடிக்கையாளர் இல்லை.`),
  welcome_lang: hi.welcome_lang,
  ask_shop: () => t('உங்கள் கடையின் பெயர் என்ன?'),
  setup_done: ({ shop }) => t(`${shop} தயார்! மைக்கை அழுத்தி சொல்லுங்கள்: "ரமேஷ், இருநூறு கடன்".`),
  offline_saved: () => t('இணையம் இல்லை. குரல் சேமிக்கப்பட்டது, இணையம் வந்ததும் சேர்ப்போம்.'),
  reminder_sms: ({ name, shop, amount, link }) => `வணக்கம் ${name}, ${shop} இல் உங்கள் ${R(amount)} பாக்கி உள்ளது. செலுத்த: ${link}`,
};

function t(text) {
  return { say: text, show: text };
}

// Telugu, Marathi and Bengali are understood by the parser (numbers + keywords);
// spoken replies fall back to the closest fully-translated pack for now.
const PACKS = { hi, en, kn, ta, mr: hi, bn: hi, te: en };

export const LANGUAGES = [
  { code: 'hi', label: 'हिंदी', english: 'Hindi', speech: 'hi-IN', words: ['hindi', 'hindee', 'हिंदी', 'हिन्दी'] },
  { code: 'kn', label: 'ಕನ್ನಡ', english: 'Kannada', speech: 'kn-IN', words: ['kannada', 'kanada', 'कन्नड़', 'ಕನ್ನಡ'] },
  { code: 'ta', label: 'தமிழ்', english: 'Tamil', speech: 'ta-IN', words: ['tamil', 'tamizh', 'तमिल', 'தமிழ்'] },
  { code: 'te', label: 'తెలుగు', english: 'Telugu', speech: 'te-IN', words: ['telugu', 'तेलुगु', 'తెలుగు'] },
  { code: 'mr', label: 'मराठी', english: 'Marathi', speech: 'mr-IN', words: ['marathi', 'मराठी'] },
  { code: 'bn', label: 'বাংলা', english: 'Bengali', speech: 'bn-IN', words: ['bengali', 'bangla', 'बंगाली', 'বাংলা'] },
  { code: 'en', label: 'English', english: 'English', speech: 'en-IN', words: ['english', 'angrezi', 'इंग्लिश', 'अंग्रेजी'] },
];

export function phrase(lang, key, args = {}) {
  const pack = PACKS[lang] || hi;
  const fn = pack[key] || hi[key];
  const out = fn(args);
  return typeof out === 'string' ? out : { ...out, key };
}
