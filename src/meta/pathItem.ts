import { consumeWith, grantWith, msToNextWith, settleWith, type RechargeState } from './recharge';

/**
 * 경로보기 아이템 (GDD 4.3.1). 쓰면 그 스테이지 한 판 동안 점선이 경로 끝까지 보인다
 * (알에 닿거나 엄마닭이 사라지는 곳까지).
 *
 * - 보유 상한 3개, 1시간마다 1개 충전 (황금모이와 별도 타이머)
 * - 최초 지급 3개 (가득)
 * - 0개일 때 광고 1회 → 1개 (바로 사용)
 * - 같은 스테이지에서 3번 연속 실패하면 사용을 제안
 */
export const PATH_ITEM = {
  max: 3,
  intervalMs: 60 * 60_000,
  start: 3,
  adReward: 1,
  /** 하루에 즉시 충전할 수 있는 횟수 (광고 · 프리패스 공통) */
  dailyRefills: 3,
  /** 기본 미리보기가 이 값 이상인 구간(1~10스테이지)에서는 버튼을 숨긴다 (튜토리얼 구간, ★3 해법이 이미 다 보임) */
  hideFromPreview: 3,
  /** 연속 실패 몇 번째에 제안할지 */
  suggestAfterFails: 5,
} as const;

export type PathItemState = RechargeState;

export const initialPathItems = (now: number): PathItemState => ({ count: PATH_ITEM.start, timerStart: now });

export const settlePathItems = (s: PathItemState, now: number): PathItemState => settleWith(PATH_ITEM, s, now);

export const msToNextPathItem = (s: PathItemState, now: number): number | null => msToNextWith(PATH_ITEM, s, now);

/** 1개 사용. 없으면 null */
export const usePathItem = (s: PathItemState, now: number): PathItemState | null => consumeWith(PATH_ITEM, s, now);

/** 즉시 충전 (광고 보상 또는 프리패스). 0개일 때만 가능 */
export const refillPathItem = (s: PathItemState, now: number): PathItemState | null =>
  settlePathItems(s, now).count === 0 ? grantWith(PATH_ITEM, s, PATH_ITEM.adReward, now) : null;

/** 하루 즉시 충전 횟수 기록. day는 기기 로컬 날짜 */
export interface RefillLog {
  readonly day: string;
  readonly used: number;
}

export const emptyRefillLog = (): RefillLog => ({ day: '', used: 0 });

export const dayKey = (now: number): string => {
  const d = new Date(now);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

/** 오늘 남은 즉시 충전 횟수 */
export const refillsLeft = (log: RefillLog, now: number): number =>
  log.day === dayKey(now) ? Math.max(0, PATH_ITEM.dailyRefills - log.used) : PATH_ITEM.dailyRefills;

export const recordRefill = (log: RefillLog, now: number): RefillLog => {
  const day = dayKey(now);
  return { day, used: (log.day === day ? log.used : 0) + 1 };
};

/** 아이템 버튼을 보여줄 스테이지인지: 기본 미리보기가 3번보다 짧은 구간(11~)만 */
export const pathItemUseful = (basePreview: number): boolean => basePreview < PATH_ITEM.hideFromPreview;

/** 아이템 적용 후의 점선 튕김 수. 쓰면 Infinity = 경로 끝까지 */
export const previewWithItem = (basePreview: number, active: boolean): number =>
  active ? Number.POSITIVE_INFINITY : basePreview;

/** 연속 실패 수가 제안할 때가 되었는지 */
export const shouldSuggestPathItem = (failStreak: number): boolean => failStreak >= PATH_ITEM.suggestAfterFails;
