import { describe, expect, it } from 'vitest';
import { normalize, reflect, vec } from '../src/core/vector';

describe('reflect', () => {
  it('flips the x component on a vertical wall', () => {
    const r = reflect(vec(3, -4), vec(1, 0));
    expect(r.x).toBeCloseTo(-3);
    expect(r.y).toBeCloseTo(-4);
  });

  it('flips the y component on a horizontal wall', () => {
    const r = reflect(vec(3, -4), vec(0, 1));
    expect(r.x).toBeCloseTo(3);
    expect(r.y).toBeCloseTo(4);
  });

  it('preserves speed on an angled wall', () => {
    const v = vec(5, 2);
    const r = reflect(v, normalize(vec(1, 1)));
    expect(Math.hypot(r.x, r.y)).toBeCloseTo(Math.hypot(v.x, v.y));
  });
});

describe('normalize', () => {
  it('throws on a zero vector', () => {
    expect(() => normalize(vec(0, 0))).toThrow();
  });
});
