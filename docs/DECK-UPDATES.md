# Pitch deck updates for the final round

The deck (`ppt/The_Mavericks (1).pdf`, 10 slides) was written before the build. These changes bring it in line with what we built. Screenshots of the real app are in `docs/deck-assets/`.

Rule for every slide: claim only what the demo shows. Where something is planned rather than built, write "planned" or "v2".

## Changes to existing slides

### Slide 6: Proposed solution
- **01 Input:** "Authorities import an official cyclone warning" → **"An officer enters the official warning (source, severity, issue time, target villages). The Collector approves; only then can the DEOC publish."** (We did not build an import from IMD or SACHET; it is typed in.)
- **02 Personalise:** keep. Add at the end: **"Every AI line is reviewed by a person before approval; pre-written guidance is the fallback."** Audio: "with audio" → **"read aloud in Odia on the phone"**.
- **03 Prepare:** add **"Citizens log in with mobile number + OTP; anyone can send an emergency SOS without login; volunteers can sign up residents who have no smartphone."**

### Slide 7: Tech stack
No change to the stack; it is exactly what we built. Optionally add under Software: **"TypeScript · OTP login · role-based access · audit log"**.

### Slide 8: Target audience
- Early adopters: "one coastal block of **Kendrapara or Balasore**" → **"Arakhakuda and one more village in Brahmagiri block, Puri district"**.
- Future expansion: "Jagatsinghpur and Bhadrak" → **"other Puri blocks, then Kendrapara, Jagatsinghpur, Balasore and Bhadrak"**.
- The impact measures can stay. The dashboard already shows 5 of them live: acknowledgement coverage, open SOS, median time to assign, shelters verified, and requests resolved. Mention this on the new slide.

### Slide 9: Sustainability
- "5-membered team" → "5-member team" (typo).

## New slides

### New slide after 7: "What we built"
Title: **WORKING PROTOTYPE**. Use 3–4 screenshots and one line each:

| Image | Caption |
| --- | --- |
| `1-phone-alert-and-guidance.png` | Warning and household guidance on the citizen's phone, Odia/English |
| `2-phone-offline-sos-pending.png` | SOS with no network: saved on the phone, "Pending Sync" |
| `3-phone-sos-resolved.png` | The family sees every step until help arrives |
| `5-control-dashboard.png` | Control room: acknowledgements, SOS queue, map, live measures |

Strip of numbers along the bottom:
- **3 apps in one:** citizen, field volunteer, control room
- **15 screens · Odia + English**
- **Works offline:** tested on a real Android phone in airplane mode
- **326 automated tests · 0 accessibility issues**

### New slide after "What we built": "Safety by design"
- Every alert is a **SIMULATED DRILL** in this prototype, and the banner is on every screen.
- **Two-person rule:** the Collector approves, the DEOC publishes. The server enforces it.
- AI text can't be approved until a person reviews it.
- Officers see only their own area, and every action is in an audit log.
- An SOS is shown as sent only after the server confirms it.

### Optional slide before "Thank you": "Roadmap"
- **v1 (built):** this PWA.
- **Pilot (6–8 weeks):** Arakhakuda VDMC and shelter committee, real SMS OTP, Odia sign-off.
- **v2:** Android app (Capacitor/Kotlin) with **ResQMesh**, phone-to-phone relay when the network is down.

## Live demo slot

Put a single slide reading **"LIVE DEMO"** where the demo happens, so the presenter can switch screens. Follow `docs/DEMO-SCRIPT.md`.
