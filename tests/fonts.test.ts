import { describe, expect, it } from 'vitest';
import { FONT_STACKS, LOCALES, NATIVE_NAMES, glyphsOf } from '../src/i18n';
import { METRICS_SAMPLE, fontTextFor, nativeNameTextFor } from '../src/i18n/fonts';

describe('font download text (GDD 8.7)', () => {
  for (const l of ['zh-Hans', 'zh-Hant'] as const) {
    it(`${l}: M PLUS gets only the logo letters, Noto gets every string`, () => {
      expect(fontTextFor(l).main).toBe('FlyingChicken');
      expect(fontTextFor(l).extra).toContain(glyphsOf(l));
    });
  }

  for (const l of LOCALES.filter((x) => !x.startsWith('zh'))) {
    it(`${l}: M PLUS gets every string`, () => {
      expect(fontTextFor(l).main).toContain(glyphsOf(l));
    });
  }
});

describe('language name fonts (GDD 7.6)', () => {
  const texts = nativeNameTextFor('en', 'en');

  it('sends each name only to fonts in that language', () => {
    expect(texts.get('Noto Sans SC')).toBe(NATIVE_NAMES['zh-Hans'] + METRICS_SAMPLE);
    expect(texts.get('Noto Sans TC')).toBe(NATIVE_NAMES['zh-Hant'] + METRICS_SAMPLE);
    expect(texts.get('Noto Sans KR')).toBe(NATIVE_NAMES.ko + METRICS_SAMPLE);
    expect(texts.get('M PLUS Rounded 1c')).not.toContain('简');
  });

  it('covers every name with a font of its own language', () => {
    for (const l of LOCALES) {
      const families = [...texts].filter(([, text]) => text.includes(NATIVE_NAMES[l])).map(([f]) => f);
      expect(families.some((f) => FONT_STACKS[l].includes(f)), l).toBe(true);
    }
  });

  it('adds the device language name to the current language fonts ("auto" label)', () => {
    expect(nativeNameTextFor('zh-Hans', 'ko').get('Noto Sans SC')).toContain(NATIVE_NAMES.ko);
  });
});
