import { rectToSegments, type Rect, type Segment } from './geometry';
import { add, scale, vec, type Vec2 } from './vector';

/** 플레이 영역 (논리 좌표 720×1560 기준). 벽 안쪽 면의 경계. */
export const ARENA: Rect = { x: 30, y: 190, w: 660, h: 1180 };

/** 튕김 횟수 N 상한 (GDD 5.1, HUD 점 개수와 같음) */
export const MAX_BOUNCE_LIMIT = 7;

export const HEN_RADIUS = 34;
export const EGG_RADIUS = 30;
/** 엄마닭 중심이 이 반지름 안에 들어가면 포탈로 이동 */
export const PORTAL_RADIUS = 40;
export const CORN_RADIUS = 18;
export const FOX_RADIUS = 36;
/** 눈더미 반지름. 초보도 쉽게 지나가도록 다른 줍는 기믹보다 넉넉하다 */
export const SNOW_RADIUS = 32;
/** 꽃 스위치 반지름. 눈더미처럼 넉넉하다 */
export const FLOWER_RADIUS = 32;

/**
 * 벽 종류 (GDD 4.2.2)
 * - wall: 일반 벽
 * - trampoline: 튕겨도 N을 쓰지 않음 (속도 회복 연출)
 * - straw: 닿으면 엄마닭이 사라짐 (튕기지 않음)
 * - fence: 1회 튕기는 순간 부서져 같은 비행 안에서는 통과 가능. 비행이 끝나면 복원
 * - vine: 덩굴 문. 닫혀 있으면 일반 벽처럼 튕긴다. 꽃 스위치를 지나면 그 발사 동안 열려 통과 가능 (GDD 4.2.2)
 */
export type BlockType = 'wall' | 'trampoline' | 'straw' | 'fence' | 'vine';

export interface Block extends Rect {
  readonly type: BlockType;
}

/** 곡면 지형이 붙는 바깥 테두리 면 */
export type EdgeSide = 'top' | 'bottom' | 'left' | 'right';

/**
 * 곡면 지형 (GDD 4.2.3). 기믹이 아닌 일반 벽 지형이라 닿으면 보통 튕김(N 1회 사용).
 * - circle: 원형 기둥 (중심 c, 반지름 r)
 * - bump: 테두리에서 안쪽으로 볼록하게 튀어나온 원호 (side 면의 from~to 구간, 가운데 깊이 depth)
 * - dent: 테두리를 따라 붙은 벽의 안쪽 면이 오목하게 파인 원호 (양끝이 depth만큼 튀어나오고 가운데는 테두리와 맞닿음)
 * 충돌은 짧은 선분들로 근사한다 (CURVE_CHORD). 미리보기와 실제 비행이 같은 선분을 쓰므로 경로는 그대로 일치한다.
 */
export type Curve =
  | { readonly shape: 'circle'; readonly c: Vec2; readonly r: number }
  | {
      readonly shape: 'bump' | 'dent';
      readonly side: EdgeSide;
      readonly from: number;
      readonly to: number;
      readonly depth: number;
    };

/** 곡면을 나누는 선분 길이 (px). 엄마닭 반지름보다 충분히 짧게 */
export const CURVE_CHORD = 8;
/** 오목면의 반지름 하한. 엄마닭이 오목면 안쪽에 맞닿을 수 있어야 한다 */
export const MIN_DENT_RADIUS = HEN_RADIUS + 26;

/** 테두리 면의 좌표계: P(s) = origin + t·s, n = 플레이 영역 안쪽 방향 */
const edgeFrame = (side: EdgeSide): { origin: Vec2; t: Vec2; n: Vec2; span: [number, number] } => {
  const { x, y, w, h } = ARENA;
  switch (side) {
    case 'left':
      return { origin: vec(x, 0), t: vec(0, 1), n: vec(1, 0), span: [y, y + h] };
    case 'right':
      return { origin: vec(x + w, 0), t: vec(0, 1), n: vec(-1, 0), span: [y, y + h] };
    case 'top':
      return { origin: vec(0, y), t: vec(1, 0), n: vec(0, 1), span: [x, x + w] };
    case 'bottom':
      return { origin: vec(0, y + h), t: vec(1, 0), n: vec(0, -1), span: [x, x + w] };
  }
};

/** 테두리 원호의 반지름 (현의 절반 h, 깊이 d) */
export const edgeArcRadius = (from: number, to: number, depth: number): number => {
  const h = (to - from) / 2;
  return (h * h + depth * depth) / (2 * depth);
};

/** 곡면 데이터가 올바른지 확인. 문제가 있으면 이유를 돌려준다 */
export const curveProblem = (cv: Curve): string | null => {
  if (cv.shape === 'circle') return cv.r > 0 ? null : 'circle r must be > 0';
  const { span } = edgeFrame(cv.side);
  if (!(cv.from < cv.to)) return 'from must be < to';
  if (cv.from < span[0] || cv.to > span[1]) return `from/to must be within ${span[0]}..${span[1]}`;
  if (!(cv.depth > 0) || cv.depth > (cv.to - cv.from) / 2) return 'depth must be in 0 < depth <= (to - from) / 2';
  if (cv.shape === 'dent' && edgeArcRadius(cv.from, cv.to, cv.depth) < MIN_DENT_RADIUS) {
    return `dent radius must be >= ${MIN_DENT_RADIUS} (make it wider or shallower)`;
  }
  return null;
};

/**
 * 곡면의 외곽선 점. 충돌 선분과 그림이 함께 쓴다.
 * - circle: 닫힌 다각형 (마지막 점 → 첫 점도 이어짐)
 * - bump / dent: 테두리 위 from 지점에서 to 지점까지 이어진 꺾은선 (테두리 쪽 변은 바깥 벽과 겹치므로 생략)
 */
export const curveOutline = (cv: Curve): Vec2[] => {
  if (cv.shape === 'circle') {
    const k = Math.max(12, Math.ceil((2 * Math.PI * cv.r) / CURVE_CHORD));
    return Array.from({ length: k }, (_, i) => {
      const a = (i / k) * Math.PI * 2;
      return vec(cv.c.x + Math.cos(a) * cv.r, cv.c.y + Math.sin(a) * cv.r);
    });
  }
  const { origin, t, n } = edgeFrame(cv.side);
  const P = (s: number, inward = 0) => add(add(origin, scale(t, s)), scale(n, inward));
  const half = (cv.to - cv.from) / 2;
  const mid = cv.from + half;
  const R = edgeArcRadius(cv.from, cv.to, cv.depth);
  const alpha = Math.acos((R - cv.depth) / R);
  const k = Math.max(4, Math.ceil((2 * alpha * R) / CURVE_CHORD));
  const arc: Vec2[] = [];
  for (let i = 0; i <= k; i++) {
    const th = -alpha + (2 * alpha * i) / k;
    // bump: 중심이 벽 뒤 (n 쪽으로 d - R), dent: 중심이 플레이 영역 안 (n 쪽으로 R)
    arc.push(
      cv.shape === 'bump'
        ? add(P(mid, cv.depth - R), add(scale(n, R * Math.cos(th)), scale(t, R * Math.sin(th))))
        : add(P(mid, R), add(scale(n, -R * Math.cos(th)), scale(t, R * Math.sin(th)))),
    );
  }
  // 양끝은 정확한 값으로 맞춘다 (삼각함수 오차 제거)
  if (cv.shape === 'bump') {
    arc[0] = P(cv.from);
    arc[k] = P(cv.to);
    return arc;
  }
  arc[0] = P(cv.from, cv.depth);
  arc[k] = P(cv.to, cv.depth);
  return [P(cv.from), ...arc, P(cv.to)];
};

/** 곡면의 원 중심. 충돌 법선을 매끄럽게 할 때 쓴다 (concave: 엄마닭이 원 안쪽에서 닿음) */
export interface SmoothArc {
  readonly center: Vec2;
  readonly concave: boolean;
}

const arcOf = (cv: Curve): SmoothArc => {
  if (cv.shape === 'circle') return { center: cv.c, concave: false };
  const { origin, t, n } = edgeFrame(cv.side);
  const R = edgeArcRadius(cv.from, cv.to, cv.depth);
  const mid = add(origin, scale(t, (cv.from + cv.to) / 2));
  return cv.shape === 'bump'
    ? { center: add(mid, scale(n, cv.depth - R)), concave: false }
    : { center: add(mid, scale(n, R)), concave: true };
};

/** 곡면의 충돌 선분. 원호 부분은 smooth 정보가 붙는다 (dent 양끝의 직선 면은 제외) */
export const curveSegments = (cv: Curve): (Segment & { readonly smooth?: SmoothArc })[] => {
  const pts = curveOutline(cv);
  const arc = arcOf(cv);
  const segs: (Segment & { smooth?: SmoothArc })[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const cap = cv.shape === 'dent' && (i === 0 || i === pts.length - 2);
    segs.push(cap ? { a: pts[i]!, b: pts[i + 1]! } : { a: pts[i]!, b: pts[i + 1]!, smooth: arc });
  }
  if (cv.shape === 'circle') segs.push({ a: pts[pts.length - 1]!, b: pts[0]!, smooth: arc });
  return segs;
};

export interface PortalPair {
  readonly a: Vec2;
  readonly b: Vec2;
}

/** 우물 위치에서 가장 가까운 우물 쌍의 번호. 화면에서 짝마다 모양을 달리할 때 쓴다 */
export const portalPairAt = (portals: readonly PortalPair[], p: Vec2): number => {
  const gap = (q: Vec2) => Math.hypot(q.x - p.x, q.y - p.y);
  let best = 0;
  let bestGap = Infinity;
  portals.forEach((pair, i) => {
    const g = Math.min(gap(pair.a), gap(pair.b));
    if (g < bestGap) {
      best = i;
      bestGap = g;
    }
  });
  return best;
};

export type GimmickId = 'trampoline' | 'straw' | 'fence' | 'portal' | 'corn' | 'fox' | 'snow' | 'flower';

/** 스테이지 데이터 (GDD 5.5) */
export interface StageDef {
  readonly id: number;
  /** 1회 발사에서 튕길 수 있는 횟수 N */
  readonly bounceLimit: number;
  /** 설계상 최소 별점 튕김 수 B = ★3 기준 (자동 검증으로 확인, GDD 4.4) */
  readonly designMinBounces: number;
  /** 옥수수를 먹어야만 ★3이 가능한지 (GDD 5.3 규칙 3) */
  readonly requiresCorn: boolean;
  /** 이 스테이지에서 처음 등장하는 기믹 */
  readonly newGimmick: GimmickId | null;
  readonly launch: Vec2;
  readonly egg: Vec2;
  readonly blocks: readonly Block[];
  /** 곡면 지형 (원형 기둥 · 볼록 · 오목). 모두 일반 벽 */
  readonly curves: readonly Curve[];
  readonly portals: readonly PortalPair[];
  readonly corns: readonly Vec2[];
  readonly foxes: readonly Vec2[];
  /** 눈더미: 지나가면 눈옷을 입는다 (GDD 4.2.2) */
  readonly snows: readonly Vec2[];
  /** 꽃 스위치: 지나가면 그 발사 동안 덩굴 문(vine)이 모두 열린다 (GDD 4.2.2) */
  readonly flowers: readonly Vec2[];
}

export type SurfaceKind = 'wall' | BlockType;

export interface WallSegment extends Segment {
  readonly kind: SurfaceKind;
  /** 내부 블록 인덱스. 바깥 테두리 · 곡면 지형은 -1 */
  readonly block: number;
  /** 곡면의 일부면 원 중심 (튕김 법선을 실제 원에 맞춘다) */
  readonly smooth?: SmoothArc;
}

export interface World {
  readonly stage: StageDef;
  readonly segments: readonly WallSegment[];
}

const arenaSegments = (): WallSegment[] => {
  const { x, y, w, h } = ARENA;
  const tl = vec(x, y);
  const tr = vec(x + w, y);
  const br = vec(x + w, y + h);
  const bl = vec(x, y + h);
  return [
    { a: tl, b: tr },
    { a: tr, b: br },
    { a: br, b: bl },
    { a: bl, b: tl },
  ].map((s) => ({ ...s, kind: 'wall' as const, block: -1 }));
};

export const buildWorld = (stage: StageDef): World => ({
  stage,
  segments: [
    ...arenaSegments(),
    ...stage.blocks.flatMap((b, i) => rectToSegments(b).map((s) => ({ ...s, kind: b.type, block: i }))),
    ...stage.curves.flatMap((cv) => curveSegments(cv).map((s) => ({ ...s, kind: 'wall' as const, block: -1 }))),
  ],
});
