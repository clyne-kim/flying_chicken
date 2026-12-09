import Phaser from 'phaser';
import { ARENA } from '../core/stage';
import { GAME_WIDTH } from '../config';
import { areaTint, palette, type Area } from '../theme';
import type { View } from './viewport';

/**
 * 스테이지 배경 (GDD 8.4): 10스테이지마다 구역이 바뀐다.
 * 1농장: 농장 마당 · 헛간 · 노을 언덕. 2농장: 눈 마당 · 통나무 오두막 · 오로라 밤.
 * - drawBackdrop: 플레이 영역 바닥에 아주 옅게 깔아 벽 · 기믹(색 + 무늬로 구분)과 헷갈리지 않게 한다.
 * - drawSurround: 플레이 영역 바깥 (위 하늘 · 아래 땅 · 화면이 넓거나 길어 남는 곳)을 구역 분위기로 꾸민다.
 * 같은 스테이지는 항상 같은 모양 (스테이지 번호로 정한 의사 난수).
 */
export { areaOf, type Area } from '../theme';

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};

export const drawBackdrop = (g: Phaser.GameObjects.Graphics, area: Area, stageId: number): void => {
  const t = palette();
  const dark = t.name === 'dark';
  const { x, y, w, h } = ARENA;
  const r = rng(stageId * 977);

  if (area === 'farm') {
    // 풀 포기와 작은 꽃
    const tuft = dark ? 0x3a5a33 : 0xb8de8c;
    for (let i = 0; i < 22; i++) {
      const px = x + 30 + r() * (w - 60);
      const py = y + 40 + r() * (h - 80);
      g.lineStyle(4, tuft, dark ? 0.55 : 0.7);
      g.lineBetween(px, py, px - 8, py - 16);
      g.lineBetween(px, py, px, py - 20);
      g.lineBetween(px, py, px + 8, py - 16);
      if (i % 4 === 0) g.fillStyle(dark ? 0x6b5a3a : 0xfbe3a6, 0.8).fillCircle(px + 16, py - 8, 5);
    }
    return;
  }

  if (area === 'barn') {
    // 헛간 바닥 판자 (가로 줄 + 띄엄띄엄 이음매)
    const line = dark ? 0x3a2f27 : 0xf1e2c8;
    const plank = 72;
    g.lineStyle(3, line, 1);
    for (let py = y + plank; py < y + h; py += plank) {
      g.lineBetween(x, py, x + w, py);
      const seam = x + 60 + r() * (w - 120);
      g.lineBetween(seam, py - plank, seam, py);
    }
    return;
  }

  if (area === 'blossom') {
    // 바닥에 옅게 흩어진 꽃잎
    g.fillStyle(dark ? 0x5a3a4a : 0xf6d2dc, dark ? 0.7 : 0.8);
    for (let i = 0; i < 20; i++) {
      const px = x + 40 + r() * (w - 80);
      const py = y + 40 + r() * (h - 80);
      petal(g, px, py, 11 + r() * 6, r() * Math.PI * 2);
    }
    return;
  }

  if (area === 'orchard') {
    // 나뭇가지 결: 갈라진 잔가지 (가로 줄 · 세로 판자와 헷갈리지 않게 비스듬한 Y자)
    g.lineStyle(3, dark ? 0x4a3333 : 0xeed6c8, dark ? 0.8 : 0.9);
    for (let i = 0; i < 14; i++) {
      const px = x + 40 + r() * (w - 80);
      const py = y + 40 + r() * (h - 80);
      const len = 16 + r() * 10;
      g.lineBetween(px, py, px + len * 0.6, py - len);
      g.lineBetween(px + len * 0.3, py - len * 0.5, px - len * 0.5, py - len * 0.9);
    }
    g.fillStyle(dark ? 0x5a3a4a : 0xf6d2dc, dark ? 0.6 : 0.8);
    for (let i = 0; i < 10; i++) petal(g, x + 40 + r() * (w - 80), y + 40 + r() * (h - 80), 9 + r() * 5, r() * Math.PI * 2);
    return;
  }

  if (area === 'petal') {
    // 달빛에 비친 꽃잎 (낮 모드는 노을빛 분홍)
    g.fillStyle(dark ? 0x4a3350 : 0xf0d6e2, dark ? 0.75 : 0.85);
    for (let i = 0; i < 22; i++) {
      petal(g, x + 40 + r() * (w - 80), y + 40 + r() * (h - 80), 13 + r() * 8, r() * Math.PI * 2);
    }
    return;
  }

  if (area === 'snow') {
    // 눈 결정 (여섯 갈래 선: 원 모양은 둥근 기둥과 헷갈리므로 쓰지 않는다)
    const flake = dark ? 0x3d4660 : 0xdde2f0;
    g.lineStyle(3, flake, dark ? 0.8 : 0.9);
    for (let i = 0; i < 16; i++) {
      const px = x + 40 + r() * (w - 80);
      const py = y + 40 + r() * (h - 80);
      const s = 9 + r() * 7;
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI) / 3 + 0.2;
        g.lineBetween(px - Math.cos(a) * s, py - Math.sin(a) * s, px + Math.cos(a) * s, py + Math.sin(a) * s);
      }
    }
    return;
  }

  if (area === 'cabin') {
    // 가로 통나무 줄: 한 줄씩 번갈아 살짝 진하게 + 짧은 나뭇결 (세로 줄은 울타리 판자와 헷갈리므로 쓰지 않는다)
    const band = 96;
    const shade = dark ? 0x3d2b1f : 0xf3e1c8;
    const seam = dark ? 0x2a1d15 : 0xe7cfaa;
    for (let row = 0; y + row * band < y + h; row++) {
      const top = y + row * band;
      if (row % 2 === 1) g.fillStyle(shade, dark ? 0.6 : 0.7).fillRect(x, top, w, Math.min(band, y + h - top));
      g.lineStyle(3, seam, 1);
      if (row > 0) g.lineBetween(x, top, x + w, top);
      g.lineStyle(2, seam, 0.7);
      for (let i = 0; i < 3; i++) {
        const gx = x + 30 + r() * (w - 150);
        const gy = top + 18 + r() * (band - 36);
        g.lineBetween(gx, gy, gx + 40 + r() * 50, gy + (r() - 0.5) * 6);
      }
    }
    return;
  }

  if (area === 'aurora') {
    // 옅은 오로라 띠 (초록 · 보라): 위에서 아래로 번지다 사라진다
    const green = dark ? 0x4fd6a0 : 0xa8e6cc;
    const violet = dark ? 0x9a6ae0 : 0xcdb8f0;
    g.fillGradientStyle(green, green, green, green, dark ? 0.2 : 0.3, dark ? 0.2 : 0.3, 0, 0);
    g.fillRect(x, y + 20, w, 300);
    g.fillGradientStyle(violet, violet, violet, violet, 0, 0, dark ? 0.16 : 0.26, dark ? 0.16 : 0.26);
    g.fillRect(x, y + 240, w, 260);
    g.lineStyle(3, dark ? 0x7fe9c0 : 0xffffff, dark ? 0.22 : 0.5);
    for (let k = 0; k < 2; k++) {
      const base = y + 120 + k * 150 + r() * 30;
      const ph = r() * 6;
      g.beginPath().moveTo(x, base);
      for (let px = x; px <= x + w; px += 24) g.lineTo(px, base + Math.sin(px / 90 + ph) * 22);
      g.strokePath();
    }
    return;
  }

  // 노을 언덕: 위쪽은 노을빛, 아래쪽에 먼 언덕 (해는 그리지 않는다: 둥근 기둥과 헷갈림)
  const sky = dark ? 0x4a2e33 : 0xffdcb4;
  const band = h * 0.45;
  const floor = areaTint(area, t).playfield;
  g.fillGradientStyle(sky, sky, floor, floor, dark ? 0.7 : 0.75, dark ? 0.7 : 0.75, 0, 0);
  g.fillRect(x, y, w, band);
  const hill = dark ? 0x33402c : 0xdcebc4;
  g.fillStyle(hill, dark ? 0.6 : 0.7);
  // 플레이 영역 밖으로 나가지 않게 바닥선에서 자른 반타원
  const hillAt = (cx: number, rx: number, ry: number) => {
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i <= 32; i++) {
      const a = Math.PI + (i / 32) * Math.PI;
      pts.push(new Phaser.Math.Vector2(Phaser.Math.Clamp(cx + Math.cos(a) * rx, x, x + w), y + h + Math.sin(a) * ry));
    }
    g.fillPoints(pts, true);
  };
  hillAt(x + w * 0.2, w * 0.45, 110);
  hillAt(x + w * 0.85, w * 0.4, 150);
};

/** (스테이지, 칸 번호)마다 정해지는 0~1 값. 화면 크기가 바뀌어도 같은 칸은 같은 모양이다 */
const hash = (stageId: number, i: number, salt = 0): number => rng(stageId * 977 + i * 7919 + salt * 104729)();

/** 위쪽 HUD (일시정지 · 스테이지 · 발사 수) 아래 끝: 하늘은 여기서 바탕색으로 사라진다 */
/** 꽃잎: 둥근 기둥과 헷갈리지 않게 원이 아닌 물방울(마름모 꼴) 모양 (GDD 8.4) */
const petal = (g: Phaser.GameObjects.Graphics, cx: number, cy: number, size: number, angle: number): void => {
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const vx = -uy;
  const vy = ux;
  const pts = [
    new Phaser.Math.Vector2(cx + ux * size, cy + uy * size),
    new Phaser.Math.Vector2(cx + vx * size * 0.45, cy + vy * size * 0.45),
    new Phaser.Math.Vector2(cx - ux * size * 0.7, cy - uy * size * 0.7),
    new Phaser.Math.Vector2(cx - vx * size * 0.45, cy - vy * size * 0.45),
  ];
  g.fillPoints(pts, true);
};

const SKY_END = ARENA.y;
/** 아래쪽 HUD (튕김 점 · 안내 글자) 아래: 땅은 여기서 시작한다 */
const GROUND_Y = ARENA.y + ARENA.h + 132;

/** step 간격 칸을 설계 좌표 0에서 양쪽으로 넓혀, 보이는 [from, to] 구간을 덮는 칸 번호 */
const cells = (from: number, to: number, step: number): number[] => {
  const out: number[] = [];
  for (let k = Math.floor(from / step) - 1; k * step <= to + step; k++) out.push(k);
  return out;
};

/** 밤하늘 별 (하늘 영역 안에서만) */
const drawStars = (g: Phaser.GameObjects.Graphics, v: View, stageId: number, color: number, alpha = 1): void => {
  for (const k of cells(v.left, v.right, 90)) {
    for (let row = 0; 150 - row * 120 > v.top - 120; row++) {
      const sx = k * 90 + hash(stageId, k, row) * 70;
      const sy = 150 - row * 120 - hash(stageId, k, row + 50) * 110;
      if (sy < v.top || sy > SKY_END - 30) continue;
      g.fillStyle(color, (0.35 + hash(stageId, k, row + 90) * 0.35) * alpha).fillCircle(sx, sy, 2 + hash(stageId, k, row + 130) * 1.5);
    }
  }
};

/** 지붕 서까래와 들보 (위쪽). 헛간 · 통나무 오두막이 같이 쓴다 */
const drawRafters = (g: Phaser.GameObjects.Graphics, v: View, beam: number, cover: number): number => {
  const tie = SKY_END - 26;
  const apex = Math.min(v.top, 0) + 12;
  const span = Math.max(GAME_WIDTH / 2 + 300, (v.right - v.left) / 2 + 120);
  const cx = GAME_WIDTH / 2;
  const slope = (tie - apex) / span;
  g.fillStyle(cover, 1).fillRect(v.left, tie - 7, v.width, 14);
  g.lineStyle(14, beam, 0.9);
  g.lineBetween(v.left, tie, v.right, tie);
  g.lineBetween(cx, apex, cx - span, apex + slope * span).lineBetween(cx, apex, cx + span, apex + slope * span);
  g.lineBetween(cx, apex, cx, tie);
  return tie;
};

/** 땅 띠: 위쪽 가장자리를 wave(x)로 출렁이게 해서 GROUND_Y부터 화면 아래까지 채운다 */
const fillGround = (g: Phaser.GameObjects.Graphics, v: View, color: number, alpha: number, top: (x: number) => number): void => {
  const pts: Phaser.Math.Vector2[] = [];
  const step = 24;
  for (let px = v.left - step; px <= v.right + step; px += step) pts.push(new Phaser.Math.Vector2(px, top(px)));
  pts.push(new Phaser.Math.Vector2(v.right + step, v.bottom + 10), new Phaser.Math.Vector2(v.left - step, v.bottom + 10));
  g.fillStyle(color, alpha).fillPoints(pts, true);
};

/**
 * 플레이 영역 바깥 장식. 화면 크기가 바뀌면 다시 부른다 (같은 칸은 같은 모양, 더 보이면 이어서 그린다).
 * 플레이 영역 안은 그 위에 그리는 바닥이 덮는다. 벽 갈색 (palette().wall)은 쓰지 않는다.
 */
export const drawSurround = (g: Phaser.GameObjects.Graphics, area: Area, stageId: number, v: View): void => {
  const t = palette();
  const dark = t.name === 'dark';
  const tint = areaTint(area, t);
  g.clear();

  // 위쪽 하늘: 화면 맨 위에서 SKY_END까지 바탕색으로 옅어진다
  const skyTop = Math.min(v.top, 0);
  const skyAlpha = { sunset: 0.95, farm: 0.85, barn: 0.7, snow: 0.85, cabin: 0.75, aurora: 0.95, blossom: 0.85, orchard: 0.8, petal: 0.95 }[area];
  g.fillGradientStyle(tint.sky, tint.sky, tint.background, tint.background, skyAlpha, skyAlpha, 0, 0);
  g.fillRect(v.left, skyTop, v.width, SKY_END - skyTop);

  if (area === 'farm') {
    if (dark) {
      // 밤하늘 별
      drawStars(g, v, stageId, tint.accent);
    } else {
      // 뭉게구름
      for (const k of cells(v.left, v.right, 260)) {
        for (let row = 0; 70 - row * 170 > v.top - 80; row++) {
          const cx = k * 260 + hash(stageId, k, row) * 140;
          const cy = 70 - row * 170 + hash(stageId, k, row + 50) * 50;
          const s = 0.8 + hash(stageId, k, row + 90) * 0.5;
          g.fillStyle(tint.accent, 0.75);
          g.fillEllipse(cx, cy, 130 * s, 44 * s).fillCircle(cx - 22 * s, cy - 14 * s, 26 * s).fillCircle(cx + 18 * s, cy - 20 * s, 32 * s);
        }
      }
    }
    // 풀밭 띠 + 풀 포기 · 작은 꽃
    fillGround(g, v, tint.ground, dark ? 0.9 : 0.85, (px) => GROUND_Y + Math.sin(px / 90) * 6);
    const tuft = dark ? 0x3d5a35 : 0x9fcd6e;
    for (const k of cells(v.left, v.right, 70)) {
      const px = k * 70 + hash(stageId, k, 7) * 40;
      const py = GROUND_Y + 22 + hash(stageId, k, 8) * Math.max(10, v.bottom - GROUND_Y - 40);
      if (py > v.bottom - 6) continue;
      g.lineStyle(3, tuft, 0.9);
      g.lineBetween(px, py, px - 6, py - 12).lineBetween(px, py, px, py - 15).lineBetween(px, py, px + 6, py - 12);
      if (k % 3 === 0) g.fillStyle(dark ? 0x8a7a4a : 0xfff3c4, 0.9).fillCircle(px + 14, py - 6, 4);
    }
    return;
  }

  if (area === 'barn') {
    // 헛간 벽 판자 (세로 줄): 바탕보다 아주 조금 진한 색, 벽 갈색과는 다르다
    const plank = 64;
    g.lineStyle(3, tint.accent, 0.9);
    for (const k of cells(v.left, v.right, plank)) g.lineBetween(k * plank, v.top, k * plank, v.bottom);
    // 지붕 서까래와 들보 (위쪽): 판자보다 조금 진한 색
    drawRafters(g, v, dark ? 0x3d3026 : 0xdcc39b, tint.background);
    // 바닥 지푸라기 (짧은 지푸라기 몇 가닥, 빗금 무늬는 쓰지 않는다)
    fillGround(g, v, tint.ground, dark ? 0.9 : 0.8, () => GROUND_Y);
    const straw = dark ? 0x5a4a2c : 0xdcbf72;
    g.lineStyle(3, straw, 0.9);
    for (const k of cells(v.left, v.right, 46)) {
      const px = k * 46 + hash(stageId, k, 17) * 30;
      const py = GROUND_Y + 14 + hash(stageId, k, 18) * Math.max(10, v.bottom - GROUND_Y - 24);
      if (py > v.bottom - 4) continue;
      const a = (hash(stageId, k, 19) - 0.5) * 1.2;
      g.lineBetween(px, py, px + Math.cos(a) * 18, py + Math.sin(a) * 18);
    }
    return;
  }

  if (area === 'blossom') {
    if (dark) {
      drawStars(g, v, stageId, tint.accent, 0.9);
    }
    // 흩날리는 꽃잎
    g.fillStyle(dark ? 0xf6d3dd : 0xf4a9bd, dark ? 0.7 : 0.8);
    for (const k of cells(v.left, v.right, 80)) {
      for (let row = 0; 150 - row * 100 > v.top - 100; row++) {
        const fx = k * 80 + hash(stageId, k, row) * 60;
        const fy = 150 - row * 100 - hash(stageId, k, row + 50) * 90;
        if (fy < v.top || fy > SKY_END - 30) continue;
        petal(g, fx, fy, 8 + hash(stageId, k, row + 90) * 5, hash(stageId, k, row + 130) * Math.PI * 2);
      }
    }
    // 꽃잎이 쌓인 길 + 풀 포기
    fillGround(g, v, tint.ground, 0.95, (px) => GROUND_Y + Math.sin(px / 100) * 6);
    g.fillStyle(dark ? 0xf6d3dd : 0xf4a9bd, dark ? 0.35 : 0.7);
    for (const k of cells(v.left, v.right, 60)) {
      const px = k * 60 + hash(stageId, k, 37) * 40;
      const py = GROUND_Y + 18 + hash(stageId, k, 38) * Math.max(10, v.bottom - GROUND_Y - 36);
      if (py > v.bottom - 6) continue;
      petal(g, px, py, 7 + hash(stageId, k, 39) * 4, hash(stageId, k, 40) * Math.PI * 2);
    }
    return;
  }

  if (area === 'orchard') {
    // 위쪽: 꽃이 핀 가지와 매달린 벌통 (벽 갈색은 쓰지 않고 옅은 분홍빛 갈색)
    const bough = dark ? 0x5a4048 : 0xd9b8b0;
    const bloom = dark ? 0xf6d3dd : 0xf4a9bd;
    const boughY = SKY_END - 70;
    g.lineStyle(10, bough, 0.9);
    let prev = { x: v.left - 20, y: boughY };
    for (let px = v.left; px <= v.right + 40; px += 60) {
      const cur = { x: px, y: boughY + Math.sin(px / 140) * 14 };
      g.lineBetween(prev.x, prev.y, cur.x, cur.y);
      prev = cur;
    }
    g.fillStyle(bloom, dark ? 0.75 : 0.85);
    for (const k of cells(v.left, v.right, 70)) {
      const bx = k * 70 + hash(stageId, k, 3) * 40;
      const by = boughY + Math.sin(bx / 140) * 14;
      for (let n = 0; n < 3; n++) petal(g, bx + (n - 1) * 12, by - 8 - hash(stageId, k, n + 4) * 14, 9 + hash(stageId, k, n + 9) * 4, hash(stageId, k, n + 14) * Math.PI * 2);
    }
    // 매달린 벌통: 줄 + 위가 둥근 층진 통 (장식, 방해물 아님)
    const hive = dark ? 0x7a5a44 : 0xe2c4a8;
    for (const k of cells(v.left, v.right, 300)) {
      const hx = k * 300 + 80 + hash(stageId, k, 21) * 140;
      const hy = boughY + Math.sin(hx / 140) * 14;
      // 하늘 영역 (플레이 영역 위, 가지 아래 약 60px) 안에 들어오게 작게 매단다
      const drop = 6 + hash(stageId, k, 22) * 8;
      g.lineStyle(3, bough, 0.9).lineBetween(hx, hy, hx, hy + drop);
      g.fillStyle(hive, 0.95);
      g.fillEllipse(hx, hy + drop + 8, 26, 14).fillEllipse(hx, hy + drop + 19, 32, 16).fillEllipse(hx, hy + drop + 31, 26, 14);
    }
    // 아래: 풀밭 + 떨어진 꽃잎
    fillGround(g, v, tint.ground, 0.95, (px) => GROUND_Y + Math.sin(px / 95) * 6);
    const tuft = dark ? 0x4a5a3a : 0xa9c88a;
    g.lineStyle(3, tuft, 0.9);
    for (const k of cells(v.left, v.right, 80)) {
      const px = k * 80 + hash(stageId, k, 47) * 50;
      const py = GROUND_Y + 28 + hash(stageId, k, 48) * Math.max(10, v.bottom - GROUND_Y - 44);
      if (py > v.bottom - 6) continue;
      g.lineBetween(px, py, px - 5, py - 11).lineBetween(px, py, px, py - 14).lineBetween(px, py, px + 5, py - 11);
    }
    g.fillStyle(bloom, dark ? 0.35 : 0.7);
    for (const k of cells(v.left, v.right, 70)) {
      const px = k * 70 + hash(stageId, k, 57) * 40;
      const py = GROUND_Y + 20 + hash(stageId, k, 58) * Math.max(10, v.bottom - GROUND_Y - 36);
      if (py > v.bottom - 6) continue;
      petal(g, px, py, 7 + hash(stageId, k, 59) * 4, hash(stageId, k, 60) * Math.PI * 2);
    }
    return;
  }

  if (area === 'petal') {
    // 위쪽: 별(밤) 또는 옅은 노을 + 달빛에 흩날리는 꽃잎 (달 · 해 같은 원은 그리지 않는다)
    if (dark) drawStars(g, v, stageId, tint.accent, 0.9);
    g.fillStyle(dark ? 0xf2cfe0 : 0xd98fae, dark ? 0.7 : 0.75);
    for (const k of cells(v.left, v.right, 80)) {
      for (let row = 0; 150 - row * 100 > v.top - 100; row++) {
        const fx = k * 80 + hash(stageId, k, row) * 60;
        const fy = 150 - row * 100 - hash(stageId, k, row + 50) * 90;
        if (fy < v.top || fy > SKY_END - 30) continue;
        petal(g, fx, fy, 8 + hash(stageId, k, row + 90) * 5, hash(stageId, k, row + 130) * Math.PI * 2);
      }
    }
    // 아래: 달빛 받은 꽃잎 밭 + 멀리 벚나무 실루엣
    const tree = dark ? 0x3a2236 : 0xd7b0c4;
    for (const k of cells(v.left, v.right, 260)) {
      const tx = k * 260 + 60 + hash(stageId, k, 31) * 120;
      g.lineStyle(8, tree, 0.9).lineBetween(tx, GROUND_Y + 10, tx, GROUND_Y - 46);
      g.fillStyle(tree, 0.85).fillEllipse(tx, GROUND_Y - 66, 90, 46).fillEllipse(tx - 28, GROUND_Y - 48, 60, 34).fillEllipse(tx + 28, GROUND_Y - 48, 60, 34);
    }
    fillGround(g, v, tint.ground, 0.95, (px) => GROUND_Y + Math.sin(px / 105) * 6);
    g.fillStyle(dark ? 0xf2cfe0 : 0xe8a6c0, dark ? 0.35 : 0.7);
    for (const k of cells(v.left, v.right, 60)) {
      const px = k * 60 + hash(stageId, k, 37) * 40;
      const py = GROUND_Y + 18 + hash(stageId, k, 38) * Math.max(10, v.bottom - GROUND_Y - 36);
      if (py > v.bottom - 6) continue;
      petal(g, px, py, 7 + hash(stageId, k, 39) * 4, hash(stageId, k, 40) * Math.PI * 2);
    }
    return;
  }

  if (area === 'snow') {
    if (dark) {
      drawStars(g, v, stageId, tint.accent, 0.9);
    } else {
      // 내리는 눈송이 (여섯 갈래 선, 원 모양 아님)
      g.lineStyle(3, 0xffffff, 0.95);
      for (const k of cells(v.left, v.right, 80)) {
        for (let row = 0; 150 - row * 100 > v.top - 100; row++) {
          const fx = k * 80 + hash(stageId, k, row) * 60;
          const fy = 150 - row * 100 - hash(stageId, k, row + 50) * 90;
          if (fy < v.top || fy > SKY_END - 30) continue;
          const s = 6 + hash(stageId, k, row + 90) * 5;
          for (let i = 0; i < 3; i++) {
            const a = (i * Math.PI) / 3 + hash(stageId, k, row + 130);
            g.lineBetween(fx - Math.cos(a) * s, fy - Math.sin(a) * s, fx + Math.cos(a) * s, fy + Math.sin(a) * s);
          }
        }
      }
    }
    // 눈 쌓인 땅 + 눈 더미 + 눈 모자를 쓴 풀 포기
    fillGround(g, v, tint.ground, 0.95, (px) => GROUND_Y + Math.sin(px / 110) * 7);
    for (const k of cells(v.left, v.right, 150)) {
      const px = k * 150 + hash(stageId, k, 37) * 90;
      g.fillStyle(tint.accent, dark ? 0.16 : 0.9).fillEllipse(px, GROUND_Y + 12 + hash(stageId, k, 38) * 12, 90 + hash(stageId, k, 39) * 50, 24);
    }
    const tuft = dark ? 0x4a5a58 : 0xa3b3a6;
    g.lineStyle(3, tuft, 0.9);
    for (const k of cells(v.left, v.right, 90)) {
      const px = k * 90 + hash(stageId, k, 47) * 50;
      const py = GROUND_Y + 30 + hash(stageId, k, 48) * Math.max(10, v.bottom - GROUND_Y - 44);
      if (py > v.bottom - 6) continue;
      g.lineBetween(px, py, px - 5, py - 11).lineBetween(px, py, px, py - 14).lineBetween(px, py, px + 5, py - 11);
    }
    return;
  }

  if (area === 'cabin') {
    // 통나무 벽 (가로 줄)
    const log = 72;
    g.lineStyle(3, tint.accent, 0.9);
    for (const k of cells(v.top, v.bottom, log)) g.lineBetween(v.left, k * log, v.right, k * log);
    // 서까래 · 들보 + 처마에 매달린 고드름
    const tie = drawRafters(g, v, dark ? 0x4a3322 : 0xc9a578, tint.background);
    const ice = dark ? 0x6a7c9a : 0xeaf2ff;
    for (const k of cells(v.left, v.right, 54)) {
      if (hash(stageId, k, 57) < 0.4) continue;
      const ix = k * 54 + hash(stageId, k, 58) * 30;
      g.fillStyle(ice, 0.95).fillTriangle(ix - 6, tie + 7, ix + 6, tie + 7, ix, tie + 7 + 12 + hash(stageId, k, 59) * 16);
    }
    // 창문 너머로 보이는 눈 (창틀은 들보 색)
    for (const k of cells(v.left, v.right, 420)) {
      if (hash(stageId, k, 67) < 0.5) continue;
      const wx = k * 420 + hash(stageId, k, 68) * 200;
      const wy = Math.max(v.top, -40) + 14;
      g.fillStyle(dark ? 0x26304a : 0xf2f7ff, dark ? 0.85 : 0.7).fillRect(wx, wy, 84, 64);
      g.lineStyle(5, dark ? 0x4a3322 : 0xc9a578, 0.9).strokeRect(wx, wy, 84, 64);
      g.lineBetween(wx + 42, wy, wx + 42, wy + 64).lineBetween(wx, wy + 32, wx + 84, wy + 32);
    }
    // 나무 바닥 (가로 줄) + 털 깔개
    fillGround(g, v, tint.ground, dark ? 0.95 : 0.85, () => GROUND_Y);
    g.lineStyle(3, dark ? 0x3a2819 : 0xc79f72, 0.8);
    for (let ly = GROUND_Y + 24; ly < v.bottom; ly += 26) g.lineBetween(v.left, ly, v.right, ly);
    for (const k of cells(v.left, v.right, 380)) {
      if (hash(stageId, k, 77) < 0.5) continue;
      const rx = k * 380 + hash(stageId, k, 78) * 160;
      g.fillStyle(dark ? 0x6a3a34 : 0xc98f7a, 0.7).fillRoundedRect(rx, GROUND_Y + 14, 150, 26, 8);
      g.lineStyle(2, dark ? 0x8a5a50 : 0xa8705c, 0.8);
      for (let i = 0; i <= 10; i++) g.lineBetween(rx + 6 + i * 13.8, GROUND_Y + 40, rx + 6 + i * 13.8, GROUND_Y + 48);
    }
    return;
  }

  if (area === 'aurora') {
    drawStars(g, v, stageId, tint.accent, dark ? 1 : 0.6);
    // 오로라 띠 (초록 · 보라, 하늘 안에서)
    const ribbon = (y0: number, amp: number, thick: number, color: number, alpha: number, phase: number) => {
      const pts: Phaser.Math.Vector2[] = [];
      const xs: number[] = [];
      for (let px = v.left - 24; px <= v.right + 24; px += 24) xs.push(px);
      for (const px of xs) pts.push(new Phaser.Math.Vector2(px, y0 + Math.sin(px / 130 + phase) * amp));
      for (const px of [...xs].reverse()) pts.push(new Phaser.Math.Vector2(px, y0 + thick + Math.sin(px / 170 + phase + 1) * amp));
      g.fillStyle(color, alpha).fillPoints(pts, true);
    };
    const ph = hash(stageId, 0, 87) * 6;
    ribbon(SKY_END - 140, 14, 70, dark ? 0x4fd6a0 : 0xa8e6cc, dark ? 0.28 : 0.5, ph);
    ribbon(SKY_END - 100, 12, 46, dark ? 0x9a6ae0 : 0xcdb8f0, dark ? 0.26 : 0.45, ph + 2);
    // 침엽수 실루엣 + 달빛 받은 눈밭
    const pine = dark ? 0x141a36 : 0x9ea6cc;
    for (const k of cells(v.left, v.right, 64)) {
      const px = k * 64 + hash(stageId, k, 88) * 30;
      const hgt = 46 + hash(stageId, k, 89) * 40;
      for (let tier = 0; tier < 3; tier++) {
        const ty = GROUND_Y + 8 - (tier * hgt) / 3;
        const half = 18 + (2 - tier) * 6;
        g.fillStyle(pine, 0.95).fillTriangle(px - half, ty, px + half, ty, px, ty - hgt / 2);
      }
    }
    fillGround(g, v, tint.ground, 0.95, (px) => GROUND_Y + 8 + Math.sin(px / 120) * 6);
    return;
  }

  // 노을 언덕: 하늘에 날아가는 새 몇 마리, 아래에 겹친 언덕 (해는 그리지 않는다)
  const bird = dark ? 0x7a5566 : 0xc8906e;
  g.lineStyle(3, bird, 0.8);
  for (const k of cells(v.left, v.right, 300)) {
    if (hash(stageId, k, 27) < 0.35) continue;
    const bx = k * 300 + hash(stageId, k, 28) * 200;
    const by = Math.max(v.top, -200) + 30 + hash(stageId, k, 29) * (SKY_END - Math.max(v.top, -200) - 90);
    const s = 8 + hash(stageId, k, 30) * 5;
    g.lineBetween(bx - s, by - s * 0.5, bx, by).lineBetween(bx, by, bx + s, by - s * 0.5);
  }
  const far = dark ? 0x3a2c30 : 0xf3cdb0;
  fillGround(g, v, far, 0.8, (px) => GROUND_Y - 10 - Math.max(0, Math.cos((px - 120) / 260)) * 20);
  fillGround(g, v, tint.ground, dark ? 0.95 : 0.9, (px) => GROUND_Y + 14 - Math.max(0, Math.sin((px + 60) / 200)) * 22);
};
