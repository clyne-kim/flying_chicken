import { rectToSegments, type Rect, type Segment } from './geometry';
import { vec, type Vec2 } from './vector';

/** 플레이 영역 (논리 좌표 720×1560 기준). 벽 안쪽 면의 경계. */
export const ARENA: Rect = { x: 30, y: 190, w: 660, h: 1180 };

export const HEN_RADIUS = 34;
export const EGG_RADIUS = 30;

/** 스테이지 데이터 (GDD 5.5). M2에서 JSON 파일로 분리한다. */
export interface StageDef {
  readonly id: number;
  /** 1회 발사에서 튕길 수 있는 횟수 N */
  readonly bounceLimit: number;
  /** 설계상 최소 필요 튕김 B (자동 검증으로 확인) */
  readonly designMinBounces: number;
  readonly launch: Vec2;
  readonly egg: Vec2;
  /** 내부 벽 블록 */
  readonly blocks: readonly Rect[];
}

export interface World {
  readonly stage: StageDef;
  readonly segments: readonly Segment[];
}

const arenaSegments = (): Segment[] => {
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
  ];
};

export const buildWorld = (stage: StageDef): World => ({
  stage,
  segments: [...arenaSegments(), ...stage.blocks.flatMap(rectToSegments)],
});
