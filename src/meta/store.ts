import type { GimmickId } from '../core/stage';
import { USES_GOLDEN_FEED } from '../platform';
import { GOLDEN_FEED, consume, grant, msToNext, rewardAd, settle } from './goldenFeed';
import { msToNextPathItem, recordRefill, refillPathItem, refillsLeft, settlePathItems, usePathItem } from './pathItem';
import { markFarmSeen, markIntroSeen, recordClear, type ClearResult, type Progress, type Stars } from './progress';
import { loadSave, resetSave, writeSave, type KeyValueStore, type SaveData, type Settings } from './save';

/**
 * 게임 전체가 함께 쓰는 저장 상태. 바꿀 때마다 바로 localStorage에 쓴다.
 * 웹 버전(USES_GOLDEN_FEED = false)에서는 황금모이를 소모하거나 지급하지 않는다.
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

  /** 광고 없음 혜택이 있는지 (앱만). 황금모이 무제한, 경로보기는 광고 없이 즉시 충전 */
  get adFree(): boolean {
    return USES_GOLDEN_FEED && data.adFree;
  },

  /** 스토어에서 확인한 구매 상태를 반영한다 */
  setAdFree(adFree: boolean): void {
    if (data.adFree !== adFree) commit({ ...data, adFree });
  },

  /** 현재 황금모이 수 (충전 반영) */
  goldenFeed(now = Date.now()): number {
    return settle(data.goldenFeed, now).count;
  },

  /** 다음 충전까지 남은 ms. 상한이면 null */
  msToNextGoldenFeed(now = Date.now()): number | null {
    if (this.adFree) return null;
    return msToNext(data.goldenFeed, now);
  },

  /** 발사 가능 여부 */
  canLaunch(now = Date.now()): boolean {
    return !USES_GOLDEN_FEED || data.adFree || settle(data.goldenFeed, now).count > 0;
  },

  /** 발사할 때 1개 소모. 웹 버전과 광고 없음 혜택은 소모하지 않는다 (남은 수는 그대로) */
  spendForLaunch(now = Date.now()): boolean {
    if (!USES_GOLDEN_FEED || data.adFree) return true;
    const next = consume(data.goldenFeed, now);
    if (!next) return false;
    commit({ ...data, goldenFeed: next });
    return true;
  },

  /** 클리어 기록. 최초 클리어면 황금모이 +1 (앱만) */
  recordClear(stageId: number, stars: Stars, bounces: number, layout: string, now = Date.now()): ClearResult & { reward: number } {
    const res = recordClear(data.progress, stageId, stars, bounces, layout);
    const reward = res.firstClear && USES_GOLDEN_FEED && !data.adFree ? GOLDEN_FEED.clearReward : 0;
    commit({
      ...data,
      progress: res.progress,
      goldenFeed: reward ? grant(data.goldenFeed, reward, now) : data.goldenFeed,
    });
    return { ...res, reward };
  },

  /** 광고 시청 보상 (0개일 때만) */
  rewardAd(now = Date.now()): boolean {
    const next = rewardAd(data.goldenFeed, now);
    if (!next) return false;
    commit({ ...data, goldenFeed: next });
    return true;
  },

  /** 경로보기 아이템 수 (충전 반영, GDD 4.3.1) */
  pathItems(now = Date.now()): number {
    return settlePathItems(data.pathItems, now).count;
  },

  /** 다음 경로보기 충전까지 남은 ms. 상한이면 null */
  msToNextPathItem(now = Date.now()): number | null {
    return msToNextPathItem(data.pathItems, now);
  },

  /** 경로보기 1개 사용. 웹 버전은 아이템이 없으므로 false */
  usePathItem(now = Date.now()): boolean {
    if (!USES_GOLDEN_FEED) return false;
    const next = usePathItem(data.pathItems, now);
    if (!next) return false;
    commit({ ...data, pathItems: next });
    return true;
  },

  /** 오늘 남은 경로보기 즉시 충전 횟수 */
  pathRefillsLeft(now = Date.now()): number {
    return refillsLeft(data.pathRefills, now);
  },

  /** 경로보기 즉시 충전 (광고 보상 또는 광고 없음 혜택). 0개이고 오늘 횟수가 남았을 때만 */
  refillPathItem(now = Date.now()): boolean {
    if (!USES_GOLDEN_FEED || refillsLeft(data.pathRefills, now) <= 0) return false;
    const next = refillPathItem(data.pathItems, now);
    if (!next) return false;
    commit({ ...data, pathItems: next, pathRefills: recordRefill(data.pathRefills, now) });
    return true;
  },

  markIntroSeen(g: GimmickId): void {
    commit({ ...data, progress: markIntroSeen(data.progress, g) });
  },

  markFarmSeen(farm: number): void {
    commit({ ...data, progress: markFarmSeen(data.progress, farm) });
  },

  setSettings(patch: Partial<Settings>): void {
    commit({ ...data, settings: { ...data.settings, ...patch } });
  },

  resetProgress(now = Date.now()): void {
    commit(resetSave(data, now));
  },
};
