<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { newId, record } from '../lib/db';
  import { trackHref } from '../lib/router.svelte';
  import { copy, errorText, undoable } from '../lib/ui.svelte';
  import { dateText, plural } from '../lib/format';
  import { searchApple } from '../lib/catalogue';
  import { label, QUESTIONS } from '../domain/vocab';
  import { modeById } from '../domain/dastgah';
  import { listenAgain, lastingVsCrush, MIN_PER_SIDE, persianVsOther, portrait, questions, type Comparison, type StandOut } from '../domain/lab';
  import { reflectionPrompt } from '../domain/prompt';
  import { refOf } from '../domain/world';
  import type { AppleSong } from '../domain/parse';
  import type { ExperimentEvent, NotMeEvent, TrackRef } from '../domain/types';
  import TrackLine from '../components/TrackLine.svelte';
  import Listen from '../components/Listen.svelte';

  const snap = $derived(store.snap);
  const invitation = $derived(listenAgain(snap.world, snap.signals));
  const p = $derived(portrait(snap.world));
  const po = $derived(persianVsOther(snap.world));
  const lc = $derived(lastingVsCrush(snap.world, snap.signals));
  const qs = $derived(questions(snap.world));
  const comparisons = $derived([po, lc.comparison]);
  const tested = $derived(comparisons.reduce((n, c) => n + c.tested, 0));
  const visible = (c: Comparison) => c.standOuts.filter((s) => !snap.world.notMe.has(s.id));
  const hiddenCount = $derived(comparisons.reduce((n, c) => n + c.standOuts.filter((s) => snap.world.notMe.has(s.id)).length, 0));
  const wordLabel = (w: string) => (w.startsWith('mode:') ? `${modeById(w.slice(5))?.en ?? w.slice(5)} (mode)` : label(w));

  function sentence(c: Comparison, s: StandOut) {
    const [more, less] = s.towards === 'a' ? [c.sides.a, c.sides.b] : [c.sides.b, c.sides.a];
    const [m, l] = s.towards === 'a' ? [s.a, s.b] : [s.b, s.a];
    return `“${wordLabel(s.word)}” comes up more in the ${more} tracks you described: ${m.with} of ${m.of}, against ${l.with} of ${l.of} ${less}.`;
  }

  async function notMe(s: StandOut) {
    await record<NotMeEvent>({ type: 'notme', finding: s.id });
    undoable('Hidden. It still counts towards the number of comparisons.', async () => {
      await record<NotMeEvent>({ type: 'notme', finding: s.id, back: true });
    });
  }

  // Experiments.
  let adding = $state(false);
  let kind = $state<ExperimentEvent['kind']>('version');
  let question = $state(QUESTIONS[0].id);
  let answer = $state<string | undefined>();
  let note = $state('');
  let a = $state<TrackRef | undefined>();
  let b = $state<TrackRef | undefined>();
  let term = $state('');
  let found = $state<AppleSong[]>([]);
  let searchError = $state('');
  const KINDS: { id: ExperimentEvent['kind']; label: string; hint: string }[] = [
    { id: 'version', label: 'Version pair', hint: 'The same song by another performer: does it still move you? Listen for what changes with the voice and arrangement.' },
    { id: 'setar', label: 'Play it yourself', hint: 'Play the melody on setar: the tune without the voice.' },
    { id: 'words-off', label: 'Words off', hint: 'An instrumental version: what is left without the poem?' },
    { id: 'other', label: 'Other', hint: 'Anything else you tried.' },
  ];
  const q = $derived(QUESTIONS.find((x) => x.id === question)!);

  async function find() {
    if (!term.trim()) return;
    searchError = '';
    try {
      found = await searchApple(term, 10);
    } catch (err) {
      searchError = errorText(err);
    }
  }

  async function saveExperiment(e: SubmitEvent) {
    e.preventDefault();
    await record<ExperimentEvent>({ type: 'experiment', experiment: newId(), kind, question, a: a && refOf(a), b: b && refOf(b), answer, note: note.trim() || undefined });
    adding = false;
    a = b = answer = undefined;
    note = term = '';
    found = [];
  }

  const promptText = $derived(reflectionPrompt(snap.world, snap.signals, p, comparisons, qs));
</script>

<h1>Lab</h1>
<p class="muted small coverage">
  In what you've described so far: {plural(p.tracks, 'track')}{p.from ? dateText(p.from) === dateText(p.to!) ? ' on ' + dateText(p.from) : ' between ' + dateText(p.from) + ' and ' + dateText(p.to!) : ''}.
  Only your own choices and recorded plays count.
  {#if p.explore}Left out {plural(p.explore, 'track')} first opened or rated in Explore.{/if}
</p>

{#if !p.tracks}
  <p class="empty">Nothing described yet. Start with <a href="#/seed">the songs that made you</a>, or describe a moment from Now.</p>
{:else}
  {#if invitation}
    <section class="section card stack" aria-labelledby="again">
      <h2 id="again">Listen again</h2>
      <p>{invitation.evidence}</p>
      {#each invitation.tracks as track (track.key)}
        <TrackLine {track} href={trackHref(track.key)}><Listen {track} /></TrackLine>
      {/each}
      <p>{invitation.ask}</p>
    </section>
  {/if}

  {#if p.rows.length}
  <section class="section" aria-labelledby="words">
    <h2 id="words">Your words</h2>
    <p class="muted small">How many of the tracks you described carry each word. Plain counts, nothing more.</p>
    <table>
      <thead><tr><th scope="col">Word</th>{#if p.persian}<th scope="col">Persian</th>{/if}{#if p.other}<th scope="col">Other</th>{/if}<th scope="col">All</th></tr></thead>
      <tbody>
        {#each p.rows as r (r.word)}
          <tr><th scope="row">{wordLabel(r.word)}</th>{#if p.persian}<td>{r.persian} of {p.persian}</td>{/if}{#if p.other}<td>{r.other} of {p.other}</td>{/if}<td>{r.all} of {p.tracks}</td></tr>
        {/each}
      </tbody>
    </table>
    {#if p.unknown}<p class="small muted">{plural(p.unknown, 'track')} with no artist tag. <a href="#/library?view=artists">Tag artists</a> to compare Persian and other music.</p>{/if}
  </section>
  {/if}

  <details class="section stack" open={!!tested}>
    <summary>Compare groups</summary>
    <h2 id="standouts">Stand-outs</h2>
    <p class="muted small">
      Fisher’s exact test covers {plural(tested, 'comparison')} with at least {MIN_PER_SIDE} tracks per side.
      In a single round, about 1 in 20 such comparisons can pass by chance alone. Repeated checks and several tracks from one artist can mislead.
      <strong>Noticed</strong> means an early sign; <strong>held up</strong> means it showed again on tracks you described afterwards.
    </p>

    {#each comparisons as c (c.id)}
      {@const shown = visible(c)}
      <div class="card stack">
        <h3>{c.id === 'persian-other' ? 'Persian vs other' : 'What lasted vs crushes'}</h3>
        {#if c.id === 'lasting-crush'}
          <p class="small muted">Among tracks you played again and again, comparing those that lasted (3+ months) with repeats recorded in fewer months after half a year. Only words you gave before the outcome was known count.</p>
        {/if}
        {#if c.units.filter((u) => u.side === 'a').length < MIN_PER_SIDE || c.units.filter((u) => u.side === 'b').length < MIN_PER_SIDE}
          <p class="small">Needs {MIN_PER_SIDE} described tracks on each side; so far {c.units.filter((u) => u.side === 'a').length} {c.sides.a} and {c.units.filter((u) => u.side === 'b').length} {c.sides.b}.{c.id === 'lasting-crush' ? ' Outcomes take half a year to be known.' : ''}</p>
        {:else if !shown.length}
          <p class="small">Nothing stands out yet: the differences so far could be luck.</p>
        {/if}
        {#each shown as s (s.id)}
          <div class="finding">
            <p><span class="badge" class:held={s.status === 'held-up'}>{s.status === 'held-up' ? 'Held up' : 'Noticed'}</span> {sentence(c, s)}</p>
            <p class="small muted">
              {s.status === 'held-up' ? `Seen again on ${s.since.a} + ${s.since.b} tracks described after ${dateText(s.noticed)}.` : `An early sign since ${dateText(s.noticed)}, not yet checked on new tracks (${s.since.a} + ${s.since.b} so far; ${MIN_PER_SIDE} a side needed).`}
              For example:
              {#each s.examples as t, i (t.key)}<a href={trackHref(t.key)} dir="auto">{t.title}</a>{i < s.examples.length - 1 ? ', ' : ''}{/each}.
            </p>
            <button class="ghost small" onclick={() => notMe(s)}>Not me</button>
          </div>
        {/each}
        {#if c.id === 'lasting-crush' && lc.hindsight.length}
          <p class="small muted">{plural(lc.hindsight.length, 'track')} with later descriptions or edits. Those entries are left out.</p>
        {/if}
      </div>
    {/each}
    {#if hiddenCount}<p class="small muted">{plural(hiddenCount, 'stand-out')} hidden as “not me”.</p>{/if}
  </details>

  {#if qs.some((x) => x.items)}
  <section class="section stack" aria-labelledby="questions">
    <h2 id="questions">Open questions</h2>
    {#each qs.filter((x) => x.items) as s (s.question.id)}
      <div class="card">
        <h3>{s.question.ask}</h3>
        <p class="small muted">{s.question.about === 'persian' ? 'From the Persian tracks you described' : 'From tracks you said sound sad or bittersweet'}. {plural(s.items, 'track')}. Experiments are shown separately.</p>
        <ul class="answers">
          {#each s.answers as ans (ans.id)}
            <li><span>{ans.label}</span><span class="muted">{ans.words} from your words{ans.experiments ? `, ${ans.experiments} from experiments` : ''}</span></li>
          {/each}
        </ul>
        <p class="small">
          {#if s.leaning}
            Leaning towards <strong>{s.leaning.answer}</strong> over {s.leaning.over} ({s.leaning.a} tracks to {s.leaning.b}). Provisional: new items may change it.
          {:else}
            Counts only. A track can support more than one answer.
          {/if}
        </p>
      </div>
    {/each}
  </section>

  {/if}
  <section class="section stack" aria-labelledby="experiments">
    <h2 id="experiments">Experiments</h2>
    {#each snap.world.experiments as x (x.id)}
      <div class="card small">
        <p><strong>{KINDS.find((k) => k.id === x.kind)?.label ?? x.kind}</strong> · {QUESTIONS.find((qq) => qq.id === x.question)?.ask ?? x.question} · {dateText(x.at)}</p>
        {#if x.a || x.b}<p dir="auto">{x.a ? `${x.a.artist} – ${x.a.title}` : '—'} / {x.b ? `${x.b.artist} – ${x.b.title}` : '—'}</p>{/if}
        <p>{x.answer ? `Supports: ${QUESTIONS.find((qq) => qq.id === x.question)?.answers.find((aa) => aa.id === x.answer)?.label ?? x.answer}` : 'Supports none of the answers'}{x.note ? ` · “${x.note}”` : ''}</p>
      </div>
    {/each}
    {#if adding}
      <form class="card stack" onsubmit={saveExperiment}>
        <div>
          <label for="x-kind">Kind</label>
          <select id="x-kind" bind:value={kind}>{#each KINDS as k (k.id)}<option value={k.id}>{k.label}</option>{/each}</select>
          <p class="small muted">{KINDS.find((k) => k.id === kind)?.hint}</p>
        </div>
        <div>
          <label for="x-q">Question</label>
          <select id="x-q" bind:value={question} onchange={() => (answer = undefined)}>{#each QUESTIONS as qq (qq.id)}<option value={qq.id}>{qq.ask}</option>{/each}</select>
        </div>
        {#if kind === 'version'}
          <div class="stack">
            <p class="small" dir="auto">Find two versions and listen to both: {a ? `A: ${a.artist} – ${a.title}` : 'A: —'} · {b ? `B: ${b.artist} – ${b.title}` : 'B: —'}</p>
            <div class="row">
              <input type="search" bind:value={term} placeholder="Song title" aria-label="Find versions" dir="auto" onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); find(); } }} />
              <button type="button" onclick={find}>Find</button>
            </div>
            {#if searchError}<p class="small" role="alert">{searchError}</p>{/if}
            {#each found as r (r.appleId)}
              <div class="spread"><span class="small" dir="auto">{r.artist} – {r.title}</span><span class="row"><Listen track={r} /><button type="button" class="small" onclick={() => (a = r)}>A</button><button type="button" class="small" onclick={() => (b = r)}>B</button></span></div>
            {/each}
          </div>
        {/if}
        <fieldset>
          <legend class="small">Which answer does it support?</legend>
          <div class="row">
            {#each q.answers as ans (ans.id)}
              <button type="button" class="chip" class:on={answer === ans.id} aria-pressed={answer === ans.id} onclick={() => (answer = answer === ans.id ? undefined : ans.id)}>{ans.label}</button>
            {/each}
          </div>
        </fieldset>
        <div>
          <label for="x-note">What you noticed</label>
          <input id="x-note" type="text" maxlength="1000" bind:value={note} dir="auto" />
        </div>
        <div class="row"><button class="primary">Save experiment</button><button type="button" class="ghost" onclick={() => (adding = false)}>Cancel</button></div>
      </form>
    {:else}
      <div class="row"><button onclick={() => (adding = true)}>New experiment</button></div>
    {/if}
  </section>

  <section class="section stack" aria-labelledby="reflect">
    <h2 id="reflect">Reflect with an assistant</h2>
    <p class="muted small">Copy a summary of your own words into any assistant you choose. Nava itself sends nothing.</p>
    <div class="row"><button onclick={() => copy(promptText, 'Prompt copied')}>Copy prompt</button></div>
    <details><summary class="small">See what it says</summary><pre dir="auto">{promptText}</pre></details>
  </section>
{/if}

<style>
  .coverage { margin-bottom: 1rem; }
  table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
  th, td { text-align: start; padding: 0.35rem 0.25rem; border-bottom: 1px solid var(--line); }
  td { color: var(--muted); }
  thead th { color: var(--muted); font-weight: 500; }
  .finding + .finding { border-top: 1px solid var(--line); padding-top: 0.75rem; }
  .finding p { margin-bottom: 0.35rem; }
  .badge { display: inline-block; font-size: 0.75rem; padding: 0.1rem 0.5rem; border-radius: 999px; border: 1px solid var(--line); color: var(--muted); margin-inline-end: 0.25rem; }
  .badge.held { border-color: var(--accent); color: var(--accent); }
  .answers { list-style: none; padding: 0; margin: 0.5rem 0; }
  .answers li { display: flex; justify-content: space-between; gap: 1rem; padding: 0.2rem 0; }
  pre { white-space: pre-wrap; font-size: 0.8rem; background: var(--surface-2); padding: 0.75rem; border-radius: 8px; overflow-wrap: anywhere; }
  fieldset { border: 0; padding: 0; margin: 0; }
</style>
