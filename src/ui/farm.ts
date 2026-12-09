import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import type { MessageKey } from '../i18n';
import { t as tr } from '../i18n';
import { palette } from '../theme';
import { createHen } from './figures';
import { button, fitWidth, label, scrim } from './widgets';

/**
 * 농장 전환 (GDD 5.6): 2농장 첫 스테이지에 처음 들어올 때의 연출과, 스테이지 선택 화면의 산 능선.
 * 눈 덮인 산 색은 벽 갈색 · 트램펄린 파랑과 겹치지 않게 회백 · 라벤더로 한다 (GDD 8.4).
 */

export interface RidgeOpts {
  readonly left: number;
  readonly right: number;
  /** 능선 높이의 기준선 (봉우리는 이 위로 솟는다) */
  readonly baseY: number;
  /** 산이 채워지는 아래쪽 끝. 물결 모양 가장자리면 이 선 근처에서 출렁인다 */
  readonly bottomY: number;
  readonly wavy?: boolean;
  /** 봉우리 높이 배율 */
  readonly scale?: number;
}

/** (가로 위치 0~1, 높이) 봉우리 목록. 양끝은 낮게, 가운데는 길이 지나가게 낮게 둔다 */
const FAR_PEAKS: readonly (readonly [number, number])[] = [
  [0, 60],
  [0.12, 170],
  [0.26, 90],
  [0.5, 36],
  [0.74, 110],
  [0.88, 190],
  [1, 70],
];
const NEAR_PEAKS: readonly (readonly [number, number])[] = [
  [0, 90],
  [0.06, 120],
  [0.2, 50],
  [0.5, 20],
  [0.8, 60],
  [0.94, 130],
  [1, 90],
];

/** 눈 덮인 산 능선 두 겹 (먼 산 · 가까운 산) + 눈 모자 */
export const drawRidge = (g: Phaser.GameObjects.Graphics, o: RidgeOpts): void => {
  const dark = palette().name === 'dark';
  const far = dark ? 0x232a4a : 0xc3c9e2;
  const near = dark ? 0x2e3862 : 0xa9b1d3;
  const snow = dark ? 0x8d97c0 : 0xffffff;
  const k = o.scale ?? 1;
  /** 봉우리 무늬를 이 폭마다 되풀이한다 (넓은 화면에서도 산이 늘어나지 않게) */
  const TILE = GAME_WIDTH;
  const tiles: number[] = [];
  for (let x0 = o.left; x0 < o.right; x0 += TILE) tiles.push(x0);

  const layer = (peaks: readonly (readonly [number, number])[], color: number, lift: number, capFrom: number): void => {
    const pts: Phaser.Math.Vector2[] = [];
    for (const x0 of tiles) for (const [fx, h] of peaks) pts.push(new Phaser.Math.Vector2(x0 + TILE * fx, o.baseY - h * k + lift));
    // 아래쪽 가장자리 (오른쪽 → 왼쪽)
    const step = 24;
    for (let px = o.right; px >= o.left; px -= step) {
      pts.push(new Phaser.Math.Vector2(px, o.bottomY + (o.wavy ? Math.sin(px / 55 + lift) * 14 : 0)));
    }
    g.fillStyle(color, 1).fillPoints(pts, true);
    // 눈 모자: 충분히 높은 봉우리에만
    for (const x0 of tiles) for (const [fx, h] of peaks) {
      if (h < capFrom) continue;
      const px = x0 + TILE * fx;
      const py = o.baseY - h * k + lift;
      const s = h * k * 0.3;
      g.fillStyle(snow, dark ? 0.55 : 0.95).fillPoints(
        [
          new Phaser.Math.Vector2(px, py),
          new Phaser.Math.Vector2(px + s * 0.8, py + s),
          new Phaser.Math.Vector2(px + s * 0.3, py + s * 0.72),
          new Phaser.Math.Vector2(px - s * 0.1, py + s * 1.05),
          new Phaser.Math.Vector2(px - s * 0.45, py + s * 0.7),
          new Phaser.Math.Vector2(px - s * 0.8, py + s),
        ],
        true,
      );
    }
  };
  layer(FAR_PEAKS, far, 0, 100);
  layer(NEAR_PEAKS, near, 30, 110);
};

/**
 * 3농장 경계: 분홍 언덕 두 겹 + 꽃 핀 나무 (GDD 5.7, 8.4). 눈 덮인 산 능선(drawRidge)과 같은 자리에 쓴다.
 * 꽃은 원 모양이 아닌 타원 덩어리로 그린다.
 */
export const drawBlossomHills = (g: Phaser.GameObjects.Graphics, o: RidgeOpts): void => {
  const dark = palette().name === 'dark';
  const far = dark ? 0x3a2236 : 0xf3c9d6;
  const near = dark ? 0x4a2c44 : 0xeeb2c4;
  const bloom = dark ? 0x8a5a78 : 0xfde4ec;
  const k = o.scale ?? 1;
  const hill = (color: number, lift: number, amp: number, period: number): void => {
    const pts: Phaser.Math.Vector2[] = [];
    for (let px = o.left; px <= o.right; px += 24) pts.push(new Phaser.Math.Vector2(px, o.baseY - (amp + Math.sin(px / period + lift) * amp * 0.6) * k + lift * 8));
    for (let px = o.right; px >= o.left; px -= 24) pts.push(new Phaser.Math.Vector2(px, o.bottomY + (o.wavy ? Math.sin(px / 55 + lift) * 14 : 0)));
    g.fillStyle(color, 1).fillPoints(pts, true);
  };
  hill(far, 0, 70, 170);
  hill(near, 2, 40, 120);
  // 꽃 핀 나무: 줄기 + 타원 꽃 덩어리 세 개
  const tile = 260;
  for (let px = o.left + 60; px < o.right; px += tile) {
    const ty = o.baseY - (40 + Math.sin(px / 120 + 2) * 24) * k + 16;
    g.lineStyle(8, dark ? 0x5a3a4a : 0xb98a8a).lineBetween(px, ty + 40, px, ty - 8);
    g.fillStyle(bloom, 0.95).fillEllipse(px, ty - 22, 92 * k, 46 * k).fillEllipse(px - 30 * k, ty - 4, 64 * k, 36 * k).fillEllipse(px + 30 * k, ty - 4, 64 * k, 36 * k);
  }
};

/** 꽃잎 (물방울 모양, 원 아님) */
const fallingPetal = (scene: Phaser.Scene, x: number, y: number, size: number, color: number): Phaser.GameObjects.Graphics => {
  const g = scene.add.graphics({ x, y });
  g.fillStyle(color, 0.95).fillPoints(
    [new Phaser.Math.Vector2(size, 0), new Phaser.Math.Vector2(0, size * 0.45), new Phaser.Math.Vector2(-size * 0.7, 0), new Phaser.Math.Vector2(0, -size * 0.45)],
    true,
  );
  g.setAngle((x * 37) % 360);
  return g;
};

/** 여섯 갈래 눈송이 (원 모양 아님, GDD 8.4) */
const flake = (scene: Phaser.Scene, x: number, y: number, size: number, color: number): Phaser.GameObjects.Graphics => {
  const g = scene.add.graphics({ x, y });
  g.lineStyle(3, color, 0.95);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3 + 0.3;
    g.lineBetween(-Math.cos(a) * size, -Math.sin(a) * size, Math.cos(a) * size, Math.sin(a) * size);
  }
  return g;
};

/**
 * 농장 전환 연출: 눈 덮인 산 위로 엄마닭이 날아가고 눈이 내린다 (3농장은 꽃 핀 언덕 위로 꽃잎이 흩날린다). 버튼을 누르면 onDone.
 * 돌려주는 컨테이너는 호출한 쪽이 화면에 올리고 (depth) 끝나면 지운다.
 */
export const createFarmIntro = (scene: Phaser.Scene, farm: number, onDone: () => void): Phaser.GameObjects.Container => {
  const dark = palette().name === 'dark';
  const cx = GAME_WIDTH / 2;
  const parts: Phaser.GameObjects.GameObject[] = [scrim(scene, 1)];

  // 하늘 + 눈 쌓인 땅
  const sky = scene.add.graphics();
  const spring = farm >= 3;
  const top = spring ? (dark ? 0x2a1420 : 0xf9d3df) : dark ? 0x10122a : 0xd5dbee;
  const bottom = spring ? (dark ? 0x4a2c44 : 0xfff3f5) : dark ? 0x2a3254 : 0xf7f8fd;
  // 화면이 설계 영역보다 넓거나 길어도 가장자리가 비지 않게 사방으로 넉넉히 칠한다
  const X0 = -800;
  const W = GAME_WIDTH + 1600;
  sky.fillStyle(top, 1).fillRect(X0, -900, W, 900);
  sky.fillGradientStyle(top, top, bottom, bottom, 1, 1, 1, 1);
  sky.fillRect(X0, 0, W, GAME_HEIGHT);
  const scenery = { left: X0, right: GAME_WIDTH + 800, baseY: 1110, bottomY: 1330, wavy: true, scale: 1.6 };
  if (spring) drawBlossomHills(sky, scenery);
  else drawRidge(sky, scenery);
  const floor = spring ? (dark ? 0x4a2c44 : 0xf6cbd9) : dark ? 0x2d3556 : 0xf2f4fb;
  sky.fillStyle(floor, 1).fillRect(X0, 1300, W, GAME_HEIGHT - 1300 + 900);
  parts.push(sky);

  // 눈송이 (3농장은 꽃잎)
  const snowColor = spring ? (dark ? 0xf2cfe0 : 0xf4a9bd) : dark ? 0xdfe6f5 : 0xffffff;
  for (let i = 0; i < 16; i++) {
    const size = 6 + (i % 4) * 2;
    const f = spring ? fallingPetal(scene, 30 + ((i * 97) % 660), -40, size + 4, snowColor) : flake(scene, 30 + ((i * 97) % 660), -40, size, snowColor);
    scene.tweens.add({
      targets: f,
      y: GAME_HEIGHT + 40,
      x: f.x + (i % 2 ? 40 : -40),
      duration: 5200 + (i % 5) * 700,
      delay: i * 330,
      repeat: -1,
    });
    parts.push(f);
  }

  // 엄마닭이 산 위를 날아간다 (곡선 경로, 진행 방향으로 머리 회전)
  const hen = createHen(scene, -80, 1100);
  hen.root.setScale(1.15);
  const p0 = new Phaser.Math.Vector2(-80, 1180);
  const p1 = new Phaser.Math.Vector2(360, 560);
  const p2 = new Phaser.Math.Vector2(800, 900);
  const curve = new Phaser.Curves.QuadraticBezier(p0, p1, p2);
  const follower = { t: 0 };
  scene.tweens.add({
    targets: follower,
    t: 1,
    duration: 3200,
    ease: 'Sine.InOut',
    repeat: -1,
    repeatDelay: 500,
    onUpdate: () => {
      const p = curve.getPoint(follower.t);
      const tan = curve.getTangent(follower.t);
      hen.root.setPosition(p.x, p.y);
      hen.look(tan.x, tan.y);
      hen.root.setAngle(Math.sin(follower.t * 18) * 6);
    },
  });
  parts.push(hen.root);

  // 글자
  const text = dark ? '#F7EBD8' : '#3A2A1E';
  const muted = dark ? '#B9A998' : '#6F5A48';
  parts.push(label(scene, cx, 300, tr(`farm.${farm}.label` as MessageKey), { size: 32, color: muted, maxWidth: 560 }));
  parts.push(label(scene, cx, 392, tr(`farm.${farm}.name` as MessageKey), { size: 58, color: text, maxWidth: 640 }));
  parts.push(fitWidth(label(scene, cx, 520, tr(`farm.${farm}.text` as MessageKey), { size: 30, bold: false, color: text }).setLineSpacing(10), 620));

  const go = button(scene, { x: cx, y: 1430, w: 360, h: 96, text: tr('farm.go'), primary: true, onTap: onDone });
  parts.push(go.root);
  return scene.add.container(0, 0, parts);
};
