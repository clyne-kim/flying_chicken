import { describe, expect, it } from 'vitest';
import { analyzeStage } from '../src/core/solver';
import { FENCE_REWORK_PENDING } from '../src/stages/fenceRework';
import { STAGES } from '../src/stages/loadStages';
import {
  ANALYSIS_STEP_DEG,
  analysisProblems,
  bounceMarginProblems,
  curveSpacingProblems,
  gimmickIntroProblems,
  gimmickOrderProblems,
  hasFence,
  needsFenceBreak,
  numberingProblems,
} from '../src/stages/rules';

/** 모든 스테이지에 규칙을 적용해, 어긴 것을 스테이지 번호와 함께 모은다 */
const all = (rule: (s: (typeof STAGES)[number]) => string[]): string[] => STAGES.flatMap((s) => rule(s).map((p) => `stage ${s.id}: ${p}`));

describe('stage data', () => {
  it('has stages numbered 1..N in order (1농장 1~30, 2농장 31~60, GDD 5.6)', () => {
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
  });

  it('keeps N within B + 2..7 so every star tier is reachable (GDD 5.1)', () => {
    expect(all(bounceMarginProblems)).toEqual([]);
  });
});

describe('fence stages need the fence broken for ★3 (GDD 5.3 rule 5)', () => {
  for (const stage of STAGES.filter(hasFence)) {
    const run = FENCE_REWORK_PENDING.has(stage.id) ? it.fails : it;
    run(`stage ${stage.id}`, () => {
      expect(needsFenceBreak(stage)).toBe(true);
    }, 60_000);
  }
});

describe('auto validation (GDD 5.3, 5.5)', () => {
  for (const stage of STAGES) {
    it(`stage ${stage.id}`, () => {
      expect(analysisProblems(stage, analyzeStage(stage, ANALYSIS_STEP_DEG))).toEqual([]);
    }, 60_000);
  }
});
