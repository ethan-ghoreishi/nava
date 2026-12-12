<script lang="ts">
  import { player } from '../lib/player.svelte';
  const active = $derived(player.active);
  let height = $state(0);
  $effect(() => {
    document.documentElement.style.setProperty('--player-h', active ? height + 'px' : '0px');
  });
</script>

{#if active}
  <aside aria-label="Player" bind:clientHeight={height}>
    <div class="row">
      <a href={active.link} target="_blank" rel="noreferrer">Open in {active.provider}</a>
      <button class="ghost small" onclick={() => { player.request++; player.active = undefined; }}>Close player</button>
    </div>
    {#if active.match}<p class="small muted">Artist and title match. The recording may differ.</p>{/if}
    {#key active.src}
      <iframe title={`${active.provider} · ${player.title}`} src={active.src} height={active.height}
        referrerpolicy="strict-origin" allow="encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe>
    {/key}
  </aside>
{/if}

<style>
  aside {
    position: fixed; bottom: var(--bottom); left: 50%; transform: translateX(-50%);
    width: min(100%, 540px); z-index: 19; padding: 0 0.75rem 0.5rem;
    background: var(--surface); border-radius: 16px 16px 0 0;
    box-shadow: 0 -4px 24px rgb(0 0 0 / 0.13);
  }
  .row { justify-content: space-between; font-size: 0.875rem; gap: 0; }
  iframe { width: 100%; border: 0; border-radius: 10px; display: block; }
  @media (max-height: 560px) {
    aside { max-height: 45dvh; overflow: auto; }
  }
</style>
