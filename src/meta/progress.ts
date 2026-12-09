import type { GimmickId } from '../core/stage';

/**
 * 스테이지 진행 · 별점 (GDD 4.4, 7.1).
 * - 별점: 클리어한 발사 한 번의 별점 튕김 수(N을 쓴 튕김 − 옥수수)로 준다.
 *   B(스테이지 최소 튕김) 이하 ★3, B + 1 ★2, 그 이상 ★1
 * - 최고 기록만 남긴다 (별점이 오르면 갱신)
 * - 스테이지는 순서대로 열린다 (앞 스테이지를 클리어하면 다음이 열림)
 */
export type Stars = 1 | 2 | 3;

export interface Progress {
  /** 스테이지 id → 최고 별점 */
  readonly best: Readonly<Record<number, Stars>>;
  /** 스테이지 id → 최소 별점 튕김 수. 지금은 화면에 쓰지 않고, 출시 후 랭킹을 위해 쌓아 둔다 */
  readonly bestBounces: Readonly<Record<number, number>>;
  /** 스테이지 id → bestBounces를 세운 배치의 식별값 (stages/stageFile.ts의 layoutKey) */
  readonly bestLayouts: Readonly<Record<number, string>>;
  /** 소개 팝업을 이미 본 기믹 */
  readonly seenIntros: readonly GimmickId[];
  /** 전환 연출을 이미 본 농장 번호 (2농장 이상, GDD 5.6) */
  readonly seenFarms: readonly number[];
}

export const emptyProgress = (): Progress => ({ best: {}, bestBounces: {}, bestLayouts: {}, seenIntros: [], seenFarms: [] });

/** 농장 하나의 스테이지 수. 1농장 1~30, 2농장 31~60, 3농장 61~90 (GDD 5.6 · 5.7) */
export const FARM_SIZE = 30;

/** 스테이지가 속한 농장 번호 (1부터) */
export const farmOf = (stageId: number): number => Math.max(1, Math.ceil(stageId / FARM_SIZE));

/** 전환 연출이 있는 가장 높은 농장 번호 (2농장 겨울 산골, 3농장 벚꽃 과수원, GDD 5.6 · 5.7) */
export const LAST_FARM_WITH_INTRO = 3;

/** 2농장 이상의 첫 스테이지면 그 농장 번호, 아니면 null (전환 연출을 보여주는 스테이지) */
export const farmIntroAt = (stageId: number): number | null => {
  const farm = farmOf(stageId);
  return farm >= 2 && farm <= LAST_FARM_WITH_INTRO && stageId === (farm - 1) * FARM_SIZE + 1 ? farm : null;
};

/** ★2 기준: B + STAR2_EXTRA 이하 (지금은 모든 스테이지 공통, GDD 4.4) */
export const STAR2_EXTRA = 1;

/** 별점 튕김 수와 스테이지의 B로 별점 */
export const starsForBounces = (bounces: number, minBounces: number): Stars =>
  bounces <= minBounces ? 3 : bounces <= minBounces + STAR2_EXTRA ? 2 : 1;

/** 별점별 최대 별점 튕김 수 (HUD · 결과 화면 표시용). ★1은 N 이내면 되므로 없음 */
export const starThresholds = (minBounces: number): { readonly three: number; readonly two: number } => ({
  three: minBounces,
  two: minBounces + STAR2_EXTRA,
});

/** 클리어한 가장 높은 스테이지. 없으면 0 */
export const maxCleared = (p: Progress): number => Math.max(0, ...Object.keys(p.best).map(Number));

export const isCleared = (p: Progress, id: number): boolean => p.best[id] !== undefined;

export const isUnlocked = (p: Progress, id: number): boolean => id <= 1 || isCleared(p, id - 1);

/** 처음으로 아직 클리어하지 않은 스테이지. 모두 깼으면 마지막 스테이지 */
export const currentStageId = (p: Progress, stageCount: number): number => {
  for (let id = 1; id <= stageCount; id++) if (!isCleared(p, id)) return id;
  return stageCount;
};

export const totalStars = (p: Progress): number => Object.values(p.best).reduce((sum, s) => sum + s, 0);

/** ★3으로 깬 스테이지 수 (전부 클리어 화면) */
export const threeStarCount = (p: Progress, stageCount: number): number => {
  let n = 0;
  for (let id = 1; id <= stageCount; id++) if (p.best[id] === 3) n++;
  return n;
};

/** ★3이 아닌 첫 스테이지. 모두 ★3이면 null */
export const firstBelowThreeStars = (p: Progress, stageCount: number): number | null => {
  for (let id = 1; id <= stageCount; id++) if (p.best[id] !== 3) return id;
  return null;
};

export interface ClearResult {
  readonly progress: Progress;
  readonly stars: Stars;
  readonly firstClear: boolean;
  /** 이미 깬 스테이지에서 별점이 올랐는지 */
  readonly improved: boolean;
}

export const recordClear = (p: Progress, id: number, stars: Stars, bounces: number, layout = ''): ClearResult => {
  const prev = p.best[id];
  const firstClear = prev === undefined;
  const improved = !firstClear && stars > prev;
  const best = firstClear || improved ? { ...p.best, [id]: stars } : p.best;
  // 별점이 그대로여도 튕김이 줄면 갱신한다. 배치가 바뀐 판의 이전 기록은 비교할 수 없으므로 새로 쓴다 (별점은 유지)
  const prevBounces = p.bestBounces[id];
  const sameLayout = (p.bestLayouts[id] ?? '') === layout;
  const record = prevBounces === undefined || !sameLayout || bounces < prevBounces;
  const bestBounces = record ? { ...p.bestBounces, [id]: bounces } : p.bestBounces;
  const bestLayouts = record && layout ? { ...p.bestLayouts, [id]: layout } : p.bestLayouts;
  return { progress: { ...p, best, bestBounces, bestLayouts }, stars, firstClear, improved };
};

export const markFarmSeen = (p: Progress, farm: number): Progress =>
  p.seenFarms.includes(farm) ? p : { ...p, seenFarms: [...p.seenFarms, farm] };

export const markIntroSeen = (p: Progress, g: GimmickId): Progress =>
  p.seenIntros.includes(g) ? p : { ...p, seenIntros: [...p.seenIntros, g] };
