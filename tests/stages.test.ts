import { describe, expect, it } from 'vitest';
import { analyzeStage } from '../src/core/solver';
import { TEST_STAGES } from '../src/stages/testStages';

describe('test stages (auto validation, GDD 5.5)', () => {
  for (const stage of TEST_STAGES) {
    it(`stage ${stage.id}`, () => {
      const a = analyzeStage(stage, 0.1);
      expect(a.minBounces).toBe(stage.designMinBounces);
      expect(a.oneShotAngles).toBeGreaterThan(0);
      if (stage.designMinBounces > 0) expect(a.directHit).toBe(false);
    });
  }
});
