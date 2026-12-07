import { describe, expect, it } from 'vitest';
import { CORE_ONLY, SKIPPED, analyzeStage } from '../src/core/solver';
import { STAGES } from '../src/stages/loadStages';

const stage = (id: number) => STAGES.find((s) => s.id === id)!;
const STEP = 1; // 빠르게 확인하려고 거칠게

// 기믹이 많은 판의 분석은 전체 테스트와 같이 돌면 기본 제한 5초를 넘는다
describe('analyzeStage 선택 분석', { timeout: 60_000 }, () => {
  it('CORE_ONLY는 핵심 필드가 전체 분석과 같고 나머지는 SKIPPED다', () => {
    for (const id of [30, 56, 60]) {
      const full = analyzeStage(stage(id), STEP);
      const core = analyzeStage(stage(id), STEP, CORE_ONLY);
      expect(core.minBounces).toBe(full.minBounces);
      expect(core.minBouncesExact).toBe(full.minBouncesExact);
      expect(core.clearAngles).toBe(full.clearAngles);
      expect(core.star3Angles).toBe(full.star3Angles);
      expect(core.directHit).toBe(full.directHit);
      expect(core.star3AnglesWithoutCorn).toBe(SKIPPED);
      expect(core.clearAnglesWithoutPortal).toBe(SKIPPED);
      expect(core.star3AnglesWithoutPortal).toBe(SKIPPED);
      expect(core.clearAnglesWithoutSnow).toBe(SKIPPED);
      expect(core.star3AnglesWithoutSnow).toBe(SKIPPED);
      expect(core.minBouncesTrampolineAsWall).toBe(SKIPPED);
      expect(core.minBouncesFenceAsWall).toBe(SKIPPED);
    }
  });

  it('필요한 스캔만 켜면 그 필드는 전체 분석과 같다', () => {
    const full = analyzeStage(stage(56), STEP);
    const part = analyzeStage(stage(56), STEP, { ...CORE_ONLY, portal: true, fenceAsWall: true });
    expect(part.clearAnglesWithoutPortal).toBe(full.clearAnglesWithoutPortal);
    expect(part.star3AnglesWithoutPortal).toBe(full.star3AnglesWithoutPortal);
    expect(part.minBouncesFenceAsWall).toBe(full.minBouncesFenceAsWall);
    expect(part.star3AnglesWithoutCorn).toBe(SKIPPED);
  });

  it('옵션을 생략하면 전부 계산한다 (SKIPPED가 없다)', () => {
    const full = analyzeStage(stage(60), STEP);
    for (const v of [full.clearAnglesWithoutPortal, full.star3AnglesWithoutCorn, full.clearAnglesWithoutSnow, full.star3AnglesWithoutSnow, full.star3AnglesWithoutPortal]) {
      expect(v).not.toBe(SKIPPED);
    }
  });
});
