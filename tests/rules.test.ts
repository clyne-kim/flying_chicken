import { describe, expect, it } from 'vitest';
import type { StageDef } from '../src/core/stage';
import { STAGES } from '../src/stages/loadStages';
import {
  bounceMarginProblems,
  curveSpacingProblems,
  flowerSpacingProblems,
  gimmickIntroProblems,
  gimmickOrderProblems,
  numberingProblems,
} from '../src/stages/rules';

/** 설계 규칙이 어긴 입력을 실제로 잡는지 */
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

  it('keeps flowers away from vine doors and names both with the distance', () => {
    const door = { x: 200, y: 600, w: 200, h: 40, type: 'vine' } as const;
    expect(flowerSpacingProblems({ ...first, blocks: [door], flowers: [{ x: 300, y: 739 }] })).toEqual(['꽃1과 덩굴 문1이 99px 거리 (100px보다 멀어야 함)']);
    expect(flowerSpacingProblems({ ...first, blocks: [door], flowers: [{ x: 300, y: 741 }] })).toEqual([]);
  });

  it('keeps flowers away from each other', () => {
    const at = (x: number) => ({ ...first, blocks: [], flowers: [{ x: 100, y: 900 }, { x, y: 900 }] });
    expect(flowerSpacingProblems(at(232))).toEqual(['꽃1과 꽃2가 132px 거리 (132px보다 멀어야 함)']);
    expect(flowerSpacingProblems(at(233))).toEqual([]);
  });

  it('bounce margin', () => {
    expect(bounceMarginProblems({ ...first, bounceLimit: first.designMinBounces + 1 })).not.toEqual([]);
  });
});
