<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { record } from '../lib/db';
  import { go, trackHref } from '../lib/router.svelte';
  import { syncNow } from '../lib/actions';
  import { toast } from '../lib/ui.svelte';
  import { ago, when } from '../lib/format';
  import TrackLine from '../components/TrackLine.svelte';
  import Listen from '../components/Listen.svelte';
  import LinkAdder from '../components/LinkAdder.svelte';
  import { refOf } from '../domain/world';
  import type { LoveEvent, PlayEvent, TrackRef } from '../domain/types';

  const snap = $derived(store.snap);
  const recent = $derived(snap.world.plays.slice(-12).reverse());
  const nowKey = $derived(store.now ? snap.world.keyOf(store.now.track) : undefined);
  const lovedNow = $derived(!!store.now && !!nowKey && (snap.world.tracks.get(nowKey)?.loves.some((l) => l.at >= store.now!.started) ?? false));

  const describeHref = (key: string, from: string) => `#/describe/${encodeURIComponent(key)}?from=${from}`;
  const started = $derived([...snap.world.tracks.values()].some((t) => t.seed || t.moments.length || t.plays.length || t.loves.length));

  async function love() {
    if (!store.now) return;
    await record<LoveEvent>({ type: 'love', track: store.now.track });
    toast('Marked. Describe it whenever you like.');
  }

  /** A track heard somewhere Nava can't see (another app): added as a play, then described. */
  async function addPlayed(ref: TrackRef) {
    await record<PlayEvent>({ type: 'play', track: refOf(ref) });
    go(`/describe/${encodeURIComponent(store.snap.world.keyOf(ref))}?from=paste`);
  }
</script>

<h1 class="sr-only">Now</h1>

{#if snap.ready && !started && !store.now}
  <section class="card stack seed">
    <h2>What’s on your mind?</h2>
    <p>Start with one song. Hear it again, then keep a word about what caught you.</p>
    <a class="btn primary" href="#/seed">Find a song</a>
  </section>
{/if}

{#if snap.syncError || snap.refused || snap.skipped || snap.world.unreadable}
  <div class="card stack" role="status">
    {#if snap.syncError}<p>Sync paused. {snap.syncError}</p>{/if}
    {#if snap.refused}<p>Some changes are only on this device.</p>{/if}
    {#if snap.skipped || snap.world.unreadable}<p>Some records could not be read.</p>{/if}
    <div class="row"><a href="#/settings">Capture health</a><button onclick={() => syncNow(true)}>Retry</button></div>
  </div>
{/if}

{#if store.now}
  <section class="card now" aria-labelledby="playing">
    <h2 id="playing" class="small muted label">{store.now.state === 'playing' ? 'Playing now' : 'Paused'} · {store.now.source}</h2>
    <TrackLine track={store.now.track} href={nowKey && snap.world.tracks.has(nowKey) ? trackHref(nowKey) : undefined}>
      <button class="love" class:on={lovedNow} onclick={love} disabled={lovedNow} aria-label={lovedNow ? 'Marked as moving' : 'This moved me'}>♥</button>
    </TrackLine>
  </section>
{/if}

<details class="section" open={!started && !store.now}>
  <summary>Listen from a link</summary>
  <p class="small muted">Open a provider’s player here. Only add a play if you heard it outside capture.</p>
  <LinkAdder action="Add as played" onadd={addPlayed} />
</details>

{#if started || snap.receiver}
<section class="section" aria-labelledby="moments">
  <h2 id="moments">Moments</h2>
  {#if snap.inbox.length}
    <ul class="list">
      {#each snap.inbox as item (item.key)}
        {@const t = snap.world.tracks.get(item.track)}
        {#if t}
          <li><TrackLine track={t} href={describeHref(t.key, item.trigger)} sub={`${item.why} · ${when(item.at)}`} /></li>
        {/if}
      {/each}
    </ul>
  {:else if snap.ready}
    <p class="empty">Nothing waiting. A track you play three times in a week, come back to after months, or mark with ♥ will appear here.</p>
  {/if}
</section>

{/if}

{#if snap.ready && !snap.receiver}
  <div class="section stack">
    <h2>Set up capture</h2>
    <p class="muted">For automatic history, connect your NAS and Web Scrobbler. Until then, anything you save stays in this browser.</p>
    <a class="btn" href="#/settings">Open Settings</a>
  </div>
{:else if snap.receiver && !snap.wsCount && !store.now}
  <p class="small muted">No scrobbles yet. <a href="#/settings">Check the webhook</a> after playing a track in Safari.</p>
{/if}

{#if recent.length}
  <section class="section" aria-labelledby="recent">
    <h2 id="recent">Recently played</h2>
    <ul class="list">
      {#each recent as p (p.id)}
        {@const t = snap.world.tracks.get(snap.world.keyOf(p)) ?? p}
        <li><TrackLine track={p} href={trackHref(snap.world.keyOf(p))} sub={`${ago(p.at)} · ${p.source}`}>{#if t}<Listen track={t} />{/if}</TrackLine></li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .label { font-family: var(--sans); font-weight: 500; margin-bottom: 0.5rem; }
  .love { width: 48px; height: 48px; padding: 0; border-radius: 50%; font-size: 1.3rem; color: var(--warm); }
  .love.on { background: var(--warm); color: var(--bg); opacity: 1; }
  .list { list-style: none; margin: 0; padding: 0; }
  .list li + li { border-top: 1px solid var(--line); }
  .list li { padding: 0.35rem 0; }
  summary { font-weight: 600; }
  .seed { margin-bottom: 1rem; border-color: var(--accent); }
</style>
