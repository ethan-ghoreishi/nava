<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { record } from '../lib/db';
  import { go, trackHref } from '../lib/router.svelte';
  import { toast } from '../lib/ui.svelte';
  import { ago, when } from '../lib/format';
  import TrackLine from '../components/TrackLine.svelte';
  import LinkAdder from '../components/LinkAdder.svelte';
  import { refOf } from '../domain/world';
  import type { LoveEvent, PlayEvent, TrackRef } from '../domain/types';

  const snap = $derived(store.snap);
  const recent = $derived(snap.world.plays.slice(-12).reverse());
  const nowKey = $derived(snap.now ? snap.world.keyOf(snap.now.track) : undefined);
  const lovedNow = $derived(!!snap.now && !!nowKey && (snap.world.tracks.get(nowKey)?.loves.some((l) => l.at >= snap.now!.started) ?? false));

  const describeHref = (key: string, from: string) => `#/describe/${encodeURIComponent(key)}?from=${from}`;
  const started = $derived([...snap.world.tracks.values()].some((t) => t.seed || t.moments.length));

  async function love() {
    if (!snap.now) return;
    await record<LoveEvent>({ type: 'love', track: snap.now.track });
    toast('Marked. Describe it whenever you like.');
  }

  /** A track heard somewhere Nava can't see (another app): added as a play, then described. */
  async function addPlayed(ref: TrackRef) {
    await record<PlayEvent>({ type: 'play', track: refOf(ref) });
    go(`/describe/${encodeURIComponent(store.snap.world.keyOf(ref))}?from=paste`);
  }
</script>

<h1 class="sr-only">Now</h1>

{#if snap.ready && !snap.receiver}
  <div class="card stack">
    <h2>Set up capture</h2>
    <p>Nava learns from what you actually play. Connect it to the receiver on your NAS, then add the webhook to Web Scrobbler.</p>
    <a class="btn primary" href="#/settings">Open Settings</a>
  </div>
{/if}

{#if snap.ready && !started}
  <div class="card stack seed">
    <h2>Start with the songs that made you</h2>
    <p>About ten minutes: find the music that shaped you, hear a preview, and say what it does to you. Nava builds on it from day one.</p>
    <a class="btn primary" href="#/seed">Begin</a>
  </div>
{/if}

{#if snap.now}
  <section class="card now" aria-labelledby="playing">
    <h2 id="playing" class="small muted label">{snap.now.state === 'playing' ? 'Playing now' : 'Paused'} · {snap.now.source}</h2>
    <TrackLine track={snap.now.track} href={nowKey ? trackHref(nowKey) : undefined}>
      <button class="love" class:on={lovedNow} onclick={love} disabled={lovedNow} aria-label={lovedNow ? 'Marked as moving' : 'This moved me'}>♥</button>
    </TrackLine>
  </section>
{/if}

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

<details class="section">
  <summary>Heard something elsewhere? Add a link</summary>
  <div class="pad"><LinkAdder action="Add as played" onadd={addPlayed} /></div>
</details>

{#if recent.length}
  <section class="section" aria-labelledby="recent">
    <h2 id="recent">Recently played</h2>
    <ul class="list">
      {#each recent as p (p.id)}
        <li><TrackLine track={p} href={trackHref(snap.world.keyOf(p))} sub={`${ago(p.at)} · ${p.source}`} /></li>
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
  .pad { padding-top: 0.75rem; }
  .seed { margin-bottom: 1rem; border-color: var(--accent); }
</style>
