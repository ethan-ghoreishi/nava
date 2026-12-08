<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { trackHref } from '../lib/router.svelte';
  import { ago, plural } from '../lib/format';
  import { fold } from '../domain/text';
  import TrackLine from '../components/TrackLine.svelte';

  const snap = $derived(store.snap);
  let query = $state('');
  const tracks = $derived.by(() => {
    const q = fold(query);
    return [...snap.world.tracks.values()]
      .filter((t) => !q || fold(`${t.artist} ${t.title} ${t.album ?? ''}`).includes(q))
      .sort((a, b) => (b.plays.at(-1)?.at ?? b.seed ?? 0) - (a.plays.at(-1)?.at ?? a.seed ?? 0));
  });
</script>

<h1>Library</h1>
<input type="search" placeholder="Search tracks and artists" bind:value={query} aria-label="Search tracks and artists" dir="auto" />

<p class="muted small count">{plural(tracks.length, 'track')}</p>
{#if tracks.length}
  <ul class="list">
    {#each tracks.slice(0, 300) as t (t.key)}
      <li><TrackLine track={t} href={trackHref(t.key)} sub={t.plays.length ? `${plural(t.plays.length, 'play')} · last ${ago(t.plays.at(-1)!.at)}` : 'not played yet'} /></li>
    {/each}
  </ul>
{:else if snap.ready}
  <p class="empty">{query ? 'No track matches.' : 'Nothing captured yet.'}</p>
{/if}

<style>
  .count { margin: 0.75rem 0 0.25rem; }
  .list { list-style: none; margin: 0; padding: 0; }
  .list li + li { border-top: 1px solid var(--line); }
  .list li { padding: 0.35rem 0; }
</style>
