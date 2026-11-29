import { raycastCapsule, raycastCircle, type RayHit } from './geometry';
import { EGG_RADIUS, HEN_RADIUS, type World } from './stage';
import { add, normalize, reflect, scale, vec, type Vec2 } from './vector';

/**
 * 비행 시뮬레이션. 조준 점선 미리보기와 실제 비행이 모두 이 모듈의
 * moveBy()를 쓰므로 예측 경로와 실제 경로가 일치한다 (GDD 9.2).
 *
 * 궤적의 모양은 거리만으로 결정되고 속도와 무관하다.
 * 속도는 "얼마나 빨리 그 궤적을 따라가는가"에만 영향을 준다.
 */

export interface FlightParams {
  /** 발사 속도 (px/s) */
  readonly launchSpeed: number;
  /** 감속 계수 (1/s). speed *= exp(-decay * dt) */
  readonly decay: number;
  /** 감속 하한 (px/s). 이 아래로는 줄지 않는다 (멈추지 않음) */
  readonly minSpeed: number;
}

export const DEFAULT_PARAMS: FlightParams = {
  launchSpeed: 2200,
  decay: 0.55,
  minSpeed: 520,
};

/** 고정 시간 간격 (s) */
export const FIXED_DT = 1 / 120;

/** 벽에서 살짝 떨어뜨려 같은 면에 다시 걸리지 않게 하는 거리 */
const SKIN = 0.01;
/** 한 번의 이동에서 처리할 최대 충돌 수 (무한 루프 방지) */
const MAX_HITS_PER_MOVE = 32;

export type FlightStatus = 'flying' | 'cleared' | 'vanished';

export interface Flight {
  readonly pos: Vec2;
  readonly dir: Vec2;
  readonly speed: number;
  /** 지금까지 튕긴 횟수 */
  readonly bounces: number;
  readonly bounceLimit: number;
  readonly status: FlightStatus;
}

export type FlightEvent =
  | { readonly kind: 'bounce'; readonly point: Vec2; readonly index: number }
  | { readonly kind: 'cleared'; readonly point: Vec2 }
  | { readonly kind: 'vanished'; readonly point: Vec2 };

export const createFlight = (
  origin: Vec2,
  direction: Vec2,
  bounceLimit: number,
  params: FlightParams = DEFAULT_PARAMS,
): Flight => ({
  pos: origin,
  dir: normalize(direction),
  speed: params.launchSpeed,
  bounces: 0,
  bounceLimit,
  status: 'flying',
});

const earliestWallHit = (world: World, pos: Vec2, dir: Vec2, maxDist: number): RayHit | null => {
  let best: RayHit | null = null;
  for (const seg of world.segments) {
    const hit = raycastCapsule(pos, dir, maxDist, seg, HEN_RADIUS);
    if (hit && (!best || hit.t < best.t)) best = hit;
  }
  return best;
};

/**
 * 비행을 궤적을 따라 distance만큼 진행시킨다.
 * - 알에 닿으면 cleared
 * - 남은 튕김이 없는데 벽에 닿으면 vanished (N번 튕긴 뒤 다음 벽에서 사라짐)
 * stopOnEvent가 true면 첫 이벤트에서 멈춘다 (미리보기용).
 */
export const moveBy = (
  flight: Flight,
  world: World,
  distance: number,
  stopOnEvent = false,
): { flight: Flight; events: FlightEvent[] } => {
  const events: FlightEvent[] = [];
  if (flight.status !== 'flying') return { flight, events };

  let { pos, dir, bounces } = flight;
  let status: FlightStatus = 'flying';
  let remaining = distance;
  const egg = world.stage.egg;

  for (let i = 0; i < MAX_HITS_PER_MOVE && remaining > 0; i++) {
    const wall = earliestWallHit(world, pos, dir, remaining);
    const eggHit = raycastCircle(pos, dir, remaining, egg, HEN_RADIUS + EGG_RADIUS);

    if (eggHit && (!wall || eggHit.t <= wall.t)) {
      pos = add(pos, scale(dir, eggHit.t));
      status = 'cleared';
      events.push({ kind: 'cleared', point: pos });
      break;
    }

    if (!wall) {
      pos = add(pos, scale(dir, remaining));
      break;
    }

    pos = add(add(pos, scale(dir, wall.t)), scale(wall.normal, SKIN));
    remaining -= wall.t;

    if (bounces >= flight.bounceLimit) {
      status = 'vanished';
      events.push({ kind: 'vanished', point: pos });
      break;
    }

    dir = normalize(reflect(dir, wall.normal));
    bounces += 1;
    events.push({ kind: 'bounce', point: pos, index: bounces });
    if (stopOnEvent) break;
  }

  return { flight: { ...flight, pos, dir, bounces, status }, events };
};

/** 고정 시간 간격 1스텝: 현재 속도로 이동한 뒤 감속한다. */
export const step = (
  flight: Flight,
  world: World,
  params: FlightParams = DEFAULT_PARAMS,
  dt: number = FIXED_DT,
): { flight: Flight; events: FlightEvent[] } => {
  const moved = moveBy(flight, world, flight.speed * dt);
  const speed = Math.max(params.minSpeed, flight.speed * Math.exp(-params.decay * dt));
  return { flight: { ...moved.flight, speed }, events: moved.events };
};

export interface PreviewPath {
  /** 시작점, 각 튕김 지점, 끝점 순서의 꺾은선 */
  readonly points: Vec2[];
  readonly end: 'cleared' | 'vanished' | 'tail';
}

/** 미리보기에서 보여줄 튕김 수 (GDD 3.1) */
export const PREVIEW_BOUNCES = 3;
/** 마지막으로 보여준 튕김 뒤에 흐리게 이어지는 꼬리 길이 */
export const PREVIEW_TAIL = 160;
const FAR = 100_000;

/**
 * 조준 점선 미리보기 경로. 실제 비행과 같은 moveBy()로 계산한다.
 * 튕김 3번까지 보여주고, 그 뒤는 짧은 꼬리만 그린다.
 * 그 전에 알에 닿거나 사라지면 거기서 끝난다.
 */
export const previewPath = (
  world: World,
  origin: Vec2,
  direction: Vec2,
  bounceLimit: number,
): PreviewPath => {
  let flight = createFlight(origin, direction, bounceLimit);
  const points: Vec2[] = [origin];

  for (let shown = 0; shown <= PREVIEW_BOUNCES; ) {
    const isTail = shown === PREVIEW_BOUNCES;
    const res = moveBy(flight, world, isTail ? PREVIEW_TAIL : FAR, true);
    flight = res.flight;
    const ev = res.events[0];
    if (!ev) {
      points.push(flight.pos);
      return { points, end: 'tail' };
    }
    points.push(ev.point);
    if (ev.kind !== 'bounce') return { points, end: ev.kind };
    shown += 1;
  }
  return { points, end: 'tail' };
};

/** 발사 원점에서 각도(라디안, 0 = 오른쪽, 시계 방향은 화면 아래)로 방향 벡터 */
export const dirFromAngle = (rad: number): Vec2 => vec(Math.cos(rad), Math.sin(rad));
