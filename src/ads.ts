import { Capacitor } from '@capacitor/core';
import { rewardedAdId } from './adIds';
import { currentStage, track } from './analytics/analytics';
import type { AdPlacement } from './analytics/events';
import { audio } from './audio/audio';

/**
 * 보상형 광고 (GDD 9.4). 앱(Capacitor)에서는 AdMob, 웹에서는 자리표시자.
 * 웹 버전은 황금모이 제한이 없어 광고 버튼이 나오지 않는다 (?platform=app 확인용으로만 자리표시자를 쓴다).
 *
 * 광고 단위 ID는 빌드 환경변수로 넣는다. 없으면 Google 공식 테스트 ID를 쓴다 (M5: 테스트 광고로 검증).
 *   VITE_ADMOB_REWARDED_IOS, VITE_ADMOB_REWARDED_ANDROID
 * 앱 ID(ca-app-pub-…~…)는 Info.plist / AndroidManifest에 있다 (README 참고).
 */
type AdMobModule = typeof import('@capacitor-community/admob');

let admob: Promise<AdMobModule> | null = null;
let prepared: Promise<boolean> | null = null;

const loadAdMob = (): Promise<AdMobModule> => {
  admob ??= import('@capacitor-community/admob').then(async (m) => {
    const { testing } = rewardedAdId(Capacitor.getPlatform() as 'ios' | 'android');
    await m.AdMob.initialize({ initializeForTesting: testing });
    // 광고가 떠 있는 동안 게임 소리를 멈춘다
    await m.AdMob.addListener(m.RewardAdPluginEvents.Showed, () => audio.setPaused(true, 'ad'));
    await m.AdMob.addListener(m.RewardAdPluginEvents.Dismissed, () => audio.setPaused(false, 'ad'));
    return m;
  });
  return admob;
};

const isNative = (): boolean => Capacitor.isNativePlatform();

/** 광고를 미리 받아 둔다 (황금모이가 0개가 되어 광고 카드가 뜰 때). 실패해도 괜찮다 */
export const preloadRewardedAd = (): void => {
  if (!isNative() || prepared) return;
  prepared = loadAdMob()
    .then(async ({ AdMob }) => {
      const { adId, testing } = rewardedAdId(Capacitor.getPlatform() as 'ios' | 'android');
      await AdMob.prepareRewardVideoAd({ adId, isTesting: testing });
      return true;
    })
    .catch(() => {
      prepared = null;
      return false;
    });
};

/** 광고 결과: 보상 받음 / 보상 전에 닫음 / 광고를 받거나 띄우지 못함 */
export type AdResult = 'rewarded' | 'cancelled' | 'failed';

/** 보상형 광고를 보여준다. placement: 어느 버튼인지 (지표) */
export const showRewardedAd = async (placement: AdPlacement): Promise<AdResult> => {
  const stage = currentStage();
  track('reward_ad_tap', { placement, stage });
  const result = await playRewardedAd();
  track('reward_ad_result', { placement, stage, result });
  return result;
};

const playRewardedAd = async (): Promise<AdResult> => {
  if (!isNative()) {
    return new Promise((resolve) => window.setTimeout(() => resolve('rewarded'), 600));
  }
  preloadRewardedAd();
  const ok = await prepared;
  prepared = null;
  if (!ok) return 'failed';
  try {
    const { AdMob } = await loadAdMob();
    // 보상을 받으면 resolve, 보상 전에 닫으면 reject (플러그인 동작)
    await AdMob.showRewardVideoAd();
    return 'rewarded';
  } catch (e) {
    audio.setPaused(false, 'ad');
    const code = (e as { code?: string } | null)?.code;
    return code === 'REWARDED_AD_CANCELLED' ? 'cancelled' : 'failed';
  }
};
