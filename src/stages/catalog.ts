import type { KeyValueStore } from '../meta/save';
import { PLATFORM } from '../platform';
import { STAGES as BUNDLED } from './loadStages';
import release from './publishedRev.json';
import { readCache, refreshCache, selectStages, type Selection } from './remote';
import { STAGE_SCHEMA, type StageSet } from './stageFile';

/**
 * 게임이 쓰는 스테이지 목록. 앱 모드는 원격 갱신을 받고, 웹은 늘 내장본을 쓴다 (main의 스테이지 확인용).
 * 목록은 시작할 때 한 번 정해지고 실행 중에는 바뀌지 않는다.
 */
const STAGES_URL = `https://clyne-kim.github.io/flying_chicken/stages/v${STAGE_SCHEMA}.json`;
const TIMEOUT_MS = 8000;

const storage = (): KeyValueStore | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const bundled: StageSet = { rev: release.rev, stages: BUNDLED };
const active: Selection = PLATFORM === 'app' ? selectStages(bundled, storage()) : { ...bundled, source: 'bundle' };

export const STAGES = active.stages;

const download = async (): Promise<string> => {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(STAGES_URL, { cache: 'no-cache', signal: abort.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
};

/**
 * 새 스테이지 도착 안내 (docs/plans/farm3-rollout.md). 실행 중 받은 파일에 지금 쓰는 목록보다 스테이지가 더 있으면 true.
 * 목록은 시작할 때 한 번 정해지므로, 다시 시작해야 쓸 수 있다. 판만 고친 갱신은 알리지 않고 다음 실행에 조용히 반영한다.
 */
let newStages = false;
let newStagesDismissed = false;
const newStageListeners = new Set<() => void>();

export const hasNewStages = (): boolean => newStages;

/** 팝업을 [나중에]로 닫았는지 (이번 실행 동안만. 버튼은 계속 남는다) */
export const isNewStagesDismissed = (): boolean => newStagesDismissed;
export const dismissNewStages = (): void => {
  newStagesDismissed = true;
};

/** 받은 파일 확인이 늦게 끝났을 때 알림. 돌려주는 함수로 해제한다 */
export const onNewStages = (fn: () => void): (() => void) => {
  newStageListeners.add(fn);
  return () => newStageListeners.delete(fn);
};

/** 새 스테이지 적용: 앱 화면을 다시 불러와 받은 목록으로 시작한다. 진행은 이미 저장되어 있다 */
export const applyNewStages = (): void => {
  window.location.reload();
};

/** 앱을 시작할 때 한 번. 기다리지 않는다 */
export const refreshStages = async (): Promise<void> => {
  if (PLATFORM !== 'app') return;
  console.info(`[stages] using ${active.source} rev ${active.rev}`);
  const result = await refreshCache(bundled, storage(), download);
  console.info(`[stages] refresh: ${result}`);
  if (result !== 'saved') return;
  const cached = readCache(storage(), bundled);
  if (cached && cached.stages.length > active.stages.length) {
    newStages = true;
    newStageListeners.forEach((fn) => fn());
  }
};
