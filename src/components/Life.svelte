<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { trackHref } from '../lib/router.svelte';
  import { clock } from '../lib/ui.svelte';
  import { plural } from '../lib/format';
  import { admiredVsReturned, eras, onThisDay, rediscover } from '../domain/life';
  import TrackLine from './TrackLine.svelte';
  import PreviewButton from './PreviewButton.svelte';

  const snap = $derived(store.snap);
  const allEras = $derived(eras(snap.world, snap.coverage));
  const today = $derived(onThisDay(snap.world, clock.now));
  const faded = $derived(rediscover(snap.world, snap.signals));
  const canon = $derived(admiredVsReturned(snap.world, snap.signals));
  const hasCanon = $derived(canon.both.length + canon.admiredOnly.length + canon.returnedOnly.length > 0);
</script>

{#if !snap.coverage.start}
  <p class="empty">Your listening life fills in from captured plays. Nothing captured yet.</p>
{:else}
  <p class="muted small">From what Nava captured since {new Date(snap.coverage.start).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}: listening outside Safari isn't seen.</p>

  {#if today.length}
    <section class="section" aria-labelledby="otd">
      <h2 id="otd">On this day</h2>
      <ul class="plain">
        {#each today as d (`${d.year}|${d.track.key}`)}
          <li><TrackLine track={d.track} href={trackHref(d.track.key)} sub={String(d.year)} /></li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if faded.length}
    <section class="section" aria-labelledby="rediscover">
      <h2 id="rediscover">Rediscover</h2>
      <p class="muted small">Once played again and again; silent for half a year since.</p>
      <ul class="plain">
        {#each faded.slice(0, 10) as t (t.key)}
          <li><TrackLine track={t} href={trackHref(t.key)} sub={plural(t.plays.length, 'play')}><PreviewButton src={t.preview} title={t.title} /></TrackLine></li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if hasCanon}
    <section class="section" aria-labelledby="canon">
      <h2 id="canon">Admired and returned to</h2>
      <p class="muted small">“Admired” is your answer on a track; “returned to” means played in 3 or more different months.</p>
      <dl class="facts">
        <dt>Both</dt><dd>{canon.both.length}</dd>
        <dt>Admired, not (yet) returned to</dt><dd>{canon.admiredOnly.length}</dd>
        <dt>Returned to, not marked admired</dt><dd>{canon.returnedOnly.length}</dd>
      </dl>
      {#each [{ title: 'Returned to, not marked admired', list: canon.returnedOnly }, { title: 'Admired, not returned to', list: canon.admiredOnly }] as group (group.title)}
        {#if group.list.length}
          <details>
            <summary>{group.title}</summary>
            <ul class="plain">
              {#each group.list.slice(0, 50) as t (t.key)}
                <li><TrackLine track={t} href={trackHref(t.key)} /></li>
              {/each}
            </ul>
          </details>
        {/if}
      {/each}
    </section>
  {/if}

  {#if allEras.length}
    <section class="section" aria-labelledby="eras">
      <h2 id="eras">Eras</h2>
      {#each allEras as e (e.label)}
        <div class="card era">
          <h3>{e.label}</h3>
          <p class="muted small">
            {plural(e.plays, 'play')} of {plural(e.tracks, 'track')}, {e.fresh} new to Nava{e.partial ? '. Part of this quarter went uncaptured.' : '.'}
          </p>
          {#if e.defining.length}
            <ul class="plain">
              {#each e.defining as d (d.track.key)}
                <li><TrackLine track={d.track} href={trackHref(d.track.key)} sub={`${plural(d.plays, 'play')} that quarter`} /></li>
              {/each}
            </ul>
          {:else}
            <p class="small muted">No track played three times this quarter.</p>
          {/if}
        </div>
      {/each}
    </section>
  {/if}
{/if}

<style>
  .plain { list-style: none; margin: 0; padding: 0; }
  .plain li { padding: 0.3rem 0; }
  .era + .era { margin-top: 0.75rem; }
  .facts { display: grid; grid-template-columns: 1fr max-content; gap: 0.3rem 1rem; margin: 0.5rem 0; }
  .facts dd { margin: 0; text-align: end; }
  details { margin-top: 0.5rem; }
</style>
