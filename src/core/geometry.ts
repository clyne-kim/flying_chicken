import { add, dot, length, normalize, scale, sub, vec, type Vec2 } from './vector';

export interface Segment {
  readonly a: Vec2;
  readonly b: Vec2;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface RayHit {
  /** 광선 원점에서 충돌 지점까지의 거리 */
  readonly t: number;
  /** 충돌 면의 단위 법선 (광선 진행 방향과 반대쪽을 향함) */
  readonly normal: Vec2;
}

/** 사각형의 네 변을 선분으로 만든다. */
export const rectToSegments = (r: Rect): Segment[] => {
  const tl = vec(r.x, r.y);
  const tr = vec(r.x + r.w, r.y);
  const br = vec(r.x + r.w, r.y + r.h);
  const bl = vec(r.x, r.y + r.h);
  return [
    { a: tl, b: tr },
    { a: tr, b: br },
    { a: br, b: bl },
    { a: bl, b: tl },
  ];
};

/**
 * 원점 p에서 단위 방향 d로 maxDist까지 나아가는 광선과
 * 중심 c, 반지름 r인 원의 첫 교차를 구한다. 이미 원 안에 있으면 t = 0.
 */
export const raycastCircle = (
  p: Vec2,
  d: Vec2,
  maxDist: number,
  c: Vec2,
  r: number,
): RayHit | null => {
  const m = sub(p, c);
  const cq = dot(m, m) - r * r;
  if (cq <= 0) {
    const len = length(m);
    return { t: 0, normal: len > 0 ? scale(m, 1 / len) : scale(d, -1) };
  }
  const bq = dot(m, d);
  if (bq > 0) return null; // 멀어지는 중
  const disc = bq * bq - cq;
  if (disc < 0) return null;
  const t = -bq - Math.sqrt(disc);
  if (t < 0 || t > maxDist) return null;
  return { t, normal: normalize(sub(add(p, scale(d, t)), c)) };
};

/**
 * 반지름 r인 원(엄마닭)이 p에서 d 방향으로 maxDist만큼 움직일 때
 * 선분과 처음 닿는 지점을 구한다. (선분을 r만큼 부풀린 캡슐에 대한 광선 검사)
 * 선분에서 멀어지는 방향이거나 이미 겹쳐 있으면 무시한다.
 */
export const raycastCapsule = (
  p: Vec2,
  d: Vec2,
  maxDist: number,
  seg: Segment,
  r: number,
): RayHit | null => {
  const ab = sub(seg.b, seg.a);
  const abLen2 = dot(ab, ab);
  let best: RayHit | null = null;

  if (abLen2 > 0) {
    const n = normalize(vec(-ab.y, ab.x));
    for (const side of [1, -1]) {
      const nn = scale(n, side);
      const approach = dot(d, nn);
      if (approach >= 0) continue; // 이 면을 향해 가지 않음
      const h = dot(sub(p, seg.a), nn) - r;
      if (h < 0) continue; // 이미 면 안쪽
      const t = h / -approach;
      if (t > maxDist) continue;
      const q = add(p, scale(d, t));
      const u = dot(sub(q, seg.a), ab) / abLen2;
      if (u < 0 || u > 1) continue;
      if (!best || t < best.t) best = { t, normal: nn };
    }
  }

  for (const c of [seg.a, seg.b]) {
    const m = sub(p, c);
    if (dot(m, m) - r * r <= 0) continue; // 이미 겹침
    const hit = raycastCircle(p, d, maxDist, c, r);
    if (hit && (!best || hit.t < best.t)) best = hit;
  }

  return best;
};
