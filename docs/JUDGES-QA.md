# Judges' questions: short, honest answers

Answer in two or three sentences, then stop. If you don't know, say so and say how we would find out.

## Safety and the government chain

**Could someone send a fake cyclone warning?**
No. Only a Collector account can approve a warning and only a DEOC officer can publish it. The server refuses Publish until there is an approval, and every step is in the audit log with who did it and when. In this prototype every alert is a SIMULATED DRILL, and the banner is on every screen.

**Does this replace OSDMA / SATARK / SACHET?**
No. Those systems forecast and send the warning. ResQGrid covers what happens after the warning reaches the village: who acknowledged it, which shelter is ready, who needs help, and whether that help arrived. In a real rollout the warning would come in from the official source instead of being typed in.

**Who sees what?**
Each officer sees only their area. A block officer sees one block, and the Collector and DEOC see the whole district. Volunteers see only the tasks given to them. Citizens see only their own requests.

**What about fake or prank SOS requests?**
Every SOS is checked by an officer (**Verify**) before a volunteer is sent. A logged-in citizen's number is verified by OTP, so the officer can call back. The same request sent twice from one phone is stored once.

## Offline: what works and what doesn't

**What works with no network?**
The app opens, the last warning and guidance stay readable, shelter details stay visible, and an SOS is saved on the phone (**Pending Sync**). It is sent on its own when any signal returns, and it is never shown as sent until the server confirms.

**What doesn't?**
A brand-new warning cannot reach a phone during a total outage. No app can do that over a dead network. The SOS waits on the phone until some connection returns. Map tiles need internet, but the markers and lists still show. v2 adds **ResQMesh** (phone-to-phone relay over Bluetooth/Wi-Fi Direct) for exactly this gap.

**Why a web app (PWA) and not a Play Store app?**
It installs from a link, with no store approval and no big download. It updates itself, and it runs on the cheap Android phones people already own. v2 wraps the same code as an Android app (Capacitor) to add mesh relay and background features.

## People without smartphones

**What about elderly people or people without a smartphone?**
Three ways in:
- a volunteer signs them up on the volunteer's phone (assisted sign-up)
- they call the control room, and the officer logs the request (**Log a phone request**)
- anyone can use **Emergency SOS without login**

Guidance is in Odia, can be read aloud (**Listen**), and puts the household's own needs first (elderly, fisherfolk, children).

**How good is the Odia?**
Every screen and message has Odia text. A native speaker is reviewing all 705 strings (`docs/odia-review.csv`). We would not go to a pilot without that review.

## AI

**Where is the AI, and can it make mistakes?**
The officer can ask AI (Claude) to simplify and translate the guidance into Odia and English. Every AI line is marked as AI-written, and the Collector cannot approve the alert until a person has reviewed each one. If AI is unavailable, pre-written, reviewed guidance is used. In today's demo the guidance is pre-written; we don't present it as live AI.

## Login and SMS

**How do citizens log in?**
With their mobile number and a 6-digit OTP. The code is stored only as a hash, expires in 5 minutes, and allows 5 tries and 3 requests per 10 minutes. In the demo the code is shown on screen. For a pilot it would come by SMS (for example MSG91 or a government SMS gateway, after DLT registration).

## Cost, scale, sustainability

**What does it cost to run?**
The software is all open source, with no licence fees and no new hardware. A pilot of 2–3 villages runs on one small server or a district laptop. The running costs are hosting, SMS for OTP, and optional AI.

**Will it scale to a whole district or state?**
The design already handles districts, blocks, gram panchayats and villages, with permissions by area. For a pilot, SQLite is enough. At district or state scale we would move the same schema to a server database such as PostgreSQL and host it on government-approved infrastructure.

**What did you validate with real users?**
Nothing yet. Our evidence is desk research (Fani DLNA 2019, the 2024 Puri evacuation study, the OSDMA RFP), and we say so on slide 3. The next step is a 6–8 week pilot with the VDMC and shelter committee in Arakhakuda (Brahmagiri block, Puri).

## Build quality

**Does it really work, or is it a mock-up?**
It is a working system: a real server, database and phone app. We have:
- 326 automated tests
- 40 end-to-end scenario tests: login, permissions, duplicates, expired codes, oversized requests, the offline SOS
- 46 browser checks of this exact demo
- an accessibility and layout audit of every screen in both languages (0 issues)
- a security review (`docs/SECURITY-REVIEW.md`)

**What would you fix before a real pilot?**
- real SMS for OTP
- hosting with a proper HTTPS certificate
- turn off demo mode and remove the demo accounts
- a native speaker signs off the Odia text
- confirm village names and coordinates with the district
- take the warning from the official source instead of typing it in
