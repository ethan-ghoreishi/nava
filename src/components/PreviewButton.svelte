<script lang="ts">
  import { player, toggle } from '../lib/player.svelte';
  let { src, title }: { src?: string; title: string } = $props();
  const on = $derived(!!src && player.src === src && player.playing);
</script>

{#if src}
  <button class="icon play" class:on onclick={() => toggle(src)} aria-label={on ? `Pause preview of ${title}` : `Play preview of ${title}`} aria-pressed={on}>
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      {#if on}<path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor" />{:else}<path d="M8 5l11 7-11 7z" fill="currentColor" />{/if}
    </svg>
  </button>
{/if}

<style>
  .play { border-radius: 50%; width: 44px; height: 44px; }
  .play.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
</style>
