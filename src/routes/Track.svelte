<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { dateText, plural, when } from '../lib/format';
  import { appleMusic, ganjoor, soundcloud, youtube } from '../lib/links';
  import { label } from '../domain/vocab';
  import { hasArabicScript } from '../domain/text';

  let { id }: { id: string } = $props();
  const snap = $derived(store.snap);
  const key = $derived(snap.world.find(id) ?? id);
  const t = $derived(snap.world.tracks.get(key));
  const sig = $derived(t ? snap.signals.get(t.key) : undefined);
  const first = $derived(t?.plays[0]);
  const persianish = $derived(!!t && (hasArabicScript(`${t.artist} ${t.title}`) || snap.world.artists.get(t.artistKey)?.persian === true));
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
    </header>

    <p class="story">
      {#if first}
        First captured {dateText(first.at)}. {plural(t.plays.length, 'play')} in {plural(sig?.months ?? 0, 'month')}.
        {#if sig?.outcome?.kind === 'lasting'}Lasting: you've come back to it across the months.{/if}
        {#if sig?.outcome?.kind === 'crush'}A crush: a burst of plays that didn't last.{/if}
        {#if sig?.faded}Not played for half a year.{/if}
      {:else}
        Not played since Nava started listening.
      {/if}
      {#if t.seed}One of your songs that made you.{/if}
      {#if t.fromExplore}Found through Explore.{/if}
    </p>

    <div class="row">
      <a class="btn" href={soundcloud(t)} target="_blank" rel="noreferrer">SoundCloud</a>
      <a class="btn" href={youtube(t)} target="_blank" rel="noreferrer">YouTube</a>
      <a class="btn" href={appleMusic(t)} target="_blank" rel="noreferrer">Apple Music</a>
      {#if persianish}<a class="btn" href={ganjoor(t)} target="_blank" rel="noreferrer">Find the poem</a>{/if}
    </div>

    {#if t.moments.length}
      <section class="section">
        <h2>What you said</h2>
        <ul class="moments">
          {#each t.moments as m (m.id)}
            <li class="card">
              <p class="muted small">{when(m.at)}</p>
              {#if m.felt.length}<p>Felt {m.felt.map(label).join(', ')}</p>{/if}
              {#if m.pulls.length}<p>Pulled by {m.pulls.map(label).join(', ')}</p>{/if}
              {#if m.note}<p dir="auto">“{m.note}”</p>{/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  </article>
{/if}

<style>
  .head { display: flex; gap: 1rem; align-items: center; }
  .head img { border-radius: 12px; flex: none; object-fit: cover; }
  .head h1 { margin-bottom: 0.25rem; overflow-wrap: anywhere; }
  .moments { list-style: none; padding: 0; margin: 0; display: grid; gap: 0.75rem; }
  .moments p { margin: 0 0 0.25rem; }
</style>
