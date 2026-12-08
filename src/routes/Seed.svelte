<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { record } from '../lib/db';
  import { go, trackHref } from '../lib/router.svelte';
  import { searchApple } from '../lib/catalogue';
  import { errorText, undoable } from '../lib/ui.svelte';
  import { plural } from '../lib/format';
  import { refOf } from '../domain/world';
  import type { SeedEvent, TrackRef } from '../domain/types';
  import { seedSearch } from '../lib/ui.svelte';
  import TrackLine from '../components/TrackLine.svelte';
  import PreviewButton from '../components/PreviewButton.svelte';
  import LinkAdder from '../components/LinkAdder.svelte';

  const snap = $derived(store.snap);
  // Kept outside the page: describing a song and coming back must not lose the search.
  const s = seedSearch;
  let busy = $state(false);
  let error = $state('');

  const seeds = $derived([...snap.world.tracks.values()].filter((t) => t.seed).sort((a, b) => (b.seed ?? 0) - (a.seed ?? 0)));
  const isSeed = (ref: TrackRef) => !!snap.world.tracks.get(snap.world.keyOf(ref))?.seed;

  async function search(e: SubmitEvent) {
    e.preventDefault();
    if (!s.term.trim()) return;
    busy = true;
    error = '';
    try {
      s.results = await searchApple(s.term);
      s.searched = s.term.trim();
    } catch (err) {
      error = errorText(err);
    } finally {
      busy = false;
    }
  }

  async function add(ref: TrackRef) {
    await record<SeedEvent>({ type: 'seed', track: refOf(ref) });
    // Describe it straight away while it's fresh; every row is optional.
    go(`/describe/${encodeURIComponent(store.snap.world.keyOf(ref))}?from=seed&back=${encodeURIComponent('/seed')}`);
  }

  async function remove(ref: TrackRef) {
    await record<SeedEvent>({ type: 'seed', track: refOf(ref), removed: true });
    undoable('Taken off the list', async () => {
      await record<SeedEvent>({ type: 'seed', track: refOf(ref) });
    });
  }
</script>

<h1>Songs that made you</h1>
<p class="muted">Gather the music that shaped you, old or new. Search in Persian or Latin script, or paste a link. Each one plays a 30-second preview while you say, if you like, what it does to you.</p>

<form class="row search" onsubmit={search} role="search">
  <input type="search" bind:value={s.term} placeholder="Artist, song, or a mode like Dashti or دشتی" aria-label="Search Apple Music's catalogue" dir="auto" />
  <button class="primary" disabled={busy}>{busy ? 'Searching…' : 'Search'}</button>
</form>
{#if error}<p role="alert">{error}</p>{/if}

{#if s.results.length}
  <ul class="plain results" aria-label="Search results">
    {#each s.results as r (r.appleId)}
      <li>
        <TrackLine track={r} sub={[r.album, r.released].filter(Boolean).join(' · ')}>
          <PreviewButton src={r.preview} title={r.title} />
          {#if isSeed(r)}
            <span class="chip on" aria-label="Added">Added</span>
          {:else}
            <button onclick={() => add(r)} aria-label={`Add ${r.title}`}>Add</button>
          {/if}
        </TrackLine>
      </li>
    {/each}
  </ul>
  <p class="small muted">Previews and catalogue from <a href="https://music.apple.com" target="_blank" rel="noreferrer">Apple Music</a>.</p>
{:else if s.searched && !busy}
  <p class="empty">Nothing for “{s.searched}” in Apple's catalogue. Try another spelling or script, or paste a link.</p>
{/if}

<details class="section">
  <summary>Paste a SoundCloud or YouTube link</summary>
  <div class="pad"><LinkAdder action="Add" onadd={add} /></div>
</details>

<section class="section" aria-labelledby="yours">
  <h2 id="yours">Your list {seeds.length ? `(${seeds.length})` : ''}</h2>
  {#if seeds.length}
    <ul class="plain">
      {#each seeds as t (t.key)}
        <li>
          <TrackLine track={t} href={trackHref(t.key)} sub={t.moments.length ? plural(t.moments.length, 'moment') : 'not described'}>
            <PreviewButton src={t.preview} title={t.title} />
            <button class="ghost small" onclick={() => remove(t)} aria-label={`Take ${t.title} off the list`}>Remove</button>
          </TrackLine>
        </li>
      {/each}
    </ul>
    <div class="row"><a class="btn primary" href="#/">Done for now</a></div>
  {:else}
    <p class="empty">Nothing yet. Ten or so is plenty to start; add more whenever one comes to mind.</p>
  {/if}
</section>

<style>
  .search input { flex: 1; min-width: 0; }
  .plain { list-style: none; margin: 0; padding: 0; }
  .plain li + li { border-top: 1px solid var(--line); }
  .plain li { padding: 0.35rem 0; }
  .results { margin-top: 0.75rem; }
  .pad { padding-top: 0.75rem; }
</style>
