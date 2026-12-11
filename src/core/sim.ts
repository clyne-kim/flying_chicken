import { raycastCapsule, raycastCircle, type RayHit } from './geometry';
import {
  CORN_RADIUS,
  EGG_RADIUS,
  FLOWER_RADIUS,
  FOX_RADIUS,
  HEN_RADIUS,
  PORTAL_RADIUS,
  SNOW_RADIUS,
  type SmoothArc,
  type SurfaceKind,
  type World,
} from './stage';
import { add, dot, length, normalize, reflect, scale, sub, vec, type Vec2 } from './vector';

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
  minSpeed: 1000,
};

/** 고정 시간 간격 (s) */
export const FIXED_DT = 1 / 120;

/** 벽에서 살짝 떨어뜨려 같은 면에 다시 걸리지 않게 하는 거리 */
const SKIN = 0.01;
/** 한 번의 이동에서 처리할 최대 충돌 수 (무한 루프 방지) */
const MAX_HITS_PER_MOVE = 48;
/**
 * 트램펄린 튕김은 N을 쓰지 않는다 (GDD 4.2.2). 트램펄린끼리 무한히 오가지 않도록
 * 한 발사에서 이 횟수를 넘긴 트램펄린 튕김은 일반 튕김처럼 N을 쓴다.
 */
export const MAX_FREE_BOUNCES = 24;
/** 우물 사이를 튕김 없이 반복하면 N이 줄지 않아 비행이 끝나지 않는다. 한 발사에서 이 횟수를 넘겨 우물에 들어가면 사라진다 (GDD 4.2.2) */
export const MAX_PORTAL_PASSES = 12;

export type FlightStatus = 'flying' | 'cleared' | 'vanished';
export type VanishCause = 'limit' | 'straw' | 'fox' | 'portal';

export interface Flight {
  readonly pos: Vec2;
  readonly dir: Vec2;
  readonly speed: number;
  /** 지금까지 튕긴 횟수 (N을 쓴 튕김만. 트램펄린 튕김은 제외) */
  readonly bounces: number;
  /** N을 쓰지 않은 트램펄린 튕김 횟수 */
  readonly freeBounces: number;
  /** 이번 발사에서 우물을 지난 횟수 */
  readonly portalPasses: number;
  /** 이번 발사의 튕김 한도 (옥수수를 먹으면 +1) */
  readonly bounceLimit: number;
  readonly status: FlightStatus;
  /**
   * 이번 비행에서 부순 울타리. 튕기는 순간 부서져 같은 비행 안에서는 통과할 수 있고,
   * 비행이 끝나면 복원된다 (GDD 4.2.1-2). 발사는 항상 온전한 지형에서 시작한다.
   */
  readonly brokenBlocks: readonly number[];
  /** 이번 발사에서 먹은 옥수수 인덱스 */
  readonly cornsTaken: readonly number[];
  /** 눈옷을 입고 있는지. 여우 · 지푸라기를 한 번 막아 주고 벗겨진다 (GDD 4.2.2) */
  readonly coated: boolean;
  /** 이번 발사에서 지나간 눈더미 인덱스 */
  readonly snowsTaken: readonly number[];
  /** 이번 발사에서 눈사람이 된 여우 인덱스. 비행이 끝날 때까지 닿아도 아무 일 없다 */
  readonly snowmen: readonly number[];
  /** 덩굴 문이 모두 열려 있는지. 꽃 스위치를 지날 때마다 뒤집힌다 (발사는 항상 닫힌 채 시작) */
  readonly vinesOpen: boolean;
  /** 지금 닿아 있는 꽃 스위치 인덱스. 완전히 벗어나야 다시 반응한다 */
  readonly flowersTouching: readonly number[];
}

export type FlightEvent =
  | {
      readonly kind: 'bounce';
      readonly point: Vec2;
      /** 이 튕김 뒤의 누적 튕김 수 (N을 쓴 튕김만) */
      readonly index: number;
      readonly surface: SurfaceKind;
      /** N을 쓰지 않은 튕김 (트램펄린) */
      readonly free: boolean;
      /** 부딪힌 면의 법선 (연출용: 찌그러지는 방향, 깃털 방향) */
      readonly normal: Vec2;
    }
  | { readonly kind: 'break'; readonly point: Vec2; readonly block: number }
  | { readonly kind: 'portal'; readonly from: Vec2; readonly to: Vec2 }
  | { readonly kind: 'corn'; readonly point: Vec2; readonly index: number }
  | { readonly kind: 'snow'; readonly point: Vec2; readonly index: number }
  /** 꽃 스위치를 지났다. 덩굴 문이 열리거나 닫힌다 (open은 바뀐 뒤 상태) */
  | { readonly kind: 'flower'; readonly point: Vec2; readonly index: number; readonly open: boolean }
  /** 눈옷이 여우를 눈사람으로 만들었다 */
  | { readonly kind: 'snowman'; readonly point: Vec2; readonly index: number }
  /** 눈옷이 지푸라기를 막았다 (바로 이어서 bounce가 온다) */
  | { readonly kind: 'shield'; readonly point: Vec2 }
  | { readonly kind: 'cleared'; readonly point: Vec2 }
  | { readonly kind: 'vanished'; readonly point: Vec2; readonly cause: VanishCause };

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
  freeBounces: 0,
  portalPasses: 0,
  bounceLimit,
  status: 'flying',
  brokenBlocks: [],
  cornsTaken: [],
  coated: false,
  snowsTaken: [],
  snowmen: [],
  vinesOpen: false,
  flowersTouching: [],
});

type Contact =
  | { readonly type: 'egg'; readonly hit: RayHit }
  | {
      readonly type: 'wall';
      readonly hit: RayHit;
      readonly kind: SurfaceKind;
      readonly block: number;
      readonly smooth?: SmoothArc;
    }
  | { readonly type: 'portal'; readonly hit: RayHit; readonly exit: Vec2 }
  | { readonly type: 'corn'; readonly hit: RayHit; readonly index: number }
  | { readonly type: 'fox'; readonly hit: RayHit; readonly index: number }
  | { readonly type: 'snow'; readonly hit: RayHit; readonly index: number }
  | { readonly type: 'flower'; readonly hit: RayHit; readonly index: number };

/** 같은 거리면 알 > 여우 > 벽 > 포탈 > 옥수수 > 눈더미 > 꽃 순서로 처리 (플레이어에게 유리한 쪽 우선) */
const PRIORITY: Record<Contact['type'], number> = { egg: 0, fox: 1, wall: 2, portal: 3, corn: 4, snow: 5, flower: 6 };

/** 이번 비행에서 이 선분을 통과할 수 있는가 (부서진 울타리, 열린 덩굴 문) */
const isOpenSegment = (seg: { readonly kind: SurfaceKind; readonly block: number }, flight: Pick<Flight, 'brokenBlocks' | 'vinesOpen'>): boolean =>
  (seg.block >= 0 && flight.brokenBlocks.includes(seg.block)) || (seg.kind === 'vine' && flight.vinesOpen);

/** 엄마닭 중심이 꽃 중심에서 이 거리 안이면 꽃에 닿은 것 */
const FLOWER_REACH = HEN_RADIUS + FLOWER_RADIUS;

const earliestContact = (
  world: World,
  flight: Pick<Flight, 'brokenBlocks' | 'cornsTaken' | 'coated' | 'snowsTaken' | 'snowmen' | 'vinesOpen' | 'flowersTouching'>,
  pos: Vec2,
  dir: Vec2,
  maxDist: number,
): Contact | null => {
  let best: Contact | null = null;
  const consider = (c: Contact) => {
    if (!best || c.hit.t < best.hit.t || (c.hit.t === best.hit.t && PRIORITY[c.type] < PRIORITY[best.type])) {
      best = c;
    }
  };
  const { stage } = world;

  const eggHit = raycastCircle(pos, dir, maxDist, stage.egg, HEN_RADIUS + EGG_RADIUS);
  if (eggHit) consider({ type: 'egg', hit: eggHit });

  for (const seg of world.segments) {
    if (isOpenSegment(seg, flight)) continue;
    const hit = raycastCapsule(pos, dir, maxDist, seg, HEN_RADIUS);
    if (hit) consider({ type: 'wall', hit, kind: seg.kind, block: seg.block, smooth: seg.smooth });
  }

  for (const p of stage.portals) {
    for (const [entry, exit] of [
      [p.a, p.b],
      [p.b, p.a],
    ] as const) {
      const hit = raycastCircle(pos, dir, maxDist, entry, PORTAL_RADIUS);
      // 이미 포탈 안에서 출발한 경우(t = 0)는 무시
      if (hit && hit.t > 0) consider({ type: 'portal', hit, exit });
    }
  }

  stage.corns.forEach((c, index) => {
    if (flight.cornsTaken.includes(index)) return;
    const hit = raycastCircle(pos, dir, maxDist, c, HEN_RADIUS + CORN_RADIUS);
    if (hit) consider({ type: 'corn', hit, index });
  });

  stage.foxes.forEach((f, index) => {
    if (flight.snowmen.includes(index)) return;
    const hit = raycastCircle(pos, dir, maxDist, f, HEN_RADIUS + FOX_RADIUS);
    if (hit) consider({ type: 'fox', hit, index });
  });

  // 눈옷을 입은 동안에는 다른 눈더미를 건드리지 않는다 (남겨 두었다가 다시 입을 수 있다)
  if (!flight.coated) {
    stage.snows.forEach((s, index) => {
      if (flight.snowsTaken.includes(index)) return;
      const hit = raycastCircle(pos, dir, maxDist, s, HEN_RADIUS + SNOW_RADIUS);
      if (hit) consider({ type: 'snow', hit, index });
    });
  }

  stage.flowers.forEach((f, index) => {
    if (flight.flowersTouching.includes(index)) return;
    const hit = raycastCircle(pos, dir, maxDist, f, FLOWER_REACH);
    if (hit) consider({ type: 'flower', hit, index });
  });

  return best;
};

/** 곡면 선분의 법선과 실제 원의 법선이 이보다 많이 다르면 (모서리에 닿은 경우) 매끄럽게 하지 않는다 */
const SMOOTH_MIN_DOT = Math.cos((10 * Math.PI) / 180);

/**
 * 튕김 방향. 곡면(원호를 짧은 선분으로 근사)에 닿으면 선분 법선 대신
 * 엄마닭 중심에서 잰 실제 원의 법선으로 반사해 둥근 면처럼 튕기게 한다.
 * 반사 방향이 다시 면 안쪽을 향하면 (아주 비스듬히 스친 경우) 선분 법선을 쓴다.
 */
const bounceDir = (dir: Vec2, hit: RayHit, henCenter: Vec2, smooth: SmoothArc | undefined): Vec2 => {
  const flat = normalize(reflect(dir, hit.normal));
  if (!smooth) return flat;
  const radial = smooth.concave ? sub(smooth.center, henCenter) : sub(henCenter, smooth.center);
  const n = normalize(radial);
  if (dot(n, hit.normal) < SMOOTH_MIN_DOT) return flat;
  const round = normalize(reflect(dir, n));
  return dot(round, hit.normal) > 0.02 ? round : flat;
};

/**
 * 비행을 궤적을 따라 distance만큼 진행시킨다.
 * - 알에 닿으면 cleared
 * - 남은 튕김이 없는데 벽에 닿으면 vanished (N번 튕긴 뒤 다음 벽에서 사라짐)
 * - 지푸라기 벽이나 여우에 닿으면 vanished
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

  let { pos, dir, bounces, freeBounces, portalPasses, bounceLimit, brokenBlocks, cornsTaken, coated, snowsTaken, snowmen, vinesOpen, flowersTouching } = flight;
  let status: FlightStatus = 'flying';
  let remaining = distance;

  for (let i = 0; i < MAX_HITS_PER_MOVE && remaining > 0; i++) {
    // 벗어난 꽃은 다시 반응한다. 직선으로는 벗어난 원에 다시 들어갈 수 없으므로 반복 시작점에서만 보면 된다
    if (flowersTouching.length > 0) {
      flowersTouching = flowersTouching.filter((f) => length(sub(pos, world.stage.flowers[f]!)) <= FLOWER_REACH + SKIN);
    }
    const contact = earliestContact(world, { brokenBlocks, cornsTaken, coated, snowsTaken, snowmen, vinesOpen, flowersTouching }, pos, dir, remaining);

    if (!contact) {
      pos = add(pos, scale(dir, remaining));
      break;
    }

    const { hit } = contact;
    remaining -= hit.t;

    if (contact.type === 'egg') {
      pos = add(pos, scale(dir, hit.t));
      status = 'cleared';
      events.push({ kind: 'cleared', point: pos });
      break;
    }

    if (contact.type === 'snow') {
      pos = add(pos, scale(dir, hit.t));
      coated = true;
      snowsTaken = [...snowsTaken, contact.index];
      events.push({ kind: 'snow', point: pos, index: contact.index });
      if (stopOnEvent) break;
      continue;
    }

    if (contact.type === 'flower') {
      pos = add(pos, scale(dir, hit.t));
      vinesOpen = !vinesOpen;
      flowersTouching = [...flowersTouching, contact.index];
      events.push({ kind: 'flower', point: pos, index: contact.index, open: vinesOpen });
      if (stopOnEvent) break;
      continue;
    }

    if (contact.type === 'fox') {
      pos = add(pos, scale(dir, hit.t));
      if (coated) {
        coated = false;
        snowmen = [...snowmen, contact.index];
        events.push({ kind: 'snowman', point: pos, index: contact.index });
        if (stopOnEvent) break;
        continue;
      }
      status = 'vanished';
      events.push({ kind: 'vanished', point: pos, cause: 'fox' });
      break;
    }

    if (contact.type === 'corn') {
      pos = add(pos, scale(dir, hit.t));
      cornsTaken = [...cornsTaken, contact.index];
      bounceLimit += 1;
      events.push({ kind: 'corn', point: pos, index: contact.index });
      if (stopOnEvent) break;
      continue;
    }

    if (contact.type === 'portal') {
      const from = add(pos, scale(dir, hit.t));
      if (portalPasses >= MAX_PORTAL_PASSES) {
        pos = from;
        status = 'vanished';
        events.push({ kind: 'vanished', point: pos, cause: 'portal' });
        break;
      }
      portalPasses += 1;
      // 출구 포탈의 트리거 원 바로 바깥에서 같은 방향으로 나온다.
      // 출구가 벽 가까이 있으면 순간이동한 자리가 벽과 겹쳐 벽을 뚫고 나가므로,
      // 출구 중심에서 그 자리까지 벽을 검사해 벽 앞에 멈춘다 (다음 반복에서 그 벽에 튕긴다).
      const exitDist = PORTAL_RADIUS + SKIN;
      let wallT = exitDist;
      let wallNormal: Vec2 | null = null;
      for (const seg of world.segments) {
        if (isOpenSegment(seg, { brokenBlocks, vinesOpen })) continue;
        const w = raycastCapsule(contact.exit, dir, exitDist, seg, HEN_RADIUS);
        if (w && w.t < wallT) {
          wallT = w.t;
          wallNormal = w.normal;
        }
      }
      pos = add(contact.exit, scale(dir, wallT));
      if (wallNormal) pos = add(pos, scale(wallNormal, SKIN));
      events.push({ kind: 'portal', from, to: pos });
      if (stopOnEvent) break;
      continue;
    }

    // 벽
    const contactCenter = add(pos, scale(dir, hit.t));
    pos = add(contactCenter, scale(hit.normal, SKIN));

    if (contact.kind === 'straw' && !coated) {
      status = 'vanished';
      events.push({ kind: 'vanished', point: pos, cause: 'straw' });
      break;
    }

    const free = contact.kind === 'trampoline' && freeBounces < MAX_FREE_BOUNCES;
    if (!free && bounces >= bounceLimit) {
      status = 'vanished';
      events.push({ kind: 'vanished', point: pos, cause: 'limit' });
      break;
    }

    // 눈옷이 지푸라기를 막으면 일반 벽처럼 튕긴다 (N을 쓴다)
    if (contact.kind === 'straw') {
      coated = false;
      events.push({ kind: 'shield', point: pos });
    }

    dir = bounceDir(dir, hit, contactCenter, contact.smooth);
    if (free) freeBounces += 1;
    else bounces += 1;
    events.push({ kind: 'bounce', point: pos, index: bounces, surface: contact.kind, free, normal: hit.normal });
    if (contact.kind === 'fence' && !brokenBlocks.includes(contact.block)) {
      brokenBlocks = [...brokenBlocks, contact.block];
      events.push({ kind: 'break', point: pos, block: contact.block });
    }
    if (stopOnEvent) break;
  }

  return {
    flight: { ...flight, pos, dir, bounces, freeBounces, portalPasses, bounceLimit, status, brokenBlocks, cornsTaken, coated, snowsTaken, snowmen, vinesOpen, flowersTouching },
    events,
  };
};

/** 고정 시간 간격 1스텝: 현재 속도로 이동한 뒤 감속한다. 트램펄린에 튕기면 발사 속도로 회복. */
export const step = (
  flight: Flight,
  world: World,
  params: FlightParams = DEFAULT_PARAMS,
  dt: number = FIXED_DT,
): { flight: Flight; events: FlightEvent[] } => {
  const moved = moveBy(flight, world, flight.speed * dt);
  const boosted = moved.events.some((e) => e.kind === 'bounce' && e.surface === 'trampoline');
  const decayed = Math.max(params.minSpeed, flight.speed * Math.exp(-params.decay * dt));
  return { flight: { ...moved.flight, speed: boosted ? params.launchSpeed : decayed }, events: moved.events };
};

export interface PreviewPath {
  /** 이어진 꺾은선 구간들. 포탈을 지나면 새 구간이 시작된다 */
  readonly legs: Vec2[][];
  /** N을 쓰는 튕김 지점 (최대 previewBounces개) */
  readonly bounces: Vec2[];
  /** 트램펄린 튕김 지점 (N을 쓰지 않음, 번호 없이 표시) */
  readonly freeBounces: Vec2[];
  readonly end: 'cleared' | 'vanished' | 'tail';
  readonly endPoint: Vec2;
}

/** 미리보기에서 보여줄 튕김 수의 최댓값 (GDD 3.1, 7.3) */
export const PREVIEW_BOUNCES = 3;

/**
 * 스테이지 구간별 점선 미리보기 튕김 수 (GDD 5.2).
 * 1~10: 3번, 11~20: 2번, 21~: 1번. 뒤로 갈수록 경로를 직접 예측하게 한다.
 */
export const PREVIEW_STEPS: readonly { readonly fromStage: number; readonly bounces: number }[] = [
  { fromStage: 1, bounces: 3 },
  { fromStage: 11, bounces: 2 },
  { fromStage: 21, bounces: 1 },
];

export const previewBouncesFor = (stageId: number): number => {
  let n = PREVIEW_STEPS[0]!.bounces;
  for (const s of PREVIEW_STEPS) if (stageId >= s.fromStage) n = s.bounces;
  return n;
};

/** 미리보기 튕김 수가 줄어드는 첫 스테이지면 줄어든 값, 아니면 null (안내 카드용) */
export const previewDropAt = (stageId: number): number | null => {
  const i = PREVIEW_STEPS.findIndex((s) => s.fromStage === stageId);
  return i > 0 ? PREVIEW_STEPS[i]!.bounces : null;
};
/** 마지막으로 보여준 튕김 뒤에 흐리게 이어지는 꼬리 길이 */
export const PREVIEW_TAIL = 160;
const FAR = 100_000;
/** 경로보기 아이템으로 끝까지 그릴 때도 충분하게: 튕김 7 + 옥수수 + 트램펄린 24 + 포탈 12 · 울타리 · 꽃 */
const MAX_PREVIEW_EVENTS = 96;

/**
 * 조준 점선 미리보기 경로. 실제 비행과 같은 moveBy()로 계산한다.
 * N을 쓰는 튕김 previewBounces번까지 보여주고 (트램펄린 튕김은 세지 않음), 그 뒤는 짧은 꼬리만 그린다.
 * previewBounces가 Infinity면 알에 닿거나 사라질 때까지 끝까지 그린다 (경로보기 아이템, GDD 4.3.1).
 * 그 전에 알에 닿거나 사라지면 거기서 끝난다.
 * 고정 기믹(트램펄린, 지푸라기, 울타리, 포탈, 옥수수, 여우, 눈더미, 꽃 스위치 · 덩굴 문)은 모두 반영된다 (GDD 4.2.1-1).
 */
export const previewPath = (
  world: World,
  origin: Vec2,
  direction: Vec2,
  bounceLimit: number,
  previewBounces: number = PREVIEW_BOUNCES,
): PreviewPath => {
  let flight = createFlight(origin, direction, bounceLimit, DEFAULT_PARAMS);
  const legs: Vec2[][] = [[origin]];
  const bounces: Vec2[] = [];
  const freeBounces: Vec2[] = [];
  const leg = () => legs[legs.length - 1]!;

  for (let n = 0; n < MAX_PREVIEW_EVENTS; n++) {
    const isTail = bounces.length >= previewBounces;
    const res = moveBy(flight, world, isTail ? PREVIEW_TAIL : FAR, true);
    flight = res.flight;
    if (res.events.length === 0) {
      leg().push(flight.pos);
      return { legs, bounces, freeBounces, end: 'tail', endPoint: flight.pos };
    }
    for (const ev of res.events) {
      switch (ev.kind) {
        case 'bounce':
          leg().push(ev.point);
          (ev.free ? freeBounces : bounces).push(ev.point);
          break;
        case 'portal':
          leg().push(ev.from);
          legs.push([ev.to]);
          break;
        case 'corn':
        case 'snow':
        case 'snowman':
        case 'flower':
          leg().push(ev.point);
          break;
        case 'cleared':
        case 'vanished':
          leg().push(ev.point);
          return { legs, bounces, freeBounces, end: ev.kind, endPoint: ev.point };
        case 'break':
        case 'shield':
          break;
      }
    }
    if (isTail) return { legs, bounces, freeBounces, end: 'tail', endPoint: flight.pos };
  }
  return { legs, bounces, freeBounces, end: 'tail', endPoint: flight.pos };
};

/** 각도(라디안, 0 = 오른쪽, 양수 = 화면 아래쪽 회전)로 방향 벡터 */
export const dirFromAngle = (rad: number): Vec2 => vec(Math.cos(rad), Math.sin(rad));

/**
 * 별점 튕김 수 (GDD 4.4): N을 쓴 튕김 수 − 먹은 옥수수 수.
 * 트램펄린 튕김은 N을 쓰지 않으므로 세지 않는다. 0보다 작아지지 않는다.
 */
export const starBounces = (flight: Pick<Flight, 'bounces' | 'cornsTaken'>): number =>
  Math.max(0, flight.bounces - flight.cornsTaken.length);
