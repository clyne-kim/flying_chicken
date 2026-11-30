import Phaser from 'phaser';
import { ARENA } from '../core/stage';
import { palette } from '../theme';

/**
 * 스테이지 배경 (GDD 8.4): 10스테이지마다 농장 마당 · 헛간 · 노을 언덕.
 * 플레이 영역 바닥에 아주 옅게 깔아 벽 · 기믹(색 + 무늬로 구분)과 헷갈리지 않게 한다.
 * 같은 스테이지는 항상 같은 모양 (스테이지 번호로 정한 의사 난수).
 */
export type Area = 'farm' | 'barn' | 'sunset';

export const areaOf = (stageId: number): Area => (stageId <= 10 ? 'farm' : stageId <= 20 ? 'barn' : 'sunset');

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
  g.fillGradientStyle(sky, sky, t.playfield, t.playfield, dark ? 0.7 : 0.75, dark ? 0.7 : 0.75, 0, 0);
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
