import { createFlight, dirFromAngle, moveBy } from './sim';
import { buildWorld, type StageDef } from './stage';

/**
 * 스테이지 자동 검증 (GDD 5.5). 발사 각도를 촘촘히 바꿔 가며 시뮬레이션해
 * 몇 번 튕겨야 알에 닿는지 조사한다.
 */
export interface StageAnalysis {
  /** 알에 닿는 데 필요한 최소 튕김 수. 해법이 없으면 null */
  readonly minBounces: number | null;
  /** N(bounceLimit) 안에서 1발로 클리어할 수 있는 각도 수 */
  readonly oneShotAngles: number;
  /** 튕김 없이 바로 맞힐 수 있는지 */
  readonly directHit: boolean;
  readonly samples: number;
}

/** 분석할 때 쓰는 넉넉한 튕김 한도 (N과 무관하게 최소 해법을 찾기 위함) */
const ANALYSIS_LIMIT = 8;
const FAR = 100_000;

/** 한 각도로 쐈을 때 클리어까지 튕긴 횟수. 클리어하지 못하면 null */
export const bouncesToClear = (stage: StageDef, angleRad: number, limit = ANALYSIS_LIMIT): number | null => {
  const world = buildWorld(stage);
  let flight = createFlight(stage.launch, dirFromAngle(angleRad), limit);
  for (let i = 0; i < limit + 4 && flight.status === 'flying'; i++) {
    flight = moveBy(flight, world, FAR).flight;
  }
  return flight.status === 'cleared' ? flight.bounces : null;
};

export const analyzeStage = (stage: StageDef, stepDeg = 0.05): StageAnalysis => {
  let minBounces: number | null = null;
  let oneShotAngles = 0;
  const samples = Math.round(360 / stepDeg);
  for (let i = 0; i < samples; i++) {
    const b = bouncesToClear(stage, (i * stepDeg * Math.PI) / 180);
    if (b === null) continue;
    if (minBounces === null || b < minBounces) minBounces = b;
    if (b <= stage.bounceLimit) oneShotAngles += 1;
  }
  return { minBounces, oneShotAngles, directHit: minBounces === 0, samples };
};
