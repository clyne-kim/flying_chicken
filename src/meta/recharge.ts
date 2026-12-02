/**
 * 시간 충전 재화의 공통 로직 (황금모이 GDD 6.1, 경로보기 아이템 GDD 4.3.1).
 * 시간은 모두 ms 타임스탬프로 받는다 (테스트에서 시계를 주입하기 위함).
 * - intervalMs마다 1개 충전, max 이상이면 충전이 멈춤
 * - 보상은 상한을 넘을 수 있다
 */
export interface RechargeRule {
  readonly max: number;
  readonly intervalMs: number;
}

export interface RechargeState {
  readonly count: number;
  /** 지금 진행 중인 충전 구간이 시작된 시각. 상한 이상이면 의미 없음 */
  readonly timerStart: number;
}

/** 지난 시간만큼 충전을 반영한다 */
export const settleWith = (r: RechargeRule, s: RechargeState, now: number): RechargeState => {
  if (s.count >= r.max) return s.timerStart === now ? s : { count: s.count, timerStart: now };
  // 기기 시계가 뒤로 간 경우: 그 시점부터 다시 센다
  if (now < s.timerStart) return { count: s.count, timerStart: now };
  const gained = Math.floor((now - s.timerStart) / r.intervalMs);
  if (gained === 0) return s;
  const count = Math.min(r.max, s.count + gained);
  return { count, timerStart: count >= r.max ? now : s.timerStart + gained * r.intervalMs };
};

/** 다음 1개 충전까지 남은 ms. 상한 이상이면 null */
export const msToNextWith = (r: RechargeRule, s: RechargeState, now: number): number | null => {
  const t = settleWith(r, s, now);
  if (t.count >= r.max) return null;
  return r.intervalMs - (now - t.timerStart);
};

/** 1개 사용. 없으면 null */
export const consumeWith = (r: RechargeRule, s: RechargeState, now: number): RechargeState | null => {
  const t = settleWith(r, s, now);
  if (t.count <= 0) return null;
  // 상한에서 줄어드는 순간부터 충전 타이머가 돈다
  return { count: t.count - 1, timerStart: t.count >= r.max ? now : t.timerStart };
};

/** 보상 지급. 상한을 넘을 수 있다 */
export const grantWith = (r: RechargeRule, s: RechargeState, amount: number, now: number): RechargeState => {
  const t = settleWith(r, s, now);
  const count = t.count + amount;
  return { count, timerStart: count >= r.max ? now : t.timerStart };
};

/** 저장 데이터에서 읽은 값이 올바른지 */
export const isRechargeState = (v: unknown): v is RechargeState => {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return typeof o.count === 'number' && Number.isFinite(o.count) && o.count >= 0 && typeof o.timerStart === 'number' && Number.isFinite(o.timerStart);
};
