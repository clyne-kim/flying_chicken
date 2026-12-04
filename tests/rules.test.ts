import { describe, expect, it } from 'vitest';
import type { StageDef } from '../src/core/stage';
import { STAGES } from '../src/stages/loadStages';
import {
  bounceMarginProblems,
  curveSpacingProblems,
  gimmickIntroProblems,
  gimmickOrderProblems,
  numberingProblems,
} from '../src/stages/rules';

/** 설계 규칙이 어긴 입력을 실제로 잡는지 (테스트와 에디터가 같이 쓰는 함수) */
const withStage = (id: number, patch: Partial<StageDef>): StageDef[] => STAGES.map((s) => (s.id === id ? { ...s, ...patch } : s));
const first = STAGES[0]!;

describe('design rules report violations', () => {
  it('numbering', () => {
    expect(numberingProblems(STAGES.slice(1))).not.toEqual([]);
  });

  it('gimmick introductions', () => {
    expect(gimmickIntroProblems(withStage(4, { newGimmick: null }))).not.toEqual([]);
  });

  it('gimmick order', () => {
    expect(gimmickOrderProblems(withStage(1, { blocks: [{ x: 100, y: 800, w: 100, h: 40, type: 'fence' }] }))).not.toEqual([]);
  });

  it('curve spacing', () => {
    expect(curveSpacingProblems({ ...first, curves: [{ shape: 'circle', c: first.egg, r: 60 }] })).not.toEqual([]);
  });

  it('bounce margin', () => {
    expect(bounceMarginProblems({ ...first, bounceLimit: first.designMinBounces + 1 })).not.toEqual([]);
  });
});
