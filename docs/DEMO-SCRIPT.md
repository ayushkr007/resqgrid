# ResQGrid live demo script

About 6 minutes for the demo, inside the pitch. Two people:

- **Driver (laptop):** control room, volunteer and shelter manager screens.
- **Phone holder:** the citizen's phone, held up to the camera or audience.

Every step below was run automatically on 12 Dec 2026: 46 of 46 checks passed (`tools/qa/checkpoint-ic2/ic3/ic4-tail.mjs`).

---

## Before going on stage (10 minutes before)

1. Laptop and phone on the **same Wi-Fi**. Phone charged, brightness up, **Do Not Disturb on**.
2. Terminal 1: `npm run dev:api` (leave it running).
3. Terminal 2: `cd web && npx vite preview --port 5173` (the built app, HTTPS, for the phone).
4. Terminal 3: `npm run demo:reset`. It must end with **READY FOR THE DEMO**. Fix anything marked FIX.
5. **Laptop browser:** open the `https://<laptop-ip>:5173/control/login` address that `demo:reset` printed, or `http://localhost:5182/control/login`. Zoom to 125% so the back row can read it.
6. **Phone:** Chrome → type the `Phone:` address in full (with `https://`). A phone that isn't logged in opens the public landing page first: tap **Access Citizen App** (or open `…/setup` directly) → log in as **9000000001** (code is on screen). Once logged in, the address opens straight on Home. Wait for **"✓ Ready to work offline"** under the green chip. Leave it on **Home**, language **ଓଡ଼ିଆ**.
7. Open the backup video on the laptop in a second window, paused at the start.

Do **not** run `demo:reset` again after the phone has logged in. If you must, log the phone in again afterwards.

---

## The 12 steps

| # | Who | Do | Say (one line) |
| --- | --- | --- | --- |
| 1 | Driver | `/control/login` → **Demo quick switch** → **DEOC Officer**. | "This is the district control room in Puri." |
| 2 | Driver | **Alerts** → open **Cyclone Daya** (draft). Point at the yellow **SIMULATED DRILL** banner and the Odia guidance marked **Reviewed**. Quick switch to **Collector** → **Approve**. Switch back to **DEOC Officer** → **Publish**. | "No warning goes out without the Collector's approval. The system enforces it: Publish is refused until it is approved." |
| 3 | Phone | Pull down to refresh Home. The red alert card appears in Odia. | "Within seconds the warning is on a villager's phone, in Odia." |
| 4 | Phone → Driver | Tap **I have received this**. Driver opens **Dashboard**: **Villages acknowledged** goes up, and the activity feed shows it. | "Officers now know who has seen the warning, and which village has not." |
| 5 | Phone | Show the **For your household · Elderly person** card at the top, then tap **Listen**. | "Guidance is personalised to the household, and can be read out loud." |
| 6 | Phone | Turn on **airplane mode**. Tap **SOS — Need help** → **Medical**, 2 people, tick elderly → **Send SOS**. **My requests** shows **Pending Sync**. | "No network, which is normal in a cyclone. The request is saved on the phone, not lost." |
| 7 | Phone → Driver | Turn airplane mode **off**. The card turns **Received** within about 10 s. Driver: the SOS appears in the **Live SOS queue** and on the map. | "As soon as there is any signal, it reaches the control room." |
| 8 | Driver | Click the SOS → **Verify and assign** → **Volunteer**. | "The officer checks it and gives it to the nearest volunteer." |
| 9 | Driver | Quick switch to **Volunteer** → open the task → **Accept task** → **On the way** → **Reached** → write "Taken to shelter" → **Mark resolved**. | "The volunteer updates the task from the field." |
| 10 | Phone | **My requests** → **Show progress**: every step with times, then **Help reached you. Stay safe.** | "The family can see that help is coming, and when it arrived." |
| 11 | Driver | Quick switch to **Shelter manager** → occupancy **180** of 400, water **Low** → **Save and mark verified now**. Switch to **DEOC Officer** → **Shelters & acks**: the shelter is **Filling**, verified just now. | "Shelter readiness is checked, not assumed." |
| 12 | Driver | **Timeline & SITREP** → **Generate SITREP** → **Print / Save as PDF**. | "And the situation report for the Collector is one click: verified actions, pending items, officers." |

Close: *"One traceable flow, from warning to acknowledgement, SOS to resolution, and the report. It works offline, in Odia, on phones people already own."*

### If the judges ask about login

On the phone: Chrome menu → **New Incognito tab** → type the same `https://…:5173` address → the landing page opens → tap **Access Citizen App** → choose a language. On the sign-in screen, point at **Emergency SOS without login**: anyone can ask for help without an account. Then enter **9000000002** → enter the on-screen code → choose the village. This is a brand-new resident signing up live. Close the Incognito tab to return to the main demo phone. (The citizen app has no Log out button on purpose: a shared family phone stays logged in for offline use.)

---

## If something goes wrong

| Problem | What to do on stage |
| --- | --- |
| Phone shows the dinosaur / "No internet" page | You typed `http://`. Retype `https://…` in full. Before stage, `demo:reset` must say READY. |
| Alert doesn't appear on the phone (step 3) | Pull down to refresh once more. Still nothing: was **Publish** clicked? (The status shows **Published**.) |
| Card shows **Could not send** | Tap **Retry**. If it asks to log in again, log in with 9000000001; the SOS is kept. |
| Card stays **Pending Sync** after airplane mode is off | Wait 10 s. Check the phone's Wi-Fi is back on, not only airplane mode off. |
| Laptop shows old data | Run `npm run demo:reset`, then log the phone in again. |
| Venue Wi-Fi blocks phone ↔ laptop | Use the laptop's hotspot, or switch to the **backup video**. |
| Anything else, more than 20 seconds | Say "let me show you the recording", play the backup video from that step. |

---

## Backup video (record once, after a clean rehearsal)

1. `npm run demo:reset`, phone logged in as in "Before going on stage".
2. Laptop: QuickTime Player → **File → New Screen Recording**. Phone: Android **Screen record** from Quick Settings.
3. Run all 12 steps at a normal pace, saying the lines.
4. Put the two recordings side by side in any editor (or play the phone one picture-in-picture). Keep it under 4 minutes.
5. Save it in two places: on the laptop (offline) and in the team drive. Keep it out of git, because the file is too large.

## Rehearsals

Do three full runs, each starting with `npm run demo:reset`. Time each one, and write down any step that stalls.

| Run | Time | Stalled at | Fixed? |
| --- | --- | --- | --- |
| 1 | | | |
| 2 | | | |
| 3 | | | |
