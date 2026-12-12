<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { db, newId, record } from '../lib/db';
  import { go, trackHref } from '../lib/router.svelte';
  import { errorText, toast } from '../lib/ui.svelte';
  import { when } from '../lib/format';
  import { FELT, PULLS, SOUNDS, label } from '../domain/vocab';
  import { ALL_MODES, detectMode } from '../domain/dastgah';
  import { echo } from '../domain/moments';
  import { openKeys } from '../domain/inbox';
  import { refOf } from '../domain/world';
  import type { AdmireEvent, DismissEvent, MomentEvent, Trigger } from '../domain/types';
  import TrackLine from '../components/TrackLine.svelte';
  import Listen from '../components/Listen.svelte';

  let { id, params }: { id: string; params: URLSearchParams } = $props();
  const snap = $derived(store.snap);
  const key = $derived(snap.world.find(id) ?? id);
  const t = $derived(snap.world.tracks.get(key));
  const editing = $derived(params.get('m') ?? undefined);
  const from = $derived(params.get('from') as Trigger);
  const trigger = $derived(['repeat', 'return', 'love', 'paste', 'seed'].includes(from) ? from : 'chosen');
  const back = $derived(params.get('back') || '');

  let enjoyment = $state<MomentEvent['enjoyment']>();
  let resists = $state<string[]>([]);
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
      enjoyment = m.enjoyment;
      resists = [...m.resists];
      felt = [...m.felt];
      sounds = m.sounds;
      pulls = [...m.pulls];
      mode = m.dastgah;
      note = m.note ?? '';
    }
    loaded = true;
  });

  const suggested = $derived(t ? detectMode(t.title, t.album) : undefined);
  const hasMoment = $derived(!!(enjoyment || resists.length || felt.length || sounds || pulls.length || mode || note.trim()));
  const canSave = $derived(hasMoment || (!editing && !!admire));
  const pull = $derived(pulls.find((id) => id !== 'unsure'));
  const reactions = [['yes', 'Yes'], ['mixed', 'Mixed'], ['no', 'No']] as const;

  const toggle = (list: string[], w: string) => (list.includes(w) ? list.filter((x) => x !== w) : [...list, w]);
  function togglePull(id: string) {
    pulls = pulls.includes(id) ? pulls.filter((x) => x !== id && !x.startsWith(`${id}:`)) : [...pulls, id];
  }

  async function save() {
    if (!t || saving || !canSave) return;
    const original = editing ? t.moments.find((m) => m.id === editing) : undefined;
    if (editing && !original) {
      toast('This moment is no longer available. Start a new one.', 'error');
      return;
    }
    const track = refOf(t);
    saving = true;
    try {
      if (!hasMoment && admire) {
        await record<AdmireEvent>({ type: 'admire', track, value: admire });
        toast('Saved your view of this track');
        leave();
        return;
      }
      const moment = editing ?? newId();
      await db.transaction('rw', db.events, async () => {
        await record<MomentEvent>({
          type: 'moment',
          moment,
          track,
          trigger: original?.trigger ?? trigger,
          enjoyment,
          resists: $state.snapshot(resists),
          // Plain copies: IndexedDB can't store Svelte's reactive proxies.
          felt: $state.snapshot(felt),
          sounds,
          pulls: $state.snapshot(pulls),
          dastgah: mode,
          note: note.trim() || undefined,
        });
        if (admire) await record<AdmireEvent>({ type: 'admire', track, value: admire });
      });
      savedId = moment;
      document.getElementById('main')?.focus();
      window.scrollTo(0, 0);
    } catch (err) {
      toast(`Not saved: ${errorText(err)}`, 'error');
    } finally {
      saving = false;
    }
  }

  async function putAway() {
    if (!t) return;
    const keys = openKeys(snap.world, snap.signals, t.key);
    await db.transaction('rw', db.events, async () => {
      for (const k of keys) await record<DismissEvent>({ type: 'dismiss', key: k });
    });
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
    <TrackLine track={t} href={trackHref(t.key)}><Listen track={t} /></TrackLine>
    {#if enjoyment === 'yes' && (admire ?? t.admire) === 'no'}
      <p>You enjoyed it without admiring it. Which part would you put on again?</p>
    {:else if resists.length}
      <p>You marked <strong>{resists.map(label).join(', ')}</strong> as a distraction. Would another recording change that?</p>
    {:else if pull}
      <p>On another listen, notice when <strong>{label(pull)}</strong> first catches your attention. What changes just before it?</p>
    {:else if felt.length}
      <p>You felt <strong>{felt.map(label).join(', ')}</strong>. Was there a particular moment when that started?</p>
    {:else}
      <p>What would you listen for next time?</p>
    {/if}
    {#if result.before.length}
      <div class="card stack">
        <h2>Before, you said</h2>
        {#each result.before as m (m.id)}
          <div>
            <p class="muted small">{when(m.at)}</p>
            {#if m.enjoyment}<p>Enjoyed it · {m.enjoyment}</p>{/if}
            {#if m.resists.length}<p>Put off by {m.resists.map(label).join(', ')}</p>{/if}
            {#if m.sounds}<p>Sounded {SOUNDS.find((s) => s.id === m.sounds)?.en ?? m.sounds}</p>{/if}
            {#if m.felt.length || m.pulls.length}<p>{[...m.felt, ...m.pulls].map(label).join(', ')}</p>{/if}
            {#if m.dastgah}<p dir="auto">{m.dastgah}</p>{/if}
            {#if m.note}<p dir="auto">“{m.note}”</p>{/if}
          </div>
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
    {/if}
    <div class="row"><button class="primary" onclick={leave}>Done</button></div>
  </section>
{:else}
  <article class="stack">
    <h1 class="sr-only">Describe this moment</h1>
    <TrackLine track={t} href={trackHref(t.key)}>
      <Listen track={t} />
    </TrackLine>
    <p class="small muted">One answer is enough. Choose whatever fits this listen.</p>
    <fieldset>
      <legend>Did I enjoy it?</legend>
      <div class="chips">
        {#each reactions as [value, name]}
          <button class="chip" class:on={enjoyment === value} aria-pressed={enjoyment === value}
            onclick={() => (enjoyment = enjoyment === value ? undefined : value)}>{name}</button>
        {/each}
      </div>
    </fieldset>

    {#if enjoyment === 'mixed' || enjoyment === 'no' || resists.length}
      <fieldset>
        <legend>What put me off?</legend>
        <div class="chips">
          {#each PULLS.filter((p) => p.id !== 'memory' && p.id !== 'unsure') as p (p.id)}
            <button class="chip" class:on={resists.includes(p.id)} aria-pressed={resists.includes(p.id)} onclick={() => (resists = toggle(resists, p.id))}>{p.en}</button>
          {/each}
        </div>
      </fieldset>
    {/if}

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

    <details open={!!suggested || !!mode}>
      <summary>Persian mode</summary>
      <fieldset>
        <legend>Dastgāh / āvāz</legend>
        {#if suggested && mode !== suggested.id}
          <p class="small muted">The title or album mentions {suggested.en} ({suggested.fa}). <button class="chip" onclick={() => (mode = suggested.id)}>Use it</button></p>
        {/if}
        <select bind:value={mode} aria-label="Dastgāh or āvāz">
          <option value={undefined}>Not sure / not Persian</option>
          {#each ALL_MODES as m (m.id)}
            <option value={m.id}>{m.en} · {m.fa}</option>
          {/each}
        </select>
      </fieldset>
    </details>

    <div>
      <label for="note">In your own words</label>
      <input id="note" type="text" bind:value={note} dir="auto" maxlength="500" placeholder="One line, if you like" />
    </div>

    <fieldset>
      <legend>Do you admire it as music?</legend>
      <div class="chips">
        <button class="chip" class:on={admire === 'yes'} aria-pressed={admire === 'yes'} onclick={() => (admire = admire === 'yes' ? undefined : 'yes')}>yes</button>
        <button class="chip" class:on={admire === 'no'} aria-pressed={admire === 'no'} onclick={() => (admire = admire === 'no' ? undefined : 'no')}>not really</button>
      </div>
      <p class="small muted">Optional. Answering sets your view of this track.</p>
    </fieldset>

    <div class="row actions">
      <button class="primary" onclick={save} disabled={saving || !canSave}>Save</button>
      {#if editing}
        <button class="ghost danger" onclick={remove}>Remove this moment</button>
      {:else if trigger !== 'seed' && trigger !== 'chosen'}
        <button class="ghost" onclick={putAway}>Put away</button>
      {/if}
      <button class="ghost" onclick={leave}>Cancel</button>
    </div>

  </article>
{/if}

<style>
  fieldset { border: 0; margin: 0; padding: 0; }
  legend { font-weight: 600; margin-bottom: 0.4rem; padding: 0; }
  .chips { display: flex; flex-wrap: wrap; gap: 0.4rem; }
  .chips.finer { margin-top: 0.5rem; padding-left: 0.75rem; border-left: 2px solid var(--line); }
  .fa { margin-inline-start: 0.35rem; opacity: 0.75; }
  .plain { list-style: none; margin: 0; padding: 0; }
  .actions {
    position: sticky; bottom: calc(var(--bottom) + var(--player-h)); background: var(--bg);
    border-top: 1px solid var(--line); padding: 0.5rem 0; z-index: 1;
  }
  .actions .primary { flex: 1; }
  @media (max-height: 560px) { .actions { position: static; } }
  select { max-width: 100%; }
</style>
