# Demo video script (≤ 3:00, YouTube unlisted)

**Setup before recording**
- `docker compose up`, open `http://localhost:3000` in Chrome. Open DevTools → device toolbar → a phone such as Pixel 7, or use a real Android phone on the same network.
- ⚙ Settings → **Reset demo data**, so the numbers match this script (Sharma ji gali wale starts at ₹1,000).
- Record the screen **with system audio**, so the spoken confirmations are heard. Speak clearly, about 30 cm from the mic.
- If a live take misfires, show it: the read-back and keypad fallback are features. If recording gets tight, the "Aise boliye" chips trigger the same flows.

| Time | On screen | Say / do |
|---|---|---|
| 0:00–0:15 | Home screen | *"Kirana shops give udhaar every day and write it in a notebook mid-sale. Entries get missed and money is lost. Bol Khata lets the shopkeeper just say it."* |
| 0:15–0:35 | Tap mic | **"Sharma ji gali wale, do kilo atta, 240 udhaar."** App speaks *"…₹240 udhaar jod diya. Ab total ₹1,240."* Point at the orange card, big amount, and the 10 s Undo bar. |
| 0:35–0:48 | Tap mic within 10 s | **"Nahi, 420 tha."** It is corrected, and the card shows ₹240 → ₹420. |
| 0:48–1:08 | Tap mic | **"Sharma ji 100 udhaar."** It asks *"Sharma ji gali wale ya Sharma ji doodh wale?"* The mic reopens by itself. Say **"doodh wale"** and it saves to the right person. |
| 1:08–1:25 | Tap mic | **"Verma ji dedh sau udhaar."** It asks *"Naya customer 'Verma ji' banayein?"* Say **"haan"**: the customer is created and ₹150 saved. Point out that "dedh sau" was understood as 150. |
| 1:25–1:40 | Tap mic | **"Imran bhai 6000 udhaar."** Over ₹5,000, so it reads the entry back and waits. Say **"haan"**. *"A wrong big amount is what makes shopkeepers quit, so it always double-checks."* |
| 1:40–1:52 | Tap mic | **"Sharma ji gali wale ne 500 diye."** Green card, balance goes down. (Say "gali wale": plain "Sharma ji" asks which of the two.) |
| 1:52–2:05 | Tap mic | **"Aaj kitna udhaar gaya?"** It speaks today's credit, collection and the top 3 customers. |
| 2:05–2:20 | Tap mic | Mumble twice. First *"Samajh nahi aaya, ek baar phir boliye"*, then the keypad with editable fields appears. (Saying nothing instead gives *"Thoda paas aakar dobara boliye"*, but waits ~7 s each time.) *"It never asks more than twice."* Close the keypad. |
| 2:20–2:35 | Tap Sharma ji in the list | Ledger view. Tap **▶ Awaaz suno** on the entry just recorded: the original voice plays. *"If a customer disputes it, play the recording."* |
| 2:35–2:52 | Tap mic | **"Sabko reminder bhejo."** Open the reminders sheet and show the message: *"Namaste Imran bhai, Gupta Kirana Store mein aapka ₹… baaki hai. Pay karein: link"*. Open the pay page: UPI button and QR. |
| 2:52–3:00 | Home | *"Two seconds of speaking instead of thirty seconds of typing, in the shopkeeper's own language. That's Bol Khata."* |

Optional 5-second insert if time allows: switch the language to Kannada in Settings and say **"ರಮೇಶ್ ಅಣ್ಣ ಇನ್ನೂರು ಸಾಲ"** (Ramesh anna, 200 credit).
