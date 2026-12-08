# Decisions

Durable record of non-obvious choices. Newest first.

## The Mac reaches the receiver on home Wi-Fi, without Tailscale (2026-12-08)

The owner doesn't want Tailscale on the Mac, which never leaves home Wi-Fi. The app is HTTPS, so the
receiver needs an HTTPS name with a valid certificate: `http://192.168.0.20` is mixed content, and
`https://192.168.0.20` has DSM's self-signed certificate. DSM's QuickConnect name has a Let's Encrypt
certificate that Synology renews, presented on the LAN for that name; one `/etc/hosts` line (already
there for Systema) points it at the NAS. The CSP allows `https://*.direct.quickconnect.to` so the id
stays out of this public repo. The `.ts.net` certificate in DSM expired in October; it doesn't matter,
because Tailscale serve terminates HTTPS on the tailnet with its own. Nothing on the NAS changed.

## Nava v3: capture through the NAS, honest insights, discovery with a baseline (2026-12-08)

- **Capture: Web Scrobbler's webhook → a PHP receiver on the owner's NAS**, over Tailscale. Last.fm
  made every read Pro-only on 1 Dec 2026; ListenBrainz reads hit an anti-bot check. The webhook also
  carries ♥ from Web Scrobbler's popup, so a moment can be marked without leaving the music. Verified
  on the owner's iPhone: SoundCloud in Safari scrobbles with the screen locked.
- **A scoped exception to "no backend"**, as Hess and Systema have: one PHP file, append-only monthly
  JSONL logs, data in the `nava-data` shared folder outside the web root (owner requirement). Practice
  Compass's "never a NAS backend" rule is that app's own.
- **Two tokens, one to type.** The app token travels in `X-Nava-Token`; the webhook's write-only key
  is `sha256("nava-scrobble:" + token)[:24]` in the URL (Web Scrobbler can't send headers), so Nava can
  show the webhook URL and the key can't read anything.
- **App-facing errors are HTTP 200 with ok:false**: DSM's nginx replaces error bodies and drops CORS
  headers (learned in Systema). The webhook gets real status codes: Web Scrobbler counts only 200.
- **Sync = backup**: append-only streams merged by id; push until acknowledged, pull from cursors.
  A refused event is kept and listed, never retried for ever.
- **Discovery: Apple's iTunes Search** (keyless, CORS, 30-second previews, good Persian coverage in the
  GB store). A wildcard thread is the baseline that shows whether guided suggestions help.
- **Honesty (owner refinements)**: Lab excludes Explore-originated tracks; selection bias and coverage
  stated; lasting vs crush uses only words given before the outcome; no guilt inference ("share it?"
  dropped; "admired vs returned-to" is plain counts); never "you are".
- **Cut**: Listening Room, monthly letter, night vs day, custom questions, Ganjoor same-poem, Wikidata,
  Back Tap, renaming findings, receiver encryption, platform-radio thread (buttons on the track page).
