<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { record } from '../lib/db';
  import { route, trackHref } from '../lib/router.svelte';
  import { ago, plural } from '../lib/format';
  import { collator, fold } from '../domain/text';
  import { language, type Track } from '../domain/world';
  import type { ArtistEvent } from '../domain/types';
  import TrackLine from '../components/TrackLine.svelte';
  import Life from '../components/Life.svelte';

  const snap = $derived(store.snap);
  let query = $state('');
  const view = $derived(route.params.get('view') ?? 'tracks');
  const filter = $derived(route.params.get('only') ?? 'all');

  const sig = (t: Track) => snap.signals.get(t.key);
  const FILTERS: { id: string; label: string; test: (t: Track) => boolean }[] = [
    { id: 'all', label: 'All', test: () => true },
    { id: 'lasting', label: 'Lasting', test: (t) => sig(t)?.outcome?.kind === 'lasting' },
    { id: 'crush', label: 'Crushes', test: (t) => sig(t)?.outcome?.kind === 'crush' },
    { id: 'faded', label: 'Faded', test: (t) => !!sig(t)?.faded },
    { id: 'described', label: 'Described', test: (t) => t.moments.length > 0 },
    { id: 'seeds', label: 'Made you', test: (t) => !!t.seed },
  ];
  const counts = $derived(new Map(FILTERS.map((f) => [f.id, [...snap.world.tracks.values()].filter(f.test).length])));
  const visibleFilters = $derived(FILTERS.filter((f) => f.id === 'all' || f.id === filter || (counts.get(f.id) ?? 0) > 0));

  const tracks = $derived.by(() => {
    const q = fold(query);
    const f = FILTERS.find((x) => x.id === filter) ?? FILTERS[0];
    return [...snap.world.tracks.values()]
      .filter((t) => f.test(t) && (!q || fold(`${t.artist} ${t.title} ${t.album ?? ''} ${t.names.map((n) => `${n.artist} ${n.title}`).join(' ')}`).includes(q)))
      .sort((a, b) => (b.plays.at(-1)?.at ?? b.seed ?? 0) - (a.plays.at(-1)?.at ?? a.seed ?? 0));
  });

  const artists = $derived.by(() => {
    const q = fold(query);
    return [...snap.world.artists.values()].filter((a) => !q || fold(a.name).includes(q)).sort((a, b) => b.tracks - a.tracks || collator.compare(a.name, b.name));
  });
  const untagged = $derived([...snap.world.artists.values()].filter((a) => a.persian == null).length);

  async function tag(name: string, persian: boolean | null) {
    await record<ArtistEvent>({ type: 'artist', artist: name, persian });
  }
  const href = (params: Record<string, string>) => `#/library?${new URLSearchParams(params)}`;
</script>

<div class="spread">
  <h1>Library</h1>
  <a class="btn small" href="#/seed">Songs that made you</a>
</div>

<nav class="row tabs" aria-label="Library views">
  <a class="chip" class:on={view === 'tracks'} aria-current={view === 'tracks' ? 'page' : undefined} href={href({})}>Tracks</a>
  <a class="chip" class:on={view === 'life'} aria-current={view === 'life' ? 'page' : undefined} href={href({ view: 'life' })}>Your listening life</a>
  <a class="chip" class:on={view === 'artists'} aria-current={view === 'artists' ? 'page' : undefined} href={href({ view: 'artists' })}>Artists{untagged ? ` (${untagged} to tag)` : ''}</a>
</nav>

{#if view === 'life'}
  <Life />
{:else}
  <input type="search" placeholder={view === 'artists' ? 'Search artists' : 'Search tracks and artists'} bind:value={query} aria-label="Search" dir="auto" />

  {#if view === 'artists'}
    <p class="muted small count">Persian or other: the Lab compares the two only for artists you've tagged (or written in Persian script).</p>
    <ul class="plain">
      {#each artists.slice(0, 300) as a (a.key)}
        {@const lang = language(a)}
        <li class="spread">
          <span><span dir="auto">{a.name}</span> <span class="muted small">· {plural(a.tracks, 'track')}{a.persian == null && a.scriptHint ? ' · Persian script' : ''}</span></span>
          <span class="row">
            <button class="chip" class:on={a.persian === true || (a.persian == null && lang === 'persian')} aria-pressed={a.persian === true} onclick={() => tag(a.name, a.persian === true ? null : true)}>Persian</button>
            <button class="chip" class:on={a.persian === false} aria-pressed={a.persian === false} onclick={() => tag(a.name, a.persian === false ? null : false)}>Other</button>
          </span>
        </li>
      {/each}
    </ul>
  {:else}
    <div class="row filters">
      {#each visibleFilters as f (f.id)}
        <a class="chip" class:on={filter === f.id} aria-current={filter === f.id ? 'true' : undefined} href={f.id === 'all' ? href({}) : href({ only: f.id })}>{f.label}{f.id !== 'all' ? ` ${counts.get(f.id)}` : ''}</a>
      {/each}
    </div>
    <p class="muted small count">{plural(tracks.length, 'track')}</p>
    {#if tracks.length}
      <ul class="plain">
        {#each tracks.slice(0, 300) as t (t.key)}
          <li><TrackLine track={t} href={trackHref(t.key)} sub={t.plays.length ? `${plural(t.plays.length, 'play')} · last ${ago(t.plays.at(-1)!.at)}` : t.seed ? 'one of the songs that made you' : 'not played yet'} /></li>
        {/each}
      </ul>
      {#if tracks.length > 300}<p class="muted small">Showing the 300 most recent. Search to find others.</p>{/if}
    {:else if snap.ready}
      <p class="empty">{query ? 'No track matches.' : filter === 'all' ? 'Nothing captured yet.' : 'None yet.'}</p>
    {/if}
  {/if}
{/if}

<style>
  .tabs, .filters { margin: 0.5rem 0 0.75rem; }
  .count { margin: 0.75rem 0 0.25rem; }
  .plain { list-style: none; margin: 0; padding: 0; }
  .plain li + li { border-top: 1px solid var(--line); }
  .plain li { padding: 0.35rem 0; }
</style>
