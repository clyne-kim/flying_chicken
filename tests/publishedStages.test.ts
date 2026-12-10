import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeStage } from '../src/core/solver';
import { STAGES } from '../src/stages/loadStages';
import {
  ANALYSIS_STEP_DEG,
  analysisProblems,
  bounceMarginProblems,
  curveSpacingProblems,
  flowerSpacingProblems,
  gimmickIntroProblems,
  gimmickOrderProblems,
  numberingProblems,
} from '../src/stages/rules';
import { STAGE_SCHEMA, layoutKey, parseStageFile } from '../src/stages/stageFile';

/**
 * 게시 파일(public/stages)이 지금 코드의 설계 규칙을 지키는지. 내장본과 배치가 같은 판의 각도 분석은
 * tests/stages.test.ts가 이미 하므로, 아직 게시되지 않은 수정 때문에 달라진 판만 분석한다.
 * 울타리 규칙(GDD 5.3 규칙 5)은 보지 않는다: 대기 목록은 작업본 기준이라, 고친 판의 게시 전 버전은 어기는 것이 맞다.
 */
const text = readFileSync(new URL(`../public/stages/v${STAGE_SCHEMA}.json`, import.meta.url), 'utf8');
const published = parseStageFile(text, 1).stages;
const differing = published.filter((s) => {
  const mine = STAGES[s.id - 1];
  return !mine || layoutKey(mine) !== layoutKey(s) || mine.newGimmick !== s.newGimmick || mine.requiresCorn !== s.requiresCorn;
});

describe('published stages', () => {
  it('follow the rules about the whole set', () => {
    expect([...numberingProblems(published), ...gimmickIntroProblems(published), ...gimmickOrderProblems(published)]).toEqual([]);
  });

  it('follow the layout rules', () => {
    expect(published.flatMap((s) => [...bounceMarginProblems(s), ...curveSpacingProblems(s), ...flowerSpacingProblems(s)].map((p) => `stage ${s.id}: ${p}`))).toEqual([]);
  });

  for (const stage of differing) {
    it(`stage ${stage.id} differs from the bundle and still solves`, () => {
      expect(analysisProblems(stage, analyzeStage(stage, ANALYSIS_STEP_DEG))).toEqual([]);
    }, 60_000);
  }
});
