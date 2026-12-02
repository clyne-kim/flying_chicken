import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { analyzeStage } from '../src/core/solver';
import type { GimmickId, StageDef } from '../src/core/stage';
import { STAGES } from '../src/stages/loadStages';

/**
 * 스테이지 난도 문서 생성기. 모든 스테이지의 N · B · ★3 각도 폭 · 클리어 각도 폭을 0.1° 간격으로 재서
 * docs/STAGE_DIFFICULTY.md를 다시 쓴다. 스테이지를 고칠 때마다 실행해 문서를 최신으로 유지한다.
 *   npm run docs:difficulty
 * STAGE_DOC이 없으면 건너뛴다.
 */
const enabled = Boolean(process.env.STAGE_DOC);
const OUT = 'docs/STAGE_DIFFICULTY.md';

const STEP_DEG = 0.1;
/** 이보다 좁으면 표에서 "좁음"으로 표시한다 (각도) */
const NARROW_STAR3_DEG = 1.5;
const NARROW_CLEAR_DEG = 4;

const GIMMICK_NAMES: Record<GimmickId, string> = {
  trampoline: '트램펄린',
  straw: '지푸라기',
  fence: '울타리',
  portal: '포탈',
  corn: '옥수수',
  fox: '여우',
};

/**
 * 직접 플레이로 확인하면 좋은 이유 (수치는 적지 않는다. 수치는 표가 대신한다).
 * 확인이 끝났거나 스테이지를 고쳐서 이유가 없어지면 지운다.
 */
const PLAY_CHECK_NOTES: Readonly<Record<number, string>> = {
  12: '울타리 재배치 후 ★3 폭이 좁다',
  21: '울타리 재배치로 B 1 → 3, N 3 → 5. 여우 · 트램펄린과 섞여 어렵지 않은지 (GDD 11.1)',
  25: '울타리 재배치 후 클리어 폭이 크게 줄었다 (재배치 전 약 24.8°)',
  30: '울타리 재배치 후 ★3 · 클리어 폭이 모두 좁다. 피날레라 이 상태로 두기로 함',
  39: '클리어 각도 폭이 좁다 (GDD 5.6)',
};

/** 미리보기가 줄어든 뒤(11~30) 난이도 확인 (GDD 11장). 구간 전체에 붙는 공통 이유 */
const PREVIEW_CHECK_RANGE = { from: 21, to: 30, note: '미리보기 축소 후 클리어가 너무 어렵지 않은지 (GDD 11장)' } as const;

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

const deg = (angles: number): number => angles * STEP_DEG;
const fmt = (d: number): string => `${d.toFixed(1)}°`;

it.skipIf(!enabled)(
  'generate stage difficulty doc',
  () => {
    const rows: string[] = [];
    const checks: { id: number; reasons: string[] }[] = [];
    for (const s of STAGES) {
      const a = analyzeStage(s, STEP_DEG);
      const star3 = deg(a.star3Angles);
      const clear = deg(a.clearAngles);
      const reasons: string[] = [];
      if (star3 < NARROW_STAR3_DEG) reasons.push(`★3 폭이 ${NARROW_STAR3_DEG}° 미만`);
      if (clear < NARROW_CLEAR_DEG) reasons.push(`클리어 폭이 ${NARROW_CLEAR_DEG}° 미만`);
      const note = PLAY_CHECK_NOTES[s.id];
      if (note) reasons.push(note);
      if (s.id >= PREVIEW_CHECK_RANGE.from && s.id <= PREVIEW_CHECK_RANGE.to) reasons.push(PREVIEW_CHECK_RANGE.note);
      if (reasons.length) checks.push({ id: s.id, reasons });
      const mark = reasons.length ? '확인' : '';
      rows.push(
        `| ${s.id} | ${gimmickNames(s)} | ${s.bounceLimit} | ${s.designMinBounces} | ${s.bounceLimit - s.designMinBounces} | ${fmt(star3)} | ${fmt(clear)} | ${clear > 0 ? `${Math.round((star3 / clear) * 100)}%` : '-'} | ${mark} |`,
      );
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
      `- **확인**: 직접 플레이로 난이도를 확인하면 좋은 스테이지. ★3 폭이 ${NARROW_STAR3_DEG}° 미만이거나 클리어 폭이 ${NARROW_CLEAR_DEG}° 미만이면 자동으로 붙고, 그 밖의 이유는 아래 목록에 적는다.`,
      '',
      '| 스테이지 | 기믹 | N | B | S | ★3 폭 | 클리어 폭 | ★3/클리어 | 확인 |',
      '|---|---|---|---|---|---|---|---|---|',
      ...rows,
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
