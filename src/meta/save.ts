import type { GimmickId } from '../core/stage';
import { GOLDEN_FEED, initialGoldenFeed, type GoldenFeedState } from './goldenFeed';
import { emptyRefillLog, initialPathItems, type PathItemState, type RefillLog } from './pathItem';
import { isRechargeState } from './recharge';
import { emptyProgress, type Progress, type Stars } from './progress';

/** 로컬 저장 데이터 (GDD 9: 진행 상황 로컬 저장). 테마는 theme.ts가 따로 저장한다 */
export interface Settings {
  /** 효과음 */
  readonly sound: boolean;
  /** 배경 음악 (M4에서 추가. 이전 저장 데이터는 켬으로 시작) */
  readonly music: boolean;
  readonly vibration: boolean;
}

/**
 * 저장 형식 버전. 2: 별점 기준을 발사 횟수 → 튕김 수로 바꾸면서 올림 (GDD 11).
 * 버전이 다른 저장은 별 · 진행 · 황금모이를 버리고 설정만 이어 쓴다.
 */
export const SAVE_VERSION = 2;

export interface SaveData {
  readonly v: typeof SAVE_VERSION;
  readonly goldenFeed: GoldenFeedState;
  /** 경로보기 아이템 (GDD 4.3.1). 버전 2 도중에 추가: 없으면 가득 찬 상태로 시작 */
  readonly pathItems: PathItemState;
  /** 경로보기 하루 즉시 충전 기록. 버전 2 도중에 추가 */
  readonly pathRefills: RefillLog;
  /** 광고 없음 혜택 (인앱결제). 기준은 스토어이고 여기는 캐시. 버전 2 도중에 추가 */
  readonly adFree: boolean;
  readonly progress: Progress;
  readonly settings: Settings;
}

export const SAVE_KEY = 'flyingChicken.save';

/** localStorage와 같은 모양 (테스트에서 메모리 저장소로 바꿔 끼움) */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const defaultSave = (now: number): SaveData => ({
  v: SAVE_VERSION,
  goldenFeed: initialGoldenFeed(now),
  pathItems: initialPathItems(now),
  pathRefills: emptyRefillLog(),
  adFree: false,
  progress: emptyProgress(),
  settings: { sound: true, music: true, vibration: true },
});

const GIMMICKS: readonly string[] = ['trampoline', 'straw', 'fence', 'portal', 'corn', 'fox', 'snow', 'flower'];
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 저장 데이터를 읽는다. 없거나 깨졌으면 기본값 (잘못된 항목만 기본값으로 바꾼다) */
export const parseSave = (raw: string | null, now: number): SaveData => {
  const base = defaultSave(now);
  if (!raw) return base;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return base;
  }
  if (typeof data !== 'object' || data === null) return base;
  const d = data as Record<string, unknown>;

  const st = d.settings as Record<string, unknown> | undefined;
  const settings: Settings = {
    sound: typeof st?.sound === 'boolean' ? st.sound : true,
    music: typeof st?.music === 'boolean' ? st.music : true,
    vibration: typeof st?.vibration === 'boolean' ? st.vibration : true,
  };
  const adFree = d.adFree === true;
  // 예전 형식 (별점 기준이 달랐음): 설정과 구매 혜택만 남기고 처음부터
  if (d.v !== SAVE_VERSION) return { ...base, settings, adFree };

  // 예전 저장은 `drumsticks` 키를 썼다 (닭다리 → 황금모이 이름 변경). 둘 다 읽는다
  const ds = (d.goldenFeed ?? d.drumsticks) as Record<string, unknown> | undefined;
  const goldenFeed: GoldenFeedState =
    ds && isNum(ds.count) && isNum(ds.timerStart) && ds.count >= 0
      ? { count: Math.floor(ds.count), timerStart: ds.timerStart }
      : base.goldenFeed;

  const pathItems: PathItemState = isRechargeState(d.pathItems)
    ? { count: Math.floor(d.pathItems.count), timerStart: d.pathItems.timerStart }
    : base.pathItems;

  const rl = d.pathRefills as Record<string, unknown> | undefined;
  const pathRefills: RefillLog =
    typeof rl?.day === 'string' && isNum(rl.used) && rl.used >= 0 ? { day: rl.day, used: Math.floor(rl.used) } : base.pathRefills;

  const pr = d.progress as Record<string, unknown> | undefined;
  const best: Record<number, Stars> = {};
  if (pr && typeof pr.best === 'object' && pr.best !== null) {
    for (const [k, v] of Object.entries(pr.best as Record<string, unknown>)) {
      const id = Number(k);
      if (Number.isInteger(id) && id >= 1 && (v === 1 || v === 2 || v === 3)) best[id] = v;
    }
  }
  // 최소 별점 튕김 수 (버전 2 도중에 추가: 없으면 기록 없음)
  const bestBounces: Record<number, number> = {};
  if (pr && typeof pr.bestBounces === 'object' && pr.bestBounces !== null) {
    for (const [k, v] of Object.entries(pr.bestBounces as Record<string, unknown>)) {
      const id = Number(k);
      if (Number.isInteger(id) && id >= 1 && isNum(v) && Number.isInteger(v) && v >= 0) bestBounces[id] = v;
    }
  }
  // 기록을 세운 배치 (버전 2 도중에 추가: 없으면 알 수 없음)
  const bestLayouts: Record<number, string> = {};
  if (pr && typeof pr.bestLayouts === 'object' && pr.bestLayouts !== null) {
    for (const [k, v] of Object.entries(pr.bestLayouts as Record<string, unknown>)) {
      const id = Number(k);
      if (Number.isInteger(id) && id >= 1 && typeof v === 'string') bestLayouts[id] = v;
    }
  }
  const seenIntros = Array.isArray(pr?.seenIntros)
    ? (pr.seenIntros as unknown[]).filter((g): g is GimmickId => typeof g === 'string' && GIMMICKS.includes(g))
    : [];

  // 농장 전환 연출 (버전 2 도중에 추가: 없으면 아직 안 본 것으로)
  const seenFarms = Array.isArray(pr?.seenFarms)
    ? (pr.seenFarms as unknown[]).filter((f): f is number => typeof f === 'number' && Number.isInteger(f) && f >= 2)
    : [];

  return { v: SAVE_VERSION, goldenFeed, pathItems, pathRefills, adFree, progress: { best, bestBounces, bestLayouts, seenIntros, seenFarms }, settings };
};

export const loadSave = (store: KeyValueStore | null, now: number): SaveData => {
  try {
    return parseSave(store?.getItem(SAVE_KEY) ?? null, now);
  } catch {
    return defaultSave(now);
  }
};

export const writeSave = (store: KeyValueStore | null, data: SaveData): void => {
  try {
    store?.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // 저장소가 가득 찼거나 쓸 수 없음: 이번 세션 동안만 유지
  }
};

/** 설정의 (QA) 초기화 중 진행 데이터 부분. 황금모이 · 경로보기도 처음 상태로. 구매 혜택과 오늘의 충전 횟수는 남긴다 */
export const resetSave = (data: SaveData, now: number): SaveData => ({
  ...defaultSave(now),
  settings: data.settings,
  adFree: data.adFree,
  pathRefills: data.pathRefills,
  goldenFeed: { count: GOLDEN_FEED.start, timerStart: now },
});
