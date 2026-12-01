import { DEFAULT_PARAMS, PREVIEW_BOUNCES, type FlightParams } from './core/sim';
import { MAX_BOUNCE_LIMIT } from './core/stage';

/**
 * M1 튜닝용 URL 파라미터.
 * 예: ?speed=2400&decay=0.4&min=600&n=3
 *  - speed: 발사 속도 (px/s)
 *  - decay: 감속 계수 (1/s)
 *  - min:   최저 속도 (px/s)
 *  - n:     모든 스테이지의 튕김 횟수 N을 덮어씀
 *  - preview: 모든 스테이지의 점선 미리보기 튕김 수를 덮어씀 (1~3)
 */
export interface Tuning {
  readonly params: FlightParams;
  readonly bounceOverride: number | null;
  readonly previewOverride: number | null;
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
  const preview = num(q, 'preview');
  return {
    params: {
      launchSpeed: num(q, 'speed') ?? DEFAULT_PARAMS.launchSpeed,
      decay: num(q, 'decay') ?? DEFAULT_PARAMS.decay,
      minSpeed: num(q, 'min') ?? DEFAULT_PARAMS.minSpeed,
    },
    bounceOverride: n === null ? null : Math.min(MAX_BOUNCE_LIMIT, Math.floor(n)),
    previewOverride: preview === null ? null : Math.min(PREVIEW_BOUNCES, Math.max(1, Math.floor(preview))),
    active: ['speed', 'decay', 'min', 'n', 'preview'].some((k) => q.has(k)),
  };
};
