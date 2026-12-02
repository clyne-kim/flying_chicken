import { describe, expect, it } from 'vitest';
import { analyzeStage } from '../src/core/solver';
import { HEN_RADIUS, MAX_BOUNCE_LIMIT, curveSegments, type GimmickId, type StageDef } from '../src/core/stage';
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
  it('has stages numbered 1..N in order (1농장 1~30, 2농장 31~60, GDD 5.6)', () => {
    expect(STAGES.length).toBeGreaterThanOrEqual(30);
    expect(STAGES.length).toBeLessThanOrEqual(60);
    expect(STAGES.map((s) => s.id)).toEqual(Array.from({ length: STAGES.length }, (_, i) => i + 1));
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

  it('keeps N within B + 2..7 so every star tier is reachable (GDD 5.1)', () => {
    for (const s of STAGES) {
      expect(s.bounceLimit, `stage ${s.id}`).toBeLessThanOrEqual(MAX_BOUNCE_LIMIT);
      expect(s.bounceLimit, `stage ${s.id}`).toBeGreaterThanOrEqual(s.designMinBounces + 2);
    }
  });
});

/**
 * 울타리를 부수지 않고도 ★3이 되는 스테이지 (GDD 5.3 규칙 5, 11.1 TODO). 재배치가 끝나면 목록에서 지운다.
 * 이 목록의 스테이지는 규칙을 어기고 있어야 하며, 고쳐졌는데 목록에 남아 있으면 테스트가 실패해 지우게 한다.
 */
const FENCE_REWORK_PENDING = new Set([32, 34, 36, 39, 40, 41, 43, 46, 48, 50, 51, 52, 53, 55, 56, 58, 60]);

/** 울타리를 일반 벽으로 셌을 때 ★3이 안 되어야(= 울타리를 부숴야 ★3) 규칙 5를 만족한다 */
const needsFenceBreak = (stage: StageDef): boolean => {
  const a = analyzeStage(stage, 0.1);
  return a.minBouncesFenceAsWall === null || a.minBouncesFenceAsWall > stage.designMinBounces;
};

describe('fence stages need the fence broken for ★3 (GDD 5.3 rule 5)', () => {
  for (const stage of STAGES.filter((s) => s.blocks.some((b) => b.type === 'fence'))) {
    const run = FENCE_REWORK_PENDING.has(stage.id) ? it.fails : it;
    run(`stage ${stage.id}`, () => {
      expect(needsFenceBreak(stage)).toBe(true);
    }, 60_000);
  }
});

describe('auto validation (GDD 5.3, 5.5)', () => {
  for (const stage of STAGES) {
    it(`stage ${stage.id}`, () => {
      const a = analyzeStage(stage, 0.1);
      // 실제 최소 별점 튕김 수 = 설계값 B
      expect(a.minBounces).toBe(stage.designMinBounces);
      // ★3 해법이 있다
      expect(a.star3Angles).toBeGreaterThan(0);
      // 클리어는 쉽고 ★3은 어렵다: ★3이 아닌 클리어 각도가 더 있다
      expect(a.clearAngles).toBeGreaterThan(a.star3Angles);
      // 난이도 폭 하한 (GDD 5.3 규칙 8, 31스테이지부터): 목표(클리어 6° · ★3의 2배)보다 느슨한 안전선. 0.1° 간격 칸 수
      if (stage.id > 30) {
        expect(a.clearAngles, `stage ${stage.id} clear width`).toBeGreaterThanOrEqual(40);
        expect(a.clearAngles, `stage ${stage.id} clear vs star3`).toBeGreaterThanOrEqual(1.5 * a.star3Angles);
        expect(a.star3Angles, `stage ${stage.id} star3 width`).toBeGreaterThanOrEqual(8);
      }
      // 튜토리얼(1~3) 외에는 직선으로 바로 맞힐 수 없음
      if (stage.id > 3) expect(a.directHit).toBe(false);
      // 옥수수 스테이지: 옥수수 없이는 ★3 불가
      if (stage.requiresCorn) expect(a.star3AnglesWithoutCorn).toBe(0);
      // 트램펄린 소개 스테이지: 트램펄린을 일반 벽으로 세면 ★3이 안 된다 (★3에 트램펄린 필요)
      if (stage.newGimmick === 'trampoline') {
        expect(a.minBouncesTrampolineAsWall).not.toBeNull();
        expect(a.minBouncesTrampolineAsWall!).toBeGreaterThan(stage.designMinBounces);
      }
    }, 60_000);
  }
});
