<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { record } from '../lib/db';
  import { trackHref } from '../lib/router.svelte';
  import { toast, undoable } from '../lib/ui.svelte';
  import { when } from '../lib/format';
  import { appleMusic, ganjoor, soundcloud, youtube } from '../lib/links';
  import { isSoundCloud, lookupLink } from '../lib/catalogue';
  import { label } from '../domain/vocab';
  import { modeById } from '../domain/dastgah';
  import { fold, hasArabicScript, trackKey } from '../domain/text';
  import { language, refOf, type Track } from '../domain/world';
  import type { AdmireEvent, ArtistEvent, MergeEvent } from '../domain/types';
  import TrackLine from '../components/TrackLine.svelte';
  import Story from '../components/Story.svelte';
  import PreviewButton from '../components/PreviewButton.svelte';

  let { id }: { id: string } = $props();
  const snap = $derived(store.snap);
  const key = $derived(snap.world.find(id) ?? id);
  const t = $derived(snap.world.tracks.get(key));
  const artist = $derived(t ? snap.world.artists.get(t.artistKey) : undefined);
  const lang = $derived(language(artist));
  const persianish = $derived(!!t && (lang === 'persian' || hasArabicScript(t.title)));

  // Stations: a SoundCloud station needs the track's id (oEmbed); a YouTube Mix needs the video id.
  let scStation = $state<string | undefined>();
  $effect(() => {
    scStation = undefined;
    const url = t?.url;
    if (url && isSoundCloud(url)) {
      lookupLink(url).then((r) => (scStation = r.soundcloudId ? `https://soundcloud.com/discover/sets/track-stations:${r.soundcloudId}` : undefined), () => {});
    }
  });
  const ytId = $derived(t?.url?.match(/[?&]v=([\w-]{11})|youtu\.be\/([\w-]{11})/)?.slice(1).find(Boolean));

  async function setLanguage(persian: boolean | null) {
    if (!t) return;
    await record<ArtistEvent>({ type: 'artist', artist: t.artist, persian });
  }
  async function setAdmire(value: 'yes' | 'no' | null) {
    if (!t) return;
    await record<AdmireEvent>({ type: 'admire', track: refOf(t), value });
  }

  // Same track under another name.
  let merging = $state(false);
  let mergeQuery = $state('');
  const candidates = $derived.by(() => {
    const q = fold(mergeQuery);
    if (!t || q.length < 2) return [];
    return [...snap.world.tracks.values()].filter((o) => o.key !== t.key && fold(`${o.artist} ${o.title}`).includes(q)).slice(0, 8);
  });
  async function mergeInto(other: Track) {
    if (!t) return;
    const from = refOf(t);
    await record<MergeEvent>({ type: 'merge', from, into: refOf(other) });
    merging = false;
    undoable(`Now one track: ${other.title}`, async () => {
      await record<MergeEvent>({ type: 'merge', from, into: null });
    });
  }
  /** Names merged into this one, which can be split off again. */
  const merged = $derived(t ? t.names.filter((n) => trackKey(n.artist, n.title) !== trackKey(t.artist, t.title)) : []);
  async function split(name: { artist: string; title: string }) {
    await record<MergeEvent>({ type: 'merge', from: refOf(name), into: null });
    toast('Split off');
  }
</script>

{#if !t}
  {#if snap.ready}<div class="empty">Nava doesn't know this track (yet). <a href="#/library">Go to the Library</a></div>{/if}
{:else}
  <article class="stack">
    <header class="head">
      {#if t.art}<img src={t.art} alt="" width="96" height="96" referrerpolicy="no-referrer" />{/if}
      <div>
        <h1 dir="auto">{t.title}</h1>
        <p class="muted" dir="auto">{t.artist}{t.album ? ` · ${t.album}` : ''}</p>
      </div>
      <PreviewButton src={t.preview} title={t.title} />
    </header>

    <Story track={t} />

    <div class="row">
      <a class="btn primary" href={`#/describe/${encodeURIComponent(t.key)}?from=chosen`}>Describe a moment</a>
    </div>

    <section aria-labelledby="listen">
      <h2 id="listen" class="sr-only">Listen</h2>
      <div class="row">
        <a class="btn small" href={soundcloud(t)} target="_blank" rel="noreferrer">SoundCloud</a>
        <a class="btn small" href={youtube(t)} target="_blank" rel="noreferrer">YouTube</a>
        <a class="btn small" href={appleMusic(t)} target="_blank" rel="noreferrer">Apple Music</a>
        {#if scStation}<a class="btn small" href={scStation} target="_blank" rel="noreferrer">SoundCloud station</a>{/if}
        {#if ytId}<a class="btn small" href={`https://www.youtube.com/watch?v=${ytId}&list=RD${ytId}`} target="_blank" rel="noreferrer">YouTube Mix</a>{/if}
        {#if persianish}<a class="btn small" href={ganjoor(t)} target="_blank" rel="noreferrer">Find the poem</a>{/if}
      </div>
    </section>

    {#if t.moments.length}
      <section class="section" aria-labelledby="said">
        <h2 id="said">What you said</h2>
        <ul class="moments">
          {#each t.moments as m (m.id)}
            <li class="card">
              <div class="spread">
                <span class="muted small">{when(m.at)}</span>
                <a class="small" href={`#/describe/${encodeURIComponent(t.key)}?m=${encodeURIComponent(m.id)}`}>Edit</a>
              </div>
              {#if m.felt.length}<p>Felt {m.felt.map(label).join(', ')}</p>{/if}
              {#if m.sounds}<p>Sounds {label(`sounds:${m.sounds}`)}</p>{/if}
              {#if m.pulls.length}<p>Pulled by {m.pulls.map(label).join(', ')}</p>{/if}
              {#if m.dastgah}<p>In {modeById(m.dastgah)?.en ?? m.dastgah}</p>{/if}
              {#if m.note}<p dir="auto">“{m.note}”</p>{/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <section class="section stack" aria-labelledby="about">
      <h2 id="about">About it</h2>
      <div>
        <p class="small">Is <span dir="auto">{t.artist}</span> Persian? {#if lang === 'persian' && artist?.persian == null}<span class="muted">(suggested by the script)</span>{/if}</p>
        <div class="row">
          <button class="chip" class:on={artist?.persian === true} aria-pressed={artist?.persian === true} onclick={() => setLanguage(artist?.persian === true ? null : true)}>Persian</button>
          <button class="chip" class:on={artist?.persian === false} aria-pressed={artist?.persian === false} onclick={() => setLanguage(artist?.persian === false ? null : false)}>Other</button>
        </div>
      </div>
      <div>
        <p class="small">Do you admire it as music?</p>
        <div class="row">
          <button class="chip" class:on={t.admire === 'yes'} aria-pressed={t.admire === 'yes'} onclick={() => setAdmire(t.admire === 'yes' ? null : 'yes')}>yes</button>
          <button class="chip" class:on={t.admire === 'no'} aria-pressed={t.admire === 'no'} onclick={() => setAdmire(t.admire === 'no' ? null : 'no')}>not really</button>
        </div>
      </div>

      <div>
        {#if merged.length}
          <p class="small">Also known as:</p>
          <ul class="plain">
            {#each merged as n (`${n.artist}|${n.title}`)}
              <li class="spread"><span dir="auto">{n.artist} – {n.title}</span><button class="ghost small" onclick={() => split(n)}>Split off</button></li>
            {/each}
          </ul>
        {/if}
        {#if merging}
          <div class="stack">
            <input type="search" bind:value={mergeQuery} placeholder="Find the same track under another name" aria-label="Find the same track under another name" dir="auto" />
            <ul class="plain">
              {#each candidates as c (c.key)}
                <li><TrackLine track={c} href={trackHref(c.key)}><button class="small" onclick={() => mergeInto(c)}>Same track</button></TrackLine></li>
              {/each}
            </ul>
            <button class="ghost small" onclick={() => (merging = false)}>Cancel</button>
          </div>
        {:else}
          <button class="small" onclick={() => (merging = true)}>Same track as another…</button>
        {/if}
      </div>
    </section>
  </article>
{/if}

<style>
  .head { display: flex; gap: 1rem; align-items: center; }
  .head > div { flex: 1; min-width: 0; }
  .head img { border-radius: 12px; flex: none; object-fit: cover; }
  .head h1 { margin-bottom: 0.25rem; overflow-wrap: anywhere; }
  .moments { list-style: none; padding: 0; margin: 0; display: grid; gap: 0.75rem; }
  .moments p { margin: 0 0 0.25rem; }
  .plain { list-style: none; margin: 0; padding: 0; }
  .plain li { padding: 0.25rem 0; }
</style>
