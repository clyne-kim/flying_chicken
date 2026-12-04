import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { it } from 'vitest';
import { analyzeStage } from '../src/core/solver';
import { difficultyReport, renderMarkdown, stageRow } from '../src/stages/difficulty';
import { FENCE_REWORK_PENDING } from '../src/stages/fenceRework';
import { STAGES } from '../src/stages/loadStages';
import { ANALYSIS_STEP_DEG } from '../src/stages/rules';
import { STAGE_NOTES } from '../src/stages/stageNotes';

/**
 * 난도 보고서 생성기 (src/stages/difficulty.ts).
 *   npm run docs:difficulty            docs/STAGE_DIFFICULTY.md를 다시 쓴다 (STAGE_DOC=1)
 *   STAGE_REPORT=dir                   dir에 difficulty.json · STAGE_DIFFICULTY.md를 만든다 (배포)
 * 둘 다 없으면 건너뛴다.
 */
const doc = Boolean(process.env.STAGE_DOC);
const reportDir = process.env.STAGE_REPORT;

const write = (path: string, text: string): void => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};

it.skipIf(!doc && !reportDir)(
  'generate stage difficulty report',
  () => {
    const report = difficultyReport(STAGES.map((s) => stageRow(s, analyzeStage(s, ANALYSIS_STEP_DEG), STAGE_NOTES, FENCE_REWORK_PENDING)));
    const markdown = renderMarkdown(report, STAGE_NOTES, FENCE_REWORK_PENDING);
    if (doc) write('docs/STAGE_DIFFICULTY.md', markdown);
    if (reportDir) {
      write(`${reportDir}/STAGE_DIFFICULTY.md`, markdown);
      write(`${reportDir}/difficulty.json`, JSON.stringify({ ...report, notes: STAGE_NOTES, fencePending: [...FENCE_REWORK_PENDING] }));
    }
  },
  600_000,
);
