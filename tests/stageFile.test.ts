import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { emptyProgress, recordClear } from '../src/meta/progress';
import { defaultSave, parseSave } from '../src/meta/save';
import release from '../src/stages/publishedRev.json';
import raw from '../src/stages/stages.json';
import { STAGES, parseStage, type RawStage } from '../src/stages/loadStages';
import { STAGE_CACHE_KEY, readCache, refreshCache, selectStages } from '../src/stages/remote';
import { LEGACY_MAX_STAGES, LEGACY_SCHEMA, MAX_STAGES, STAGE_SCHEMA, layoutKey, parseStageFile, type StageSet } from '../src/stages/stageFile';

const bundled: StageSet = { rev: 3, stages: STAGES };
const stagesRaw = raw as unknown as RawStage[];
const file = (rev: number, stages: unknown = stagesRaw, schema: unknown = STAGE_SCHEMA): string =>
  JSON.stringify({ schema, rev, stages });
const withFirst = (patch: object): unknown => [{ ...stagesRaw[0], ...patch }, ...stagesRaw.slice(1)];

const memory = (initial?: string) => {
  const map = new Map<string, string>(initial === undefined ? [] : [[STAGE_CACHE_KEY, initial]]);
  return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
};

describe('stage file check', () => {
  it('reads a valid file', () => {
    expect(parseStageFile(file(4), STAGES.length)).toEqual({ rev: 4, stages: STAGES });
  });

  it.each([
    ['not JSON', '<html>'],
    ['null', 'null'],
    ['other schema', file(4, stagesRaw, STAGE_SCHEMA + 1)],
    ['bad rev', file(0)],
    ['fewer stages', file(4, stagesRaw.slice(1))],
    ['more stages than the build supports', file(4, Array.from({ length: MAX_STAGES + 1 }, (_, i) => ({ ...stagesRaw[0], id: i + 1 })))],
    ['wrong order', file(4, [stagesRaw[1], stagesRaw[0], ...stagesRaw.slice(2)])],
    ['missing egg', file(4, withFirst({ egg: undefined }))],
    ['egg outside the arena', file(4, withFirst({ egg: [5000, 5000] }))],
    ['text instead of number', file(4, withFirst({ bounceLimit: '3' }))],
    ['unknown field', file(4, withFirst({ wind: 3 }))],
    ['unknown gimmick', file(4, withFirst({ newGimmick: 'wind' }))],
    ['unknown block type', file(4, withFirst({ blocks: [{ x: 100, y: 600, w: 100, h: 40, type: 'ice' }] }))],
    ['block without size', file(4, withFirst({ blocks: [{ x: 100, y: 600, w: 0, h: 40 }] }))],
    ['B above N', file(4, withFirst({ bounceLimit: 1, designMinBounces: 2 }))],
  ])('rejects: %s', (_name, text) => {
    expect(() => parseStageFile(text, STAGES.length)).toThrow();
  });
});

describe('stage selection', () => {
  it('uses a newer cache', () => {
    expect(selectStages(bundled, memory(file(4)))).toMatchObject({ source: 'cache', rev: 4 });
  });

  it.each([
    ['no cache', memory()],
    ['older cache (app updated)', memory(file(2))],
    ['same rev', memory(file(3))],
    ['broken cache', memory('{')],
    ['no storage', null],
  ])('uses the bundle: %s', (_name, store) => {
    expect(selectStages(bundled, store)).toMatchObject({ source: 'bundle', rev: 3 });
  });

  it('saves a newer download', async () => {
    const store = memory();
    expect(await refreshCache(bundled, store, async () => file(4))).toBe('saved');
    expect(selectStages(bundled, store).rev).toBe(4);
  });

  it('keeps the cache when the download is old, broken or fails', async () => {
    const store = memory(file(5));
    expect(await refreshCache(bundled, store, async () => file(3))).toBe('not-newer');
    expect(await refreshCache(bundled, store, async () => '<html>')).toBe('failed');
    expect(await refreshCache(bundled, store, () => Promise.reject(new Error('offline')))).toBe('failed');
    expect(store.map.get(STAGE_CACHE_KEY)).toBe(file(5));
  });
});

describe('new stages arriving while the app runs', () => {
  const more = (n: number): unknown => [...stagesRaw, ...Array.from({ length: n }, (_, i) => ({ ...stagesRaw[0], id: stagesRaw.length + i + 1 }))];

  it('a saved download with more stages is visible to the next start', async () => {
    const store = memory();
    expect(await refreshCache(bundled, store, async () => file(4, more(1)))).toBe('saved');
    expect(readCache(store, bundled)!.stages.length).toBe(STAGES.length + 1);
    expect(selectStages(bundled, store).stages.length).toBe(STAGES.length + 1);
  });

  it('a download that only edits stages does not add any', async () => {
    const store = memory();
    expect(await refreshCache(bundled, store, async () => file(4))).toBe('saved');
    expect(readCache(store, bundled)!.stages.length).toBe(STAGES.length);
  });

  it('stops at the build limit (farm 3 ends at 90)', () => {
    expect(MAX_STAGES).toBe(90);
    expect(() => parseStageFile(file(4, more(MAX_STAGES - stagesRaw.length)), STAGES.length)).not.toThrow();
    expect(() => parseStageFile(file(4, more(MAX_STAGES - stagesRaw.length + 1)), STAGES.length)).toThrow();
  });
});

describe('legacy stage file (v2, for apps with 2 farms)', () => {
  const text = readFileSync(new URL(`../public/stages/v${LEGACY_SCHEMA}.json`, import.meta.url), 'utf8');

  it('is readable under the old rules: schema 2, at most 60 stages', () => {
    expect(parseStageFile(text, 1, LEGACY_SCHEMA, LEGACY_MAX_STAGES).stages.length).toBeLessThanOrEqual(LEGACY_MAX_STAGES);
    // 새 앱의 파일을 이전 앱 규칙으로 읽으면 거부된다 (형식 번호가 다르다)
    expect(() => parseStageFile(text, 1)).toThrow();
  });

  it('has nothing an old app cannot read', () => {
    expect(text).not.toMatch(/"flowers"|"vine"|"flower"/);
  });
});

describe('layout key', () => {
  it('changes with the layout only', () => {
    const s = STAGES[0]!;
    expect(layoutKey({ ...s, newGimmick: 'fox' })).toBe(layoutKey(s));
    expect(layoutKey({ ...s, egg: { x: s.egg.x + 1, y: s.egg.y } })).not.toBe(layoutKey(s));
    expect(layoutKey({ ...s, bounceLimit: s.bounceLimit + 1 })).not.toBe(layoutKey(s));
  });
});

describe('layout key stability', () => {
  // 이 값이 바뀌면 모든 유저의 최소 튕김 기록과 지표의 layout이 갈라진다. 의도한 변경일 때만 고친다
  it('does not change by refactoring', () => {
    const sample = parseStage({ id: 1, bounceLimit: 4, designMinBounces: 2, egg: [360, 520], blocks: [{ x: 200, y: 760, w: 320, h: 40 }], curves: [{ shape: 'circle', c: [420, 990], r: 60 }], portals: [{ a: [100, 300], b: [600, 1000] }], corns: [[200, 500]], foxes: [[500, 500]] });
    expect(layoutKey(sample)).toBe('1sit1am');
  });
});

describe('published stage file', () => {
  const text = readFileSync(new URL(`../public/stages/v${STAGE_SCHEMA}.json`, import.meta.url), 'utf8');

  it('is readable by this build and matches publishedRev.json', () => {
    // 게시본은 stages:publish 전까지 작업본보다 스테이지가 적을 수 있다 (예: 61 추가). 같은지는 app:build의 stages:check가 막는다
    expect(parseStageFile(text, 1).rev).toBe(release.rev);
  });
});

describe('records across layouts', () => {
  it('keeps stars but restarts the fewest-bounce record when the layout changes', () => {
    const first = recordClear(emptyProgress(), 5, 3, 1, 'a').progress;
    expect(recordClear(first, 5, 1, 4, 'a').progress.bestBounces[5]).toBe(1);
    const changed = recordClear(first, 5, 1, 4, 'b').progress;
    expect(changed.best[5]).toBe(3);
    expect(changed.bestBounces[5]).toBe(4);
    expect(changed.bestLayouts[5]).toBe('b');
  });

  it('survives save and load, and reads saves without it', () => {
    const progress = recordClear(emptyProgress(), 1, 2, 3, 'a').progress;
    expect(parseSave(JSON.stringify({ ...defaultSave(0), progress }), 0).progress.bestLayouts).toEqual({ 1: 'a' });
    const old = { ...defaultSave(0), progress: { best: { 1: 2 }, bestBounces: { 1: 3 } } };
    expect(parseSave(JSON.stringify(old), 0).progress).toMatchObject({ best: { 1: 2 }, bestLayouts: {} });
  });
});
