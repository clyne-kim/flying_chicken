import { analyzeStage } from '../core/solver';
import type { StageDef } from '../core/stage';
import { ANALYSIS_STEP_DEG, analysisProblems, bounceMarginProblems, curveSpacingProblems, portalLoopProblems, flowerSpacingProblems, hasFence } from './rules';

/**
 * 편집기에서 고친 판 하나의 규칙 검증. `tests/stages.test.ts`(CI)와 같은 규칙 함수(rules.ts)를 쓰므로 결과가 같다.
 * 풀이기를 돌리니 게임 장면에서는 불러오지 않는다 (편집기의 "✔ 검증" 페이지에서만).
 * 고친 판의 설계값 B는 알 수 없으므로 실제 최소 튕김을 B로 보고 판정한다.
 */
export interface VerifyCheck {
  readonly ok: boolean;
  readonly name: string;
  readonly detail?: string;
}

export interface VerifyResult {
  /** 실제 최소 튕김. 클리어할 수 없으면 null */
  readonly b: number | null;
  readonly n: number;
  /** 각도 폭 (도) */
  readonly star3Deg: number;
  readonly clearDeg: number;
  readonly checks: readonly VerifyCheck[];
  readonly passed: boolean;
}

const deg = (count: number): number => Math.round(count) / (1 / ANALYSIS_STEP_DEG);

/** onProgress: 0~1 진행률 (분석이 시간의 거의 전부라 그 진행률을 그대로 쓴다) */
export const verifyStage = (stage: StageDef, onProgress?: (fraction: number) => void): VerifyResult => {
  const a = analyzeStage(stage, ANALYSIS_STEP_DEG, {}, onProgress);
  const checks: VerifyCheck[] = [];
  const result = (): VerifyResult => ({ b: a.minBounces, n: stage.bounceLimit, star3Deg: deg(a.star3Angles), clearDeg: deg(a.clearAngles), checks, passed: checks.every((c) => c.ok) });
  if (a.minBounces === null) {
    checks.push({ ok: false, name: '클리어할 수 있음', detail: `튕김 ${stage.bounceLimit}번 안에 알에 닿는 각도가 없음` });
    return result();
  }
  const s: StageDef = { ...stage, designMinBounces: a.minBounces };
  const rule = (name: string, problems: readonly string[]) => checks.push({ ok: problems.length === 0, name, detail: problems.join(' / ') || undefined });
  rule('튕김 N 안에 클리어할 수 있음', a.clearAngles > 0 ? [] : [`튕김 ${stage.bounceLimit}번 안에 알에 닿는 각도가 없음 (최소 ${a.minBounces}번 필요)`]);
  rule('튕김 N은 B + 2 이상, 7 이하', bounceMarginProblems(s));
  rule('곡면 지형이 물체와 떨어져 있음', curveSpacingProblems(s));
  rule('꽃이 덩굴 문 · 다른 꽃과 떨어져 있음', flowerSpacingProblems(s));
  rule('우물을 반복하는 발사가 없음', portalLoopProblems(s));
  // needsFenceBreak(rules.ts)와 같은 판정. 같은 분석 결과를 다시 쓰므로 분석을 한 번 덜 돌린다
  if (hasFence(s)) rule('울타리를 부숴야 ★3', a.minBouncesFenceAsWall === null || a.minBouncesFenceAsWall > s.designMinBounces ? [] : ['울타리를 일반 벽으로 세워도 ★3이 됨']);
  const problems = analysisProblems(s, a);
  if (problems.length === 0) checks.push({ ok: true, name: '각도 분석 규칙 (★3 · 클리어 폭, 직선 해법, 기믹 필수 조건)' });
  else for (const p of problems) checks.push({ ok: false, name: '각도 분석 규칙', detail: p });
  return result();
};
