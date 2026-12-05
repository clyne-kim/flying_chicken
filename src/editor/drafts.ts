import type { KeyValueStore } from '../meta/save';
import type { RawStage } from '../stages/loadStages';
import { stagesText } from '../stages/serialize.mjs';
import { checkRawStage } from '../stages/stageFile';

/** 에디터 초안 (게임 저장과 다른 키). 스테이지마다 시작한 원본을 함께 기억한다 */
export const DRAFT_KEY = 'flyingChicken.editor.drafts';

export interface Draft {
  /** 편집을 시작한 원본 스테이지의 JSON. 지금 원본과 다르면 그 사이 main이 바뀐 것 */
  readonly base: string;
  readonly stage: RawStage;
}

export type Drafts = Readonly<Record<number, Draft>>;

export const loadDrafts = (store: KeyValueStore | null): Drafts => {
  const out: Record<number, Draft> = {};
  try {
    const data = JSON.parse(store?.getItem(DRAFT_KEY) ?? '{}') as Record<string, Partial<Draft>>;
    for (const [key, d] of Object.entries(data)) {
      try {
        const id = Number(key);
        if (typeof d.base === 'string') out[id] = { base: d.base, stage: checkRawStage(d.stage, id) };
      } catch {
        // 읽을 수 없는 초안 하나는 버린다
      }
    }
  } catch {
    // 없거나 깨짐
  }
  return out;
};

/** 원본과 같아진 초안(직접 올려 반영된 판)은 버린다 */
export const pruneDrafts = (drafts: Drafts, originals: readonly RawStage[]): Drafts =>
  Object.fromEntries(Object.entries(drafts).filter(([id, d]) => JSON.stringify(d.stage) !== JSON.stringify(originals[Number(id) - 1])));

/** 저장하지 못하면 false (저장 공간 부족 · 사생활 보호 모드) */
export const saveDrafts = (store: KeyValueStore | null, drafts: Drafts): boolean => {
  try {
    store?.setItem(DRAFT_KEY, JSON.stringify(drafts));
    return store !== null;
  } catch {
    return false;
  }
};

/** 스테이지의 편집 결과를 반영한 초안 목록. 원본과 같아지면 초안을 지운다 */
export const withDraft = (drafts: Drafts, original: RawStage, stage: RawStage): Drafts => {
  const { [original.id]: prev, ...rest } = drafts;
  const originalText = JSON.stringify(original);
  if (JSON.stringify(stage) === originalText) return rest;
  return { ...rest, [original.id]: { base: prev?.base ?? originalText, stage } };
};

export const isOutdated = (draft: Draft | undefined, original: RawStage): boolean =>
  draft !== undefined && draft.base !== JSON.stringify(original);

/** 초안을 반영한 stages.json 전체 글. 고치지 않은 스테이지의 줄은 그대로다 */
export const mergedText = (originals: readonly RawStage[], drafts: Drafts): string =>
  stagesText(originals.map((s) => drafts[s.id]?.stage ?? s));

/** 붙여넣은 JSON: 지금 번호의 스테이지 하나 */
export const parsePasted = (text: string, id: number): RawStage => {
  const data = JSON.parse(text.trim().replace(/,$/, '')) as unknown;
  return checkRawStage(data, id);
};
