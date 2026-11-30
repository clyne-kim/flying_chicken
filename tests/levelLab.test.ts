import { it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { analyzeStage, bouncesToClear } from '../src/core/solver';
import { createFlight, dirFromAngle, moveBy } from '../src/core/sim';
import { buildWorld } from '../src/core/stage';
import { parseStage, type RawStage } from '../src/stages/loadStages';

/**
 * 레벨 디자인 실험 도구. 후보 스테이지 JSON을 분석해 최소 튕김과 대표 해법 경로를 출력한다.
 *   LEVEL_LAB=candidates.json npm run level:lab
 * 결과는 candidates.out.json에 저장된다. LEVEL_LAB이 없으면 건너뛴다.
 */
const input = process.env.LEVEL_LAB;

it.skipIf(!input)('level lab', () => {
  const raws = JSON.parse(readFileSync(input!, 'utf8')) as RawStage[];
  const out = raws.map((r) => {
    const s = parseStage(r);
    const a = analyzeStage(s, 0.1);
    // 최소 해법 각도 중 가장 긴 연속 구간의 가운데 각도 → 경로
    let best: [number, number] = [0, 0];
    let run: number | null = null;
    for (let i = 0; i <= 3600; i++) {
      const ok = i < 3600 && bouncesToClear(s, (i * 0.1 * Math.PI) / 180) === a.minBounces;
      if (ok && run === null) run = i;
      if (!ok && run !== null) { if (i - run > best[1] - best[0]) best = [run, i]; run = null; }
    }
    const deg = ((best[0] + best[1]) / 2) * 0.1;
    const world = buildWorld({ ...s, corns: [] });
    let f = createFlight(s.launch, dirFromAngle((deg * Math.PI) / 180), 8);
    const pts: number[][] = [];
    for (let k = 0; k < 20 && f.status === 'flying'; k++) {
      const res = moveBy(f, world, 100000, true);
      f = res.flight;
      for (const e of res.events) if ('point' in e) pts.push([Math.round(e.point.x), Math.round(e.point.y)]);
    }
    return { id: r.id, N: r.bounceLimit, B: a.minBounces, Bexact: a.minBouncesExact, Bwall: a.minBouncesTrampolineAsWall, direct: a.directHit, clear: a.clearAngles, star3: a.star3Angles, noCorn: a.star3AnglesWithoutCorn, width: (best[1] - best[0]) * 0.1, deg, path: pts };
  });
  writeFileSync(input!.replace(/\.json$/, '.out.json'), JSON.stringify(out, null, 1));
}, 600_000);
