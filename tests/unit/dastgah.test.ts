import { describe, expect, it } from 'vitest';
import { detectMode } from '../../src/domain/dastgah';

describe('mode named in a title', () => {
  it.each([
    ['Avaz-e Dashti', 'dashti'],
    ['Dashti', 'dashti'],
    ['آواز دشتی', 'dashti'],
    ['Chahargah: Pish-daramad', 'chahargah'],
    ['تصنیف در سه‌گاه', 'segah'],
    ['Bayat-e Esfahan', 'bayat-esfahan'],
    ['Improvisation in Nava', 'nava'],
    ['دستگاه همایون', 'homayun'],
    ['Rast Panjgah', 'rast-panjgah'],
  ])('%s → %s', (title, id) => {
    expect(detectMode(title)?.id).toBe(id);
  });

  it.each([
    ['Bidad', 'Homayoun Shajarian'],
    ['شور عشق'],
    ['نوای دل'],
    ['Isfahan Nights'],
    ['Nava'],
    ['Shurangiz'],
  ])('%s → nothing', (...texts) => {
    expect(detectMode(...texts)).toBeUndefined();
  });
});
