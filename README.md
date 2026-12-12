# Nava (نوا)

[Open Nava](https://ethan-ghoreishi.github.io/nava/) to hear a song, notice what caught your
attention and compare it with something unfamiliar. It works without a Nava account, analytics,
a paid subscription or runtime AI. Automatic history needs the receiver below.

## Everyday listening

1. Listen normally. For capture, use a supported browser tab with
   [Web Scrobbler](https://github.com/web-scrobbler/web-scrobbler/wiki/Webhook-API).
   Try Spotify Web on Mac and SoundCloud in an iPhone Safari tab. Check **Settings → Capture health**
   after the first track. Native apps, Home Screen players and embedded previews can leave gaps.
2. Mark ♥ if something moves you. Or do nothing. **Now** brings back repeats and returns.
   On a fresh installation choose **Find a song** or paste a public track link.
3. **Describe a moment** takes one answer and Save. Try “Mixed” to name what put you off.
   Enjoying a song and admiring it are separate questions. More detail is optional.
4. **Lab** offers a question with named examples. **Explore → Further afield** offers a short
   comparison across artists. Keep an interesting track to hear in full. Skip the rest freely.

**Playback.** Tap Preview or a provider button, then the player's Play control. The player stays
open as you move around. If capture supplied no playable address, **Find preview** looks for the
same artist and title on Apple. The version can differ. On a track, paste the full public
SoundCloud, YouTube or Spotify address to choose a recording. Providers decide whether a track
plays in full, previews or opens elsewhere. Opening a player never adds a play. Use **Add as played**
only for a listen missing from capture.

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
   *that* device → **Add Webhook**. Allow Web Scrobbler on the music sites you use and allow delivery to the receiver.
6. **Tailscale on the iPhone**: on-demand / always on. Treat failed webhook deliveries as gaps.

## Privacy and recovery

- History and notes live in IndexedDB and sync to the NAS when configured. The app token stays in
  this browser's settings and travels in an HTTPS header. Check the exact receiver name before saving.
  The write-only webhook URL can appear in logs. Keep both secrets private.
  [Browser storage is shared by origin](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Basic_Terminology).
  Trust all code published on the same GitHub Pages host. A project path cannot isolate credentials.
- Searching, finding a preview and opening Explore send search terms, artists or IDs to Apple.
  Link lookup and artwork contact approved providers. An opened player can see the browser,
  referring origin and chosen recording. Review copied prompts before sharing them.
- The receiver stores raw events as plain JSON lines outside the web root. Include
  `nava-data` in private, independent NAS backups. Keep a separate secure copy of the config.
  Never commit exports, tokens, raw logs or host mappings.
- On a fresh device, connect to the same receiver and check the last capture and pending counts.
  Export before clearing browser storage, especially if sync is paused. Import adds missing IDs
  locally. Imported journal events sync to the NAS. Imported raw webhooks stay local.
- If a log is truncated or missing, stop and preserve the remaining copies. Restore the original
  monthly files with byte offsets intact from backup. Do not edit or reorder the logs. Sync cannot
  reconstruct a missing webhook or detect every change to historical files.

See [Decisions](DECISIONS.md) for evidence limits and provider choices.

## Develop

```sh
npm ci
npm run dev        # http://localhost:5491
npm run check
npm test           # includes sync with an isolated local PHP 8 receiver
npm run test:php   # requires PHP cURL, pcntl and POSIX
npm run build
npx playwright install chromium webkit
npm run test:e2e   # Chromium + iPhone WebKit, every API stubbed
```

Pushing to `main` runs checks and deploys the app to GitHub Pages. The receiver deploy is separate.
