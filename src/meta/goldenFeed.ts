import { consumeWith, grantWith, msToNextWith, settleWith, type RechargeState } from './recharge';

/**
 * 황금모이 재화 (GDD 6.1). 시간은 모두 ms 타임스탬프로 받는다 (테스트에서 시계를 주입하기 위함).
 *
 * - 발사 1회에 1개 소모
 * - 3분마다 1개 충전, 10개 이상이면 충전이 멈춤
 * - 최초 지급 10개
 * - 최초 클리어 보상 +1 (10개를 넘을 수 있음)
 * - 0개일 때만 광고 시청 → 10개
 */
export const GOLDEN_FEED = {
  max: 10,
  intervalMs: 3 * 60_000,
  start: 10,
  adReward: 10,
  clearReward: 1,
} as const;

export type GoldenFeedState = RechargeState;

export const initialGoldenFeed = (now: number): GoldenFeedState => ({ count: GOLDEN_FEED.start, timerStart: now });

/** 지난 시간만큼 충전을 반영한다 */
export const settle = (s: GoldenFeedState, now: number): GoldenFeedState => settleWith(GOLDEN_FEED, s, now);

/** 다음 1개 충전까지 남은 ms. 상한 이상이면 null */
export const msToNext = (s: GoldenFeedState, now: number): number | null => msToNextWith(GOLDEN_FEED, s, now);

/** 발사 1회. 황금모이가 없으면 null */
export const consume = (s: GoldenFeedState, now: number): GoldenFeedState | null => consumeWith(GOLDEN_FEED, s, now);

/** 보상 지급 (최초 클리어 등). 상한을 넘을 수 있다 */
export const grant = (s: GoldenFeedState, amount: number, now: number): GoldenFeedState => grantWith(GOLDEN_FEED, s, amount, now);

export const canWatchAd = (s: GoldenFeedState, now: number): boolean => settle(s, now).count === 0;

/** 광고 시청 보상. 0개일 때만 가능, 시청 후 10개 */
export const rewardAd = (s: GoldenFeedState, now: number): GoldenFeedState | null =>
  canWatchAd(s, now) ? grant(settle(s, now), GOLDEN_FEED.adReward, now) : null;

/** 03:07 형식 */
export const formatCountdown = (ms: number): string => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};
