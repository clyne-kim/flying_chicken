import { MAX_BOUNCE_LIMIT, curveProblem, type Block, type BlockType, type Curve, type PortalPair, type StageDef } from '../core/stage';
import { vec, type Vec2 } from '../core/vector';
import { stageObjects } from './objects';

/**
 * 편집기에서 고친 내용(초안). 완성된 스테이지가 아니라 바꾼 것만 담아, 게임이 자기 스테이지에 적용한다.
 * 물체 이름은 편집기 · 배치 그림과 같은 stageObjects를 따른다.
 */
export interface Draft {
  readonly stageId: number;
  /** 튕김 한도 N을 바꿨을 때만 */
  readonly bounce?: { readonly from: number; readonly to: number };
  /** from · to는 [x, y] 또는 블록의 [x, y, w, h] */
  readonly changes: readonly { readonly name: string; readonly from: readonly number[]; readonly to: readonly number[] }[];
  readonly removed: readonly { readonly name: string; readonly from: readonly number[] }[];
  readonly added: readonly { readonly name: string; readonly kind: string; readonly state: readonly number[]; readonly r?: number }[];
}

/** 초안을 스테이지에 적용한다. 원래 좌표가 다르거나(낡은 초안) 알 수 없는 내용이면 던진다 */
export const applyDraft = (stage: StageDef, draft: Draft): StageDef => {
  if (draft.stageId !== stage.id) throw new Error(`${draft.stageId}번 초안을 ${stage.id}번에 적용할 수 없습니다`);
  const { bounce } = draft;
  if (bounce) {
    if (bounce.from !== stage.bounceLimit) throw new Error('원래 튕김 수가 지금 스테이지와 다릅니다. 편집기를 새로고침하세요');
    if (!Number.isInteger(bounce.to) || bounce.to < 1 || bounce.to > MAX_BOUNCE_LIMIT) throw new Error(`튕김 수는 1~${MAX_BOUNCE_LIMIT}이어야 합니다`);
  }
  const objects = stageObjects(stage);
  const find = (name: string, from: readonly number[]) => {
    const o = objects.find((x) => x.name === name);
    const now = o ? (o.w !== undefined ? [o.x, o.y, o.w, o.h] : [o.x, o.y]) : null;
    if (!o || !now || now.join() !== from.join()) throw new Error(`${name}의 원래 좌표가 지금 스테이지와 다릅니다. 편집기를 새로고침하세요`);
    return o;
  };
  const changed = new Map(draft.changes.map((c) => [find(c.name, c.from).name, c.to]));
  const removed = new Set(draft.removed.map((c) => find(c.name, c.from).name));
  const at = (state: readonly number[]): Vec2 => vec(state[0]!, state[1]!);
  const block = (type: BlockType, state: readonly number[]): Block => ({ type, x: state[0]!, y: state[1]!, w: state[2]!, h: state[3]! });

  const blocks: Block[] = [];
  const curves: Curve[] = [];
  const portals: PortalPair[] = [];
  const corns: Vec2[] = [];
  const foxes: Vec2[] = [];
  const snows: Vec2[] = [];
  const flowers: Vec2[] = [];
  let egg = stage.egg;
  let launch = stage.launch;

  // stageObjects는 종류마다 스테이지 배열 순서를 지키므로, 같은 종류를 세면 원본 위치를 알 수 있다
  let blockAt = 0;
  let curveAt = 0;
  const ends = new Map<string, Vec2>();
  for (const o of objects) {
    const state = changed.get(o.name) ?? (o.w !== undefined ? [o.x, o.y, o.w, o.h!] : [o.x, o.y]);
    const keep = !removed.has(o.name);
    if (o.w !== undefined) {
      const original = stage.blocks[blockAt++]!;
      if (keep) blocks.push(block(original.type, state));
    } else if (o.kind === 'pillar' || o.kind === 'curve') {
      const original = stage.curves[curveAt++]!;
      if (keep) curves.push(original.shape === 'circle' ? { ...original, c: at(state) } : original);
    } else if (!keep) continue;
    else if (o.kind === 'portal') ends.set(o.name, at(state));
    else if (o.kind === 'corn') corns.push(at(state));
    else if (o.kind === 'fox') foxes.push(at(state));
    else if (o.kind === 'snow') snows.push(at(state));
    else if (o.kind === 'flower') flowers.push(at(state));
    else if (o.kind === 'egg') egg = at(state);
    else launch = at(state);
  }
  for (const a of draft.added) {
    if (a.kind === 'wall' || a.kind === 'trampoline' || a.kind === 'straw' || a.kind === 'fence' || a.kind === 'vine') blocks.push(block(a.kind, a.state));
    else if (a.kind === 'pillar') curves.push({ shape: 'circle', c: at(a.state), r: a.r ?? 50 });
    else if (a.kind === 'portal') ends.set(a.name, at(a.state));
    else if (a.kind === 'corn') corns.push(at(a.state));
    else if (a.kind === 'fox') foxes.push(at(a.state));
    else if (a.kind === 'snow') snows.push(at(a.state));
    else if (a.kind === 'flower') flowers.push(at(a.state));
    else throw new Error(`알 수 없는 물체: ${a.kind}`);
  }
  // 우물은 이름의 짝 글자(우물A1 · 우물A2)로 묶는다
  for (const [name, a] of ends) {
    if (!name.endsWith('1')) continue;
    const b = ends.get(`${name.slice(0, -1)}2`);
    if (!b) throw new Error(`${name}의 짝이 없습니다`);
    portals.push({ a, b });
  }
  for (const cv of curves) {
    const problem = curveProblem(cv);
    if (problem) throw new Error(problem);
  }
  return { ...stage, bounceLimit: bounce?.to ?? stage.bounceLimit, egg, launch, blocks, curves, portals, corns, foxes, snows, flowers };
};
