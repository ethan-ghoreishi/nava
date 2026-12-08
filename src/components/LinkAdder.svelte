<script lang="ts">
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
      const { soundcloudId: _id, ...ref } = await lookupLink(link);
      found = ref;
    } catch (err) {
      error = errorText(err);
    } finally {
      busy = false;
    }
  }

  async function add(e: SubmitEvent) {
    e.preventDefault();
    if (!found || !found.artist.trim() || !found.title.trim()) return;
    await onadd({ ...found, artist: found.artist.trim(), title: found.title.trim() });
    found = undefined;
    link = '';
  }
</script>

{#if !found}
  <form class="row" onsubmit={look}>
    <input type="url" placeholder="SoundCloud or YouTube link" bind:value={link} aria-label="SoundCloud or YouTube link" required />
    <button disabled={busy}>{busy ? 'Looking…' : 'Look up'}</button>
  </form>
  {#if error}<p class="small" role="alert">{error}</p>{/if}
{:else}
  <form class="card stack" onsubmit={add}>
    <p class="small muted">Check the artist and title: links often name the uploader, not the performer.</p>
    <div>
      <label for="la-artist">Artist</label>
      <input id="la-artist" type="text" bind:value={found.artist} dir="auto" required />
    </div>
    <div>
      <label for="la-title">Title</label>
      <input id="la-title" type="text" bind:value={found.title} dir="auto" required />
    </div>
    <div class="row">
      <button class="primary">{action}</button>
      <button type="button" class="ghost" onclick={() => (found = undefined)}>Cancel</button>
    </div>
  </form>
{/if}

<style>
  form.row input { flex: 1; min-width: 0; }
</style>
