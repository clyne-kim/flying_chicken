import { describe, expect, it } from 'vitest';
import { LOCALES, glyphsOf } from '../src/i18n';
import { fontTextFor } from '../src/i18n/fonts';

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
