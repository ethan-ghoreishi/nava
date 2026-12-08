# Decisions

Durable record of non-obvious choices. Newest first.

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
