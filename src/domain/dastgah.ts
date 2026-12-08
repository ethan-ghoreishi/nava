// Dastgāh and āvāz named in a title or album: a suggestion for you to confirm, never a fact.
// Spellings from Practice Compass's vocabulary. Many names are also ordinary words or names
// (شور "passion", نوا "melody", Homayoun the singer, Isfahan the city), so those need a
// qualifier before them: dastgah, avaz, bayat, "in".

export interface Mode {
  id: string;
  fa: string;
  en: string;
}

interface Entry extends Mode {
  /** Spellings that are safe on their own. */
  plain: string[];
  /** Spellings that count only after a qualifier. */
  qualified: string[];
}

const MODES: Entry[] = [
  { id: 'shur', fa: 'شور', en: 'Shur', plain: ['shur', 'shour', 'دستگاه شور'], qualified: ['شور'] },
  { id: 'abuata', fa: 'ابوعطا', en: 'Abu Ata', plain: ['ابوعطا', 'abu ata', 'abuata', "abu'ata", 'abu’ata', 'abu’atā'], qualified: [] },
  { id: 'bayat-tork', fa: 'بیات ترک', en: 'Bayat-e Tork', plain: ['بیات ترک', 'بیات‌ترک', 'bayat-e tork', 'bayat tork', 'bayāt-e tork'], qualified: [] },
  { id: 'afshari', fa: 'افشاری', en: 'Afshari', plain: ['افشاری', 'afshari', 'afshāri'], qualified: [] },
  { id: 'dashti', fa: 'دشتی', en: 'Dashti', plain: ['dashti', 'آواز دشتی'], qualified: ['دشتی'] },
  { id: 'homayun', fa: 'همایون', en: 'Homayun', plain: ['homayun', 'homāyun', 'دستگاه همایون'], qualified: ['همایون', 'homayoun'] },
  { id: 'bayat-esfahan', fa: 'بیات اصفهان', en: 'Bayat-e Esfahan', plain: ['بیات اصفهان', 'بیات‌اصفهان', 'bayat-e esfahan', 'bayāt-e esfahān', 'bayat esfahan'], qualified: ['اصفهان', 'esfahan', 'isfahan'] },
  { id: 'segah', fa: 'سه‌گاه', en: 'Segah', plain: ['سه‌گاه', 'سه گاه', 'سهگاه', 'segah', 'se-gāh', 'segāh', 'se-gah'], qualified: [] },
  { id: 'chahargah', fa: 'چهارگاه', en: 'Chahargah', plain: ['چهارگاه', 'چهار گاه', 'chahargah', 'chahārgāh', 'chahar-gah'], qualified: [] },
  { id: 'mahur', fa: 'ماهور', en: 'Mahur', plain: ['mahur', 'mahoor', 'māhur', 'دستگاه ماهور'], qualified: ['ماهور'] },
  { id: 'nava', fa: 'نوا', en: 'Nava', plain: ['دستگاه نوا'], qualified: ['نوا', 'nava', 'navā'] },
  { id: 'rast-panjgah', fa: 'راست‌پنجگاه', en: 'Rast-Panjgah', plain: ['راست‌پنجگاه', 'راست پنجگاه', 'rast-panjgah', 'rast panjgah', 'rāst-panjgāh'], qualified: [] },
];

export const ALL_MODES: Mode[] = MODES.map(({ id, fa, en }) => ({ id, fa, en }));
export const modeById = (id: string | undefined) => ALL_MODES.find((m) => m.id === id);

const QUALIFIER = String.raw`(?:dastgah|dastgāh|dastgah-e|avaz|āvāz|avaz-e|āvāz-e|bayat|bayāt|bayat-e|in|دستگاه|آواز|بیات|در|مایه)[\s-]+(?:e[\s-]+)?`;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const edge = (s: string) => String.raw`(?<![\p{L}\p{N}])${s}(?![\p{L}\p{N}])`;

const PATTERNS = MODES.map((m) => ({
  mode: m,
  re: new RegExp(
    [...m.plain.map((p) => edge(esc(p))), ...m.qualified.map((q) => `${QUALIFIER}${edge(esc(q))}`)].join('|'),
    'iu',
  ),
}));

/** The mode a title or album names, if exactly one is named. */
export function detectMode(...texts: (string | undefined)[]): Mode | undefined {
  const text = texts
    .filter(Boolean)
    .join(' · ')
    .normalize('NFC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ');
  const found = PATTERNS.filter((p) => p.re.test(text)).map((p) => p.mode);
  // "Bayat-e Esfahan" also matches the qualified "esfahan" only; "bayat tork" isn't "shur". One answer or none.
  const ids = new Set(found.map((m) => m.id));
  return ids.size === 1 ? modeById(found[0].id) : undefined;
}
