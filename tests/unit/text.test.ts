import { describe, expect, it } from 'vitest';
import { artistKey, cleanTitle, hasArabicScript, normalizePersian, trackKey, urlKey } from '../../src/domain/text';

describe('titles and keys', () => {
  it('strips release noise but keeps different performances apart', () => {
    expect(cleanTitle('Bidad (Remastered 2011)')).toBe('Bidad');
    expect(cleanTitle('Bidad - 2011 Remaster')).toBe('Bidad');
    expect(cleanTitle('Song [feat. Someone]')).toBe('Song');
    expect(cleanTitle('Song feat. Someone')).toBe('Song');
    expect(cleanTitle('Song (Official Video)')).toBe('Song');
    expect(cleanTitle('Song (Live)')).toBe('Song (Live)');
    expect(cleanTitle('Song - Acoustic Version')).toBe('Song - Acoustic Version');
    expect(cleanTitle('Song (Radio Edit) [Explicit]')).toBe('Song');
  });

  it('folds Arabic and Persian letter variants, ZWNJ and spacing', () => {
    expect(normalizePersian('علي  كريمي')).toBe('علی کریمی');
    expect(trackKey('شجريان', 'سه‌گاه')).toBe(trackKey('شجریان', 'سهگاه'));
    expect(trackKey('Shajarian', 'Bidad (Remastered)')).toBe(trackKey('shajarian', 'Bidad'));
    expect(artistKey('Shajarian feat. Kalhor')).toBe('shajarian');
  });

  it('treats SoundCloud track URLs as identity, not sets or YouTube', () => {
    expect(urlKey('https://m.soundcloud.com/User/Track?in=x')).toBe('sc:user/track');
    expect(urlKey('https://soundcloud.com/user/sets/album')).toBeUndefined();
    expect(urlKey('https://www.youtube.com/watch?v=abc')).toBeUndefined();
  });

  it('notices Arabic script', () => {
    expect(hasArabicScript('محمدرضا شجریان')).toBe(true);
    expect(hasArabicScript('Mohammad Reza Shajarian')).toBe(false);
  });
});
