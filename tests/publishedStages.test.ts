import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeStage } from '../src/core/solver';
import { STAGES } from '../src/stages/loadStages';
import { STAGE_SCHEMA, layoutKey, parseStageFile } from '../src/stages/stageFile';

/**
 * 게시 파일(public/stages)의 판이 지금 코드에서 풀리는지. 내장본과 배치가 같은 판은
 * tests/stages.test.ts가 이미 검증하므로, 아직 게시되지 않은 수정 때문에 달라진 판만 본다.
 */
const text = readFileSync(new URL(`../public/stages/v${STAGE_SCHEMA}.json`, import.meta.url), 'utf8');
const differing = parseStageFile(text, 1).stages.filter((s) => {
  const mine = STAGES[s.id - 1];
  return !mine || layoutKey(mine) !== layoutKey(s);
});

describe('published stages that differ from the bundle', () => {
  it(`checks ${differing.length} stages`, () => {
    expect(differing.length).toBeLessThanOrEqual(STAGES.length);
  });

  for (const stage of differing) {
    it(`stage ${stage.id}`, () => {
      const a = analyzeStage(stage, 0.1);
      expect(a.minBounces).toBe(stage.designMinBounces);
      expect(a.star3Angles).toBeGreaterThan(0);
      expect(a.clearAngles).toBeGreaterThan(a.star3Angles);
      if (stage.id > 3) expect(a.directHit).toBe(false);
    }, 60_000);
  }
});
