import { describe, expect, it } from 'vitest';
import { analyzeStage } from '../src/core/solver';
import { FENCE_REWORK_PENDING } from '../src/stages/fenceRework';
import { STAGES } from '../src/stages/loadStages';
import {
  ANALYSIS_STEP_DEG,
  analysisProblems,
  bounceMarginProblems,
  curveSpacingProblems,
  portalLoopProblems,
  flowerSpacingProblems,
  gimmickIntroProblems,
  gimmickOrderProblems,
  hasFence,
  needsFenceBreak,
  numberingProblems,
} from '../src/stages/rules';

/**
 * 수정한 판만 먼저 검증하려면 STAGE_ONLY=56,57 처럼 번호를 준다 (로컬 전용, 기본 · CI는 전부).
 * 전체 판 검증은 100초가 넘게 걸리고, 판 하나는 길어야 몇 초다.
 */
const only = process.env.STAGE_ONLY?.split(',').map((n) => Number(n.trim()));
const picked = (list: readonly (typeof STAGES)[number][]) => (only ? list.filter((s) => only.includes(s.id)) : list);

/** 모든 스테이지에 규칙을 적용해, 어긴 것을 스테이지 번호와 함께 모은다 */
const all = (rule: (s: (typeof STAGES)[number]) => string[]): string[] => STAGES.flatMap((s) => rule(s).map((p) => `stage ${s.id}: ${p}`));

describe('stage data', () => {
  it('has stages numbered 1..N in order (1농장 1~30, 2농장 31~60, 3농장 61~90, GDD 5.6 · 5.7)', () => {
    expect(numberingProblems(STAGES)).toEqual([]);
  });

  it('introduces one new gimmick every 3 stages (GDD 4.2.1)', () => {
    expect(gimmickIntroProblems(STAGES)).toEqual([]);
  });

  it('only uses gimmicks that were already introduced', () => {
    expect(gimmickOrderProblems(STAGES)).toEqual([]);
  });

  it('keeps curved terrain away from the launch point, the egg and gimmicks (GDD 4.2.4)', () => {
    expect(all(curveSpacingProblems)).toEqual([]);
    expect(all(flowerSpacingProblems)).toEqual([]);
  });

  it('has no launch that loops through the wells', () => {
    // 53은 규칙을 만들기 전에 게시돼 반복 각도가 있다 (2026-12-11 확인). 배치를 고치면 여기서 뺀다. 편집기 검증 · 게시 요청에는 예외가 없다
    const KNOWN = new Set([53]);
    expect(STAGES.filter((s) => !KNOWN.has(s.id)).flatMap(portalLoopProblems)).toEqual([]);
  }, 60_000);

  it('keeps N within B + 2..7 so every star tier is reachable (GDD 5.1)', () => {
    expect(all(bounceMarginProblems)).toEqual([]);
  });
});

const fenceStages = picked(STAGES.filter(hasFence));
// STAGE_ONLY로 울타리 판이 하나도 안 남으면 빈 묶음이 오류가 되므로 건너뛴다
describe.skipIf(fenceStages.length === 0)('fence stages need the fence broken for ★3 (GDD 5.3 rule 5)', () => {
  for (const stage of fenceStages) {
    const run = FENCE_REWORK_PENDING.has(stage.id) ? it.fails : it;
    run(`stage ${stage.id}`, () => {
      expect(needsFenceBreak(stage)).toBe(true);
    }, 60_000);
  }
});

describe('auto validation (GDD 5.3, 5.5)', () => {
  for (const stage of picked(STAGES)) {
    it(`stage ${stage.id}`, () => {
      expect(analysisProblems(stage, analyzeStage(stage, ANALYSIS_STEP_DEG))).toEqual([]);
    }, 60_000);
  }
});
