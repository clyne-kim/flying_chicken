import { analyzeStage, type StageAnalysis } from '../core/solver';
import { parseStage, type RawStage } from '../stages/loadStages';
import {
  ANALYSIS_STEP_DEG,
  analysisProblems,
  bounceMarginProblems,
  curveSpacingProblems,
  fenceBreakNeeded,
  gimmickIntroProblems,
  gimmickOrderProblems,
  hasFence,
  numberingProblems,
} from '../stages/rules';

/** 한 스테이지의 검증. CI(tests/stages.test.ts)와 같은 규칙(stages/rules.ts)을 쓴다 */
export interface CheckResult {
  readonly problems: readonly string[];
  /** 막지는 않지만 알아 둘 것 */
  readonly notices: readonly string[];
  readonly analysis: StageAnalysis;
  readonly ms: number;
}

/** stages: 초안을 반영한 전체 목록 (기믹 순서는 전체를 봐야 한다) */
export const checkStage = (stages: readonly RawStage[], id: number, fencePending: ReadonlySet<number>): CheckResult => {
  const started = Date.now();
  const all = stages.map(parseStage);
  const s = all[id - 1]!;
  const analysis = analyzeStage(s, ANALYSIS_STEP_DEG);
  const problems = [
    ...numberingProblems(all),
    ...gimmickIntroProblems(all),
    ...gimmickOrderProblems(all),
    ...bounceMarginProblems(s),
    ...curveSpacingProblems(s),
    ...analysisProblems(s, analysis),
  ];
  const notices: string[] = [];
  if (hasFence(s)) {
    const needed = fenceBreakNeeded(s, analysis);
    const pending = fencePending.has(id);
    if (!needed && !pending) problems.push('울타리를 부수지 않아도 ★3이 됨 (GDD 5.3 규칙 5)');
    if (!needed && pending) notices.push('울타리를 부수지 않아도 ★3이 됨: 재배치 대기 목록에 있어 CI는 통과');
    if (needed && pending) problems.push('울타리 문제가 고쳐졌습니다. fenceRework.json에서 이 번호를 지워야 CI가 통과합니다 (아래 [목록 복사])');
  }
  return { problems, notices, analysis, ms: Date.now() - started };
};
