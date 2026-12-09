import { MAX_BOUNCE_LIMIT, curveProblem, type Block, type BlockType, type Curve, type EdgeSide, type GimmickId, type PortalPair, type StageDef } from '../core/stage';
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
  curves?: RawCurve[];
  portals?: { a: [number, number]; b: [number, number] }[];
  corns?: [number, number][];
  foxes?: [number, number][];
  snows?: [number, number][];
  flowers?: [number, number][];
}

/** 곡면 지형: 원형 기둥 { shape: "circle", c: [x, y], r } / 테두리 { shape: "bump" | "dent", side, from, to, depth } */
export type RawCurve =
  | { shape: 'circle'; c: [number, number]; r: number }
  | { shape: 'bump' | 'dent'; side: EdgeSide; from: number; to: number; depth: number };

const SIDES: readonly string[] = ['top', 'bottom', 'left', 'right'];

const parseCurve = (id: number, c: RawCurve): Curve => {
  let curve: Curve;
  if (c.shape === 'circle') curve = { shape: 'circle', c: toVec(c.c), r: c.r };
  else if ((c.shape === 'bump' || c.shape === 'dent') && SIDES.includes(c.side)) {
    curve = { shape: c.shape, side: c.side, from: c.from, to: c.to, depth: c.depth };
  } else throw new Error(`stage ${id}: unknown curve ${JSON.stringify(c)}`);
  const problem = curveProblem(curve);
  if (problem) throw new Error(`stage ${id}: curve ${JSON.stringify(c)}: ${problem}`);
  return curve;
};

export const DEFAULT_LAUNCH: Vec2 = vec(360, 1270);
const toVec = ([x, y]: [number, number]): Vec2 => vec(x, y);
const BLOCK_TYPES: readonly string[] = ['wall', 'trampoline', 'straw', 'fence', 'vine'];

export const parseStage = (r: RawStage): StageDef => {
  if (r.bounceLimit < 0 || r.bounceLimit > MAX_BOUNCE_LIMIT) throw new Error(`stage ${r.id}: bounceLimit must be 0..${MAX_BOUNCE_LIMIT}`);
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
    curves: (r.curves ?? []).map((c) => parseCurve(r.id, c)),
    portals,
    corns: (r.corns ?? []).map(toVec),
    foxes: (r.foxes ?? []).map(toVec),
    snows: (r.snows ?? []).map(toVec),
    flowers: (r.flowers ?? []).map(toVec),
  };
};

export const STAGES: readonly StageDef[] = (raw as RawStage[]).map(parseStage);
