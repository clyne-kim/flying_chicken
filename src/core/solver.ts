import { brokenAfter, createFlight, dirFromAngle, moveBy, type Flight } from './sim';
import { buildWorld, type StageDef, type World } from './stage';

/**
 * 스테이지 자동 검증 (GDD 5.5). 발사 각도를 촘촘히 바꿔 가며 시뮬레이션해
 * 몇 번 튕겨야 알에 닿는지 조사한다.
 */
export interface StageAnalysis {
  /**
   * 알에 닿는 데 필요한 최소 튕김 수 B (N 제한 없이). 해법이 없으면 null.
   * 사람이 조준할 수 없는 아주 좁은 틈(MIN_WINDOW_DEG 미만)으로만 되는 해법은 세지 않는다.
   */
  readonly minBounces: number | null;
  /** 틈 너비와 상관없이 한 각도라도 되는 최소 튕김 수 (참고용) */
  readonly minBouncesExact: number | null;
  /** 실제 N으로 1발 클리어되는 각도 수 (MIN_WINDOW_DEG 이상 이어진 범위만 셈) */
  readonly oneShotAngles: number;
  /** 트램펄린을 일반 벽으로 셌을 때의 최소 튕김 (트램펄린이 해법에 필요한지 확인용) */
  readonly minBouncesTrampolineAsWall: number | null;
  /** 아무것에도 튕기지 않고(트램펄린 포함) 바로 맞힐 수 있는지 */
  readonly directHit: boolean;
  /** 옥수수를 모두 없앴을 때 1발 클리어되는 각도 수 (requiresCorn 검증용, 같은 기준) */
  readonly oneShotAnglesWithoutCorn: number;
  readonly samples: number;
}

/** 이보다 좁은 각도 범위에서만 되는 해법은 "실제로 노릴 수 없는" 것으로 본다 */
export const MIN_WINDOW_DEG = 0.3;

/** 분석할 때 쓰는 넉넉한 튕김 한도 (N과 무관하게 최소 해법을 찾기 위함) */
const ANALYSIS_LIMIT = 8;
const FAR = 100_000;
const MAX_MOVES = 64;

const fly = (world: World, angleRad: number, limit: number, broken: readonly number[] = []): Flight => {
  const { stage } = world;
  let flight = createFlight(stage.launch, dirFromAngle(angleRad), limit, undefined, broken);
  for (let i = 0; i < MAX_MOVES && flight.status === 'flying'; i++) {
    flight = moveBy(flight, world, FAR).flight;
  }
  return flight;
};

/** 한 각도로 쐈을 때 클리어까지 튕긴 횟수. 클리어하지 못하면 null */
export const bouncesToClear = (stage: StageDef, angleRad: number, limit = ANALYSIS_LIMIT): number | null => {
  const f = fly(buildWorld(stage), angleRad, limit);
  return f.status === 'cleared' ? f.bounces : null;
};

/** 트램펄린을 일반 벽으로 바꿨을 때의 최소 튕김. 트램펄린이 없으면 계산 생략 */
const minBouncesAsWall = (stage: StageDef, stepDeg: number): number | null => {
  if (!stage.blocks.some((b) => b.type === 'trampoline')) return null;
  const asWall: StageDef = {
    ...stage,
    blocks: stage.blocks.map((b) => (b.type === 'trampoline' ? { ...b, type: 'wall' as const } : b)),
  };
  const world = buildWorld(asWall);
  let best: number | null = null;
  const samples = Math.round(360 / stepDeg);
  for (let i = 0; i < samples; i++) {
    const f = fly(world, (i * stepDeg * Math.PI) / 180, ANALYSIS_LIMIT);
    if (f.status === 'cleared' && (best === null || f.bounces < best)) best = f.bounces;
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

export const analyzeStage = (stage: StageDef, stepDeg = 0.05): StageAnalysis => {
  const world = buildWorld(stage);
  const worldNoCorn = buildWorld({ ...stage, corns: [] });
  let minBounces: number | null = null;
  let direct = false;
  /** 각도별 클리어 튕김 수 (못 깨면 null) */
  const clearAt: (number | null)[] = [];
  const oneShot: boolean[] = [];
  const oneShotNoCorn: boolean[] = [];
  const samples = Math.round(360 / stepDeg);
  for (let i = 0; i < samples; i++) {
    const rad = (i * stepDeg * Math.PI) / 180;
    // 옥수수가 튕김 한도를 늘리지 않도록 넉넉한 한도로 최소 튕김을 잰다
    const free = fly(worldNoCorn, rad, ANALYSIS_LIMIT);
    const freeWithCorn = stage.corns.length > 0 ? fly(world, rad, ANALYSIS_LIMIT) : free;
    let best: number | null = null;
    for (const f of [free, freeWithCorn]) {
      if (f.status === 'cleared' && (best === null || f.bounces < best)) best = f.bounces;
      if (f.status === 'cleared' && f.bounces + f.freeBounces === 0) direct = true;
    }
    clearAt.push(best);
    if (best !== null && (minBounces === null || best < minBounces)) minBounces = best;
    const ok = fly(world, rad, stage.bounceLimit).status === 'cleared';
    oneShot.push(ok);
    oneShotNoCorn.push(stage.corns.length > 0 ? fly(worldNoCorn, rad, stage.bounceLimit).status === 'cleared' : ok);
  }
  const need = Math.max(1, Math.ceil(MIN_WINDOW_DEG / stepDeg - 1e-9));
  const oneShotAngles = countInRuns(oneShot, need);
  const oneShotAnglesWithoutCorn = countInRuns(oneShotNoCorn, need);
  return {
    minBounces: practicalMin(clearAt, need),
    minBouncesExact: minBounces,
    minBouncesTrampolineAsWall: minBouncesAsWall(stage, stepDeg),
    oneShotAngles,
    directHit: direct,
    oneShotAnglesWithoutCorn,
    samples,
  };
};

/**
 * 울타리를 먼저 부숴야 열리는 2발 해법이 있는지 (GDD 5.3 규칙 5).
 * 첫 발이 부순 울타리 조합마다, 울타리가 그대로면 실패하고
 * 부서진 뒤에는 클리어되는 두 번째 각도가 있는지 찾는다.
 */
export const hasTwoShotFenceSolution = (stage: StageDef, stepDeg = 0.25): boolean => {
  const world = buildWorld(stage);
  const tried = new Set<string>();
  const samples = Math.round(360 / stepDeg);
  for (let i = 0; i < samples; i++) {
    const first = fly(world, (i * stepDeg * Math.PI) / 180, stage.bounceLimit);
    const broken = brokenAfter(first);
    if (first.status === 'cleared' || broken.length === 0) continue;
    const key = [...broken].sort().join(',');
    if (tried.has(key)) continue;
    tried.add(key);
    for (let j = 0; j < samples; j++) {
      const rad = (j * stepDeg * Math.PI) / 180;
      const second = fly(world, rad, stage.bounceLimit, broken);
      if (second.status === 'cleared' && fly(world, rad, stage.bounceLimit).status !== 'cleared') return true;
    }
  }
  return false;
};
