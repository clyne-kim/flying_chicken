import { it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { analyzeStage, hasTwoShotFenceSolution } from '../src/core/solver';
import { parseStage, type RawStage } from '../src/stages/loadStages';

/**
 * 레벨 자동 탐색 도구. 스테이지 틀(template)의 일부 좌표를 무작위로 바꿔 가며
 * 목표(B, N, 1발 클리어 각도 범위, 옥수수 필수 등)를 만족하는 배치를 찾는다.
 *   LEVEL_SEARCH=templates.json npm run level:search
 * 결과는 templates.out.json (틀마다 조건을 만족한 후보 상위 3개). LEVEL_SEARCH가 없으면 건너뛴다.
 *
 * 틀 형식: { id, N, B, requiresCorn?, want, tries?, base: RawStage(일부), vary: { "경로": 범위 } }
 *  - 경로 예: "egg", "blocks.0.x", "portals.0.a", "corns.0", "foxes.1"
 *  - 범위: 숫자 하나면 [min,max], 좌표면 [[xmin,xmax],[ymin,ymax]] (10 단위로 반올림)
 *  - want: 원하는 1발 클리어 각도 수 (0.25° 간격 기준). 가까울수록 좋은 후보
 */
interface Template {
  id: number;
  N: number;
  B: number;
  requiresCorn?: boolean;
  want: number;
  tries?: number;
  newGimmick?: string | null;
  note?: string;
  base: Omit<RawStage, 'id' | 'bounceLimit' | 'designMinBounces'>;
  vary: Record<string, [number, number] | [[number, number], [number, number]]>;
}

const input = process.env.LEVEL_SEARCH;

const rand = (lo: number, hi: number) => Math.round((lo + Math.random() * (hi - lo)) / 10) * 10;

/** 물체(알 · 포탈 · 옥수수 · 여우)끼리, 벽, 발사 위치와 충분히 떨어져 있는지 (겹쳐 보이지 않게) */
const wellSpaced = (r: RawStage): boolean => {
  const launch: [number, number] = r.launch ?? [360, 1270];
  const pts: { p: [number, number]; r: number }[] = [
    { p: r.egg, r: 50 },
    ...(r.portals ?? []).flatMap((q) => [
      { p: q.a, r: 50 },
      { p: q.b, r: 50 },
    ]),
    ...(r.corns ?? []).map((p) => ({ p, r: 30 })),
    ...(r.foxes ?? []).map((p) => ({ p, r: 50 })),
  ];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    if (Math.hypot(a.p[0] - launch[0], a.p[1] - launch[1]) < a.r + 140) return false;
    for (let j = i + 1; j < pts.length; j++) {
      const b = pts[j]!;
      if (Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) < a.r + b.r + 30) return false;
    }
    for (const bl of r.blocks ?? []) {
      const dx = Math.max(bl.x - a.p[0], 0, a.p[0] - (bl.x + bl.w));
      const dy = Math.max(bl.y - a.p[1], 0, a.p[1] - (bl.y + bl.h));
      if (Math.hypot(dx, dy) < a.r + 10) return false;
    }
  }
  return true;
};

const setPath = (obj: Record<string, unknown>, path: string, value: unknown) => {
  const keys = path.split('.');
  let cur: Record<string, unknown> = obj;
  for (let i = 0; i < keys.length - 1; i++) cur = cur[keys[i]!] as Record<string, unknown>;
  cur[keys.at(-1)!] = value;
};

it.skipIf(!input)(
  'level search',
  () => {
    const templates = JSON.parse(readFileSync(input!, 'utf8')) as Template[];
    const out = templates.map((t) => {
      const found: { raw: RawStage; one: number; noCorn: number }[] = [];
      for (let k = 0; k < (t.tries ?? 300); k++) {
        const raw = JSON.parse(JSON.stringify(t.base)) as Record<string, unknown>;
        for (const [path, range] of Object.entries(t.vary)) {
          const v = Array.isArray(range[0])
            ? [rand(...(range as [[number, number], [number, number]])[0]), rand(...(range as [[number, number], [number, number]])[1])]
            : rand(...(range as [number, number]));
          setPath(raw, path, v);
        }
        const r = {
          id: t.id,
          bounceLimit: t.N,
          designMinBounces: t.B,
          requiresCorn: t.requiresCorn ?? false,
          ...raw,
        } as RawStage;
        if (!wellSpaced(r)) continue;
        let stage;
        try {
          stage = parseStage(r);
        } catch {
          continue;
        }
        const a = analyzeStage(stage, 0.25);
        if (a.minBounces !== t.B || a.directHit || a.oneShotAngles === 0) continue;
        if (t.requiresCorn && a.oneShotAnglesWithoutCorn !== 0) continue;
        found.push({ raw: r, one: a.oneShotAngles, noCorn: a.oneShotAnglesWithoutCorn });
      }
      found.sort((x, y) => Math.abs(x.one - t.want) - Math.abs(y.one - t.want));
      const top: { raw: RawStage; one: number; fence2: boolean | null }[] = [];
      for (const f of found) {
        if (top.length >= 3) break;
        const stage = parseStage(f.raw);
        const hasFence = stage.blocks.some((b) => b.type === 'fence');
        const fence2 = hasFence ? hasTwoShotFenceSolution(stage, 0.5) : null;
        if (hasFence && !fence2) continue;
        top.push({ raw: { ...f.raw, newGimmick: t.newGimmick ?? null, note: t.note } as RawStage, one: f.one, fence2 });
      }
      return { id: t.id, candidates: found.length, top };
    });
    writeFileSync(input!.replace(/\.json$/, '.out.json'), JSON.stringify(out, null, 1));
  },
  3_600_000,
);
