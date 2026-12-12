# Decisions

Durable record of non-obvious choices. Newest first.

## Direct listening and evidence from the first song (2026-12-12)

The owner authorised a redesign including embedded playback with no compulsory paid platform or runtime API.
That changes the earlier provider restriction. Nava can open one official Apple Music, SoundCloud, YouTube
or Spotify player on request. Spotify oEmbed and its artwork host join the existing metadata allowlist.
Frame hosts are restricted by CSP. Each player can contact its own services. An open player records
no listen. An Explore preview does record where the song was first encountered.

The December 8 build grew from a capture system into a journal and then a comparison tool.
Its strongest feature was asking about a repeat after the fact. Its weakest was making the first
reward depend on seeding a list, then waiting for enough observations. Keep the append-only model,
the language support and the optional detail. Shorten the first visit to hearing one familiar song,
saving a reaction and getting a specific question. Separate enjoyment on this listen from admiration
for the piece. A dislike can be as useful as a favourite. A repeat may just be a playlist.

- A captured track without a playable link offers a deliberate search. Artist and title must match
  after normalisation. The recording may differ. Attach a public link for a specific version.
- Explore can start with six listening questions and 18 hand-picked recordings. Where possible,
  start with an aspect the listener picked out. Skip familiar artists here. Keep the familiar artist,
  mode and random suggestions separate. An optional verdict is selected feedback. The more useful
  follow-up is whether a kept track subsequently recurs in captured plays.
- Only an explicit tag places an artist in a comparison. A title can suggest a mode for confirmation.
  Sound and feeling must coincide in one moment. Unanswered admiration stays unknown. Experiments
  stay separate from track counts. Edits cannot supply hindsight as early evidence. Repeated testing,
  partial capture and self-selection limit every comparison. A repeated direction remains exploratory.
- Keep the single receiver. A heartbeat no longer folds both histories. Re-evaluate time-sensitive
  signals on day changes. Check acknowledgements, page progress, incomplete lines and imports.
  Synchronisation cannot recover missing NAS history on its own. Keep independent backups.

### Playback evidence and limits

[Apple's catalogue terms](https://performance-partners.apple.com/search-api) constrain promotional
assets. Use the [official player](https://artists.apple.com/support/1117-apple-music-marketing-tools)
for previews. A [SoundCloud widget](https://developers.soundcloud.com/docs/api/html5-widget)
can support a longer listen. [Spotify embeds](https://developer.spotify.com/personal/documentation/embeds/tutorials/troubleshooting)
can be limited to clips. [YouTube](https://developers.google.com/youtube/player_parameters) uses
[privacy-enhanced mode](https://support.google.com/youtube/answer/171780?expand=PrivacyEnhancedMode&hl=en).
Providers control availability. Always offer a direct link. No user account or provider SDK is required by Nava.

Browser checks can establish that a sample starts and track information arrives. They cannot validate
background audio on a physical phone, every catalogue licence, emotional resonance or discovery quality.
A useful follow-up is whether a song from Further afield returns naturally and whether a question
changes what the listener notices. There is no engagement target.

## The Mac reaches the receiver on home Wi-Fi, without Tailscale (2026-12-08)

The owner doesn't want Tailscale on the Mac, which never leaves home Wi-Fi. The app is HTTPS, so the
receiver needs an HTTPS name with a valid certificate: `http://192.168.0.20` is mixed content, and
`https://192.168.0.20` has DSM's self-signed certificate. DSM's QuickConnect name has a Let's Encrypt
certificate that Synology renews, presented on the LAN for that name; one `/etc/hosts` line (already
there for Systema) points it at the NAS. The CSP allows `https://*.direct.quickconnect.to` so the id
stays out of this public repo. The `.ts.net` certificate in DSM expired in October; it doesn't matter,
because Tailscale serve terminates HTTPS on the tailnet with its own. Nothing on the NAS changed.

## Nava v3: capture through the NAS, honest insights, discovery with a baseline (2026-12-08)

- **Capture: Web Scrobbler's webhook → a PHP receiver on the owner's NAS**, over Tailscale. The webhook also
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
- **Device recovery**: append-only streams merged by id; push until acknowledged, pull from cursors.
  A refused event is kept and listed, never retried for ever.
- **Discovery: Apple's iTunes Search** (keyless, CORS, 30-second previews, good Persian coverage in the
  GB store). A wildcard thread is the baseline that shows whether guided suggestions help.
- **Honesty (owner refinements)**: Lab excludes Explore-originated tracks; selection bias and coverage
  stated; lasting vs crush uses only words given before the outcome; no guilt inference ("share it?"
  dropped; "admired vs returned-to" is plain counts); never "you are".
- **Cut**: Listening Room, monthly letter, night vs day, custom questions, Ganjoor same-poem, Wikidata,
  Back Tap, renaming findings, receiver encryption, platform-radio thread (buttons on the track page).
