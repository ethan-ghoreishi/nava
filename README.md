# Nava (نوا)

A private listening companion. Nava captures what you play, helps you notice and put into words what
moves you, and finds more of it, so that over the years you know your musical self a little better.

- **Now**: what's playing, ♥ *this moved me*, and moments waiting to be described (repeats, returns, ♥).
- **Library**: your listening life, built from captured plays. No input needed.
- **Lab**: what your own words add up to, tested honestly.
- **Explore**: suggestions seeded by what Nava has learned, with 30-second previews and a keep/not-for-me verdict.

No accounts, no analytics, no AI, no paid services. App: https://ethan-ghoreishi.github.io/nava/

## Set up capture (once, about 15 minutes)

1. **Mount the NAS `web` share** on the Mac: Finder → Go → Connect to Server → `smb://192.168.0.20` → `web`.
2. **Create the data folder** in DSM: Control Panel → Shared Folder → Create → name `nava-data`.
   Permissions: give the **http** group **Read/Write**. (Nava stores nothing inside `web`.)
3. **Deploy the receiver**: `./scripts/deploy-nas.sh`. It copies one file to `web/nava/` and creates
   `web/nava/nava-config.php` with a new token (it never overwrites an existing one).
4. **In Nava → Settings**, enter the token (open `nava-config.php` to copy it; Universal Clipboard gets
   it to the iPhone) and tap **Save and test**: it must say the receiver *can store your listening*.
   - **iPhone**: keep the Tailscale address (`https://ds220plus.taild1d1f7.ts.net/nava/nava.php`).
   - **Mac at home, no Tailscale**: `https://<your-id>.direct.quickconnect.to/nava/nava.php`, with
     `192.168.0.20 <your-id>.direct.quickconnect.to` in `/etc/hosts` (the same line Systema uses; DSM
     presents a valid QuickConnect certificate on the LAN for that name). Chrome asks once for
     local-network access; Safari doesn't.
5. **In Web Scrobbler** on each device (only after step 4 says it can store): its settings →
   **Accounts** → **Webhook** → Application name `Nava`, API URL = the webhook URL Settings shows on
   *that* device → **Add Webhook**. Web Scrobbler must be allowed on every website.
6. **Tailscale on the iPhone**: on-demand / always on. Web Scrobbler doesn't resend a play the NAS missed.

Listen to SoundCloud (or YouTube) in a **Safari tab** (not the SoundCloud app or a Home Screen web app:
extensions don't run there).

## Develop

```sh
npm install
npm run dev        # http://localhost:5491
npm test           # unit tests, incl. sync against the real receiver (needs PHP 8)
npm run test:php   # receiver tests
npm run test:e2e   # Chromium + iPhone WebKit, every API stubbed
```

Pushing to `main` runs every check and deploys to GitHub Pages.
