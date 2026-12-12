// The words on the moment card. Ids are stored; labels can change freely.
// Felt: the Geneva Emotional Music Scale's families (what music makes people feel), plus "comforted".

export interface Word {
  id: string;
  en: string;
  fa?: string;
}

export const FELT: Word[] = [
  { id: 'moved', en: 'moved', fa: 'حال' },
  { id: 'longing', en: 'longing', fa: 'دلتنگی' },
  { id: 'tender', en: 'tender', fa: 'لطافت' },
  { id: 'nostalgic', en: 'nostalgic', fa: 'یاد گذشته' },
  { id: 'peaceful', en: 'peaceful', fa: 'آرامش' },
  { id: 'comforted', en: 'comforted', fa: 'تسلی' },
  { id: 'joyful', en: 'joyful', fa: 'شادی' },
  { id: 'powerful', en: 'powerful', fa: 'شور' },
  { id: 'restless', en: 'restless', fa: 'بی‌قراری' },
  { id: 'sad', en: 'sad', fa: 'اندوه' },
  { id: 'bored', en: 'bored', fa: 'بی‌حوصله' },
  { id: 'irritated', en: 'irritated', fa: 'کلافه' },
  { id: 'awe', en: 'awe', fa: 'شگفتی' },
];

/** What the music expresses, kept apart from what you felt. */
export const SOUNDS: Word[] = [
  { id: 'sad', en: 'sad' },
  { id: 'bright', en: 'bright' },
  { id: 'bittersweet', en: 'bittersweet' },
  { id: 'neither', en: 'neither' },
];

export interface Pull extends Word {
  finer?: Word[];
}

export const PULLS: Pull[] = [
  { id: 'voice', en: 'the voice', finer: [{ id: 'voice:timbre', en: 'its colour' }, { id: 'voice:tahrir', en: 'tahrir', fa: 'تحریر' }, { id: 'voice:delivery', en: 'the delivery' }] },
  { id: 'melody', en: 'the melody', finer: [{ id: 'melody:mode', en: 'the mode', fa: 'دستگاه' }, { id: 'melody:phrase', en: 'a phrase' }, { id: 'melody:build', en: 'the build' }] },
  { id: 'words', en: 'the words', fa: 'شعر', finer: [{ id: 'words:poem', en: 'the poem' }, { id: 'words:line', en: 'a line' }, { id: 'words:meaning', en: 'what it says' }] },
  { id: 'rhythm', en: 'the rhythm', finer: [{ id: 'rhythm:groove', en: 'the groove' }, { id: 'rhythm:pulse', en: 'the pulse' }] },
  {
    id: 'instrument',
    en: 'an instrument',
    finer: [
      { id: 'instrument:setar', en: 'setar', fa: 'سه‌تار' },
      { id: 'instrument:tar', en: 'tar', fa: 'تار' },
      { id: 'instrument:kamancheh', en: 'kamancheh', fa: 'کمانچه' },
      { id: 'instrument:ney', en: 'ney', fa: 'نی' },
      { id: 'instrument:santur', en: 'santur', fa: 'سنتور' },
      { id: 'instrument:tombak', en: 'tombak', fa: 'تنبک' },
      { id: 'instrument:piano', en: 'piano' },
      { id: 'instrument:strings', en: 'strings' },
      { id: 'instrument:guitar', en: 'guitar' },
      { id: 'instrument:other', en: 'another' },
    ],
  },
  { id: 'sound', en: 'the sound', finer: [{ id: 'sound:production', en: 'the production' }, { id: 'sound:space', en: 'the space' }, { id: 'sound:texture', en: 'the texture' }] },
  { id: 'memory', en: 'a memory' },
  { id: 'unsure', en: 'not sure' },
];

const all = [...FELT, ...SOUNDS.map((s) => ({ en: 'sounds ' + s.en, id: 'sounds:' + s.id })), ...PULLS, ...PULLS.flatMap((p) => p.finer ?? [])];
const byId = new Map(all.map((w) => [w.id, w]));

/** A chip's label, or its id if it's unknown (from a newer version). */
export function label(id: string): string {
  if (id.startsWith('resist:')) return 'put off by ' + (byId.get(id.slice(7))?.en ?? id.slice(7));
  if (id.startsWith('enjoy:')) return 'enjoyment · ' + id.slice(6);
  return byId.get(id)?.en ?? id;
}
export const word = (id: string) => byId.get(id);

/** The two questions Nava keeps open. Each answer is supported by particular words on your cards. */
export interface Question {
  id: string;
  ask: string;
  /** Which of your tracks the question is about. */
  about: 'persian' | 'melancholy';
  answers: { id: string; label: string; words: string[] }[];
}

export const QUESTIONS: Question[] = [
  {
    id: 'persian-pull',
    ask: 'What catches you in Persian music?',
    about: 'persian',
    answers: [
      { id: 'memory', label: 'memory', words: ['memory', 'nostalgic'] },
      { id: 'melody', label: 'melody and mode', words: ['melody', 'melody:mode', 'melody:phrase', 'melody:build'] },
      { id: 'voice', label: 'the voice', words: ['voice', 'voice:timbre', 'voice:tahrir', 'voice:delivery'] },
    ],
  },
  {
    id: 'melancholy',
    ask: 'What does melancholy do for you?',
    about: 'melancholy',
    answers: [
      { id: 'sad', label: 'it makes me sad', words: ['sad'] },
      { id: 'comforted', label: 'it comforts me', words: ['comforted'] },
      { id: 'moved', label: 'it moves me', words: ['moved'] },
    ],
  },
];
