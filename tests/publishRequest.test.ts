import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import raw from '../src/stages/stages.json';
import { parseStage, type RawStage } from '../src/stages/loadStages';
import { applyRequest, parseRequest, report, toRawStage, updatedGdd, updatedNotes } from '../src/stages/publishRequest';
import { stagesText } from '../src/stages/serialize.mjs';

const stages = raw as RawStage[];

/**
 * 게시 요청 반영 (.github/workflows/publish-stage.yml). EDIT_REQUEST_BODY(이슈 본문)가 있을 때만 파일을 고친다.
 * EDIT_REPORT 파일에 결과를 적는다 (이슈 댓글용).
 */
const body = process.env.EDIT_REQUEST_BODY;

it.skipIf(!body)(
  'apply stage publish request',
  () => {
    const log = (text: string) => process.env.EDIT_REPORT && appendFileSync(process.env.EDIT_REPORT, `${text}\n`);
    const read = (path: string) => readFileSync(path, 'utf8');
    const next = [...stages];
    let notes = read('src/stages/stageNotes.json');
    let gdd = read('docs/GDD.md');
    let passed = true;
    try {
      for (const draft of parseRequest(body!)) {
        const at = next.findIndex((s) => s.id === draft.stageId);
        if (at < 0) throw new Error(`${draft.stageId}번 스테이지가 없습니다`);
        const { raw: edited, result } = applyRequest(next[at]!, draft);
        log(report(draft.stageId, result));
        passed &&= result.passed;
        next[at] = edited;
        notes = updatedNotes(notes, draft.stageId, result);
        gdd = updatedGdd(gdd, draft.stageId, result);
      }
    } catch (e) {
      log(e instanceof Error ? e.message : String(e));
      throw e;
    }
    expect(passed, '규칙 위반이 있어 반영하지 않습니다').toBe(true);
    writeFileSync('src/stages/stages.json', stagesText(next));
    writeFileSync('src/stages/stageNotes.json', notes);
    writeFileSync('docs/GDD.md', gdd);
  },
  600_000,
);

describe('stage publish request', () => {
  it('writes every unchanged stage back as it was', () => {
    for (const s of stages) expect(JSON.stringify(toRawStage(s, parseStage(s))), `stage ${s.id}`).toBe(JSON.stringify(s));
  });

  it('reads the drafts from an issue body', () => {
    const draft = { stageId: 1, changes: [], removed: [], added: [] };
    expect(parseRequest(`설명\n\n\`\`\`json\r\n${JSON.stringify({ drafts: [draft] })}\r\n\`\`\``)).toEqual([draft]);
    expect(() => parseRequest('설명만')).toThrow();
  });

  it('rejects an addition that is already there', () => {
    const s = stages.find((x) => x.blocks?.some((b) => !b.type))!;
    const b = s.blocks!.find((x) => !x.type)!;
    expect(() => applyRequest(s, { stageId: s.id, changes: [], removed: [], added: [{ name: '벽9', kind: 'wall', state: [b.x, b.y, b.w, b.h] }] })).toThrow('이미');
  });

  // 표나 문구의 모양이 바뀌어 자동 갱신이 조용히 멈추지 않게, 실제 파일로 확인한다
  it('changes only the stage line of the real GDD and notes', () => {
    const r = { b: 9, n: 11, star3Deg: 99, clearDeg: 199, checks: [], passed: true };
    for (const [path, update] of [['docs/GDD.md', updatedGdd], ['src/stages/stageNotes.json', updatedNotes]] as const) {
      const before = readFileSync(path, 'utf8').split('\n');
      const after = update(before.join('\n'), 62, r).split('\n');
      const changed = after.filter((line) => !before.includes(line));
      expect(changed.length, path).toBe(1);
      expect(changed[0], path).toContain('99.0°');
    }
  });

  it('updates the numbers in the notes and the GDD table', () => {
    const r = { b: 2, n: 4, star3Deg: 5, clearDeg: 8, checks: [], passed: true };
    const notes = '{\n  "playCheck": {\n    "62": "설명 (B 1, N 3, ★3 약 1.0°, 클리어 약 2.0°). 확인"\n  }\n}\n';
    expect(updatedNotes(notes, 62, r)).toContain('설명 (B 2, N 4, ★3 약 5.0°, 클리어 약 8.0°). 확인');
    expect(JSON.parse(updatedNotes(notes, 63, r)).playCheck['63']).toContain('B 2');
    expect(updatedGdd('| 62 | 문 | 1 | 3 | 약 1.0° | 약 2.0° |\n', 62, r)).toBe('| 62 | 문 | 2 | 4 | 약 5.0° | 약 8.0° |\n');
  });
});
