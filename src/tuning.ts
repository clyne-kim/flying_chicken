import { DEFAULT_PARAMS, type FlightParams } from './core/sim';
import { MAX_BOUNCE_LIMIT } from './core/stage';

/**
 * M1 튜닝용 URL 파라미터.
 * 예: ?speed=2400&decay=0.4&min=600&n=3
 *  - speed: 발사 속도 (px/s)
 *  - decay: 감속 계수 (1/s)
 *  - min:   최저 속도 (px/s)
 *  - n:     모든 스테이지의 튕김 횟수 N을 덮어씀
 */
export interface Tuning {
  readonly params: FlightParams;
  readonly bounceOverride: number | null;
  /** URL에 튜닝 파라미터가 하나라도 있는지 (화면 하단에 값 표시) */
  readonly active: boolean;
}

const num = (q: URLSearchParams, key: string): number | null => {
  const raw = q.get(key);
  if (raw === null) return null;
  const v = Number(raw);
  return Number.isFinite(v) && v >= 0 ? v : null;
};

export const readTuning = (search: string = window.location.search): Tuning => {
  const q = new URLSearchParams(search);
  const n = num(q, 'n');
  return {
    params: {
      launchSpeed: num(q, 'speed') ?? DEFAULT_PARAMS.launchSpeed,
      decay: num(q, 'decay') ?? DEFAULT_PARAMS.decay,
      minSpeed: num(q, 'min') ?? DEFAULT_PARAMS.minSpeed,
    },
    bounceOverride: n === null ? null : Math.min(MAX_BOUNCE_LIMIT, Math.floor(n)),
    active: ['speed', 'decay', 'min', 'n'].some((k) => q.has(k)),
  };
};
