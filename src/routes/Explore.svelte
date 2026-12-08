<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { record } from '../lib/db';
  import { trackHref } from '../lib/router.svelte';
  import { clock, errorText, toast } from '../lib/ui.svelte';
  import { plural } from '../lib/format';
  import { artistSongs, searchApple } from '../lib/catalogue';
  import { appleMusic, soundcloud, youtube } from '../lib/links';
  import { artistKey } from '../domain/text';
  import { persianVsOther } from '../domain/lab';
  import { rediscover } from '../domain/life';
  import { cameFromExplore, guidedSeeds, guidedVsWildcard, hitRates, MIN_BASELINE, threadOrder, toHear, wildcardSeed, type ArtistSeed, type ThreadId } from '../domain/explore';
  import { refOf } from '../domain/world';
  import type { AppleSong } from '../domain/parse';
  import type { DismissEvent, VerdictEvent } from '../domain/types';
  import TrackLine from '../components/TrackLine.svelte';
  import PreviewButton from '../components/PreviewButton.svelte';

  const snap = $derived(store.snap);
  const standOutWords = $derived(
    persianVsOther(snap.world)
      .standOuts.filter((s) => !snap.world.notMe.has(s.id))
      .sort((a, b) => (a.status === b.status ? 0 : a.status === 'held-up' ? -1 : 1))
      .map((s) => s.word),
  );
  const seeds = $derived(guidedSeeds(snap.world, snap.signals, clock.now, standOutWords));
  let artistIndex = $state(0);
  const artistSeed = $derived(seeds.artists.length ? seeds.artists[artistIndex % seeds.artists.length] : undefined);
  let wild = $state<ArtistSeed | undefined>();
  $effect(() => {
    if (!wild && snap.ready) wild = wildcardSeed(snap.world, Math.random);
  });

  // Suggestions per thread and seed, fetched once (the catalogue is cached for a week).
  type Load = { status: 'loading' | 'ready' | 'error'; songs: AppleSong[]; error?: string };
  let loads = $state<Record<string, Load>>({});
  function load(id: string, fetcher: () => Promise<AppleSong[]>) {
    if (loads[id]) return;
    loads[id] = { status: 'loading', songs: [] };
    fetcher().then(
      (songs) => (loads[id] = { status: 'ready', songs }),
      (err) => (loads[id] = { status: 'error', songs: [], error: errorText(err) }),
    );
  }
  async function byArtist(name: string): Promise<AppleSong[]> {
    const k = artistKey(name);
    const hits = await searchApple(name, 15);
    const match = hits.find((h) => artistKey(h.artist) === k);
    return match?.artistId ? artistSongs(match.artistId, 60) : hits.filter((h) => artistKey(h.artist) === k);
  }
  async function byMode(en: string, fa: string): Promise<AppleSong[]> {
    const [a, b] = await Promise.all([searchApple(en, 25), searchApple(fa, 25)]);
    const seen = new Set<number>();
    return [...a, ...b].filter((s) => !seen.has(s.appleId) && seen.add(s.appleId));
  }

  const modeKey = $derived(seeds.mode ? `mode:${seeds.mode.mode.id}` : '');
  const artistKeyId = $derived(artistSeed ? `artist:${artistSeed.artist}` : '');
  const wildKey = $derived(wild ? `wildcard:${wild.artist}` : '');
  $effect(() => {
    if (seeds.mode) load(modeKey, () => byMode(seeds.mode!.mode.en, seeds.mode!.mode.fa));
  });
  $effect(() => {
    if (artistSeed) load(artistKeyId, () => byArtist(artistSeed.artist));
  });
  $effect(() => {
    if (wild) load(wildKey, () => byArtist(wild!.artist));
  });

  /** Not yet known to Nava, and no verdict yet. */
  const fresh = (songs: AppleSong[]) => songs.filter((s) => !snap.world.tracks.has(snap.world.keyOf(s))).slice(0, 6);

  const rates = $derived(hitRates(snap.world));
  const order = $derived(threadOrder(rates));
  const baseline = $derived(guidedVsWildcard(rates));
  const proven = $derived(cameFromExplore(snap.world, snap.signals));
  const waiting = $derived(toHear(snap.world));
  const faded = $derived(rediscover(snap.world, snap.signals));

  interface Thread {
    id: ThreadId;
    title: string;
    because: string;
    key: string;
    again?: () => void;
  }
  const threads = $derived.by(() => {
    const out: Thread[] = [];
    for (const id of order) {
      if (id === 'mode' && seeds.mode) out.push({ id, title: `Same mode: ${seeds.mode.mode.en} · ${seeds.mode.mode.fa}`, because: `Because ${seeds.mode.because}.`, key: modeKey });
      if (id === 'artist' && artistSeed)
        out.push({ id, title: `More from ${artistSeed.artist}`, because: `Because ${artistSeed.because}.`, key: artistKeyId, again: seeds.artists.length > 1 ? () => artistIndex++ : undefined });
      if (id === 'wildcard' && wild)
        out.push({ id, title: `Wildcard: ${wild.artist}`, because: 'Picked at random from what you played. It shows whether the guided threads do better than chance.', key: wildKey, again: () => (wild = wildcardSeed(snap.world, Math.random)) });
    }
    return out;
  });

  async function verdict(song: AppleSong, thread: ThreadId, keep: boolean, because: string) {
    await record<VerdictEvent>({ type: 'verdict', track: refOf(song), thread, keep, because });
    if (keep) toast('Kept: it waits under “To hear in full”.');
  }
  async function heard(id: string) {
    await record<DismissEvent>({ type: 'dismiss', key: `tohear:${id}` });
  }
</script>

<h1>Explore</h1>

{#if snap.ready && !threads.length}
  <p class="empty">Explore grows from what you've told Nava. Start with <a href="#/seed">the songs that made you</a>, or let a few plays be captured.</p>
{/if}

{#each threads as th (th.id)}
  {@const l = loads[th.key]}
  <section class="section card stack" aria-labelledby={`th-${th.id}`}>
    <div class="spread">
      <h2 id={`th-${th.id}`} dir="auto">{th.title}</h2>
      {#if rates[th.id].total}<span class="muted small">kept {rates[th.id].kept} of {rates[th.id].total}</span>{/if}
    </div>
    <p class="small muted">{th.because}</p>
    {#if !l || l.status === 'loading'}
      <p class="small muted">Looking in Apple's catalogue…</p>
    {:else if l.status === 'error'}
      <p class="small" role="alert">{l.error}</p>
    {:else if !fresh(l.songs).length}
      <p class="small muted">Nothing new here for now.</p>
    {:else}
      <ul class="plain">
        {#each fresh(l.songs) as s (s.appleId)}
          <li>
            <TrackLine track={s} sub={[s.album, s.released].filter(Boolean).join(' · ')}>
              <PreviewButton src={s.preview} title={s.title} />
            </TrackLine>
            <div class="row verdicts">
              <button class="small primary" onclick={() => verdict(s, th.id, true, th.because)} aria-label={`Keep ${s.title}`}>Keep</button>
              <button class="small" onclick={() => verdict(s, th.id, false, th.because)} aria-label={`${s.title}: not for me`}>Not for me</button>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
    {#if th.again}<div class="row"><button class="ghost small" onclick={th.again}>{th.id === 'wildcard' ? 'Another wildcard' : 'Another artist'}</button></div>{/if}
  </section>
{/each}

{#if threads.length}
  <p class="small muted">Previews and catalogue from <a href="https://music.apple.com" target="_blank" rel="noreferrer">Apple Music</a>.</p>
{/if}

{#if waiting.length}
  <section class="section" aria-labelledby="tohear">
    <h2 id="tohear">To hear in full</h2>
    <ul class="plain">
      {#each waiting as w (w.verdict.id)}
        <li>
          <TrackLine track={w.track} href={trackHref(w.track.key)} />
          <div class="row verdicts">
            <a class="btn small" href={soundcloud(w.track)} target="_blank" rel="noreferrer">SoundCloud</a>
            <a class="btn small" href={youtube(w.track)} target="_blank" rel="noreferrer">YouTube</a>
            <a class="btn small" href={appleMusic(w.track)} target="_blank" rel="noreferrer">Apple Music</a>
            <button class="ghost small" onclick={() => heard(w.verdict.id)}>Heard it</button>
          </div>
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if faded.length}
  <section class="section" aria-labelledby="rd">
    <h2 id="rd">Rediscover</h2>
    <p class="small muted">Your own: once played again and again, silent for half a year.</p>
    <ul class="plain">
      {#each faded.slice(0, 6) as t (t.key)}
        <li><TrackLine track={t} href={trackHref(t.key)} sub={plural(t.plays.length, 'play')}><a class="btn small" href={soundcloud(t)} target="_blank" rel="noreferrer">Listen</a></TrackLine></li>
      {/each}
    </ul>
  </section>
{/if}

<section class="section stack" aria-labelledby="working">
  <h2 id="working">Is it working?</h2>
  <p class="small">
    {#if baseline.verdict === 'too-few'}
      Guided threads: kept {baseline.guided.kept} of {baseline.guided.total}. Wildcard: kept {baseline.wildcard.kept} of {baseline.wildcard.total}. Nava compares them once each has {MIN_BASELINE} verdicts.
    {:else if baseline.verdict === 'unclear'}
      Guided threads: kept {baseline.guided.kept} of {baseline.guided.total}; wildcard: {baseline.wildcard.kept} of {baseline.wildcard.total}. So far the difference could be luck.
    {:else if baseline.verdict === 'guided-better'}
      Guided threads are doing better than the wildcard: kept {baseline.guided.kept} of {baseline.guided.total}, against {baseline.wildcard.kept} of {baseline.wildcard.total}.
    {:else}
      The wildcard is doing better than the guided threads: kept {baseline.wildcard.kept} of {baseline.wildcard.total}, against {baseline.guided.kept} of {baseline.guided.total}. What Nava has learned isn't helping discovery yet.
    {/if}
  </p>
  {#if proven.length}
    <p class="small">{plural(proven.length, 'kept suggestion')} went on to become yours (played again and again, or lasting):
      {#each proven.slice(0, 5) as t, i (t.key)}<a href={trackHref(t.key)} dir="auto">{t.title}</a>{i < Math.min(proven.length, 5) - 1 ? ', ' : ''}{/each}.</p>
  {/if}
</section>

<style>
  .plain { list-style: none; margin: 0; padding: 0; }
  .plain li { padding: 0.4rem 0; }
  .plain li + li { border-top: 1px solid var(--line); }
  .verdicts { margin: 0.35rem 0 0 calc(48px + 0.75rem); }
  .card h2 { margin: 0; font-size: 1.1rem; }
</style>
