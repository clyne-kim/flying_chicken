import { Capacitor } from '@capacitor/core';
import { PLATFORM } from '../platform';
import type { AnalyticsEvents, EventName, UserProperties } from './events';
import { endParams, feedEmptyParams, flag, newRun, parseFeedStats, seconds, type ClearInfo, type FeedStats, type StageRun } from './stageRun';

/**
 * 지표 수집 (docs/plans/analytics.md). Firebase 플러그인은 이 파일에서만 쓴다.
 * - 앱이고 VITE_ANALYTICS=on 인 빌드에서만 보낸다
 * - ?analytics=log (?platform=app과 함께): 보내지 않고 콘솔에 찍는다 (배포 웹에서 확인용)
 * 지표는 부가 기능이라 어떤 실패도 게임에 전달하지 않는다.
 */
type Plugin = typeof import('@capacitor-firebase/analytics');

const query = typeof window === 'undefined' ? '' : window.location.search;
const LOG = new URLSearchParams(query).get('analytics') === 'log';
const SEND = Capacitor.isNativePlatform() && import.meta.env.VITE_ANALYTICS === 'on';

let plugin: Promise<Plugin> | null = null;
const withPlugin = (job: (p: Plugin) => Promise<void>): void => {
  if (!SEND) return;
  plugin ??= import('@capacitor-firebase/analytics');
  void plugin.then(job).catch(() => undefined);
};

export const track = <K extends EventName>(name: K, params: AnalyticsEvents[K]): void => {
  if (PLATFORM !== 'app') return;
  if (LOG) console.info('[analytics]', name, params);
  withPlugin((p) => p.FirebaseAnalytics.logEvent({ name, params }));
};

export const setUserProperty = <K extends keyof UserProperties>(key: K, value: UserProperties[K]): void => {
  if (PLATFORM !== 'app') return;
  if (LOG) console.info('[analytics] user', key, value);
  withPlugin((p) => p.FirebaseAnalytics.setUserProperty({ key, value: String(value) }));
};

const sent = new Set<string>();
/** 앱 실행당 한 번만 */
export const trackOnce = <K extends EventName>(name: K, params: AnalyticsEvents[K]): void => {
  const key = `${name}:${JSON.stringify(params)}`;
  if (sent.has(key)) return;
  sent.add(key);
  track(name, params);
};

// ---------------------------------------------------------------- 스테이지 한 판

// 장면은 다시 하기 · 설정 · 테마 변경 때 다시 만들어지므로 판 상태는 여기에 둔다
let run: StageRun | null = null;
let feedIsEmpty: () => boolean = () => false;

export const currentRun = (): StageRun | null => run;
export const currentStage = (): number => run?.stage ?? 0;

/** 장면이 만들어질 때마다 부른다. 같은 스테이지의 판이 열려 있으면 이어 간다 */
export const beginStage = (stage: number, layout: string, preview: number, clearedBefore: boolean): void => {
  if (run?.stage === stage) return;
  endStage();
  run = newRun(stage, layout, preview, clearedBefore);
  track('stage_start', { stage, layout, preview, cleared_before: flag(clearedBefore) });
};

/** 판 끝. clear가 없으면 중간에 나간 것 */
export const endStage = (clear?: ClearInfo): void => {
  if (!run) return;
  track('stage_end', endParams(run, feedIsEmpty(), clear));
  run = null;
};

// ---------------------------------------------------------------- 황금모이

const FEED_KEY = 'flyingChicken.analytics';
const readStats = (now: number): FeedStats => {
  try {
    return parseFeedStats(window.localStorage.getItem(FEED_KEY), now);
  } catch {
    return parseFeedStats(null, now);
  }
};
const writeStats = (s: FeedStats): void => {
  try {
    window.localStorage.setItem(FEED_KEY, JSON.stringify(s));
  } catch {
    // 저장하지 못해도 게임에는 영향 없음
  }
};

/** 발사할 때마다. emptied: 이 발사로 황금모이가 0개가 됨 */
export const countShot = (emptied: boolean, now = Date.now()): void => {
  if (run) run.shots += 1;
  if (PLATFORM !== 'app') return;
  const before = readStats(now);
  const s = { ...before, totalShots: before.totalShots + 1 };
  if (emptied) track('feed_empty', feedEmptyParams(s, currentStage(), now));
  writeStats({ ...s, emptied: s.emptied || emptied });
};

// ---------------------------------------------------------------- 시작

export const initAnalytics = (isFeedEmpty: () => boolean, props: UserProperties): void => {
  feedIsEmpty = isFeedEmpty;
  if (PLATFORM !== 'app') return;
  writeStats(readStats(Date.now()));
  setUserProperty('max_stage', props.max_stage);
  setUserProperty('ad_free', props.ad_free);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || !run) return;
    track('stage_background', { stage: run.stage, layout: run.layout, shots: run.shots, fails: run.fails, seconds: seconds(run), feed_empty: flag(feedIsEmpty()) });
  });
};
