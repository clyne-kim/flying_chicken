import type { StageAnalysis } from '../core/solver';
import type { GimmickId, StageDef } from '../core/stage';
import { ANALYSIS_STEP_DEG, WIDTH_FLOOR, gimmicksOf } from './rules';
import type { StageNotes } from './stageNotes';

/**
 * 스테이지 난도 보고서 (배포할 때 웹에 만든다).
 * 수치는 분석 결과에서 나오고, 손으로 쓰는 문구는 stageNotes.json에 있다.
 */
const STEP_DEG = ANALYSIS_STEP_DEG;
/** 칸 수(0.1° 단위)를 각도로 */
const deg = (cells: number): number => cells * STEP_DEG;
const fmt = (d: number): string => `${d.toFixed(1)}°`;

/**
 * 난이도 폭 기준 (GDD 5.3 규칙 8). 칸 수(0.1° 간격)로 비교한다.
 * - 하한: 자동 검증(`rules.ts`의 WIDTH_FLOOR)과 같은 값. 못 넘으면 "하한 미달"
 * - 목표: 가이드일 뿐이라 못 넘어도 허용. 못 넘으면 "목표 미달"
 */
const FLOOR = WIDTH_FLOOR;
const TARGET = { clear: 60, clearOverStar3: 2, star3: 15 } as const;

type Level = 'ok' | 'target' | 'floor';
const levelOf = (star3: number, clear: number): { level: Level; why: string[] } => {
  const below = (t: typeof FLOOR | typeof TARGET): string[] => {
    const why: string[] = [];
    if (clear < t.clear) why.push(`클리어 폭 ${fmt(deg(t.clear))} 미만`);
    if (clear < t.clearOverStar3 * star3) why.push(`클리어 폭이 ★3 폭의 ${t.clearOverStar3}배 미만`);
    if (star3 < t.star3) why.push(`★3 폭 ${fmt(deg(t.star3))} 미만`);
    return why;
  };
  const floor = below(FLOOR);
  if (floor.length) return { level: 'floor', why: floor };
  const target = below(TARGET);
  if (target.length) return { level: 'target', why: target };
  return { level: 'ok', why: [] };
};

/**
 * 어려운 판 (GDD 5.3 규칙 9): ★3 폭이 약 1.5° 미만이거나, 폭 기준이 목표 미달(△) · 하한 미달(✖)인 판.
 * 어려운 판 다음 두 판은 어려운 판이 아니어야 한다 (연속 난이도 방지).
 */
const HARD_STAR3 = 15;
const isHard = (star3: number, level: Level): boolean => level !== 'ok' || star3 < HARD_STAR3;
const COOL_DOWN = 2;

const LEVEL_MARK: Record<Level, string> = { ok: '✔', target: '△', floor: '✖' };

const GIMMICK_NAMES: Record<GimmickId, string> = {
  trampoline: '트램펄린',
  straw: '지푸라기',
  fence: '울타리',
  portal: '포탈',
  corn: '옥수수',
  fox: '여우',
};

const gimmickNames = (s: StageDef): string => {
  const names = [...gimmicksOf(s)].map((g) => GIMMICK_NAMES[g]);
  if (s.curves.length) names.push('곡면');
  return names.length ? names.join(' + ') : '기본 벽';
};

/** 번호 목록: 이어진 번호면 "31~60", 아니면 "31 · 33" */
const idList = (ids: readonly number[]): string => {
  const sorted = [...ids].sort((a, b) => a - b);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (first === undefined || last === undefined) return '없음';
  return sorted.length > 2 && last - first === sorted.length - 1 ? `${first}~${last}` : sorted.join(' · ');
};

export interface StageRow {
  readonly id: number;
  readonly gimmicks: string;
  readonly bounceLimit: number;
  readonly minBounces: number;
  readonly star3Deg: number;
  readonly clearDeg: number;
  readonly level: Level;
  /** 자동으로 붙는 이유와 손으로 쓴 이유 */
  readonly reasons: readonly string[];
}

/** 한 스테이지의 난도. 수치는 계산값, reasons에 손으로 쓴 문구가 섞인다 */
export const stageRow = (s: StageDef, a: StageAnalysis, notes: StageNotes, fencePending: ReadonlySet<number>): StageRow => {
  const { level, why } = levelOf(a.star3Angles, a.clearAngles);
  const reasons: string[] = [];
  if (level === 'floor') reasons.push(`하한 미달 (${why.join(', ')})`);
  const note = notes.playCheck[String(s.id)];
  if (note) reasons.push(note);
  for (const r of notes.ranges) if (s.id >= r.from && s.id <= r.to) reasons.push(r.note);
  if (fencePending.has(s.id)) reasons.push('울타리 재배치 대기: 울타리를 부수지 않아도 ★3이 된다 (GDD 5.3 규칙 5)');
  if (notes.unplayed.ids.includes(s.id)) reasons.push(notes.unplayed.note);
  return {
    id: s.id,
    gimmicks: gimmickNames(s),
    bounceLimit: s.bounceLimit,
    minBounces: s.designMinBounces,
    star3Deg: deg(a.star3Angles),
    clearDeg: deg(a.clearAngles),
    level,
    reasons,
  };
};

export interface DifficultyReport {
  readonly rows: readonly StageRow[];
  /** 1농장(1~30) 중 기준에 못 미치는 스테이지 (자동 검증은 31부터라 따로 챙긴다) */
  readonly farm1Floor: readonly number[];
  readonly farm1Target: readonly number[];
  /** 어려운 판 뒤 COOL_DOWN판 안에 또 어려운 판이 있는 경우 (GDD 5.3 규칙 9) */
  readonly streaks: readonly string[];
}

export const difficultyReport = (rows: readonly StageRow[]): DifficultyReport => {
  const farm1 = (level: Level) => rows.filter((r) => r.id <= 30 && r.level === level).map((r) => r.id);
  const hard = new Set(rows.filter((r) => isHard(Math.round(r.star3Deg / STEP_DEG), r.level)).map((r) => r.id));
  const streaks: string[] = [];
  for (const id of hard) {
    const next = [...hard].filter((x) => x > id && x <= id + COOL_DOWN);
    if (next.length) streaks.push(`${id} → ${next.join(' · ')}`);
  }
  return { rows, farm1Floor: farm1('floor'), farm1Target: farm1('target'), streaks };
};

const tableRow = (r: StageRow): string => {
  const ratio = r.clearDeg > 0 ? `${Math.round((Math.round(r.star3Deg / STEP_DEG) / Math.round(r.clearDeg / STEP_DEG)) * 100)}%` : '-';
  return `| ${r.id} | ${r.gimmicks} | ${r.bounceLimit} | ${r.minBounces} | ${r.bounceLimit - r.minBounces} | ${fmt(r.star3Deg)} | ${fmt(r.clearDeg)} | ${ratio} | ${LEVEL_MARK[r.level]} | ${r.reasons.length ? '확인' : ''} |`;
};

/** "남은 작업" 항목 (markdown의 **굵게** · `코드`를 쓴다) */
export const remainingTasks = (report: DifficultyReport, notes: StageNotes, fencePending: ReadonlySet<number>): string[] => [
  `**울타리 재배치** (GDD 5.3 규칙 5): ${[...fencePending].sort((a, b) => a - b).join(' · ')}번. 울타리를 부숴야 ★3이 되도록 새 배치를 찾는다. 고친 스테이지는 \`src/stages/fenceRework.json\`에서 지운다. ${notes.fenceTaskNote}`,
  ...notes.tasks,
  `**직접 플레이 확인**: ${idList(notes.unplayed.ids)}번. 아래 "확인" 목록의 스테이지부터.`,
  `**1농장 일부 폭 조정 여부**: 하한 미달(${report.farm1Floor.join(' · ') || '없음'})과 목표 미달(${report.farm1Target.join(' · ') || '없음'})을 플레이 피드백을 보고 조정할지 정한다.`,
];

/** 기준과 어려운 판의 설명 (화면용) */
export const CRITERIA: readonly string[] = [
  `✔ 목표 충족: 클리어 ${fmt(deg(TARGET.clear))} 이상 · ★3의 ${TARGET.clearOverStar3}배 이상, ★3 ${fmt(deg(TARGET.star3))} 이상`,
  '△ 목표 미달: 가이드일 뿐이라 허용',
  `✖ 하한 미달: 클리어 ${fmt(deg(FLOOR.clear))} 이상 · ★3의 ${FLOOR.clearOverStar3}배 이상, ★3 ${fmt(deg(FLOOR.star3))} 이상을 못 넘음`,
  `★3 폭 · 클리어 폭: 발사 각도를 ${STEP_DEG}° 간격으로 쏴서 성공한 각도의 합 (0.3° 미만의 틈은 제외, 클리어 폭은 ★3 포함)`,
];
export const HARD_RULE = `어려운 판 = ★3 ${fmt(deg(HARD_STAR3))} 미만이거나 기준 △ · ✖. 어려운 판 다음 ${COOL_DOWN}판은 어려운 판이 아니어야 한다 (가이드).`;

export const renderMarkdown = (report: DifficultyReport, notes: StageNotes, fencePending: ReadonlySet<number>): string => {
  const checks = report.rows.filter((r) => r.reasons.length);
  const lines = [
    '# 스테이지 난도',
    '',
    '> 이 문서는 배포할 때 자동 생성한다 (`src/stages/difficulty.ts`).',
    '> 확인 이유와 남은 작업 문구는 `src/stages/stageNotes.json`에서 고친다.',
    '',
    '- **N**: 튕김 횟수 한도, **B**: ★3 튕김 수(별점 튕김 수 기준), **S**: 여유(N − B). 용어는 [GDD](https://github.com/clyne-kim/flying_chicken/blob/main/docs/GDD.md) 5장 참고.',
    `- **★3 폭 · 클리어 폭**: 발사 각도를 ${STEP_DEG}° 간격으로 쏴서 ★3 · 클리어가 되는 각도를 합친 값이다. 사람이 조준할 수 없는 0.3° 미만의 좁은 틈은 세지 않는다. 클리어 폭에는 ★3 각도도 포함된다.`,
    '- **★3/클리어**: ★3 폭이 클리어 폭의 몇 %인지. 낮을수록 "클리어는 쉽고 ★3은 어렵다".',
    `- **기준** ([GDD 5.3 규칙 8](https://github.com/clyne-kim/flying_chicken/blob/main/docs/GDD.md)): ✔ 목표 충족 (클리어 ${fmt(deg(TARGET.clear))} 이상 · ★3의 ${TARGET.clearOverStar3}배 이상, ★3 ${fmt(deg(TARGET.star3))} 이상) / △ 목표 미달 (가이드일 뿐이라 허용) / ✖ 하한 미달 (클리어 ${fmt(deg(FLOOR.clear))} 이상 · ★3의 ${FLOOR.clearOverStar3}배 이상, ★3 ${fmt(deg(FLOOR.star3))} 이상을 못 넘음). 자동 검증은 31스테이지부터 하한만 확인하고, 1농장은 플레이 피드백을 보고 따로 조정한다.`,
    '- **확인**: 직접 플레이로 난이도를 확인하면 좋은 스테이지. 하한 미달이면 자동으로 붙고, 그 밖의 이유는 아래 목록에 적는다.',
    '',
    '| 스테이지 | 기믹 | N | B | S | ★3 폭 | 클리어 폭 | ★3/클리어 | 기준 | 확인 |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...report.rows.map(tableRow),
    '',
    '## 남은 작업',
    '',
    ...remainingTasks(report, notes, fencePending).map((task) => `- [ ] ${task}`),
    '',
    '## 어려운 판 간격 점검 (GDD 5.3 규칙 9)',
    '',
    `어려운 판 = ★3 ${fmt(deg(HARD_STAR3))} 미만이거나 기준 △ · ✖. 어려운 판 다음 ${COOL_DOWN}판은 어려운 판이 아니어야 한다. 가이드라 어겨도 허용하지만, 새로 만들 때는 지킨다.`,
    '',
    ...(report.streaks.length ? report.streaks.map((x) => `- ${x}`) : ['- 위반 없음']),
    '',
    '## 플레이로 확인하면 좋은 스테이지',
    '',
    ...(checks.length ? checks.map((c) => `- **${c.id}**: ${c.reasons.join(' / ')}`) : ['- 없음']),
    '',
  ];
  return lines.join('\n');
};
