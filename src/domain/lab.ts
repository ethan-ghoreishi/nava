// The Lab: what your own words add up to, claiming only what the evidence supports.
//  - The unit is a track (its words: everything you said across its moments).
//  - Only tracks you found yourself: Explore-originated tracks would feed the Lab its own seeds.
//  - Stand-outs are *noticed* when Fisher's test first passes, and *held up* only when the same
//    direction shows again on new tracks described afterwards.

import { ALPHA, fisher, signTest } from './stats';
import { label, QUESTIONS, type Question } from './vocab';
import type { Signals } from './signals';
import { language, type Track, type World } from './world';

export const MIN_PER_SIDE = 5;

export interface Unit {
  track: Track;
  side: 'a' | 'b';
  words: Set<string>;
  /** When this track's evidence arrived: what "new since noticed" is measured against. */
  entry: number;
  first?: number;
}

export interface StandOut {
  id: string;
  comparison: 'persian-other' | 'lasting-crush';
  word: string;
  /** Tracks with the word / all tracks, per side, on all the evidence. */
  a: { with: number; of: number };
  b: { with: number; of: number };
  /** Which side the word leans to. */
  towards: 'a' | 'b';
  status: 'noticed' | 'held-up';
  noticed: number;
  /** New tracks per side since it was noticed. */
  since: { a: number; b: number };
  examples: Track[];
}

export interface Comparison {
  id: StandOut['comparison'];
  sides: { a: string; b: string };
  units: Unit[];
  /** How many words had enough tracks on each side to be tested. */
  tested: number;
  standOuts: StandOut[];
}

/** Every word on a track, from the given moments. */
function wordsOf(moments: Track['moments']): Set<string> {
  const out = new Set<string>();
  for (const m of moments) {
    for (const w of [...m.felt, ...m.pulls]) out.add(w);
    for (const w of m.resists) out.add('resist:' + w);
    if (m.enjoyment) out.add('enjoy:' + m.enjoyment);
    if (m.sounds) out.add(`sounds:${m.sounds}`);
    if (m.dastgah) out.add(`mode:${m.dastgah}`);
  }
  return out;
}

const counts = (units: Unit[], word: string) => {
  const a = units.filter((u) => u.side === 'a');
  const b = units.filter((u) => u.side === 'b');
  return { a: { with: a.filter((u) => u.words.has(word)).length, of: a.length }, b: { with: b.filter((u) => u.words.has(word)).length, of: b.length } };
};

const passes = (c: ReturnType<typeof counts>) =>
  c.a.of >= MIN_PER_SIDE && c.b.of >= MIN_PER_SIDE && fisher(c.a.with, c.a.of - c.a.with, c.b.with, c.b.of - c.b.with) < ALPHA;

const lean = (c: ReturnType<typeof counts>): 'a' | 'b' | undefined => {
  const d = c.a.with / Math.max(1, c.a.of) - c.b.with / Math.max(1, c.b.of);
  return d > 0 ? 'a' : d < 0 ? 'b' : undefined;
};

export function compare(id: StandOut['comparison'], sides: Comparison['sides'], units: Unit[]): Comparison {
  const sorted = [...units].sort((x, y) => x.entry - y.entry);
  const vocabulary = new Set(units.flatMap((u) => [...u.words]));
  const standOuts: StandOut[] = [];
  let tested = 0;
  const all = counts(units, '');
  if (all.a.of < MIN_PER_SIDE || all.b.of < MIN_PER_SIDE) return { id, sides, units, tested: 0, standOuts };
  for (const word of vocabulary) {
    tested++;
    const now = counts(units, word);
    if (!passes(now)) continue;
    // The first point, adding tracks in the order their evidence arrived, at which the test passed.
    let noticedAt: number | undefined;
    let noticedTowards: 'a' | 'b' | undefined;
    const c = { a: { with: 0, of: 0 }, b: { with: 0, of: 0 } };
    for (let i = 0; i < sorted.length; i++) {
      const side = c[sorted[i].side];
      side.of++;
      if (sorted[i].words.has(word)) side.with++;
      if (i + 1 < sorted.length && sorted[i + 1].entry === sorted[i].entry) continue;
      if (passes(c)) {
        noticedAt = sorted[i].entry;
        noticedTowards = lean(c);
        break;
      }
    }
    if (noticedAt === undefined || !noticedTowards) continue;
    if (lean(now) !== noticedTowards) continue;
    const fresh = units.filter((u) => (u.first ?? u.entry) > noticedAt!);
    const f = counts(fresh, word);
    const heldUp = f.a.of >= MIN_PER_SIDE && f.b.of >= MIN_PER_SIDE && lean(f) === noticedTowards;
    standOuts.push({
      id: `${id}:${word}`,
      comparison: id,
      word,
      a: now.a,
      b: now.b,
      towards: noticedTowards,
      status: heldUp ? 'held-up' : 'noticed',
      noticed: noticedAt,
      since: { a: f.a.of, b: f.b.of },
      examples: units.filter((u) => u.side === noticedTowards && u.words.has(word)).slice(-3).map((u) => u.track),
    });
  }
  standOuts.sort((x, y) => (x.status === y.status ? fisherOf(x) - fisherOf(y) : x.status === 'held-up' ? -1 : 1));
  return { id, sides, units, tested, standOuts };
}

const fisherOf = (s: StandOut) => fisher(s.a.with, s.a.of - s.a.with, s.b.with, s.b.of - s.b.with);

/** Tracks you found yourself and described. */
export const ownDescribed = (world: World) => [...world.tracks.values()].filter((t) => t.fromExplore === undefined && t.moments.some((m) => m.note || m.enjoyment || m.resists.length || m.felt.length || m.pulls.length || m.sounds || m.dastgah));

const firstDescribed = (t: Track) => Math.min(...t.moments.map((m) => m.first));

export function persianVsOther(world: World): Comparison {
  const units: Unit[] = [];
  for (const t of ownDescribed(world)) {
    const lang = language(world.artists.get(t.artistKey));
    if (lang === 'unknown') continue;
    units.push({ track: t, side: lang === 'persian' ? 'a' : 'b', words: wordsOf(t.moments), first: firstDescribed(t), entry: Math.max(t.moments[0].at, world.artists.get(t.artistKey)?.taggedAt ?? 0) });
  }
  return compare('persian-other', { a: 'Persian', b: 'other' }, units);
}

export interface Hindsight {
  track: Track;
  outcome: 'lasting' | 'crush';
}

/**
 * Lasting vs crush, among tracks that had a repeat, using only words given before the outcome
 * was known. Words given later are hindsight: listed, not used.
 */
export function lastingVsCrush(world: World, signals: Map<string, Signals>): { comparison: Comparison; hindsight: Hindsight[] } {
  const units: Unit[] = [];
  const hindsight: Hindsight[] = [];
  for (const t of ownDescribed(world)) {
    const s = signals.get(t.key);
    if (!s?.outcome || !s.repeats.length) continue;
    const before = t.moments.filter((m) => m.at < s.outcome!.known);
    if (before.length < t.moments.length) hindsight.push({ track: t, outcome: s.outcome.kind });
    if (!before.length) continue;
    units.push({ track: t, side: s.outcome.kind === 'lasting' ? 'a' : 'b', words: wordsOf(before), first: firstDescribed(t), entry: Math.max(s.outcome.known, s.repeats[0].at) });
  }
  return { comparison: compare('lasting-crush', { a: 'lasting', b: 'crush' }, units), hindsight };
}

export interface PortraitRow {
  word: string;
  all: number;
  persian: number;
  other: number;
}

export interface Portrait {
  tracks: number;
  persian: number;
  other: number;
  unknown: number;
  explore: number;
  rows: PortraitRow[];
  from?: number;
  to?: number;
}

/** Plain counts of your words, Persian and other side by side. No claims beyond the counts. */
export function portrait(world: World): Portrait {
  const own = ownDescribed(world);
  const rows = new Map<string, PortraitRow>();
  let persian = 0;
  let other = 0;
  let unknown = 0;
  for (const t of own) {
    const lang = language(world.artists.get(t.artistKey));
    if (lang === 'persian') persian++;
    else if (lang === 'other') other++;
    else unknown++;
    for (const w of wordsOf(t.moments)) {
      const r = rows.get(w) ?? { word: w, all: 0, persian: 0, other: 0 };
      r.all++;
      if (lang === 'persian') r.persian++;
      if (lang === 'other') r.other++;
      rows.set(w, r);
    }
  }
  const times = own.flatMap((t) => t.moments.map((m) => m.first));
  return {
    tracks: own.length,
    persian,
    other,
    unknown,
    explore: [...world.tracks.values()].filter((t) => t.fromExplore !== undefined && t.moments.length).length,
    rows: [...rows.values()].sort((a, b) => b.all - a.all || a.word.localeCompare(b.word)),
    from: times.length ? Math.min(...times) : undefined,
    to: times.length ? Math.max(...times) : undefined,
  };
}

export interface QuestionState {
  question: Question;
  /** Tracks the question is about, and the experiments that bear on it. */
  items: number;
  answers: { id: string; label: string; words: number; experiments: number; total: number }[];
  leaning?: { answer: string; over: string; a: number; b: number };
}

/** An open question: counts per answer, and "leaning" only when the sign test says so. */
export function questions(world: World): QuestionState[] {
  return QUESTIONS.map((q) => {
    const tracks = ownDescribed(world).filter((t) =>
      q.about === 'persian'
        ? language(world.artists.get(t.artistKey)) === 'persian'
        : t.moments.some((m) => m.sounds === 'sad' || m.sounds === 'bittersweet'),
    );
    // The feeling and the sound need to come from the same listen.
    const items: Set<string>[] = tracks.map((t) => {
      const w = wordsOf(q.about === 'melancholy'
        ? t.moments.filter((m) => m.sounds === 'sad' || m.sounds === 'bittersweet')
        : t.moments);
      return new Set(q.answers.filter((a) => a.words.some((x) => w.has(x))).map((a) => a.id));
    });
    const experiments = world.experiments.filter((e) => e.question === q.id && e.answer &&
      ![e.a, e.b].some((r) => r && world.tracks.get(world.keyOf(r))?.fromExplore !== undefined));
    const answers = q.answers.map((a) => {
      const words = items.filter((s) => s.has(a.id)).length;
      const exp = experiments.filter((e) => e.answer === a.id).length;
      return { id: a.id, label: a.label, words, experiments: exp, total: words };
    });
    const ranked = [...answers].sort((x, y) => y.total - x.total);
    let leaning: QuestionState['leaning'];
    if (ranked.length >= 2) {
      const [lead, next] = ranked;
      const a = items.filter((s) => s.has(lead.id) && !s.has(next.id)).length;
      const b = items.filter((s) => s.has(next.id) && !s.has(lead.id)).length;
      if (a + b >= MIN_PER_SIDE && a > b && signTest(a, a + b) < ALPHA) leaning = { answer: lead.label, over: next.label, a, b };
    }
    return { question: q, items: items.length, answers, leaning };
  });
}

/** A listening question anchored in named observations, even with just one song. */
export function listenAgain(world: World, signals: Map<string, Signals>) {
  const tracks = ownDescribed(world).sort((a, b) => b.moments[0].at - a.moments[0].at);
  for (const t of tracks) {
    const m = t.moments[0];
    if (m.enjoyment === 'yes' && t.admire === 'no') {
      return { tracks: [t], evidence: 'You enjoyed this one and marked “not really” for admiration.', ask: 'Which few seconds would you play again? What matters to you there?' };
    }
    for (const part of m.resists) {
      if (part === 'unsure') continue;
      const match = tracks.find((o) => o !== t && o.moments.some((x) => x.pulls.includes(part)));
      if (match) return { tracks: [t, match], evidence: 'You marked ' + label(part) + ' as a distraction on the first track and a draw on the second.', ask: 'Play the two passages back to back. What changes for you?' };
    }
    if (m.sounds === 'sad' && m.felt.includes('comforted')) {
      return { tracks: [t], evidence: 'You heard sadness and felt comfort on the same listen.', ask: 'When did the comfort arrive? Try listening to just the accompaniment.' };
    }
  }
  const t = tracks.find((x) => signals.get(x.key)?.repeats.length) ?? tracks[0];
  if (!t) return;
  const m = t.moments[0];
  const part = m.pulls.find((w) => w !== 'unsure');
  const feeling = m.felt[0];
  const evidence = part ? 'You picked out ' + label(part) + '.' : feeling ? 'You marked “' + label(feeling) + '” on this track.' : 'From your listening notes.';
  const ask = signals.get(t.key)?.repeats.length ? 'Three plays in a week. Which moment were you waiting for on the next listen?'
    : part ? 'Listen past it for a moment. What else is holding your attention?' : 'Try it at a different time of day. What feels different?';
  return { tracks: [t], evidence, ask };
}
