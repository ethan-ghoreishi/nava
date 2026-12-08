<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { newId, record } from '../lib/db';
  import { go, trackHref } from '../lib/router.svelte';
  import { errorText, toast } from '../lib/ui.svelte';
  import { when } from '../lib/format';
  import { FELT, PULLS, SOUNDS, label } from '../domain/vocab';
  import { ALL_MODES, detectMode, modeById } from '../domain/dastgah';
  import { echo } from '../domain/moments';
  import { openKeys } from '../domain/inbox';
  import { language, refOf } from '../domain/world';
  import type { AdmireEvent, DismissEvent, MomentEvent, Trigger } from '../domain/types';
  import TrackLine from '../components/TrackLine.svelte';
  import Story from '../components/Story.svelte';
  import PreviewButton from '../components/PreviewButton.svelte';

  let { id, params }: { id: string; params: URLSearchParams } = $props();
  const snap = $derived(store.snap);
  const key = $derived(snap.world.find(id) ?? id);
  const t = $derived(snap.world.tracks.get(key));
  const editing = $derived(params.get('m') ?? undefined);
  const trigger = $derived((params.get('from') as Trigger) || 'chosen');
  const back = $derived(params.get('back') || '');

  let felt = $state<string[]>([]);
  let sounds = $state<string | undefined>();
  let pulls = $state<string[]>([]);
  let mode = $state<string | undefined>();
  let note = $state('');
  let admire = $state<'yes' | 'no' | undefined>();
  let loaded = $state(false);
  let savedId = $state<string | undefined>();
  let saving = $state(false);
  // A track added a moment ago may take a beat to appear: don't flash "unknown" meanwhile.
  let waited = $state(false);
  $effect(() => {
    const timer = setTimeout(() => (waited = true), 1000);
    return () => clearTimeout(timer);
  });

  // Editing an existing moment starts from what it says; a new one always starts empty.
  $effect(() => {
    if (loaded || !snap.ready || !t) return;
    const m = editing ? t.moments.find((x) => x.id === editing) : undefined;
    if (m) {
      felt = [...m.felt];
      sounds = m.sounds;
      pulls = [...m.pulls];
      mode = m.dastgah;
      note = m.note ?? '';
    }
    loaded = true;
  });

  const suggested = $derived(t ? detectMode(t.title, t.album) : undefined);
  const lang = $derived(t ? language(snap.world.artists.get(t.artistKey)) : 'unknown');
  const showMode = $derived(!!suggested || lang !== 'other' || !!mode);

  const toggle = (list: string[], w: string) => (list.includes(w) ? list.filter((x) => x !== w) : [...list, w]);
  function togglePull(id: string) {
    pulls = pulls.includes(id) ? pulls.filter((x) => x !== id && !x.startsWith(`${id}:`)) : [...pulls, id];
  }

  async function save() {
    if (!t || saving) return;
    saving = true;
    try {
      const moment = editing ?? newId();
      await record<MomentEvent>({
        type: 'moment',
        moment,
        track: refOf(t),
        trigger: editing ? (t.moments.find((x) => x.id === editing)?.trigger ?? trigger) : trigger,
        // Plain copies: IndexedDB can't store Svelte's reactive proxies.
        felt: $state.snapshot(felt),
        sounds,
        pulls: $state.snapshot(pulls),
        dastgah: mode,
        note: note.trim() || undefined,
      });
      if (admire && t.admire !== admire) await record<AdmireEvent>({ type: 'admire', track: refOf(t), value: admire });
      savedId = moment;
    } catch (err) {
      toast(`Not saved: ${errorText(err)}`, 'error');
    } finally {
      saving = false;
    }
  }

  async function putAway() {
    if (!t) return;
    const keys = openKeys(snap.world, snap.signals, t.key);
    for (const k of keys) await record<DismissEvent>({ type: 'dismiss', key: k });
    toast('Put away');
    leave();
  }

  async function remove() {
    if (!t || !editing) return;
    const m = t.moments.find((x) => x.id === editing);
    if (!m) return;
    await record<MomentEvent>({ type: 'moment', moment: m.id, track: refOf(t), trigger: m.trigger, felt: m.felt, pulls: m.pulls, deleted: true });
    toast('Moment removed');
    leave();
  }

  function leave() {
    if (back) go(back);
    else if (history.length > 1) history.back();
    else go('/');
  }

  const result = $derived(savedId && t ? echo(snap.world, t.key, savedId) : undefined);
</script>

{#if !t}
  {#if snap.ready && waited}<div class="empty">Nava doesn't know this track. <a href="#/">Go to Now</a></div>{/if}
{:else if result}
  <section class="stack fade" aria-labelledby="saved">
    <h1 id="saved">Saved</h1>
    <TrackLine track={t} href={trackHref(t.key)} />
    {#if result.before.length}
      <div class="card stack">
        <h2>Before, you said</h2>
        {#each result.before as m (m.id)}
          <p><span class="muted small">{when(m.at)}:</span> {[...m.felt, ...m.pulls].map(label).join(', ') || '—'}{#if m.note}<span dir="auto"> · “{m.note}”</span>{/if}</p>
        {/each}
      </div>
    {/if}
    {#if result.alike.length}
      <div class="card stack">
        <h2>You described these the same way</h2>
        <ul class="plain">
          {#each result.alike as a (a.track.key)}
            <li><TrackLine track={a.track} href={trackHref(a.track.key)} sub={a.shared.map(label).join(', ')} /></li>
          {/each}
        </ul>
      </div>
    {:else if !result.before.length}
      <p class="muted">The first time you've put this into words. Later moments will be compared with it.</p>
    {/if}
    <div class="row"><button class="primary" onclick={leave}>Done</button></div>
  </section>
{:else}
  <article class="stack">
    <h1 class="sr-only">Describe this moment</h1>
    <TrackLine track={t} href={trackHref(t.key)}>
      <PreviewButton src={t.preview} title={t.title} />
    </TrackLine>
    <Story track={t} />

    <fieldset>
      <legend>I felt</legend>
      <div class="chips">
        {#each FELT as w (w.id)}
          <button class="chip" class:on={felt.includes(w.id)} aria-pressed={felt.includes(w.id)} onclick={() => (felt = toggle(felt, w.id))}>
            {w.en}{#if w.fa}<span class="fa" lang="fa">{w.fa}</span>{/if}
          </button>
        {/each}
      </div>
    </fieldset>

    <fieldset>
      <legend>It sounds</legend>
      <div class="chips">
        {#each SOUNDS as w (w.id)}
          <button class="chip" class:on={sounds === w.id} aria-pressed={sounds === w.id} onclick={() => (sounds = sounds === w.id ? undefined : w.id)}>{w.en}</button>
        {/each}
      </div>
    </fieldset>

    <fieldset>
      <legend>What pulls me</legend>
      <div class="chips">
        {#each PULLS as p (p.id)}
          <button class="chip" class:on={pulls.includes(p.id)} aria-pressed={pulls.includes(p.id)} onclick={() => togglePull(p.id)}>
            {p.en}{#if p.fa}<span class="fa" lang="fa">{p.fa}</span>{/if}
          </button>
        {/each}
      </div>
      {#each PULLS.filter((p) => p.finer && pulls.includes(p.id)) as p (p.id)}
        <div class="chips finer" role="group" aria-label={`Which part of ${p.en}`}>
          {#each p.finer ?? [] as f (f.id)}
            <button class="chip" class:on={pulls.includes(f.id)} aria-pressed={pulls.includes(f.id)} onclick={() => (pulls = toggle(pulls, f.id))}>
              {f.en}{#if f.fa}<span class="fa" lang="fa">{f.fa}</span>{/if}
            </button>
          {/each}
        </div>
      {/each}
    </fieldset>

    {#if showMode}
      <fieldset>
        <legend>Dastgāh / āvāz</legend>
        {#if suggested && mode !== suggested.id}
          <p class="small muted">The title names {suggested.en} ({suggested.fa}). <button class="chip" onclick={() => (mode = suggested.id)}>Use it</button></p>
        {/if}
        <select bind:value={mode} aria-label="Dastgāh or āvāz">
          <option value={undefined}>Not sure / not Persian</option>
          {#each ALL_MODES as m (m.id)}
            <option value={m.id}>{m.en} · {m.fa}</option>
          {/each}
        </select>
      </fieldset>
    {/if}

    <div>
      <label for="note">In your own words</label>
      <input id="note" type="text" bind:value={note} dir="auto" maxlength="500" placeholder="One line, if you like" />
    </div>

    {#if !t.admire}
      <fieldset>
        <legend>Do you admire it as music?</legend>
        <div class="chips">
          <button class="chip" class:on={admire === 'yes'} aria-pressed={admire === 'yes'} onclick={() => (admire = admire === 'yes' ? undefined : 'yes')}>yes</button>
          <button class="chip" class:on={admire === 'no'} aria-pressed={admire === 'no'} onclick={() => (admire = admire === 'no' ? undefined : 'no')}>not really</button>
        </div>
        <p class="small muted">Asked once per track. Liking something and admiring it can differ; neither is better.</p>
      </fieldset>
    {/if}

    <div class="row actions">
      <button class="primary" onclick={save} disabled={saving}>Save</button>
      {#if editing}
        <button class="ghost danger" onclick={remove}>Remove this moment</button>
      {:else if trigger !== 'seed' && trigger !== 'chosen'}
        <button class="ghost" onclick={putAway}>Put away</button>
      {/if}
      <button class="ghost" onclick={leave}>Cancel</button>
    </div>
    <p class="small muted">Every row is optional. {mode ? `Mode: ${modeById(mode)?.en}.` : ''}</p>
  </article>
{/if}

<style>
  fieldset { border: 0; margin: 0; padding: 0; }
  legend { font-weight: 600; margin-bottom: 0.4rem; padding: 0; }
  .chips { display: flex; flex-wrap: wrap; gap: 0.4rem; }
  .chips.finer { margin-top: 0.5rem; padding-left: 0.75rem; border-left: 2px solid var(--line); }
  .fa { margin-inline-start: 0.35rem; opacity: 0.75; }
  .plain { list-style: none; margin: 0; padding: 0; }
  .actions { margin-top: 1rem; }
  select { max-width: 100%; }
</style>
