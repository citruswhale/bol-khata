# Bol Khata · बोल खाता

**A voice-first udhaar (credit) ledger for kirana shops.** The shopkeeper says what they already say to the customer, *"Sharma ji, do kilo atta, 240 udhaar"*, and Bol Khata saves it, reads it back aloud, and keeps every balance up to date. No typing, no reading needed. The original voice clip is kept with every entry as proof if a customer disputes it.

Built for the *India Runs on Voice* hackathon (Scaler × Wispr Flow), theme: **Livelihoods and small business**.

---

## Run it

```bash
docker compose up
# open http://localhost:3000  (use Chrome for live speech recognition)
```

- No API keys and no `.env` are needed. The app starts with a demo shop (*Gupta Kirana Store*): 5 regular customers and 7 days of entries, so balances and the daily summary work immediately.
- Allow microphone access when Chrome asks. `localhost` counts as a secure origin, so the mic works there.
- No mic? Tap any **"Aise boliye / Try saying"** chip or type into the box under the mic. These go through exactly the same voice pipeline.
- For an empty shop and the first-time voice setup: ⚙ Settings → *First-time setup*, or start with `SEED_DEMO=0`.

Without Docker: `cd client && npm i && npm run build`, then `cd ../server && npm i && npm start`. With no `DATABASE_URL` set, the server uses an embedded Postgres (PGlite) instead.

## Try this demo script

| Say | What happens |
|---|---|
| *"Sharma ji gali wale, do kilo atta, 240 udhaar"* | Saved. Bol Khata says *"Sharma ji ke khate mein ₹240 udhaar jod diya. Ab total ₹1,240."* An orange card appears with a 10-second **Undo** button. |
| *"Nahi, 420 tha"* (within 10 s) | The amount is corrected to ₹420. The original ₹240 is kept in the entry's history. |
| *"Sharma ji 100 udhaar"* | There are two Sharmas, so it asks *"Sharma ji gali wale ya Sharma ji doodh wale?"*. Answer *"doodh wale"* and it saves to the right khata. |
| *"Verma ji dedh sau udhaar"* | Unknown name, so it asks *"Naya customer 'Verma ji' banayein?"*. Answer *"haan"* and it creates the customer and saves ₹150. |
| *"Imran bhai 6000 udhaar"* | Over ₹5,000, so it reads the entry back and saves only after *"haan"*. |
| *"Rekha didi udhaar likh do"* | No amount heard, so it asks *"Kitne rupaye?"*. Nothing is saved until an amount is given. |
| *"Sharma ji ne 500 diye"* / *"Sharma ji paid 500"* | Saved as a payment (green card) and the balance goes down. |
| *"Rekha didi ka kitna baaki hai?"* | Speaks the balance. |
| *"Aaj kitna udhaar gaya?"* | Gives today's credit given, cash collected and the top 3 customers by balance. |
| *"Galat ho gaya"* / *"cancel"* / *"undo"* | Deletes the last entry (a soft delete, so nothing is ever lost). |
| *"Imran bhai ko reminder bhejo"* / *"Sabko reminder bhejo"* | Prepares a polite SMS/WhatsApp message with the balance and a pay link. |

Tap any customer to see their ledger. **▶ Awaaz suno** plays the original recording of an entry, and each customer has a UPI QR code and a public pay page.

## How it works

```
 ┌──────────── phone browser (React) ─────────────┐        ┌────────── Node / Express ───────────┐
 │ mic ─┬─ MediaRecorder ── audio clip (proof) ───┼──────▶ │ audio_clips (bytea)                  │
 │      ├─ Web Speech API (hi-IN, kn-IN, ta-IN…) ─┼──────▶ │ transcript ─▶ NLU (rules, ~1 ms)     │
 │      └─ AnalyserNode: level, VAD, 1.5 s stop   │        │   transliterate → numbers → intent   │
 │                                                │        │   → customer match → confidence      │
 │ TTS (speechSynthesis) ◀── reply in user's lang ┼─────── │ dialog engine (per-device state)     │
 │ big card · Undo 10 s · keypad fallback         │        │   safety rules, read-back, undo      │
 │ IndexedDB offline queue ── replays on online ──┼──────▶ │ Postgres: customers, entries, …      │
 └────────────────────────────────────────────────┘        │ optional: Sarvam STT · Claude · SMS  │
                                                           └──────────────────────────────────────┘
```

### Understanding speech (`server/src/nlu`)
- **Any script, any mix.** Transcripts in Devanagari, Kannada, Tamil, Telugu or Bengali script are transliterated into one loose Latin form, using one offset table that covers every Brahmic Unicode block. So *"शर्मा जी"*, *"Sharmaji"* and *"sharma ji"* all compare the same way.
- **Spoken numbers** become integers:
  - Plain digits and English: *240*, *two forty*, *two hundred and forty*
  - Hindi: *do sau chalis*, plus fractions such as *dhai sau* (250), *dedh hazaar* (1,500), *saade teen sau* (350), *sava/paune*
  - Kannada: *eradu saavira*, *nalavattaidu*
  - Tamil: *irunooru*, *irupathi anju*
  - Short forms: *2k*, *1.5 hazaar*

  Quantities followed by a unit (*do kilo*) are treated as part of the item, never as the amount. *"likh do"* is read as the verb, not the number 2.
- **Intent** comes from multilingual keyword sets (udhaar/saala/kadan, diye/kottru/kuduthar/paid, baaki/eshtu/evvalavu…) plus grammar cues:
  - *"Sharma ji **ne** 500 diye"* is a payment.
  - *"Sharma ji **ko** 240 ka saman diya"* is credit.
  - A verb-less *"Sharma ji 240"* is treated as credit with low confidence, so it gets read back first.
- **Names** are matched three ways: honorific stripping (ji, bhai, anna, didi, garu…), a phonetic skeleton, and Jaro-Winkler similarity. Nicknames (*gali wale*, *doodh wale*) tell apart customers who share a name.

### Safety rules (enforced on the server in `dialog/engine.js`)
| Rule | Behaviour |
|---|---|
| Never save without an amount | Asks *"Kitne rupaye?"* |
| Confidence < 0.7 or amount > ₹5,000 | Reads the entry back and saves only on a spoken *"haan"* (or a tap) |
| Empty or noisy audio | Says *"Thoda paas aakar dobara boliye"* and keeps the mic open. Never saves a partial entry. |
| Never ask the user to repeat more than twice | After the second failure, shows what was heard as editable fields with a big number keypad |
| Mic only listens while active | Customer chatter between presses is never processed |
| Offline | The clip and transcript are kept in IndexedDB and replayed when the network returns. The entry is marked **pending** until confirmed. |
| Undo and correction | The Undo button lasts 10 s, and *"nahi, 420 tha"* only edits the entry just made. Deletes are soft. |

### Data (PostgreSQL)
`customers (id, name, nickname, phone, pay_token)`, `entries (id, customer_id, type, amount, item, transcript, audio_url, confidence, status, source, original_amount, created_at, deleted_at)`, `audio_clips`, `reminders`, `shop`. The schema is in `server/src/schema.sql`.

### Optional services (all show "key not set" when absent)
| Env var | Adds |
|---|---|
| `SARVAM_API_KEY` | Server-side Indian-language STT (Sarvam `saarika`) for browsers without a recogniser and for offline clips |
| `ANTHROPIC_API_KEY` | A Claude second opinion, only for utterances the rule parser is unsure about. Returns strict JSON `{intent, customer, amount, item, confidence}`. |
| `SMS_WEBHOOK_URL` | Sends reminder SMS automatically. Without it, reminders open the phone's SMS or WhatsApp app with the message filled in. |

## Tests

```bash
cd server && npm test   # 122 tests: numbers, scripts, intents, names, every dialog flow (real Postgres SQL via PGlite), plus 90 "atrangi" real-world edge cases (test/atrangi.test.js)
```

## Project layout

```
server/src/nlu/        translit.js · numbers.js · intents.js · names.js
server/src/dialog/     engine.js (state machine + safety rules) · phrases.js (hi, en, kn, ta replies)
server/src/providers/  stt.js (Sarvam) · llm.js (Claude) · sms.js
server/src/            index.js (API) · repo.js (SQL) · schema.sql · seed.js · reminders.js · payPage.js
client/src/lib/        speech.js (mic + VAD + recogniser) · tts.js · offline.js · api.js · i18n.js
client/src/components/ MicButton · ResultCard · FallbackSheet · CustomerSheet · RemindersSheet · Onboarding · Settings
```

## Known limits (honest list)
- Live in-browser recognition needs Chrome or Edge, because they implement the Web Speech API. Other browsers can use Sarvam (key) or the keypad.
- Telugu, Marathi and Bengali are understood (numbers and keywords), but spoken replies fall back to Hindi or English for now.
- Chrome's built-in recogniser needs a network connection. Offline, the clip is stored and transcribed later by Sarvam, or reviewed by the shopkeeper.

**Team Kuch Bhi:** Srinidhi Narendran · Anisha Singhal
