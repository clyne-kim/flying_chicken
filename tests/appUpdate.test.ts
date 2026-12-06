import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findUpdate, isNewer } from '../src/meta/appUpdate';

const play = 'https://play.google.com/store/apps/details?id=x';
const file = (latest: string, url = play) => JSON.stringify({ android: { latest, url } });

describe('app update check', () => {
  it.each([
    ['1.1', '1.0', true],
    ['1.0.1', '1.0', true],
    ['1.10', '1.9', true],
    ['2.0', '1.9.9', true],
    ['1.0', '1.0.0', false],
    ['1.0', '1.1', false],
    ['abc', '1.0', false],
    ['1.1', '', false],
  ])('isNewer(%s, %s) = %s', (a, b, want) => {
    expect(isNewer(a, b)).toBe(want);
  });

  it('offers the store link only for a newer version', () => {
    expect(findUpdate(file('1.1'), 'android', '1.0')).toEqual({ version: '1.1', url: play });
    expect(findUpdate(file('1.0'), 'android', '1.0')).toBeNull();
  });

  it('ignores broken files, missing platforms and non-store links', () => {
    expect(findUpdate('not json', 'android', '1.0')).toBeNull();
    expect(findUpdate('null', 'android', '1.0')).toBeNull();
    expect(findUpdate(file('1.1'), 'ios', '1.0')).toBeNull();
    expect(findUpdate(file('1.1', ''), 'android', '1.0')).toBeNull();
    expect(findUpdate(file('1.1', 'https://example.com/'), 'android', '1.0')).toBeNull();
  });

  it('ships a readable version.json', () => {
    const text = readFileSync(new URL('../public/version.json', import.meta.url), 'utf8');
    const data = JSON.parse(text) as Record<'ios' | 'android', { latest: string; url: string }>;
    expect(isNewer(data.android.latest, '0')).toBe(true);
    expect(isNewer(data.ios.latest, '0')).toBe(true);
    expect(findUpdate(text, 'android', '0')).not.toBeNull();
  });
});
