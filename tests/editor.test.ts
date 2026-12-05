import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { vec } from '../src/core/vector';
import { checkStage } from '../src/editor/check';
import { loadNotes, saveNotes, setPlayCheck, setUnplayed } from '../src/editor/notes';
import { FENCE_REWORK_PENDING } from '../src/stages/fenceRework';
import fenceRaw from '../src/stages/fenceRework.json';
import { fenceText, notesText } from '../src/stages/serialize.mjs';
import { STAGE_NOTES } from '../src/stages/stageNotes';
import { DRAFT_KEY, isOutdated, loadDrafts, mergedText, parsePasted, pruneDrafts, saveDrafts, withDraft } from '../src/editor/drafts';
import { newHistory, push, redo, undo } from '../src/editor/history';
import { hitTest } from '../src/editor/hit';
import { addItem, moveTo, normalize, removeItem, resizeBlock, setCurve, type Addable } from '../src/editor/model';
import { fitView, pinch, resizeView, toWorld } from '../src/editor/view';
import { parseStage, type RawStage } from '../src/stages/loadStages';
import { checkRawStage } from '../src/stages/stageFile';

const text = readFileSync(new URL('../src/stages/stages.json', import.meta.url), 'utf8');
const originals = JSON.parse(text) as RawStage[];
const blank: RawStage = { id: 1, bounceLimit: 3, designMinBounces: 0, egg: [360, 520] };
const memory = () => {
  const map = new Map<string, string>();
  return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
};

describe('editor model', () => {
  const kinds: Addable[] = ['wall', 'trampoline', 'straw', 'fence', 'circle', 'bump', 'dent', 'portal', 'corn', 'fox'];

  it('adds every kind as data the game can read, and removes it again', () => {
    for (const what of kinds) {
      const { stage, ref } = addItem(blank, what, [360, 800]);
      expect(() => checkRawStage(normalize(stage), 1), what).not.toThrow();
      expect(normalize(removeItem(stage, ref)), what).toEqual(blank);
    }
  });

  it('keeps moved and resized things inside the arena', () => {
    const { stage } = addItem(blank, 'wall', [360, 800]);
    expect(moveTo(stage, { kind: 'egg' }, [-100, 9999]).egg).toEqual([30, 1370]);
    expect(moveTo(stage, { kind: 'block', index: 0 }, [9999, 0]).blocks![0]).toMatchObject({ x: 490, y: 190 });
    expect(resizeBlock(stage, 0, [0, 9999]).blocks![0]).toMatchObject({ w: 20, h: 1370 - 780 });
    const edge = addItem(blank, 'bump', [30, 800]).stage;
    expect(moveTo(edge, { kind: 'curve', index: 0 }, [500, 9999]).curves![0]).toMatchObject({ from: 1070, to: 1370 });
  });

  it('refuses curves that cannot be built', () => {
    const { stage } = addItem(blank, 'dent', [30, 800]);
    expect(setCurve(stage, 0, { shape: 'dent', side: 'left', from: 700, to: 720, depth: 10 })).toBeNull();
  });

  it('returns the same object when nothing moves', () => {
    expect(moveTo(blank, { kind: 'egg' }, [360, 520])).toBe(blank);
  });
});

describe('editor hit test', () => {
  const stage = parseStage({ ...blank, corns: [[360, 800]], blocks: [{ x: 200, y: 780, w: 300, h: 40 }] });

  it('catches small things with a 44px touch area, smallest first', () => {
    // 배율 0.5: 터치 반지름 22 CSS px = 논리 44px
    expect(hitTest(stage, vec(360, 840), 0.5).map((r) => r.kind)).toContain('corn');
    expect(hitTest(stage, vec(360, 800), 0.5)[0]!.kind).toBe('corn');
    expect(hitTest(stage, vec(360, 950), 0.5)).toEqual([]);
  });
});

describe('editor history', () => {
  it('undoes and redoes', () => {
    const h = push(push(newHistory('a'), 'b'), 'c');
    expect(undo(undo(h)).present).toBe('a');
    expect(redo(undo(h)).present).toBe('c');
    expect(push(undo(h), 'd').future).toEqual([]);
  });
});

describe('editor drafts', () => {
  it('writes stages.json byte for byte when nothing changed', () => {
    expect(mergedText(originals, {})).toBe(text);
  });

  it('changes only the edited line', () => {
    const edited = normalize(moveTo(originals[1]!, { kind: 'egg' }, [200, 400]));
    const out = mergedText(originals, withDraft({}, originals[1]!, edited)).split('\n');
    expect(out.filter((line, i) => line !== text.split('\n')[i])).toHaveLength(1);
  });

  it('drops the draft when the stage is back to the original, and notices a changed original', () => {
    const edited = moveTo(originals[0]!, { kind: 'egg' }, [200, 400]);
    const drafts = withDraft({}, originals[0]!, edited);
    expect(withDraft(drafts, originals[0]!, originals[0]!)).toEqual({});
    expect(isOutdated(drafts[1], originals[0]!)).toBe(false);
    expect(isOutdated(drafts[1], edited)).toBe(true);
    expect(isOutdated(drafts[2], originals[1]!)).toBe(false);
  });

  it('drops drafts that the original has caught up with', () => {
    const edited = moveTo(originals[0]!, { kind: 'egg' }, [200, 400]);
    const drafts = withDraft({}, originals[0]!, edited);
    expect(pruneDrafts(drafts, originals)).toEqual(drafts);
    expect(pruneDrafts(drafts, [edited, ...originals.slice(1)])).toEqual({});
  });

  it('saves and loads, skipping broken drafts', () => {
    const store = memory();
    const drafts = withDraft({}, originals[0]!, moveTo(originals[0]!, { kind: 'egg' }, [200, 400]));
    expect(saveDrafts(store, drafts)).toBe(true);
    expect(loadDrafts(store)).toEqual(drafts);
    store.map.set(DRAFT_KEY, JSON.stringify({ ...drafts, 2: { base: 'x', stage: { id: 2 } } }));
    expect(Object.keys(loadDrafts(store))).toEqual(['1']);
  });

  it('accepts pasted JSON of the same stage only', () => {
    expect(parsePasted(`${JSON.stringify(originals[2])},`, 3)).toEqual(originals[2]);
    expect(() => parsePasted(JSON.stringify(originals[2]), 4)).toThrow();
    expect(() => parsePasted('{', 3)).toThrow();
  });
});

describe('editor view', () => {
  it('fits the arena and keeps the pinched point under the fingers', () => {
    const v = fitView(390, 620);
    expect(v.scale).toBeCloseTo(620 / 1208);
    const from = [vec(100, 300), vec(200, 300)] as const;
    const to = [vec(50, 300), vec(250, 300)] as const;
    const zoomed = pinch(v, from, to);
    expect(zoomed.scale).toBeCloseTo(v.scale * 2);
    expect(toWorld(zoomed, vec(150, 300)).x).toBeCloseTo(toWorld(v, vec(150, 300)).x);
  });

  it('keeps the zoom when the board is resized, and refits the full view', () => {
    const v = fitView(390, 620);
    expect(resizeView(v, 390, 300)).toEqual(fitView(390, 300));
    const zoomed = { ...v, scale: v.scale * 3 };
    expect(resizeView(zoomed, 390, 300)).toMatchObject({ scale: zoomed.scale, center: zoomed.center, height: 300 });
  });
});

describe('editor check', () => {
  const edit = (id: number, patch: Partial<RawStage>) => originals.map((s) => (s.id === id ? { ...s, ...patch } : s));

  it('passes untouched stages, including a pending fence stage', () => {
    expect(checkStage(originals, 5, FENCE_REWORK_PENDING).problems).toEqual([]);
    const fence = checkStage(originals, 32, FENCE_REWORK_PENDING);
    expect(fence.problems).toEqual([]);
    expect(fence.notices).toHaveLength(1);
  }, 60_000);

  it('reports the same violations as CI', () => {
    expect(checkStage(edit(35, { egg: [360, 1100] }), 35, FENCE_REWORK_PENDING).problems.length).toBeGreaterThan(0);
    // 대기 목록에 없으면 같은 울타리 판이 위반이 된다
    expect(checkStage(originals, 32, new Set()).problems.join()).toContain('울타리');
  }, 60_000);
});

describe('editor notes', () => {
  const read = (name: string) => readFileSync(new URL(`../src/stages/${name}`, import.meta.url), 'utf8');

  it('writes the data files byte for byte when nothing changed', () => {
    expect(notesText(STAGE_NOTES)).toBe(read('stageNotes.json'));
    expect(fenceText(fenceRaw)).toBe(read('fenceRework.json'));
  });

  it('edits a note and the unplayed mark', () => {
    const next = setUnplayed(setPlayCheck(STAGE_NOTES, 7, ' 어렵다 '), 31, false);
    expect(next.playCheck['7']).toBe('어렵다');
    expect(next.unplayed.ids).not.toContain(31);
    expect(JSON.parse(notesText(next))).toEqual(next);
    expect(setPlayCheck(next, 7, '').playCheck['7']).toBeUndefined();
    expect(setPlayCheck(STAGE_NOTES, 7, '')).toBe(STAGE_NOTES);
  });

  it('keeps a notes draft only while it differs', () => {
    const store = memory();
    const changed = setPlayCheck(STAGE_NOTES, 7, '메모');
    const { draft } = saveNotes(store, STAGE_NOTES, null, changed);
    expect(loadNotes(store, STAGE_NOTES)).toEqual(draft);
    expect(loadNotes(store, changed)).toBeNull();
    expect(saveNotes(store, STAGE_NOTES, draft, STAGE_NOTES).draft).toBeNull();
    expect(loadNotes(store, STAGE_NOTES)).toBeNull();
  });
});
