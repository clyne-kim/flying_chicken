import { describe, expect, it } from 'vitest';
import { analyzeStage, hasTwoShotFenceSolution } from '../src/core/solver';
import { HEN_RADIUS, curveSegments, type GimmickId, type StageDef } from '../src/core/stage';
import { length, sub, vec, type Vec2 } from '../src/core/vector';
import { STAGES } from '../src/stages/loadStages';

/** 스테이지에 쓰인 기믹 목록 */
const gimmicksOf = (s: StageDef): Set<GimmickId> => {
  const set = new Set<GimmickId>();
  for (const b of s.blocks) if (b.type !== 'wall') set.add(b.type);
  if (s.portals.length) set.add('portal');
  if (s.corns.length) set.add('corn');
  if (s.foxes.length) set.add('fox');
  return set;
};

describe('stage data', () => {
  it('has stages 1..30 in order (GDD 4.3)', () => {
    expect(STAGES.map((s) => s.id)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
  });

  it('introduces one new gimmick every 3 stages (GDD 4.2.1)', () => {
    const intro = STAGES.filter((s) => s.newGimmick).map((s) => [s.id, s.newGimmick]);
    expect(intro).toEqual([
      [4, 'trampoline'],
      [7, 'straw'],
      [10, 'fence'],
      [13, 'portal'],
      [16, 'corn'],
      [19, 'fox'],
    ]);
  });

  it('only uses gimmicks that were already introduced', () => {
    const known = new Set<GimmickId>();
    for (const s of STAGES) {
      if (s.newGimmick) known.add(s.newGimmick);
      for (const g of gimmicksOf(s)) expect(known.has(g), `stage ${s.id} uses ${g}`).toBe(true);
      if (s.newGimmick) expect(gimmicksOf(s).has(s.newGimmick)).toBe(true);
    }
  });

  it('keeps curved terrain away from the launch point, the egg and gimmicks (GDD 4.2.4)', () => {
    const dist = (p: Vec2, a: Vec2, b: Vec2) => {
      const ab = sub(b, a);
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / (ab.x * ab.x + ab.y * ab.y)));
      return length(sub(p, vec(a.x + ab.x * t, a.y + ab.y * t)));
    };
    for (const s of STAGES) {
      const things = [s.launch, s.egg, ...s.portals.flatMap((p) => [p.a, p.b]), ...s.corns, ...s.foxes];
      for (const cv of s.curves) {
        for (const p of things) {
          if (cv.shape === 'circle') expect(length(sub(p, cv.c)), `stage ${s.id}`).toBeGreaterThan(cv.r + HEN_RADIUS);
          for (const seg of curveSegments(cv)) expect(dist(p, seg.a, seg.b), `stage ${s.id}`).toBeGreaterThan(HEN_RADIUS);
        }
      }
    }
  });

  it('keeps N within 0..5 (GDD 5.1)', () => {
    for (const s of STAGES) expect(s.bounceLimit).toBeLessThanOrEqual(5);
  });
});

describe('auto validation (GDD 5.3, 5.5)', () => {
  for (const stage of STAGES) {
    it(`stage ${stage.id}`, () => {
      const a = analyzeStage(stage, 0.1);
      // 실제 최소 튕김 = 설계값
      expect(a.minBounces).toBe(stage.designMinBounces);
      // 1발 클리어(★3) 가능
      expect(a.oneShotAngles).toBeGreaterThan(0);
      // 튜토리얼(1~3) 외에는 직선으로 바로 맞힐 수 없음
      if (stage.id > 3) expect(a.directHit).toBe(false);
      // 옥수수 스테이지: 옥수수 없이는 N 안에 클리어 불가
      if (stage.requiresCorn) expect(a.oneShotAnglesWithoutCorn).toBe(0);
      // 트램펄린 소개 스테이지: 트램펄린을 일반 벽으로 세면 N 안에 클리어할 수 없다 (트램펄린 필수)
      if (stage.newGimmick === 'trampoline') {
        expect(a.minBouncesTrampolineAsWall).not.toBeNull();
        expect(a.minBouncesTrampolineAsWall!).toBeGreaterThan(stage.bounceLimit);
      }
    }, 60_000);
  }
});

describe('fence stages have a 2-shot route (GDD 5.3 rule 5)', () => {
  for (const stage of STAGES.filter((s) => s.blocks.some((b) => b.type === 'fence'))) {
    it(`stage ${stage.id}`, () => {
      expect(hasTwoShotFenceSolution(stage)).toBe(true);
    }, 60_000);
  }
});
