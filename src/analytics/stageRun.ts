import type { AnalyticsEvents, Flag } from './events';

/** 스테이지 "한 판"의 누적 값 (GDD 4.3.1: 다시 하기 · 설정 왕복은 같은 판, 클리어하거나 나가면 끝) */
export interface StageRun {
  readonly stage: number;
  /** 배치 식별값 (원격 갱신으로 바뀐 판의 지표를 나눈다) */
  readonly layout: string;
  readonly preview: number;
  readonly clearedBefore: boolean;
  shots: number;
  fails: number;
  aimCancels: number;
  activeMs: number;
  pathUsed: boolean;
  pathDeclined: boolean;
  /** 이 판에서 황금모이 0개 카드를 이미 기록했는지 */
  emptyCardSeen: boolean;
}

export const newRun = (stage: number, layout: string, preview: number, clearedBefore: boolean): StageRun => ({
  stage,
  layout,
  preview,
  clearedBefore,
  shots: 0,
  fails: 0,
  aimCancels: 0,
  activeMs: 0,
  pathUsed: false,
  pathDeclined: false,
  emptyCardSeen: false,
});

export const flag = (v: boolean): Flag => (v ? 1 : 0);
export const seconds = (r: StageRun): number => Math.round(r.activeMs / 1000);

export interface ClearInfo {
  readonly stars: number;
  readonly bounces: number;
  readonly minBounces: number;
}

/** 판을 끝낼 때 보낼 값. clear가 없으면 중간에 나간 것 */
export const endParams = (r: StageRun, feedEmpty: boolean, clear?: ClearInfo): AnalyticsEvents['stage_end'] => ({
  stage: r.stage,
  layout: r.layout,
  result: clear ? 'clear' : 'quit',
  preview: r.preview,
  cleared_before: flag(r.clearedBefore),
  shots: r.shots,
  fails: r.fails,
  aim_cancels: r.aimCancels,
  seconds: seconds(r),
  path_used: flag(r.pathUsed),
  path_declined: flag(r.pathDeclined),
  feed_empty: flag(feedEmpty),
  ...(clear && { stars: clear.stars, bounces: clear.bounces, min_bounces: clear.minBounces }),
});

/** 황금모이가 처음 0개가 되기까지를 보기 위한 누적 값 (게임 저장과 별도) */
export interface FeedStats {
  readonly firstSeen: number;
  readonly totalShots: number;
  readonly emptied: boolean;
}

export const parseFeedStats = (raw: string | null, now: number): FeedStats => {
  try {
    const d = JSON.parse(raw ?? '') as Partial<FeedStats>;
    if (typeof d.firstSeen === 'number' && typeof d.totalShots === 'number') {
      return { firstSeen: d.firstSeen, totalShots: d.totalShots, emptied: d.emptied === true };
    }
  } catch {
    // 없거나 깨짐: 지금부터 센다
  }
  return { firstSeen: now, totalShots: 0, emptied: false };
};

export const feedEmptyParams = (s: FeedStats, stage: number, now: number): AnalyticsEvents['feed_empty'] => ({
  stage,
  total_shots: s.totalShots,
  minutes_since_first: Math.max(0, Math.round((now - s.firstSeen) / 60_000)),
  first_time: flag(!s.emptied),
});
