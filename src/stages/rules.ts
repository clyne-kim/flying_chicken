import { MAX_PORTAL_PASSES, createFlight, dirFromAngle, moveBy } from '../core/sim';
import { analyzeStage, type StageAnalysis } from '../core/solver';
import { FLOWER_RADIUS, HEN_RADIUS, MAX_BOUNCE_LIMIT, buildWorld, curveSegments, type GimmickId, type StageDef } from '../core/stage';
import { length, sub, vec, type Vec2 } from '../core/vector';
import { stageObjects } from './objects';

/**
 * 스테이지 설계 규칙 (GDD 4.2, 5.3, 5.5). 작업본과 게시본의 검증(CI)이 같은 판정을 쓴다.
 * 각 함수는 어긴 규칙을 문장으로 돌려주며, 빈 배열이면 통과다.
 * 풀이기를 쓰므로 게임 장면에서는 불러오지 않는다.
 */
export const ANALYSIS_STEP_DEG = 0.1;

/** 새 기믹이 처음 나오는 스테이지 (GDD 4.2.1) */
export const GIMMICK_INTROS: readonly (readonly [number, GimmickId])[] = [
  [4, 'trampoline'],
  [7, 'straw'],
  [10, 'fence'],
  [13, 'portal'],
  [16, 'corn'],
  [19, 'fox'],
  [31, 'snow'],
  [61, 'flower'],
];

/** 31스테이지부터의 각도 폭 하한 (GDD 5.3 규칙 8). 0.1° 간격 칸 수 */
export const WIDTH_FLOOR = { fromStage: 31, clear: 40, clearOverStar3: 1.5, star3: 8 } as const;

/** 우물(포탈)이 없으면 클리어되지 않아야 하는 스테이지. 나머지 우물 판은 아직 이 규칙을 따르지 않는다 */
export const PORTAL_REQUIRED: ReadonlySet<number> = new Set([56]);

/** 꽃 스위치가 없으면 클리어되지 않아야 하는 스테이지 (소개 판 61은 newGimmick으로 확인한다) */
export const FLOWER_REQUIRED: ReadonlySet<number> = new Set([62, 65, 66, 67, 68, 70]);

/** 스테이지에 쓰인 기믹 */
export const gimmicksOf = (s: StageDef): Set<GimmickId> => {
  const set = new Set<GimmickId>();
  for (const b of s.blocks) if (b.type === 'vine') set.add('flower');
  for (const b of s.blocks) if (b.type !== 'wall' && b.type !== 'vine') set.add(b.type);
  if (s.portals.length) set.add('portal');
  if (s.corns.length) set.add('corn');
  if (s.foxes.length) set.add('fox');
  if (s.snows.length) set.add('snow');
  if (s.flowers.length) set.add('flower');
  return set;
};

/** 1..N 번호, 30~90개 */
export const numberingProblems = (stages: readonly StageDef[]): string[] => {
  const out: string[] = [];
  if (stages.length < 30 || stages.length > 90) out.push(`스테이지 수 ${stages.length}개 (30~90개여야 함)`);
  stages.forEach((s, i) => {
    if (s.id !== i + 1) out.push(`${i + 1}번째 스테이지의 번호가 ${s.id}`);
  });
  return out;
};

/** 새 기믹은 정해진 스테이지에서 소개한다 */
export const gimmickIntroProblems = (stages: readonly StageDef[]): string[] => {
  const actual = stages.filter((s) => s.newGimmick).map((s) => `${s.id}:${s.newGimmick}`);
  // 아직 만들지 않은 번호(예: 게시본이 60개일 때의 61)의 소개는 기대하지 않는다
  const expected = GIMMICK_INTROS.filter(([id]) => id <= stages.length).map(([id, g]) => `${id}:${g}`);
  return actual.join() === expected.join() ? [] : [`기믹 소개가 ${actual.join(', ')} (정해진 값: ${expected.join(', ')})`];
};

/** 이미 소개한 기믹만 쓰고, 소개 스테이지에는 그 기믹이 있다 */
export const gimmickOrderProblems = (stages: readonly StageDef[]): string[] => {
  const out: string[] = [];
  const known = new Set<GimmickId>();
  for (const s of stages) {
    if (s.newGimmick) known.add(s.newGimmick);
    for (const g of gimmicksOf(s)) if (!known.has(g)) out.push(`${s.id}번: 아직 소개하지 않은 기믹 ${g}`);
    if (s.newGimmick && !gimmicksOf(s).has(s.newGimmick)) out.push(`${s.id}번: 소개 기믹 ${s.newGimmick}이 없음`);
  }
  return out;
};

const distanceToSegment = (p: Vec2, a: Vec2, b: Vec2): number => {
  const ab = sub(b, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / (ab.x * ab.x + ab.y * ab.y)));
  return length(sub(p, vec(a.x + ab.x * t, a.y + ab.y * t)));
};

/** 곡면 지형은 발사 위치 · 알 · 기믹과 떨어져 있다 (GDD 4.2.4) */
export const curveSpacingProblems = (s: StageDef): string[] => {
  const things = [s.launch, s.egg, ...s.portals.flatMap((p) => [p.a, p.b]), ...s.corns, ...s.foxes, ...s.snows, ...s.flowers];
  const tooClose = s.curves.some((cv) =>
    things.some(
      (p) =>
        (cv.shape === 'circle' && length(sub(p, cv.c)) <= cv.r + HEN_RADIUS) ||
        curveSegments(cv).some((seg) => distanceToSegment(p, seg.a, seg.b) <= HEN_RADIUS),
    ),
  );
  return tooClose ? ['곡면 지형이 발사 위치 · 알 · 기믹에 너무 가까움'] : [];
};

/** 번호를 읽었을 때 받침이 있으면 (영 · 일 · 삼 · 육 · 칠 · 팔) 과 · 이, 없으면 와 · 가 */
const hasFinal = (name: string): boolean => '013678'.includes(name.slice(-1));
const spacingLine = (a: string, b: string, distance: number, min: number): string =>
  `${a}${hasFinal(a) ? '과' : '와'} ${b}${hasFinal(b) ? '이' : '가'} ${Math.floor(distance)}px 거리 (${min}px보다 멀어야 함)`;

/**
 * 우물 반복 금지: 어느 방향으로 쏴도 우물 통과 상한(MAX_PORTAL_PASSES)에 걸리지 않아야 한다.
 * 상한이 없는 이전 앱도 스테이지 파일을 받으며, 그 앱에서는 반복이 끝나지 않는다.
 */
export const portalLoopProblems = (s: StageDef): string[] => {
  if (s.portals.length === 0) return [];
  const world = buildWorld(s);
  const samples = Math.round(360 / ANALYSIS_STEP_DEG);
  for (let i = 0; i < samples; i++) {
    let flight = createFlight(s.launch, dirFromAngle((i * ANALYSIS_STEP_DEG * Math.PI) / 180), s.bounceLimit);
    for (let k = 0; k < 40 && flight.status === 'flying'; k++) {
      const moved = moveBy(flight, world, 5000);
      flight = moved.flight;
      if (moved.events.some((e) => e.kind === 'vanished' && e.cause === 'portal')) {
        return [`우물을 ${MAX_PORTAL_PASSES}번 넘게 반복하는 발사가 있음 (발사 각도 ${(i * ANALYSIS_STEP_DEG).toFixed(1)}°)`];
      }
    }
  }
  return [];
};

/**
 * 꽃의 간격 (GDD 4.2.2). 거리는 덩굴 문까지는 꽃 중심에서 문 테두리까지, 꽃끼리는 중심 사이다.
 * - 덩굴 문: 가까우면 문 자리에 있는 채로 문이 닫혀 엄마닭이 덩굴 안에 갇힌 모습이 된다
 * - 다른 꽃: 닿는 범위가 겹치면 한 번 지나가며 열렸다가 바로 닫혀 고장처럼 보인다
 * 물체 이름은 배치 그림 · 편집기와 같은 stageObjects를 따른다.
 */
export const flowerSpacingProblems = (s: StageDef): string[] => {
  const doorMin = FLOWER_RADIUS + 2 * HEN_RADIUS;
  const flowerMin = 2 * (FLOWER_RADIUS + HEN_RADIUS);
  const objects = stageObjects(s);
  const flowers = objects.filter((o) => o.kind === 'flower');
  const doors = objects.filter((o) => o.kind === 'vine');
  const out: string[] = [];
  flowers.forEach((f, i) => {
    for (const d of doors) {
      const distance = Math.hypot(Math.max(d.x - f.x, 0, f.x - d.x - d.w!), Math.max(d.y - f.y, 0, f.y - d.y - d.h!));
      if (distance <= doorMin) out.push(spacingLine(f.name, d.name, distance, doorMin));
    }
    for (const g of flowers.slice(i + 1)) {
      const distance = Math.hypot(f.x - g.x, f.y - g.y);
      if (distance <= flowerMin) out.push(spacingLine(f.name, g.name, distance, flowerMin));
    }
  });
  return out;
};

/** 모든 별 등급에 닿을 수 있게 B + 2 ≤ N ≤ 7 (GDD 5.1) */
export const bounceMarginProblems = (s: StageDef): string[] => {
  const out: string[] = [];
  if (s.bounceLimit > MAX_BOUNCE_LIMIT) out.push(`N ${s.bounceLimit}이 상한 ${MAX_BOUNCE_LIMIT}보다 큼`);
  if (s.bounceLimit < s.designMinBounces + 2) out.push(`N ${s.bounceLimit}은 B + 2 (${s.designMinBounces + 2}) 이상이어야 함`);
  return out;
};

/** 울타리 스테이지는 울타리를 부숴야 ★3 (GDD 5.3 규칙 5). 울타리를 일반 벽으로 세면 ★3이 안 되어야 한다 */
export const needsFenceBreak = (s: StageDef): boolean => {
  const a = analyzeStage(s, ANALYSIS_STEP_DEG);
  return a.minBouncesFenceAsWall === null || a.minBouncesFenceAsWall > s.designMinBounces;
};

export const hasFence = (s: StageDef): boolean => s.blocks.some((b) => b.type === 'fence');

/** 발사 각도 분석 결과에 대한 규칙. a는 ANALYSIS_STEP_DEG 간격으로 분석한 값 */
export const analysisProblems = (s: StageDef, a: StageAnalysis): string[] => {
  const out: string[] = [];
  if (a.minBounces !== s.designMinBounces) out.push(`실제 최소 튕김 ${a.minBounces ?? '없음'}, 설계값 B ${s.designMinBounces}`);
  if (a.star3Angles <= 0) out.push('★3 해법이 없음');
  if (a.clearAngles <= a.star3Angles) out.push('★3이 아닌 클리어 각도가 없음');
  if (s.id >= WIDTH_FLOOR.fromStage) {
    if (a.clearAngles < WIDTH_FLOOR.clear) out.push('클리어 각도 폭이 하한보다 좁음');
    if (a.clearAngles < WIDTH_FLOOR.clearOverStar3 * a.star3Angles) out.push(`클리어 폭이 ★3 폭의 ${WIDTH_FLOOR.clearOverStar3}배 미만`);
    if (a.star3Angles < WIDTH_FLOOR.star3) out.push('★3 각도 폭이 하한보다 좁음');
  }
  // 튜토리얼(1~3)과 눈옷 · 꽃 스위치 소개 판(눈더미 · 꽃을 지나 곧장 가는 모습을 보여준다) 외에는 직선으로 바로 맞힐 수 없음
  if (s.id > 3 && s.newGimmick !== 'snow' && s.newGimmick !== 'flower' && a.directHit) out.push('직선으로 바로 맞힐 수 있음');
  if (s.requiresCorn && a.star3AnglesWithoutCorn !== 0) out.push('옥수수 없이도 ★3이 됨');
  if (s.newGimmick === 'trampoline' && !(a.minBouncesTrampolineAsWall !== null && a.minBouncesTrampolineAsWall > s.designMinBounces)) {
    out.push('트램펄린 없이도 ★3이 됨');
  }
  // 눈더미가 있는 판은 눈옷을 써야 ★3 (GDD 5.3 규칙 10)
  if (s.snows.length > 0 && a.star3AnglesWithoutSnow !== 0) out.push('눈옷 없이도 ★3이 됨');
  // 우물이 꼭 필요한 판은 우물 없이 클리어되지 않는다 (GDD 5.3 규칙 11)
  if (PORTAL_REQUIRED.has(s.id) && a.clearAnglesWithoutPortal !== 0) out.push('우물 없이도 클리어됨');
  if (s.newGimmick === 'snow' && a.clearAnglesWithoutSnow !== 0) out.push('눈더미 없이도 클리어됨');
  // 꽃 스위치 소개 판과 꽃이 꼭 필요한 판은 꽃 없이 (덩굴 문이 닫힌 채로) 클리어되지 않는다 (GDD 5.3 규칙 12)
  if ((s.newGimmick === 'flower' || FLOWER_REQUIRED.has(s.id)) && a.clearAnglesWithoutFlower !== 0) out.push('꽃 스위치 없이도 클리어됨');
  return out;
};
