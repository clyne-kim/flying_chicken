import { describe, expect, it } from 'vitest';
import { PALETTES, resolveTheme } from '../src/theme';

describe('theme', () => {
  it('follows the OS setting by default (system)', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('a fixed choice ignores the OS setting', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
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
});
