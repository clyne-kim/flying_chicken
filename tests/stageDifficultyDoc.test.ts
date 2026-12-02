import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { analyzeStage } from '../src/core/solver';
import type { GimmickId, StageDef } from '../src/core/stage';
import { STAGES } from '../src/stages/loadStages';
import { FENCE_REWORK_PENDING } from './helpers/fenceRework';

/**
 * 스테이지 난도 문서 생성기. 모든 스테이지의 N · B · ★3 각도 폭 · 클리어 각도 폭을 0.1° 간격으로 재서
 * docs/STAGE_DIFFICULTY.md를 다시 쓴다. 스테이지를 고칠 때마다 실행해 문서를 최신으로 유지한다.
 *   npm run docs:difficulty
 * STAGE_DOC이 없으면 건너뛴다.
 */
const enabled = Boolean(process.env.STAGE_DOC);
const OUT = 'docs/STAGE_DIFFICULTY.md';

const STEP_DEG = 0.1;
/** 칸 수(0.1° 단위)를 각도로 */
const deg = (cells: number): number => cells * STEP_DEG;
const fmt = (d: number): string => `${d.toFixed(1)}°`;

/**
 * 난이도 폭 기준 (GDD 5.3 규칙 8). 칸 수(0.1° 간격)로 비교한다.
 * - 하한: 자동 검증(`tests/stages.test.ts`)과 같은 값. 못 넘으면 "하한 미달"
 * - 목표: 가이드일 뿐이라 못 넘어도 허용. 못 넘으면 "목표 미달"
 */
const FLOOR = { clear: 40, clearOverStar3: 1.5, star3: 8 } as const;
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

/**
 * 폭 수치만으로는 드러나지 않는 "플레이로 확인하면 좋은 이유". 수치는 적지 않는다 (표가 대신한다).
 * 확인이 끝났거나 스테이지를 고쳐서 이유가 없어지면 지운다.
 */
const PLAY_CHECK_NOTES: Readonly<Record<number, string>> = {
  12: '울타리 재배치 후 ★3 폭이 좁다',
  21: '울타리 재배치로 B 1 → 3, N 3 → 5. 여우 · 트램펄린과 섞여 어렵지 않은지 (GDD 11.1)',
  25: '울타리 재배치 후 클리어 폭이 크게 줄었다 (재배치 전 약 24.8°)',
  30: '울타리 재배치 후 ★3 · 클리어 폭이 모두 좁다. 피날레라 이 상태로 두기로 함',
  50: '어려운 판 후보인데 ★3 폭이 다른 판과 비슷하다 (구역당 하나는 ★3 약 1°로 좁히기)',
};

/** 아직 직접 플레이해 보지 않은 스테이지 (2농장). 확인이 끝나면 범위를 줄인다 */
const UNPLAYED = { from: 31, to: 60, note: '아직 직접 플레이해 보지 않았다' } as const;

/** 미리보기가 줄어든 뒤 클리어가 너무 어렵지 않은지 (GDD 11장). 구간 전체에 붙는 공통 이유 */
const PREVIEW_CHECK = { from: 21, to: 30, note: '미리보기 축소 후 클리어가 너무 어렵지 않은지 (GDD 11장)' } as const;

const gimmickNames = (s: StageDef): string => {
  const set = new Set<GimmickId>();
  for (const b of s.blocks) if (b.type !== 'wall') set.add(b.type);
  if (s.portals.length) set.add('portal');
  if (s.corns.length) set.add('corn');
  if (s.foxes.length) set.add('fox');
  const names = [...set].map((g) => GIMMICK_NAMES[g]);
  if (s.curves.length) names.push('곡면');
  return names.length ? names.join(' + ') : '기본 벽';
};

it.skipIf(!enabled)(
  'generate stage difficulty doc',
  () => {
    const rows: string[] = [];
    const checks: { id: number; reasons: string[] }[] = [];
    // 1농장(1~30) 중 기준에 못 미치는 스테이지 (자동 검증은 31부터라 이 목록으로 따로 챙긴다)
    const hardById = new Map<number, boolean>();
    const farm1Floor: number[] = [];
    const farm1Target: number[] = [];
    for (const s of STAGES) {
      const a = analyzeStage(s, STEP_DEG);
      const { level, why } = levelOf(a.star3Angles, a.clearAngles);
      if (s.id <= 30 && level === 'floor') farm1Floor.push(s.id);
      if (s.id <= 30 && level === 'target') farm1Target.push(s.id);
      hardById.set(s.id, isHard(a.star3Angles, level));
      const reasons: string[] = [];
      if (level === 'floor') reasons.push(`하한 미달 (${why.join(', ')})`);
      const note = PLAY_CHECK_NOTES[s.id];
      if (note) reasons.push(note);
      if (s.id >= PREVIEW_CHECK.from && s.id <= PREVIEW_CHECK.to) reasons.push(PREVIEW_CHECK.note);
      if (FENCE_REWORK_PENDING.has(s.id)) reasons.push('울타리 재배치 대기: 울타리를 부수지 않아도 ★3이 된다 (GDD 5.3 규칙 5)');
      if (s.id >= UNPLAYED.from && s.id <= UNPLAYED.to) reasons.push(UNPLAYED.note);
      if (reasons.length) checks.push({ id: s.id, reasons });
      const ratio = a.clearAngles > 0 ? `${Math.round((a.star3Angles / a.clearAngles) * 100)}%` : '-';
      rows.push(
        `| ${s.id} | ${gimmickNames(s)} | ${s.bounceLimit} | ${s.designMinBounces} | ${s.bounceLimit - s.designMinBounces} | ${fmt(deg(a.star3Angles))} | ${fmt(deg(a.clearAngles))} | ${ratio} | ${LEVEL_MARK[level]} | ${reasons.length ? '확인' : ''} |`,
      );
    }

    // 어려운 판 뒤 COOL_DOWN판 안에 또 어려운 판이 있는 경우 (규칙 9). 앞에서부터 보며 연속된 어려운 판을 한 묶음으로 센다
    const streaks: string[] = [];
    const ids = STAGES.map((st) => st.id);
    for (const id of ids) {
      if (!hardById.get(id)) continue;
      const next = ids.filter((x) => x > id && x <= id + COOL_DOWN && hardById.get(x));
      if (next.length) streaks.push(`${id} → ${next.join(' · ')}`);
    }

    const lines = [
      '# 스테이지 난도',
      '',
      '> 이 문서는 `npm run docs:difficulty`로 자동 생성한다 (`tests/stageDifficultyDoc.test.ts`). 직접 고치지 말고, 스테이지를 바꾼 뒤 다시 생성한다.',
      '> 확인 이유를 고칠 때는 생성기의 `PLAY_CHECK_NOTES`를 고친다.',
      '',
      '- **N**: 튕김 횟수 한도, **B**: ★3 튕김 수(별점 튕김 수 기준), **S**: 여유(N − B). 용어는 [GDD](GDD.md) 5장 참고.',
      `- **★3 폭 · 클리어 폭**: 발사 각도를 ${STEP_DEG}° 간격으로 쏴서 ★3 · 클리어가 되는 각도를 합친 값이다. 사람이 조준할 수 없는 0.3° 미만의 좁은 틈은 세지 않는다. 클리어 폭에는 ★3 각도도 포함된다.`,
      '- **★3/클리어**: ★3 폭이 클리어 폭의 몇 %인지. 낮을수록 "클리어는 쉽고 ★3은 어렵다".',
      `- **기준** ([GDD 5.3 규칙 8](GDD.md)): ✔ 목표 충족 (클리어 ${fmt(deg(TARGET.clear))} 이상 · ★3의 ${TARGET.clearOverStar3}배 이상, ★3 ${fmt(deg(TARGET.star3))} 이상) / △ 목표 미달 (가이드일 뿐이라 허용) / ✖ 하한 미달 (클리어 ${fmt(deg(FLOOR.clear))} 이상 · ★3의 ${FLOOR.clearOverStar3}배 이상, ★3 ${fmt(deg(FLOOR.star3))} 이상을 못 넘음). 자동 검증은 31스테이지부터 하한만 확인하고, 1농장은 플레이 피드백을 보고 따로 조정한다.`,
      '- **확인**: 직접 플레이로 난이도를 확인하면 좋은 스테이지. 하한 미달이면 자동으로 붙고, 그 밖의 이유는 아래 목록에 적는다.',
      '',
      '| 스테이지 | 기믹 | N | B | S | ★3 폭 | 클리어 폭 | ★3/클리어 | 기준 | 확인 |',
      '|---|---|---|---|---|---|---|---|---|---|',
      ...rows,
      '',
      '## 남은 작업',
      '',
      `- [ ] **울타리 재배치** (GDD 5.3 규칙 5): ${[...FENCE_REWORK_PENDING].sort((a, b) => a - b).join(' · ')}번. 울타리를 부숴야 ★3이 되도록 새 배치를 찾는다. 고친 스테이지는 \`tests/helpers/fenceRework.ts\`에서 지운다. 51~60은 규칙 5 검증이 들어오기 전에 만들어 같이 올라와 있다.`,
      '- [ ] **어려운 판 50번**: 구역(10스테이지)마다 하나는 ★3 약 1°로 좁힌다 (60번은 약 1.5°로 완료). 클리어 약 4° 이상까지 허용 (GDD 5.3 규칙 8).',
      `- [ ] **직접 플레이 확인**: ${UNPLAYED.from}~${UNPLAYED.to}번. 아래 "확인" 목록의 스테이지부터.`,
      `- [ ] **1농장 일부 폭 조정 여부**: 하한 미달(${farm1Floor.join(' · ') || '없음'})과 목표 미달(${farm1Target.join(' · ') || '없음'})을 플레이 피드백을 보고 조정할지 정한다.`,
      '',
      '## 어려운 판 간격 점검 (GDD 5.3 규칙 9)',
      '',
      `어려운 판 = ★3 ${fmt(deg(HARD_STAR3))} 미만이거나 기준 △ · ✖. 어려운 판 다음 ${COOL_DOWN}판은 어려운 판이 아니어야 한다. 가이드라 어겨도 허용하지만, 새로 만들 때는 지킨다.`,
      '',
      ...(streaks.length ? streaks.map((x) => `- ${x}`) : ['- 위반 없음']),
      '',
      '## 플레이로 확인하면 좋은 스테이지',
      '',
      ...(checks.length ? checks.map((c) => `- **${c.id}**: ${c.reasons.join(' / ')}`) : ['- 없음']),
      '',
    ];
    writeFileSync(OUT, lines.join('\n'));
  },
  600_000,
);
