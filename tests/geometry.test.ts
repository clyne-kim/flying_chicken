import { describe, expect, it } from 'vitest';
import { raycastCapsule, raycastCircle } from '../src/core/geometry';
import { vec } from '../src/core/vector';

describe('raycastCapsule', () => {
  const wall = { a: vec(100, 0), b: vec(100, 200) };

  it('hits a vertical wall offset by the radius', () => {
    const hit = raycastCapsule(vec(0, 100), vec(1, 0), 500, wall, 10);
    expect(hit?.t).toBeCloseTo(90);
    expect(hit?.normal.x).toBeCloseTo(-1);
  });

  it('ignores walls behind or moving away', () => {
    expect(raycastCapsule(vec(0, 100), vec(-1, 0), 500, wall, 10)).toBeNull();
  });

  it('ignores walls further than maxDist', () => {
    expect(raycastCapsule(vec(0, 100), vec(1, 0), 50, wall, 10)).toBeNull();
  });

  it('hits the rounded end cap past the segment end', () => {
    const hit = raycastCapsule(vec(0, -5), vec(1, 0), 500, wall, 10);
    expect(hit).not.toBeNull();
    expect(hit!.t).toBeGreaterThan(90);
    expect(hit!.t).toBeLessThan(100);
  });

  it('misses when passing beyond the cap', () => {
    expect(raycastCapsule(vec(0, -20), vec(1, 0), 500, wall, 10)).toBeNull();
  });
});

describe('raycastCircle', () => {
  it('finds the entry distance', () => {
    expect(raycastCircle(vec(0, 0), vec(1, 0), 500, vec(100, 0), 20)?.t).toBeCloseTo(80);
  });

  it('returns t=0 when already inside', () => {
    expect(raycastCircle(vec(95, 0), vec(1, 0), 500, vec(100, 0), 20)?.t).toBe(0);
  });
});
