import { describe, expect, it } from 'vitest';
import { createFlight, dirFromAngle, moveBy, previewPath, step, DEFAULT_PARAMS } from '../src/core/sim';
import { bouncesToClear } from '../src/core/solver';
import {
  ARENA,
  HEN_RADIUS,
  buildWorld,
  curveOutline,
  curveProblem,
  curveSegments,
  edgeArcRadius,
  type Curve,
  type StageDef,
} from '../src/core/stage';
import { STAGES, parseStage } from '../src/stages/loadStages';
import { length, sub, vec, type Vec2 } from '../src/core/vector';

const stageWith = (curves: Curve[], launch = vec(360, 1200)): StageDef => ({
  id: 0,
  bounceLimit: 8,
  designMinBounces: 0,
  requiresCorn: false,
  newGimmick: null,
  launch,
  egg: vec(-1000, -1000),
  blocks: [],
  curves,
  portals: [],
  corns: [],
  foxes: [],
  snows: [],
  flowers: [],
});

/** 점과 선분 사이 거리 */
const distToSegment = (p: Vec2, a: Vec2, b: Vec2): number => {
  const ab = sub(b, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / (ab.x * ab.x + ab.y * ab.y)));
  return length(sub(p, vec(a.x + ab.x * t, a.y + ab.y * t)));
};

/** 점이 다각형 안에 있는지 (짝홀 규칙) */
const insidePolygon = (p: Vec2, poly: readonly Vec2[]): boolean => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};

const circle: Curve = { shape: 'circle', c: vec(360, 700), r: 70 };
const bump: Curve = { shape: 'bump', side: 'left', from: 500, to: 900, depth: 120 };
const dent: Curve = { shape: 'dent', side: 'right', from: 450, to: 950, depth: 110 };
const topDent: Curve = { shape: 'dent', side: 'top', from: 200, to: 520, depth: 90 };
const bottomBump: Curve = { shape: 'bump', side: 'bottom', from: 80, to: 300, depth: 70 };

describe('curve geometry', () => {
  it('bump ends sit on the edge and the peak reaches depth', () => {
    const pts = curveOutline(bump);
    expect(pts[0]).toEqual(vec(ARENA.x, 500));
    expect(pts.at(-1)).toEqual(vec(ARENA.x, 900));
    expect(Math.max(...pts.map((p) => p.x)) - ARENA.x).toBeCloseTo(120, 5);
  });

  it('dent sticks out by depth at both ends and touches the edge in the middle', () => {
    const pts = curveOutline(dent);
    const right = ARENA.x + ARENA.w;
    expect(pts[0]).toEqual(vec(right, 450));
    expect(pts[1]).toEqual(vec(right - 110, 450));
    expect(pts.at(-2)).toEqual(vec(right - 110, 950));
    expect(Math.max(...pts.map((p) => p.x))).toBeCloseTo(right, 5);
  });

  it('keeps every chord short', () => {
    for (const cv of [circle, bump, dent, topDent, bottomBump]) {
      for (const s of curveSegments(cv)) {
        const len = length(sub(s.b, s.a));
        // dent의 양끝 직선 면(깊이)은 예외
        if (cv.shape !== 'dent' || len < 20) expect(len).toBeLessThanOrEqual(8.01);
      }
    }
  });

  it('rejects bad data', () => {
    expect(curveProblem({ shape: 'circle', c: vec(0, 0), r: 0 })).not.toBeNull();
    expect(curveProblem({ shape: 'bump', side: 'left', from: 500, to: 400, depth: 20 })).not.toBeNull();
    expect(curveProblem({ shape: 'bump', side: 'left', from: 500, to: 600, depth: 80 })).not.toBeNull();
    expect(curveProblem({ shape: 'bump', side: 'top', from: 0, to: 300, depth: 40 })).not.toBeNull();
    // 너무 좁고 깊은 오목면 (반지름이 엄마닭보다 작음)
    expect(edgeArcRadius(500, 560, 30)).toBeLessThan(60);
    expect(curveProblem({ shape: 'dent', side: 'left', from: 500, to: 560, depth: 30 })).not.toBeNull();
    expect(() =>
      parseStage({ id: 99, bounceLimit: 1, designMinBounces: 0, egg: [1, 1], curves: [{ shape: 'circle', c: [1, 1], r: -1 }] }),
    ).toThrow();
  });
});

describe('curve physics', () => {
  it('a shot at the centre of a round pillar comes straight back', () => {
    const world = buildWorld(stageWith([circle]));
    const f = moveBy(createFlight(vec(360, 1200), vec(0, -1), 3), world, 500 - HEN_RADIUS - 70 + 5, true).flight;
    expect(f.bounces).toBe(1);
    expect(f.dir.x).toBeCloseTo(0, 2);
    expect(f.dir.y).toBeCloseTo(1, 2);
  });

  it('preview matches the real flight around curves', () => {
    const stage = stageWith([circle, bump, dent, topDent], vec(360, 1200));
    const world = buildWorld(stage);
    for (let deg = 200; deg < 340; deg += 7.3) {
      const dir = dirFromAngle((deg * Math.PI) / 180);
      const p = previewPath(world, stage.launch, dir, 8);
      let f = createFlight(stage.launch, dir, 8, DEFAULT_PARAMS);
      const pts: Vec2[] = [];
      while (f.status === 'flying' && pts.length < p.bounces.length) {
        const r = moveBy(f, world, 100_000, true);
        f = r.flight;
        for (const e of r.events) if (e.kind === 'bounce') pts.push(e.point);
      }
      expect(pts.slice(0, p.bounces.length)).toEqual(p.bounces);
    }
  });

  /**
   * 누수 검사: 0.1° 간격으로 쏘아 튕길 때마다 엄마닭이 모든 면에서 반지름만큼 떨어져 있고,
   * 곡면 안으로 파고들거나 플레이 영역 밖으로 나가지 않는지 확인한다.
   */
  const sweep = (curves: Curve[], launch: Vec2) => {
    const stage = stageWith(curves, launch);
    const world = buildWorld(stage);
    const polys = curves.map((cv) => curveOutline(cv));
    let checked = 0;
    for (let i = 0; i < 3600; i++) {
      let f = createFlight(launch, dirFromAngle((i * 0.1 * Math.PI) / 180), 8, DEFAULT_PARAMS);
      for (let n = 0; n < 9 && f.status === 'flying'; n++) {
        f = moveBy(f, world, 100_000, true).flight;
        const p = f.pos;
        expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
        expect(p.x).toBeGreaterThanOrEqual(ARENA.x + HEN_RADIUS - 0.05);
        expect(p.x).toBeLessThanOrEqual(ARENA.x + ARENA.w - HEN_RADIUS + 0.05);
        expect(p.y).toBeGreaterThanOrEqual(ARENA.y + HEN_RADIUS - 0.05);
        expect(p.y).toBeLessThanOrEqual(ARENA.y + ARENA.h - HEN_RADIUS + 0.05);
        for (const s of world.segments) {
          const d = distToSegment(p, s.a, s.b);
          if (d < HEN_RADIUS - 0.05) throw new Error(`angle ${(i * 0.1).toFixed(1)} bounce ${n}: overlap ${d.toFixed(3)} at ${p.x},${p.y}`);
        }
        for (const poly of polys) {
          if (poly.length > 2 && insidePolygon(p, poly)) throw new Error(`angle ${(i * 0.1).toFixed(1)}: inside a curve`);
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(3600);
  };

  it('never leaks through a round pillar', () => sweep([circle, { shape: 'circle', c: vec(200, 400), r: 40 }], vec(360, 1200)), 30_000);
  it('never leaks through edge bumps', () => sweep([bump, bottomBump, { shape: 'bump', side: 'right', from: 300, to: 700, depth: 200 }], vec(400, 1100)), 30_000);
  it('never leaks through edge dents', () => sweep([dent, topDent, { shape: 'dent', side: 'left', from: 700, to: 1000, depth: 60 }], vec(360, 1200)), 30_000);
});

describe('real flight on curved stages (GDD 9.2)', () => {
  /** 실제 게임처럼 step()으로 날려 튕김 지점과 결과를 모은다 */
  const flyReal = (stage: StageDef, rad: number) => {
    const world = buildWorld(stage);
    let f = createFlight(stage.launch, dirFromAngle(rad), stage.bounceLimit, DEFAULT_PARAMS);
    const bounces: Vec2[] = [];
    for (let i = 0; i < 20_000 && f.status === 'flying'; i++) {
      const r = step(f, world);
      f = r.flight;
      for (const e of r.events) if (e.kind === 'bounce' && !e.free) bounces.push(e.point);
    }
    return { bounces, status: f.status };
  };

  for (const stage of STAGES.filter((s) => s.curves.length > 0)) {
    it(`stage ${stage.id}: preview = real flight, and one-shot angles really clear`, () => {
      const world = buildWorld(stage);
      let cleared = 0;
      for (let deg = 180; deg < 360; deg += 0.5) {
        const rad = (deg * Math.PI) / 180;
        const p = previewPath(world, stage.launch, dirFromAngle(rad), stage.bounceLimit);
        const real = flyReal(stage, rad);
        const n = Math.min(p.bounces.length, real.bounces.length);
        for (let k = 0; k < n; k++) {
          expect(length(sub(real.bounces[k]!, p.bounces[k]!)), `stage ${stage.id} ${deg}°`).toBeLessThan(1);
        }
        const solved = bouncesToClear(stage, rad, stage.bounceLimit);
        if (solved !== null && stage.corns.length === 0) {
          expect(real.status, `stage ${stage.id} ${deg}°`).toBe('cleared');
          cleared++;
        }
      }
      if (stage.corns.length === 0) expect(cleared).toBeGreaterThan(0);
    }, 60_000);
  }
});
