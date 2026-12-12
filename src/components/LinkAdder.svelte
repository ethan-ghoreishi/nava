<script lang="ts">
  import Listen from './Listen.svelte';
  import { sourceLink } from '../lib/links';
  import { lookupLink } from '../lib/catalogue';
  import { errorText } from '../lib/ui.svelte';
  import type { TrackRef } from '../domain/types';

  let { action, onadd }: { action: string; onadd: (ref: TrackRef) => void | Promise<void> } = $props();
  let link = $state('');
  let busy = $state(false);
  let error = $state('');
  let found = $state<TrackRef | undefined>();

  async function look(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      found = await lookupLink(link);
    } catch (err) {
      error = errorText(err);
      const source = sourceLink(link);
      if (source) found = { url: source.link, artist: '', title: '' };
    } finally {
      busy = false;
    }
  }

  async function add(e: SubmitEvent) {
    e.preventDefault();
    if (!found || !found.artist.trim() || !found.title.trim()) return;
    busy = true;
    try {
      await onadd({ ...found, artist: found.artist.trim(), title: found.title.trim() });
      found = undefined;
      link = error = '';
    } catch (err) {
      error = errorText(err);
    } finally { busy = false; }
  }
</script>

{#if !found}
  <form class="row" onsubmit={look}>
    <input type="url" disabled={busy} placeholder="SoundCloud, YouTube or Spotify link" bind:value={link} aria-label="SoundCloud, YouTube or Spotify link" required />
    <button disabled={busy}>{busy ? 'Looking…' : 'Look up'}</button>
  </form>

{:else}
  <form class="card stack" onsubmit={add}>
    <div class="row"><Listen track={found} /><span class="small muted">Listen here first</span></div>
    <p class="small muted">Check the artist and title: links often name the uploader, not the performer.</p>
    <div>
      <label for="la-artist">Artist</label>
      <input id="la-artist" type="text" maxlength="300" bind:value={found.artist} dir="auto" required />
    </div>
    <div>
      <label for="la-title">Title</label>
      <input id="la-title" type="text" maxlength="300" bind:value={found.title} dir="auto" required />
    </div>
    <div class="row">
      <button class="primary" disabled={busy || !found.artist.trim() || !found.title.trim()}>{action}</button>
      <button type="button" class="ghost" onclick={() => (found = undefined)}>Cancel</button>
    </div>
  </form>
{/if}

{#if error}<p class="small" role="alert">{error}</p>{/if}

<style>
  form.row input { flex: 1; min-width: 0; }
</style>
