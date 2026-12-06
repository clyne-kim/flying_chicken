import { execFileSync } from 'node:child_process';
import { mkdirSync, renameSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STAGES, parseStage, type RawStage } from '../src/stages/loadStages';
import { changeLines, compareSvg, diagramData, summaryLines } from '../src/stages/diagram';

/**
 * 스테이지 배치 그림 (수정 전 → 후). 스테이지를 고치거나 새로 만든 뒤 사용자에게 보여주는 용도.
 *   STAGE_DIAGRAM=54,56 npm run stage:diagram
 * 환경변수:
 *  - STAGE_DIAGRAM      그릴 스테이지 번호 (쉼표). 없으면 건너뜀
 *  - STAGE_DIAGRAM_BASE 수정 전 기준 git 참조 (기본 origin/main). 그 참조에 없는 번호는 "새로 만든 판"
 *  - STAGE_DIAGRAM_FILE 후보 JSON(RawStage 배열). 있으면 "수정 후" 대신 이 후보를 그린다 (stages.json에 넣기 전 미리보기)
 *  - STAGE_DIAGRAM_OUT  출력 폴더 (기본 /tmp/stage-diagram)
 * 결과: <폴더>/stage-<번호>.svg, (맥이면) .png, summary.md
 */
const wanted = process.env.STAGE_DIAGRAM;
const base = process.env.STAGE_DIAGRAM_BASE ?? 'origin/main';
const outDir = process.env.STAGE_DIAGRAM_OUT ?? '/tmp/stage-diagram';

const baseStages = (): Map<number, RawStage> => {
  try {
    const text = execFileSync('git', ['show', `${base}:flying_chicken/src/stages/stages.json`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return new Map((JSON.parse(text) as RawStage[]).map((r) => [r.id, r]));
  } catch {
    // 저장소 루트가 flying_chicken일 때
    const text = execFileSync('git', ['show', `${base}:src/stages/stages.json`], { encoding: 'utf8' });
    return new Map((JSON.parse(text) as RawStage[]).map((r) => [r.id, r]));
  }
};

const toPng = (svg: string, png: string): boolean => {
  try {
    execFileSync('qlmanage', ['-t', '-s', '1600', '-o', outDir, svg], { stdio: 'ignore' });
    if (!existsSync(`${svg}.png`)) return false;
    renameSync(`${svg}.png`, png);
    return true;
  } catch {
    return false;
  }
};

it.skipIf(!wanted)(
  'stage diagram',
  () => {
    mkdirSync(outDir, { recursive: true });
    const ids = wanted!.split(',').map((n) => Number(n.trim()));
    const before = baseStages();
    const candidates = process.env.STAGE_DIAGRAM_FILE ? new Map((JSON.parse(readFileSync(process.env.STAGE_DIAGRAM_FILE, 'utf8')) as RawStage[]).map((r) => [r.id, r])) : null;
    const md: string[] = [];
    for (const id of ids) {
      const afterRaw = candidates?.get(id);
      const afterStage = afterRaw ? parseStage(afterRaw) : STAGES.find((s) => s.id === id);
      if (!afterStage) throw new Error(`스테이지 ${id}가 없다`);
      const beforeRaw = before.get(id);
      const beforeStage = beforeRaw ? parseStage(beforeRaw) : null;
      const a = diagramData(afterStage);
      const b = beforeStage ? diagramData(beforeStage) : null;
      const svg = `${outDir}/stage-${id}.svg`;
      writeFileSync(svg, compareSvg(id, b, a, afterRaw ? '수정 후 (후보)' : '수정 후'));
      const png = `${outDir}/stage-${id}.png`;
      rmSync(png, { force: true });
      const madePng = toPng(svg, png);
      md.push(`## ${id}번`, '', '| 항목 | 수정 전 | 수정 후 |', '|---|---|---|');
      const bl = b ? summaryLines(b) : ['-', '-', '-', '-'];
      const al = summaryLines(a);
      ['기믹', 'B / N', '★3 폭 · 클리어 폭', '기준'].forEach((name, i) => md.push(`| ${name} | ${bl[i]} | ${al[i]} |`));
      md.push('', ...changeLines(beforeStage, afterStage).map((l) => `- ${l}`), '', `그림: ${madePng ? png : svg}`, '');
    }
    writeFileSync(`${outDir}/summary.md`, md.join('\n'));
  },
  600_000,
);

describe('stage diagram (그림 만들기)', () => {
  it('draws a stage with a ★3 path and the legend', () => {
    const d = diagramData(STAGES.find((s) => s.id === 1)!);
    expect(d.star3Path).not.toBeNull();
    const svg = compareSvg(1, null, d);
    expect(svg).toContain('<svg');
    expect(svg).toContain('polyline');
    expect(svg).toContain('새로 만든 판');
    expect(summaryLines(d)).toHaveLength(4);
  });
});
