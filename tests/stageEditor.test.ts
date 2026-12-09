import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderEditorHtml } from '../src/stages/editorHtml';
import { buildWorld } from '../src/core/stage';
import { applyDraft } from '../src/stages/draft';
import { addedLine, bounceLine, changeLine, draftOf, movedPosition, removedLine, resizedAxis, verifiedBLine } from '../src/stages/editorLogic';
import { STAGES } from '../src/stages/loadStages';
import { stageObjects } from '../src/stages/objects';
import release from '../src/stages/publishedRev.json';

/**
 * 배치 편집기 생성기 (src/stages/editorHtml.ts). 저장소에는 두지 않고 배포할 때 웹에 만든다.
 *   npm run docs:editor   dist/editor/index.html
 */
const outDir = process.env.STAGE_EDITOR;

const commit = (): string => {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return '알 수 없음';
  }
};

it.skipIf(!outDir)('generate stage editor', () => {
  mkdirSync(outDir!, { recursive: true });
  writeFileSync(`${outDir}/index.html`, renderEditorHtml(STAGES, { rev: release.rev, commit: commit() }));
});

describe('stage editor', () => {
  it('writes the verified B line', () => {
    expect(verifiedBLine(54, 5, 4)).toBe('54번 B 5→4 (✔ 검증값)');
  });

  it('names every object uniquely within a stage', () => {
    for (const s of STAGES) {
      const names = stageObjects(s).map((o) => o.name);
      expect(new Set(names).size, `stage ${s.id}`).toBe(names.length);
    }
  });

  it('writes a line with the original and new position', () => {
    expect(changeLine(33, '옥수수1', [160, 830], [160, 870])).toBe('33번 옥수수1 (160,830)→(160,870) [아래 40]');
    expect(changeLine(54, '여우2', [540, 880], [500, 860])).toBe('54번 여우2 (540,880)→(500,860) [왼쪽 40, 위 20]');
  });

  it('writes the original and new size of a resized block', () => {
    expect(changeLine(33, '벽1', [320, 520, 370, 40], [320, 520, 350, 60])).toBe('33번 벽1 (320,520) 크기 370×40→350×60 [가로 -20, 세로 +20]');
    expect(changeLine(33, '벽1', [320, 520, 370, 40], [300, 520, 390, 40])).toBe('33번 벽1 (320,520)→(300,520) [왼쪽 20] 크기 370×40→390×40 [가로 +20]');
  });

  it('writes added and removed objects', () => {
    expect(addedLine(33, '여우1', [360, 700])).toBe('33번 여우1 추가 (360,700)');
    expect(addedLine(33, '벽2', [260, 700, 200, 40])).toBe('33번 벽2 추가 (260,700) 크기 200×40');
    expect(addedLine(33, '기둥1', [360, 700], 50)).toBe('33번 기둥1 추가 (360,700) 반지름 50');
    expect(removedLine(33, '옥수수1', [570, 870])).toBe('33번 옥수수1 (570,870) 삭제');
    expect(removedLine(33, '벽1', [320, 520, 370, 40])).toBe('33번 벽1 (320,520) 크기 370×40 삭제');
  });

  it('resizes from the left/top, grows the other way at the arena edge and keeps a minimum size', () => {
    expect(resizedAxis(100, 200, 10, 30, 690)).toEqual([100, 210]);
    expect(resizedAxis(320, 370, 10, 30, 690)).toEqual([310, 380]);
    expect(resizedAxis(320, 370, -10, 30, 690)).toEqual([320, 360]);
    expect(resizedAxis(100, 20, -10, 30, 690)).toEqual([100, 20]);
    expect(resizedAxis(30, 660, 10, 30, 690)).toEqual([30, 660]);
  });

  it('snaps the movement to 10 and keeps objects inside the arena', () => {
    expect(movedPosition(165, 830, 4, 17, 0, 0)).toEqual([165, 850]);
    expect(movedPosition(600, 200, 500, -500, 40, 40)).toEqual([650, 190]);
  });

  it('applying an empty draft gives the same stage', () => {
    for (const s of STAGES) {
      expect(applyDraft(s, { stageId: s.id, changes: [], removed: [], added: [] }), `stage ${s.id}`).toEqual(s);
    }
  });

  it('applies moves, sizes, removals and additions from the editor state', () => {
    const stage = STAGES.find((s) => s.id === 33)!;
    const items = stageObjects(stage).map((o) => {
      const original = o.w !== undefined ? [o.x, o.y, o.w, o.h!] : [o.x, o.y];
      const state = o.name === '알' ? [o.x - 10, o.y] : o.name === '벽1' ? [o.x, o.y, o.w! - 20, o.h!] : original;
      return { name: o.name, kind: o.kind as string, original, state, removed: o.name === '옥수수1' };
    });
    const added = [
      { name: '여우1', kind: 'fox', state: [200, 900] },
      { name: '우물A1', kind: 'portal', state: [200, 700] },
      { name: '우물A2', kind: 'portal', state: [500, 700] },
      { name: '기둥1', kind: 'pillar', state: [360, 800], r: 50 },
      { name: '울타리1', kind: 'fence', state: [100, 1000, 200, 40] },
    ].map((a) => ({ ...a, original: a.state, added: true }));
    const out = applyDraft(stage, draftOf(stage.id, [...items, ...added]));
    expect(out.egg).toEqual({ x: stage.egg.x - 10, y: stage.egg.y });
    expect(out.blocks[0]!.w).toBe(stage.blocks[0]!.w - 20);
    expect(out.corns).toHaveLength(stage.corns.length - 1);
    expect(out.foxes).toHaveLength(stage.foxes.length + 1);
    expect(out.portals).toHaveLength(stage.portals.length + 1);
    expect(out.curves).toHaveLength(stage.curves.length + 1);
    expect(out.blocks.at(-1)).toMatchObject({ type: 'fence', x: 100 });
    expect(() => buildWorld(out)).not.toThrow();
  });

  it('changes the bounce limit', () => {
    const stage = STAGES.find((s) => s.id === 33)!;
    const to = stage.bounceLimit + 1;
    expect(bounceLine(33, stage.bounceLimit, to)).toBe(`33번 튕김 ${stage.bounceLimit}→${to}`);
    expect(applyDraft(stage, draftOf(33, [], { from: stage.bounceLimit, to })).bounceLimit).toBe(to);
    expect(draftOf(33, [], { from: 3, to: 3 })).not.toHaveProperty('bounce');
    expect(() => applyDraft(stage, draftOf(33, [], { from: stage.bounceLimit, to: 8 }))).toThrow();
    expect(() => applyDraft(stage, draftOf(33, [], { from: stage.bounceLimit + 1, to: stage.bounceLimit }))).toThrow();
  });

  it('refuses a draft made from an older layout', () => {
    const stage = STAGES.find((s) => s.id === 33)!;
    const stale = { stageId: 33, changes: [{ name: '알', from: [0, 0], to: [10, 10] }], removed: [], added: [] };
    expect(() => applyDraft(stage, stale)).toThrow();
    expect(() => applyDraft(STAGES[0]!, stale)).toThrow();
  });

  it('builds a self-contained page whose script parses', () => {
    const html = renderEditorHtml(STAGES, { rev: 1, commit: 'abc' });
    const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
    expect(() => new Function(script)).not.toThrow();
    expect(html).not.toMatch(/(src|href)="https?:/);
  });
});
