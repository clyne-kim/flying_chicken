import Phaser from 'phaser';
import { COLORS } from '../config';
import { nextMirrored } from '../core/heading';
import { CORN_RADIUS, EGG_RADIUS, FLOWER_RADIUS, FOX_RADIUS, HEN_RADIUS, PORTAL_RADIUS, SNOW_RADIUS, curveOutline, type Curve, type GimmickId } from '../core/stage';
import { palette } from '../theme';

/**
 * 캐릭터 · 기믹 그림 (플랫 벡터, GDD 8.1~8.3). 인게임과 메뉴 화면이 함께 쓴다.
 * 색은 테마와 무관 (캐릭터 외곽선은 항상 다크 브라운).
 */

const V = (x: number, y: number) => new Phaser.Math.Vector2(x, y);

export interface HenFigure {
  readonly root: Phaser.GameObjects.Container;
  /** 볏 · 볼 · 부리 · 눈을 (x, y) 방향으로 돌린다. 왼쪽을 볼 때는 거울 반전 */
  readonly look: (x: number, y: number) => void;
  /** 처음 모습 (오른쪽 보기) */
  readonly resetLook: () => void;
}

/** 엄마닭 몸통 · 병아리의 외곽선 굵기 (확대하기 전 값) */
export const HEN_LINE = 5;
export const CHICK_LINE = 4;
/** 병아리 컨테이너 중심에서 껍데기 바닥까지 (확대하기 전 값) */
export const CHICK_BOTTOM = 34;

/** outline을 주면 몸통 · 볏 · 부리의 외곽선을 모두 그 굵기로 그린다 */
export const createHen = (scene: Phaser.Scene, x = 0, y = 0, outline?: number): HenFigure => {
  const a = scene.add;
  const comb = [
    a.circle(-11, -36, 10, 0xe8463b).setStrokeStyle(outline ?? 4, COLORS.ink),
    a.circle(2, -40, 11, 0xe8463b).setStrokeStyle(outline ?? 4, COLORS.ink),
    a.circle(14, -34, 9, 0xe8463b).setStrokeStyle(outline ?? 4, COLORS.ink),
  ];
  const body = a.circle(0, 0, HEN_RADIUS, 0xffffff).setStrokeStyle(outline ?? HEN_LINE, COLORS.ink);
  const cheek = a.circle(8, 8, 6, 0xffc2b0);
  const beak = a.triangle(HEN_RADIUS + 6, 0, 0, -9, 16, 0, 0, 9, COLORS.accent).setStrokeStyle(outline ?? 3, COLORS.ink);
  const eye = a.circle(16, -10, 5, COLORS.ink);
  // 볏은 몸통 뒤, 얼굴은 몸통 앞이라 두 묶음을 같이 돌린다
  const back = a.container(0, 0, comb);
  const face = a.container(0, 0, [cheek, beak, eye]);
  let mirrored = false;
  const turn = (rotation: number): void => {
    for (const part of [back, face]) part.setRotation(rotation).setScale(1, mirrored ? -1 : 1);
  };
  const look = (dx: number, dy: number): void => {
    mirrored = nextMirrored(mirrored, dx, dy);
    turn(Math.atan2(dy, dx));
  };
  const resetLook = (): void => {
    mirrored = false;
    turn(0);
  };
  return { root: a.container(x, y, [back, body, face]), look, resetLook };
};

export const createEgg = (scene: Phaser.Scene, x = 0, y = 0): Phaser.GameObjects.Container => {
  const nest = scene.add.ellipse(0, 26, 92, 30, 0xc08a4e).setStrokeStyle(4, COLORS.ink);
  const egg = scene.add.ellipse(0, -2, EGG_RADIUS * 1.6, EGG_RADIUS * 2.1, 0xfffdf7).setStrokeStyle(5, COLORS.ink);
  const s1 = scene.add.circle(-7, -6, 3, 0xe9d7b8);
  const s2 = scene.add.circle(6, 8, 4, 0xe9d7b8);
  return scene.add.container(x, y, [nest, egg, s1, s2]);
};

/** 부화한 병아리 (깨진 껍데기 포함) */
export const createChick = (scene: Phaser.Scene, x = 0, y = 0): Phaser.GameObjects.Container => {
  const a = scene.add;
  const tuft = a.graphics();
  tuft.lineStyle(CHICK_LINE, COLORS.ink).strokePoints([V(-6, -46), V(-2, -54), V(2, -46)]);
  const head = a.circle(0, -22, 24, 0xffd84d).setStrokeStyle(CHICK_LINE, COLORS.ink);
  const eyeL = a.circle(-8, -25, 3.5, COLORS.ink);
  const eyeR = a.circle(8, -25, 3.5, COLORS.ink);
  const beak = a.triangle(0, -14, -5, -2, 5, -2, 0, 6, COLORS.accent).setStrokeStyle(2.5, COLORS.ink);
  const shell = a.graphics();
  const pts = [V(-34, 0), V(-24, -10), V(-14, 2), V(-4, -10), V(6, 2), V(16, -10), V(26, 2), V(34, -6), V(34, 18), V(18, CHICK_BOTTOM), V(-18, CHICK_BOTTOM), V(-34, 18)];
  shell.fillStyle(0xfffdf7).fillPoints(pts, true);
  shell.lineStyle(CHICK_LINE, COLORS.ink).strokePoints(pts, true);
  return a.container(x, y, [tuft, head, eyeL, eyeR, beak, shell]);
};

/** 우물 소용돌이가 한 바퀴 도는 시간 (ms) */
const WELL_SPIN_MS = 4000;

/** 우물 쌍의 물 색. 한 판의 첫 쌍은 청록, 둘째 쌍은 보라 */
export const portalColor = (pair: number): number => (pair % 2 === 0 ? COLORS.portal : COLORS.portalB);

/**
 * 포탈: 위에서 본 마법 우물. 돌 테두리 바깥 지름은 판정 반지름(PORTAL_RADIUS)보다 조금 크다.
 * 짝(pair)마다 색과 물 무늬를 달리한다: 첫 쌍은 도는 소용돌이, 둘째 쌍은 퍼지는 동심원 (색약 배려).
 */
export const createPortal = (scene: Phaser.Scene, x: number, y: number, pair = 0): Phaser.GameObjects.Container => {
  const rim = PORTAL_RADIUS + 7;
  const waterR = 29;
  const stones = scene.add.graphics();
  stones.fillStyle(0xbdb6aa).fillCircle(0, 0, rim);
  stones.lineStyle(4, COLORS.ink).strokeCircle(0, 0, rim);
  const step = Math.PI / 4;
  for (let i = 0; i < 8; i++) {
    const t = i * step + 0.2;
    // 한 칸 걸러 밝은 돌
    if (i % 2 === 0) stones.fillStyle(0xd8d2c7).slice(0, 0, rim - 2, t, t + step, false).fillPath();
    stones.lineStyle(3, COLORS.ink).lineBetween(Math.cos(t) * waterR, Math.sin(t) * waterR, Math.cos(t) * (rim - 1), Math.sin(t) * (rim - 1));
  }
  stones.fillStyle(portalColor(pair)).fillCircle(0, 0, waterR);
  stones.lineStyle(4, COLORS.ink).strokeCircle(0, 0, waterR);

  if (pair % 2 === 1) {
    const rings = scene.add.graphics();
    rings.lineStyle(4, 0xffffff).strokeCircle(0, 0, 10).strokeCircle(0, 0, 20);
    const pulse = scene.tweens.add({ targets: rings, scale: 1.15, duration: WELL_SPIN_MS / 4, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    rings.once(Phaser.GameObjects.Events.DESTROY, () => pulse.remove());
    return scene.add.container(x, y, [stones, rings]);
  }

  const swirl = scene.add.graphics();
  swirl.lineStyle(4, 0xffffff);
  for (const offset of [0, Math.PI]) {
    const points = Array.from({ length: 25 }, (_, i) => {
      const k = i / 24;
      const t = offset + k * Math.PI * 1.6;
      const r = 4 + 17 * k;
      return V(Math.cos(t) * r, Math.sin(t) * r);
    });
    swirl.strokePoints(points, false);
  }
  const spin = scene.tweens.add({ targets: swirl, angle: -360, duration: WELL_SPIN_MS, repeat: -1 });
  swirl.once(Phaser.GameObjects.Events.DESTROY, () => spin.remove());
  return scene.add.container(x, y, [stones, swirl]);
};

/** 위가 뾰족한 속대 윤곽. 가운데(0,0)가 판정 원의 중심이다 */
const cobOutline = (): Phaser.Math.Vector2[] => {
  const half = (side: 1 | -1) => [
    new Phaser.Curves.CubicBezier(V(0, -25), V(side * 9, -25), V(side * 13, -12), V(side * 13, 0)),
    new Phaser.Curves.CubicBezier(V(side * 13, 0), V(side * 13, 13), V(side * 8, 20), V(0, 20)),
  ].flatMap((c) => c.getPoints(12));
  return [...half(1), ...half(-1).reverse()];
};

/** 껍질 한 장의 윤곽. 밑동에서 벌어져 속대를 감싼다 */
const huskOutline = (side: 1 | -1): Phaser.Math.Vector2[] =>
  [
    new Phaser.Curves.CubicBezier(V(0, 23), V(side * 14, 23), V(side * 21, 9), V(side * 18, -7)),
    new Phaser.Curves.CubicBezier(V(side * 18, -7), V(side * 9, -2), V(side * 4, 9), V(0, 23)),
  ].flatMap((c) => c.getPoints(12));

export const createCorn = (scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Container => {
  const g = scene.add.graphics();
  const cob = cobOutline();
  g.fillStyle(COLORS.corn).fillPoints(cob, true);

  // 알갱이 줄
  g.lineStyle(2, COLORS.cornShade);
  for (const gx of [-4.5, 4.5]) g.lineBetween(gx, -22, gx, 18);
  for (const [gy, w] of [[-16, 10], [-8, 12], [0, 13], [8, 11]] as const) {
    g.strokePoints([V(-w, gy), V(0, gy + 1.5), V(w, gy)], false);
  }
  g.lineStyle(4, COLORS.ink).strokePoints(cob, true);

  for (const [side, color] of [[-1, COLORS.husk], [1, COLORS.huskLight]] as const) {
    const husk = huskOutline(side);
    g.fillStyle(color).fillPoints(husk, true);
    g.lineStyle(4, COLORS.ink).strokePoints(husk, true);
  }
  return scene.add.container(x, y, [g]);
};

export const createFox = (scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Container => {
  const r = FOX_RADIUS;
  const ears = scene.add.graphics();
  for (const side of [-1, 1]) {
    const pts = [V(side * r * 0.95, -r * 0.15), V(side * r * 0.7, -r * 1.3), V(side * r * 0.15, -r * 0.6)];
    ears.fillStyle(COLORS.fox).fillPoints(pts, true);
    ears.lineStyle(4, COLORS.ink).strokePoints(pts, true);
  }
  const head = scene.add.circle(0, 0, r, COLORS.fox).setStrokeStyle(4, COLORS.ink);
  const muzzle = scene.add.ellipse(0, r * 0.45, r * 1.1, r * 0.7, 0xffffff).setStrokeStyle(3, COLORS.ink);
  const eyeL = scene.add.circle(-r * 0.38, -r * 0.1, 4, COLORS.ink);
  const eyeR = scene.add.circle(r * 0.38, -r * 0.1, 4, COLORS.ink);
  const nose = scene.add.ellipse(0, r * 0.3, 10, 7, COLORS.ink);
  return scene.add.container(x, y, [ears, head, muzzle, eyeL, eyeR, nose]);
};

/** 눈 색. 눈 덮인 바탕에서도 보이게 진한 외곽선과 빨간 목도리를 함께 쓴다 */
const SNOW = 0xffffff;
const SNOW_SHADE = 0xd9e6f5;
const SCARF = 0xd93a3a;

/** 울퉁불퉁한 덩어리의 외곽점. 원형 기둥과 헷갈리지 않게 혹을 크게 준다 */
const lumps = (rx: number, ry: number, bumps: number, depth: number, cy = 0): Phaser.Math.Vector2[] =>
  Array.from({ length: bumps * 6 }, (_, i) => {
    const t = (i / (bumps * 6)) * Math.PI * 2;
    const k = 1 - depth + depth * Math.abs(Math.sin((t * bumps) / 2));
    return V(Math.cos(t) * rx * k, cy + Math.sin(t) * ry * k);
  });

const fillLumps = (g: Phaser.GameObjects.Graphics, pts: Phaser.Math.Vector2[], color: number): void => {
  g.fillStyle(color).fillPoints(pts, true);
  g.lineStyle(4, COLORS.ink).strokePoints(pts, true);
};

const drawScarf = (g: Phaser.GameObjects.Graphics, y: number, w: number): void => {
  for (const [x, top, width, height] of [[w * 0.12, y + 6, 11, 20], [-w / 2, y, w, 11]] as const) {
    g.fillStyle(SCARF).fillRoundedRect(x, top, width, height, 5);
    g.lineStyle(3, COLORS.ink).strokeRoundedRect(x, top, width, height, 5);
  }
};

/** 눈더미: 바닥이 평평하고 위가 울퉁불퉁한 눈 무더기에 빨간 목도리가 둘려 있다 (구름처럼 보이지 않게) */
export const createSnowPile = (scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Container => {
  const r = SNOW_RADIUS;
  const base = r * 0.75;
  const dome = Array.from({ length: 31 }, (_, i) => {
    const t = Math.PI * (1 + i / 30);
    const k = 0.82 + 0.18 * Math.abs(Math.sin((i / 30) * Math.PI * 4));
    return V(Math.cos(t) * r * 1.35 * k, base + Math.sin(t) * r * 1.75 * k);
  });
  const g = scene.add.graphics();
  fillLumps(g, [V(-r * 1.35, base), ...dome.slice(1, -1), V(r * 1.35, base)], SNOW);
  g.fillStyle(SNOW_SHADE).fillEllipse(0, base - 8, r * 1.9, 9);
  drawScarf(g, -r * 0.2, r * 1.5);
  return scene.add.container(x, y, [g]);
};

/** 꽃 스위치: 줄기 위에 다섯 갈래 분홍 꽃잎(둥근 기둥과 헷갈리지 않게 물방울 모양)과 노란 꽃술 */
export const createFlower = (scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Container => {
  const r = FLOWER_RADIUS;
  const g = scene.add.graphics();
  g.lineStyle(5, COLORS.ink).lineBetween(0, r * 0.4, 0, r * 1.15);
  g.lineStyle(3, COLORS.vine).lineBetween(0, r * 0.4, 0, r * 1.15);
  const leaf = [V(0, r * 0.95), V(r * 0.55, r * 0.7), V(r * 0.25, r * 1.05)];
  g.fillStyle(COLORS.vine).fillPoints(leaf, true);
  g.lineStyle(3, COLORS.ink).strokePoints(leaf, true);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    // 물방울: 중심 쪽이 뾰족하고 바깥쪽이 넓다
    const pts = [V(dx * r * 0.1, dy * r * 0.1), V(dx * r * 0.55 - dy * r * 0.42, dy * r * 0.55 + dx * r * 0.42), V(dx * r * 0.98, dy * r * 0.98), V(dx * r * 0.55 + dy * r * 0.42, dy * r * 0.55 - dx * r * 0.42)];
    g.fillStyle(i % 2 === 0 ? COLORS.flower : mix(COLORS.flower, 0xffffff, 0.3)).fillPoints(pts, true);
    g.lineStyle(3, COLORS.ink).strokePoints(pts, true);
  }
  g.fillStyle(COLORS.corn).fillCircle(0, 0, r * 0.26);
  g.lineStyle(3, COLORS.ink).strokeCircle(0, 0, r * 0.26);
  return scene.add.container(x, y, [g]);
};

/** 엄마닭이 입는 눈옷: 몸 둘레의 눈 테두리 + 목도리. back은 몸통 뒤, front는 몸통 앞에 둔다 */
export const createSnowCoat = (scene: Phaser.Scene): { back: Phaser.GameObjects.Graphics; front: Phaser.GameObjects.Graphics } => {
  const back = scene.add.graphics();
  fillLumps(back, lumps(HEN_RADIUS + 18, HEN_RADIUS + 18, 9, 0.16), SNOW_SHADE);
  const front = scene.add.graphics();
  drawScarf(front, HEN_RADIUS * 0.45, HEN_RADIUS * 1.7);
  return { back, front };
};

/** 눈옷에 맞아 눈사람이 된 여우. 주황 귀를 남겨 여우였음을 알아보게 한다 */
export const createSnowman = (scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Container => {
  const r = FOX_RADIUS;
  const g = scene.add.graphics();
  for (const side of [-1, 1]) {
    const pts = [V(side * r * 0.75, -r * 0.65), V(side * r * 0.6, -r * 1.4), V(side * r * 0.12, -r * 0.95)];
    g.fillStyle(COLORS.fox).fillPoints(pts, true);
    g.lineStyle(4, COLORS.ink).strokePoints(pts, true);
  }
  fillLumps(g, lumps(r * 1.1, r * 0.8, 8, 0.1, r * 0.4), SNOW);
  fillLumps(g, lumps(r * 0.82, r * 0.72, 7, 0.1, -r * 0.45), SNOW);
  g.fillStyle(COLORS.ink).fillCircle(-r * 0.28, -r * 0.55, 4).fillCircle(r * 0.28, -r * 0.55, 4);
  g.fillStyle(COLORS.accent).fillTriangle(-4, -r * 0.4, 4, -r * 0.4, 0, -r * 0.18);
  drawScarf(g, -r * 0.1, r * 1.2);
  return scene.add.container(x, y, [g]);
};

export type WallKind = 'wall' | 'trampoline' | 'straw' | 'fence' | 'vine';

interface BlockRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** 두 색을 섞는다 (k = 0이면 a, 1이면 b) */
const mix = (a: number, b: number, k: number): number => {
  const ch = (shift: number): number => Math.round(((a >> shift) & 255) * (1 - k) + ((b >> shift) & 255) * k) << shift;
  return ch(16) | ch(8) | ch(0);
};

/** 0~1 고정 난수. 울타리는 다시 그리기 때문에 같은 자리는 늘 같은 무늬여야 한다 */
const noise = (a: number, b: number, c: number): number => {
  const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * 블록의 긴 방향(s)과 두께 방향(t)으로 그리는 도구. 가로 · 세로 블록이 같은 코드를 쓴다.
 * 무늬는 충돌 판정인 블록 사각형 밖으로 나가지 않는다
 */
const alongBlock = (g: Phaser.GameObjects.Graphics, b: BlockRect) => {
  const horizontal = b.w >= b.h;
  const at = (s: number, t: number): Phaser.Math.Vector2 => (horizontal ? V(b.x + s, b.y + t) : V(b.x + t, b.y + s));
  return {
    span: horizontal ? b.w : b.h,
    thick: horizontal ? b.h : b.w,
    at,
    rect: (s: number, t: number, len: number, th: number): void => {
      const p = at(s, t);
      g.fillRect(p.x, p.y, horizontal ? len : th, horizontal ? th : len);
    },
    line: (s1: number, t1: number, s2: number, t2: number): void => {
      const p = at(s1, t1);
      const q = at(s2, t2);
      g.lineBetween(p.x, p.y, q.x, q.y);
    },
  };
};

/** 벽돌 쌓기. 세로 블록도 벽돌은 가로로 눕혀 엇갈려 쌓는다. 색은 테마의 벽 색에서 만든다 */
const drawBricks = (g: Phaser.GameObjects.Graphics, b: BlockRect): void => {
  const base = palette().wall;
  const clay = mix(base, 0xb4492f, 0.4);
  g.fillStyle(mix(base, 0xf3e3c8, 0.45)).fillRoundedRect(b.x, b.y, b.w, b.h, 6); // 줄눈
  const rows = Math.max(1, Math.round(b.h / 20));
  const rowH = b.h / rows;
  const len = 46;
  for (let r = 0; r < rows; r++) {
    for (let k = 0, left = r % 2 === 0 ? 0 : -len / 2; left < b.w; k++, left += len) {
      const x0 = Math.max(left, 0) + 1.5;
      const x1 = Math.min(left + len, b.w) - 1.5;
      if (x1 - x0 < 4) continue;
      const x = b.x + x0;
      const y = b.y + r * rowH + 1.5;
      const w = x1 - x0;
      const h = rowH - 3;
      const n = noise(b.x + k, b.y + r, 1);
      const face = n < 0.5 ? mix(clay, 0x000000, (0.5 - n) * 0.3) : mix(clay, 0xffffff, (n - 0.5) * 0.2);
      g.fillStyle(face).fillRect(x, y, w, h);
      g.fillStyle(mix(face, 0xffffff, 0.28)).fillRect(x, y, w, 3); // 윗면 빛
      g.fillStyle(mix(face, 0x000000, 0.3)).fillRect(x, y + h - 3, w, 3); // 아랫면 그늘
      if (w > 20) {
        g.fillStyle(mix(face, 0x000000, 0.22));
        g.fillRect(x + 5 + noise(b.x + k, b.y + r, 2) * (w - 14), y + 5, 4, 3);
        g.fillRect(x + 5 + noise(b.x + k, b.y + r, 3) * (w - 14), y + h - 8, 3, 3);
      }
    }
  }
  g.lineStyle(3, mix(base, 0x000000, 0.4)).strokeRoundedRect(b.x, b.y, b.w, b.h, 6);
};

/** 트램펄린: 양쪽 파란 보호 패드 사이에 검은 매트와 은색 코일 스프링. 어느 쪽에서 맞아도 같은 모양 */
const drawTrampoline = (g: Phaser.GameObjects.Graphics, b: BlockRect): void => {
  const d = alongBlock(g, b);
  const blue = COLORS.trampoline;
  const pad = d.thick * 0.23;
  const gap = d.thick - pad * 2;
  g.fillStyle(mix(blue, 0x000000, 0.45)).fillRect(b.x, b.y, b.w, b.h);

  // 코일 스프링: 두 패드를 잇는 지그재그 (그림자 → 은색)
  const step = 28;
  const count = Math.max(1, Math.floor((d.span - 12) / step));
  const start = (d.span - count * step) / 2 + step / 2;
  for (let i = 0; i < count; i++) {
    const s = start + i * step;
    const pts: [number, number][] = [[s, pad], [s - 8, pad + gap * 0.25], [s + 8, pad + gap * 0.5], [s - 8, pad + gap * 0.75], [s, pad + gap]];
    for (const [width, color, shift] of [[5, 0x0b0f16, 1.5], [3, 0xdfe7f2, 0]] as const) {
      g.lineStyle(width, color);
      for (let k = 1; k < pts.length; k++) d.line(pts[k - 1]![0] + shift, pts[k - 1]![1], pts[k]![0] + shift, pts[k]![1]);
    }
  }

  // 보호 패드: 바깥은 밝게, 매트 쪽은 어둡게 해서 둥글게 부푼 느낌
  for (const [outer, dir] of [[0, 1], [d.thick, -1]] as const) {
    const band = (from: number, size: number, color: number): void => {
      g.fillStyle(color);
      d.rect(0, dir === 1 ? outer + from : outer - from - size, d.span, size);
    };
    band(0, pad, blue);
    band(pad * 0.2, pad * 0.3, mix(blue, 0xffffff, 0.45));
    band(pad * 0.72, pad * 0.28, mix(blue, 0x000000, 0.35));
  }
  // 패드 이음매
  g.lineStyle(3, mix(blue, 0x000000, 0.4));
  for (let s = 62; s < d.span - 30; s += 62) {
    d.line(s, 0, s, pad);
    d.line(s, d.thick - pad, s, d.thick);
  }
};

/** 지푸라기: 긴 방향으로 눕은 짚 가닥을 겹쳐 쌓고 노끈으로 묶은 짚단 */
const drawStraw = (g: Phaser.GameObjects.Graphics, b: BlockRect): void => {
  const d = alongBlock(g, b);
  const base = COLORS.straw;
  g.fillStyle(mix(base, 0x8a5a12, 0.3)).fillRect(b.x, b.y, b.w, b.h);

  const tones = [mix(base, 0x8a5a12, 0.6), base, mix(base, 0xffffff, 0.3), mix(base, 0xffffff, 0.65)];
  const lanes = Math.max(3, Math.round(d.thick / 7));
  const clamp = (t: number): number => Phaser.Math.Clamp(t, 3, d.thick - 3);
  tones.forEach((color, layer) => {
    g.lineStyle(layer === 3 ? 2 : 3, color);
    for (let lane = 0; lane < lanes; lane++) {
      for (let s = -noise(b.x + lane, b.y, layer) * 30, i = 0; s < d.span; i++, s += 38) {
        const n = noise(b.x + lane, b.y + i, layer + 4);
        const t = ((lane + noise(b.y + lane, b.x + i, layer + 9)) / lanes) * d.thick;
        const tilt = (n - 0.5) * 14;
        const from = Math.max(s, 2);
        const to = Math.min(s + 22 + n * 20, d.span - 2);
        if (to - from > 5) d.line(from, clamp(t - tilt / 2), to, clamp(t + tilt / 2));
      }
    }
  });

  // 노끈
  const ties = Math.max(1, Math.round(d.span / 130));
  for (let i = 1; i <= ties; i++) {
    const s = (d.span * i) / (ties + 1);
    g.fillStyle(0x7a3f1d);
    d.rect(s - 5, 0, 10, d.thick);
    g.fillStyle(0xc07a42);
    d.rect(s - 3, 0, 3, d.thick);
    g.lineStyle(2, 0x4d260f);
    for (let t = 5; t < d.thick - 4; t += 8) d.line(s - 5, t + 4, s + 5, t - 2);
  }
};

/** 나무 울타리: 틈을 두고 세운 판자. 판자마다 색 · 나뭇결 · 옹이가 다르고 가운데 가로대에 못을 박았다 */
const drawFence = (g: Phaser.GameObjects.Graphics, b: BlockRect): void => {
  const d = alongBlock(g, b);
  const base = mix(COLORS.fence, 0xffd9a0, 0.28);
  const dark = mix(base, 0x000000, 0.5);
  g.fillStyle(dark).fillRect(b.x, b.y, b.w, b.h);

  const planks = Math.max(1, Math.round(d.span / 28));
  const width = d.span / planks;
  for (let i = 0; i < planks; i++) {
    const s = i * width;
    const n = noise(b.x + i, b.y, 21);
    const wood = n < 0.5 ? mix(base, 0x000000, (0.5 - n) * 0.3) : mix(base, 0xffe0b0, (n - 0.5) * 0.6);
    g.fillStyle(wood);
    d.rect(s + 2, 0, width - 4, d.thick);
    g.fillStyle(mix(wood, 0xffffff, 0.3));
    d.rect(s + 2, 0, 3, d.thick);
    g.fillStyle(mix(wood, 0x000000, 0.28));
    d.rect(s + width - 5, 0, 3, d.thick);
    // 나뭇결 (두께 방향으로 흐르는 꺾인 선)
    g.lineStyle(2, mix(wood, 0x000000, 0.35));
    const gs = s + 8 + noise(b.x + i, b.y, 22) * (width - 18);
    const bend = (noise(b.x + i, b.y, 23) - 0.5) * 7;
    d.line(gs, 3, gs + bend, d.thick * 0.45);
    d.line(gs + bend, d.thick * 0.45, gs, d.thick - 3);
    // 옹이 또는 갈라진 틈 (깨지는 벽이라는 표시)
    if (noise(b.x + i, b.y, 24) > 0.65) {
      const k = d.at(s + width / 2, d.thick * (noise(b.x + i, b.y, 25) > 0.5 ? 0.22 : 0.78));
      g.fillStyle(dark).fillCircle(k.x, k.y, 3);
    }
  }
  // 못 (판자마다 하나, 두께 가운데라 양쪽에서 같은 모양)
  for (let i = 0; i < planks; i++) {
    const p = d.at((i + 0.5) * width, d.thick / 2);
    g.fillStyle(0x2f2a28).fillCircle(p.x, p.y, 3.5);
    g.fillStyle(0xd9d4cc).fillCircle(p.x - 1, p.y - 1, 1.5);
  }
};

/** 잎 한 장 (뿌리 (x0, y0)에서 뾰족한 끝 (x1, y1)까지, 폭 w). 가운데 잎맥이 있다 */
const drawLeaf = (g: Phaser.GameObjects.Graphics, x0: number, y0: number, x1: number, y1: number, w: number, color: number, alpha: number): void => {
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const nx = (-(y1 - y0) / len) * w;
  const ny = ((x1 - x0) / len) * w;
  const at = (f: number, k: number) => V(x0 + (x1 - x0) * f + nx * k, y0 + (y1 - y0) * f + ny * k);
  // 뿌리에서 좁게 시작해 가운데가 가장 넓고 끝이 뾰족한 잎
  const pts = [V(x0, y0), at(0.22, 0.62), at(0.5, 1), at(0.78, 0.6), V(x1, y1), at(0.78, -0.6), at(0.5, -1), at(0.22, -0.62)];
  void mx;
  void my;
  g.fillStyle(color, alpha).fillPoints(pts, true);
  g.lineStyle(1.5, mix(color, 0x000000, 0.6), alpha).strokePoints(pts, true);
  g.lineStyle(1, mix(color, 0xffffff, 0.45), alpha * 0.8).lineBetween(x0, y0, x1 - (x1 - x0) * 0.12, y1 - (y1 - y0) * 0.12);
};

/** 떨어지는 잎 하나 (장면의 연출용 조각). 컨테이너 가운데가 잎의 가운데 */
export const createVineLeaf = (scene: Phaser.Scene, x: number, y: number, size: number, tone: number): Phaser.GameObjects.Graphics => {
  const g = scene.add.graphics({ x, y });
  drawLeaf(g, -size, 0, size, 0, size * 0.42, mix(COLORS.vine, 0x9be37a, tone), 1);
  return g;
};

/**
 * 덩굴 문 (GDD 4.2.2, 5.7): 세 가닥이 꼬여 감긴 덩굴 줄기에 잎과 꽃눈이 달려 있다.
 * open 0 = 닫힘, 1 = 모두 풀려 사라짐. 풀리는 동안 꼬임이 느슨해지고 (줄기가 펴지고),
 * 잎이 하나씩 시들며, 줄기는 가운데에서 양쪽 벽 쪽으로 감겨 들어간다.
 * 무늬는 충돌 판정인 블록 사각형 밖으로 나가지 않는다. 갈색 벽돌 · 울타리 판자 · 노랑 짚단과 다른 초록이다.
 */
export const drawVineDoor = (g: Phaser.GameObjects.Graphics, b: BlockRect, open = 0): void => {
  const d = alongBlock(g, b);
  const L = d.span;
  const T = d.thick;
  const p = Math.max(0, Math.min(1, open));
  const base = COLORS.vine;
  const clampT = (t: number): number => Math.max(2.5, Math.min(T - 2.5, t));
  const pt = (s: number, t: number) => d.at(s, clampT(t));
  /** 양 끝 벽에서 가운데 쪽으로 남아 있는 길이 */
  const reach = (L / 2) * (1 - p);
  const visible = (s: number): boolean => s <= reach || s >= L - reach;

  // 바탕: 촘촘한 덩굴 덩어리의 그늘. 풀리면 옅어진다
  const shade = Math.max(0, 1 - p * 8);
  const spanRect = (a0: number, a1: number) => {
    const q0 = d.at(a0, 0);
    const q1 = d.at(a1, T);
    return { x: Math.min(q0.x, q1.x), y: Math.min(q0.y, q1.y), w: Math.abs(q1.x - q0.x), h: Math.abs(q1.y - q0.y) };
  };
  const spanList: [number, number][] = p <= 0 ? [[0, L]] : [[0, reach], [L - reach, L]];
  if (shade > 0) {
    for (const [a0, a1] of spanList) {
      if (a1 - a0 < 1) continue;
      const r = spanRect(a0, a1);
      g.fillStyle(mix(base, 0x000000, 0.62), shade).fillRect(r.x, r.y, r.w, r.h);
    }
  }

  // 줄기 세 가닥: 사인 곡선이 120°씩 어긋나 꼬인다. 풀릴수록 진폭이 줄고 주기가 길어진다
  const amp = T * 0.27 * (1 - 0.55 * p);
  const k = 0.17 * (1 - 0.5 * p);
  // 마디마다 굵기와 물결이 조금씩 달라 기계로 짠 것처럼 보이지 않게 한다
  const wobble = (i: number, s: number): number => 1 + 0.22 * Math.sin(s * 0.043 + i * 1.7 + b.x * 0.01) + 0.1 * Math.sin(s * 0.11 + i * 4.1);
  const tOf = (i: number, s: number): number => T / 2 + amp * wobble(i, s) * Math.sin(k * s + i * 2.094);
  const tones = [base, mix(base, 0x9be37a, 0.22), mix(base, 0x000000, 0.18)];
  const strokeStrand = (i: number, from: number, to: number, w: number, color: number, alpha: number, lift = 0): void => {
    if (to - from < 1) return;
    g.lineStyle(w, color, alpha);
    g.beginPath();
    for (let s = from; s <= to + 0.01; s += 3) {
      const q = pt(Math.min(s, to), tOf(i, Math.min(s, to)) + lift);
      if (s === from) g.moveTo(q.x, q.y);
      else g.lineTo(q.x, q.y);
    }
    g.strokePath();
  };
  const spans: [number, number][] = [[0, reach], [L - reach, L]];
  for (const [i, w, color, alpha, lift] of [
    [0, 9, mix(base, 0x000000, 0.7), 1, 0],
    [1, 9, mix(base, 0x000000, 0.7), 1, 0],
    [2, 9, mix(base, 0x000000, 0.7), 1, 0],
  ] as const) for (const [a0, a1] of spans) strokeStrand(i, a0, a1, w, color, alpha * (0.55 + 0.45 * shade), lift);
  for (let i = 0; i < 3; i++) {
    for (const [a0, a1] of spans) {
      strokeStrand(i, a0, a1, 6, tones[i]!, 1);
      strokeStrand(i, a0, a1, 1.8, mix(tones[i]!, 0xe6ffc9, 0.55), 0.85, -1.6);
    }
  }

  // 잎: 줄기를 따라 어긋나게. 먼저 시드는 잎부터 (풀리는 순서가 제각각)
  const n = Math.max(2, Math.round(L / 20));
  for (let j = 0; j < n; j++) {
    const r1 = noise(b.x + j, b.y, 31);
    const r2 = noise(b.x + j, b.y, 32);
    const r3 = noise(b.x + j, b.y, 33);
    const s = ((j + 0.5) * L) / n + (r1 - 0.5) * 8;
    if (!visible(s)) continue;
    const fade = 1 - Math.max(0, Math.min(1, (p - r2 * 0.5) / 0.3));
    if (fade <= 0.02) continue;
    const i = j % 3;
    const t = tOf(i, s);
    const side = r3 > 0.5 ? 1 : -1;
    const ang = side * (0.7 + r1 * 0.6);
    const len = 13 + r2 * 9;
    const root = pt(s, t);
    const tip = pt(s + Math.cos(ang) * len, t + Math.sin(ang) * len);
    drawLeaf(g, root.x, root.y, tip.x, tip.y, 5 + r3 * 2, mix(base, 0x9be37a, 0.2 + r1 * 0.55), fade);
  }

  // 꽃눈: 꽃 스위치와 이어지는 작은 분홍 봉오리 (닫혀 있을 때만)
  const bud = Math.max(0, 1 - p * 2.5);
  if (bud > 0) {
    for (const f of [0.22, 0.5, 0.78]) {
      const s = L * f;
      if (!visible(s)) continue;
      const q = pt(s, tOf(1, s));
      g.fillStyle(COLORS.flower, bud).fillCircle(q.x, q.y, 3.4);
      g.fillStyle(COLORS.corn, bud).fillCircle(q.x, q.y, 1.4);
    }
  }

  // 풀려 감기는 끝: 줄기 끝이 작은 소용돌이로 말린다
  if (p > 0.02 && p < 0.98) {
    for (const [s, dir] of [[reach, 1], [L - reach, -1]] as const) {
      g.lineStyle(2.4, tones[1]!, 1);
      g.beginPath();
      for (let a = 0; a <= Math.PI * 3.2; a += 0.35) {
        const rad = 1.2 + a * 0.9;
        const q = pt(s + dir * (rad * Math.cos(a) * 0.9), T / 2 + rad * Math.sin(a) * 0.9);
        if (a === 0) g.moveTo(q.x, q.y);
        else g.lineTo(q.x, q.y);
      }
      g.strokePath();
    }
  }

  // 가는 덩굴손: 줄기에서 뻗어 나와 말린 실 (닫혀 있을 때)
  if (bud > 0) {
    for (const f of [0.12, 0.37, 0.64, 0.9]) {
      const s0 = L * f + (noise(b.x, b.y, f * 100) - 0.5) * 10;
      if (!visible(s0)) continue;
      const side = noise(b.x, b.y, f * 50) > 0.5 ? 1 : -1;
      g.lineStyle(1.6, mix(base, 0xcfeab0, 0.4), bud);
      g.beginPath();
      for (let a = 0; a <= Math.PI * 2.4; a += 0.3) {
        const rad = 0.8 + a * 1.1;
        const q = pt(s0 + rad * Math.cos(a) * 1.2, tOf(0, s0) + side * (4 + rad * Math.sin(a)));
        if (a === 0) g.moveTo(q.x, q.y);
        else g.lineTo(q.x, q.y);
      }
      g.strokePath();
    }
  }

  // 테두리 (충돌 판정 사각형). 줄기가 풀리면 옅어진다
  if (shade > 0) {
    for (const [a0, a1] of spanList) {
      if (a1 - a0 < 1) continue;
      const r = spanRect(a0, a1);
      g.lineStyle(4, COLORS.ink, shade).strokeRect(r.x, r.y, r.w, r.h);
    }
  }
};

/** 벽 블록 그림 (재질 무늬로 기믹 구분, GDD 8.3) */
export const drawBlock = (g: Phaser.GameObjects.Graphics, b: BlockRect & { type: WallKind }): void => {
  switch (b.type) {
    case 'wall':
      drawBricks(g, b);
      return;
    case 'trampoline':
      drawTrampoline(g, b);
      break;
    case 'straw':
      drawStraw(g, b);
      break;
    case 'fence':
      drawFence(g, b);
      break;
    case 'vine':
      drawVineDoor(g, b, 0);
      return;
  }
  g.lineStyle(4, COLORS.ink).strokeRect(b.x, b.y, b.w, b.h);
};

/** 곡면 지형 그림 (원형 기둥 · 볼록 · 오목). 일반 벽과 같은 색 */
export const drawCurve = (g: Phaser.GameObjects.Graphics, cv: Curve): void => {
  g.fillStyle(palette().wall);
  if (cv.shape === 'circle') {
    g.fillCircle(cv.c.x, cv.c.y, cv.r);
    return;
  }
  // 테두리 쪽 변은 바깥 벽과 맞닿는 직선이라 점 목록을 닫기만 하면 된다
  g.fillPoints(curveOutline(cv).map((p) => V(p.x, p.y)), true);
};

/** 알의 금 (부화 연출 1~3단계). 알 컨테이너 안 좌표 */
export const drawEggCrack = (g: Phaser.GameObjects.Graphics, level: number): void => {
  const w = EGG_RADIUS * 0.8;
  const zig = [V(-w, -4), V(-w * 0.6, -12), V(-w * 0.25, 0), V(w * 0.1, -12), V(w * 0.45, 0), V(w * 0.75, -10), V(w, -2)];
  const upto = level >= 3 ? zig.length : level === 2 ? 5 : 3;
  g.clear();
  g.lineStyle(4, COLORS.ink).strokePoints(zig.slice(0, upto));
  if (level >= 3) g.lineStyle(3, COLORS.ink).strokePoints([V(w * 0.1, -12), V(w * 0.05, -26), V(w * 0.25, -32)]);
};

/**
 * 기믹 아이콘 (스테이지 선택 화면의 새 기믹 표시). 인게임 그림을 줄여 쓰고,
 * 지름 size 안에 들어가게 맞춘다
 */
export const createGimmickIcon = (scene: Phaser.Scene, x: number, y: number, g: GimmickId, size: number): Phaser.GameObjects.Container => {
  let fig: Phaser.GameObjects.GameObject;
  let extent: number;
  switch (g) {
    case 'fox':
      fig = createFox(scene, 0, FOX_RADIUS * 0.25);
      extent = FOX_RADIUS * 2.6;
      break;
    case 'corn':
      fig = createCorn(scene, 0, 0);
      extent = CORN_RADIUS * 2.9;
      break;
    case 'snow':
      fig = createSnowPile(scene, 0, 0);
      extent = SNOW_RADIUS * 2.7;
      break;
    case 'portal':
      fig = createPortal(scene, 0, 0);
      extent = PORTAL_RADIUS * 2.5;
      break;
    case 'flower':
      fig = createFlower(scene, 0, 0);
      extent = FLOWER_RADIUS * 2.7;
      break;
    default: {
      const gr = scene.add.graphics();
      drawBlock(gr, { x: -26, y: -16, w: 52, h: 32, type: g });
      fig = gr;
      extent = 56;
    }
  }
  return scene.add.container(x, y, [fig]).setScale(size / extent);
};
