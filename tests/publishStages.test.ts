import { describe, expect, it } from 'vitest';
import { LEGACY_LAST, LEGACY_SCHEMA, SCHEMA, planPublish } from '../src/stages/serialize.mjs';

/** 게시 계획 (tools/publish-stages.mjs): 새 앱용 v3.json(전체)과 이전 앱용 v2.json(1~60)의 rev를 따로 센다 */
const stage = (id: number, egg = 400) => ({ id, bounceLimit: 3, designMinBounces: 1, egg: [360, egg] });
const upTo = (n: number) => Array.from({ length: n }, (_, i) => stage(i + 1));
const file = (rev: number, stages: ReturnType<typeof upTo>) => ({ rev, stages });

describe('planPublish', () => {
  it('does nothing when both files match the working copy', () => {
    const stages = upTo(61);
    expect(planPublish(stages, file(5, stages), file(4, stages.slice(0, LEGACY_LAST)), 5)).toEqual({ v3: null, v2: null });
  });

  it('adding a stage after 60 only bumps v3 (old apps have nothing new)', () => {
    const stages = upTo(61);
    const plan = planPublish(stages, file(5, upTo(60)), file(4, upTo(60)), 5);
    expect(plan.v3?.rev).toBe(6);
    expect(plan.v2).toBeNull();
  });

  it('editing a stage up to 60 bumps both, each from its own rev', () => {
    const edited = [...upTo(61)];
    edited[4] = stage(5, 500);
    const plan = planPublish(edited, file(9, upTo(61)), file(4, upTo(60)), 9);
    expect(plan.v3?.rev).toBe(10);
    expect(plan.v2?.rev).toBe(5);
  });

  it('bumps v3 when publishedRev.json is behind the file, even if the stages match', () => {
    const stages = upTo(60);
    const plan = planPublish(stages, file(5, stages), file(5, stages), 4);
    expect(plan.v3?.rev).toBe(6);
    expect(plan.v2).toBeNull();
  });

  it('starts v3 from the legacy rev when it does not exist yet', () => {
    expect(planPublish(upTo(60), null, file(17, upTo(60)), 17).v3?.rev).toBe(18);
  });

  it('writes v2 with the old schema and without anything past 60', () => {
    const v2 = JSON.parse(planPublish(upTo(75), file(5, upTo(75)), null, 5).v2!.text) as { schema: number; stages: { id: number }[] };
    expect(v2.schema).toBe(LEGACY_SCHEMA);
    expect(v2.stages.map((s) => s.id)).toEqual(upTo(LEGACY_LAST).map((s) => s.id));
    const v3 = JSON.parse(planPublish(upTo(75), null, null, 0).v3!.text) as { schema: number; stages: unknown[] };
    expect(v3.schema).toBe(SCHEMA);
    expect(v3.stages).toHaveLength(75);
  });
});
