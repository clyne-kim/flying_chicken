import type { GimmickId } from '../core/stage';
import { USES_DRUMSTICKS } from '../platform';
import { DRUMSTICK, consume, grant, msToNext, rewardAd, settle } from './drumsticks';
import { markIntroSeen, recordClear, type ClearResult, type Progress, type Stars } from './progress';
import { loadSave, resetSave, writeSave, type KeyValueStore, type SaveData, type Settings } from './save';

/**
 * 게임 전체가 함께 쓰는 저장 상태. 바꿀 때마다 바로 localStorage에 쓴다.
 * 웹 버전(USES_DRUMSTICKS = false)에서는 닭다리를 소모하거나 지급하지 않는다.
 */
const storage = (): KeyValueStore | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

let data: SaveData = loadSave(storage(), Date.now());

const commit = (next: SaveData): void => {
  data = next;
  writeSave(storage(), data);
};

export const store = {
  get progress(): Progress {
    return data.progress;
  },

  get settings(): Settings {
    return data.settings;
  },

  /** 현재 닭다리 수 (충전 반영) */
  drumsticks(now = Date.now()): number {
    return settle(data.drumsticks, now).count;
  },

  /** 다음 충전까지 남은 ms. 상한이면 null */
  msToNextDrumstick(now = Date.now()): number | null {
    return msToNext(data.drumsticks, now);
  },

  /** 발사 가능 여부 */
  canLaunch(now = Date.now()): boolean {
    return !USES_DRUMSTICKS || settle(data.drumsticks, now).count > 0;
  },

  /** 발사할 때 1개 소모. 웹 버전은 항상 true */
  spendForLaunch(now = Date.now()): boolean {
    if (!USES_DRUMSTICKS) return true;
    const next = consume(data.drumsticks, now);
    if (!next) return false;
    commit({ ...data, drumsticks: next });
    return true;
  },

  /** 클리어 기록. 최초 클리어면 닭다리 +1 (앱만) */
  recordClear(stageId: number, stars: Stars, now = Date.now()): ClearResult & { reward: number } {
    const res = recordClear(data.progress, stageId, stars);
    const reward = res.firstClear && USES_DRUMSTICKS ? DRUMSTICK.clearReward : 0;
    commit({
      ...data,
      progress: res.progress,
      drumsticks: reward ? grant(data.drumsticks, reward, now) : data.drumsticks,
    });
    return { ...res, reward };
  },

  /** 광고 시청 보상 (0개일 때만) */
  rewardAd(now = Date.now()): boolean {
    const next = rewardAd(data.drumsticks, now);
    if (!next) return false;
    commit({ ...data, drumsticks: next });
    return true;
  },

  markIntroSeen(g: GimmickId): void {
    commit({ ...data, progress: markIntroSeen(data.progress, g) });
  },

  setSettings(patch: Partial<Settings>): void {
    commit({ ...data, settings: { ...data.settings, ...patch } });
  },

  resetProgress(now = Date.now()): void {
    commit(resetSave(data, now));
  },
};
