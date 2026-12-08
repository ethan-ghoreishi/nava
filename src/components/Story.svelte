<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { dateText, plural } from '../lib/format';
  import type { Track } from '../domain/world';

  let { track }: { track: Track } = $props();
  const sig = $derived(store.snap.signals.get(track.key));
  const first = $derived(track.plays[0]);
</script>

<p class="story">
  {#if first}
    First captured {dateText(first.at)}. {plural(track.plays.length, 'play')} in {plural(sig?.months ?? 0, 'month')}.
    {#if sig?.outcome?.kind === 'lasting'}Lasting: you've come back to it across the months.{/if}
    {#if sig?.outcome?.kind === 'crush'}A crush: a burst of plays that didn't last.{/if}
    {#if sig?.faded}Not played for half a year.{/if}
  {:else}
    Not played since Nava started listening.
  {/if}
  {#if track.seed}One of the songs that made you.{/if}
  {#if track.fromExplore}Found through Explore.{/if}
</p>
