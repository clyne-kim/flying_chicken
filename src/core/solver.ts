import { createFlight, dirFromAngle, moveBy, starBounces, type Flight } from './sim';
import { buildWorld, type StageDef, type World } from './stage';

/**
 * 스테이지 자동 검증 (GDD 5.5). 발사 각도를 촘촘히 바꿔 가며 시뮬레이션해
 * 별점 튕김 수(N을 쓴 튕김 − 옥수수, GDD 4.4)가 몇이면 알에 닿는지 조사한다.
 * 울타리는 비행마다 복원되므로 한 발의 결과는 각도만으로 정해진다.
 */
export interface StageAnalysis {
  /**
   * 알에 닿는 최소 별점 튕김 수 B (N 제한 없이). 해법이 없으면 null.
   * 사람이 조준할 수 없는 아주 좁은 틈(MIN_WINDOW_DEG 미만)으로만 되는 해법은 세지 않는다.
   */
  readonly minBounces: number | null;
  /** 틈 너비와 상관없이 한 각도라도 되는 최소 별점 튕김 수 (참고용) */
  readonly minBouncesExact: number | null;
  /** 실제 N으로 클리어되는 각도 수 (★ 상관없이, MIN_WINDOW_DEG 이상 이어진 범위만 셈) */
  readonly clearAngles: number;
  /** 실제 N으로 ★3(별점 튕김 수 ≤ designMinBounces) 클리어되는 각도 수 (같은 기준) */
  readonly star3Angles: number;
  /** 옥수수를 모두 없앴을 때 ★3 클리어되는 각도 수 (requiresCorn 검증용, 같은 기준) */
  readonly star3AnglesWithoutCorn: number;
  /** 눈더미를 모두 없앴을 때 실제 N으로 클리어되는 각도 수 (눈 소개 판에서 눈옷이 꼭 필요한지 확인용). 눈더미가 없으면 clearAngles와 같다 */
  readonly clearAnglesWithoutSnow: number;
  /** 눈더미를 모두 없앴을 때 ★3 클리어되는 각도 수 (눈옷을 써야 ★3인지 확인용). 눈더미가 없으면 star3Angles와 같다 */
  readonly star3AnglesWithoutSnow: number;
  /** 꽃 스위치를 모두 없앴을 때(덩굴 문은 계속 닫힘) 실제 N으로 클리어되는 각도 수. 꽃이 없으면 clearAngles와 같다 */
  readonly clearAnglesWithoutFlower: number;
  /** 우물(포탈)을 모두 없앴을 때 실제 N으로 클리어되는 각도 수 (우물이 꼭 필요한지 확인용). 우물이 없으면 clearAngles와 같다 */
  readonly clearAnglesWithoutPortal: number;
  /** 우물을 모두 없앴을 때 ★3 클리어되는 각도 수. 우물이 없으면 star3Angles와 같다 */
  readonly star3AnglesWithoutPortal: number;
  /** 트램펄린을 일반 벽으로 셌을 때의 최소 별점 튕김 수 (트램펄린이 ★3에 필요한지 확인용) */
  readonly minBouncesTrampolineAsWall: number | null;
  /** 울타리를 부서지지 않는 일반 벽으로 셌을 때의 최소 별점 튕김 수 (울타리를 부숴야 ★3인지 확인용, GDD 5.3 규칙 5) */
  readonly minBouncesFenceAsWall: number | null;
  /** 아무것에도 튕기지 않고(트램펄린 포함) 바로 맞힐 수 있는지 */
  readonly directHit: boolean;
  readonly samples: number;
}

/**
 * 선택 분석: 각도 전체를 도는 스캔은 하나하나가 비싸다 (기믹이 많은 판은 0.25° 간격에서도 스캔 하나에 0.5초).
 * 기본(생략)은 전부 계산하고, 필요한 것만 true로 주면 나머지 스캔은 건너뛴다.
 * 건너뛴 항목은 개수 필드가 SKIPPED(-1), 최소 튕김 필드가 null이 아니라 SKIPPED로 나온다.
 * (0이나 null로 두면 "해당 없음"과 구별되지 않아 검증이 잘못 통과하기 때문이다.)
 */
export interface AnalysisExtras {
  /** 옥수수 없음 (star3AnglesWithoutCorn) */
  readonly corn?: boolean;
  /** 눈더미 없음 (clear / star3AnglesWithoutSnow) */
  readonly snow?: boolean;
  /** 꽃 스위치 없음 (clearAnglesWithoutFlower) */
  readonly flower?: boolean;
  /** 우물 없음 (clear / star3AnglesWithoutPortal) */
  readonly portal?: boolean;
  /** 트램펄린을 벽으로 (minBouncesTrampolineAsWall) */
  readonly trampolineAsWall?: boolean;
  /** 울타리를 벽으로 (minBouncesFenceAsWall) */
  readonly fenceAsWall?: boolean;
}

/** 건너뛴 스캔의 값. 정상 값은 항상 0 이상이거나 null이다 */
export const SKIPPED = -1;

/** 이보다 좁은 각도 범위에서만 되는 해법은 "실제로 노릴 수 없는" 것으로 본다 */
export const MIN_WINDOW_DEG = 0.3;

/** 분석할 때 쓰는 넉넉한 튕김 한도 (N과 무관하게 최소 해법을 찾기 위함. N 상한 7보다 큼) */
const ANALYSIS_LIMIT = 9;
const FAR = 100_000;
const MAX_MOVES = 64;
/** 진행률을 알릴 각도 간격 (매 각도마다 부르면 메시지가 너무 많다) */
const PROGRESS_EVERY = 40;

const fly = (world: World, angleRad: number, limit: number): Flight => {
  const { stage } = world;
  let flight = createFlight(stage.launch, dirFromAngle(angleRad), limit);
  for (let i = 0; i < MAX_MOVES && flight.status === 'flying'; i++) {
    flight = moveBy(flight, world, FAR).flight;
  }
  return flight;
};

/** 클리어했으면 별점 튕김 수, 아니면 null */
const clearScore = (f: Flight): number | null => (f.status === 'cleared' ? starBounces(f) : null);

/** 한 각도로 쐈을 때 클리어까지의 별점 튕김 수. 클리어하지 못하면 null */
export const bouncesToClear = (stage: StageDef, angleRad: number, limit = ANALYSIS_LIMIT): number | null =>
  clearScore(fly(buildWorld(stage), angleRad, limit));

/** 해당 종류의 블록을 일반 벽으로 바꿨을 때의 최소 별점 튕김 수. 그런 블록이 없으면 계산 생략 */
const minBouncesAsWall = (stage: StageDef, kind: 'trampoline' | 'fence', stepDeg: number, onStep?: (done: number, total: number) => void): number | null => {
  if (!stage.blocks.some((b) => b.type === kind)) return null;
  const asWall: StageDef = {
    ...stage,
    blocks: stage.blocks.map((b) => (b.type === kind ? { ...b, type: 'wall' as const } : b)),
  };
  const world = buildWorld(asWall);
  let best: number | null = null;
  const samples = Math.round(360 / stepDeg);
  for (let i = 0; i < samples; i++) {
    const v = clearScore(fly(world, (i * stepDeg * Math.PI) / 180, ANALYSIS_LIMIT));
    if (v !== null && (best === null || v < best)) best = v;
    if (onStep && i % PROGRESS_EVERY === PROGRESS_EVERY - 1) onStep(i + 1, samples);
  }
  return best;
};

/** b번 이하로 깨지는 각도가 need개 이상 연속되는 가장 작은 b (각도는 원형으로 이어짐) */
const practicalMin = (clearAt: readonly (number | null)[], need: number): number | null => {
  const values = [...new Set(clearAt.filter((v): v is number => v !== null))].sort((a, b) => a - b);
  const n = clearAt.length;
  for (const b of values) {
    let run = 0;
    for (let i = 0; i < n * 2; i++) {
      const v = clearAt[i % n];
      run = v !== null && v !== undefined && v <= b ? run + 1 : 0;
      if (run >= need) return b;
    }
  }
  return null;
};

/** need개 이상 이어진 true 구간에 속한 개수 (각도는 원형으로 이어짐) */
const countInRuns = (flags: readonly boolean[], need: number): number => {
  const n = flags.length;
  if (flags.every(Boolean)) return n;
  // false인 곳에서 시작해 한 바퀴 돈다
  const start = flags.findIndex((f) => !f);
  let total = 0;
  let run = 0;
  for (let k = 1; k <= n; k++) {
    if (flags[(start + k) % n]) run += 1;
    else {
      if (run >= need) total += run;
      run = 0;
    }
  }
  return total;
};

/** 스캔을 전부 건너뛰는 옵션. 핵심 필드(minBounces · clearAngles · star3Angles · directHit)만 계산한다 */
export const CORE_ONLY: AnalysisExtras = { corn: false, snow: false, flower: false, portal: false, trampolineAsWall: false, fenceAsWall: false };

/**
 * onProgress: 0~1 진행률 (편집기 검증 화면의 진행 막대용). 각도 한 번에 드는 비행 수를 비용으로 보고,
 * 본 스캔과 블록을 벽으로 바꾼 스캔을 합쳐 센다. 결과에는 영향이 없다
 */
export const analyzeStage = (stage: StageDef, stepDeg = 0.05, extras: AnalysisExtras = {}, onProgress?: (fraction: number) => void): StageAnalysis => {
  const want = { corn: true, snow: true, flower: true, portal: true, trampolineAsWall: true, fenceAsWall: true, ...extras };
  const world = buildWorld(stage);
  const worldNoCorn = buildWorld({ ...stage, corns: [] });
  const hasCorn = want.corn && stage.corns.length > 0;
  const worldNoSnow = buildWorld({ ...stage, snows: [] });
  const hasSnow = want.snow && stage.snows.length > 0;
  const worldNoFlower = buildWorld({ ...stage, flowers: [] });
  const hasFlower = want.flower && stage.flowers.length > 0;
  const clearNoFlower: boolean[] = [];
  const worldNoPortal = buildWorld({ ...stage, portals: [] });
  const hasPortal = want.portal && stage.portals.length > 0;
  const clearNoPortal: boolean[] = [];
  const star3NoPortal: boolean[] = [];
  const clearNoSnow: boolean[] = [];
  const star3NoSnow: boolean[] = [];
  const b3 = stage.designMinBounces;
  let minBounces: number | null = null;
  let direct = false;
  /** 각도별 클리어 별점 튕김 수 (못 깨면 null) */
  const clearAt: (number | null)[] = [];
  const clear: boolean[] = [];
  const star3: boolean[] = [];
  const star3NoCorn: boolean[] = [];
  const samples = Math.round(360 / stepDeg);
  // 비용: 본 스캔은 각도마다 비행 2번 + 눈더미 · 우물 · 옥수수가 있으면 각각 1번, 벽 스캔은 각각 1번
  const hasTramp = want.trampolineAsWall && stage.blocks.some((b) => b.type === 'trampoline');
  const hasFence = want.fenceAsWall && stage.blocks.some((b) => b.type === 'fence');
  const mainCost = 2 + (hasSnow ? 1 : 0) + (hasFlower ? 1 : 0) + (hasPortal ? 1 : 0) + (hasCorn ? 1 : 0);
  const totalCost = mainCost + (hasTramp ? 1 : 0) + (hasFence ? 1 : 0);
  let doneCost = 0;
  const report = (fraction: number, cost: number) => onProgress?.(Math.min(1, (doneCost + fraction * cost) / totalCost));
  for (let i = 0; i < samples; i++) {
    if (i % PROGRESS_EVERY === 0) report(i / samples, mainCost);
    const rad = (i * stepDeg * Math.PI) / 180;
    const free = fly(world, rad, ANALYSIS_LIMIT);
    const best = clearScore(free);
    if (free.status === 'cleared' && free.bounces + free.freeBounces === 0) direct = true;
    clearAt.push(best);
    if (best !== null && (minBounces === null || best < minBounces)) minBounces = best;

    const real = clearScore(fly(world, rad, stage.bounceLimit));
    clear.push(real !== null);
    const realNoSnow = hasSnow ? clearScore(fly(worldNoSnow, rad, stage.bounceLimit)) : real;
    clearNoSnow.push(realNoSnow !== null);
    star3NoSnow.push(realNoSnow !== null && realNoSnow <= b3);
    star3.push(real !== null && real <= b3);
    const realNoFlower = hasFlower ? clearScore(fly(worldNoFlower, rad, stage.bounceLimit)) : real;
    clearNoFlower.push(realNoFlower !== null);
    const realNoPortal = hasPortal ? clearScore(fly(worldNoPortal, rad, stage.bounceLimit)) : real;
    clearNoPortal.push(realNoPortal !== null);
    star3NoPortal.push(realNoPortal !== null && realNoPortal <= b3);
    const realNoCorn = hasCorn ? clearScore(fly(worldNoCorn, rad, stage.bounceLimit)) : real;
    star3NoCorn.push(realNoCorn !== null && realNoCorn <= b3);
  }
  doneCost = mainCost;
  const wallStep = (cost: number) => (done: number, total: number) => report(done / total, cost);
  const trampAsWall = want.trampolineAsWall ? minBouncesAsWall(stage, 'trampoline', stepDeg, wallStep(1)) : SKIPPED;
  doneCost += hasTramp ? 1 : 0;
  const fenceAsWall = want.fenceAsWall ? minBouncesAsWall(stage, 'fence', stepDeg, wallStep(1)) : SKIPPED;
  onProgress?.(1);
  const need = Math.max(1, Math.ceil(MIN_WINDOW_DEG / stepDeg - 1e-9));
  return {
    minBounces: practicalMin(clearAt, need),
    minBouncesExact: minBounces,
    clearAngles: countInRuns(clear, need),
    star3Angles: countInRuns(star3, need),
    clearAnglesWithoutSnow: want.snow ? countInRuns(clearNoSnow, need) : SKIPPED,
    star3AnglesWithoutSnow: want.snow ? countInRuns(star3NoSnow, need) : SKIPPED,
    clearAnglesWithoutFlower: want.flower ? countInRuns(clearNoFlower, need) : SKIPPED,
    clearAnglesWithoutPortal: want.portal ? countInRuns(clearNoPortal, need) : SKIPPED,
    star3AnglesWithoutPortal: want.portal ? countInRuns(star3NoPortal, need) : SKIPPED,
    star3AnglesWithoutCorn: want.corn ? countInRuns(star3NoCorn, need) : SKIPPED,
    minBouncesTrampolineAsWall: trampAsWall,
    minBouncesFenceAsWall: fenceAsWall,
    directHit: direct,
    samples,
  };
};
