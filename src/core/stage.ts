import { rectToSegments, type Rect, type Segment } from './geometry';
import { vec, type Vec2 } from './vector';

/** 플레이 영역 (논리 좌표 720×1560 기준). 벽 안쪽 면의 경계. */
export const ARENA: Rect = { x: 30, y: 190, w: 660, h: 1180 };

export const HEN_RADIUS = 34;
export const EGG_RADIUS = 30;
/** 엄마닭 중심이 이 반지름 안에 들어가면 포탈로 이동 */
export const PORTAL_RADIUS = 40;
export const CORN_RADIUS = 18;
export const FOX_RADIUS = 36;

/**
 * 벽 종류 (GDD 4.2.2)
 * - wall: 일반 벽
 * - trampoline: 튕겨도 N을 쓰지 않음 (속도 회복 연출)
 * - straw: 닿으면 엄마닭이 사라짐 (튕기지 않음)
 * - fence: 1회 튕긴 뒤 부서짐. 스테이지를 다시 시작할 때까지 부서진 상태 유지
 */
export type BlockType = 'wall' | 'trampoline' | 'straw' | 'fence';

export interface Block extends Rect {
  readonly type: BlockType;
}

export interface PortalPair {
  readonly a: Vec2;
  readonly b: Vec2;
}

export type GimmickId = 'trampoline' | 'straw' | 'fence' | 'portal' | 'corn' | 'fox';

/** 스테이지 데이터 (GDD 5.5) */
export interface StageDef {
  readonly id: number;
  /** 1회 발사에서 튕길 수 있는 횟수 N */
  readonly bounceLimit: number;
  /** 설계상 최소 필요 튕김 B (자동 검증으로 확인) */
  readonly designMinBounces: number;
  /** 옥수수를 먹어야만 N 안에 클리어 가능한지 */
  readonly requiresCorn: boolean;
  /** 이 스테이지에서 처음 등장하는 기믹 */
  readonly newGimmick: GimmickId | null;
  readonly launch: Vec2;
  readonly egg: Vec2;
  readonly blocks: readonly Block[];
  readonly portals: readonly PortalPair[];
  readonly corns: readonly Vec2[];
  readonly foxes: readonly Vec2[];
}

export type SurfaceKind = 'wall' | BlockType;

export interface WallSegment extends Segment {
  readonly kind: SurfaceKind;
  /** 내부 블록 인덱스. 바깥 테두리는 -1 */
  readonly block: number;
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
  ],
});
