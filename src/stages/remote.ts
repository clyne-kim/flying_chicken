import type { KeyValueStore } from '../meta/save';
import { parseStageFile, type StageSet } from './stageFile';

/** 원격 스테이지의 선택 · 갱신 (docs/plans/stage-loader.md). 저장소와 네트워크는 밖에서 받는다 */
export const STAGE_CACHE_KEY = 'flyingChicken.stages';

export const readCache = (store: KeyValueStore | null, bundled: StageSet): StageSet | null => {
  try {
    const raw = store?.getItem(STAGE_CACHE_KEY);
    return raw ? parseStageFile(raw, bundled.stages.length) : null;
  } catch {
    return null;
  }
};

export interface Selection extends StageSet {
  readonly source: 'bundle' | 'cache';
}

/** 이번 실행에서 쓸 스테이지: 이 빌드의 검사를 통과하고 내장본보다 새로운 캐시, 아니면 내장본 */
export const selectStages = (bundled: StageSet, store: KeyValueStore | null): Selection => {
  const cached = readCache(store, bundled);
  return cached && cached.rev > bundled.rev ? { ...cached, source: 'cache' } : { ...bundled, source: 'bundle' };
};

export type RefreshResult = 'saved' | 'not-newer' | 'failed';

/**
 * 서버의 파일을 받아 검사를 통과하면 캐시에 둔다. 다음 실행부터 쓰인다.
 * 어떤 실패도 던지지 않고, 기존 캐시를 건드리지 않는다.
 */
export const refreshCache = async (
  bundled: StageSet,
  store: KeyValueStore | null,
  download: () => Promise<string>,
): Promise<RefreshResult> => {
  try {
    if (!store) return 'failed';
    const text = await download();
    if (parseStageFile(text, bundled.stages.length).rev <= bundled.rev) return 'not-newer';
    store.setItem(STAGE_CACHE_KEY, text);
    return 'saved';
  } catch {
    return 'failed';
  }
};
