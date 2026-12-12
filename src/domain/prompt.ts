// "Reflect with an assistant": a prompt you copy into any assistant you choose. Nava calls none.

import { hasArabicScript, isolate } from './text';
import { label } from './vocab';
import { modeById } from './dastgah';
import type { Comparison, Portrait, QuestionState } from './lab';
import type { Signals } from './signals';
import type { World } from './world';

const wordLabel = (w: string) => (w.startsWith('mode:') ? `in ${modeById(w.slice(5))?.en ?? w.slice(5)}` : label(w));
const day = (ms?: number) => (ms ? new Date(ms).toISOString().slice(0, 10) : '?');

export function reflectionPrompt(world: World, signals: Map<string, Signals>, p: Portrait, comparisons: Comparison[], qs: QuestionState[]): string {
  const lines: string[] = [
    'I keep a private listening journal. Below is what I have described so far: my own words about tracks I chose to describe, and some counts.',
    'Please help me reflect on it. These are small numbers from tracks I chose to describe, so: do not tell me who I am or diagnose me, say where the evidence is thin, and ask me questions rather than drawing conclusions.',
    '',
    `Coverage: ${p.tracks} tracks I described between ${day(p.from)} and ${day(p.to)} (by Persian artists: ${p.persian}, other: ${p.other}, not tagged: ${p.unknown}). Tracks found through suggestions are left out. Listening outside my browser is not captured.`,
    '',
    'Words I used (number of tracks; Persian / other):',
    ...p.rows.slice(0, 25).map((r) => `- ${wordLabel(r.word)}: ${r.all} (${r.persian} / ${r.other})`),
  ];
  const standOuts = comparisons.flatMap((c) => c.standOuts.filter((s) => !world.notMe.has(s.id)).map((s) => ({ c, s })));
  if (standOuts.length) {
    lines.push('', `Differences that passed Fisher's exact test (${comparisons.reduce((n, c) => n + c.tested, 0)} comparisons were run, about 1 in 20 can pass by chance in a single round and repeated checks increase that risk):`);
    for (const { c, s } of standOuts) {
      lines.push(`- ${wordLabel(s.word)}: ${s.a.with} of ${s.a.of} ${c.sides.a} tracks vs ${s.b.with} of ${s.b.of} ${c.sides.b}; ${s.status === 'held-up' ? 'held up on tracks described later' : 'noticed, not yet checked on new tracks'}`);
    }
  }
  lines.push('', 'Open questions I am exploring:');
  for (const q of qs) {
    lines.push(`- ${q.question.ask} ${q.answers.map((a) => `${a.label}: ${a.total}`).join(' · ')} (of ${q.items} items)${q.leaning ? `; leaning towards ${q.leaning.answer}` : ''}`);
  }
  const own = [...world.tracks.values()].filter((t) => t.fromExplore === undefined);
  const notes = own.flatMap((t) => t.moments.filter((m) => m.note).map((m) => ({ t, m }))).sort((a, b) => b.m.at - a.m.at).slice(0, 15);
  if (notes.length) {
    lines.push('', 'Some of my notes:');
    for (const { t, m } of notes) lines.push(`- “${m.note}” (${t.artist} – ${t.title}; felt ${m.felt.map(label).join(', ') || '—'})`);
  }
  const lasting = own.filter((t) => signals.get(t.key)?.outcome?.kind === 'lasting').sort((a, b) => b.plays.length - a.plays.length).slice(0, 15);
  if (lasting.length) {
    lines.push('', 'Tracks I keep returning to (played in 3+ different months):');
    for (const t of lasting) lines.push(`- ${t.artist} – ${t.title} (${t.plays.length} plays)`);
  }
  // Isolate only lines mixing in Persian, so they can't reorder the text around them.
  return lines.map((l) => (hasArabicScript(l) ? isolate(l) : l)).join('\n');
}
