<script lang="ts">
  import { player } from '../lib/player.svelte';
  import { playerFor } from '../lib/links';
  import type { TrackRef, NavaEvent } from '../domain/types';
  import { refOf } from '../domain/world';
  import { record } from '../lib/db';
  import { cleanTitle, trackKey } from '../domain/text';
  import { searchApple } from '../lib/catalogue';
  import { errorText, toast } from '../lib/ui.svelte';
  import { onDestroy } from 'svelte';

  let { track, discovery = false }: { track: TrackRef & { linked?: string }; discovery?: boolean } = $props();
  const source = $derived(playerFor(track));
  const key = $derived(trackKey(track.artist, track.title));
  const open = $derived(source ? player.active?.src === source.src : player.active?.match === key);
  let busy = $state(false);
  onDestroy(() => { busy = false; });

  async function listen() {
    const request = ++player.request;
    if (open) {
      player.active = undefined;
      return;
    }
    if (!source) {
      const wanted = key;
      busy = true;
      try {
        const hits = await searchApple(track.artist + ' ' + cleanTitle(track.title));
        if (!busy || request !== player.request || wanted !== key) return;
        const song = hits.find((s) => trackKey(s.artist, s.title) === wanted);
        const match = song && playerFor(song);
        if (!match) return toast('No matching Apple preview. Open the track to link a recording.');
        player.title = song.title;
        player.active = { ...match, match: wanted };
      } catch (error) {
        if (busy && request === player.request) toast(errorText(error), 'error');
      } finally { busy = false; }
      return;
    }
    player.title = track.title;
    player.active = source;
    if (discovery) await record<Extract<NavaEvent, { type: 'discovery' }>>({ type: 'discovery', track: refOf(track) });
  }
</script>

<button type="button" class="small" class:primary={open} onclick={listen} disabled={busy}
  aria-label={`${open ? 'Close' : source ? 'Open' : 'Find'} ${source?.provider ?? 'Apple Music'} player for ${track.title}`} aria-pressed={open}>
  {open ? 'Close' : busy ? 'Finding…' : !source ? 'Find preview' : source.provider === 'Apple Music' ? 'Preview' : source.provider}
</button>
