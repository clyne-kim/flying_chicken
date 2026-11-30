import { afterEach, describe, expect, it } from 'vitest';
import { LOCALES, MESSAGES, detectLocale, matchLocale, setLocaleForTest, t, tn } from '../src/i18n';
import { en, type MessageKey } from '../src/i18n/locales/en';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('locale files (GDD 9.3)', () => {
  it('ships the 7 launch languages', () => {
    expect([...LOCALES]).toEqual(['en', 'ko', 'ja', 'zh-Hans', 'zh-Hant', 'es', 'pt-BR']);
  });

  for (const l of LOCALES) {
    it(`${l}: same keys and placeholders as English, nothing empty`, () => {
      const m = MESSAGES[l];
      expect(Object.keys(m).sort()).toEqual(Object.keys(en).sort());
      for (const k of Object.keys(en) as MessageKey[]) {
        expect(m[k].trim().length, `${l} ${k}`).toBeGreaterThan(0);
        expect(placeholders(m[k]), `${l} ${k}`).toEqual(placeholders(en[k]));
      }
    });
  }

  it('non-English files are actually translated (most strings differ from English)', () => {
    for (const l of LOCALES.filter((x) => x !== 'en')) {
      const same = (Object.keys(en) as MessageKey[]).filter((k) => MESSAGES[l][k] === en[k]);
      expect(same.length, `${l}: ${same.join(', ')}`).toBeLessThan(6);
    }
  });
});

describe('language detection', () => {
  it.each([
    ['en-US', 'en'],
    ['ko-KR', 'ko'],
    ['ja', 'ja'],
    ['zh-CN', 'zh-Hans'],
    ['zh-SG', 'zh-Hans'],
    ['zh-Hans-CN', 'zh-Hans'],
    ['zh', 'zh-Hans'],
    ['zh-TW', 'zh-Hant'],
    ['zh-HK', 'zh-Hant'],
    ['zh-MO', 'zh-Hant'],
    ['zh-Hant', 'zh-Hant'],
    ['zh_TW', 'zh-Hant'],
    ['es-MX', 'es'],
    ['pt-PT', 'pt-BR'],
    ['pt-BR', 'pt-BR'],
    ['fr-FR', null],
  ])('%s → %s', (tag, want) => {
    expect(matchLocale(tag)).toBe(want);
  });

  it('takes the first supported device language, else English', () => {
    expect(detectLocale(['fr-FR', 'de', 'ko-KR', 'en'])).toBe('ko');
    expect(detectLocale(['fr-FR', 'de'])).toBe('en');
    expect(detectLocale([])).toBe('en');
  });
});

describe('t / tn', () => {
  afterEach(() => setLocaleForTest('en'));

  it('fills placeholders', () => {
    setLocaleForTest('ko');
    expect(t('game.stage', { n: 7 })).toBe('스테이지 7');
  });

  it('picks plural forms by language rules', () => {
    setLocaleForTest('en');
    expect(tn('result.cleared', 1)).toBe('Cleared with 1 bounce');
    expect(tn('result.cleared', 3)).toBe('Cleared with 3 bounces');
    setLocaleForTest('es');
    expect(tn('result.cleared', 1)).toBe('Superado con 1 rebote');
    setLocaleForTest('ja');
    expect(tn('result.cleared', 2)).toBe('2回のバウンドでクリア');
    setLocaleForTest('en');
    expect(tn('stars.goal', 0)).toBe('0 bounces or fewer');
    expect(tn('stars.goal', 1)).toBe('1 bounce or fewer');
  });
});
