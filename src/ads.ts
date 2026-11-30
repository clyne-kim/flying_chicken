/**
 * 보상형 광고. M5에서 AdMob(Capacitor)으로 바꾼다.
 * 지금은 잠깐 기다린 뒤 시청 완료로 처리하는 자리표시자.
 * @returns 끝까지 시청해 보상을 받아야 하면 true
 */
export const showRewardedAd = (): Promise<boolean> =>
  new Promise((resolve) => {
    window.setTimeout(() => resolve(true), 600);
  });
