import { afterEach, describe, expect, it, vi } from 'vitest';
import { AREA_TINTS, PALETTES, areaOf, markLightNudgeDone, needsLightNudge, palette, resetThemeChoice, resolveTheme, saveThemePref, shouldNudgeLight } from '../src/theme';

describe('theme', () => {
  it('follows the OS setting by default (system)', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('a fixed choice ignores the OS setting', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('suggests light mode only to a first-time player on a dark OS with no theme choice (GDD 8.3.2)', () => {
    const first = { done: false, chosen: false, prefersDark: true };
    expect(shouldNudgeLight(first)).toBe(true);
    expect(shouldNudgeLight({ ...first, done: true })).toBe(false);
    expect(shouldNudgeLight({ ...first, chosen: true })).toBe(false);
    expect(shouldNudgeLight({ ...first, prefersDark: false })).toBe(false);
  });

  describe('reset in settings (GDD 7.6)', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('forgets the theme choice and the answered popup, so a dark-OS player is asked again', () => {
      const data = new Map<string, string>();
      vi.stubGlobal('window', {
        location: { search: '' },
        matchMedia: () => ({ matches: true }),
        localStorage: {
          getItem: (k: string) => data.get(k) ?? null,
          setItem: (k: string, v: string) => data.set(k, v),
          removeItem: (k: string) => data.delete(k),
        },
      });
      vi.stubGlobal('document', { documentElement: { style: {} }, body: { style: {} }, querySelector: () => null });
      saveThemePref('light');
      markLightNudgeDone();
      expect(needsLightNudge()).toBe(false);

      resetThemeChoice();
      expect(needsLightNudge()).toBe(true);
      expect(palette().name).toBe('dark');
    });
  });

  // WCAG 대비: 글자 4.5:1 이상 (GDD 8.3.1)
  const lum = (hex: string) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m) as [number, number];
    return (x + 0.05) / (y + 0.05);
  };
  for (const p of Object.values(PALETTES)) {
    it(`${p.name}: text is readable on the background`, () => {
      expect(contrast(p.css.text, p.css.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.css.muted, p.css.background)).toBeGreaterThanOrEqual(4.5);
    });
  }

  // 구역별 색감 (GDD 8.4): HUD 글자가 물든 바탕 · 하늘 위에서도 읽혀야 한다.
  // 하늘은 바탕으로 옅어지는 그러데이션이지만, 가장 진한 끝(하늘색 그대로)으로 보수적으로 잰다
  const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  for (const p of Object.values(PALETTES)) {
    for (const [area, tint] of Object.entries(AREA_TINTS[p.name])) {
      it(`${p.name} ${area}: text is readable on the area background and sky`, () => {
        for (const bg of [tint.background, tint.sky]) {
          expect(contrast(p.css.text, hex(bg))).toBeGreaterThanOrEqual(4.5);
          expect(contrast(p.css.muted, hex(bg))).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }

  it('areas change every 10 stages', () => {
    expect([1, 10, 11, 20, 21, 30].map(areaOf)).toEqual(['farm', 'farm', 'barn', 'barn', 'sunset', 'sunset']);
    expect([31, 40, 41, 50, 51, 60].map(areaOf)).toEqual(['snow', 'snow', 'cabin', 'cabin', 'aurora', 'aurora']);
    // 3농장 (5.7): 61~70 꽃길 · 71~80 벌통 과수원 · 81~90 꽃잎 밤. 마지막 구역을 넘어가면 마지막 구역을 유지한다
    expect([61, 70, 71, 80, 81, 90].map(areaOf)).toEqual(['blossom', 'blossom', 'orchard', 'orchard', 'petal', 'petal']);
    expect(areaOf(91)).toBe('petal');
  });
});
