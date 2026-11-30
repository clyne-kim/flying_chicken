/**
 * AdMob 보상형 광고 단위 ID (GDD 9.4). 빌드 환경변수로 넣고, 없으면 Google 공식 테스트 ID를 쓴다.
 *   VITE_ADMOB_REWARDED_IOS, VITE_ADMOB_REWARDED_ANDROID
 */
export const TEST_REWARDED_IDS = {
  ios: 'ca-app-pub-3940256099942544/1712485313',
  android: 'ca-app-pub-3940256099942544/5224354917',
} as const;

const env = import.meta.env as Record<string, string | undefined>;

export const rewardedAdId = (
  platform: 'ios' | 'android',
  vars: Record<string, string | undefined> = env,
): { adId: string; testing: boolean } => {
  const real = platform === 'ios' ? vars.VITE_ADMOB_REWARDED_IOS : vars.VITE_ADMOB_REWARDED_ANDROID;
  return real ? { adId: real, testing: false } : { adId: TEST_REWARDED_IDS[platform], testing: true };
};

