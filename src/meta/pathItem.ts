import { consumeWith, grantWith, msToNextWith, settleWith, type RechargeState } from './recharge';

/**
 * 경로보기 아이템 (GDD 4.3.1). 쓰면 그 스테이지 한 판 동안 점선이 튕김 3번까지 보인다.
 *
 * - 보유 상한 3개, 1시간마다 1개 충전 (닭다리와 별도 타이머)
 * - 최초 지급 3개 (가득)
 * - 0개일 때 광고 1회 → 1개 (바로 사용)
 * - 같은 스테이지에서 3번 연속 실패하면 사용을 제안
 */
export const PATH_ITEM = {
  max: 3,
  intervalMs: 60 * 60_000,
  start: 3,
  adReward: 1,
  /** 아이템을 쓰면 보이는 점선 튕김 수 (미리보기 렌더는 3까지만 지원) */
  preview: 3,
  /** 연속 실패 몇 번째에 제안할지 */
  suggestAfterFails: 3,
} as const;

export type PathItemState = RechargeState;

export const initialPathItems = (now: number): PathItemState => ({ count: PATH_ITEM.start, timerStart: now });

export const settlePathItems = (s: PathItemState, now: number): PathItemState => settleWith(PATH_ITEM, s, now);

export const msToNextPathItem = (s: PathItemState, now: number): number | null => msToNextWith(PATH_ITEM, s, now);

/** 1개 사용. 없으면 null */
export const usePathItem = (s: PathItemState, now: number): PathItemState | null => consumeWith(PATH_ITEM, s, now);

/** 광고 시청 보상. 0개일 때만 가능 */
export const rewardPathItemAd = (s: PathItemState, now: number): PathItemState | null =>
  settlePathItems(s, now).count === 0 ? grantWith(PATH_ITEM, s, PATH_ITEM.adReward, now) : null;

/** 아이템이 쓸모 있는 스테이지인지: 기본 미리보기가 이미 3번이면 효과가 없다 */
export const pathItemUseful = (basePreview: number): boolean => basePreview < PATH_ITEM.preview;

/** 아이템 적용 후의 점선 튕김 수 */
export const previewWithItem = (basePreview: number, active: boolean): number =>
  active ? Math.max(basePreview, PATH_ITEM.preview) : basePreview;

/** 연속 실패 수가 제안할 때가 되었는지 */
export const shouldSuggestPathItem = (failStreak: number): boolean => failStreak >= PATH_ITEM.suggestAfterFails;
