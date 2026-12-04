import type { KeyValueStore } from '../meta/save';
import { PLATFORM } from '../platform';
import { STAGES as BUNDLED } from './loadStages';
import release from './publishedRev.json';
import { refreshCache, selectStages, type Selection } from './remote';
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

/** 앱을 시작할 때 한 번. 기다리지 않는다 */
export const refreshStages = async (): Promise<void> => {
  if (PLATFORM !== 'app') return;
  console.info(`[stages] using ${active.source} rev ${active.rev}`);
  console.info(`[stages] refresh: ${await refreshCache(bundled, storage(), download)}`);
};
