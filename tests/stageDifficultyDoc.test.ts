import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { it } from 'vitest';
import { analyzeStage } from '../src/core/solver';
import { difficultyReport, renderMarkdown, stageRow } from '../src/stages/difficulty';
import { renderHtml } from '../src/stages/difficultyHtml';
import { FENCE_REWORK_PENDING } from '../src/stages/fenceRework';
import { STAGES } from '../src/stages/loadStages';
import { ANALYSIS_STEP_DEG } from '../src/stages/rules';
import { STAGE_NOTES } from '../src/stages/stageNotes';

/**
 * 난도 보고서 생성기 (src/stages/difficulty.ts). 저장소에는 두지 않고 배포할 때 웹에 만든다.
 *   npm run docs:difficulty   dist/difficulty/에 index.html(휴대폰용) · STAGE_DIFFICULTY.md를 만든다 (STAGE_REPORT=dir)
 * STAGE_REPORT가 없으면 건너뛴다.
 */
const reportDir = process.env.STAGE_REPORT;

const write = (path: string, text: string): void => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};

it.skipIf(!reportDir)(
  'generate stage difficulty report',
  () => {
    const report = difficultyReport(STAGES.map((s) => stageRow(s, analyzeStage(s, ANALYSIS_STEP_DEG), STAGE_NOTES, FENCE_REWORK_PENDING)));
    write(`${reportDir}/STAGE_DIFFICULTY.md`, renderMarkdown(report, STAGE_NOTES, FENCE_REWORK_PENDING));
    const builtAt = `${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' })} (한국 시간)`;
    write(`${reportDir}/index.html`, renderHtml(report, STAGE_NOTES, FENCE_REWORK_PENDING, builtAt));
  },
  600_000,
);
