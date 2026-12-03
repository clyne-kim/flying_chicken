import { describe, expect, it } from 'vitest';
import { nextMirrored } from '../src/core/heading';

/** 화면 각도(도): 0 = 오른쪽, -90 = 위 */
const at = (mirrored: boolean, deg: number): boolean =>
  nextMirrored(mirrored, Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180));

describe('엄마닭 좌우 반전', () => {
  it('오른쪽을 보면 그대로, 왼쪽을 보면 반전', () => {
    for (const deg of [0, -45, 45]) expect(at(true, deg)).toBe(false);
    for (const deg of [180, -135, 135]) expect(at(false, deg)).toBe(true);
  });

  it('수직에서 5도 안에서는 지금 상태를 유지 (위 · 아래)', () => {
    for (const deg of [-86, -90, -94, 86, 90, 94]) {
      expect(at(false, deg)).toBe(false);
      expect(at(true, deg)).toBe(true);
    }
  });

  it('수직에서 5도를 넘으면 바뀐다', () => {
    expect(at(false, -96)).toBe(true);
    expect(at(true, -84)).toBe(false);
    expect(at(false, 96)).toBe(true);
    expect(at(true, 84)).toBe(false);
  });

  it('방향이 없으면 유지', () => {
    expect(nextMirrored(true, 0, 0)).toBe(true);
    expect(nextMirrored(false, 0, 0)).toBe(false);
  });
});
