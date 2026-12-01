import Phaser from 'phaser';
import { ARENA } from '../core/stage';
import { GAME_WIDTH } from '../config';
import { areaTint, palette, type Area } from '../theme';
import type { View } from './viewport';

/**
 * 스테이지 배경 (GDD 8.4): 10스테이지마다 농장 마당 · 헛간 · 노을 언덕.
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
const SKY_END = ARENA.y;
/** 아래쪽 HUD (튕김 점 · 안내 글자) 아래: 땅은 여기서 시작한다 */
const GROUND_Y = ARENA.y + ARENA.h + 132;

/** step 간격 칸을 설계 좌표 0에서 양쪽으로 넓혀, 보이는 [from, to] 구간을 덮는 칸 번호 */
const cells = (from: number, to: number, step: number): number[] => {
  const out: number[] = [];
  for (let k = Math.floor(from / step) - 1; k * step <= to + step; k++) out.push(k);
  return out;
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
  const skyAlpha = area === 'sunset' ? 0.95 : area === 'farm' ? 0.85 : 0.7;
  g.fillGradientStyle(tint.sky, tint.sky, tint.background, tint.background, skyAlpha, skyAlpha, 0, 0);
  g.fillRect(v.left, skyTop, v.width, SKY_END - skyTop);

  if (area === 'farm') {
    if (dark) {
      // 밤하늘 별
      for (const k of cells(v.left, v.right, 90)) {
        for (let row = 0; 150 - row * 120 > v.top - 120; row++) {
          const sx = k * 90 + hash(stageId, k, row) * 70;
          const sy = 150 - row * 120 - hash(stageId, k, row + 50) * 110;
          if (sy < v.top || sy > SKY_END - 30) continue;
          g.fillStyle(tint.accent, 0.35 + hash(stageId, k, row + 90) * 0.35).fillCircle(sx, sy, 2 + hash(stageId, k, row + 130) * 1.5);
        }
      }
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
    const beam = dark ? 0x3d3026 : 0xdcc39b;
    const tie = SKY_END - 26;
    const apex = Math.min(v.top, 0) + 12;
    const span = Math.max(GAME_WIDTH / 2 + 300, (v.right - v.left) / 2 + 120);
    const cx = GAME_WIDTH / 2;
    const slope = (tie - apex) / span;
    g.fillStyle(tint.background, 1).fillRect(v.left, tie - 7, v.width, 14);
    g.lineStyle(14, beam, 0.9);
    g.lineBetween(v.left, tie, v.right, tie);
    g.lineBetween(cx, apex, cx - span, apex + slope * span).lineBetween(cx, apex, cx + span, apex + slope * span);
    g.lineBetween(cx, apex, cx, tie);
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
