import Phaser from 'phaser';
import { COLORS, CSS } from '../config';
import { nextMirrored } from '../core/heading';
import { CORN_RADIUS, EGG_RADIUS, FOX_RADIUS, HEN_RADIUS, PORTAL_RADIUS, curveOutline, type Curve, type GimmickId } from '../core/stage';
import { palette } from '../theme';
import { font } from './widgets';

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

export const createHen = (scene: Phaser.Scene, x = 0, y = 0): HenFigure => {
  const a = scene.add;
  const comb = [
    a.circle(-11, -36, 10, 0xe8463b).setStrokeStyle(4, COLORS.ink),
    a.circle(2, -40, 11, 0xe8463b).setStrokeStyle(4, COLORS.ink),
    a.circle(14, -34, 9, 0xe8463b).setStrokeStyle(4, COLORS.ink),
  ];
  const body = a.circle(0, 0, HEN_RADIUS, 0xffffff).setStrokeStyle(5, COLORS.ink);
  const cheek = a.circle(8, 8, 6, 0xffc2b0);
  const beak = a.triangle(HEN_RADIUS + 6, 0, 0, -9, 16, 0, 0, 9, COLORS.accent).setStrokeStyle(3, COLORS.ink);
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
  tuft.lineStyle(4, COLORS.ink).strokePoints([V(-6, -46), V(-2, -54), V(2, -46)]);
  const head = a.circle(0, -22, 24, 0xffd84d).setStrokeStyle(4, COLORS.ink);
  const eyeL = a.circle(-8, -25, 3.5, COLORS.ink);
  const eyeR = a.circle(8, -25, 3.5, COLORS.ink);
  const beak = a.triangle(0, -14, -5, -2, 5, -2, 0, 6, COLORS.accent).setStrokeStyle(2.5, COLORS.ink);
  const shell = a.graphics();
  const pts = [V(-34, 0), V(-24, -10), V(-14, 2), V(-4, -10), V(6, 2), V(16, -10), V(26, 2), V(34, -6), V(34, 18), V(18, 34), V(-18, 34), V(-34, 18)];
  shell.fillStyle(0xfffdf7).fillPoints(pts, true);
  shell.lineStyle(4, COLORS.ink).strokePoints(pts, true);
  return a.container(x, y, [tuft, head, eyeL, eyeR, beak, shell]);
};

export const createPortal = (scene: Phaser.Scene, x: number, y: number, label: string): Phaser.GameObjects.Container => {
  const nest = scene.add.ellipse(0, 0, PORTAL_RADIUS * 2.3, PORTAL_RADIUS * 1.5, 0xc08a4e).setStrokeStyle(4, COLORS.ink);
  const hole = scene.add.ellipse(0, 0, PORTAL_RADIUS * 1.5, PORTAL_RADIUS * 0.9, COLORS.portal).setStrokeStyle(3, COLORS.ink);
  const text = scene.add.text(0, 0, label, { fontFamily: font(), fontSize: '24px', fontStyle: 'bold', color: CSS.ink }).setOrigin(0.5);
  return scene.add.container(x, y, [nest, hole, text]);
};

export const createCorn = (scene: Phaser.Scene, x: number, y: number, withLabel = true): Phaser.GameObjects.Container => {
  const kernel = scene.add.ellipse(0, 0, CORN_RADIUS * 1.8, CORN_RADIUS * 2.2, COLORS.corn).setStrokeStyle(4, COLORS.ink);
  const shine = scene.add.ellipse(-5, -7, 8, 5, 0xfff3b8);
  const parts: Phaser.GameObjects.GameObject[] = [kernel, shine];
  if (withLabel) {
    parts.push(
      scene.add
        .text(CORN_RADIUS + 14, 0, '+1', { fontFamily: font(), fontSize: '22px', fontStyle: 'bold', color: palette().css.text })
        .setOrigin(0.5),
    );
  }
  return scene.add.container(x, y, parts);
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

export type WallKind = 'wall' | 'trampoline' | 'straw' | 'fence';

/** 벽 블록 그림 (무늬로 기믹 구분, GDD 8.3) */
export const drawBlock = (
  g: Phaser.GameObjects.Graphics,
  b: { x: number; y: number; w: number; h: number; type: WallKind },
): void => {
  const horizontal = b.w >= b.h;
  const span = horizontal ? b.w : b.h;
  const thick = horizontal ? b.h : b.w;
  switch (b.type) {
    case 'wall':
      g.fillStyle(palette().wall).fillRoundedRect(b.x, b.y, b.w, b.h, 6);
      return;
    case 'trampoline': {
      g.fillStyle(COLORS.trampoline).fillRect(b.x, b.y, b.w, b.h);
      g.lineStyle(4, 0xffffff);
      const pts: Phaser.Math.Vector2[] = [];
      for (let s = 6, k = 0; s < span - 6; s += 12, k++) {
        const off = k % 2 === 0 ? thick * 0.25 : thick * 0.75;
        pts.push(horizontal ? V(b.x + s, b.y + off) : V(b.x + off, b.y + s));
      }
      g.strokePoints(pts);
      break;
    }
    case 'straw': {
      g.fillStyle(COLORS.straw).fillRect(b.x, b.y, b.w, b.h);
      g.lineStyle(3, 0xd9a21e);
      for (let s = 0; s < span - thick; s += 12) {
        if (horizontal) g.lineBetween(b.x + s, b.y + b.h, b.x + s + thick, b.y);
        else g.lineBetween(b.x, b.y + s + thick, b.x + b.w, b.y + s);
      }
      break;
    }
    case 'fence': {
      g.fillStyle(COLORS.fence).fillRect(b.x, b.y, b.w, b.h);
      g.lineStyle(3, 0x7a4a26);
      for (let s = 18; s < span; s += 18) {
        if (horizontal) g.lineBetween(b.x + s, b.y, b.x + s, b.y + b.h);
        else g.lineBetween(b.x, b.y + s, b.x + b.w, b.y + s);
      }
      break;
    }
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
      fig = createCorn(scene, 0, 0, false);
      extent = CORN_RADIUS * 2.4;
      break;
    case 'portal':
      fig = createPortal(scene, 0, 0, '');
      extent = PORTAL_RADIUS * 2.4;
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
