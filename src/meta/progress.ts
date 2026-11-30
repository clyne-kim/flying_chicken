import type { GimmickId } from '../core/stage';

/**
 * 스테이지 진행 · 별점 (GDD 4.4, 7.1).
 * - 별점: 발사 1회 ★3, 2회 ★2, 3회 이상 ★1
 * - 최고 기록만 남긴다 (별점이 오르면 갱신)
 * - 스테이지는 순서대로 열린다 (앞 스테이지를 클리어하면 다음이 열림)
 */
export type Stars = 1 | 2 | 3;

export interface Progress {
  /** 스테이지 id → 최고 별점 */
  readonly best: Readonly<Record<number, Stars>>;
  /** 소개 팝업을 이미 본 기믹 */
  readonly seenIntros: readonly GimmickId[];
}

export const emptyProgress = (): Progress => ({ best: {}, seenIntros: [] });

export const starsForShots = (shots: number): Stars => (shots <= 1 ? 3 : shots === 2 ? 2 : 1);

export const isCleared = (p: Progress, id: number): boolean => p.best[id] !== undefined;

export const isUnlocked = (p: Progress, id: number): boolean => id <= 1 || isCleared(p, id - 1);

/** 처음으로 아직 클리어하지 않은 스테이지. 모두 깼으면 마지막 스테이지 */
export const currentStageId = (p: Progress, stageCount: number): number => {
  for (let id = 1; id <= stageCount; id++) if (!isCleared(p, id)) return id;
  return stageCount;
};

export const totalStars = (p: Progress): number => Object.values(p.best).reduce((sum, s) => sum + s, 0);

export interface ClearResult {
  readonly progress: Progress;
  readonly stars: Stars;
  readonly firstClear: boolean;
  /** 이미 깬 스테이지에서 별점이 올랐는지 */
  readonly improved: boolean;
}

export const recordClear = (p: Progress, id: number, shots: number): ClearResult => {
  const stars = starsForShots(shots);
  const prev = p.best[id];
  const firstClear = prev === undefined;
  const improved = !firstClear && stars > prev;
  const best = firstClear || improved ? { ...p.best, [id]: stars } : p.best;
  return { progress: { ...p, best }, stars, firstClear, improved };
};

export const markIntroSeen = (p: Progress, g: GimmickId): Progress =>
  p.seenIntros.includes(g) ? p : { ...p, seenIntros: [...p.seenIntros, g] };
