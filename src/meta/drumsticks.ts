/**
 * 닭다리 재화 (GDD 6.1). 시간은 모두 ms 타임스탬프로 받는다 (테스트에서 시계를 주입하기 위함).
 *
 * - 발사 1회에 1개 소모
 * - 3분마다 1개 충전, 10개 이상이면 충전이 멈춤
 * - 최초 지급 10개
 * - 최초 클리어 보상 +1 (10개를 넘을 수 있음)
 * - 0개일 때만 광고 시청 → 10개
 */
export const DRUMSTICK = {
  max: 10,
  intervalMs: 3 * 60_000,
  start: 10,
  adReward: 10,
  clearReward: 1,
} as const;

export interface DrumstickState {
  readonly count: number;
  /** 지금 진행 중인 충전 구간이 시작된 시각. 상한 이상이면 의미 없음 */
  readonly timerStart: number;
}

export const initialDrumsticks = (now: number): DrumstickState => ({ count: DRUMSTICK.start, timerStart: now });

/** 지난 시간만큼 충전을 반영한다 */
export const settle = (s: DrumstickState, now: number): DrumstickState => {
  if (s.count >= DRUMSTICK.max) return s.timerStart === now ? s : { count: s.count, timerStart: now };
  // 기기 시계가 뒤로 간 경우: 그 시점부터 다시 센다
  if (now < s.timerStart) return { count: s.count, timerStart: now };
  const gained = Math.floor((now - s.timerStart) / DRUMSTICK.intervalMs);
  if (gained === 0) return s;
  const count = Math.min(DRUMSTICK.max, s.count + gained);
  return { count, timerStart: count >= DRUMSTICK.max ? now : s.timerStart + gained * DRUMSTICK.intervalMs };
};

/** 다음 1개 충전까지 남은 ms. 상한 이상이면 null */
export const msToNext = (s: DrumstickState, now: number): number | null => {
  const t = settle(s, now);
  if (t.count >= DRUMSTICK.max) return null;
  return DRUMSTICK.intervalMs - (now - t.timerStart);
};

/** 발사 1회. 닭다리가 없으면 null */
export const consume = (s: DrumstickState, now: number): DrumstickState | null => {
  const t = settle(s, now);
  if (t.count <= 0) return null;
  // 상한에서 줄어드는 순간부터 충전 타이머가 돈다
  return { count: t.count - 1, timerStart: t.count >= DRUMSTICK.max ? now : t.timerStart };
};

/** 보상 지급 (최초 클리어 등). 상한을 넘을 수 있다 */
export const grant = (s: DrumstickState, amount: number, now: number): DrumstickState => {
  const t = settle(s, now);
  const count = t.count + amount;
  return { count, timerStart: count >= DRUMSTICK.max ? now : t.timerStart };
};

export const canWatchAd = (s: DrumstickState, now: number): boolean => settle(s, now).count === 0;

/** 광고 시청 보상. 0개일 때만 가능, 시청 후 10개 */
export const rewardAd = (s: DrumstickState, now: number): DrumstickState | null =>
  canWatchAd(s, now) ? grant(settle(s, now), DRUMSTICK.adReward, now) : null;

/** 03:07 형식 */
export const formatCountdown = (ms: number): string => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};
