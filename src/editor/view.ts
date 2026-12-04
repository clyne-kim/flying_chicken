import { ARENA } from '../core/stage';
import { vec, type Vec2 } from '../core/vector';

/** 화면(CSS px) ↔ 논리 좌표. scale: 논리 1px의 CSS px, center: 화면 가운데에 오는 논리 좌표 */
export interface View {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly center: Vec2;
}

/** 테두리 벽까지 보이는 여백 (논리 px) */
const MARGIN = 14;
const MAX_ZOOM = 5;

const fitScale = (width: number, height: number): number =>
  Math.max(0.05, Math.min(width / (ARENA.w + MARGIN * 2), height / (ARENA.h + MARGIN * 2)));

export const fitView = (width: number, height: number): View => ({
  width,
  height,
  scale: fitScale(width, height),
  center: vec(ARENA.x + ARENA.w / 2, ARENA.y + ARENA.h / 2),
});

/** 화면 크기가 바뀐 뒤: 전체 보기였으면 새 크기에 맞추고, 확대해 두었으면 배율 · 위치를 유지한다 */
export const resizeView = (v: View, width: number, height: number): View => {
  const zoomed = v.scale > fitScale(v.width, v.height) * 1.01;
  return zoomed ? { ...v, width, height, scale: Math.max(v.scale, fitScale(width, height)) } : fitView(width, height);
};

export const toWorld = (v: View, p: Vec2): Vec2 => vec(v.center.x + (p.x - v.width / 2) / v.scale, v.center.y + (p.y - v.height / 2) / v.scale);

/** 두 손가락: 처음의 두 점 아래에 있던 곳이 지금의 두 점을 따라오게 확대 · 이동 */
export const pinch = (start: View, from: readonly [Vec2, Vec2], to: readonly [Vec2, Vec2]): View => {
  const mid = ([a, b]: readonly [Vec2, Vec2]) => vec((a.x + b.x) / 2, (a.y + b.y) / 2);
  const span = ([a, b]: readonly [Vec2, Vec2]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  const fit = fitScale(start.width, start.height);
  const scale = Math.max(fit, Math.min(fit * MAX_ZOOM, (start.scale * span(to)) / span(from)));
  const anchor = toWorld(start, mid(from));
  const m = mid(to);
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  return {
    ...start,
    scale,
    center: vec(
      clamp(anchor.x - (m.x - start.width / 2) / scale, ARENA.x, ARENA.x + ARENA.w),
      clamp(anchor.y - (m.y - start.height / 2) / scale, ARENA.y, ARENA.y + ARENA.h),
    ),
  };
};
