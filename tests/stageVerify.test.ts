import { describe, expect, it } from 'vitest';
import { analyzeStage } from '../src/core/solver';
import { STAGES } from '../src/stages/loadStages';
import { ANALYSIS_STEP_DEG, analysisProblems } from '../src/stages/rules';
import { verifyStage } from '../src/stages/verify';

/** 편집기 "✔ 검증"의 계산 (src/stages/verify.ts). CI의 stages.test.ts와 같은 규칙을 쓴다 */
const stage = STAGES.find((s) => s.id === 54)!;

describe('verifyStage', () => {
  it('passes a published stage, as the CI check does', () => {
    expect(analysisProblems(stage, analyzeStage(stage, ANALYSIS_STEP_DEG))).toEqual([]);
    const v = verifyStage(stage);
    expect(v.passed).toBe(true);
    expect(v.b).toBe(stage.designMinBounces);
    expect(v.checks.every((c) => c.ok)).toBe(true);
  }, 60_000);

  it('fails when N leaves no margin over the real minimum bounces', () => {
    const v = verifyStage({ ...stage, bounceLimit: stage.designMinBounces });
    expect(v.passed).toBe(false);
    expect(v.checks.some((c) => !c.ok && c.name.includes('B + 2'))).toBe(true);
  }, 60_000);

  it('fails when the egg cannot be reached within N', () => {
    const v = verifyStage({ ...stage, bounceLimit: 1 });
    expect(v.passed).toBe(false);
    expect(v.checks.some((c) => !c.ok && c.name === '튕김 N 안에 클리어할 수 있음')).toBe(true);
  }, 60_000);
});
