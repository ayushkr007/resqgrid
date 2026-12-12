# Running ResQGrid on the demo phone

Offline mode, "Install app" and GPS only work on a **secure origin** (HTTPS, or localhost). The phone reaches the laptop over plain `http://<laptop-ip>:5173`, so it needs one of the two setups below.

Test with the Phase 0 check page first:

```bash
npm run https-check
```

It prints a `Phone:` address such as `http://172.24.14.41:5173`. Use **port 5173** for everything — the real app uses the same port, so this setup only has to be done once.

## Option 0 (recommended): local HTTPS certificate — no USB, no internet

The laptop serves real HTTPS with a certificate made by `openssl` (already on macOS/Linux). The phone trusts it after a one-time install.

1. On the laptop: `bash tools/https-check/make-certs.sh` (re-run whenever the laptop's Wi-Fi IP changes; the phone keeps the same certificate).
2. `npm run https-check` — it prints two phone addresses.
3. On the phone, open **step 1**: `http://<laptop-ip>:5174` → **Download certificate**.
4. Install it: **Settings → Security and privacy → More security settings → Install from device storage → CA certificate** → choose `resqgrid-ca.crt`. (Menu names vary by brand; search Settings for "CA certificate". Android may ask for a screen lock.)
5. Fully close Chrome, reopen, and open **step 2**: `https://<laptop-ip>:5173`. The check page must show **Ready**.

Safety: the certificate is limited to localhost and private Wi-Fi addresses (10.x, 172.16–31.x, 192.168.x) and expires in 30 days. Remove it after the hackathon (Settings → … → User certificates). The CA private key stays in `.certs/` on the laptop and is never committed or served.

## Option A: Chrome flag on the demo phone

Works on local Wi-Fi with no internet. Only the phone where the flag is set can use it.

1. Laptop and phone on the **same Wi-Fi**. Note the laptop's address from the `Phone:` line.
   - The laptop's IP changes when the network changes. Re-check it at the venue.
2. On the Android phone, open Chrome and go to `chrome://flags`.
3. Search **"Insecure origins treated as secure"** (`#unsafely-treat-insecure-origin-as-secure`).
4. Enter the laptop address exactly, e.g. `http://172.24.14.41:5173`. Several addresses can be separated by commas.
5. Set the flag to **Enabled**, tap **Relaunch**.
6. Open the same address. The check page must show **Ready**.
7. Offline test: open once, turn on airplane mode, tap **Reload page**. The page must still open.

If the page does not load at all: check the laptop firewall allows incoming connections for Node, and that the Wi-Fi does not isolate clients (common on venue and hotel Wi-Fi — use a phone hotspot from a second phone instead).

## Option B (backup): HTTPS tunnel

Gives a real `https://` link that any phone can open, but needs internet at the venue.

```bash
brew install cloudflared                          # macOS, once
npm run https-check                               # terminal 1
cloudflared tunnel --url http://localhost:5173    # terminal 2
```

Open the `https://….trycloudflare.com` link it prints. The link changes every run.

For the real app, later phases run the **built** app (`vite build` + `vite preview`) behind the same tunnel, because Service Workers are only active in the production build.

## Phase 0 done when

- [ ] Check page shows **Ready** on the demo phone (Option A)
- [ ] Page still opens in airplane mode
- [ ] GPS test shows a location
- [ ] Odia sample text shows letters, not boxes
- [ ] Option B tested once (if internet is available)
