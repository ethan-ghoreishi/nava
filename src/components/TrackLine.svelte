<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { TrackRef } from '../domain/types';

  let { track, href, sub, children }: { track: TrackRef; href?: string; sub?: string; children?: Snippet } = $props();
</script>

<div class="line">
  {#if track.art}
    <img src={track.art} alt="" width="48" height="48" loading="lazy" referrerpolicy="no-referrer" />
  {/if}
  <div class="text">
    {#if href}
      <a {href} class="title" dir="auto">{track.title}</a>
    {:else}
      <span class="title" dir="auto">{track.title}</span>
    {/if}
    <span class="muted small" dir="auto">{track.artist}</span>
    {#if sub}<span class="muted small" dir="auto">{sub}</span>{/if}
  </div>
  {#if children}<div class="end">{@render children()}</div>{/if}
</div>

<style>
  .line { display: flex; gap: 0.75rem; align-items: center; min-height: 56px; }
  img { width: 48px; height: 48px; border-radius: 8px; flex: none; object-fit: cover; background: var(--surface-2); }
  .text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .text > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .title { color: var(--text); font-weight: 600; text-decoration: none; }
  .text { position: relative; }
  a.title::after { content: ""; position: absolute; inset: 0; min-height: 44px; }
  .end { flex: none; display: flex; gap: 0.25rem; }
</style>
