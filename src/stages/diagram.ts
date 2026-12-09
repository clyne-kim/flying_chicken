import { analyzeStage, type StageAnalysis } from '../core/solver';
import { createFlight, dirFromAngle, moveBy, starBounces } from '../core/sim';
import { ARENA, EGG_RADIUS, CORN_RADIUS, FOX_RADIUS, HEN_RADIUS, PORTAL_RADIUS, SNOW_RADIUS, FLOWER_RADIUS, buildWorld, curveOutline, type StageDef, type World } from '../core/stage';
import type { Vec2 } from '../core/vector';
import { STAGE_NOTES } from './stageNotes';
import { FENCE_REWORK_PENDING } from './fenceRework';
import { stageRow, type StageRow } from './difficulty';
import { stageObjects } from './objects';
import { ANALYSIS_STEP_DEG } from './rules';

/**
 * 스테이지 배치 그림 (SVG). 스테이지를 고친 뒤 "수정 전 → 후"를 사용자에게 보여주려고 만든다.
 * 풀이기를 쓰므로 게임 장면에서는 불러오지 않는다. 실행은 `tests/stageDiagram.test.ts` (npm run stage:diagram).
 */

/** 한 판의 그림에 쓸 분석 결과 */
export interface DiagramData {
  readonly stage: StageDef;
  readonly analysis: StageAnalysis;
  readonly row: StageRow;
  /** ★3 해법 경로 (★3 각도 중 가장 넓은 구간의 가운데). 각 선분은 포탈을 지날 때 끊긴다 */
  readonly star3Path: Vec2[][] | null;
  readonly star3Deg: number | null;
  /** ★3은 아니지만 클리어되는 가장 넓은 구간의 경로 (클리어가 쉬운지 보려는 것) */
  readonly clearPath: Vec2[][] | null;
  readonly clearDeg: number | null;
  /** 경로의 튕김 지점 */
  readonly star3Bounces: Vec2[];
}

const MAX_MOVES = 64;

/** 한 각도로 쏜 결과: 별점 튕김 수(클리어 못 하면 null)와 경로 */
const shoot = (world: World, rad: number, withPath: boolean): { score: number | null; legs: Vec2[][]; bounces: Vec2[] } => {
  const { stage } = world;
  let f = createFlight(stage.launch, dirFromAngle(rad), stage.bounceLimit);
  const legs: Vec2[][] = [[stage.launch]];
  const bounces: Vec2[] = [];
  for (let i = 0; i < MAX_MOVES && f.status === 'flying'; i++) {
    const res = moveBy(f, world, 100_000, withPath);
    f = res.flight;
    if (!withPath) continue;
    for (const e of res.events) {
      const leg = legs[legs.length - 1]!;
      if (e.kind === 'portal') {
        leg.push(e.from);
        legs.push([e.to]);
      } else if (e.kind === 'bounce') {
        leg.push(e.point);
        if (!e.free) bounces.push(e.point);
      } else if (e.kind === 'cleared' || e.kind === 'vanished') leg.push(e.point);
    }
  }
  return { score: f.status === 'cleared' ? starBounces(f) : null, legs, bounces };
};

/** flags에서 가장 긴 연속 구간의 가운데 각도(°). 없으면 null */
const widestMiddle = (flags: readonly boolean[], stepDeg: number): number | null => {
  let best: [number, number] | null = null;
  let start: number | null = null;
  for (let i = 0; i <= flags.length; i++) {
    const on = i < flags.length && flags[i];
    if (on && start === null) start = i;
    if (!on && start !== null) {
      if (!best || i - start > best[1] - best[0]) best = [start, i];
      start = null;
    }
  }
  return best ? ((best[0] + best[1] - 1) / 2) * stepDeg : null;
};

export const diagramData = (stage: StageDef): DiagramData => {
  const analysis = analyzeStage(stage, ANALYSIS_STEP_DEG);
  const row = stageRow(stage, analysis, STAGE_NOTES, FENCE_REWORK_PENDING);
  const world = buildWorld(stage);
  const n = Math.round(360 / ANALYSIS_STEP_DEG);
  const star3: boolean[] = [];
  const clearOnly: boolean[] = [];
  for (let i = 0; i < n; i++) {
    const { score } = shoot(world, (i * ANALYSIS_STEP_DEG * Math.PI) / 180, false);
    star3.push(score !== null && score <= stage.designMinBounces);
    clearOnly.push(score !== null && score > stage.designMinBounces);
  }
  const s3 = widestMiddle(star3, ANALYSIS_STEP_DEG);
  const cl = widestMiddle(clearOnly, ANALYSIS_STEP_DEG);
  const s3Shot = s3 === null ? null : shoot(world, (s3 * Math.PI) / 180, true);
  const clShot = cl === null ? null : shoot(world, (cl * Math.PI) / 180, true);
  return {
    stage,
    analysis,
    row,
    star3Path: s3Shot?.legs ?? null,
    star3Deg: s3,
    clearPath: clShot?.legs ?? null,
    clearDeg: cl,
    star3Bounces: s3Shot?.bounces ?? [],
  };
};

// ---- SVG ----

const esc = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const r1 = (v: number): string => (Math.round(v * 10) / 10).toString();
const pts = (ps: readonly Vec2[]): string => ps.map((p) => `${r1(p.x)},${r1(p.y)}`).join(' ');

const COLORS = {
  bg: '#fdf6e3',
  wall: '#8d6e63',
  trampoline: '#29b6f6',
  straw: '#fbc02d',
  fence: '#d7b899',
  portal: '#8e24aa',
  corn: '#ffd600',
  fox: '#ef6c00',
  snow: '#e3f2fd',
  vine: '#2e7d32',
  flower: '#f48fb1',
  egg: '#ffffff',
  launch: '#43a047',
  star3: '#e53935',
  clear: '#1e88e5',
} as const;

const circle = (c: Vec2, r: number, fill: string, stroke = '#5d4037', sw = 3): string =>
  `<circle cx="${r1(c.x)}" cy="${r1(c.y)}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const label = (c: Vec2, text: string, size = 30, fill = '#3e2723'): string =>
  `<text x="${r1(c.x)}" y="${r1(c.y + size * 0.35)}" font-size="${size}" font-weight="700" text-anchor="middle" fill="${fill}">${esc(text)}</text>`;

/** 논리 좌표(720×1560)의 플레이 영역 안쪽 그림. 바깥 변환은 호출한 쪽이 한다 */
const stageBody = (d: DiagramData): string => {
  const s = d.stage;
  const out: string[] = [];
  out.push(`<rect x="${ARENA.x}" y="${ARENA.y}" width="${ARENA.w}" height="${ARENA.h}" fill="${COLORS.bg}" stroke="${COLORS.wall}" stroke-width="12"/>`);
  for (const b of s.blocks) {
    const fill = b.type === 'wall' ? COLORS.wall : COLORS[b.type];
    const extra = b.type === 'fence' ? ' stroke="#8d6e63" stroke-width="4" stroke-dasharray="14 8"' : b.type === 'straw' ? ' stroke="#f57f17" stroke-width="4"' : '';
    out.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="${fill}"${extra}/>`);
  }
  for (const cv of s.curves) out.push(`<polygon points="${pts(curveOutline(cv))}" fill="${COLORS.wall}" stroke="#5d4037" stroke-width="3"/>`);
  s.portals.forEach((p) => {
    out.push(circle(p.a, PORTAL_RADIUS, COLORS.portal, '#4a148c'));
    out.push(circle(p.b, PORTAL_RADIUS, COLORS.portal, '#4a148c'));
  });
  for (const c of s.corns) out.push(circle(c, CORN_RADIUS, COLORS.corn, '#f9a825'));
  for (const f of s.foxes) out.push(circle(f, FOX_RADIUS, COLORS.fox, '#bf360c'));
  for (const f of s.snows) out.push(circle(f, SNOW_RADIUS, COLORS.snow, '#64b5f6'));
  for (const f of s.flowers) out.push(circle(f, FLOWER_RADIUS, COLORS.flower, '#ad1457'));
  out.push(circle(s.egg, EGG_RADIUS, COLORS.egg, '#ff8f00', 5));
  out.push(circle(s.launch, HEN_RADIUS, COLORS.launch, '#1b5e20'));
  const drawPath = (legs: Vec2[][] | null, color: string, dash: string): void => {
    if (!legs) return;
    for (const leg of legs) if (leg.length > 1) out.push(`<polyline points="${pts(leg)}" fill="none" stroke="${color}" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"${dash}/>`);
  };
  // 100 단위 눈금
  for (let x = 100; x <= 600; x += 100) out.push(`<line x1="${x}" y1="${ARENA.y}" x2="${x}" y2="${ARENA.y + ARENA.h}" stroke="#000" opacity="0.1" stroke-width="2"/>`, label({ x, y: ARENA.y + ARENA.h - 18 }, String(x), 20, '#8d6e63'));
  for (let y = 300; y <= 1300; y += 100) out.push(`<line x1="${ARENA.x}" y1="${y}" x2="${ARENA.x + ARENA.w}" y2="${y}" stroke="#000" opacity="0.1" stroke-width="2"/>`, label({ x: ARENA.x + 30, y: y - 12 }, String(y), 20, '#8d6e63'));
  drawPath(d.clearPath, COLORS.clear, ' stroke-dasharray="20 14" opacity="0.8"');
  drawPath(d.star3Path, COLORS.star3, '');
  d.star3Bounces.forEach((p, i) => out.push(circle(p, 16, '#fff', COLORS.star3, 5), label(p, String(i + 1), 20, COLORS.star3)));
  // 물체 이름 (편집기와 같은 이름). 경로에 가리지 않게 마지막에 쓴다
  for (const o of stageObjects(s)) {
    const x = o.x + (o.w ?? 0) / 2;
    const y = o.y + (o.h ?? 0) / 2;
    out.push(`<text x="${r1(x)}" y="${r1(o.kind === 'corn' ? y - 28 : y + 8)}" font-size="24" font-weight="700" text-anchor="middle" fill="#212121" stroke="#fff" stroke-width="5" paint-order="stroke">${esc(o.name)}</text>`);
  }
  return out.join('\n');
};

const LEVEL_MARK: Record<StageRow['level'], string> = { ok: '✔ 목표 충족', target: '△ 목표 미달', floor: '✖ 하한 미달' };

/** 패널 아래에 적는 요약 줄 */
export const summaryLines = (d: DiagramData): string[] => [
  `${d.row.gimmicks}`,
  `B ${d.row.minBounces} / N ${d.row.bounceLimit}`,
  `★3 폭 ${d.row.star3Deg.toFixed(1)}° · 클리어 폭 ${d.row.clearDeg.toFixed(1)}°`,
  `${LEVEL_MARK[d.row.level]} (★3/클리어 ${d.row.clearDeg > 0 ? Math.round((d.row.star3Deg / d.row.clearDeg) * 100) : 0}%)`,
];

const PANEL_SCALE = 0.62;
const PANEL_W = Math.round((ARENA.w + 40) * PANEL_SCALE);
const PANEL_H = Math.round((ARENA.h + 40) * PANEL_SCALE);
const GAP = 24;
const HEAD = 96;
const FOOT = 190;

const panel = (title: string, d: DiagramData | null, x: number): string => {
  const parts: string[] = [`<text x="${x + PANEL_W / 2}" y="${HEAD - 14}" font-size="26" font-weight="700" text-anchor="middle" fill="#3e2723">${esc(title)}</text>`];
  if (!d) {
    parts.push(`<rect x="${x}" y="${HEAD}" width="${PANEL_W}" height="${PANEL_H}" fill="#eee" stroke="#bbb"/>`, `<text x="${x + PANEL_W / 2}" y="${HEAD + PANEL_H / 2}" font-size="28" text-anchor="middle" fill="#888">없음 (새로 만든 판)</text>`);
    return parts.join('\n');
  }
  parts.push(`<g transform="translate(${x} ${HEAD}) scale(${PANEL_SCALE}) translate(${20 - ARENA.x} ${20 - ARENA.y})">${stageBody(d)}</g>`);
  summaryLines(d).forEach((t, i) => parts.push(`<text x="${x + 6}" y="${HEAD + PANEL_H + 28 + i * 26}" font-size="20" fill="#3e2723">${esc(t)}</text>`));
  return parts.join('\n');
};

/** 수정 전 · 후 비교 그림. before가 null이면 새로 만든 판 */
export const compareSvg = (id: number, before: DiagramData | null, after: DiagramData, afterTitle = '수정 후'): string => {
  const contentW = PANEL_W * 2 + GAP + 40;
  const contentH = HEAD + PANEL_H + FOOT;
  // 캔버스를 정사각형으로 둔다 (맥 미리보기로 PNG를 만들 때 비율이 다르면 잘린다). 내용은 가운데 위쪽에 둔다.
  const side = Math.max(contentW, contentH);
  const dx = Math.round((side - contentW) / 2);
  const legendY = contentH - 30;
  const legend = `<g font-size="16" fill="#3e2723"><line x1="20" y1="${legendY}" x2="70" y2="${legendY}" stroke="${COLORS.star3}" stroke-width="8"/><text x="78" y="${legendY + 6}">★3 해법 경로 (가장 넓은 구간 가운데) · 숫자는 튕김 순서</text><line x1="${contentW - 380}" y1="${legendY}" x2="${contentW - 330}" y2="${legendY}" stroke="${COLORS.clear}" stroke-width="8" stroke-dasharray="14 10"/><text x="${contentW - 322}" y="${legendY + 6}">★3 아닌 클리어 경로</text></g>`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}" font-family="'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',sans-serif">`,
    `<rect width="${side}" height="${side}" fill="#fff"/>`,
    `<g transform="translate(${dx} 0)">`,
    `<text x="20" y="34" font-size="30" font-weight="700" fill="#3e2723">${id}번 스테이지</text>`,
    panel('수정 전', before, 20),
    panel(afterTitle, after, 20 + PANEL_W + GAP),
    legend,
    '</g>',
    '</svg>',
  ].join('\n');
};

/** 바뀐 필드를 문장으로. 좌표 단위는 논리 좌표 */
export const changeLines = (before: StageDef | null, after: StageDef): string[] => {
  if (!before) return ['새로 만든 스테이지'];
  const keys = ['bounceLimit', 'designMinBounces', 'requiresCorn', 'launch', 'egg', 'blocks', 'curves', 'portals', 'corns', 'foxes', 'snows', 'flowers'] as const;
  const out: string[] = [];
  for (const k of keys) {
    const a = JSON.stringify(before[k]);
    const b = JSON.stringify(after[k]);
    if (a !== b) out.push(`${k}: ${a} → ${b}`);
  }
  return out.length ? out : ['배치 변경 없음'];
};
