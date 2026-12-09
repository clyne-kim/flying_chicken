import { ARENA, type StageDef } from '../core/stage';
import { FARM_SIZE } from '../meta/progress';
import { parseStage, type RawStage } from './loadStages';

/**
 * 원격 스테이지 파일 { schema, rev, stages } 검사 (docs/plans/stage-loader.md).
 * 여기서는 이 빌드가 읽을 수 있는 구조인지만 본다. 클리어 가능 여부는 게시 전 CI 검증이 맡는다.
 */

/**
 * 파일 형식 · 물리 판정의 버전. 이전 앱이 다르게 해석할 변경이면 올린다 (파일 이름 v{schema}.json도 같이).
 * 3: 꽃 스위치 · 덩굴 문 (`flowers`, 블록 `vine`)과 61~90 스테이지. 이전 앱(2)은 v2.json에서 1~60을 계속 받는다.
 */
export const STAGE_SCHEMA = 3;
/** 이전 앱(2농장까지)이 읽는 형식과 스테이지 수 상한 */
export const LEGACY_SCHEMA = 2;
export const LEGACY_MAX_STAGES = FARM_SIZE * 2;
/** 이 빌드가 화면(구역 이름 · 농장 문구)을 갖춘 스테이지 수: 2개 농장 */
export const MAX_STAGES = FARM_SIZE * 3;
/** 파일 크기(글자 수) · 배열 길이 상한 */
const MAX_TEXT = 500_000;
const MAX_ITEMS = 100;

export interface StageSet {
  readonly rev: number;
  readonly stages: readonly StageDef[];
}

const GIMMICKS: readonly unknown[] = ['trampoline', 'straw', 'fence', 'portal', 'corn', 'fox', 'snow', 'flower'];

type Rec = Record<string, unknown>;
type Check = (v: unknown) => boolean;

const isNum: Check = (v) => typeof v === 'number' && Number.isFinite(v);
const isCount: Check = (v) => Number.isInteger(v) && (v as number) >= 0;
const isSize: Check = (v) => isNum(v) && (v as number) > 0;
const isPoint: Check = (v) => {
  if (!Array.isArray(v) || v.length !== 2 || !v.every(isNum)) return false;
  const [x, y] = v as [number, number];
  return x >= ARENA.x && x <= ARENA.x + ARENA.w && y >= ARENA.y && y <= ARENA.y + ARENA.h;
};
const optional =
  (check: Check): Check =>
  (v) =>
    v === undefined || check(v);
const listOf =
  (check: Check): Check =>
  (v) =>
    Array.isArray(v) && v.length <= MAX_ITEMS && v.every(check);

/** 정해진 키만 있고 값이 모두 맞는 객체. 모르는 키는 새 기능일 수 있으므로 거부한다 */
const shape =
  (fields: Record<string, Check>): Check =>
  (v) =>
    typeof v === 'object' &&
    v !== null &&
    !Array.isArray(v) &&
    Object.keys(v).every((k) => Object.hasOwn(fields, k)) &&
    Object.entries(fields).every(([k, check]) => check((v as Rec)[k]));

const isBlock = shape({ x: isNum, y: isNum, w: isSize, h: isSize, type: optional((v) => typeof v === 'string') });
const isCircle = shape({ shape: (v) => v === 'circle', c: isPoint, r: isSize });
const isEdgeCurve = shape({ shape: (v) => v === 'bump' || v === 'dent', side: (v) => typeof v === 'string', from: isNum, to: isNum, depth: isNum });

const isStage = shape({
  id: isCount,
  bounceLimit: isCount,
  designMinBounces: isCount,
  requiresCorn: optional((v) => typeof v === 'boolean'),
  newGimmick: optional((v) => v === null || GIMMICKS.includes(v)),
  note: optional((v) => typeof v === 'string'),
  launch: optional(isPoint),
  egg: isPoint,
  blocks: optional(listOf(isBlock)),
  curves: optional(listOf((v) => isCircle(v) || isEdgeCurve(v))),
  portals: optional(listOf(shape({ a: isPoint, b: isPoint }))),
  corns: optional(listOf(isPoint)),
  foxes: optional(listOf(isPoint)),
  snows: optional(listOf(isPoint)),
  flowers: optional(listOf(isPoint)),
});

/** 파일 전체가 맞을 때만 돌려주고, 하나라도 틀리면 던진다. minStages: 이보다 적으면 거부 (진행 기록 보호) */
export const parseStageFile = (text: string, minStages: number, schema: number = STAGE_SCHEMA, maxStages: number = MAX_STAGES): StageSet => {
  if (text.length > MAX_TEXT) throw new Error('stage file too large');
  const data = JSON.parse(text) as Rec | null;
  if (data?.schema !== schema) throw new Error(`unsupported stage schema ${String(data?.schema)}`);
  const { rev, stages } = data;
  if (!Number.isInteger(rev) || (rev as number) < 1) throw new Error('bad rev');
  if (!Array.isArray(stages) || stages.length < minStages || stages.length > maxStages) throw new Error('bad stage count');
  return {
    rev: rev as number,
    stages: stages.map((raw, i) => {
      if (!isStage(raw) || (raw as RawStage).id !== i + 1) throw new Error(`stage ${i + 1}: bad data`);
      const s = parseStage(raw as RawStage);
      if (s.designMinBounces > s.bounceLimit) throw new Error(`stage ${s.id}: designMinBounces exceeds bounceLimit`);
      return s;
    }),
  };
};

/**
 * 배치 식별값: 플레이에 영향을 주는 값이 바뀌면 달라진다.
 * 수정 전후의 최소 튕김 기록 · 지표를 나누는 데 쓴다.
 */
export const layoutKey = (s: StageDef): string => {
  const text = JSON.stringify([s.bounceLimit, s.designMinBounces, s.launch, s.egg, s.blocks, s.curves, s.portals, s.corns, s.foxes, ...(s.snows.length ? [s.snows] : []), ...(s.flowers.length ? [s.flowers] : [])]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};
