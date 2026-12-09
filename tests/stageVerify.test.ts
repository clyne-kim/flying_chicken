import { describe, expect, it } from 'vitest';
import { analyzeStage } from '../src/core/solver';
import { STAGES } from '../src/stages/loadStages';
import { ANALYSIS_STEP_DEG, analysisProblems, hasFence, needsFenceBreak } from '../src/stages/rules';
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

  it('reports monotonic progress ending at 1 without changing the result', () => {
    const seen: number[] = [];
    const v = verifyStage(stage, (f) => seen.push(f));
    expect(seen.length).toBeGreaterThan(5);
    expect(seen.every((f, i) => f >= 0 && f <= 1 && (i === 0 || f >= seen[i - 1]! - 1e-9))).toBe(true);
    expect(seen.at(-1)).toBe(1);
    expect(v).toEqual(verifyStage(stage));
  }, 60_000);

  it('judges the fence rule like needsFenceBreak', () => {
    const fenced = STAGES.find(hasFence)!;
    const v = verifyStage(fenced);
    const check = v.checks.find((c) => c.name === '울타리를 부숴야 ★3');
    expect(check?.ok).toBe(needsFenceBreak({ ...fenced, designMinBounces: v.b ?? fenced.designMinBounces }));
  }, 120_000);
});
