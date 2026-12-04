import { ARENA, curveProblem, type Curve } from '../core/stage';
import { DEFAULT_LAUNCH, type RawCurve, type RawStage } from '../stages/loadStages';

/**
 * 에디터의 편집 연산 (docs/plans/stage-editor.md). 원본은 stages.json의 형식(RawStage)이며 Phaser를 쓰지 않는다.
 * 모든 연산은 새 객체를 돌려주고, 바뀐 것이 없으면 받은 객체를 그대로 돌려준다.
 */
export type Point = [number, number];
export type BlockKind = 'wall' | 'trampoline' | 'straw' | 'fence';
type RawBlock = NonNullable<RawStage['blocks']>[number];

export type Ref =
  | { readonly kind: 'egg' | 'launch' }
  | { readonly kind: 'block' | 'curve' | 'corn' | 'fox'; readonly index: number }
  | { readonly kind: 'portal'; readonly index: number; readonly end: 'a' | 'b' };

export type Addable = BlockKind | 'circle' | 'bump' | 'dent' | 'portal' | 'corn' | 'fox';

export const MIN_BLOCK = 20;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const right = ARENA.x + ARENA.w;
const bottom = ARENA.y + ARENA.h;

export const clampPoint = ([x, y]: Point): Point => [clamp(Math.round(x), ARENA.x, right), clamp(Math.round(y), ARENA.y, bottom)];

export const clampBlock = (b: RawBlock): RawBlock => {
  const w = clamp(Math.round(b.w), MIN_BLOCK, ARENA.w);
  const h = clamp(Math.round(b.h), MIN_BLOCK, ARENA.h);
  return { ...b, w, h, x: clamp(Math.round(b.x), ARENA.x, right - w), y: clamp(Math.round(b.y), ARENA.y, bottom - h) };
};

export const launchOf = (s: RawStage): Point => s.launch ?? [DEFAULT_LAUNCH.x, DEFAULT_LAUNCH.y];

/**
 * 고친 스테이지의 모양 정리: 빈 배열 · 벽의 type · 기본 발사 위치는 생략한다.
 * 키 순서는 받은 객체를 따르므로, 고치지 않은 값의 줄은 바뀌지 않는다.
 */
export const normalize = (s: RawStage): RawStage => {
  const out: Record<string, unknown> = { ...s };
  for (const key of ['blocks', 'curves', 'portals', 'corns', 'foxes']) {
    if ((out[key] as unknown[] | undefined)?.length === 0) delete out[key];
  }
  if (s.launch && s.launch[0] === DEFAULT_LAUNCH.x && s.launch[1] === DEFAULT_LAUNCH.y) delete out.launch;
  if (s.blocks?.some((b) => b.type === 'wall')) out.blocks = s.blocks.map(({ type, ...b }) => (type && type !== 'wall' ? { ...b, type } : b));
  if (out.requiresCorn === false) delete out.requiresCorn;
  if (out.newGimmick === null) delete out.newGimmick;
  if (out.note === '') delete out.note;
  return out as unknown as RawStage;
};

const replaceAt = <T>(list: readonly T[] | undefined, i: number, next: T): T[] => (list ?? []).map((v, k) => (k === i ? next : v));

/** 물체의 기준점 (블록은 왼쪽 위, 테두리 곡면은 가운데) */
export const anchorOf = (s: RawStage, ref: Ref): Point | null => {
  switch (ref.kind) {
    case 'egg':
      return s.egg;
    case 'launch':
      return launchOf(s);
    case 'corn':
      return s.corns?.[ref.index] ?? null;
    case 'fox':
      return s.foxes?.[ref.index] ?? null;
    case 'portal':
      return s.portals?.[ref.index]?.[ref.end] ?? null;
    case 'block': {
      const b = s.blocks?.[ref.index];
      return b ? [b.x, b.y] : null;
    }
    case 'curve': {
      const c = s.curves?.[ref.index];
      if (!c) return null;
      if (c.shape === 'circle') return c.c;
      const mid = (c.from + c.to) / 2;
      if (c.side === 'left') return [ARENA.x, mid];
      if (c.side === 'right') return [right, mid];
      return c.side === 'top' ? [mid, ARENA.y] : [mid, bottom];
    }
  }
};

const validCurve = (c: RawCurve): boolean =>
  curveProblem(c.shape === 'circle' ? { shape: 'circle', c: { x: c.c[0], y: c.c[1] }, r: c.r } : (c as Curve)) === null;

/** 테두리 곡면은 붙은 면을 따라서만 움직인다 */
const moveCurve = (c: RawCurve, dx: number, dy: number): RawCurve => {
  if (c.shape === 'circle') return { ...c, c: clampPoint([c.c[0] + dx, c.c[1] + dy]) };
  const vertical = c.side === 'left' || c.side === 'right';
  const [lo, hi] = vertical ? [ARENA.y, bottom] : [ARENA.x, right];
  const shift = clamp(Math.round(vertical ? dy : dx), lo - c.from, hi - c.to);
  return { ...c, from: c.from + shift, to: c.to + shift };
};

/** 기준점을 (x, y)로 옮긴다 (플레이 영역 안으로 제한) */
export const moveTo = (s: RawStage, ref: Ref, to: Point): RawStage => {
  const from = anchorOf(s, ref);
  if (!from) return s;
  const target = clampPoint(to);
  let next: RawStage;
  switch (ref.kind) {
    case 'egg':
      next = { ...s, egg: target };
      break;
    case 'launch':
      next = { ...s, launch: target };
      break;
    case 'corn':
      next = { ...s, corns: replaceAt(s.corns, ref.index, target) };
      break;
    case 'fox':
      next = { ...s, foxes: replaceAt(s.foxes, ref.index, target) };
      break;
    case 'portal':
      next = { ...s, portals: replaceAt(s.portals, ref.index, { ...s.portals![ref.index]!, [ref.end]: target }) };
      break;
    case 'block':
      next = { ...s, blocks: replaceAt(s.blocks, ref.index, clampBlock({ ...s.blocks![ref.index]!, x: to[0], y: to[1] })) };
      break;
    case 'curve':
      next = { ...s, curves: replaceAt(s.curves, ref.index, moveCurve(s.curves![ref.index]!, to[0] - from[0], to[1] - from[1])) };
      break;
  }
  const after = anchorOf(next, ref)!;
  return after[0] === from[0] && after[1] === from[1] ? s : next;
};

/** 블록의 오른쪽 아래 모서리를 (x, y)로 */
export const resizeBlock = (s: RawStage, index: number, [x, y]: Point): RawStage => {
  const b = s.blocks?.[index];
  if (!b) return s;
  const w = clamp(Math.round(x - b.x), MIN_BLOCK, right - b.x);
  const h = clamp(Math.round(y - b.y), MIN_BLOCK, bottom - b.y);
  return w === b.w && h === b.h ? s : { ...s, blocks: replaceAt(s.blocks, index, { ...b, w, h }) };
};

/** 속성 시트의 숫자 입력. 곡면이 만들 수 없는 모양이 되면 null */
export const setBlock = (s: RawStage, index: number, patch: Partial<RawBlock>): RawStage => ({
  ...s,
  blocks: replaceAt(s.blocks, index, clampBlock({ ...s.blocks![index]!, ...patch })),
});

export const setCurve = (s: RawStage, index: number, curve: RawCurve): RawStage | null =>
  validCurve(curve) ? { ...s, curves: replaceAt(s.curves, index, curve) } : null;

/** 새 물체를 (x, y) 근처에 놓고 그것을 가리키는 ref를 함께 돌려준다 */
export const addItem = (s: RawStage, what: Addable, at: Point): { stage: RawStage; ref: Ref } => {
  const p = clampPoint(at);
  if (what === 'corn' || what === 'fox') {
    const key = what === 'corn' ? 'corns' : 'foxes';
    const list = [...(s[key] ?? []), p];
    return { stage: { ...s, [key]: list }, ref: { kind: what, index: list.length - 1 } };
  }
  if (what === 'portal') {
    const portals = [...(s.portals ?? []), { a: clampPoint([p[0] - 120, p[1]]), b: clampPoint([p[0] + 120, p[1]]) }];
    return { stage: { ...s, portals }, ref: { kind: 'portal', index: portals.length - 1, end: 'a' } };
  }
  if (what === 'circle' || what === 'bump' || what === 'dent') {
    const from = clamp(p[1] - 150, ARENA.y, bottom - 300);
    const curve: RawCurve = what === 'circle' ? { shape: 'circle', c: p, r: 60 } : { shape: what, side: 'left', from, to: from + 300, depth: 70 };
    const curves = [...(s.curves ?? []), curve];
    return { stage: { ...s, curves }, ref: { kind: 'curve', index: curves.length - 1 } };
  }
  const block = clampBlock({ x: p[0] - 100, y: p[1] - 20, w: 200, h: 40, ...(what !== 'wall' && { type: what }) });
  const blocks = [...(s.blocks ?? []), block];
  return { stage: { ...s, blocks }, ref: { kind: 'block', index: blocks.length - 1 } };
};

export const canRemove = (ref: Ref): boolean => ref.kind !== 'egg' && ref.kind !== 'launch';

/** 삭제. 포탈은 쌍으로 지운다 */
export const removeItem = (s: RawStage, ref: Ref): RawStage => {
  if (!('index' in ref)) return s;
  const key = ({ block: 'blocks', curve: 'curves', corn: 'corns', fox: 'foxes', portal: 'portals' } as const)[ref.kind];
  const { index } = ref;
  return { ...s, [key]: ((s[key] ?? []) as unknown[]).filter((_, i) => i !== index) };
};

export const sameRef = (a: Ref | null, b: Ref | null): boolean => JSON.stringify(a) === JSON.stringify(b);
