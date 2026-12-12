# AGENTS.md: development rules for Nava (نوا)

Nava is a personal, single-user listening companion: it captures what you play (Web Scrobbler → a
receiver on your NAS), helps you notice and describe what moves you, and finds more of it.
Svelte 5 + TypeScript + Vite + Dexie, a PWA on GitHub Pages at `/nava/`, one PHP file on the NAS.

## Hard do-nots (only an owner decision, recorded in DECISIONS.md, changes one)

- **No required paid services, Nava accounts, analytics or runtime AI.** Allow only the owner's NAS,
  Apple catalogue search and lookup, SoundCloud, YouTube and Spotify oEmbed, their approved artwork
  hosts, and user-opened official players for those three providers and Apple Music. See DECISIONS.md.
  Never inject provider HTML, autoplay, count an opened player as a play or play raw catalogue audio.
  No Last.fm or ListenBrainz dependency. Reflection is a copy-ready prompt, never an API call.
- **No gamification or guilt copy.** No streaks, points, badges, goals, quotas, expiry, caps or
  notifications. Never infer guilt; "admire it as music?" is a neutral judgement.
- **Never overstate self-understanding.** No "you are…", "you love…". Say "in what you've described
  so far…", name the tracks behind any claim, no percentages on small numbers, never a p-value.
- **No emotion inferred from audio or metadata.** Only your own words and your own behaviour.
- **Never lose data silently.** Both streams are append-only; nothing is edited in place or deleted
  (edits are newer events, removals are tombstones). Anything unreadable is counted and shown.
- **The receiver only touches `web/nava/` and the `nava-data` shared folder** outside the web root.
  It never falls back to writing elsewhere. The deploy script refuses any destination not named
  `nava` and never touches another app's files, config or PHP profile.
- **Never sign in to DSM or any account with the owner's password.** NAS changes go through the
  mounted `web` share; DSM steps are the owner's.
- Dev ports 5491 (dev) and 4491 (preview). Never 5173–5184, 5291, 5391. Never run commands in
  sibling projects.

## Data model (src/domain/types.ts)

- Two streams, on every device and on the NAS: `ws` (raw Web Scrobbler webhook bodies; the receiver
  id is `YYYY-MM:offset`) and `events` (everything authored in Nava, random ids, `v: 1`).
- Merging is a union by id. Same field edited twice: newest wins (`at`, then id).
- **Events store TrackRefs, never derived keys**: keys (`text.ts`) are recomputed on every fold so
  normalisation can improve without migrating anything.
- Play ids come from content (start time + artist + title), so a webhook sent twice counts once.
- Everything shown is derived in `buildWorld` → `allSignals` → `inbox`/Lab/Explore. Pure functions,
  tested in `tests/unit`.

## Insight honesty (r-honest-insights)

- The unit is the **track**: its attributes are the union of its moments' words. One looped track
  counts once. A claim about co-occurring feelings and sound must use the same moment. Treat
  unanswered questions as unknown. Only listener-confirmed artist and mode labels count.
- **The Lab uses only tracks you found yourself.** Tracks first met through Explore (`fromExplore`)
  are excluded from portrait, stand-outs, questions and the copyable prompt. Record first contact
  on opening a suggestion or giving a verdict. Keep this separate from actual listening.
- Counts are phrased "of the tracks you described" and every Lab screen states its coverage.
- Stand-outs: Fisher's exact test, two-sided p < 0.05, ≥ 5 tracks per side. *Noticed* until the
  same direction shows on ≥ 5 new tracks per side added after it was noticed (*held up*). The Lab
  shows the comparison count and warns about chance and repeated checks.
- Lasting vs crush compares only tracks that had a repeat, using words given **before** the outcome
  was known; later words are listed as hindsight.
- Questions show *leaning* only on an exact sign test (≥ 5 items, two-sided p < 0.05); otherwise counts.
- Signals that rest on silence (return, crush, faded) skip capture gaps (`coverage`).

## UI

- Phone-first (390×844), tap targets ≥ 44 px on touch, no sideways scroll, UK English.
- Persian and Latin text: `dir="auto"` on every user or catalogue string; never script detection
  for layout. Chip order never changes. Nothing from the past shows on the moment card before saving.

## Checks

`npm run check`, `npm test` (unit, including sync against the real receiver), `npm run test:php`,
`npm run build`, `npm run test:e2e` (Chromium + mobile WebKit with provider stubs). CI runs all of them before deploying.
