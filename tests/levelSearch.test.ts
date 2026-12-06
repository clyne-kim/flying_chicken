import { it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { CORE_ONLY, analyzeStage } from '../src/core/solver';
import { curveOutline, curveSegments, type StageDef } from '../src/core/stage';
import { parseStage, type RawStage } from '../src/stages/loadStages';

/**
 * 레벨 자동 탐색 도구. 스테이지 틀(template)의 일부 좌표를 무작위로 바꿔 가며
 * 목표(B, N, ★3 각도 범위, ★3에 옥수수 필요 등)를 만족하는 배치를 찾는다.
 *   LEVEL_SEARCH=templates.json npm run level:search
 * 결과는 templates.out.json (틀마다 조건을 만족한 후보 상위 3개). LEVEL_SEARCH가 없으면 건너뛴다.
 *
 * 틀 형식: { id, N, B, requiresCorn?, want, tries?, base: RawStage(일부), vary: { "경로": 범위 } }
 *  - 경로 예: "egg", "blocks.0.x", "portals.0.a", "corns.0", "foxes.1", "curves.0.c", "curves.0.r", "curves.1.from"
 *  - 범위: 숫자 하나면 [min,max], 좌표면 [[xmin,xmax],[ymin,ymax]] (10 단위로 반올림)
 *  - N은 B + 2 이상 (별 3단계가 모두 나오도록, GDD 5.1)
 *  - want: 원하는 ★3 각도 수 (0.25° 간격 기준). 가까울수록 좋은 후보
 */
interface Template {
  id: number;
  N: number;
  B: number;
  requiresCorn?: boolean;
  want: number;
  tries?: number;
  /** 이 틀만 하한을 더 높인다 (0.25° 간격 칸 수). 쉬운 판을 찾을 때 */
  /** true면 울타리 규칙(규칙 5)을 확인하지 않는다. 재배치 대기 목록에 남겨 둘 쉬운 판용 */
  skipFenceRule?: boolean;
  /** true면 우물(포탈)을 없앴을 때 클리어도 ★3도 안 되는 배치만 찾는다 */
  portalRequired?: boolean;
  minClear?: number;
  minStar3?: number;
  newGimmick?: string | null;
  note?: string;
  base: Omit<RawStage, 'id' | 'bounceLimit' | 'designMinBounces'>;
  vary: Record<string, [number, number] | [[number, number], [number, number]]>;
}

const input = process.env.LEVEL_SEARCH;
/** 0.25° 간격으로 센 칸 수. 하한(느슨한 안전선): 16칸 = 약 4°, 3칸 = 약 0.75°. 목표 기준은 클리어 약 6° · ★3의 2배라 want로 가깝게 고른다 */
const MIN_CLEAR_SAMPLES = 16;
const MIN_STAR3_SAMPLES = 3;

const rand = (lo: number, hi: number) => Math.round((lo + Math.random() * (hi - lo)) / 10) * 10;

const distToSegment = (p: [number, number], a: { x: number; y: number }, b: { x: number; y: number }): number => {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p[0] - a.x) * abx + (p[1] - a.y) * aby) / (abx * abx + aby * aby)));
  return Math.hypot(p[0] - (a.x + abx * t), p[1] - (a.y + aby * t));
};

/** 점에서 곡면 지형까지의 거리 (곡면 안이면 0) */
const distToCurves = (stage: StageDef, p: [number, number]): number => {
  let best = Infinity;
  for (const cv of stage.curves) {
    if (cv.shape === 'circle' && Math.hypot(p[0] - cv.c.x, p[1] - cv.c.y) < cv.r) return 0;
    for (const s of curveSegments(cv)) best = Math.min(best, distToSegment(p, s.a, s.b));
  }
  return best;
};

/** 곡면 지형이 블록과 겹치거나 너무 붙어 있지 않은지 */
const curvesClear = (stage: StageDef): boolean =>
  stage.curves.every((cv) =>
    curveOutline(cv).every((q) =>
      stage.blocks.every((bl) => {
        const dx = Math.max(bl.x - q.x, 0, q.x - (bl.x + bl.w));
        const dy = Math.max(bl.y - q.y, 0, q.y - (bl.y + bl.h));
        return Math.hypot(dx, dy) >= 24;
      }),
    ),
  );

/** 물체(알 · 포탈 · 옥수수 · 여우)끼리, 벽, 곡면, 발사 위치와 충분히 떨어져 있는지 (겹쳐 보이지 않게) */
const wellSpaced = (r: RawStage, stage: StageDef): boolean => {
  if (!curvesClear(stage)) return false;
  if (distToCurves(stage, r.launch ?? [360, 1270]) < 34 + 60) return false;
  const launch: [number, number] = r.launch ?? [360, 1270];
  const pts: { p: [number, number]; r: number }[] = [
    { p: r.egg, r: 50 },
    ...(r.portals ?? []).flatMap((q) => [
      { p: q.a, r: 50 },
      { p: q.b, r: 50 },
    ]),
    ...(r.corns ?? []).map((p) => ({ p, r: 30 })),
    ...(r.foxes ?? []).map((p) => ({ p, r: 50 })),
    ...(r.snows ?? []).map((p) => ({ p, r: 40 })),
  ];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    if (Math.hypot(a.p[0] - launch[0], a.p[1] - launch[1]) < a.r + 140) return false;
    for (let j = i + 1; j < pts.length; j++) {
      const b = pts[j]!;
      if (Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) < a.r + b.r + 30) return false;
    }
    if (distToCurves(stage, a.p) < a.r + 10) return false;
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
      const found: { raw: RawStage; star3: number; clear: number }[] = [];
      /** 탈락 사유별 개수. 후보가 0개일 때 어느 조건에서 걸리는지 바로 보려는 것 (결과 JSON의 rejects) */
      const rejects: Record<string, number> = {};
      const reject = (why: string) => {
        rejects[why] = (rejects[why] ?? 0) + 1;
      };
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
        let stage;
        try {
          stage = parseStage(r);
        } catch {
          reject('1 배치 오류(parse)');
          continue;
        }
        if (!wellSpaced(r, stage)) {
          reject('2 물체 간격(wellSpaced)');
          continue;
        }
        // 1단계: 핵심 스캔(free · real) 둘만 돌려 싸게 거른다. 우물 · 옥수수 · 울타리 스캔은 1단계를 통과한 후보에만 돌린다.
        const a = analyzeStage(stage, 0.25, CORE_ONLY);
        if (a.minBounces !== t.B) {
          reject('3 최소 튕김이 B와 다름');
          continue;
        }
        if (a.directHit) {
          reject('4 직선으로 바로 맞힘');
          continue;
        }
        if (a.star3Angles === 0 || a.clearAngles <= a.star3Angles) {
          reject('5 ★3 없음 또는 클리어 폭이 ★3 폭 이하');
          continue;
        }
        // 난이도 폭 하한 (GDD 5.3 규칙 8, 엄격한 규칙이 아닌 안전선): 클리어 약 4° 이상 · ★3 폭의 1.5배 이상, ★3 약 0.75° 이상
        if (a.clearAngles < (t.minClear ?? MIN_CLEAR_SAMPLES) || a.clearAngles < 1.5 * a.star3Angles || a.star3Angles < (t.minStar3 ?? MIN_STAR3_SAMPLES)) {
          reject('6 각도 폭 하한 미달');
          continue;
        }
        // 2단계: 1단계를 통과한 후보만 필요한 추가 스캔을 돌린다.
        const checkFence = !t.skipFenceRule && stage.blocks.some((b) => b.type === 'fence');
        const x =
          t.portalRequired || t.requiresCorn || checkFence
            ? analyzeStage(stage, 0.25, { ...CORE_ONLY, portal: !!t.portalRequired, corn: !!t.requiresCorn, fenceAsWall: checkFence })
            : a;
        if (t.portalRequired && (x.clearAnglesWithoutPortal !== 0 || x.star3AnglesWithoutPortal !== 0)) {
          reject('7 우물 없이도 클리어됨');
          continue;
        }
        if (t.requiresCorn && x.star3AnglesWithoutCorn !== 0) {
          reject('8 옥수수 없이도 ★3');
          continue;
        }
        // 울타리 스테이지: 울타리를 부숴야만 ★3 (GDD 5.3 규칙 5)
        if (checkFence && x.minBouncesFenceAsWall !== null && x.minBouncesFenceAsWall <= t.B) {
          reject('9 울타리를 안 부숴도 ★3 (규칙 5)');
          continue;
        }
        found.push({ raw: r, star3: a.star3Angles, clear: a.clearAngles });
      }
      found.sort((x, y) => Math.abs(x.star3 - t.want) - Math.abs(y.star3 - t.want));
      const top = found
        .slice(0, 3)
        .map((f) => ({ raw: { ...f.raw, newGimmick: t.newGimmick ?? null, note: t.note } as RawStage, star3: f.star3, clear: f.clear }));
      return { id: t.id, candidates: found.length, rejects: Object.fromEntries(Object.entries(rejects).sort()), top };
    });
    writeFileSync(input!.replace(/\.json$/, '.out.json'), JSON.stringify(out, null, 1));
  },
  3_600_000,
);
