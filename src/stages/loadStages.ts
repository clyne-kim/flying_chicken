import type { Block, BlockType, GimmickId, PortalPair, StageDef } from '../core/stage';
import { vec, type Vec2 } from '../core/vector';
import raw from './stages.json';

/** stages.json의 형식. 좌표는 [x, y] 배열 (논리 좌표 720×1560) */
export interface RawStage {
  id: number;
  bounceLimit: number;
  designMinBounces: number;
  requiresCorn?: boolean;
  newGimmick?: GimmickId | null;
  note?: string;
  launch?: [number, number];
  egg: [number, number];
  blocks?: { x: number; y: number; w: number; h: number; type?: string }[];
  portals?: { a: [number, number]; b: [number, number] }[];
  corns?: [number, number][];
  foxes?: [number, number][];
}

export const DEFAULT_LAUNCH: Vec2 = vec(360, 1270);
const BLOCK_TYPES: readonly string[] = ['wall', 'trampoline', 'straw', 'fence'];
const toVec = ([x, y]: [number, number]): Vec2 => vec(x, y);

export const parseStage = (r: RawStage): StageDef => {
  if (r.bounceLimit < 0 || r.bounceLimit > 5) throw new Error(`stage ${r.id}: bounceLimit must be 0..5`);
  const blocks: Block[] = (r.blocks ?? []).map((b) => {
    const type = b.type ?? 'wall';
    if (!BLOCK_TYPES.includes(type)) throw new Error(`stage ${r.id}: unknown block type ${type}`);
    return { x: b.x, y: b.y, w: b.w, h: b.h, type: type as BlockType };
  });
  const portals: PortalPair[] = (r.portals ?? []).map((p) => ({ a: toVec(p.a), b: toVec(p.b) }));
  return {
    id: r.id,
    bounceLimit: r.bounceLimit,
    designMinBounces: r.designMinBounces,
    requiresCorn: r.requiresCorn ?? false,
    newGimmick: r.newGimmick ?? null,
    launch: r.launch ? toVec(r.launch) : DEFAULT_LAUNCH,
    egg: toVec(r.egg),
    blocks,
    portals,
    corns: (r.corns ?? []).map(toVec),
    foxes: (r.foxes ?? []).map(toVec),
  };
};

export const STAGES: readonly StageDef[] = (raw as RawStage[]).map(parseStage);
